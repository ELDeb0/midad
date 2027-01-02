import {describe, it} from 'node:test';
import assert from 'node:assert/strict';
import {
  ALL_SAKINA_PASSAGES,
  RUQYAH_ETIQUETTE_ITEMS,
  RUQYAH_PROPHETIC_DUAS,
  RUQYAH_QURAN_PASSAGES,
  RUQYAH_SEQUENCE,
  SAKINA_GROUP_REASSURANCE,
  SAKINA_GROUP_SIX,
  buildPassageAyahKeys,
  computeRuqyahCompletionRatio,
} from '../../data/ruqyahData.ts';
import {getSurahMeta} from '../../data/surahCatalog.ts';

describe('ruqyahData & domain logic', () => {
  it('defines all 6 ordered Quranic passages ending at Surah 114:1-6 without truncation', () => {
    assert.deepEqual(
      RUQYAH_QURAN_PASSAGES.map((p) => [p.surah, p.fromAyah, p.toAyah, p.repeatCount]),
      [
        [1, 1, 7, 1],
        [2, 255, 255, 1],
        [2, 285, 286, 1],
        [112, 1, 4, 3],
        [113, 1, 5, 3],
        [114, 1, 6, 3],
      ]
    );
    assert.deepEqual(buildPassageAyahKeys(RUQYAH_QURAN_PASSAGES[5]), [
      '114:1',
      '114:2',
      '114:3',
      '114:4',
      '114:5',
      '114:6',
    ]);
  });

  it('defines all 7 authentic Prophetic Ruqyah supplications with exact repeat counts', () => {
    assert.equal(RUQYAH_PROPHETIC_DUAS.length, 7);
    assert.deepEqual(
      RUQYAH_PROPHETIC_DUAS.map((d) => d.repeatCount),
      [3, 3, 3, 7, 3, 7, 1]
    );
    for (const dua of RUQYAH_PROPHETIC_DUAS) {
      assert.ok(dua.textAr.length > 15);
      assert.ok(dua.sourceAr.length > 3);
      assert.ok(dua.virtueAr.length > 10);
    }
    assert.ok(RUQYAH_PROPHETIC_DUAS[3].noteAr?.includes('بِسْمِ اللهِ'));
  });

  it('validates all 6 Sakina verses and 7 Reassurance verses against Hafs Surah bounds', () => {
    assert.deepEqual(
      SAKINA_GROUP_SIX.map((s) => `${s.surah}:${s.fromAyah}-${s.toAyah}`),
      ['2:248-248', '9:26-26', '9:40-40', '48:4-4', '48:18-18', '48:26-26']
    );
    assert.deepEqual(
      SAKINA_GROUP_REASSURANCE.map((s) => `${s.surah}:${s.fromAyah}-${s.toAyah}`),
      ['13:28-28', '94:5-6', '3:173-173', '65:3-3', '2:153-153', '21:87-87', '39:53-53']
    );

    for (const ref of [...RUQYAH_QURAN_PASSAGES, ...ALL_SAKINA_PASSAGES]) {
      const meta = getSurahMeta(ref.surah);
      assert.ok(meta, `Missing Surah meta ${ref.surah}`);
      assert.ok(ref.fromAyah >= 1 && ref.toAyah <= meta.ayahCount && ref.fromAyah <= ref.toAyah);
    }
  });

  it('computes completion ratio accurately and clamps over-counting', () => {
    const empty = computeRuqyahCompletionRatio({});
    assert.equal(empty.doneSteps, 0);
    assert.equal(empty.totalSteps, 39);
    assert.equal(empty.ratio, 0);

    const partial = computeRuqyahCompletionRatio({
      'rq-fatihah': 1,
      'rq-ikhlas': 99, // clamped to repeatCount = 3
    });
    assert.equal(partial.doneSteps, 4);

    const allDoneCounts: Record<string, number> = {};
    for (const item of RUQYAH_SEQUENCE) {
      allDoneCounts[item.id] = item.repeatCount;
    }
    const full = computeRuqyahCompletionRatio(allDoneCounts);
    assert.equal(full.doneSteps, 39);
    assert.equal(full.ratio, 1);
  });

  it('includes balanced medical care guidance and zero emojis across Ruqyah data', () => {
    const medical = RUQYAH_ETIQUETTE_ITEMS.find((e) => e.id === 'et-medical');
    assert.ok(medical && medical.bodyAr.includes('استشارة الطبيب'));

    const allText = JSON.stringify({
      RUQYAH_QURAN_PASSAGES,
      RUQYAH_PROPHETIC_DUAS,
      ALL_SAKINA_PASSAGES,
      RUQYAH_ETIQUETTE_ITEMS,
    });
    assert.equal(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(allText), false);
  });
});
