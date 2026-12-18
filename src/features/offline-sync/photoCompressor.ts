import { computeSha256Hex } from "../../sha256";
import imageCompression from "browser-image-compression";

export const PHOTO_MAX_WIDTH_OR_HEIGHT = 2048;
export const PHOTO_MAX_SIZE_MB = 1.5;

export interface CompressedPhotoResult {
  file: File | Blob;
  fileName: string;
  sha256: string;
  originalByteSize: number;
  compressedByteSize: number;
  mimeType: string;
  capturedAt: string;
}

export interface CompressPhotoOptions {
  fileName?: string;
  capturedAt?: string;
  maxWidthOrHeight?: number;
  maxSizeMB?: number;
}

function canUseBrowserImageCompression(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof document !== "undefined" &&
    typeof File !== "undefined" &&
    typeof HTMLCanvasElement !== "undefined"
  );
}

/**
 * Compresses a field photo client-side using browser-image-compression
 * (long edge <= 2048px, target <= 1.5MB, useWebWorker: false for reliable
 * cross-browser & headless execution) and computes its SHA-256 hex digest.
 * Gracefully falls back to the original blob when canvas/DOM is unavailable.
 */
export async function compressFieldPhoto(
  input: File | Blob,
  options: CompressPhotoOptions = {},
): Promise<CompressedPhotoResult> {
  const originalByteSize = input.size;
  const capturedAt = options.capturedAt ?? new Date().toISOString();
  const fileName =
    options.fileName ??
    (typeof File !== "undefined" && input instanceof File
      ? input.name
      : "field-photo.jpg");

  let outputFile: File | Blob = input;

  if (
    canUseBrowserImageCompression() &&
    input.size > 0 &&
    /^image\/(jpeg|png|webp)$/.test(input.type || "image/jpeg")
  ) {
    try {
      const sourceFile =
        input instanceof File
          ? input
          : new File([input], fileName, { type: input.type || "image/jpeg" });
      const compressed = await imageCompression(sourceFile, {
        maxWidthOrHeight: options.maxWidthOrHeight ?? PHOTO_MAX_WIDTH_OR_HEIGHT,
        maxSizeMB: options.maxSizeMB ?? PHOTO_MAX_SIZE_MB,
        useWebWorker: false,
      });
      if (compressed && compressed.size > 0) {
        outputFile = compressed;
      }
    } catch {
      // Graceful fallback for tiny buffers or environments without full image decoder
      outputFile = input;
    }
  }

  const bytes = new Uint8Array(await outputFile.arrayBuffer());
  const sha256 = await computeSha256Hex(bytes);
  const mimeType = outputFile.type || input.type || "image/jpeg";

  return {
    file: outputFile,
    fileName,
    sha256,
    originalByteSize,
    compressedByteSize: outputFile.size,
    mimeType,
    capturedAt,
  };
}
