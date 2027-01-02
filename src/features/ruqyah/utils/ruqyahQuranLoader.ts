import {quranRepository} from '../../../services';
import type {AyahRecord} from '../../../types';

export type PassageLoadStatus = 'loading' | 'loaded' | 'offline-uncached';

export interface LoadedPassageState {
  status: PassageLoadStatus;
  ayahs: AyahRecord[];
  combinedText: string;
}

export interface QuranPassageSpec {
  id: string;
  surah: number;
  fromAyah: number;
  toAyah: number;
}

/**
 * Resolves all unique Madani pages needed for a list of passages and returns
 * verified, sorted AyahRecord slices directly from `quranRepository`.
 * Never returns a truncated passage marked `loaded`: requires every ayah
 * in [fromAyah..toAyah] to be present.
 */
export async function loadQuranPassagesMap(
  passages: readonly QuranPassageSpec[],
  allowNetwork = true
): Promise<Record<string, LoadedPassageState>> {
  const pageSet = new Set<number>();
  for (const p of passages) {
    for (let ayah = p.fromAyah; ayah <= p.toAyah; ayah += 1) {
      const pg = quranRepository.getPageForAyah(p.surah, ayah);
      if (pg) pageSet.add(pg);
    }
  }

  const pageResults = new Map<number, AyahRecord[]>();
  await Promise.all(
    [...pageSet].map(async (pg) => {
      try {
        const res = await quranRepository.getPage(pg, undefined, {allowNetwork});
        pageResults.set(pg, res.ayahs);
      } catch {
        pageResults.set(pg, []);
      }
    })
  );

  const out: Record<string, LoadedPassageState> = {};
  for (const p of passages) {
    const expectedCount = Math.max(1, p.toAyah - p.fromAyah + 1);
    const seen = new Map<number, AyahRecord>();
    for (let ayah = p.fromAyah; ayah <= p.toAyah; ayah += 1) {
      const pg = quranRepository.getPageForAyah(p.surah, ayah);
      if (!pg) continue;
      const pageAyahs = pageResults.get(pg) ?? [];
      const found = pageAyahs.find(
        (rec) => rec.surahNumber === p.surah && rec.ayahNumber === ayah
      );
      if (found) {
        seen.set(ayah, found);
      }
    }

    const ayahs = [...seen.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([, rec]) => rec);

    if (ayahs.length >= expectedCount) {
      out[p.id] = {
        status: 'loaded',
        ayahs,
        combinedText: ayahs.map((a) => a.textUthmani).join(' '),
      };
    } else {
      out[p.id] = {
        status: 'offline-uncached',
        ayahs,
        combinedText: '',
      };
    }
  }

  return out;
}
