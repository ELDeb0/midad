import test from 'node:test';
import assert from 'node:assert/strict';
import {segmentTajweedText} from './tajweed';

test('segmentTajweedText is 100% lossless and preserves every letter and diacritic', () => {
  const samples = [
    'بِسْمِ ٱللَّهِ ٱلرَّحْمَـٰنِ ٱلرَّحِيمِ',
    'صِرَٰطَ ٱلَّذِينَ أَنْعَمْتَ عَلَيْهِمْ غَيْرِ ٱلْمَغْضُوبِ عَلَيْهِمْ وَلَا ٱلضَّآلِّينَ',
    'وَلَمْ يَكُن لَّهُۥ كُفُوًا أَحَدٌۢ',
    'إِنَّا أَعْطَيْنَـٰكَ ٱلْكَوْثَرَ',
  ];

  for (const sample of samples) {
    const segments = segmentTajweedText(sample);
    const reconstructed = segments.map((s) => s.text).join('');
    assert.equal(reconstructed, sample);
  }
});

test('segmentTajweedText classifies ghunnah, madd, qalqalah, and wasl accurately', () => {
  const ghunnahHits = segmentTajweedText('إِنَّ').filter((s) => s.rule === 'ghunnah');
  assert.ok(ghunnahHits.length > 0);

  const maddHits = segmentTajweedText('ٱلضَّآلِّينَ').filter((s) => s.rule === 'madd');
  assert.ok(maddHits.length > 0);

  const qalqalahHits = segmentTajweedText('لَمْ يَلِدْ').filter((s) => s.rule === 'qalqalah');
  assert.ok(qalqalahHits.length > 0);

  const waslHits = segmentTajweedText('ٱلْحَمْدُ').filter((s) => s.rule === 'wasl');
  assert.ok(waslHits.length > 0);
});
