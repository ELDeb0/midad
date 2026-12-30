import {getSurahMeta} from '../data/surahCatalog';

/**
 * Generates calm, Midad paper-and-brass 512x512 lockscreen artwork dynamically
 * on an offscreen Canvas so MediaSession controls feel handcrafted on iOS/Android/CarPlay.
 */
export function generateMediaSessionArtwork(
  surahNumber: number,
  reciterNameAr: string
): string | null {
  if (typeof document === 'undefined') return null;
  try {
    const size = 512;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    const surah = getSurahMeta(surahNumber);

    // Night Ink paper background
    ctx.fillStyle = '#111312';
    ctx.fillRect(0, 0, size, size);

    // Subtle Mamluk double-line hairline border
    ctx.strokeStyle = 'rgba(198, 162, 101, 0.35)';
    ctx.lineWidth = 2;
    ctx.strokeRect(28, 28, size - 56, size - 56);
    ctx.strokeStyle = 'rgba(237, 230, 214, 0.14)';
    ctx.lineWidth = 1;
    ctx.strokeRect(40, 40, size - 80, size - 80);

    // Small center brass diamond accent
    ctx.fillStyle = '#C6A265';
    ctx.save();
    ctx.translate(size / 2, 148);
    ctx.rotate(Math.PI / 4);
    ctx.fillRect(-7, -7, 14, 14);
    ctx.restore();

    // Brand mark
    ctx.textAlign = 'center';
    ctx.direction = 'rtl';
    ctx.fillStyle = '#C6A265';
    ctx.font = '24px "IBM Plex Sans Arabic", sans-serif';
    ctx.fillText('مِداد · القرآن الكريم', size / 2, 102);

    // Surah Arabic calligraphy
    ctx.fillStyle = '#EDE6D6';
    ctx.font = '64px "Amiri", "Amiri Quran", serif';
    ctx.fillText(surah ? `سورة ${surah.nameAr}` : 'القرآن الكريم', size / 2, 274);

    // Reciter name
    ctx.fillStyle = '#9B9E94';
    ctx.font = '26px "IBM Plex Sans Arabic", sans-serif';
    ctx.fillText(reciterNameAr, size / 2, 354);

    // Subtle bottom line
    ctx.fillStyle = 'rgba(198, 162, 101, 0.28)';
    ctx.fillRect(size / 2 - 48, 412, 96, 1.5);

    return canvas.toDataURL('image/png');
  } catch {
    return null;
  }
}
