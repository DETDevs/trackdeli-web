import type { WarrantyUnit } from 'api-client';

export interface WarrantyLimit {
  min: number;
  max: number;
  unitLabelPlural: string;
}

export const WARRANTY_UNIT_LIMITS: Record<WarrantyUnit, WarrantyLimit> = {
  DAYS: { min: 1, max: 3650, unitLabelPlural: 'días' },
  MONTHS: { min: 1, max: 120, unitLabelPlural: 'meses' },
  YEARS: { min: 1, max: 10, unitLabelPlural: 'años' },
};

export interface WarrantyPreset {
  id: '30d' | '3m' | '6m' | '1y' | '2y';
  label: string;
  duration: number;
  unit: WarrantyUnit;
}

export const WARRANTY_PRESETS: readonly WarrantyPreset[] = [
  { id: '30d', label: '30 días', duration: 30, unit: 'DAYS' },
  { id: '3m', label: '3 meses', duration: 3, unit: 'MONTHS' },
  { id: '6m', label: '6 meses', duration: 6, unit: 'MONTHS' },
  { id: '1y', label: '1 año', duration: 1, unit: 'YEARS' },
  { id: '2y', label: '2 años', duration: 2, unit: 'YEARS' },
] as const;

export type WarrantyPresetSelection = WarrantyPreset['id'] | 'custom';

const MANAGUA_OFFSET_MS = 6 * 3_600_000;
const DAY_MS = 86_400_000;

export function isValidWarrantyUnit(unit: unknown): unit is WarrantyUnit {
  return unit === 'DAYS' || unit === 'MONTHS' || unit === 'YEARS';
}

export function matchWarrantyPreset(
  durationRaw: string | number | null | undefined,
  unit: WarrantyUnit | '' | null | undefined,
): WarrantyPresetSelection {
  if (!isValidWarrantyUnit(unit)) return 'custom';
  const num =
    typeof durationRaw === 'number'
      ? durationRaw
      : Number(String(durationRaw ?? '').trim());
  if (!Number.isInteger(num) || num <= 0) return 'custom';

  const found = WARRANTY_PRESETS.find(
    (p) => p.duration === num && p.unit === unit,
  );
  return found ? found.id : 'custom';
}

/**
 * Formatea el plazo de garantía priorizando `apiLabel` (`durationLabel` / `warrantyDurationLabel`)
 * enviado por el API. Solo construye el texto localmente como respaldo si el API no lo envió.
 */
export function formatWarrantyDurationLabel(
  duration: number | string | null | undefined,
  unit: WarrantyUnit | '' | null | undefined,
  apiLabel?: string | null,
): string {
  if (typeof apiLabel === 'string' && apiLabel.trim()) {
    return apiLabel.trim();
  }
  const num =
    typeof duration === 'number'
      ? duration
      : Number(String(duration ?? '').trim());
  if (!Number.isInteger(num) || num <= 0 || !isValidWarrantyUnit(unit)) {
    return '';
  }
  if (unit === 'DAYS') {
    return `${num} ${num === 1 ? 'día' : 'días'}`;
  }
  if (unit === 'MONTHS') {
    return `${num} ${num === 1 ? 'mes' : 'meses'}`;
  }
  return `${num} ${num === 1 ? 'año' : 'años'}`;
}

export interface WarrantyValidationResult {
  valid: boolean;
  parsedDuration?: number;
  durationError?: string;
  unitError?: string;
}

/**
 * Valida plazo y unidad según los límites exactos del contrato 374a:
 * DAYS: 1–3,650 | MONTHS: 1–120 | YEARS: 1–10.
 */
export function validateWarrantyDuration(
  durationRaw: string | number | null | undefined,
  unit: WarrantyUnit | '' | null | undefined,
): WarrantyValidationResult {
  const str = String(durationRaw ?? '').trim();
  const num = Number(str);

  let durationError: string | undefined;
  let unitError: string | undefined;

  if (!isValidWarrantyUnit(unit)) {
    unitError = 'Seleccioná la unidad del plazo (días, meses o años).';
  }

  if (!str || !Number.isInteger(num) || num <= 0) {
    durationError = 'Indicá un plazo entero mayor a 0.';
  } else if (isValidWarrantyUnit(unit)) {
    const limits = WARRANTY_UNIT_LIMITS[unit];
    if (num < limits.min || num > limits.max) {
      const formattedMax = limits.max.toLocaleString('es-NI');
      durationError = `El plazo en ${limits.unitLabelPlural} debe estar entre ${limits.min} y ${formattedMax} ${limits.unitLabelPlural}.`;
    }
  }

  if (durationError || unitError) {
    return { valid: false, durationError, unitError };
  }

  return { valid: true, parsedDuration: num };
}

/**
 * Calcula la fecha de vencimiento (`endsAt`) siguiendo exactamente la regla del API 374a:
 * - DAYS: startsAt + duration * 86_400_000 ms
 * - MONTHS / YEARS: calendario de reloj de pared America/Managua (UTC-6 fijo),
 *   fijando el día al mínimo entre el día original y el último día del mes destino.
 */
export function computeWarrantyEndsAt(
  startsAt: Date,
  duration: number,
  unit: WarrantyUnit,
): Date {
  if (unit === 'DAYS') {
    return new Date(startsAt.getTime() + duration * DAY_MS);
  }

  const monthsToAdd = unit === 'YEARS' ? duration * 12 : duration;
  const wall = new Date(startsAt.getTime() - MANAGUA_OFFSET_MS);
  const origYear = wall.getUTCFullYear();
  const origMonth = wall.getUTCMonth();
  const origDay = wall.getUTCDate();
  const hh = wall.getUTCHours();
  const mm = wall.getUTCMinutes();
  const ss = wall.getUTCSeconds();
  const ms = wall.getUTCMilliseconds();

  const target = new Date(
    Date.UTC(origYear, origMonth + monthsToAdd, 1, hh, mm, ss, ms),
  );
  const lastDay = new Date(
    Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0),
  ).getUTCDate();
  target.setUTCDate(Math.min(origDay, lastDay));

  return new Date(target.getTime() + MANAGUA_OFFSET_MS);
}

/**
 * Formatea la fecha de vencimiento de vista previa en español usando zona horaria
 * America/Managua (ej. "14 de diciembre de 2028").
 */
export function formatWarrantyPreviewDate(endsAt: Date): string {
  try {
    return new Intl.DateTimeFormat('es-NI', {
      timeZone: 'America/Managua',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }).format(endsAt);
  } catch {
    const wall = new Date(endsAt.getTime() - MANAGUA_OFFSET_MS);
    const months = [
      'enero',
      'febrero',
      'marzo',
      'abril',
      'mayo',
      'junio',
      'julio',
      'agosto',
      'septiembre',
      'octubre',
      'noviembre',
      'diciembre',
    ];
    return `${wall.getUTCDate()} de ${months[wall.getUTCMonth()]} de ${wall.getUTCFullYear()}`;
  }
}

/**
 * Genera el texto de vista previa "Si lo vendés hoy, cubre hasta el ..." si el plazo
 * y la unidad son válidos dentro de los límites del 374a; de lo contrario retorna null.
 */
export function buildWarrantyTodayPreview(
  durationRaw: string | number | null | undefined,
  unit: WarrantyUnit | '' | null | undefined,
  now: Date = new Date(),
): string | null {
  const check = validateWarrantyDuration(durationRaw, unit);
  if (!check.valid || !check.parsedDuration || !isValidWarrantyUnit(unit)) {
    return null;
  }
  const endsAt = computeWarrantyEndsAt(now, check.parsedDuration, unit);
  return `Si lo vendés hoy, cubre hasta el ${formatWarrantyPreviewDate(endsAt)}.`;
}
