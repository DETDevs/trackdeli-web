/**
 * Extrae un mensaje legible de un error HTTP/Axios/NestJS sin devolver nunca "[object Object]".
 */
export function parseApiError(
  err: unknown,
  fallback = 'Ocurrió un error inesperado.',
): string {
  if (!err) return fallback;
  if (typeof err === 'string') {
    const trimmed = err.trim();
    return trimmed && trimmed !== '[object Object]' ? trimmed : fallback;
  }

  const anyErr = err as any;
  const extract = (val: unknown): string | null => {
    if (!val) return null;
    if (typeof val === 'string') {
      const trimmed = val.trim();
      return trimmed && trimmed !== '[object Object]' ? trimmed : null;
    }
    if (Array.isArray(val)) {
      const parts = val
        .map((item) => extract(item))
        .filter((item): item is string => Boolean(item));
      return parts.length > 0 ? parts.join(', ') : null;
    }
    if (typeof val === 'object') {
      const obj = val as Record<string, unknown>;
      return (
        extract(obj.message) ||
        extract(obj.error) ||
        extract(obj.detail) ||
        null
      );
    }
    return null;
  };

  const fromResponse =
    extract(anyErr?.response?.data?.message) ||
    extract(anyErr?.response?.data?.error) ||
    extract(anyErr?.response?.data);
  if (fromResponse) return fromResponse;

  const fromError = extract(anyErr?.message);
  if (fromError && !/^Request failed with status code \d+$/i.test(fromError)) {
    return fromError;
  }

  return fallback;
}
