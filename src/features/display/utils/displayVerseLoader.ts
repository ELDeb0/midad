import {DISPLAY_CURATED_VERSES, type DisplayVerseRef} from '../../../data/displayContentData';
import {quranRepository} from '../../../services';
import {tafsirRepository} from '../../../services/tafsirRepository';

export interface LoadedDisplayVerse {
  key: string;
  surah: number;
  ayah: number;
  surahNameAr: string;
  textUthmani: string;
  tafsirText: string;
  tafsirAttribution: string;
}

const verseCache = new Map<string, LoadedDisplayVerse>();

function trimBriefTafsir(raw: string, maxLen = 220): string {
  const cleaned = raw.replace(/\s+/g, ' ').trim();
  if (cleaned.length <= maxLen) return cleaned;
  const slice = cleaned.slice(0, maxLen);
  const lastSpace = slice.lastIndexOf(' ');
  return `${(lastSpace > 80 ? slice.slice(0, lastSpace) : slice).trim()}…`;
}

export async function loadSingleDisplayVerse(
  ref: DisplayVerseRef,
  allowNetwork = true
): Promise<LoadedDisplayVerse | null> {
  const key = `${ref.surah}:${ref.ayah}`;
  const cached = verseCache.get(key);
  if (cached && cached.tafsirText) return cached;

  const pg = quranRepository.getPageForAyah(ref.surah, ref.ayah);
  if (!pg) return null;

  try {
    const pageRes = await quranRepository.getPage(pg, undefined, {allowNetwork});
    const ayahRec = pageRes.ayahs.find(
      (a) => a.surahNumber === ref.surah && a.ayahNumber === ref.ayah
    );
    if (!ayahRec || !ayahRec.textUthmani) {
      return cached ?? null;
    }

    const tafsirRes = await tafsirRepository.getEntryWithStatus(key, 'muyassar-ar', {
      allowNetwork,
    });
    const loaded: LoadedDisplayVerse = {
      key,
      surah: ref.surah,
      ayah: ref.ayah,
      surahNameAr: ref.surahNameAr,
      textUthmani: ayahRec.textUthmani,
      tafsirText: tafsirRes.entry?.text ? trimBriefTafsir(tafsirRes.entry.text) : '',
      tafsirAttribution: tafsirRes.entry?.attribution ?? 'التفسير الميسر',
    };
    verseCache.set(key, loaded);
    return loaded;
  } catch {
    return cached ?? null;
  }
}

export async function loadAvailableDisplayVerses(
  onUpdate?: (verses: LoadedDisplayVerse[]) => void
): Promise<LoadedDisplayVerse[]> {
  // Step 1: Resolve all locally cached / seeded verses instantly (zero network burst)
  const offlineFirst = await Promise.all(
    DISPLAY_CURATED_VERSES.map((ref) => loadSingleDisplayVerse(ref, false))
  );
  const resolved = new Map<string, LoadedDisplayVerse>();
  for (const item of offlineFirst) {
    if (item) resolved.set(item.key, item);
  }

  const orderedList = (): LoadedDisplayVerse[] =>
    DISPLAY_CURATED_VERSES
      .map((r) => resolved.get(`${r.surah}:${r.ayah}`))
      .filter((v): v is LoadedDisplayVerse => Boolean(v));

  const initial = orderedList();
  if (initial.length > 0) {
    onUpdate?.(initial);
  }

  const isOnline = typeof navigator === 'undefined' ? true : navigator.onLine !== false;
  if (!isOnline) {
    return initial;
  }

  // Step 2: Warm first 4 uncached concise verses gently (small stagger avoids HTTP 429)
  let warmedCount = 0;
  for (const ref of DISPLAY_CURATED_VERSES) {
    const key = `${ref.surah}:${ref.ayah}`;
    if (resolved.has(key)) continue;
    const fetched = await loadSingleDisplayVerse(ref, true);
    if (fetched) {
      resolved.set(key, fetched);
      warmedCount += 1;
      onUpdate?.(orderedList());
      if (warmedCount >= 4) break;
    }
  }

  return orderedList();
}
