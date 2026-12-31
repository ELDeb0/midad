import {
  ALLOWED_SADAQAH_IMAGE_TYPES,
  SADAQAH_DATA_URL_MAX_BYTES,
  SADAQAH_DATA_URL_MAX_CHARS,
  SADAQAH_DATA_URL_TARGET_BYTES,
  SADAQAH_RAW_IMAGE_MAX_BYTES,
  validatePhotoDataUrl,
} from '../features/sadaqah/utils/sadaqahValidation';

export interface ProcessedMemorialImage {
  dataUrl: string;
  mimeType: 'image/webp' | 'image/jpeg';
  byteSize: number;
  width: number;
  height: number;
}

export class SadaqahImageError extends Error {
  constructor(messageAr: string) {
    super(messageAr);
    this.name = 'SadaqahImageError';
  }
}

/**
 * Estimates binary byte count of a base64 Data URL payload.
 */
export function estimateDataUrlBytes(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return 0;
  const b64 = dataUrl.slice(commaIdx + 1);
  const padding = b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor((b64.length * 3) / 4) - padding);
}

/**
 * Validates raw file type and byte size strictly before decoding.
 */
export function validateRawImageFile(file: File): void {
  const mime = (file.type || '').toLowerCase();
  if (!ALLOWED_SADAQAH_IMAGE_TYPES.has(mime)) {
    throw new SadaqahImageError(
      'صيغة الصورة غير مدعومة. يرجى اختيار صورة بصيغة JPG أو PNG أو WebP فقط.'
    );
  }
  if (file.size <= 0) {
    throw new SadaqahImageError('الملف المختار فارغ؛ يرجى اختيار صورة أخرى.');
  }
  if (file.size > SADAQAH_RAW_IMAGE_MAX_BYTES) {
    throw new SadaqahImageError(
      'حجم الصورة كبير جداً. الحد الأقصى للملف قبل الضغط هو ٨ ميجابايت.'
    );
  }
}

async function decodeImageSource(
  file: File
): Promise<{width: number; height: number; draw: (ctx: CanvasRenderingContext2D, sx: number, sy: number, sw: number, sh: number, dw: number, dh: number) => void; dispose: () => void}> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file);
      return {
        width: bitmap.width,
        height: bitmap.height,
        draw: (ctx, sx, sy, sw, sh, dw, dh) =>
          ctx.drawImage(bitmap, sx, sy, sw, sh, 0, 0, dw, dh),
        dispose: () => bitmap.close(),
      };
    } catch {
      // Fallback to HTMLImageElement below
    }
  }

  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      resolve({
        width: img.naturalWidth || img.width,
        height: img.naturalHeight || img.height,
        draw: (ctx, sx, sy, sw, sh, dw, dh) =>
          ctx.drawImage(img, sx, sy, sw, sh, 0, 0, dw, dh),
        dispose: () => URL.revokeObjectURL(objectUrl),
      });
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(
        new SadaqahImageError(
          'تعذّر قراءة ملف الصورة. تأكد من سلامة الصورة أو اختر ملفاً آخر.'
        )
      );
    };
    img.src = objectUrl;
  });
}

function encodeCanvas(
  canvas: HTMLCanvasElement,
  mime: 'image/webp' | 'image/jpeg',
  quality: number
): string {
  try {
    return canvas.toDataURL(mime, quality);
  } catch {
    return '';
  }
}

/**
 * Decodes, center-crops (respecting vertical focus `0` = top .. `1` = bottom),
 * resizes to <= 480x480, and re-encodes via offscreen canvas to WebP/JPEG,
 * automatically stripping ALL EXIF/GPS camera metadata and bounding payload <= 140 KB.
 */
export async function processMemorialPhoto(
  file: File,
  verticalFocus = 0.25
): Promise<ProcessedMemorialImage> {
  validateRawImageFile(file);

  const clampedFocus = Math.max(0, Math.min(1, Number.isFinite(verticalFocus) ? verticalFocus : 0.25));
  const decoded = await decodeImageSource(file);

  try {
    if (decoded.width < 16 || decoded.height < 16) {
      throw new SadaqahImageError('أبعاد الصورة صغيرة جداً؛ يرجى اختيار صورة أوضح.');
    }

    const side = Math.min(decoded.width, decoded.height);
    const sx = Math.max(0, (decoded.width - side) / 2);
    const maxSy = Math.max(0, decoded.height - side);
    const sy = Math.round(maxSy * clampedFocus);

    const sizeCandidates = [480, 420, 360, 300];
    const qualityCandidates = [0.78, 0.68, 0.58, 0.48, 0.38];
    const canvas = document.createElement('canvas');

    let bestCandidate: ProcessedMemorialImage | null = null;

    for (const targetSize of sizeCandidates) {
      canvas.width = targetSize;
      canvas.height = targetSize;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        throw new SadaqahImageError('تعذّر تجهيز مساحة معالجة الصورة في المتصفح.');
      }
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.fillStyle = '#181B19';
      ctx.fillRect(0, 0, targetSize, targetSize);
      decoded.draw(ctx, sx, sy, side, side, targetSize, targetSize);

      for (const quality of qualityCandidates) {
        const webpUrl = encodeCanvas(canvas, 'image/webp', quality);
        const jpegUrl = encodeCanvas(canvas, 'image/jpeg', quality);

        const options: Array<{url: string; mime: 'image/webp' | 'image/jpeg'}> = [];
        if (webpUrl.startsWith('data:image/webp;base64,')) {
          options.push({url: webpUrl, mime: 'image/webp'});
        }
        if (jpegUrl.startsWith('data:image/jpeg;base64,')) {
          options.push({url: jpegUrl, mime: 'image/jpeg'});
        }
        // Prefer whichever encoded payload is smallest
        options.sort((a, b) => a.url.length - b.url.length);

        for (const opt of options) {
          const byteSize = estimateDataUrlBytes(opt.url);
          if (
            validatePhotoDataUrl(opt.url) &&
            byteSize <= SADAQAH_DATA_URL_MAX_BYTES &&
            opt.url.length <= SADAQAH_DATA_URL_MAX_CHARS
          ) {
            const candidate: ProcessedMemorialImage = {
              dataUrl: opt.url,
              mimeType: opt.mime,
              byteSize,
              width: targetSize,
              height: targetSize,
            };
            if (!bestCandidate || candidate.byteSize < bestCandidate.byteSize) {
              bestCandidate = candidate;
            }
            if (byteSize <= SADAQAH_DATA_URL_TARGET_BYTES) {
              return candidate;
            }
          }
        }
      }
    }

    if (bestCandidate) {
      return bestCandidate;
    }

    throw new SadaqahImageError(
      'تعذّر ضغط الصورة للحجم المناسب للحفظ الآمن. يرجى اختيار صورة أبسط أو أقل حجماً.'
    );
  } finally {
    decoded.dispose();
  }
}
