import type { BadgeVariant } from '../components/ui/Badge';
import type { BusinessAccountType } from '../hooks/useBusinesses';

export type BusinessHealthStatus = 'ACTIVE_NOW' | 'ACTIVE_TODAY' | 'INACTIVE' | 'NEVER_USED';

export interface BusinessHealthStatusMeta {
  label: string;
  variant: BadgeVariant;
  dot: boolean;
}

const MANAGUA_TZ = 'America/Managua';

const managuaDayFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: MANAGUA_TZ,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

const managuaHourMinFormatter = new Intl.DateTimeFormat('es-NI', {
  timeZone: MANAGUA_TZ,
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

const managuaFullDateTimeFormatter = new Intl.DateTimeFormat('es-NI', {
  timeZone: MANAGUA_TZ,
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hour12: true,
});

/**
 * Mapea el estado de salud calculado por el API (`status` + `daysInactive`)
 * a texto legible y variante visual.
 * Reglas 383c:
 * - No recalcula `status` ni `daysInactive`.
 * - Para `DEMO` e `INTERNO`, la inactividad se muestra en gris neutro (nunca ámbar ni rojo).
 */
export function getBusinessHealthStatusMeta(
  status: BusinessHealthStatus,
  daysInactive: number | null,
  accountType?: BusinessAccountType | string | null,
): BusinessHealthStatusMeta {
  const acct = (accountType || 'CLIENTE').toUpperCase();
  const isNonClient = acct === 'DEMO' || acct === 'INTERNO';

  switch (status) {
    case 'ACTIVE_NOW':
      return {
        label: 'En línea ahora',
        variant: isNonClient ? 'neutral' : 'success',
        dot: true,
      };
    case 'ACTIVE_TODAY':
      return {
        label: 'En línea hoy',
        variant: isNonClient ? 'neutral' : 'info',
        dot: true,
      };
    case 'INACTIVE': {
      const days = Math.max(1, Number(daysInactive ?? 1));
      const label =
        days === 1 ? 'Sin conexión hace 1 día' : `Sin conexión hace ${days} días`;
      let variant: BadgeVariant = 'neutral';
      if (!isNonClient) {
        if (days >= 7) variant = 'danger';
        else if (days >= 3) variant = 'warning';
        else variant = 'neutral';
      }
      return { label, variant, dot: true };
    }
    case 'NEVER_USED':
    default:
      return {
        label: 'Sin uso todavía',
        variant: 'neutral',
        dot: true,
      };
  }
}

/**
 * Formatea un timestamp en texto relativo en hora de Managua (`America/Managua`):
 * - Menos de 60 min → "hace 5 min" (o "hace menos de 1 min")
 * - Mismo día en Managua → "hoy 10:32"
 * - Días previos → "hace 1 día" / "hace 9 días"
 * - null / inválido → "—"
 */
export function formatManaguaRelativeTime(
  dateInput: string | Date | null | undefined,
  now: Date = new Date(),
): string {
  if (!dateInput) return '—';
  const d = new Date(dateInput);
  if (Number.isNaN(d.getTime())) return '—';

  const diffMs = now.getTime() - d.getTime();
  const diffMin = Math.floor(diffMs / 60_000);

  if (diffMs >= 0 && diffMin < 1) {
    return 'hace menos de 1 min';
  }
  if (diffMs >= 0 && diffMin < 60) {
    return `hace ${diffMin} min`;
  }

  const todayStr = managuaDayFormatter.format(now);
  const dateStr = managuaDayFormatter.format(d);

  if (dateStr === todayStr) {
    const hhmm = managuaHourMinFormatter.format(d);
    return `hoy ${hhmm}`;
  }

  const todayUtcMs = Date.parse(`${todayStr}T00:00:00Z`);
  const dateUtcMs = Date.parse(`${dateStr}T00:00:00Z`);
  const days = Math.max(1, Math.round((todayUtcMs - dateUtcMs) / 86_400_000));
  return days === 1 ? 'hace 1 día' : `hace ${days} días`;
}

/**
 * Formatea fecha y hora completa en hora de Managua (`America/Managua`).
 * Devuelve "—" si es null o inválido.
 */
export function formatManaguaFullDateTime(
  dateInput: string | Date | null | undefined,
): string {
  if (!dateInput) return '—';
  const d = new Date(dateInput);
  if (Number.isNaN(d.getTime())) return '—';
  return `${managuaFullDateTimeFormatter.format(d)} (Managua)`;
}

/**
 * Convierte una versión semver (ej. "1.10.0", "v1.9.2-beta") en arreglo numérico `[1, 10, 0]`.
 * Devuelve `null` si no contiene números válidos.
 */
export function parseSemverParts(version: string | null | undefined): number[] | null {
  if (!version) return null;
  const cleaned = String(version).trim().replace(/^v/i, '').split('-')[0].split('+')[0];
  if (!cleaned) return null;
  const rawParts = cleaned.split('.');
  const nums: number[] = [];
  for (const p of rawParts) {
    if (!/^\d+$/.test(p)) return null;
    nums.push(parseInt(p, 10));
  }
  return nums.length > 0 ? nums : null;
}

/**
 * Compara dos versiones numéricamente:
 * - > 0 si a > b (ej. "1.10.0" > "1.9.0")
 * - < 0 si a < b
 * - 0 si iguales o no comparables
 */
export function compareDesktopVersions(
  a: string | null | undefined,
  b: string | null | undefined,
): number {
  const pa = parseSemverParts(a);
  const pb = parseSemverParts(b);
  if (!pa || !pb) return 0;
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const va = pa[i] ?? 0;
    const vb = pb[i] ?? 0;
    if (va !== vb) return va - vb;
  }
  return 0;
}

/**
 * Obtiene la versión más alta entre negocios `CLIENTE` y `DEMO` (excluyendo `INTERNO` y `null`).
 */
export function findHighestDesktopVersion(
  items: Array<{ desktopVersion?: string | null; accountType?: BusinessAccountType | string | null }>,
): string | null {
  let highest: string | null = null;
  for (const item of items) {
    const acct = (item.accountType || 'CLIENTE').toUpperCase();
    if (acct !== 'CLIENTE' && acct !== 'DEMO') continue;
    const ver = item.desktopVersion?.trim();
    if (!ver || !parseSemverParts(ver)) continue;
    if (!highest || compareDesktopVersions(ver, highest) > 0) {
      highest = ver;
    }
  }
  return highest;
}

/**
 * Determina si una versión del desktop está por debajo de la más alta publicada.
 * Reglas 383c:
 * - `INTERNO` nunca se marca como versión vieja.
 * - `null` / vacío nunca se marca.
 */
export function isDesktopVersionOutdated(
  version: string | null | undefined,
  highestVersion: string | null,
  accountType?: BusinessAccountType | string | null,
): boolean {
  const acct = (accountType || 'CLIENTE').toUpperCase();
  if (acct === 'INTERNO') return false;
  if (!version || !highestVersion) return false;
  if (!parseSemverParts(version) || !parseSemverParts(highestVersion)) return false;
  return compareDesktopVersions(version, highestVersion) < 0;
}
