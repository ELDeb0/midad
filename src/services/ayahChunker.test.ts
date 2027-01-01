import {describe, it} from 'node:test';
import assert from 'node:assert/strict';
import {
  buildManualAnchorChunks,
  buildWaqfSafeChunks,
  computeBreathingPauseMs,
  hasForbiddenWaqfMark,
  hasPermissibleWaqfMark,
  splitAyahDisplayWords,
  type QdcWordSegmentTuple,
} from './ayahChunker';

describe('ayahChunker verified Waqf-safe segmentation', () => {
  it('detects permissible Waqf marks and strictly blocks forbidden la-waqf (ۙ)', () => {
    assert.equal(hasPermissibleWaqfMark('ٱلْقَيُّومُ ۚ'), true);
    assert.equal(hasPermissibleWaqfMark('ٱلْأَرْضِ ۗ'), true);
    assert.equal(hasPermissibleWaqfMark('خَلْفَهُمْ ۖ'), true);
    assert.equal(hasPermissibleWaqfMark('كَذَٰلِكَ ۘ'), true);
    assert.equal(hasPermissibleWaqfMark('فِيهِ ۛ'), true);

    assert.equal(hasForbiddenWaqfMark('قَٰلُوا۟ ۙ'), true);
    assert.equal(hasPermissibleWaqfMark('قَٰلُوا۟ ۙ'), false);
  });

  it('builds exact word-indexed chunks ONLY when segment count equals word count 1:1', () => {
    const text =
      'كلمة١ كلمة٢ كلمة٣ ۙ كلمة٤ كلمة٥ ۚ كلمة٦ كلمة٧ كلمة٨ كلمة٩ ۗ كلمة١٠ كلمة١١ كلمة١٢';
    // Include standalone marks to verify attachment
    const words = splitAyahDisplayWords(text);
    assert.equal(words.length, 12);

    const segments: QdcWordSegmentTuple[] = words.map((_, i) => [
      i + 1,
      i * 1000,
      i * 1000 + 850,
    ]);

    const chunks = buildWaqfSafeChunks(
      words,
      segments,
      'https://download.quranicaudio.com/qdc/khalil_al_husary/muallim/2.mp3'
    );
    assert.ok(chunks, 'Expected verified chunks');
    assert.equal(chunks.length, 3);
    // MUST NOT cut at forbidden ۙ (word index 2)
    assert.equal(chunks[0].startWordIndex, 0);
    assert.equal(chunks[0].endWordIndex, 4); // word 5 ends with ۚ
    assert.equal(chunks[0].text, words.slice(0, 5).join(' '));
    assert.equal(chunks[0].startMs, 0);
    assert.equal(chunks[0].endMs, 4850);

    assert.equal(chunks[1].startWordIndex, 5);
    assert.equal(chunks[1].endWordIndex, 8); // word 9 ends with ۗ
    assert.equal(chunks[1].text, words.slice(5, 9).join(' '));

    assert.equal(chunks[2].startWordIndex, 9);
    assert.equal(chunks[2].endWordIndex, 11);
    assert.equal(chunks[2].text, words.slice(9, 12).join(' '));
  });

  it('returns null on word-count mismatch (e.g. 2:282 141 segments vs 128 words) so full ayah plays safely', () => {
    const words = splitAyahDisplayWords(
      'كلمة١ كلمة٢ كلمة٣ كلمة٤ ۚ كلمة٥ كلمة٦ كلمة٧ كلمة٨ كلمة٩'
    );
    // Mismatched segment count
    const mismatched: QdcWordSegmentTuple[] = words
      .slice(0, words.length - 1)
      .map((_, i) => [i + 1, i * 1000, i * 1000 + 800]);
    assert.equal(
      buildWaqfSafeChunks(words, mismatched, 'https://example.com/2.mp3'),
      null
    );
  });

  it('builds manual anchor chunks and blocks forbidden ۙ anchor points', () => {
    const words = splitAyahDisplayWords(
      'أ ب ج ۙ د ه و ۚ ز ح ط ي'
    );
    const chunks = buildManualAnchorChunks(
      words,
      [
        {endWordIndex: 2, endMs: 3000}, // forbidden ۙ — must be ignored!
        {endWordIndex: 5, endMs: 6500}, // valid
      ],
      'https://everyayah.com/data/Husary_Muallim_128kbps/002255.mp3',
      12000
    );
    assert.ok(chunks);
    assert.equal(chunks.length, 2);
    assert.equal(chunks[0].startWordIndex, 0);
    assert.equal(chunks[0].endWordIndex, 5);
    assert.equal(chunks[0].source, 'manual_anchor');
    assert.equal(chunks[1].startWordIndex, 6);
    assert.equal(chunks[1].endWordIndex, 9);
  });

  it('computes generous non-zero breathing repetition pauses for comfortable & long presets', () => {
    assert.ok(computeBreathingPauseMs(2, 'comfortable', true) >= 4500);
    assert.ok(computeBreathingPauseMs(5, 'comfortable', true) >= 8000);
    assert.ok(computeBreathingPauseMs(2, 'long', true) >= 6000);
    assert.ok(
      computeBreathingPauseMs(5, 'long', false) > computeBreathingPauseMs(5, 'comfortable', false)
    );
  });
});
