import {
  findPosProductByBarcode,
  type PosProductItem,
  type PosProductPresentation,
} from 'api-client';

export type BarcodeApiLookupResult =
  | {
      status: 'found';
      product: PosProductItem;
      presentation: PosProductPresentation | null;
      matchedCode: string;
    }
  | { status: 'not_found' }
  | { status: 'error'; message: string };

/**
 * 407a · Devuelve las variantes equivalentes para buscar un código en catálogo/API
 * conservando los ceros iniciales exactos:
 * - UPC-A (12 dígitos) ↔ EAN-13 con cero inicial ('0' + 12 dígitos)
 * - EAN-13 con cero inicial ↔ UPC-A (sin el cero inicial)
 */
export function getBarcodeLookupCandidates(rawCode: string): string[] {
  const code = String(rawCode || '').trim();
  if (!code) return [];
  const candidates = [code];
  if (/^\d{12}$/.test(code)) {
    candidates.push(`0${code}`);
  } else if (/^0\d{12}$/.test(code)) {
    candidates.push(code.slice(1));
  }
  return candidates;
}

/**
 * Compara dos códigos respetando ceros iniciales y la equivalencia UPC-A ↔ EAN-13 con cero adelante.
 */
export function barcodesMatchEquivalent(
  a?: string | null,
  b?: string | null,
): boolean {
  const left = getBarcodeLookupCandidates(a || '').map((c) => c.toLowerCase());
  if (left.length === 0) return false;
  const right = new Set(
    getBarcodeLookupCandidates(b || '').map((c) => c.toLowerCase()),
  );
  if (right.size === 0) return false;
  return left.some((c) => right.has(c));
}

/**
 * Consulta `GET /pos/products/barcode/:code` probando el código leído y su equivalente UPC-A/EAN-13.
 * - Solo devuelve `not_found` si todos los intentos respondieron 404.
 * - Si el API falla (red, 5xx, timeout), devuelve `error` con "No se pudo comprobar", nunca "no existe".
 */
export async function lookupProductByBarcodeViaApi(
  rawCode: string,
  businessId?: string,
): Promise<BarcodeApiLookupResult> {
  const candidates = getBarcodeLookupCandidates(rawCode);
  if (candidates.length === 0) {
    return { status: 'not_found' };
  }

  let sawNon404Error = false;

  for (const candidate of candidates) {
    try {
      const data = (await findPosProductByBarcode(candidate, businessId)) as PosProductItem & {
        presentation?: PosProductPresentation | null;
      };
      if (data && data.id) {
        return {
          status: 'found',
          product: data,
          presentation: data.presentation ?? null,
          matchedCode: candidate,
        };
      }
    } catch (err: any) {
      const status = err?.response?.status;
      if (status === 404) {
        continue;
      }
      sawNon404Error = true;
    }
  }

  if (sawNon404Error) {
    return {
      status: 'error',
      message: 'No se pudo comprobar',
    };
  }

  return { status: 'not_found' };
}
