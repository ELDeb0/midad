import React, {useRef} from 'react';
import {AnimatePresence, motion} from 'framer-motion';
import {ChevronUp, Moon, Pause, Play, X} from 'lucide-react';
import {audioEngine} from '../../../services/audioEngine';
import {audioRepository} from '../../../services/audioRepository';
import {getSurahMeta} from '../../../data/surahCatalog';
import {formatSleepCountdown} from '../utils/audioMath';
import type {AudioPlayerState} from '../../../types';
import {formatCitation} from '../../../utils';

interface MiniAudioDockProps {
  audio: AudioPlayerState;
  hiddenForFocus?: boolean;
  onExpand: () => void;
  onOpenReciterPicker?: () => void;
}

/**
 * Compact floating Mini Audio Dock anchored cleanly above the mobile tab bar.
 * Features a razor-thin interactive seekable progress thread along its top edge.
 */
export const MiniAudioDock: React.FC<MiniAudioDockProps> = ({
  audio,
  hiddenForFocus = false,
  onExpand,
  onOpenReciterPicker,
}) => {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const show = audio.isVisible && !hiddenForFocus;

  const reciter = audioRepository.getReciter(audio.reciterId);
  const [surahStr, ayahStr] = (audio.currentAyahKey ?? '1:1').split(':');
  const surahNumber = Number(surahStr);
  const ayahNumber = Number(ayahStr);
  const surah = getSurahMeta(surahNumber);

  const progress =
    audio.durationSec > 0 ? Math.min(1, Math.max(0, audio.currentTimeSec / audio.durationSec)) : 0;

  const handleSeek = (clientX: number) => {
    const el = trackRef.current;
    if (!el || audio.durationSec <= 0) return;
    const rect = el.getBoundingClientRect();
    // Mirror RTL fill: right edge = 0%, left edge = 100%
    const ratio = Math.max(0, Math.min(1, (rect.right - clientX) / rect.width));
    audioEngine.seek(ratio * audio.durationSec);
  };

  const sleepLabel =
    audio.sleepTimerMode === 'minutes'
      ? formatSleepCountdown(audio.sleepTimerRemainingSec)
      : audio.sleepTimerMode === 'page'
        ? 'الصفحة'
        : audio.sleepTimerMode === 'surah'
          ? 'السورة'
          : audio.sleepTimerMode === 'ayahs'
            ? `${audio.sleepTimerRemainingAyahs ?? 0} آية`
            : null;

  return (
    <AnimatePresence>
      {show && (
        <motion.div
          initial={{y: 16, opacity: 0}}
          animate={{y: 0, opacity: 1}}
          exit={{y: 16, opacity: 0}}
          transition={{duration: 0.22, ease: [0.16, 1, 0.3, 1]}}
          role="region"
          aria-label="شريط التلاوة المصغّر"
          className="pointer-events-auto relative w-full max-w-xl bg-sheet border border-hairline-strong rounded-xl overflow-hidden shadow-[0_10px_28px_rgba(0,0,0,0.38)]"
        >
            {/* Razor-thin interactive seekable progress thread along TOP edge */}
            <div
              ref={trackRef}
              role="slider"
              tabIndex={0}
              aria-label="تقديم أو إرجاع التلاوة"
              aria-valuemin={0}
              aria-valuemax={Math.round(audio.durationSec || 0)}
              aria-valuenow={Math.round(audio.currentTimeSec || 0)}
              onPointerDown={(e) => {
                e.stopPropagation();
                handleSeek(e.clientX);
              }}
              onKeyDown={(e) => {
                if (e.key === 'ArrowLeft') {
                  e.preventDefault();
                  audioEngine.seek(audio.currentTimeSec + 5);
                } else if (e.key === 'ArrowRight') {
                  e.preventDefault();
                  audioEngine.seek(audio.currentTimeSec - 5);
                }
              }}
              className="group relative h-[10px] -mt-[3px] flex items-center cursor-pointer"
            >
              <div className="w-full h-[2px] group-hover:h-[3px] transition-all bg-[var(--midad-hairline)] overflow-hidden">
                <div
                  className="h-full bg-[var(--midad-accent)] origin-right transition-transform duration-150"
                  style={{width: '100%', transform: `scaleX(${Math.max(0.002, progress)})`}}
                />
              </div>
            </div>

            <div className="px-3.5 pb-2.5 pt-1 flex items-center gap-3 min-h-[54px]">
              {/* Tiny circular Play / Pause */}
              <button
                type="button"
                onClick={() => void audioEngine.togglePlayPause()}
                aria-label={audio.isPlaying ? 'إيقاف مؤقت' : 'تشغيل التلاوة'}
                className="w-10 h-10 rounded-full border border-[var(--midad-accent)] bg-accent-soft text-accent inline-flex items-center justify-center shrink-0 hover:opacity-90 transition-opacity cursor-pointer"
              >
                {audio.isPlaying ? (
                  <Pause size={16} strokeWidth={1.6} />
                ) : (
                  <Play size={16} strokeWidth={1.6} className="translate-x-[1px]" />
                )}
              </button>

              {/* Tap center to expand Listening Sanctuary */}
              <button
                type="button"
                onClick={onExpand}
                className="flex-1 min-w-0 text-right cursor-pointer py-1 flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <p className="text-sm font-medium text-ink truncate">
                      {surah ? `سورة ${surah.nameAr}` : 'القرآن الكريم'}
                    </p>
                    <span
                      dir="ltr"
                      className="bidi-ltr font-mono-tabular text-[11px] text-accent shrink-0"
                    >
                      {formatCitation(surahNumber, ayahNumber)}
                    </span>
                  </div>
                  <p className="text-xs text-ink-muted truncate mt-0.5">{reciter.nameAr}</p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {sleepLabel && (
                    <span className="inline-flex items-center gap-1 text-[11px] text-accent">
                      <Moon size={12} strokeWidth={1.5} />
                      <span dir="ltr" className="bidi-ltr font-mono-tabular">
                        {sleepLabel}
                      </span>
                    </span>
                  )}
                  <ChevronUp size={16} strokeWidth={1.4} className="text-ink-muted" />
                </div>
              </button>

              {/* Close / Stop */}
              <button
                type="button"
                onClick={() => audioEngine.stopAndHide()}
                aria-label="إغلاق شريط التلاوة"
                className="w-9 h-9 rounded-md text-ink-muted hover:text-ink hover:bg-[var(--midad-hover)] inline-flex items-center justify-center shrink-0 transition-colors cursor-pointer"
              >
                <X size={15} strokeWidth={1.5} />
              </button>
            </div>

            {audio.errorMessage && (
              <div
                role="alert"
                className="px-3.5 py-2.5 border-t border-hairline bg-canvas/85 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px]"
              >
                <span className="text-ink-secondary leading-snug">{audio.errorMessage}</span>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => void audioEngine.retryCurrent()}
                    className="px-2.5 min-h-[30px] rounded-md border border-hairline bg-sheet text-ink font-medium hover:bg-[var(--midad-hover)] transition-colors cursor-pointer"
                  >
                    إعادة المحاولة
                  </button>
                  <button
                    type="button"
                    onClick={() => void audioEngine.switchToFallbackReciter()}
                    className="px-2.5 min-h-[30px] rounded-md border border-[var(--midad-accent)] bg-accent-soft text-accent font-medium hover:opacity-90 transition-opacity cursor-pointer"
                  >
                    التبديل لقارئ بديل متاح
                  </button>
                </div>
              </div>
            )}

            {!audio.errorMessage &&
              (!reciter.supportsAyahGapless || (audio.playback && !audio.playback.isAyahSynced)) && (
                <div
                  role="status"
                  className="px-3.5 py-2 border-t border-hairline bg-canvas/70 flex items-center justify-between gap-2 text-[11px]"
                >
                  <span className="text-ink-secondary leading-snug">
                    تلاوة سورة كاملة — التظليل التلقائي متاح مع القراء المتزامنين بالآية
                  </span>
                  <button
                    type="button"
                    onClick={onOpenReciterPicker ?? onExpand}
                    className="shrink-0 text-accent font-medium hover:underline cursor-pointer"
                  >
                    اختر قارئاً متزامناً
                  </button>
                </div>
              )}
          </motion.div>
      )}
    </AnimatePresence>
  );
};
