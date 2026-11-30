import type { PreventaNoOrderReason, PreventaNotDeliveredReason } from 'api-client';

export const PREVENTA_DAYS_ORDER: Array<{
  day: number;
  chip: string;
  label: string;
  lower: string;
}> = [
  { day: 1, chip: 'L', label: 'Lunes', lower: 'lunes' },
  { day: 2, chip: 'M', label: 'Martes', lower: 'martes' },
  { day: 3, chip: 'M', label: 'Miércoles', lower: 'miércoles' },
  { day: 4, chip: 'J', label: 'Jueves', lower: 'jueves' },
  { day: 5, chip: 'V', label: 'Viernes', lower: 'viernes' },
  { day: 6, chip: 'S', label: 'Sábado', lower: 'sábado' },
  { day: 0, chip: 'D', label: 'Domingo', lower: 'domingo' },
];

export const NO_ORDER_REASON_OPTIONS: Array<{
  value: PreventaNoOrderReason;
  label: string;
}> = [
  { value: 'CLOSED', label: 'Cerrado' },
  { value: 'HAS_STOCK', label: 'Tiene producto' },
  { value: 'NO_MONEY', label: 'Sin dinero' },
  { value: 'OWNER_ABSENT', label: 'Dueño ausente' },
  { value: 'OTHER', label: 'Otro' },
];

export const NOT_DELIVERED_REASON_OPTIONS: Array<{
  value: PreventaNotDeliveredReason;
  label: string;
}> = [
  { value: 'CLOSED', label: 'Cerrado' },
  { value: 'REJECTED', label: 'Rechazó' },
  { value: 'NO_MONEY', label: 'Sin dinero' },
  { value: 'OTHER', label: 'Otro' },
];

export function formatNotDeliveredReason(reason: string | null | undefined): string {
  if (!reason) return 'No entregado';
  const [code, ...rest] = reason.split(':');
  const found = NOT_DELIVERED_REASON_OPTIONS.find((o) => o.value === code.trim().toUpperCase());
  const extra = rest.join(':').trim();
  if (found) {
    return extra ? `${found.label}: ${extra}` : found.label;
  }
  return reason;
}

export function extractPreventaApiError(err: any, fallback: string): string {
  const raw = err?.response?.data?.message;
  if (Array.isArray(raw)) return raw.join('. ');
  if (typeof raw === 'string' && raw.trim()) return raw;
  return fallback;
}

export function formatVisitDays(visitDays: number[] | null | undefined): string {
  if (!Array.isArray(visitDays) || visitDays.length === 0) return 'Sin días';
  const ordered = PREVENTA_DAYS_ORDER.filter((d) => visitDays.includes(d.day));
  if (ordered.length === 0) return 'Sin días';
  if (ordered.length === 1) return ordered[0].label;
  if (ordered.length === 2) {
    return `${ordered[0].label} y ${ordered[1].lower}`;
  }
  const head = ordered
    .slice(0, -1)
    .map((d, idx) => (idx === 0 ? d.label : d.lower))
    .join(', ');
  const tail = ordered[ordered.length - 1].lower;
  return `${head} y ${tail}`;
}

export function formatVisitFrequency(freq: string | null | undefined): string {
  return (freq || '').toUpperCase() === 'BIWEEKLY' ? 'Cada 15 días' : 'Semanal';
}

export function formatPriceTier(tier: string | null | undefined): string {
  return (tier || '').toUpperCase() === 'WHOLESALE' ? 'Mayor' : 'Detalle';
}

export function formatPaymentCondition(cond: string | null | undefined): string {
  return (cond || '').toUpperCase() === 'CREDITO' ? 'Crédito' : 'Contado';
}

export function formatNoOrderReason(reason: string | null | undefined): string {
  const found = NO_ORDER_REASON_OPTIONS.find((o) => o.value === reason);
  return found ? found.label : 'Sin pedido';
}

export function formatVisitTime(iso: string | null | undefined): string {
  if (!iso) return '';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '';
  return new Intl.DateTimeFormat('es-NI', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
    timeZone: 'America/Managua',
  }).format(dt);
}

export function formatCordobas(amount: number | null | undefined): string {
  const val = Number(amount ?? 0);
  const safe = Number.isFinite(val) ? val : 0;
  return `C$ ${safe.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function getManaguaTodayYmd(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Managua',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

export function addDaysToYmd(ymd: string, days: number): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec((ymd || '').trim());
  if (!m) return getManaguaTodayYmd();
  const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + days));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

export function formatPreorderStatus(status: string | null | undefined): string {
  switch ((status || '').toUpperCase()) {
    case 'RAISED':
      return 'Levantado';
    case 'PREPARING':
      return 'En preparación';
    case 'READY':
      return 'Listo';
    case 'DELIVERED':
      return 'Entregado';
    case 'PARTIALLY_DELIVERED':
      return 'Entregado parcial';
    case 'NOT_DELIVERED':
      return 'No entregado';
    case 'CANCELLED':
      return 'Cancelado';
    case 'PENDING_SYNC':
      return 'Pendiente de enviar';
    case 'NEEDS_REVIEW':
      return 'Revisar';
    default:
      return status || 'Levantado';
  }
}

export function getPreorderStatusTone(status: string | null | undefined): string {
  switch ((status || '').toUpperCase()) {
    case 'RAISED':
      return 'bg-blue-50 text-blue-800 border-blue-200';
    case 'PREPARING':
      return 'bg-amber-50 text-amber-800 border-amber-200';
    case 'READY':
      return 'bg-indigo-50 text-indigo-800 border-indigo-200';
    case 'DELIVERED':
      return 'bg-emerald-50 text-emerald-800 border-emerald-200';
    case 'PARTIALLY_DELIVERED':
      return 'bg-teal-50 text-teal-800 border-teal-200';
    case 'NOT_DELIVERED':
      return 'bg-red-50 text-red-700 border-red-200';
    case 'CANCELLED':
      return 'bg-gray-100 text-gray-600 border-gray-200';
    case 'PENDING_SYNC':
      return 'bg-amber-50 text-amber-800 border-amber-200';
    case 'NEEDS_REVIEW':
      return 'bg-red-50 text-red-700 border-red-200';
    default:
      return 'bg-gray-100 text-gray-700 border-gray-200';
  }
}

export function formatHumanDateYmd(ymd: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec((ymd || '').trim());
  if (!m) return ymd;
  const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12, 0, 0));
  const formatted = new Intl.DateTimeFormat('es-NI', {
    weekday: 'long',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  }).format(dt);
  return formatted.charAt(0).toUpperCase() + formatted.slice(1);
}

export function buildTelHref(phone: string | null | undefined): string | null {
  if (!phone) return null;
  const cleaned = phone.replace(/[^\d+]/g, '');
  if (!cleaned) return null;
  return `tel:${cleaned}`;
}

export function buildWhatsAppHref(
  whatsapp: string | null | undefined,
  fallbackPhone?: string | null,
): string | null {
  const raw = (whatsapp && whatsapp.trim()) || (fallbackPhone && fallbackPhone.trim()) || '';
  const digits = raw.replace(/\D/g, '');
  if (!digits) return null;
  const normalized = digits.length === 8 ? `505${digits}` : digits;
  return `https://wa.me/${normalized}`;
}

export function buildMapsHref(params: {
  latitude?: number | null;
  longitude?: number | null;
  address?: string | null;
  municipality?: string | null;
  department?: string | null;
}): string | null {
  if (
    params.latitude !== null &&
    params.latitude !== undefined &&
    params.longitude !== null &&
    params.longitude !== undefined &&
    Number.isFinite(Number(params.latitude)) &&
    Number.isFinite(Number(params.longitude))
  ) {
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
      `${params.latitude},${params.longitude}`,
    )}`;
  }
  const parts = [params.address, params.municipality, params.department]
    .map((p) => (p || '').trim())
    .filter(Boolean);
  if (parts.length === 0) return null;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(parts.join(', '))}`;
}
