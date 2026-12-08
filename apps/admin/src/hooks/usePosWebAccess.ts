import { useState, useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { getWebBillingStatus, type WebBillingStatusResponse } from 'api-client';
import { useAuthStore } from '../store/auth.store';
import { useMyProducts } from './useMyProducts';

export function usePosWebAccess() {
  const user = useAuthStore((s) => s.user);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const isSuperAdmin = user?.role === 'SUPERADMIN';
  const isVendedor = user?.role === 'VENDEDOR';
  const isPreventista = user?.role === 'PREVENTISTA';

  const {
    data: productsData,
    hasPreventa: productHasPreventa,
    hasPreventaHistory,
    isPreventaReadOnly,
  } = useMyProducts(!isSuperAdmin);

  const isDeliveryActive =
    isSuperAdmin || productsData?.products?.DELIVERY?.status === 'ACTIVE';

  const isPosActive =
    isSuperAdmin || productsData?.products?.POS?.status === 'ACTIVE';

  const hasPreventa = isSuperAdmin || productHasPreventa;

  const [isAccessDisabledByEvent, setIsAccessDisabledByEvent] = useState(false);

  useEffect(() => {
    setIsAccessDisabledByEvent(false);
  }, [user?.businessId]);

  useEffect(() => {
    const handleDisabled = () => {
      setIsAccessDisabledByEvent(true);
    };
    const handleBranchSwitched = () => {
      setIsAccessDisabledByEvent(false);
    };

    window.addEventListener('trackdeli:web_access_disabled', handleDisabled);
    window.addEventListener('trackdeli:branch_switched', handleBranchSwitched);
    return () => {
      window.removeEventListener('trackdeli:web_access_disabled', handleDisabled);
      window.removeEventListener('trackdeli:branch_switched', handleBranchSwitched);
    };
  }, []);

  // Para negocios con solo Delivery (isPosActive = false), VENDEDOR o PREVENTISTA (sin permiso en web-billing/status), no se ejecuta la consulta
  const query = useQuery<WebBillingStatusResponse>({
    queryKey: ['pos', 'web-billing', 'status'],
    queryFn: () => getWebBillingStatus(),
    enabled: Boolean(
      isAuthenticated && isPosActive && !isSuperAdmin && !isVendedor && !isPreventista,
    ),
    staleTime: 30000,
    refetchOnWindowFocus: true,
    retry: 1,
  });

  const isErrorCodeDisabled =
    !isVendedor &&
    !isPreventista &&
    ((query.error as any)?.response?.data?.code === 'WEB_ACCESS_DISABLED' ||
      (query.error as any)?.response?.status === 403);

  let webAdminEnabled = true;
  let webBillingEnabled = false;

  if (isSuperAdmin) {
    webAdminEnabled = true;
    webBillingEnabled = true;
  } else if (isPreventista) {
    webAdminEnabled = false;
    webBillingEnabled = false;
  } else if (!isPosActive) {
    webAdminEnabled = false;
    webBillingEnabled = false;
  } else if (isVendedor) {
    webAdminEnabled = !isAccessDisabledByEvent;
    webBillingEnabled = false;
  } else if (isAccessDisabledByEvent || isErrorCodeDisabled) {
    webAdminEnabled = false;
    webBillingEnabled = false;
  } else if (query.data) {
    webAdminEnabled = query.data.webAdminEnabled ?? true;
    webBillingEnabled = query.data.enabled ?? false;
  }

  // Roles autorizados para cobrar: SUPERADMIN, ENCARGADO, CAJERO (no REPARTIDOR, VENDEDOR ni PREVENTISTA)
  const canCobrar = Boolean(
    !isPreventista &&
      (isSuperAdmin ||
        user?.role === 'ENCARGADO' ||
        user?.role === 'CAJERO' ||
        user?.role === 'ADMIN' ||
        !user?.role),
  );

  return {
    isPosActive,
    isDeliveryActive,
    hasPreventa,
    hasPreventaHistory,
    isPreventaReadOnly: isSuperAdmin ? false : isPreventaReadOnly,
    webAdminEnabled,
    webBillingEnabled,
    canCobrar,
    isLoading:
      isPosActive && !isSuperAdmin && !isVendedor && !isPreventista ? query.isLoading : false,
    statusData: query.data,
    refetch: query.refetch,
  };
}
