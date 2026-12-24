import { prepareZXingModule, readBarcodes } from 'zxing-wasm/reader';
import readerWasmUrl from 'zxing-wasm/reader/zxing_reader.wasm?url';

const ZXING_FORMATS = [
  'EAN13',
  'EAN8',
  'UPCA',
  'UPCE',
  'Code128',
  'Code39',
  'QRCode',
] as const;

let moduleInitPromise: Promise<unknown> | null = null;

/**
 * Inicializa zxing-wasm usando exclusivamente el archivo .wasm empaquetado localmente por Vite
 * (cero llamadas a CDN y cacheado por el navegador por hash de contenido).
 */
export async function ensureZxingReaderReady(): Promise<void> {
  if (!moduleInitPromise) {
    moduleInitPromise = Promise.resolve(
      prepareZXingModule({
        overrides: {
          locateFile: (path: string) => {
            if (path.endsWith('.wasm')) {
              return readerWasmUrl;
            }
            return path;
          },
        },
        fireImmediately: true,
      }),
    ).catch((err) => {
      moduleInitPromise = null;
      throw err;
    });
  }
  await moduleInitPromise;
}

export async function decodeImageDataWithZxing(
  imageData: ImageData,
): Promise<string | null> {
  await ensureZxingReaderReady();
  const results = await readBarcodes(imageData, {
    formats: [...ZXING_FORMATS],
    tryHarder: true,
    tryRotate: true,
    tryInvert: true,
    maxNumberOfSymbols: 1,
  });

  for (const res of results) {
    if (res && res.isValid !== false && typeof res.text === 'string') {
      const raw = res.text.trim();
      if (raw.length > 0) {
        return raw;
      }
    }
  }
  return null;
}
