import {describe, it} from 'node:test';
import assert from 'node:assert/strict';
import {
  TOTAL_QURAN_AYAHS,
  getExactPageForAyah,
  getFirstAyahKeyOnPage,
  getMadaniCoordsForAyah,
  getNextAyahKey,
  getPrevAyahKey,
  getSurahAyahFromGlobal,
} from '../../../data/madaniPageMap';
import {
  buildPlaybackCoordinates,
  formatReturnToPlaybackLabel,
  isPageVisibleInReader,
  resolvePlaybackSyncAction,
} from './playbackSyncMath';

describe('madaniPageMap (verified 6,236-ayah authoritative map)', () => {
  it('verifies Page 1 -> 2 cross-surah transition (Al-Fatihah 1:7 -> Al-Baqarah 2:1)', () => {
    assert.equal(getExactPageForAyah(1, 7), 1);
    assert.equal(getNextAyahKey(1, 7), '2:1');
    assert.equal(getExactPageForAyah(2, 1), 2);
    assert.equal(getPrevAyahKey(2, 1), '1:7');
  });

  it('verifies Page 2 -> 3 mid-surah transition inside Al-Baqarah', () => {
    assert.equal(getExactPageForAyah(2, 5), 2);
    assert.equal(getNextAyahKey(2, 5), '2:6');
    assert.equal(getExactPageForAyah(2, 6), 3);
  });

  it('verifies Page 49 -> 50 -> 51 (end of Al-Baqarah -> start of Aal-Imran -> mid Aal-Imran)', () => {
    assert.equal(getExactPageForAyah(2, 286), 49);
    assert.equal(getNextAyahKey(2, 286), '3:1');
    assert.equal(getExactPageForAyah(3, 1), 50);
    assert.equal(getExactPageForAyah(3, 9), 50);
    assert.equal(getNextAyahKey(3, 9), '3:10');
    assert.equal(getExactPageForAyah(3, 10), 51);
  });

  it('verifies Page 603 -> 604 short surahs multiple per page (111 -> 112 -> 113 -> 114)', () => {
    assert.equal(getExactPageForAyah(111, 5), 603);
    assert.equal(getNextAyahKey(111, 5), '112:1');
    assert.equal(getExactPageForAyah(112, 1), 604);
    assert.equal(getNextAyahKey(112, 4), '113:1');
    assert.equal(getExactPageForAyah(113, 1), 604);
    assert.equal(getNextAyahKey(113, 5), '114:1');
    assert.equal(getExactPageForAyah(114, 6), 604);
    assert.equal(getNextAyahKey(114, 6), null);
    assert.equal(getPrevAyahKey(1, 1), null);
  });

  it('covers all 6,236 global ayahs contiguously and returns valid first ayah for page boundaries', () => {
    const first = getSurahAyahFromGlobal(1);
    const last = getSurahAyahFromGlobal(TOTAL_QURAN_AYAHS);
    assert.deepEqual(first, {surah: 1, ayah: 1});
    assert.deepEqual(last, {surah: 114, ayah: 6});
    assert.equal(getFirstAyahKeyOnPage(1), '1:1');
    assert.equal(getFirstAyahKeyOnPage(2), '2:1');
    assert.equal(getFirstAyahKeyOnPage(50), '3:1');
    assert.equal(getFirstAyahKeyOnPage(604), '112:1');
    assert.deepEqual(getMadaniCoordsForAyah(2, 255), {
      surah: 2,
      ayah: 255,
      ayahKey: '2:255',
      globalAyahIndex: 262,
      page: 42,
      juz: 3,
      hizb: 5,
    });
  });
});

describe('playbackSyncMath', () => {
  it('flips page automatically when crossing 1 -> 2 with following ON', () => {
    const playback = buildPlaybackCoordinates(2, 1, true);
    const action = resolvePlaybackSyncAction({
      playback,
      isActivePlayback: true,
      autoTurnPage: true,
      isFollowingPlayback: true,
      readingMode: 'page',
      currentPage: 1,
      effectiveSpread: false,
    });
    assert.deepEqual(action, {type: 'flip-page', targetPage: 2});
  });

  it('does NOT flip in Desktop Two-Page Spread when both pages are visible together', () => {
    assert.equal(isPageVisibleInReader(2, 1, true), true);
    assert.equal(isPageVisibleInReader(3, 1, true), false);
    assert.equal(isPageVisibleInReader(50, 49, true), true);
    assert.equal(isPageVisibleInReader(51, 50, true), false);

    const pbPage2 = buildPlaybackCoordinates(2, 1, true);
    assert.deepEqual(
      resolvePlaybackSyncAction({
        playback: pbPage2,
        isActivePlayback: true,
        autoTurnPage: true,
        isFollowingPlayback: true,
        readingMode: 'page',
        currentPage: 1,
        effectiveSpread: true,
      }),
      {type: 'none'}
    );

    const pbPage3 = buildPlaybackCoordinates(2, 6, true);
    assert.deepEqual(
      resolvePlaybackSyncAction({
        playback: pbPage3,
        isActivePlayback: true,
        autoTurnPage: true,
        isFollowingPlayback: true,
        readingMode: 'page',
        currentPage: 1,
        effectiveSpread: true,
      }),
      {type: 'flip-page', targetPage: 3}
    );
  });

  it('scrolls to active ayah in Fluid Reflow Mode when already on the same page', () => {
    const pb = buildPlaybackCoordinates(2, 3, true);
    assert.deepEqual(
      resolvePlaybackSyncAction({
        playback: pb,
        isActivePlayback: true,
        autoTurnPage: true,
        isFollowingPlayback: true,
        readingMode: 'verse',
        currentPage: 2,
        effectiveSpread: false,
      }),
      {type: 'scroll-ayah', ayahKey: '2:3'}
    );
  });

  it('never snatches the reader back after manual browse-away or for surah-only reciters', () => {
    const pb = buildPlaybackCoordinates(2, 1, true);
    assert.deepEqual(
      resolvePlaybackSyncAction({
        playback: pb,
        isActivePlayback: true,
        autoTurnPage: true,
        isFollowingPlayback: false,
        readingMode: 'page',
        currentPage: 10,
        effectiveSpread: false,
      }),
      {type: 'none'}
    );

    const surahOnly = buildPlaybackCoordinates(2, 1, false);
    assert.deepEqual(
      resolvePlaybackSyncAction({
        playback: surahOnly,
        isActivePlayback: true,
        autoTurnPage: true,
        isFollowingPlayback: true,
        readingMode: 'page',
        currentPage: 1,
        effectiveSpread: false,
      }),
      {type: 'none'}
    );
  });

  it('formats Return-to-Playback pill label cleanly', () => {
    assert.equal(formatReturnToPlaybackLabel(50, true), 'العودة للآية المتلوة • ص ٥٠');
    assert.equal(formatReturnToPlaybackLabel(50, false), 'العودة للآية المتلوة • ص 50');
  });
});
