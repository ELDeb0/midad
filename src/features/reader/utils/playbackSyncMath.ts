import {getMadaniCoordsForAyah} from '../../../data/madaniPageMap';
import type {PlaybackCoordinates, ReadingMode} from '../../../types';
import {formatMushafNumber} from '../../../utils';
import {getSpreadPages} from './readerMath';

/**
 * Builds canonical PlaybackCoordinates strictly from the verified 6,236-ayah Madani map.
 * Never approximates page numbers or relies on fragile UI effects.
 */
export function buildPlaybackCoordinates(
  surah: number,
  ayah: number,
  isAyahSynced: boolean
): PlaybackCoordinates | null {
  const coords = getMadaniCoordsForAyah(surah, ayah);
  if (!coords) return null;
  return {
    surah: coords.surah,
    ayah: coords.ayah,
    ayahKey: coords.ayahKey,
    globalAyahIndex: coords.globalAyahIndex,
    page: coords.page,
    juz: coords.juz,
    hizb: coords.hizb,
    isAyahSynced,
  };
}

/**
 * Checks whether `targetPage` is currently visible on screen.
 * In Desktop Two-Page Open Book Spread mode, both the odd right page
 * and even left page are visible simultaneously — so auto-turn ONLY fires
 * when recitation leaves the active odd/even spread pair.
 */
export function isPageVisibleInReader(
  targetPage: number,
  currentPage: number,
  effectiveSpread: boolean
): boolean {
  if (!effectiveSpread) {
    return targetPage === currentPage;
  }
  const spread = getSpreadPages(currentPage);
  return targetPage === spread.rightOddPage || targetPage === spread.leftEvenPage;
}

export type SyncAction =
  | {type: 'none'}
  | {type: 'flip-page'; targetPage: number}
  | {type: 'scroll-ayah'; ayahKey: string};

/**
 * Pure decision function for Single Source of Truth playback-to-reader synchronization.
 */
export function resolvePlaybackSyncAction(params: {
  playback: PlaybackCoordinates | null;
  isActivePlayback: boolean;
  autoTurnPage: boolean;
  isFollowingPlayback: boolean;
  readingMode: ReadingMode;
  currentPage: number;
  effectiveSpread: boolean;
}): SyncAction {
  const {
    playback,
    isActivePlayback,
    autoTurnPage,
    isFollowingPlayback,
    readingMode,
    currentPage,
    effectiveSpread,
  } = params;

  if (!playback || !isActivePlayback || !playback.isAyahSynced) {
    return {type: 'none'};
  }
  if (!autoTurnPage || !isFollowingPlayback) {
    return {type: 'none'};
  }

  const pageVisible = isPageVisibleInReader(playback.page, currentPage, effectiveSpread);
  if (!pageVisible) {
    return {type: 'flip-page', targetPage: playback.page};
  }

  if (readingMode === 'verse') {
    return {type: 'scroll-ayah', ayahKey: playback.ayahKey};
  }

  return {type: 'none'};
}

/**
 * Formats the calm Return-to-Playback pill label rendered inside <BottomChromeStack />.
 */
export function formatReturnToPlaybackLabel(page: number, useArabicIndic: boolean): string {
  return `العودة للآية المتلوة • ص ${formatMushafNumber(page, useArabicIndic)}`;
}
