export type TajweedRule = 'plain' | 'ghunnah' | 'madd' | 'qalqalah' | 'idgham' | 'wasl';

export interface TajweedSegment {
  text: string;
  rule: TajweedRule;
}

export interface TajweedRuleMeta {
  id: Exclude<TajweedRule, 'plain'>;
  nameAr: string;
  descriptionAr: string;
  cssVar: string;
  colorClass: string;
  colorblindClass: string;
  patternLabelAr: string;
}

export const TAJWEED_RULES: readonly TajweedRuleMeta[] = [
  {
    id: 'ghunnah',
    nameAr: 'الغنة (نون وميم مشددتان)',
    descriptionAr: 'صوت يخرج من الخيشوم بمقدار حركتين عند النون والميم المشددتين.',
    cssVar: 'var(--tw-ghunnah)',
    colorClass: 'tw-ghunnah',
    colorblindClass: 'tw-cb-ghunnah',
    patternLabelAr: 'خط متصل',
  },
  {
    id: 'madd',
    nameAr: 'المد اللازم والفرعي',
    descriptionAr: 'إطالة الصوت بحروف المد عند علامة المد (ٓ).',
    cssVar: 'var(--tw-madd)',
    colorClass: 'tw-madd',
    colorblindClass: 'tw-cb-madd',
    patternLabelAr: 'خط مزدوج',
  },
  {
    id: 'qalqalah',
    nameAr: 'القلقلة (قطب جد الساكنة)',
    descriptionAr: 'اهتزاز خفيف عند النطق بحروف (ق ط ب ج د) حال سكونها.',
    cssVar: 'var(--tw-qalqalah)',
    colorClass: 'tw-qalqalah',
    colorblindClass: 'tw-cb-qalqalah',
    patternLabelAr: 'خط منقّط',
  },
  {
    id: 'idgham',
    nameAr: 'التنوين والنون الساكنة',
    descriptionAr: 'موضع يُراعى فيه حكم الإدغام أو الإخفاء أو الإظهار حسب الحرف التالي.',
    cssVar: 'var(--tw-idgham)',
    colorClass: 'tw-idgham',
    colorblindClass: 'tw-cb-idgham',
    patternLabelAr: 'خط متقطّع',
  },
  {
    id: 'wasl',
    nameAr: 'همزة الوصل (ٱ)',
    descriptionAr: 'تُلفظ في ابتداء الكلام وتسقط عند وصله بما قبله.',
    cssVar: 'var(--tw-wasl)',
    colorClass: 'tw-wasl',
    colorblindClass: 'tw-cb-wasl',
    patternLabelAr: 'درجة خافتة',
  },
];

const QALQALAH_LETTERS = new Set(['ق', 'ط', 'ب', 'ج', 'د']);
const SUKOON_MARKS = new Set(['\u0652', '\u06E1']); // sukoon, Quranic high dotless head of khah
const TANWEEN_MARKS = new Set(['\u064B', '\u064C', '\u064D', '\u0657']);
const SHADDAH = '\u0651';
const MADDAH = '\u0653';
const HAMZAT_WASL = '\u0671';

function isCombiningMark(char: string): boolean {
  const code = char.charCodeAt(0);
  return (
    (code >= 0x0610 && code <= 0x061a) ||
    (code >= 0x064b && code <= 0x065f) ||
    code === 0x0670 ||
    (code >= 0x06d6 && code <= 0x06ed)
  );
}

/**
 * Pure, lossless Uthmani Tajweed segmenter.
 * Concatenating all returned segment.text values ALWAYS equals the exact input string —
 * zero Arabic letters or diacritics are ever modified, dropped, or reordered.
 */
export function segmentTajweedText(text: string): TajweedSegment[] {
  if (!text) return [];
  const rawUnits: TajweedSegment[] = [];

  let i = 0;
  while (i < text.length) {
    const base = text[i];
    let end = i + 1;
    while (end < text.length && isCombiningMark(text[end])) {
      end += 1;
    }
    const cluster = text.slice(i, end);
    let rule: TajweedRule = 'plain';

    if (base === HAMZAT_WASL) {
      rule = 'wasl';
    } else if (cluster.includes(MADDAH)) {
      rule = 'madd';
    } else if ((base === 'ن' || base === 'م') && cluster.includes(SHADDAH)) {
      rule = 'ghunnah';
    } else if (
      QALQALAH_LETTERS.has(base) &&
      Array.from(cluster).some((c) => SUKOON_MARKS.has(c))
    ) {
      rule = 'qalqalah';
    } else if (
      (base === 'ن' && Array.from(cluster).some((c) => SUKOON_MARKS.has(c))) ||
      Array.from(cluster).some((c) => TANWEEN_MARKS.has(c))
    ) {
      rule = 'idgham';
    }

    const prev = rawUnits[rawUnits.length - 1];
    if (prev && prev.rule === rule) {
      prev.text += cluster;
    } else {
      rawUnits.push({text: cluster, rule});
    }

    i = end;
  }

  return rawUnits;
}
