import {ADHKAR_CATEGORIES} from './adhkarData';

export interface DisplayVerseRef {
  surah: number;
  ayah: number;
  surahNameAr: string;
}

export interface DisplayAdhkarEntry {
  id: string;
  titleAr: string;
  textAr: string;
  sourceAr: string;
}

/**
 * Curated tranquil & uplifting Quranic verses for Ambient Display Mode.
 * ZERO hardcoded Arabic verse text here — resolved dynamically via quranRepository & tafsirRepository.
 */
export const DISPLAY_CURATED_VERSES: readonly DisplayVerseRef[] = [
  {surah: 13, ayah: 28, surahNameAr: 'الرعد'},
  {surah: 94, ayah: 5, surahNameAr: 'الشرح'},
  {surah: 2, ayah: 152, surahNameAr: 'البقرة'},
  {surah: 2, ayah: 153, surahNameAr: 'البقرة'},
  {surah: 3, ayah: 173, surahNameAr: 'آل عمران'},
  {surah: 65, ayah: 3, surahNameAr: 'الطلاق'},
  {surah: 55, ayah: 60, surahNameAr: 'الرحمن'},
  {surah: 29, ayah: 69, surahNameAr: 'العنكبوت'},
  {surah: 20, ayah: 46, surahNameAr: 'طه'},
  {surah: 48, ayah: 4, surahNameAr: 'الفتح'},
  {surah: 9, ayah: 40, surahNameAr: 'التوبة'},
  {surah: 39, ayah: 53, surahNameAr: 'الزمر'},
  {surah: 2, ayah: 286, surahNameAr: 'البقرة'},
  {surah: 2, ayah: 255, surahNameAr: 'البقرة'},
];

const CURATED_ADHKAR_IDS: ReadonlySet<string> = new Set([
  'pp-istighfar',
  'pp-salam',
  'pp-tahlil-1',
  'pp-tamam',
  'ms-enter',
  'ms-exit',
  'ds-karb',
  'ds-rahmah',
]);

export const DISPLAY_MOSQUE_ADHKAR: readonly DisplayAdhkarEntry[] = (() => {
  const collected: DisplayAdhkarEntry[] = [];
  for (const cat of ADHKAR_CATEGORIES) {
    for (const item of cat.items) {
      if (CURATED_ADHKAR_IDS.has(item.id)) {
        collected.push({
          id: item.id,
          titleAr: item.titleAr ?? cat.titleAr,
          textAr: item.textAr,
          sourceAr: item.sourceAr,
        });
      }
    }
  }
  return collected;
})();
