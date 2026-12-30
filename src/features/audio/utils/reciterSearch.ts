import type {ReciterProfile, ReciterRiwayahKey, ReciterStyleAr} from '../../../types';

export type ReciterFilterId =
  | 'all'
  | 'core'
  | 'ayah'
  | 'favorites'
  | 'murattal'
  | 'mujawwad'
  | 'muallim'
  | 'other-riwayah'
  | 'complete-114'
  | 'offline';

export interface GroupedReciter {
  groupKey: string;
  displayNameAr: string;
  displayNameEn: string;
  initial: string;
  school: ReciterProfile['school'];
  hasAyahSynced: boolean;
  isCoreTier: boolean;
  isUnavailable: boolean;
  hasOffline: boolean;
  isFavorite: boolean;
  primaryVariant: ReciterProfile;
  variants: ReciterProfile[];
}

const ARABIC_DIACRITICS_RE = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g;

/**
 * Forgiving Arabic normalization tailored for Qari search & grouping:
 * - Strips tashkeel, tatweel, dagger alifs
 * - Unifies hamzas (أ إ آ ٱ ؤ ئ -> ا), ة -> ه, ى -> ي
 * - Drops common honorifics (شيخ / الشيخ / القارئ)
 * - Strips leading "ال" from each word so "حصري" matches "الحصري" and "دوسري" matches "الدوسري"
 */
export function normalizeReciterArabic(input: string): string {
  const cleaned = input
    .toLowerCase()
    .replace(ARABIC_DIACRITICS_RE, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[()\-_.,،·]/g, ' ')
    .replace(/(?:^|\s)(?:الشيخ|شيخ|القارئ|قارئ|الدكتور|دكتور)(?=\s|$)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  return cleaned
    .split(' ')
    .filter(Boolean)
    .map((word) => (word.length > 3 && word.startsWith('ال') ? word.slice(2) : word))
    .join(' ');
}

/**
 * Normalizes a Qari base name so multiple styles/riwayat (e.g., "محمود خليل الحصري (المعلّم)")
 * collapse cleanly under a single grouped Qari card.
 */
export function buildBaseReciterKey(nameAr: string): string {
  const withoutParens = nameAr.replace(/\(.*?\)/g, '').trim();
  const norm = normalizeReciterArabic(withoutParens)
    .replace(/(?:^|\s)(?:مرتل|المرتل|مجود|المجود|معلم|المعلم|حدر|تحقيق)(?=\s|$)/g, ' ')
    .replace(/\s+/g, '')
    .trim();
  return norm || normalizeReciterArabic(withoutParens).replace(/\s+/g, '');
}

/**
 * Clean 1-letter calligraphic initial for avatar circle (no fake photos!).
 */
export function extractReciterInitial(nameAr: string): string {
  const stripped = nameAr
    .replace(/\(.*?\)/g, '')
    .replace(/^(الشيخ|شيخ|القارئ|د\.?)\s+/g, '')
    .trim();
  const parts = stripped.split(/\s+/).filter(Boolean);
  // Prefer surname initial if recognizable single word, else first word after removing "ال"
  const last = parts.length > 1 ? parts[parts.length - 1] : parts[0] ?? 'ق';
  const cleanWord = last.startsWith('ال') && last.length > 2 ? last.slice(2) : last;
  return cleanWord.charAt(0) || 'ق';
}

export function classifyRiwayahKey(rewayaNameAr: string): ReciterRiwayahKey {
  const n = normalizeReciterArabic(rewayaNameAr);
  if (n.includes('ورش')) return 'warsh';
  if (n.includes('قالون')) return 'qaloon';
  if (n.includes('دوري') && n.includes('عمرو')) return 'al-duri';
  if (n.includes('حفص')) return 'hafs';
  return 'other';
}

export function classifyStyleAr(label: string): ReciterStyleAr {
  const n = normalizeReciterArabic(label);
  if (n.includes('معلم') || n.includes('تحفيظ')) return 'معلم';
  if (n.includes('مجود')) return 'مجود';
  return 'مرتل';
}

export function isReciterAyahSynced(reciter: ReciterProfile): boolean {
  return reciter.supportsAyahGapless && reciter.syncMode !== 'surah' && reciter.provider !== 'mp3quran';
}

export function isReciterComplete114(reciter: ReciterProfile): boolean {
  if (isReciterAyahSynced(reciter)) return true;
  if (typeof reciter.surahTotal === 'number') return reciter.surahTotal >= 114;
  if (reciter.surahList) return reciter.surahList.length >= 114;
  return false;
}

export function matchesReciterQuery(reciter: ReciterProfile, rawQuery: string): boolean {
  const trimmed = rawQuery.trim();
  if (!trimmed) return true;
  const qNorm = normalizeReciterArabic(trimmed);
  const qLower = trimmed.toLowerCase();

  const arNorm = normalizeReciterArabic(
    `${reciter.nameAr} ${reciter.styleAr} ${reciter.riwayahLabelAr ?? ''}`
  );
  // Also allow compact match without spaces so "عبدالباسط" matches "عبد الباسط"
  const arCompact = arNorm.replace(/\s+/g, '');
  const qCompact = qNorm.replace(/\s+/g, '');

  if (qNorm && (arNorm.includes(qNorm) || arCompact.includes(qCompact))) return true;
  if (reciter.nameEn.toLowerCase().includes(qLower)) return true;
  if ((reciter.riwayahLabelAr ?? '').toLowerCase().includes(qLower)) return true;
  if (reciter.id.toLowerCase().includes(qLower)) return true;
  if (reciter.searchAliases && reciter.searchAliases.length > 0) {
    for (const alias of reciter.searchAliases) {
      const aNorm = normalizeReciterArabic(alias);
      const aCompact = aNorm.replace(/\s+/g, '');
      if (qNorm && (aNorm.includes(qNorm) || aCompact.includes(qCompact))) return true;
      if (alias.toLowerCase().includes(qLower)) return true;
    }
  }
  return false;
}

export function filterReciters(
  reciters: readonly ReciterProfile[],
  opts: {
    query: string;
    filter: ReciterFilterId;
    favoriteIds: ReadonlySet<string>;
    cachedIds: ReadonlySet<string>;
  }
): ReciterProfile[] {
  const {query, filter, favoriteIds, cachedIds} = opts;
  return reciters.filter((r) => {
    if (!matchesReciterQuery(r, query)) return false;
    switch (filter) {
      case 'core':
        return Boolean(r.isCoreTier);
      case 'ayah':
        return isReciterAyahSynced(r);
      case 'favorites':
        return favoriteIds.has(r.id);
      case 'murattal':
        return r.styleAr === 'مرتل';
      case 'mujawwad':
        return r.styleAr === 'مجود';
      case 'muallim':
        return r.styleAr === 'معلم';
      case 'other-riwayah':
        return r.riwayah !== 'hafs';
      case 'complete-114':
        return isReciterComplete114(r);
      case 'offline':
        return cachedIds.has(r.id);
      case 'all':
      default:
        return true;
    }
  });
}

function variantRank(r: ReciterProfile, unavailableIds?: ReadonlySet<string>): number {
  let score = 0;
  if (unavailableIds?.has(r.id)) score -= 200;
  if (isReciterAyahSynced(r)) score += 100;
  if (r.isCoreTier) score += 25;
  if (r.riwayah === 'hafs') score += 20;
  if (r.styleAr === 'مرتل') score += 10;
  else if (r.styleAr === 'مجود') score += 6;
  else if (r.styleAr === 'معلم') score += 4;
  if (isReciterComplete114(r)) score += 5;
  return score;
}

const SCHOOL_PRIORITY: Record<NonNullable<ReciterProfile['school']>, number> = {
  egyptian: 30,
  haramain: 25,
  modern: 20,
  other: 5,
};

/**
 * Groups multiple styles/riwayat of the same Qari cleanly under a single card
 * (e.g., محمود خليل الحصري -> مرتل · بالآية | مجود · بالآية | معلم · بالآية | ورش · سورة).
 * Gracefully sorts temporarily unavailable reciters below healthy ones.
 */
export function groupRecitersByBaseName(
  reciters: readonly ReciterProfile[],
  favoriteIds: ReadonlySet<string>,
  cachedIds: ReadonlySet<string>,
  unavailableIds?: ReadonlySet<string>
): GroupedReciter[] {
  const buckets = new Map<string, ReciterProfile[]>();
  for (const r of reciters) {
    const key = r.baseReciterKey || buildBaseReciterKey(r.nameAr);
    const list = buckets.get(key) ?? [];
    list.push(r);
    buckets.set(key, list);
  }

  const groups: GroupedReciter[] = [];
  for (const [groupKey, list] of buckets.entries()) {
    const sorted = [...list].sort(
      (a, b) => variantRank(b, unavailableIds) - variantRank(a, unavailableIds)
    );
    const primary = sorted[0];
    const displayNameAr = primary.nameAr.replace(/\s*\(.*?\)\s*/g, '').trim();
    const displayNameEn = primary.nameEn.replace(/\s*\(.*?\)\s*/g, '').trim();
    const school = sorted.find((v) => v.school && v.school !== 'other')?.school ?? 'other';
    const isUnavailable = unavailableIds
      ? sorted.every((v) => unavailableIds.has(v.id))
      : false;
    groups.push({
      groupKey,
      displayNameAr,
      displayNameEn,
      initial: extractReciterInitial(displayNameAr),
      school,
      hasAyahSynced: sorted.some(isReciterAyahSynced),
      isCoreTier: sorted.some((v) => Boolean(v.isCoreTier)),
      isUnavailable,
      hasOffline: sorted.some((v) => cachedIds.has(v.id)),
      isFavorite: sorted.some((v) => favoriteIds.has(v.id)),
      primaryVariant: primary,
      variants: sorted,
    });
  }

  return groups.sort((a, b) => {
    if (a.isUnavailable !== b.isUnavailable) return a.isUnavailable ? 1 : -1;
    if (a.isFavorite !== b.isFavorite) return a.isFavorite ? -1 : 1;
    if (a.isCoreTier !== b.isCoreTier) return a.isCoreTier ? -1 : 1;
    if (a.hasAyahSynced !== b.hasAyahSynced) return a.hasAyahSynced ? -1 : 1;
    const spDiff = (SCHOOL_PRIORITY[b.school ?? 'other'] ?? 0) - (SCHOOL_PRIORITY[a.school ?? 'other'] ?? 0);
    if (spDiff !== 0) return spDiff;
    return a.displayNameAr.localeCompare(b.displayNameAr, 'ar');
  });
}

export function getReciterStylePillLabel(reciter: ReciterProfile): string {
  if (reciter.riwayah !== 'hafs' && reciter.riwayahLabelAr) {
    const shortRiwayah = reciter.riwayahLabelAr.replace(/\s*عن\s+.*$/, '').trim();
    return shortRiwayah || reciter.styleAr;
  }
  return reciter.styleAr;
}
