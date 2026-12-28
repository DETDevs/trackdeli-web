export type PreventaPaperFormat = 'letter' | 'thermal80';

const PREVENTA_PRINT_FORMAT_KEY = 'nexol_preventa_print_format_v1';

/**
 * Lee la última elección guardada para imprimir documentos de preventa.
 * Sin elección guardada empieza siempre en Carta ('letter'); nunca adivina con paperWidthMm.
 */
export function getSavedPreventaPrintFormat(): PreventaPaperFormat {
  if (typeof window === 'undefined') return 'letter';
  try {
    const raw = window.localStorage.getItem(PREVENTA_PRINT_FORMAT_KEY);
    return raw === 'thermal80' ? 'thermal80' : 'letter';
  } catch {
    return 'letter';
  }
}

export function setSavedPreventaPrintFormat(format: PreventaPaperFormat): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(PREVENTA_PRINT_FORMAT_KEY, format);
  } catch {
    // Ignorar errores de almacenamiento privado o cuota
  }
}
