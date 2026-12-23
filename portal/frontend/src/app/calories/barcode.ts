// Barcode reading with the browser's own BarcodeDetector (Chrome and Edge, not Firefox, Safari not reliably);
// no library, the CSP only allows the portal's own scripts

interface DetectedBarcode {
  rawValue: string;
}

interface BarcodeDetectorLike {
  detect(source: ImageBitmap): Promise<DetectedBarcode[]>;
}

type BarcodeDetectorCtor = new (options: { formats: string[] }) => BarcodeDetectorLike;

const FORMATS = ['ean_13', 'ean_8', 'upc_a', 'upc_e'];

export function barcodeSupported(): boolean {
  return typeof window !== 'undefined' && 'BarcodeDetector' in window;
}

export async function readBarcode(file: Blob): Promise<string | null> {
  const ctor = (window as unknown as { BarcodeDetector?: BarcodeDetectorCtor }).BarcodeDetector;
  if (!ctor) {
    return null;
  }
  const bitmap = await createImageBitmap(file);
  try {
    const found = await new ctor({ formats: FORMATS }).detect(bitmap);
    const code = found.map((b) => b.rawValue.trim()).find((v) => /^\d{8,14}$/.test(v));
    return code ?? null;
  } finally {
    bitmap.close();
  }
}
