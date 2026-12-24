/**
 * 407a · Motor de decodificación en dos capas:
 * 1) `window.BarcodeDetector` nativo SOLO si `getSupportedFormats()` incluye los 7 formatos requeridos
 *    y no falla al crearse ni al leer (0 KB de WASM descargado en Android compatible).
 * 2) Respaldo `zxing-wasm` cargado dinámicamente SOLO si el nativo no existe, le falta algún formato
 *    o falla en tiempo de ejecución (iPhone/Safari, Firefox o Android con implementación incompleta).
 */

export const REQUIRED_NATIVE_BARCODE_FORMATS = [
  'ean_13',
  'ean_8',
  'upc_a',
  'upc_e',
  'code_128',
  'code_39',
  'qr_code',
] as const;

export type DecoderEngineKind = 'native' | 'wasm';

export interface ActiveBarcodeDecoder {
  engine: DecoderEngineKind;
  decodeFromCanvas: (
    canvas: HTMLCanvasElement,
    ctx: CanvasRenderingContext2D,
  ) => Promise<string | null>;
}

interface NativeBarcodeDetectorInstance {
  detect: (
    source: CanvasImageSource | ImageData,
  ) => Promise<Array<{ rawValue?: string; format?: string }>>;
}

interface NativeBarcodeDetectorConstructor {
  new (options?: { formats?: string[] }): NativeBarcodeDetectorInstance;
  getSupportedFormats?: () => Promise<string[]>;
}

async function tryCreateNativeDetector(): Promise<NativeBarcodeDetectorInstance | null> {
  if (typeof window === 'undefined') return null;
  const DetectorCtor = (window as unknown as { BarcodeDetector?: NativeBarcodeDetectorConstructor })
    .BarcodeDetector;
  if (typeof DetectorCtor !== 'function') return null;
  if (typeof DetectorCtor.getSupportedFormats !== 'function') return null;

  try {
    const supported = await DetectorCtor.getSupportedFormats();
    if (!Array.isArray(supported)) return null;
    const supportedSet = new Set(supported.map((f) => String(f).toLowerCase()));
    const hasAllRequired = REQUIRED_NATIVE_BARCODE_FORMATS.every((fmt) =>
      supportedSet.has(fmt),
    );
    if (!hasAllRequired) return null;

    return new DetectorCtor({
      formats: [...REQUIRED_NATIVE_BARCODE_FORMATS],
    });
  } catch {
    return null;
  }
}

async function createWasmFallbackDecoder(): Promise<ActiveBarcodeDecoder> {
  const mod = await import('./zxingFallbackDecoder');
  await mod.ensureZxingReaderReady();
  return {
    engine: 'wasm',
    decodeFromCanvas: async (canvas, ctx) => {
      const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      return mod.decodeImageDataWithZxing(imageData);
    },
  };
}

/**
 * Crea el decodificador óptimo para el dispositivo actual.
 * Si el nativo falla durante una lectura en caliente, conmuta automáticamente al respaldo WASM.
 */
export async function createBarcodeDecoder(): Promise<ActiveBarcodeDecoder> {
  const nativeDetector = await tryCreateNativeDetector();
  if (!nativeDetector) {
    return createWasmFallbackDecoder();
  }

  let fallbackDecoder: ActiveBarcodeDecoder | null = null;
  let fallbackPromise: Promise<ActiveBarcodeDecoder> | null = null;

  const decoder: ActiveBarcodeDecoder = {
    engine: 'native',
    decodeFromCanvas: async (canvas, ctx) => {
      if (fallbackDecoder) {
        return fallbackDecoder.decodeFromCanvas(canvas, ctx);
      }

      try {
        const hits = await nativeDetector.detect(canvas);
        if (Array.isArray(hits)) {
          for (const h of hits) {
            const raw = typeof h?.rawValue === 'string' ? h.rawValue.trim() : '';
            if (raw.length > 0) {
              return raw;
            }
          }
        }
        return null;
      } catch {
        // Algunos Android exponen BarcodeDetector pero fallan al leer: pasar a respaldo WASM
        if (!fallbackPromise) {
          fallbackPromise = createWasmFallbackDecoder().then((wasmDec) => {
            fallbackDecoder = wasmDec;
            decoder.engine = 'wasm';
            return wasmDec;
          });
        }
        const wasmDec = await fallbackPromise;
        return wasmDec.decodeFromCanvas(canvas, ctx);
      }
    },
  };

  return decoder;
}
