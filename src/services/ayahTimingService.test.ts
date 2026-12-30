import {describe, it} from 'node:test';
import assert from 'node:assert/strict';
import {
  buildTimingSegmentsFromMarks,
  findAyahAtTimeMs,
  findSegmentByAyah,
  validateTimingJson,
} from './ayahTimingService.ts';

describe('ayahTimingService', () => {
  it('builds monotonic segments from user tap marks', () => {
    const segs = buildTimingSegmentsFromMarks([1, 2, 3], [0, 4200, 9100], 14500);
    assert.deepEqual(segs, [
      {ayah: 1, startMs: 0, endMs: 4200},
      {ayah: 2, startMs: 4200, endMs: 9100},
      {ayah: 3, startMs: 9100, endMs: 14500},
    ]);
  });

  it('finds exact ayah segment using binary search and clamps boundaries', () => {
    const segs = [
      {ayah: 1, startMs: 0, endMs: 4000},
      {ayah: 2, startMs: 4000, endMs: 9500},
      {ayah: 3, startMs: 9500, endMs: 15000},
    ];
    assert.equal(findAyahAtTimeMs(segs, -100)?.ayah, 1);
    assert.equal(findAyahAtTimeMs(segs, 0)?.ayah, 1);
    assert.equal(findAyahAtTimeMs(segs, 3999)?.ayah, 1);
    assert.equal(findAyahAtTimeMs(segs, 4000)?.ayah, 2);
    assert.equal(findAyahAtTimeMs(segs, 9499)?.ayah, 2);
    assert.equal(findAyahAtTimeMs(segs, 12000)?.ayah, 3);
    assert.equal(findAyahAtTimeMs(segs, 99999)?.ayah, 3);
    assert.equal(findAyahAtTimeMs([], 1000), null);
    assert.equal(findSegmentByAyah(segs, 2)?.startMs, 4000);
  });

  it('validates imported timing JSON strictly', () => {
    const ok = validateTimingJson({
      reciterId: 'abdulrahman-mossad',
      surahNumber: 1,
      source: 'imported',
      segments: [
        {ayah: 1, startMs: 0, endMs: 3000},
        {ayah: 2, startMs: 3000, endMs: 7000},
      ],
    });
    assert.equal(ok.ok, true);
    if (ok.ok) {
      assert.equal(ok.segments.length, 2);
      assert.equal(ok.reciterId, 'abdulrahman-mossad');
    }

    const bad = validateTimingJson({
      reciterId: 'x',
      surahNumber: 1,
      segments: [{ayah: 1, startMs: 5000, endMs: 2000}],
    });
    assert.equal(bad.ok, false);

    const empty = validateTimingJson({reciterId: 'x', surahNumber: 1, segments: []});
    assert.equal(empty.ok, false);
  });
});
