import React, {useEffect, useState} from 'react';
import {AnimatePresence, motion} from 'framer-motion';
import {
  BookOpenText,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Moon,
  Pause,
  Play,
  Repeat,
  Repeat1,
  SlidersHorizontal,
  UserRound,
  Volume2,
} from 'lucide-react';
import {audioEngine} from '../../../services/audioEngine';
import {audioRepository} from '../../../services/audioRepository';
import {quranRepository} from '../../../services/quranRepository';
import {getSurahMeta} from '../../../data/surahCatalog';
import {
  formatSleepCountdown,
  PLAYBACK_SPEEDS,
  SLEEP_MINUTE_PRESETS,
} from '../utils/audioMath';
import {ReciterPickerModal} from './ReciterPickerModal';
import type {AudioBitrate, AudioPlayerState, AyahRecord} from '../../../types';
import {formatAudioDuration, formatCitation} from '../../../utils';

interface ListeningSanctuarySheetProps {
  open: boolean;
  audio: AudioPlayerState;
  autoTurnPage: boolean;
  normalizeVolume: boolean;
  onToggleAutoTurnPage: () => void;
  onToggleNormalizeVolume: () => void;
  onSelectReciter: (reciterId: string, bitrate: AudioBitrate) => void;
  onJumpToTafsir: (ayahKey: string) => void;
  onClose: () => void;
}

export const ListeningSanctuarySheet: React.FC<ListeningSanctuarySheetProps> = ({
  open,
  audio,
  autoTurnPage,
  normalizeVolume,
  onToggleAutoTurnPage,
  onToggleNormalizeVolume,
  onSelectReciter,
  onJumpToTafsir,
  onClose,
}) => {
  const [ayah, setAyah] = useState<AyahRecord | null>(null);
  const [reciterOpen, setReciterOpen] = useState(false);
  const [reciterInitialFilter, setReciterInitialFilter] = useState<'all' | 'ayah'>('all');
  const [customAyahs, setCustomAyahs] = useState(5);
  const [selectedSleepMinutes, setSelectedSleepMinutes] = useState<number | null>(null);

  const reciter = audioRepository.getReciter(audio.reciterId);
  const activeKey = audio.currentAyahKey ?? '1:1';
  const [surahStr, ayahStr] = activeKey.split(':');
  const surahNumber = Number(surahStr) || 1;
  const ayahNumber = Number(ayahStr) || 1;
  const surah = getSurahMeta(surahNumber);

  useEffect(() => {
    if (!open || !audio.currentAyahKey) return;
    let active = true;
    void quranRepository.getAyahByKey(audio.currentAyahKey).then((rec) => {
      if (active) setAyah(rec ?? null);
    });
    return () => {
      active = false;
    };
  }, [open, audio.currentAyahKey]);

  const progress =
    audio.durationSec > 0 ? Math.min(100, (audio.currentTimeSec / audio.durationSec) * 100) : 0;

  const cycleRepeat = () => {
    if (audio.repeatMode === 'none') {
      audioEngine.setRepeatMode('ayah');
    } else if (audio.repeatMode === 'ayah') {
      audioEngine.setRepeatMode('none');
    } else {
      audioEngine.stopRangeLoop();
    }
  };

  return (
    <>
      <AnimatePresence>
        {open && (
          <div
            className="fixed inset-0 z-layer-sheet flex items-end md:items-center justify-center p-0 md:p-6"
            role="dialog"
            aria-modal="true"
            aria-label="ملاذ الاستماع"
          >
            <motion.div
              initial={{opacity: 0}}
              animate={{opacity: 1}}
              exit={{opacity: 0}}
              transition={{duration: 0.22}}
              onClick={onClose}
              className="absolute inset-0 bg-black/60"
            />

            <motion.div
              initial={{y: '100%', opacity: 0.9}}
              animate={{y: 0, opacity: 1}}
              exit={{y: '100%', opacity: 0.85}}
              transition={{type: 'spring', damping: 32, stiffness: 320}}
              className="relative z-10 w-full md:max-w-2xl max-h-[92dvh] bg-canvas border border-hairline rounded-t-2xl md:rounded-2xl flex flex-col overflow-hidden safe-pb"
            >
              {/* Header */}
              <div className="flex items-center justify-between px-5 py-4 border-b border-hairline shrink-0">
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="تصغير ملاذ الاستماع"
                  className="w-10 h-10 rounded-md text-ink-muted hover:text-ink hover:bg-[var(--midad-hover)] inline-flex items-center justify-center cursor-pointer"
                >
                  <ChevronDown size={20} strokeWidth={1.5} />
                </button>

                <div className="text-center">
                  <p className="text-xs text-ink-muted">ملاذ الاستماع</p>
                  <p className="text-sm font-medium text-ink mt-0.5">
                    {surah ? `سورة ${surah.nameAr}` : 'القرآن الكريم'}{' '}
                    <span
                      dir="ltr"
                      className="bidi-ltr font-mono-tabular text-xs text-accent mr-1"
                    >
                      {formatCitation(surahNumber, ayahNumber)}
                    </span>
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    onJumpToTafsir(activeKey);
                    onClose();
                  }}
                  aria-label="الانتقال إلى تفسير الآية"
                  className="w-10 h-10 rounded-md text-ink-muted hover:text-accent hover:bg-[var(--midad-hover)] inline-flex items-center justify-center cursor-pointer"
                >
                  <BookOpenText size={18} strokeWidth={1.5} />
                </button>
              </div>

              {/* Scrollable Sanctuary Body */}
              <div className="flex-1 overflow-y-auto px-6 py-7 space-y-8">
                {/* Centered Uthmanic Active Ayah + Delicate Ambient Hairline Pulse */}
                <div className="relative text-center py-6 px-3 min-h-[150px] flex flex-col items-center justify-center">
                  {/* Subtle GPU-accelerated geometric ring pulse while playing */}
                  <motion.svg
                    viewBox="0 0 120 120"
                    className="absolute inset-0 m-auto w-56 h-56 pointer-events-none opacity-25"
                    aria-hidden="true"
                    animate={
                      audio.isPlaying
                        ? {scale: [0.96, 1.04, 0.96], opacity: [0.16, 0.3, 0.16]}
                        : {scale: 1, opacity: 0.12}
                    }
                    transition={
                      audio.isPlaying
                        ? {duration: 4.6, repeat: Infinity, ease: 'easeInOut'}
                        : {duration: 0.4}
                    }
                  >
                    <circle
                      cx="60"
                      cy="60"
                      r="54"
                      fill="none"
                      stroke="var(--midad-accent)"
                      strokeWidth="0.6"
                    />
                    <circle
                      cx="60"
                      cy="60"
                      r="44"
                      fill="none"
                      stroke="var(--midad-hairline)"
                      strokeWidth="0.6"
                    />
                  </motion.svg>

                  <p className="relative font-quran text-2xl sm:text-[28px] leading-[2.35] text-ink max-w-xl">
                    {ayah?.textUthmani ?? 'بِسْمِ ٱللَّهِ ٱلرَّحْمَـٰنِ ٱلرَّحِيمِ'}
                  </p>
                  {audio.errorMessage && (
                    <div
                      role="alert"
                      className="relative mt-4 space-y-2.5 text-center max-w-md mx-auto rounded-lg border border-hairline bg-sheet px-4 py-3"
                    >
                      <p className="text-xs text-ink-secondary leading-relaxed">{audio.errorMessage}</p>
                      <div className="flex flex-wrap items-center justify-center gap-2">
                        <button
                          type="button"
                          onClick={() => void audioEngine.retryCurrent()}
                          className="px-3.5 min-h-[36px] rounded-md border border-hairline bg-canvas text-ink text-xs font-medium hover:bg-[var(--midad-hover)] transition-colors cursor-pointer"
                        >
                          إعادة المحاولة
                        </button>
                        <button
                          type="button"
                          onClick={() => void audioEngine.switchToFallbackReciter()}
                          className="px-3.5 min-h-[36px] rounded-md border border-[var(--midad-accent)] bg-accent-soft text-accent text-xs font-medium hover:opacity-90 transition-opacity cursor-pointer"
                        >
                          التبديل لقارئ بديل متاح
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {/* Reciter Selector Row */}
                <div className="flex justify-center">
                  <button
                    type="button"
                    onClick={() => {
                      setReciterInitialFilter('all');
                      setReciterOpen(true);
                    }}
                    className="inline-flex items-center gap-2.5 px-4 min-h-[42px] rounded-full border border-hairline bg-sheet text-xs text-ink hover:border-[var(--midad-accent)] transition-colors cursor-pointer"
                  >
                    <UserRound size={14} strokeWidth={1.5} className="text-accent" />
                    <span className="font-medium">{reciter.nameAr}</span>
                    <span className="text-ink-muted">· {reciter.styleAr}</span>
                    <span
                      dir="ltr"
                      className="bidi-ltr font-mono-tabular text-[11px] text-ink-muted"
                    >
                      {audio.bitrate} kbps
                    </span>
                  </button>
                </div>

                {(!reciter.supportsAyahGapless || (audio.playback && !audio.playback.isAyahSynced)) && (
                  <div
                    role="status"
                    className="max-w-lg mx-auto rounded-lg border border-hairline bg-sheet px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs"
                  >
                    <p className="text-ink-secondary leading-relaxed">
                      تلاوة سورة كاملة — التظليل التلقائي متاح مع القراء المتزامنين بالآية
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setReciterInitialFilter('ayah');
                        setReciterOpen(true);
                      }}
                      className="shrink-0 self-start sm:self-center px-3 min-h-[34px] rounded-md border border-[var(--midad-accent)] bg-accent-soft text-accent font-medium hover:opacity-90 transition-opacity cursor-pointer"
                    >
                      اختر قارئاً متزامناً
                    </button>
                  </div>
                )}

                {/* Progress Slider */}
                <div className="space-y-2 max-w-lg mx-auto">
                  <input
                    type="range"
                    aria-label="موضع التلاوة"
                    min={0}
                    max={audio.durationSec > 0 ? audio.durationSec : 1}
                    step={0.1}
                    value={Math.min(audio.currentTimeSec, audio.durationSec || 1)}
                    onChange={(e) => audioEngine.seek(Number(e.target.value))}
                    className="midad-slider w-full cursor-pointer"
                    dir="rtl"
                  />
                  <div className="flex items-center justify-between text-[11px] text-ink-muted">
                    <span dir="ltr" className="bidi-ltr font-mono-tabular">
                      {formatAudioDuration(audio.currentTimeSec)}
                    </span>
                    <span dir="ltr" className="bidi-ltr font-mono-tabular">
                      {progress > 0 ? formatAudioDuration(audio.durationSec) : '--:--'}
                    </span>
                  </div>
                </div>

                {/* Primary Transport Controls */}
                <div className="flex items-center justify-center gap-5">
                  <button
                    type="button"
                    onClick={cycleRepeat}
                    aria-label={
                      audio.repeatMode === 'ayah' ? 'إلغاء تكرار الآية' : 'تكرار الآية الحالية'
                    }
                    className={`w-11 h-11 rounded-full inline-flex items-center justify-center transition-colors cursor-pointer ${
                      audio.repeatMode !== 'none'
                        ? 'bg-accent-soft text-accent'
                        : 'text-ink-muted hover:text-ink hover:bg-[var(--midad-hover)]'
                    }`}
                  >
                    {audio.repeatMode === 'ayah' ? (
                      <Repeat1 size={18} strokeWidth={1.6} />
                    ) : (
                      <Repeat size={18} strokeWidth={1.5} />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => void audioEngine.prevAyah()}
                    aria-label="الآية السابقة"
                    className="w-12 h-12 rounded-full border border-hairline bg-sheet text-ink hover:bg-[var(--midad-hover)] inline-flex items-center justify-center transition-colors cursor-pointer"
                  >
                    <ChevronRight size={20} strokeWidth={1.5} />
                  </button>

                  <button
                    type="button"
                    onClick={() => void audioEngine.togglePlayPause()}
                    aria-label={audio.isPlaying ? 'إيقاف مؤقت' : 'تشغيل التلاوة'}
                    className="w-16 h-16 rounded-full border border-[var(--midad-accent)] bg-accent-soft text-accent inline-flex items-center justify-center hover:opacity-90 transition-opacity cursor-pointer"
                  >
                    {audio.isPlaying ? (
                      <Pause size={24} strokeWidth={1.6} />
                    ) : (
                      <Play size={24} strokeWidth={1.6} className="translate-x-[1px]" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => void audioEngine.nextAyah()}
                    aria-label="الآية التالية"
                    className="w-12 h-12 rounded-full border border-hairline bg-sheet text-ink hover:bg-[var(--midad-hover)] inline-flex items-center justify-center transition-colors cursor-pointer"
                  >
                    <ChevronLeft size={20} strokeWidth={1.5} />
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      onJumpToTafsir(activeKey);
                      onClose();
                    }}
                    aria-label="فتح التفسير لهذه الآية"
                    className="w-11 h-11 rounded-full text-ink-muted hover:text-ink hover:bg-[var(--midad-hover)] inline-flex items-center justify-center transition-colors cursor-pointer"
                  >
                    <BookOpenText size={18} strokeWidth={1.5} />
                  </button>
                </div>

                {/* Speed Selector */}
                <section className="space-y-2.5 pt-2 border-t border-hairline">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 text-xs text-ink-secondary">
                      <SlidersHorizontal size={13} strokeWidth={1.5} />
                      سرعة التلاوة
                    </span>
                    <span dir="ltr" className="bidi-ltr font-mono-tabular text-xs text-accent">
                      {audio.playbackRate}x
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {PLAYBACK_SPEEDS.map((speed) => {
                      const active = Math.abs(audio.playbackRate - speed) < 0.01;
                      return (
                        <button
                          key={speed}
                          type="button"
                          onClick={() => audioEngine.setPlaybackRate(speed)}
                          className={`px-3 min-h-[34px] text-xs rounded-md border transition-colors cursor-pointer ${
                            active
                              ? 'border-[var(--midad-accent)] bg-accent-soft text-accent font-medium'
                              : 'border-hairline text-ink-muted hover:text-ink'
                          }`}
                        >
                          <span dir="ltr" className="bidi-ltr font-mono-tabular">
                            {speed}x
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </section>

                {/* Smart Sleep Timer with gentle 8s fade-out */}
                <section className="space-y-3 pt-2 border-t border-hairline">
                  <div className="flex items-center justify-between gap-3">
                    <span className="inline-flex items-center gap-1.5 text-xs text-ink-secondary">
                      <Moon size={13} strokeWidth={1.5} />
                      مؤقت النوم الهادئ (تلاشٍ خلال ٨ ثوانٍ)
                    </span>
                    {audio.sleepTimerMode !== 'off' && (
                      <button
                        type="button"
                        onClick={() => audioEngine.cancelSleepTimer()}
                        className="text-xs text-accent hover:underline cursor-pointer"
                      >
                        إلغاء المؤقت
                        {audio.sleepTimerMode === 'minutes' && (
                          <span dir="ltr" className="bidi-ltr font-mono-tabular mr-1.5">
                            ({formatSleepCountdown(audio.sleepTimerRemainingSec)})
                          </span>
                        )}
                      </button>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {SLEEP_MINUTE_PRESETS.map((min) => {
                      const active =
                        audio.sleepTimerMode === 'minutes' && selectedSleepMinutes === min;
                      return (
                        <button
                          key={min}
                          type="button"
                          onClick={() => {
                            setSelectedSleepMinutes(min);
                            audioEngine.setSleepTimerMinutes(min);
                          }}
                          className={`px-3 min-h-[34px] text-xs rounded-md border transition-colors cursor-pointer ${
                            active
                              ? 'border-[var(--midad-accent)] bg-accent-soft text-accent font-medium'
                              : 'border-hairline text-ink-muted hover:text-ink'
                          }`}
                        >
                          <span dir="ltr" className="bidi-ltr font-mono-tabular">
                            {min}m
                          </span>
                        </button>
                      );
                    })}
                    <button
                      type="button"
                      onClick={() => audioEngine.setSleepTimerEndOfPage()}
                      className={`px-3 min-h-[34px] text-xs rounded-md border transition-colors cursor-pointer ${
                        audio.sleepTimerMode === 'page'
                          ? 'border-[var(--midad-accent)] bg-accent-soft text-accent font-medium'
                          : 'border-hairline text-ink-muted hover:text-ink'
                      }`}
                    >
                      نهاية الصفحة
                    </button>
                    <button
                      type="button"
                      onClick={() => audioEngine.setSleepTimerEndOfSurah()}
                      className={`px-3 min-h-[34px] text-xs rounded-md border transition-colors cursor-pointer ${
                        audio.sleepTimerMode === 'surah'
                          ? 'border-[var(--midad-accent)] bg-accent-soft text-accent font-medium'
                          : 'border-hairline text-ink-muted hover:text-ink'
                      }`}
                    >
                      نهاية السورة
                    </button>
                  </div>

                  <div className="flex items-center gap-2">
                    <span className="text-xs text-ink-muted">بعد</span>
                    <input
                      type="number"
                      min={1}
                      max={100}
                      aria-label="عدد الآيات لمؤقت النوم"
                      value={customAyahs}
                      onChange={(e) =>
                        setCustomAyahs(Math.max(1, Math.min(100, Number(e.target.value) || 1)))
                      }
                      className="w-16 min-h-[34px] px-2 text-center text-xs bg-sheet border border-hairline rounded-md text-ink"
                    />
                    <span className="text-xs text-ink-muted">آيات</span>
                    <button
                      type="button"
                      onClick={() => audioEngine.setSleepTimerAfterAyahs(customAyahs)}
                      className={`px-3 min-h-[34px] text-xs rounded-md border transition-colors cursor-pointer ${
                        audio.sleepTimerMode === 'ayahs'
                          ? 'border-[var(--midad-accent)] bg-accent-soft text-accent font-medium'
                          : 'border-hairline text-ink-muted hover:text-ink'
                      }`}
                    >
                      تفعيل
                    </button>
                  </div>
                </section>

                {/* Sync & Audio Normalization toggles */}
                <section className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-hairline">
                  <button
                    type="button"
                    role="switch"
                    aria-checked={autoTurnPage}
                    onClick={onToggleAutoTurnPage}
                    className={`p-3 rounded-lg border text-right transition-colors cursor-pointer flex items-center justify-between gap-2 ${
                      autoTurnPage
                        ? 'border-[var(--midad-accent)] bg-accent-soft text-accent'
                        : 'border-hairline bg-sheet text-ink-muted'
                    }`}
                  >
                    <span className="text-xs font-medium">متابعة الآية وقلب الصفحة تلقائياً</span>
                    <span className="text-[11px] shrink-0">{autoTurnPage ? 'مفعّل' : 'متوقف'}</span>
                  </button>

                  <button
                    type="button"
                    role="switch"
                    aria-checked={normalizeVolume}
                    onClick={onToggleNormalizeVolume}
                    className={`p-3 rounded-lg border text-right transition-colors cursor-pointer flex items-center justify-between gap-2 ${
                      normalizeVolume
                        ? 'border-[var(--midad-accent)] bg-accent-soft text-accent'
                        : 'border-hairline bg-sheet text-ink-muted'
                    }`}
                  >
                    <span className="inline-flex items-center gap-1.5 text-xs font-medium">
                      <Volume2 size={13} strokeWidth={1.5} />
                      موازنة مستوى الصوت
                    </span>
                    <span className="text-[11px]">{normalizeVolume ? 'مفعّل' : 'متوقف'}</span>
                  </button>
                </section>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <ReciterPickerModal
        open={reciterOpen}
        selectedReciterId={audio.reciterId}
        selectedBitrate={audio.bitrate}
        initialFilter={reciterInitialFilter}
        onSelect={onSelectReciter}
        onClose={() => setReciterOpen(false)}
      />
    </>
  );
};
