import {db} from '../db/schema';
import {ensureSeedDatabase} from '../db/seed';
import type {
  AsbabAlNuzulRecord,
  IrabEntryRecord,
  TafsirEntryRecord,
  TafsirSource,
  WordMeaningRecord,
} from '../types';

export const TAFSIR_SOURCES: readonly TafsirSource[] = [
  {
    id: 'muyassar-ar',
    category: 'tafsir',
    nameAr: 'التفسير الميسر',
    nameEn: 'Tafsir Al-Muyassar',
    authorAr: 'نخبة من العلماء — مجمع الملك فهد',
    authorEn: 'King Fahd Glorious Quran Printing Complex',
    language: 'ar',
    direction: 'rtl',
    apiSource: 'alquran-cloud-v1',
    apiResourceId: 'ar.muyassar',
    attributionNote: 'مختصر التفسير الميسر — مجمع الملك فهد لطباعة المصحف الشريف',
    licenseNote: 'وقف علمي مرجعي متاح للنفع العام مع ذكر المصدر.',
    isDefault: true,
  },
  {
    id: 'sadi-ar',
    category: 'tafsir',
    nameAr: 'تفسير السعدي',
    nameEn: 'Tafsir As-Sadi',
    authorAr: 'عبد الرحمن بن ناصر السعدي',
    authorEn: 'Abdur-Rahman ibn Nasir As-Sadi',
    language: 'ar',
    direction: 'rtl',
    apiSource: 'quran-com-v4',
    apiResourceId: '91',
    attributionNote: 'تيسير الكريم الرحمن في تفسير كلام المنان — الشيخ عبد الرحمن السعدي',
    licenseNote: 'متاح عبر واجهة التفسير مع حفظ الإسناد العلمي.',
  },
  {
    id: 'ibn-kathir-ar',
    category: 'tafsir',
    nameAr: 'تفسير ابن كثير',
    nameEn: 'Tafsir Ibn Kathir',
    authorAr: 'إسماعيل بن عمر بن كثير',
    authorEn: 'Imam Ismail Ibn Kathir',
    language: 'ar',
    direction: 'rtl',
    apiSource: 'quran-com-v4',
    apiResourceId: '14',
    attributionNote: 'تفسير القرآن العظيم — الإمام الحافظ ابن كثير',
    licenseNote: 'متاح عبر واجهة التفسير مع حفظ الإسناد العلمي.',
  },
  {
    id: 'jalalayn-ar',
    category: 'tafsir',
    nameAr: 'تفسير الجلالين',
    nameEn: 'Tafsir Al-Jalalayn',
    authorAr: 'جلال الدين المحلي وجلال الدين السيوطي',
    authorEn: 'Al-Mahalli & As-Suyuti',
    language: 'ar',
    direction: 'rtl',
    apiSource: 'alquran-cloud-v1',
    apiResourceId: 'ar.jalalayn',
    attributionNote: 'تفسير الجلالين — المحلي والسيوطي',
    licenseNote: 'متاح عبر واجهة التفسير مع حفظ الإسناد العلمي.',
  },
  {
    id: 'sahih-en',
    category: 'translation',
    nameAr: 'الترجمة الإنجليزية (صحيح إنترناشيونال)',
    nameEn: 'Saheeh International',
    authorAr: 'صحيح إنترناشيونال',
    authorEn: 'Saheeh International',
    language: 'en',
    direction: 'ltr',
    apiSource: 'alquran-cloud-v1',
    apiResourceId: 'en.sahih',
    attributionNote: 'Saheeh International — Credited English Meaning Translation',
    licenseNote: 'Attributed translation displayed with strict LTR BiDi isolation.',
    isDefault: true,
  },
];

function stripHtmlTags(raw: string): string {
  return raw
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Modular Tafsir, Translation, Word Meaning, Asbab al-Nuzul, and I'rab adapter.
 * Every returned record includes explicit scholarly attribution metadata.
 */
export const tafsirRepository = {
  listSources(category?: TafsirSource['category']): readonly TafsirSource[] {
    if (!category) return TAFSIR_SOURCES;
    return TAFSIR_SOURCES.filter((s) => s.category === category);
  },

  getSource(sourceId: string): TafsirSource | undefined {
    return TAFSIR_SOURCES.find((s) => s.id === sourceId);
  },

  async getEntry(
    ayahKey: string,
    sourceId: string,
    options: {allowNetwork?: boolean} = {}
  ): Promise<TafsirEntryRecord | null> {
    await ensureSeedDatabase();
    const id = `${sourceId}:${ayahKey}`;
    const cached = await db.tafsirEntries.get(id);
    if (cached) return cached;

    if (options.allowNetwork === false) return null;
    if (typeof navigator !== 'undefined' && !navigator.onLine) return null;

    const source = TAFSIR_SOURCES.find((s) => s.id === sourceId);
    if (!source) return null;

    try {
      let text = '';
      if (source.apiSource === 'alquran-cloud-v1') {
        const res = await fetch(`https://api.alquran.cloud/v1/ayah/${ayahKey}/${source.apiResourceId}`);
        if (res.ok) {
          const json = (await res.json()) as {data?: {text?: string}};
          text = stripHtmlTags(json.data?.text ?? '');
        }
      } else if (source.apiSource === 'quran-com-v4') {
        const res = await fetch(
          `https://api.quran.com/api/v4/tafsirs/${source.apiResourceId}/by_ayah/${ayahKey}`
        );
        if (res.ok) {
          const json = (await res.json()) as {tafsir?: {text?: string}};
          text = stripHtmlTags(json.tafsir?.text ?? '');
        }
      }

      if (!text) return null;

      const [surahStr, ayahStr] = ayahKey.split(':');
      const record: TafsirEntryRecord = {
        id,
        sourceId,
        category: source.category,
        ayahKey,
        surahNumber: Number(surahStr),
        ayahNumber: Number(ayahStr),
        language: source.language,
        direction: source.direction,
        text,
        attribution: source.attributionNote,
        cachedAt: Date.now(),
      };
      await db.tafsirEntries.put(record);
      return record;
    } catch {
      return null;
    }
  },

  async getWordMeanings(ayahKey: string): Promise<WordMeaningRecord[]> {
    await ensureSeedDatabase();
    return db.wordMeanings.where('ayahKey').equals(ayahKey).sortBy('position');
  },

  async getAsbabAlNuzul(ayahKey: string): Promise<AsbabAlNuzulRecord[]> {
    await ensureSeedDatabase();
    return db.asbabAlNuzul.where('ayahKey').equals(ayahKey).toArray();
  },

  async getIrab(ayahKey: string): Promise<IrabEntryRecord[]> {
    await ensureSeedDatabase();
    return db.irabEntries.where('ayahKey').equals(ayahKey).toArray();
  },
};
