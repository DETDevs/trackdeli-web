import React, { useCallback, useState } from 'react';
import { createPortal } from 'react-dom';
import { Camera, CircleNotch } from '@phosphor-icons/react';
import {
  requestRearCameraStream,
  useCameraScannerSupport,
} from '../../hooks/useCameraScannerSupport';
import type { ContinuousScanFeedback } from './BarcodeScannerModal';
import { ChunkLoadErrorBoundary } from './ChunkLoadErrorBoundary';

const LazyBarcodeScannerModal = React.lazy(() =>
  import('./BarcodeScannerModal').then((m) => ({ default: m.BarcodeScannerModal })),
);

export interface BarcodeScanButtonProps {
  mode?: 'single' | 'continuous';
  title?: string;
  label?: string;
  /** Muestra solo ícono en pantallas muy compactas (siempre con aria-label y title). */
  compact?: boolean;
  disabled?: boolean;
  paused?: boolean;
  className?: string;
  testId?: string;
  continuousFeedback?: ContinuousScanFeedback | null;
  onDetected: (code: string) => void | Promise<void>;
  onManualEntry?: () => void;
  onOpenChange?: (open: boolean) => void;
}

/**
 * 407a · Botón único reutilizable "Escanear" con carga lazy del modal y del lector.
 * Se oculta automáticamente si no hay cámara o si no se está en HTTPS / localhost.
 */
export const BarcodeScanButton: React.FC<BarcodeScanButtonProps> = ({
  mode = 'single',
  title = 'Escanear código de barras',
  label = 'Escanear',
  compact = false,
  disabled = false,
  paused = false,
  className,
  testId = 'barcode-scan-btn',
  continuousFeedback = null,
  onDetected,
  onManualEntry,
  onOpenChange,
}) => {
  const isSupported = useCameraScannerSupport();
  const [isOpen, setIsOpen] = useState(false);
  const [streamPromise, setStreamPromise] = useState<Promise<MediaStream> | null>(null);

  const handleOpen = useCallback(() => {
    if (disabled) return;
    // Solicitar permiso de cámara directamente en el evento de toque (requerido por iPhone Safari)
    const pending = requestRearCameraStream();
    // Evitar unhandledRejection si el modal tarda un tick en montarse
    pending.catch(() => {});
    setStreamPromise(pending);
    setIsOpen(true);
    onOpenChange?.(true);
  }, [disabled, onOpenChange]);

  const stopPendingStream = useCallback((pending: Promise<MediaStream> | null) => {
    if (!pending) return;
    pending
      .then((stream) => {
        stream.getTracks().forEach((t) => {
          try {
            t.stop();
          } catch {
            // ignore
          }
        });
      })
      .catch(() => {});
  }, []);

  const handleClose = useCallback(() => {
    stopPendingStream(streamPromise);
    setIsOpen(false);
    setStreamPromise(null);
    onOpenChange?.(false);
  }, [onOpenChange, stopPendingStream, streamPromise]);

  if (!isSupported) {
    return null;
  }

  return (
    <>
      <button
        type="button"
        data-testid={testId}
        disabled={disabled}
        onClick={handleOpen}
        title={label}
        aria-label={label}
        className={
          className ||
          (compact
            ? 'h-10 px-2.5 rounded-lg border border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2 text-xs font-semibold text-nx-ink inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-50 transition-colors'
            : 'h-11 px-3 rounded-xl border border-nx-border-strong bg-nx-surface hover:bg-nx-surface-2 text-xs font-semibold text-nx-ink inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-50 transition-colors')
        }
      >
        <Camera size={compact ? 15 : 16} weight="bold" />
        {!compact && <span>{label}</span>}
      </button>

      {isOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <ChunkLoadErrorBoundary
            variant="overlay"
            onClose={handleClose}
            onError={() => stopPendingStream(streamPromise)}
          >
            <React.Suspense
              fallback={
                <div
                  role="dialog"
                  aria-modal="true"
                  aria-label={title}
                  className="fixed inset-0 z-[80] bg-black/95 flex flex-col items-center justify-center gap-3 text-white px-6 text-center"
                >
                  <CircleNotch size={34} className="animate-spin text-emerald-400" />
                  <p className="text-sm font-semibold">Preparando la cámara…</p>
                </div>
              }
            >
              <LazyBarcodeScannerModal
                isOpen={isOpen}
                onClose={handleClose}
                mode={mode}
                title={title}
                paused={paused}
                initialStreamPromise={streamPromise}
                onDetected={onDetected}
                continuousFeedback={continuousFeedback}
                onManualEntry={onManualEntry}
              />
            </React.Suspense>
          </ChunkLoadErrorBoundary>,
          document.body,
        )}
    </>
  );
};
