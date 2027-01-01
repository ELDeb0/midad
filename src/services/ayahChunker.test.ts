import {describe, it} from 'node:test';
import assert from 'node:assert/strict';
import {
  alignChunkBoundariesWithRms,
  chunkLongAyahText,
  computeBreathingPauseMs,
} from './ayahChunker';

const AYAH_AL_KURSI =
  'ٱللَّهُ لَآ إِلَٰهَ إِلَّا هُوَ ٱلْحَىُّ ٱلْقَيُّومُ ۚ لَا تَأْخُذُهُۥ سِنَةٌ وَلَا نَوْمٌ ۚ لَّهُۥ مَا فِى ٱلسَّمَٰوَٰتِ وَمَا فِى ٱلْأَرْضِ ۗ مَن ذَا ٱلَّذِى يَشْفَعُ عِندَهُۥٓ إِلَّا بِإِذْنِهِۦ ۚ يَعْلَمُ مَا بَيْنَ أَيْدِيهِمْ وَمَا خَلْفَهُمْ ۖ وَلَا يُحِيطُونَ بِشَىْءٍ مِّنْ عِلْمِهِۦٓ إِلَّا بِمَا شَآءَ ۚ وَسِعَ كُرْسِيُّهُ ٱلسَّمَٰوَٰتِ وَٱلْأَرْضَ ۖ وَلَا يَـُٔودُهُۥ حِفْظُهُمَا ۚ وَهُوَ ٱلْعَلِىُّ ٱلْعَظِيمُ';

describe('ayahChunker smart waqf splitting & RMS silence detection', () => {
  it('keeps short ayahs (<= 11 words) intact as a single chunk', () => {
    const chunks = chunkLongAyahText('قُلْ هُوَ ٱللَّهُ أَحَدٌ');
    assert.equal(chunks.length, 1);
  });

  it('splits Ayah Al-Kursi (2:255) cleanly at Quranic Waqf boundaries with no orphan tails', () => {
    const chunks = chunkLongAyahText(AYAH_AL_KURSI);
    assert.ok(chunks.length >= 5, `Expected >= 5 natural chunks, got ${chunks.length}`);
    for (const ch of chunks) {
      assert.ok(ch.wordCount >= 3, `Expected chunk "${ch.text}" to have >= 3 words, got ${ch.wordCount}`);
    }
    assert.ok(chunks[0].text.includes('ٱلْقَيُّومُ'));
    assert.ok(chunks[chunks.length - 1].text.includes('ٱلْعَظِيمُ'));
  });

  it('snaps chunk cut points onto real RMS breath silence troughs (>= 160ms)', () => {
    const sampleRate = 1000; // lightweight synthetic 1kHz waveform
    const durationSec = 10;
    const samples = new Float32Array(sampleRate * durationSec);

    // Speech tone everywhere except a real 400ms silence trough at 4.8s..5.2s
    for (let i = 0; i < samples.length; i += 1) {
      const t = i / sampleRate;
      const inPause = t >= 4.8 && t <= 5.2;
      samples[i] = inPause ? 0.0 : 0.45 * Math.sin(2 * Math.PI * 180 * t);
    }

    const fakeChunks = [
      {index: 0, text: 'مقطع أول', wordCount: 5, charWeight: 50},
      {index: 1, text: 'مقطع ثانٍ', wordCount: 5, charWeight: 50},
    ];
    const aligned = alignChunkBoundariesWithRms(samples, sampleRate, durationSec, fakeChunks);
    assert.equal(aligned.length, 2);
    assert.ok(
      aligned[0].endSec >= 4.8 && aligned[0].endSec <= 5.2,
      `Expected cut snapped into real silence [4.8, 5.2], got ${aligned[0].endSec}`
    );
    assert.equal(aligned[0].startSec, 0);
    assert.equal(aligned[1].endSec, durationSec);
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
