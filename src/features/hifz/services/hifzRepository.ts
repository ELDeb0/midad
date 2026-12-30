import {db} from '../../../db/schema';
import type {HifzConfidence, HifzSrsRecord} from '../../../types';
import {createInitialHifzRecord, scheduleNextHifzReview} from '../../../utils/srs';
import {mapConfidenceToQuality} from '../utils/hifzLogic';

/**
 * Calm local IndexedDB persistence for Hifz spaced revision and peek signals.
 * Zero cloud telemetry, zero guilt notifications.
 */
export const hifzRepository = {
  async recordPeek(ayahKey: string): Promise<HifzSrsRecord | null> {
    const [sStr, aStr] = ayahKey.split(':');
    const surahNumber = Number(sStr);
    const ayahNumber = Number(aStr);
    if (!Number.isFinite(surahNumber) || !Number.isFinite(ayahNumber)) return null;

    const id = `hifz:${ayahKey}`;
    const existing =
      (await db.hifzSrs.get(id)) ??
      createInitialHifzRecord(ayahKey, surahNumber, ayahNumber);

    const updated: HifzSrsRecord = {
      ...existing,
      peekCount: (existing.peekCount ?? 0) + 1,
      needsReinforcement: true,
    };
    await db.hifzSrs.put(updated);
    return updated;
  },

  async logConfidence(ayahKeys: string[], confidence: HifzConfidence): Promise<number> {
    const quality = mapConfidenceToQuality(confidence);
    const now = Date.now();
    let count = 0;

    for (const ayahKey of ayahKeys) {
      const [sStr, aStr] = ayahKey.split(':');
      const surahNumber = Number(sStr);
      const ayahNumber = Number(aStr);
      if (!Number.isFinite(surahNumber) || !Number.isFinite(ayahNumber)) continue;

      const id = `hifz:${ayahKey}`;
      const existing =
        (await db.hifzSrs.get(id)) ??
        createInitialHifzRecord(ayahKey, surahNumber, ayahNumber, now);
      const scheduled = scheduleNextHifzReview(existing, quality, now);
      const updated: HifzSrsRecord = {
        ...scheduled,
        needsReinforcement: confidence === 'hard' ? true : false,
      };
      await db.hifzSrs.put(updated);
      count += 1;
    }

    return count;
  },

  async removeItem(id: string): Promise<void> {
    await db.hifzSrs.delete(id);
  },

  async clearReinforcementFlag(ayahKey: string): Promise<void> {
    const id = `hifz:${ayahKey}`;
    const existing = await db.hifzSrs.get(id);
    if (!existing) return;
    await db.hifzSrs.put({...existing, needsReinforcement: false});
  },
};
