import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  X,
  Flashlight,
  Keyboard,
  WarningCircle,
  CheckCircle,
  CircleNotch,
  Minus,
  Plus,
  ArrowClockwise,
} from '@phosphor-icons/react';
import { createBarcodeDecoder, type ActiveBarcodeDecoder } from '../../utils/barcodeDecoder';
import { requestRearCameraStream } from '../../hooks/useCameraScannerSupport';
import { isChunkLoadError, NewVersionNoticeCard } from './ChunkLoadErrorBoundary';

export interface ContinuousScanFeedback {
  kind: 'added' | 'warning' | 'error';
  title: string;
  subtitle?: string;
  quantity?: number;
  unitLabel?: string;
  canAdjust?: boolean;
  onIncrement?: () => void;
  onDecrement?: () => void;
}

export interface BarcodeScannerModalProps {
  isOpen: boolean;
  onClose: () => void;
  mode: 'single' | 'continuous';
  title?: string;
  /** En POS, pausa el escaneo mientras hay un modal de variante, forma de venta o peso abierto. */
  paused?: boolean;
  /** Promesa de cámara iniciada al tocar el botón (para mantener el gesto de usuario en iPhone). */
  initialStreamPromise?: Promise<MediaStream> | null;
  onDetected: (code: string) => void | Promise<void>;
  /** Aviso en pantalla para modo continuo (producto agregado con cantidad y botones - / +, o aviso de error). */
  continuousFeedback?: ContinuousScanFeedback | null;
  onManualEntry?: () => void;
}

const CONSECUTIVE_FRAMES_REQUIRED = 2;
const ABSENT_RESET_MS = 1000;
const SCAN_INTERVAL_MS = 120;

export const BarcodeScannerModal: React.FC<BarcodeScannerModalProps> = ({
  isOpen,
  onClose,
  mode,
  title = 'Escanear código de barras',
  paused = false,
  initialStreamPromise = null,
  onDetected,
  continuousFeedback = null,
  onManualEntry,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const decoderRef = useRef<ActiveBarcodeDecoder | null>(null);
  const scanTimerRef = useRef<number | null>(null);
  const isDecodingFrameRef = useRef(false);
  const isHandlingCallbackRef = useRef(false);
  const isMountedRef = useRef(true);
  const consumedInitialPromiseRef = useRef<Promise<MediaStream> | null>(null);

  // Confirmación de 2 cuadros seguidos + control de salida del marco >= 1 s en modo continuo
  const lastFrameCodeRef = useRef<string | null>(null);
  const consecutiveHitsRef = useRef<number>(0);
  const activeCodeInFrameRef = useRef<string | null>(null);
  const absentSinceRef = useRef<number | null>(null);
  const didCompleteSingleRef = useRef(false);

  const onDetectedRef = useRef(onDetected);
  const onCloseRef = useRef(onClose);
  const pausedRef = useRef(paused);

  useEffect(() => {
    onDetectedRef.current = onDetected;
  }, [onDetected]);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);

  const [status, setStatus] = useState<
    'loading' | 'ready' | 'denied' | 'no_camera' | 'chunk_error' | 'error'
  >('loading');
  const [errorDetail, setErrorDetail] = useState<string>('');
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [decoderEngine, setDecoderEngine] = useState<'native' | 'wasm' | null>(null);
  const [retryNonce, setRetryNonce] = useState(0);

  const stopAllCameraResources = useCallback(() => {
    if (scanTimerRef.current !== null) {
      window.clearTimeout(scanTimerRef.current);
      scanTimerRef.current = null;
    }
    isDecodingFrameRef.current = false;
    const activeStream = streamRef.current;
    if (activeStream) {
      activeStream.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // ignore
        }
      });
      streamRef.current = null;
    }
    if (videoRef.current) {
      try {
        videoRef.current.pause();
        videoRef.current.srcObject = null;
      } catch {
        // ignore
      }
    }
    setTorchOn(false);
    setTorchSupported(false);
  }, []);

  const resetDetectionRefs = useCallback(() => {
    lastFrameCodeRef.current = null;
    consecutiveHitsRef.current = 0;
    activeCodeInFrameRef.current = null;
    absentSinceRef.current = null;
    didCompleteSingleRef.current = false;
    isHandlingCallbackRef.current = false;
  }, []);

  const handleCloseClean = useCallback(() => {
    stopAllCameraResources();
    resetDetectionRefs();
    onCloseRef.current();
  }, [resetDetectionRefs, stopAllCameraResources]);

  const handleManualExit = useCallback(() => {
    stopAllCameraResources();
    resetDetectionRefs();
    onCloseRef.current();
    if (onManualEntry) {
      window.setTimeout(() => onManualEntry(), 40);
    }
  }, [onManualEntry, resetDetectionRefs, stopAllCameraResources]);

  const toggleTorch = useCallback(async () => {
    const stream = streamRef.current;
    if (!stream) return;
    const track = stream.getVideoTracks()[0];
    if (!track || typeof track.applyConstraints !== 'function') return;
    const next = !torchOn;
    try {
      await track.applyConstraints({
        advanced: [{ torch: next } as MediaTrackConstraintSet],
      });
      setTorchOn(next);
    } catch {
      setTorchSupported(false);
    }
  }, [torchOn]);

  // Apagar la cámara automáticamente al cambiar de pestaña, bloquear el teléfono o navegar
  useEffect(() => {
    if (!isOpen) return;

    const handleVisibilityChange = () => {
      if (document.hidden) {
        handleCloseClean();
      }
    };
    const handlePageHide = () => {
      handleCloseClean();
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !pausedRef.current) {
        e.preventDefault();
        handleCloseClean();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pagehide', handlePageHide);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pagehide', handlePageHide);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, handleCloseClean]);

  // Pausar o reanudar video cuando un modal de elección (variante/forma/peso) se abre en POS
  useEffect(() => {
    if (!isOpen || status !== 'ready') return;
    const video = videoRef.current;
    if (!video) return;

    if (paused) {
      try {
        video.pause();
      } catch {
        // ignore
      }
      // Al pausar por un selector, limpiar el estado del marco para que al volver pueda leer limpio
      lastFrameCodeRef.current = null;
      consecutiveHitsRef.current = 0;
    } else {
      video.play().catch(() => {});
    }
  }, [isOpen, paused, status]);

  // Ciclo principal de apertura de cámara y lector
  useEffect(() => {
    isMountedRef.current = true;

    if (!isOpen) {
      stopAllCameraResources();
      resetDetectionRefs();
      return;
    }

    let cancelled = false;
    resetDetectionRefs();
    setStatus('loading');
    setErrorDetail('');

    const init = async () => {
      const useInitial =
        retryNonce === 0 &&
        initialStreamPromise &&
        consumedInitialPromiseRef.current !== initialStreamPromise;

      const streamPromise = useInitial
        ? initialStreamPromise
        : requestRearCameraStream();

      if (useInitial && initialStreamPromise) {
        consumedInitialPromiseRef.current = initialStreamPromise;
      }

      // Cargar el decodificador (nativo o zxing-wasm local) en paralelo con el stream
      const decoderPromise = createBarcodeDecoder();

      let stream: MediaStream;
      try {
        stream = await streamPromise;
      } catch (err: any) {
        if (cancelled || !isMountedRef.current) return;
        const name = String(err?.name || '');
        if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
          setStatus('denied');
        } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
          setStatus('no_camera');
        } else {
          setStatus('error');
          setErrorDetail(
            err?.message || 'No se pudo iniciar la cámara. Revisá que no esté usada por otra aplicación.',
          );
        }
        return;
      }

      if (cancelled || !isMountedRef.current) {
        stream.getTracks().forEach((t) => {
          try {
            t.stop();
          } catch {
            // ignore
          }
        });
        return;
      }

      streamRef.current = stream;

      // Detectar soporte de linterna (torch)
      const videoTrack = stream.getVideoTracks()[0];
      if (videoTrack && typeof videoTrack.getCapabilities === 'function') {
        try {
          const caps = videoTrack.getCapabilities() as { torch?: boolean };
          setTorchSupported(Boolean(caps?.torch));
        } catch {
          setTorchSupported(false);
        }
      }

      let decoder: ActiveBarcodeDecoder;
      try {
        decoder = await decoderPromise;
      } catch (err: unknown) {
        if (cancelled || !isMountedRef.current) return;
        stopAllCameraResources();
        if (isChunkLoadError(err)) {
          setStatus('chunk_error');
        } else {
          setStatus('error');
          setErrorDetail('No se pudo preparar el lector de códigos en este navegador.');
        }
        return;
      }

      if (cancelled || !isMountedRef.current) {
        stopAllCameraResources();
        return;
      }

      decoderRef.current = decoder;
      setDecoderEngine(decoder.engine);

      const video = videoRef.current;
      if (video) {
        video.setAttribute('playsinline', 'true');
        video.setAttribute('webkit-playsinline', 'true');
        video.muted = true;
        video.srcObject = stream;
        try {
          await video.play();
        } catch {
          // Algunos navegadores resuelven play al cargar metadata
        }
      }

      if (cancelled || !isMountedRef.current) {
        stopAllCameraResources();
        return;
      }

      setStatus('ready');

      const scheduleNextTick = () => {
        if (cancelled || !isMountedRef.current) return;
        scanTimerRef.current = window.setTimeout(() => {
          void scanTick();
        }, SCAN_INTERVAL_MS);
      };

      const scanTick = async () => {
        if (cancelled || !isMountedRef.current) return;
        if (didCompleteSingleRef.current) return;

        if (pausedRef.current || isHandlingCallbackRef.current || isDecodingFrameRef.current) {
          scheduleNextTick();
          return;
        }

        const vid = videoRef.current;
        const activeDecoder = decoderRef.current;
        if (!vid || !activeDecoder || vid.readyState < 2 || vid.videoWidth === 0 || vid.videoHeight === 0) {
          scheduleNextTick();
          return;
        }

        isDecodingFrameRef.current = true;
        try {
          let canvas = canvasRef.current;
          if (!canvas) {
            canvas = document.createElement('canvas');
            canvasRef.current = canvas;
          }

          // Escalar el cuadro manteniendo nitidez suficiente para EAN-13 / Code 128 sin saturar CPU móvil
          const maxDim = 960;
          const scale = Math.min(1, maxDim / Math.max(vid.videoWidth, vid.videoHeight));
          const w = Math.max(1, Math.round(vid.videoWidth * scale));
          const h = Math.max(1, Math.round(vid.videoHeight * scale));
          if (canvas.width !== w || canvas.height !== h) {
            canvas.width = w;
            canvas.height = h;
          }

          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          if (!ctx) return;
          ctx.drawImage(vid, 0, 0, w, h);

          const rawCode = await activeDecoder.decodeFromCanvas(canvas, ctx);
          if (cancelled || !isMountedRef.current || pausedRef.current) return;

          const now = Date.now();

          if (!rawCode) {
            lastFrameCodeRef.current = null;
            consecutiveHitsRef.current = 0;

            if (mode === 'continuous' && activeCodeInFrameRef.current !== null) {
              if (absentSinceRef.current === null) {
                absentSinceRef.current = now;
              } else if (now - absentSinceRef.current >= ABSENT_RESET_MS) {
                activeCodeInFrameRef.current = null;
                absentSinceRef.current = null;
              }
            }
            return;
          }

          // Código detectado en este cuadro
          if (mode === 'continuous' && rawCode === activeCodeInFrameRef.current) {
            // Sigue el mismo código frente a la cámara: NO volver a contar
            absentSinceRef.current = null;
            lastFrameCodeRef.current = rawCode;
            consecutiveHitsRef.current = CONSECUTIVE_FRAMES_REQUIRED;
            return;
          }

          // Exigir 2 cuadros seguidos con el mismo código antes de aceptarlo
          if (lastFrameCodeRef.current === rawCode) {
            consecutiveHitsRef.current += 1;
          } else {
            lastFrameCodeRef.current = rawCode;
            consecutiveHitsRef.current = 1;
          }

          if (consecutiveHitsRef.current < CONSECUTIVE_FRAMES_REQUIRED) {
            return;
          }

          // Código confirmado en 2 cuadros seguidos
          if (mode === 'single') {
            didCompleteSingleRef.current = true;
            if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
              try {
                navigator.vibrate(50);
              } catch {
                // ignore
              }
            }
            stopAllCameraResources();
            onCloseRef.current();
            await onDetectedRef.current(rawCode);
            return;
          }

          // Modo continuo (POS)
          activeCodeInFrameRef.current = rawCode;
          absentSinceRef.current = null;
          isHandlingCallbackRef.current = true;
          try {
            await onDetectedRef.current(rawCode);
          } finally {
            isHandlingCallbackRef.current = false;
          }
        } catch {
          // Ignorar error transitorio de cuadro y continuar leyendo
        } finally {
          isDecodingFrameRef.current = false;
          if (!cancelled && isMountedRef.current && !didCompleteSingleRef.current) {
            scheduleNextTick();
          }
        }
      };

      scheduleNextTick();
    };

    void init();

    return () => {
      cancelled = true;
      isMountedRef.current = false;
      stopAllCameraResources();
    };
  }, [isOpen, mode, initialStreamPromise, retryNonce, resetDetectionRefs, stopAllCameraResources]);

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      data-testid="barcode-scanner-modal"
      data-engine={decoderEngine || 'loading'}
      className={`fixed inset-0 z-[80] bg-black/95 flex flex-col text-white ${
        paused ? 'hidden' : ''
      }`}
    >
      {/* Encabezado superior */}
      <div className="shrink-0 flex items-center justify-between gap-2 px-4 py-3 bg-black/70 border-b border-white/10">
        <div className="min-w-0">
          <h2 className="text-sm sm:text-base font-bold text-white truncate">{title}</h2>
          <p className="text-xs text-white/75 truncate">
            {mode === 'continuous'
              ? 'Apuntá al código. Podés escanear varios productos seguidos.'
              : 'Centrá el código de barras o QR dentro del marco.'}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {status === 'ready' && torchSupported && (
            <button
              type="button"
              data-testid="barcode-scanner-torch-btn"
              onClick={toggleTorch}
              aria-pressed={torchOn}
              aria-label={torchOn ? 'Apagar linterna' : 'Encender linterna'}
              className={`min-h-[44px] px-3 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                torchOn
                  ? 'bg-amber-400 text-black border-amber-300'
                  : 'bg-white/10 text-white border-white/20 hover:bg-white/20'
              }`}
            >
              <Flashlight size={18} weight={torchOn ? 'fill' : 'regular'} />
              <span className="hidden sm:inline">{torchOn ? 'Linterna activa' : 'Linterna'}</span>
            </button>
          )}

          <button
            type="button"
            data-testid="barcode-scanner-close-btn"
            onClick={handleCloseClean}
            aria-label="Cerrar escáner"
            className="min-h-[44px] min-w-[44px] rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 text-white flex items-center justify-center cursor-pointer transition-colors"
          >
            <X size={20} weight="bold" />
          </button>
        </div>
      </div>

      {/* Área de cámara */}
      <div className="relative flex-1 min-h-0 flex items-center justify-center overflow-hidden bg-black">
        <video
          ref={videoRef}
          data-testid="barcode-scanner-video"
          playsInline
          muted
          autoPlay
          className={`w-full h-full object-cover ${status === 'ready' ? 'opacity-100' : 'opacity-0'}`}
        />

        {/* Marco guía */}
        {status === 'ready' && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 flex items-center justify-center p-6"
          >
            <div className="relative w-full max-w-sm aspect-[16/10] rounded-2xl shadow-[0_0_0_9999px_rgba(0,0,0,0.48)] border border-white/30">
              <span className="absolute -top-0.5 -left-0.5 w-7 h-7 border-t-4 border-l-4 border-emerald-400 rounded-tl-xl" />
              <span className="absolute -top-0.5 -right-0.5 w-7 h-7 border-t-4 border-r-4 border-emerald-400 rounded-tr-xl" />
              <span className="absolute -bottom-0.5 -left-0.5 w-7 h-7 border-b-4 border-l-4 border-emerald-400 rounded-bl-xl" />
              <span className="absolute -bottom-0.5 -right-0.5 w-7 h-7 border-b-4 border-r-4 border-emerald-400 rounded-br-xl" />
              <div className="absolute inset-x-4 top-1/2 -translate-y-1/2 h-0.5 bg-emerald-400/75 rounded-full" />
            </div>
          </div>
        )}

        {/* Cargando cámara / lector */}
        {status === 'loading' && (
          <div
            data-testid="barcode-scanner-loading"
            className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-6 text-center bg-black/90"
          >
            <CircleNotch size={34} className="animate-spin text-emerald-400" />
            <p className="text-sm font-semibold text-white">Preparando la cámara…</p>
            <p className="text-xs text-white/75 max-w-xs">
              Si tu teléfono pide permiso, tocá «Permitir» para leer el código.
            </p>
          </div>
        )}

        {/* Permiso negado */}
        {status === 'denied' && (
          <div
            role="alert"
            data-testid="barcode-scanner-denied"
            className="absolute inset-0 flex items-center justify-center p-5 bg-nx-bg/95 text-nx-ink"
          >
            <div className="w-full max-w-sm rounded-2xl border border-nx-border-strong bg-nx-surface p-5 space-y-4 shadow-xl">
              <div className="flex items-start gap-3">
                <WarningCircle size={24} weight="fill" className="text-amber-500 shrink-0 mt-0.5" />
                <div className="space-y-1.5">
                  <h3 className="text-sm font-bold text-nx-ink">Permiso de cámara bloqueado</h3>
                  <p className="text-xs text-nx-ink-2 leading-relaxed">
                    Para escanear códigos, activá el permiso de cámara en tu navegador:
                  </p>
                  <ol className="list-decimal list-inside text-xs text-nx-ink-2 space-y-1">
                    <li>Tocá el ícono de ajustes o candado junto a la dirección web.</li>
                    <li>Entrá a <strong>Permisos</strong> y activá <strong>Cámara</strong>.</li>
                    <li>Tocá <strong>Reintentar</strong> o recargá la página.</li>
                  </ol>
                </div>
              </div>
              <div className="flex flex-col sm:flex-row gap-2">
                <button
                  type="button"
                  onClick={() => setRetryNonce((n) => n + 1)}
                  className="flex-1 min-h-[44px] px-4 rounded-xl bg-nx-btn-primary-bg text-nx-btn-primary-ink text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <ArrowClockwise size={15} weight="bold" />
                  <span>Reintentar</span>
                </button>
                <button
                  type="button"
                  onClick={handleManualExit}
                  className="flex-1 min-h-[44px] px-4 rounded-xl border border-nx-border-strong bg-nx-surface-2 text-nx-ink text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Keyboard size={15} />
                  <span>Escribir el código</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Error de descarga por versión nueva (chunk / WASM desactualizado) */}
        {status === 'chunk_error' && (
          <div className="absolute inset-0 flex items-center justify-center p-5 bg-nx-bg/95 text-nx-ink">
            <NewVersionNoticeCard onClose={handleCloseClean} />
          </div>
        )}

        {/* Sin cámara o error genérico */}
        {(status === 'no_camera' || status === 'error') && (
          <div
            role="alert"
            data-testid="barcode-scanner-error"
            className="absolute inset-0 flex items-center justify-center p-5 bg-nx-bg/95 text-nx-ink"
          >
            <div className="w-full max-w-sm rounded-2xl border border-nx-border-strong bg-nx-surface p-5 space-y-4 shadow-xl">
              <div className="flex items-start gap-3">
                <WarningCircle size={24} weight="fill" className="text-red-500 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <h3 className="text-sm font-bold text-nx-ink">
                    {status === 'no_camera'
                      ? 'No detectamos una cámara disponible'
                      : 'No pudimos abrir la cámara'}
                  </h3>
                  <p className="text-xs text-nx-ink-2 leading-relaxed">
                    {status === 'no_camera'
                      ? 'Podés escribir el código manualmente o usar una pistola lectora.'
                      : errorDetail}
                  </p>
                </div>
              </div>
              <div className="flex flex-col sm:flex-row gap-2">
                {status === 'error' && (
                  <button
                    type="button"
                    onClick={() => setRetryNonce((n) => n + 1)}
                    className="flex-1 min-h-[44px] px-4 rounded-xl bg-nx-btn-primary-bg text-nx-btn-primary-ink text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <ArrowClockwise size={15} weight="bold" />
                    <span>Reintentar</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleManualExit}
                  className="flex-1 min-h-[44px] px-4 rounded-xl border border-nx-border-strong bg-nx-surface-2 text-nx-ink text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Keyboard size={15} />
                  <span>Escribir el código</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Aviso flotante de modo continuo (producto agregado con - / + o aviso de error) */}
        {mode === 'continuous' && continuousFeedback && status === 'ready' && (
          <div className="absolute inset-x-3 bottom-3 z-10 flex justify-center">
            <div
              role={continuousFeedback.kind === 'added' ? 'status' : 'alert'}
              data-testid="barcode-scanner-continuous-feedback"
              className={`w-full max-w-md rounded-2xl border p-3.5 shadow-2xl backdrop-blur-md flex items-center justify-between gap-3 ${
                continuousFeedback.kind === 'added'
                  ? 'bg-emerald-950/90 border-emerald-500/60 text-white'
                  : continuousFeedback.kind === 'warning'
                    ? 'bg-amber-950/90 border-amber-400/60 text-amber-50'
                    : 'bg-red-950/90 border-red-400/60 text-red-50'
              }`}
            >
              <div className="flex items-start gap-2.5 min-w-0">
                {continuousFeedback.kind === 'added' ? (
                  <CheckCircle
                    size={20}
                    weight="fill"
                    className="text-emerald-400 shrink-0 mt-0.5"
                  />
                ) : (
                  <WarningCircle
                    size={20}
                    weight="fill"
                    className={
                      continuousFeedback.kind === 'warning'
                        ? 'text-amber-300 shrink-0 mt-0.5'
                        : 'text-red-300 shrink-0 mt-0.5'
                    }
                  />
                )}
                <div className="min-w-0">
                  <p className="text-xs sm:text-sm font-bold leading-snug break-words">
                    {continuousFeedback.title}
                  </p>
                  {continuousFeedback.subtitle && (
                    <p className="text-xs opacity-85 leading-snug break-words mt-0.5">
                      {continuousFeedback.subtitle}
                    </p>
                  )}
                </div>
              </div>

              {continuousFeedback.kind === 'added' &&
                continuousFeedback.canAdjust &&
                typeof continuousFeedback.quantity === 'number' && (
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      data-testid="barcode-scanner-qty-minus"
                      onClick={continuousFeedback.onDecrement}
                      aria-label="Restar una unidad"
                      className="min-h-[40px] min-w-[40px] rounded-xl bg-white/15 hover:bg-white/25 border border-white/25 text-white flex items-center justify-center cursor-pointer"
                    >
                      <Minus size={16} weight="bold" />
                    </button>
                    <span
                      data-testid="barcode-scanner-qty-value"
                      className="min-w-[28px] text-center text-sm font-extrabold tabular-nums text-white"
                    >
                      {continuousFeedback.quantity}
                    </span>
                    <button
                      type="button"
                      data-testid="barcode-scanner-qty-plus"
                      onClick={continuousFeedback.onIncrement}
                      aria-label="Sumar una unidad"
                      className="min-h-[40px] min-w-[40px] rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black flex items-center justify-center cursor-pointer"
                    >
                      <Plus size={16} weight="bold" />
                    </button>
                  </div>
                )}
            </div>
          </div>
        )}
      </div>

      {/* Pie fijo con salida "Escribir el código" */}
      <div className="shrink-0 px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] bg-black/80 border-t border-white/10 flex items-center justify-center gap-3">
        <button
          type="button"
          data-testid="barcode-scanner-manual-btn"
          onClick={handleManualExit}
          className="min-h-[44px] px-4 rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-2 cursor-pointer transition-colors"
        >
          <Keyboard size={18} />
          <span>Escribir el código</span>
        </button>
      </div>
    </div>
  );
};
