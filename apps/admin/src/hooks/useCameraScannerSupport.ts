import { useEffect, useState } from 'react';

let cachedHasCamera: boolean | null = null;

function isCameraApiAvailable(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return false;
  }
  if (!window.isSecureContext) {
    return false;
  }
  return Boolean(
    navigator.mediaDevices &&
      typeof navigator.mediaDevices.getUserMedia === 'function',
  );
}

/**
 * Solicita la cámara trasera directamente dentro del gesto del usuario (clave para iPhone Safari).
 */
export function requestRearCameraStream(): Promise<MediaStream> {
  if (!isCameraApiAvailable()) {
    return Promise.reject(
      Object.assign(new Error('La cámara no está disponible en este navegador.'), {
        name: 'NotSupportedError',
      }),
    );
  }

  return navigator.mediaDevices
    .getUserMedia({
      video: {
        facingMode: { ideal: 'environment' },
        width: { ideal: 1280 },
        height: { ideal: 720 },
      },
      audio: false,
    })
    .catch((err) => {
      // Si el constraint ideal falla por OverconstrainedError, reintentar con video básico
      if (err?.name === 'OverconstrainedError') {
        return navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      }
      throw err;
    });
}

/**
 * 407a · Detecta si el botón Escanear debe mostrarse:
 * - Requiere HTTPS (`isSecureContext`, incluye localhost)
 * - Requiere `navigator.mediaDevices.getUserMedia`
 * - Oculta el botón si el equipo no reporta ninguna cámara (`videoinput`)
 */
export function useCameraScannerSupport(): boolean {
  const [supported, setSupported] = useState<boolean>(() => {
    if (!isCameraApiAvailable()) return false;
    return cachedHasCamera ?? false;
  });

  useEffect(() => {
    if (!isCameraApiAvailable()) {
      cachedHasCamera = false;
      setSupported(false);
      return;
    }

    let cancelled = false;

    const probe = async () => {
      if (typeof navigator.mediaDevices.enumerateDevices !== 'function') {
        cachedHasCamera = true;
        if (!cancelled) setSupported(true);
        return;
      }

      try {
        const devices = await navigator.mediaDevices.enumerateDevices();
        const hasVideoInput = devices.some((d) => d.kind === 'videoinput');
        cachedHasCamera = hasVideoInput;
        if (!cancelled) setSupported(hasVideoInput);
      } catch {
        // Si enumerateDevices falla por política del navegador, permitir intentar con getUserMedia
        cachedHasCamera = true;
        if (!cancelled) setSupported(true);
      }
    };

    void probe();

    const onDeviceChange = () => {
      void probe();
    };
    navigator.mediaDevices.addEventListener?.('devicechange', onDeviceChange);
    return () => {
      cancelled = true;
      navigator.mediaDevices.removeEventListener?.('devicechange', onDeviceChange);
    };
  }, []);

  return supported;
}
