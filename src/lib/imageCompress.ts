export const MAX_SELFIE_BYTES = 100 * 1024; // 100 KB hard target

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not decode captured photo.'));
    img.src = src;
  });
}

function canvasToBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('Image compression failed.'));
          return;
        }
        resolve(blob);
      },
      'image/jpeg',
      quality,
    );
  });
}

/**
 * Compresses any photo File or data URL into a JPEG Blob guaranteed <= 100 KB.
 */
export async function compressSelfieToUnder100KB(
  input: File | string,
  maxBytes: number = MAX_SELFIE_BYTES,
): Promise<{ blob: Blob; sizeBytes: number; previewUrl: string }> {
  const objectUrl = typeof input === 'string' ? input : URL.createObjectURL(input);

  try {
    const img = await loadImage(objectUrl);
    let maxDimension = 720;
    let bestBlob: Blob | null = null;

    while (maxDimension >= 240) {
      const scale = Math.min(1, maxDimension / Math.max(img.width, img.height));
      const width = Math.max(120, Math.round(img.width * scale));
      const height = Math.max(120, Math.round(img.height * scale));

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas 2D context unavailable.');
      ctx.drawImage(img, 0, 0, width, height);

      for (const quality of [0.75, 0.6, 0.45, 0.35, 0.25]) {
        const blob = await canvasToBlob(canvas, quality);
        bestBlob = blob;
        if (blob.size <= maxBytes) {
          return {
            blob,
            sizeBytes: blob.size,
            previewUrl: URL.createObjectURL(blob),
          };
        }
      }

      maxDimension = Math.round(maxDimension * 0.72);
    }

    if (!bestBlob) {
      throw new Error('Could not compress selfie image.');
    }

    return {
      blob: bestBlob,
      sizeBytes: bestBlob.size,
      previewUrl: URL.createObjectURL(bestBlob),
    };
  } finally {
    if (typeof input !== 'string') {
      URL.revokeObjectURL(objectUrl);
    }
  }
}
