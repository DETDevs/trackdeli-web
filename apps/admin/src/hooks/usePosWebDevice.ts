import { useState, useEffect, useCallback } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { registerWebDevice } from 'api-client';
import { useAuthStore } from '../store/auth.store';

export interface DeviceErrorInfo {
  code: string;
  message: string;
}

export const getDeviceStorageKeys = (bizId?: string | null) => {
  if (!bizId) {
    return {
      idKey: 'trackdeli_pos_device_id',
      secretKey: 'trackdeli_pos_device_secret',
    };
  }
  return {
    idKey: `trackdeli_pos_device_id_${bizId}`,
    secretKey: `trackdeli_pos_device_secret_${bizId}`,
  };
};

export const getStoredWebDeviceHeaders = (
  bizId?: string | null,
): { 'X-Device-Id': string; 'X-Device-Secret': string } | undefined => {
  if (typeof window === 'undefined') return undefined;
  const { idKey, secretKey } = getDeviceStorageKeys(bizId);
  const id = localStorage.getItem(idKey) || (!bizId ? null : localStorage.getItem('trackdeli_pos_device_id'));
  const secret =
    localStorage.getItem(secretKey) || (!bizId ? null : localStorage.getItem('trackdeli_pos_device_secret'));
  if (!id || !secret) return undefined;
  return {
    'X-Device-Id': id,
    'X-Device-Secret': secret,
  };
};

export function usePosWebDevice(enabled: boolean = true) {
  const queryClient = useQueryClient();
  const businessId = useAuthStore((s) => s.user?.businessId);

  // Migración automática de claves legacy al primer arranque con negocio activo
  const getInitialDeviceCredentials = () => {
    if (typeof window === 'undefined') return { id: null, secret: null };
    const { idKey, secretKey } = getDeviceStorageKeys(businessId);

    // Si no existen las claves de este negocio pero existen las legacy, migrar
    if (businessId && !localStorage.getItem(idKey)) {
      const legacyId = localStorage.getItem('trackdeli_pos_device_id');
      const legacySecret = localStorage.getItem('trackdeli_pos_device_secret');
      if (legacyId && legacySecret) {
        localStorage.setItem(idKey, legacyId);
        localStorage.setItem(secretKey, legacySecret);
        localStorage.removeItem('trackdeli_pos_device_id');
        localStorage.removeItem('trackdeli_pos_device_secret');
      }
    }

    return {
      id: localStorage.getItem(idKey),
      secret: localStorage.getItem(secretKey),
    };
  };

  const [deviceId, setDeviceId] = useState<string | null>(() => getInitialDeviceCredentials().id);
  const [deviceSecret, setDeviceSecret] = useState<string | null>(() => getInitialDeviceCredentials().secret);
  const [deviceError, setDeviceError] = useState<DeviceErrorInfo | null>(null);

  // Sincronizar credenciales si el negocio cambia (switch de sucursal)
  useEffect(() => {
    const creds = getInitialDeviceCredentials();
    setDeviceId(creds.id);
    setDeviceSecret(creds.secret);
    setDeviceError(null);
  }, [businessId]);

  // Limpiar credenciales inválidas o revocadas de la sucursal activa
  const clearDevice = useCallback(() => {
    const { idKey, secretKey } = getDeviceStorageKeys(businessId);
    localStorage.removeItem(idKey);
    localStorage.removeItem(secretKey);
    setDeviceId(null);
    setDeviceSecret(null);
  }, [businessId]);

  // 405b: Manejar únicamente WEB_BILLING_DISABLED (ya no se bloquea por dispositivo/navegador)
  const handleDeviceApiError = useCallback((err: any) => {
    const code = err?.response?.data?.code || '';
    if (code === 'WEB_BILLING_DISABLED') {
      setDeviceError({
        code: 'WEB_BILLING_DISABLED',
        message: 'El cobro web no está habilitado para este negocio.',
      });
      queryClient.invalidateQueries({ queryKey: ['pos', 'web-billing', 'status'] });
      return true;
    }
    if (code === 'DEVICE_REVOKED' || code === 'DEVICE_INVALID') {
      clearDevice();
      return false;
    }
    return false;
  }, [clearDevice, queryClient]);

  // 405b: Registro meramente informativo en segundo plano; nunca bloquea el cobro ni la caja.
  useEffect(() => {
    if (!enabled) return;

    const { idKey, secretKey } = getDeviceStorageKeys(businessId);
    const savedId = localStorage.getItem(idKey);
    const savedSecret = localStorage.getItem(secretKey);

    if (savedId && savedSecret) {
      setDeviceId(savedId);
      setDeviceSecret(savedSecret);
      return;
    }

    if (deviceError) return;

    let isMounted = true;
    const registerInformative = async () => {
      try {
        const newDeviceId = typeof crypto !== 'undefined' && crypto.randomUUID
          ? crypto.randomUUID()
          : `web-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;

        const isNarrow = typeof window !== 'undefined' && window.innerWidth < 768;
        const deviceName = isNarrow ? 'Móvil Web' : 'Navegador Web';

        const res = await registerWebDevice({
          deviceId: newDeviceId,
          name: deviceName,
        });

        if (!isMounted) return;

        if (res?.secret) {
          try {
            localStorage.setItem(idKey, newDeviceId);
            localStorage.setItem(secretKey, res.secret);
          } catch {
            // Ignorar si el navegador restringe almacenamiento
          }
          setDeviceId(newDeviceId);
          setDeviceSecret(res.secret);
        }
      } catch (err: any) {
        if (!isMounted) return;
        const code = err?.response?.data?.code || '';
        if (code === 'WEB_BILLING_DISABLED') {
          setDeviceError({
            code: 'WEB_BILLING_DISABLED',
            message: 'El cobro web no está habilitado para este negocio.',
          });
          queryClient.invalidateQueries({ queryKey: ['pos', 'web-billing', 'status'] });
        }
        // 405b: Cualquier otro error de registro informativo se ignora sin bloquear al usuario
      }
    };

    registerInformative();

    return () => {
      isMounted = false;
    };
  }, [enabled, deviceError, businessId, queryClient]);

  const deviceHeaders = deviceId && deviceSecret
    ? {
        'X-Device-Id': deviceId,
        'X-Device-Secret': deviceSecret,
      }
    : undefined;

  return {
    deviceId,
    deviceSecret,
    deviceHeaders,
    // 405b: El navegador siempre está listo para operar mientras el cobro web esté habilitado
    isReady: deviceError?.code !== 'WEB_BILLING_DISABLED',
    isRegistering: false,
    deviceError: deviceError?.code === 'WEB_BILLING_DISABLED' ? deviceError : null,
    clearDevice,
    handleDeviceApiError,
    retryRegistration: () => setDeviceError(null),
  };
}
