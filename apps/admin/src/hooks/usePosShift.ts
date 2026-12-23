import { useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  getCashRegisterStatus,
  openCashRegister,
  closeCashRegister,
  closeCashRegisterById,
  addCashMovement,
  type CashRegisterStatusResponse,
  type OpenCashRegisterDto,
  type CloseCashRegisterDto,
  type CashMovementDto,
  type OtherOpenWebRegisterItem,
} from 'api-client';
import { useAuthStore } from '../store/auth.store';
import { getStoredWebDeviceHeaders } from './usePosWebDevice';

export function usePosShift(enabled: boolean = true) {
  const queryClient = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const businessId = user?.businessId || null;
  const userId = user?.id || null;

  // 405b: Siempre consultar la caja actual del usuario en el servidor (sin decidir con localStorage).
  const statusQuery = useQuery<CashRegisterStatusResponse>({
    queryKey: ['pos', 'cash-register', 'status', businessId, userId],
    queryFn: () => getCashRegisterStatus(undefined, getStoredWebDeviceHeaders(businessId)),
    enabled,
    staleTime: 0,
    refetchOnMount: 'always',
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
  });

  // 405b: Refrescar también al volver a la pestaña (visibilitychange)
  const refetchStatus = statusQuery.refetch;
  useEffect(() => {
    if (!enabled || typeof document === 'undefined') return;
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void refetchStatus();
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [enabled, refetchStatus]);

  const invalidateShiftQueries = () => {
    queryClient.invalidateQueries({ queryKey: ['pos', 'cash-register', 'status'] });
    queryClient.invalidateQueries({ queryKey: ['pos', 'web-billing', 'status'] });
    queryClient.invalidateQueries({ queryKey: ['pos', 'cash-registers', 'open-list'] });
    queryClient.invalidateQueries({ queryKey: ['backoffice'] });
  };

  const openMutation = useMutation({
    mutationFn: ({
      dto,
      deviceHeaders,
    }: {
      dto: OpenCashRegisterDto;
      deviceHeaders?: { 'X-Device-Id'?: string; 'X-Device-Secret'?: string; 'Idempotency-Key'?: string };
    }) => openCashRegister(dto, { ...getStoredWebDeviceHeaders(businessId), ...(deviceHeaders || {}) }),
    onSuccess: () => {
      invalidateShiftQueries();
    },
    onError: (err: any) => {
      if (err?.response?.data?.code === 'WEB_REGISTER_ALREADY_OPEN') {
        invalidateShiftQueries();
      }
    },
  });

  const closeMutation = useMutation({
    mutationFn: ({
      dto,
      deviceHeaders,
    }: {
      dto: CloseCashRegisterDto;
      deviceHeaders?: { 'X-Device-Id'?: string; 'X-Device-Secret'?: string; 'Idempotency-Key'?: string };
    }) => closeCashRegister(dto, { ...getStoredWebDeviceHeaders(businessId), ...(deviceHeaders || {}) }),
    onSuccess: () => {
      invalidateShiftQueries();
    },
  });

  const closeByIdMutation = useMutation({
    mutationFn: ({
      id,
      dto,
      deviceHeaders,
    }: {
      id: string;
      dto: CloseCashRegisterDto;
      deviceHeaders?: { 'X-Device-Id'?: string; 'X-Device-Secret'?: string; 'Idempotency-Key'?: string };
    }) =>
      closeCashRegisterById(id, dto, {
        deviceHeaders: { ...getStoredWebDeviceHeaders(businessId), ...(deviceHeaders || {}) },
      }),
    onSuccess: () => {
      invalidateShiftQueries();
    },
  });

  const movementMutation = useMutation({
    mutationFn: ({
      dto,
      deviceHeaders,
    }: {
      dto: CashMovementDto;
      deviceHeaders?: { 'X-Device-Id'?: string; 'X-Device-Secret'?: string; 'Idempotency-Key'?: string };
    }) => addCashMovement(dto, { ...getStoredWebDeviceHeaders(businessId), ...(deviceHeaders || {}) }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['pos', 'cash-register', 'status'] });
      queryClient.invalidateQueries({ queryKey: ['backoffice'] });
    },
  });

  const shiftId = statusQuery.data?.shiftId || null;
  const isOpen = Boolean(statusQuery.data?.isOpen);
  const otherOpenWebRegisters: OtherOpenWebRegisterItem[] = Array.isArray(
    statusQuery.data?.otherOpenWebRegisters,
  )
    ? statusQuery.data.otherOpenWebRegisters
    : Array.isArray(statusQuery.data?.shift?.otherOpenWebRegisters)
      ? statusQuery.data.shift.otherOpenWebRegisters
      : [];

  return {
    statusData: statusQuery.data,
    isOpen,
    shiftId,
    openedAt: statusQuery.data?.openedAt || null,
    cashierName: statusQuery.data?.cashierName || null,
    otherOpenWebRegisters,
    isLoading: statusQuery.isLoading,
    isFetching: statusQuery.isFetching,
    isError: statusQuery.isError,
    error: statusQuery.error,
    refetch: statusQuery.refetch,
    openShift: openMutation.mutateAsync,
    isOpening: openMutation.isPending,
    openError: openMutation.error,
    closeShift: closeMutation.mutateAsync,
    isClosing: closeMutation.isPending,
    closeError: closeMutation.error,
    closeShiftById: closeByIdMutation.mutateAsync,
    isClosingById: closeByIdMutation.isPending,
    addMovement: movementMutation.mutateAsync,
    isAddingMovement: movementMutation.isPending,
    movementError: movementMutation.error,
  };
}

