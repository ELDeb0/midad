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

export type TafsirErrorKind = 'offline' | 'timeout' | 'http' | 'empty' | 'aborted';

export interface TafsirFetchResult {
  entry: TafsirEntryRecord | null;
  errorKind: TafsirErrorKind | null;
}

const REQUEST_TIMEOUT_MS = 8000;

// Fallback chain when a primary provider times out or returns empty/error
const FALLBACK_ENDPOINTS: Record<string, Array<{apiSource: TafsirSource['apiSource']; apiResourceId: string}>> = {
  'muyassar-ar': [{apiSource: 'quran-com-v4', apiResourceId: '16'}],
  'sahih-en': [{apiSource: 'quran-com-v4', apiResourceId: '20'}],
};

export function getTranslationErrorMessageAr(errorKind: TafsirErrorKind | null): string {
  if (errorKind === 'offline') return 'تعذّر تحميل الترجمة حالياً — تحقق من اتصالك بالإنترنت.';
  if (errorKind === 'timeout') return 'تعذّر تحميل الترجمة حالياً — انتهت مهلة الاتصال.';
  return 'تعذّر تحميل الترجمة حالياً.';
}

function decodeBasicHtmlEntities(str: string): string {
  return str
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_, dec) => {
      const code = Number(dec);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    });
}

function normalizeParagraphs(raw: string): string {
  return raw
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.replace(/[ \t\f\v]+/g, ' ').replace(/\s+([,.;:!?])/g, '$1').trim())
    .reduce<string[]>((acc, line) => {
      if (!line) {
        if (acc.length > 0 && acc[acc.length - 1] !== '') acc.push('');
      } else {
        acc.push(line);
      }
      return acc;
    }, [])
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Safely converts scholarly Tafsir & Translation HTML payloads into clean multi-paragraph plain text.
 * Removes footnote markers (<sup foot_note=...>), scripts, and styles before extracting text.
 * Uses DOMParser in browsers (zero dangerouslySetInnerHTML) and falls back cleanly in Node tests.
 */
export function sanitizeTafsirHtmlToText(raw: string): string {
  if (!raw || typeof raw !== 'string') return '';

  // Remove script/style/comment/footnote blocks early regardless of environment
  const preCleaned = raw
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(script|style|noscript)[^>]*>[\s\S]*?<\/\1>/gi, '')
    .replace(/<sup\b[^>]*>[\s\S]*?<\/sup>/gi, '');

  if (typeof DOMParser !== 'undefined') {
    try {
      const parser = new DOMParser();
      const doc = parser.parseFromString(preCleaned, 'text/html');
      doc
        .querySelectorAll('script, style, noscript, iframe, object, sup, .footnote, [foot_note]')
        .forEach((el) => el.remove());

      // Insert explicit paragraph breaks around block elements before reading textContent
      doc.querySelectorAll('br').forEach((br) => br.replaceWith('\n'));
      doc.querySelectorAll('p, div, h1, h2, h3, h4, h5, h6, li, blockquote').forEach((block) => {
        block.prepend('\n\n');
        block.append('\n\n');
      });

      const extracted = doc.body?.textContent ?? '';
      return normalizeParagraphs(extracted);
    } catch {
      // Fall through to safe regex sanitizer below
    }
  }

  // Fallback for non-DOM runtimes (e.g. node:test)
  const withBreaks = preCleaned
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/?(p|div|h[1-6]|li|blockquote)[^>]*>/gi, '\n\n')
    .replace(/<[^>]+>/g, ' ');
  return normalizeParagraphs(decodeBasicHtmlEntities(withBreaks));
}

async function fetchEndpointText(
  apiSource: TafsirSource['apiSource'],
  category: TafsirSource['category'],
  apiResourceId: string,
  ayahKey: string,
  externalSignal?: AbortSignal
): Promise<{text: string; errorKind: TafsirErrorKind | null}> {
  const controller = new AbortController();
  let timedOut = false;

  const timer = globalThis.setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, REQUEST_TIMEOUT_MS);

  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      globalThis.clearTimeout(timer);
      return {text: '', errorKind: 'aborted'};
    }
    externalSignal.addEventListener('abort', onExternalAbort, {once: true});
  }

  try {
    let url = '';
    if (apiSource === 'alquran-cloud-v1') {
      url = `https://api.alquran.cloud/v1/ayah/${ayahKey}/${apiResourceId}`;
    } else if (apiSource === 'quran-com-v4' && category === 'translation') {
      url = `https://api.quran.com/api/v4/quran/translations/${apiResourceId}?verse_key=${encodeURIComponent(ayahKey)}`;
    } else if (apiSource === 'quran-com-v4') {
      url = `https://api.quran.com/api/v4/tafsirs/${apiResourceId}/by_ayah/${ayahKey}`;
    } else {
      return {text: '', errorKind: 'empty'};
    }

    const res = await fetch(url, {signal: controller.signal});
    if (!res.ok) {
      return {text: '', errorKind: 'http'};
    }

    let raw = '';
    if (apiSource === 'alquran-cloud-v1') {
      const json = (await res.json()) as {data?: {text?: string}};
      raw = typeof json.data?.text === 'string' ? json.data.text : '';
    } else if (category === 'translation') {
      const json = (await res.json()) as {translations?: Array<{text?: string}>};
      raw = typeof json.translations?.[0]?.text === 'string' ? json.translations[0].text : '';
    } else {
      const json = (await res.json()) as {tafsir?: {text?: string}};
      raw = typeof json.tafsir?.text === 'string' ? json.tafsir.text : '';
    }

    const cleaned = sanitizeTafsirHtmlToText(raw);
    if (!cleaned) {
      return {text: '', errorKind: 'empty'};
    }
    return {text: cleaned, errorKind: null};
  } catch (err) {
    if (externalSignal?.aborted) return {text: '', errorKind: 'aborted'};
    if (timedOut || (err instanceof DOMException && err.name === 'AbortError')) {
      return {text: '', errorKind: 'timeout'};
    }
    return {text: '', errorKind: 'http'};
  } finally {
    globalThis.clearTimeout(timer);
    externalSignal?.removeEventListener('abort', onExternalAbort);
  }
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

  async getEntryWithStatus(
    ayahKey: string,
    sourceId: string,
    options: {allowNetwork?: boolean; signal?: AbortSignal} = {}
  ): Promise<TafsirFetchResult> {
    await ensureSeedDatabase();
    const id = `${sourceId}:${ayahKey}`;
    const cached = await db.tafsirEntries.get(id);
    if (cached) {
      // Re-sanitize legacy cached entries and purge poisoned empty entries
      const cleanedText = sanitizeTafsirHtmlToText(cached.text);
      if (!cleanedText) {
        await db.tafsirEntries.delete(id).catch(() => {});
      } else if (cleanedText !== cached.text) {
        const repaired = {...cached, text: cleanedText};
        await db.tafsirEntries.put(repaired).catch(() => {});
        return {entry: repaired, errorKind: null};
      } else {
        return {entry: cached, errorKind: null};
      }
    }

    if (options.allowNetwork === false) return {entry: null, errorKind: null};
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return {entry: null, errorKind: 'offline'};
    }

    const source = TAFSIR_SOURCES.find((s) => s.id === sourceId);
    if (!source) return {entry: null, errorKind: 'empty'};

    const endpoints: Array<{apiSource: TafsirSource['apiSource']; apiResourceId: string}> = [
      {apiSource: source.apiSource, apiResourceId: source.apiResourceId},
      ...(FALLBACK_ENDPOINTS[sourceId] ?? []),
    ];

    let lastError: TafsirErrorKind = 'empty';
    for (const ep of endpoints) {
      const result = await fetchEndpointText(
        ep.apiSource,
        source.category,
        ep.apiResourceId,
        ayahKey,
        options.signal
      );
      if (result.errorKind === 'aborted') {
        return {entry: null, errorKind: 'aborted'};
      }
      if (result.text.trim().length > 0) {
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
          text: result.text,
          attribution: source.attributionNote,
          cachedAt: Date.now(),
        };
        await db.tafsirEntries.put(record).catch(() => {});
        return {entry: record, errorKind: null};
      }
      if (result.errorKind) {
        lastError = result.errorKind;
      }
    }

    return {entry: null, errorKind: lastError};
  },

  async getEntry(
    ayahKey: string,
    sourceId: string,
    options: {allowNetwork?: boolean; signal?: AbortSignal} = {}
  ): Promise<TafsirEntryRecord | null> {
    const res = await this.getEntryWithStatus(ayahKey, sourceId, options);
    return res.entry;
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
