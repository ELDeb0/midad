import {getExactPageForAyah} from '../../../data/madaniPageMap';
import {getSurahMeta} from '../../../data/surahCatalog';
import {formatMushafNumber} from '../../../utils/bidi';
import {sanitizeContextRef} from './feedbackValidation';

export interface FeedbackContextInfo {
  path: string;
  labelAr: string;
}

/**
 * Resolves a human-readable Arabic context label for an optional sanitized
 * local route reference (`?ref=/read/18/10`). Returns `null` when no ref is provided.
 */
export function resolveFeedbackContextInfo(
  rawRef: string | undefined,
  explicitLabelAr: string | undefined,
  useArabicIndic: boolean
): FeedbackContextInfo | null {
  const path = sanitizeContextRef(rawRef);
  if (!path) return null;

  if (explicitLabelAr && explicitLabelAr.trim()) {
    return {path, labelAr: explicitLabelAr.trim()};
  }

  const ayahMatch = path.match(/^\/read\/(\d+)\/(\d+)$/);
  if (ayahMatch) {
    const surah = Number(ayahMatch[1]);
    const ayah = Number(ayahMatch[2]);
    const meta = getSurahMeta(surah);
    if (meta && ayah >= 1 && ayah <= meta.ayahCount) {
      const page = getExactPageForAyah(surah, ayah);
      const ayahNumStr = formatMushafNumber(ayah, useArabicIndic);
      if (page) {
        const pageStr = formatMushafNumber(page, useArabicIndic);
        return {
          path,
          labelAr: `سورة ${meta.nameAr} (${ayahNumStr}) • ص ${pageStr}`,
        };
      }
      return {
        path,
        labelAr: `سورة ${meta.nameAr} • آية ${ayahNumStr}`,
      };
    }
  }

  const pageMatch = path.match(/^\/read\/page\/(\d+)$/);
  if (pageMatch) {
    const page = Number(pageMatch[1]);
    if (Number.isInteger(page) && page >= 1 && page <= 604) {
      return {
        path,
        labelAr: `صفحة ${formatMushafNumber(page, useArabicIndic)} من المصحف`,
      };
    }
  }

  if (path === '/reciters') return {path, labelAr: 'الشيوخ والتلاوات'};
  if (path.startsWith('/adhkar')) return {path, labelAr: 'الأذكار والأدعية'};
  if (path === '/prayer') return {path, labelAr: 'مواقيت الصلاة'};
  if (path === '/downloads') return {path, labelAr: 'مركز التحميلات والأوفلاين'};
  if (path === '/khatma') return {path, labelAr: 'الختمة المرنة'};
  if (path === '/hifz') return {path, labelAr: 'مختبر الحفظ والمتشابهات'};
  if (path === '/notes') return {path, labelAr: 'تأمّلاتي وملاحظاتي'};
  if (path.startsWith('/share')) return {path, labelAr: 'كارت مشاركة آية'};
  if (path.startsWith('/settings')) return {path, labelAr: 'الإعدادات والمصادر'};
  if (path === '/error') return {path, labelAr: 'سجل الأخطاء التقنية'};
  if (path === '/404') return {path, labelAr: 'صفحة غير موجودة'};

  return {path, labelAr: 'الصفحة السابقة في مِداد'};
}
