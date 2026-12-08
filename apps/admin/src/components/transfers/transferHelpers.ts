import type { StockTransferStatus } from 'api-client';

export const TRANSFER_STATUS_META: Record<
  StockTransferStatus,
  { label: string; badgeClass: string; dotClass: string }
> = {
  IN_TRANSIT: {
    label: 'En tránsito',
    badgeClass: 'bg-amber-50 text-amber-900 border-amber-200',
    dotClass: 'bg-amber-500',
  },
  RECEIVED: {
    label: 'Recibido',
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    dotClass: 'bg-emerald-500',
  },
  RECEIVED_WITH_DIFF: {
    label: 'Recibido con diferencia',
    badgeClass: 'bg-orange-50 text-orange-900 border-orange-200',
    dotClass: 'bg-orange-500',
  },
  CANCELLED: {
    label: 'Anulado',
    badgeClass: 'bg-gray-100 text-gray-700 border-gray-200',
    dotClass: 'bg-gray-400',
  },
};

export function getTransferStatusMeta(status?: string | null) {
  const key = String(status || '').toUpperCase() as StockTransferStatus;
  return (
    TRANSFER_STATUS_META[key] || {
      label: status || 'Desconocido',
      badgeClass: 'bg-gray-100 text-gray-700 border-gray-200',
      dotClass: 'bg-gray-400',
    }
  );
}
