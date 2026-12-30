import React from 'react';
import {ArrowLeft, BookOpen, Headphones} from 'lucide-react';
import {motion} from 'framer-motion';
import {
  formatMushafNumber,
  getDailyContemplationVerse,
  getGentleGreeting,
} from '../../utils';
import {
  formatRelativeArabicTime,
  type LastListenedState,
  type LastReadState,
} from '../../services/readingProgress';
import type {TypographySettings} from '../../types';
import {MidadLogo} from '../brand/MidadBrand';
import {HairlineRule, SilkBookmarkRibbon} from '../icons/MidadGeometry';

interface HomeSanctuaryProps {
  lastRead: LastReadState;
  hasSavedLastRead: boolean;
  lastListened: LastListenedState | null;
  typography: TypographySettings;
  onContinueReading: () => void;
  onContinueListening: (ayahKey: string, pageNumber: number) => void;
  onOpenSurah: (pageNumber: number, ayahKey?: string | null) => void;
  onOpenIndex: () => void;
}

/**
 * Calm Home Sanctuary — strictly 4 visual anchors above the fold:
 * 1) Bespoke `<MidadLogo />` header with quiet greeting
 * 2) Canonical `ContinueReadingCard` (entire card clickable, exact Surah/Ayah/Page/Juz,
 *    humanized relative time, 2px brass hairline progress thread, whisper-quiet separate
 *    "آخر استماع" link when audio is on a different Surah)
 * 3) One tidy horizontal quick-jump row (`سورة الكهف`, `آية الكرسي`, `سورة الملك`, `الفهرس`)
 * 4) Single quiet contemplation verse (`آية للوقوف`)
 */
export const HomeSanctuary: React.FC<HomeSanctuaryProps> = ({
  lastRead,
  hasSavedLastRead,
  lastListened,
  typography,
  onContinueReading,
  onContinueListening,
  onOpenSurah,
  onOpenIndex,
}) => {
  const greeting = getGentleGreeting();
  const contemplation = getDailyContemplationVerse();
  const useAr = typography.useArabicIndicNumerals;
  const relativeTime = hasSavedLastRead
    ? formatRelativeArabicTime(lastRead.updatedAt, useAr)
    : '';
  const showDifferentListened = Boolean(
    lastListened && lastListened.surahNumber !== lastRead.surahNumber
  );

  const progressRatio = Math.max(0.015, Math.min(1, lastRead.pageNumber / 604));

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 md:px-10 pt-8 md:pt-14 pb-bottom-stack space-y-8 md:space-y-10">
      {/* Anchor 1: Bespoke Brand Header & Quiet Greeting */}
      <motion.header
        initial={{opacity: 0, y: 6}}
        animate={{opacity: 1, y: 0}}
        transition={{duration: 0.28, ease: [0.16, 1, 0.3, 1]}}
        className="space-y-3"
      >
        <div className="hidden md:flex items-center justify-between">
          <MidadLogo size={32} variant="lockup" showLatinOnDesktop />
        </div>
        <div className="space-y-1.5">
          <h1 className="font-editorial text-2xl sm:text-3xl md:text-[38px] font-bold text-ink leading-[1.35]">
            {greeting.greetingAr}
          </h1>
          <p className="text-sm text-ink-muted leading-relaxed max-w-lg">
            {greeting.subtitleAr}
          </p>
        </div>
      </motion.header>

      {/* Anchor 2: Canonical Continue Reading Card */}
      <motion.section
        aria-labelledby="continue-reading-heading"
        initial={{opacity: 0, y: 8}}
        animate={{opacity: 1, y: 0}}
        transition={{duration: 0.32, delay: 0.04, ease: [0.16, 1, 0.3, 1]}}
        className="space-y-2.5"
      >
        <div
          role="button"
          tabIndex={0}
          onClick={onContinueReading}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onContinueReading();
            }
          }}
          className="group relative w-full text-right bg-sheet border border-hairline rounded-xl px-6 sm:px-8 pt-7 pb-6 overflow-hidden transition-colors hover:border-[var(--midad-accent)]/45 cursor-pointer"
        >
          {/* Quiet silk bookmark ribbon */}
          <SilkBookmarkRibbon className="absolute top-0 end-6 sm:end-8 text-accent" />

          <div className="space-y-5">
            <div className="space-y-2 pe-8">
              <div className="flex items-center gap-2 text-xs text-ink-muted">
                <span>{hasSavedLastRead ? 'موضع التوقف الحالي' : 'بداية القراءة'}</span>
                {relativeTime && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{relativeTime}</span>
                  </>
                )}
              </div>
              <h2
                id="continue-reading-heading"
                className="font-editorial text-3xl md:text-4xl font-bold text-ink leading-[1.35]"
              >
                {lastRead.surahNameAr}
              </h2>
              <p className="text-xs text-ink-muted flex flex-wrap items-center gap-2">
                <span>آية {formatMushafNumber(lastRead.ayahNumber, useAr)}</span>
                <span aria-hidden="true">•</span>
                <span>صفحة {formatMushafNumber(lastRead.pageNumber, useAr)}</span>
                <span aria-hidden="true">•</span>
                <span>الجزء {formatMushafNumber(lastRead.juzNumber, useAr)}</span>
              </p>
            </div>

            <div className="flex items-center justify-between gap-4 pt-1">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onContinueReading();
                }}
                className="inline-flex items-center justify-center gap-2.5 px-6 min-h-[48px] rounded-lg bg-[var(--midad-accent)] text-[var(--midad-on-accent)] font-medium text-sm hover:opacity-90 transition-opacity cursor-pointer"
              >
                <BookOpen size={16} strokeWidth={1.6} />
                <span>{hasSavedLastRead ? 'متابعة القراءة' : 'ابدأ القراءة'}</span>
                <ArrowLeft size={15} strokeWidth={1.6} />
              </button>

              <span className="text-[11px] text-ink-muted bidi-ltr font-mono-tabular">
                {lastRead.progressPercent}%
              </span>
            </div>
          </div>

          {/* Understated 2px burnished brass hairline progress thread along bottom edge */}
          <div
            aria-hidden="true"
            className="absolute bottom-0 inset-x-0 h-[2px] bg-[var(--midad-hairline-strong)]"
          >
            <div
              className="h-full bg-[var(--midad-accent)] transition-transform duration-500 origin-right"
              style={{width: '100%', transform: `scaleX(${progressRatio})`}}
            />
          </div>
        </div>

        {/* Whisper-quiet separate caption link when listening is on a different Surah */}
        {showDifferentListened && lastListened && (
          <div className="px-1">
            <button
              type="button"
              onClick={() =>
                onContinueListening(
                  `${lastListened.surahNumber}:${lastListened.ayahNumber}`,
                  lastListened.pageNumber
                )
              }
              className="inline-flex items-center gap-2 text-xs text-ink-muted hover:text-accent transition-colors cursor-pointer min-h-[32px]"
            >
              <Headphones size={13} strokeWidth={1.5} className="text-accent/80" />
              <span>
                آخر استماع: {lastListened.surahNameAr}
              </span>
            </button>
          </div>
        )}
      </motion.section>

      {/* Anchor 3: One Tidy Horizontal Quick-Jump Row */}
      <section aria-label="انتقالات سريعة">
        <div className="flex items-center gap-1.5 sm:gap-2 overflow-x-auto pb-1 no-scrollbar">
          <button
            type="button"
            onClick={() => onOpenSurah(293, '18:1')}
            className="min-h-[44px] px-3 sm:px-4 rounded-lg bg-sheet border border-hairline text-xs text-ink-secondary hover:text-ink hover:border-hairline-strong transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            سورة الكهف
          </button>
          <button
            type="button"
            onClick={() => onOpenSurah(42, '2:255')}
            className="min-h-[44px] px-3 sm:px-4 rounded-lg bg-sheet border border-hairline text-xs text-ink-secondary hover:text-ink hover:border-hairline-strong transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            آية الكرسي
          </button>
          <button
            type="button"
            onClick={() => onOpenSurah(562, '67:1')}
            className="min-h-[44px] px-3 sm:px-4 rounded-lg bg-sheet border border-hairline text-xs text-ink-secondary hover:text-ink hover:border-hairline-strong transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            سورة الملك
          </button>
          <button
            type="button"
            onClick={onOpenIndex}
            className="min-h-[44px] px-3 sm:px-4 rounded-lg bg-sheet border border-hairline text-xs text-ink-secondary hover:text-ink hover:border-hairline-strong transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            الفهرس
          </button>
        </div>
      </section>

      <HairlineRule withEmblem />

      {/* Anchor 4: Single Quiet Contemplation Verse */}
      <section aria-labelledby="contemplation-heading" className="text-center space-y-4 py-1">
        <h2 id="contemplation-heading" className="text-xs text-ink-muted tracking-wide">
          آية للوقوف
        </h2>
        <button
          type="button"
          onClick={() => onOpenSurah(contemplation.pageNumber, contemplation.ayahKey)}
          className="block mx-auto max-w-2xl space-y-3 hover:opacity-85 transition-opacity cursor-pointer"
        >
          <p
            className="font-quran text-ink leading-[2.3]"
            style={{fontSize: `${1.68 * typography.quranFontScale}rem`}}
          >
            {contemplation.textUthmani}
          </p>
          <p className="text-xs text-ink-muted">
            سورة {contemplation.surahNameAr} · آية{' '}
            {formatMushafNumber(contemplation.ayahNumber, useAr)}
          </p>
        </button>
      </section>
    </div>
  );
};
