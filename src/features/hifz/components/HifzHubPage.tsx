import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {AnimatePresence, motion} from 'framer-motion';
import {BookMarked, Compass, Play, X} from 'lucide-react';
import {SubPageHeader} from '../../../components/layout/SubPageHeader';
import {quranRepository} from '../../../services';
import {DEFAULT_LAST_READ, readLastReadSync} from '../../../services/readingProgress';
import type {KhatmaPlanRecord} from '../../../types';
import {formatMushafNumber} from '../../../utils';
import {khatmaService} from '../../khatma/services/khatmaService';
import {computeKhatmaDailyPortion} from '../../khatma/utils/khatmaVoiceSync';
import {
  MUTASHABIHAT_COVERAGE_NOTE_AR,
  listAllMutashabihatGroups,
} from '../utils/mutashabihatLookup';
import {
  loadEchoCheckpoint,
  loadVoiceHifzPrefs,
  saveVoiceHifzPrefs,
  type EchoSessionCheckpoint,
  type HifzHubTabId,
  type VoiceHifzPreferences,
} from '../utils/voiceHifzPrefs';
import {BlankPageRevealView} from './BlankPageRevealView';
import {EchoHifzView} from './EchoHifzView';
import {HifzRevisionPanel} from './HifzRevisionPanel';
import {MutashabihatModal} from './MutashabihatModal';
import {VoiceRangeSelector} from './VoiceRangeSelector';

export interface HifzHubPageProps {
  initialMode?: HifzHubTabId;
  initialSurah?: number;
  initialAyah?: number;
  initialPage?: number;
  initialKhatmaLink?: boolean;
  useArabicIndic: boolean;
  onChangeMode?: (mode: HifzHubTabId) => void;
  onOpenPage: (pageNumber: number, ayahKey?: string | null) => void;
  onOpenKhatma?: () => void;
  onGoHome?: () => void;
  onBack: () => void;
  onToast?: (msg: string) => void;
}

const HUB_TABS: ReadonlyArray<{
  id: HifzHubTabId;
  label: string;
  subtitleAr: string;
}> = [
  {
    id: 'echo',
    label: 'التلقين الصوتي',
    subtitleAr: 'الشيخ يقرأ ثم تردّد بعده؛ إذا قرأت الآية صحيحة ينتقل تلقائياً للتالية.',
  },
  {
    id: 'reveal',
    label: 'صفحة خالية',
    subtitleAr: 'ابدأ بصفحة خالية وتظهر كل كلمة بمجرد قراءتها بصوت واضح مع مساعدات هادئة.',
  },
  {
    id: 'revision',
    label: 'التكرار والربط',
    subtitleAr: 'خطط مراجعة متباعدة هادئة تساعدك على تثبيت المحفوظ دون تراكم.',
  },
  {
    id: 'mutashabihat',
    label: 'المتشابهات',
    subtitleAr: 'قارن الآيات المتشابهة جنباً إلى جنب لتمييز مواضعها بثقة.',
  },
];

/**
 * Unified, calm, decluttered Hifz Hub (/hifz) with 1-tap Quick Start,
 * plain-Arabic mode guidance, and progressive disclosure.
 */
export const HifzHubPage: React.FC<HifzHubPageProps> = ({
  initialMode,
  initialSurah,
  initialAyah,
  initialPage,
  initialKhatmaLink,
  useArabicIndic,
  onChangeMode,
  onOpenPage,
  onOpenKhatma,
  onGoHome,
  onBack,
  onToast,
}) => {
  const [prefs, setPrefs] = useState<VoiceHifzPreferences>(() => {
    const saved = loadVoiceHifzPrefs();
    return {
      ...saved,
      ...(initialMode ? {lastTab: initialMode} : {}),
      ...(initialKhatmaLink !== undefined ? {khatmaLinkEnabled: initialKhatmaLink} : {}),
      ...(initialPage
        ? {rangeKind: 'page' as const, pageNumber: initialPage, khatmaLinkEnabled: false}
        : initialSurah
          ? {
              rangeKind: initialAyah ? ('custom' as const) : ('custom' as const),
              surahNumber: initialSurah,
              fromAyah: initialAyah ?? 1,
              toAyah: Math.max(initialAyah ?? 1, quranRepository.getSurahMeta(initialSurah)?.ayahCount ?? 1),
              ...(initialKhatmaLink ? {} : {khatmaLinkEnabled: false}),
            }
          : {}),
    };
  });

  const [activeTab, setActiveTab] = useState<HifzHubTabId>(initialMode ?? prefs.lastTab);
  const [mutashabihatKey, setMutashabihatKey] = useState<string | null>(null);
  const [rangePickerOpen, setRangePickerOpen] = useState(false);
  const [khatmaPlans, setKhatmaPlans] = useState<KhatmaPlanRecord[]>([]);
  const [checkpoint, setCheckpoint] = useState<EchoSessionCheckpoint | null>(() =>
    loadEchoCheckpoint()
  );
  const [echoStartTrigger, setEchoStartTrigger] = useState(0);
  const mutGroups = listAllMutashabihatGroups();

  const lastRead = useMemo(() => readLastReadSync() ?? DEFAULT_LAST_READ, []);
  const activeKhatma = useMemo(
    () => khatmaPlans.find((p) => p.isActive) ?? khatmaPlans[0] ?? null,
    [khatmaPlans]
  );

  const loadKhatmas = useCallback(async () => {
    try {
      const list = await khatmaService.listPlans();
      setKhatmaPlans(list);
    } catch {
      // Safe offline fallback
    }
  }, []);

  useEffect(() => {
    void loadKhatmas();
  }, [loadKhatmas]);

  // Sync deep-link route params cleanly when navigating from Reader / Khatma shortcuts
  useEffect(() => {
    if (initialMode) setActiveTab(initialMode);
    if (initialKhatmaLink) {
      setPrefs((prev) => {
        const next = {...prev, khatmaLinkEnabled: true};
        saveVoiceHifzPrefs(next);
        return next;
      });
    } else if (initialPage) {
      setPrefs((prev) => {
        const next = {...prev, rangeKind: 'page' as const, pageNumber: initialPage, khatmaLinkEnabled: false};
        saveVoiceHifzPrefs(next);
        return next;
      });
    } else if (initialSurah) {
      const maxAyah = quranRepository.getSurahMeta(initialSurah)?.ayahCount ?? 1;
      setPrefs((prev) => {
        const next = {
          ...prev,
          rangeKind: 'custom' as const,
          surahNumber: initialSurah,
          fromAyah: initialAyah ?? 1,
          toAyah: maxAyah,
          khatmaLinkEnabled: false,
        };
        saveVoiceHifzPrefs(next);
        return next;
      });
    }
  }, [initialMode, initialSurah, initialAyah, initialPage, initialKhatmaLink]);

  const updatePrefs = useCallback((patch: Partial<VoiceHifzPreferences>) => {
    setPrefs((prev) => {
      const next = {...prev, ...patch};
      saveVoiceHifzPrefs(next);
      return next;
    });
  }, []);

  const handleSelectTab = (tab: HifzHubTabId) => {
    setActiveTab(tab);
    updatePrefs({lastTab: tab});
    onChangeMode?.(tab);
  };

  // 1-Tap Quick Start: resume unfinished voice session OR start from last reading position
  const handlePrimaryQuickStart = () => {
    setCheckpoint(loadEchoCheckpoint());
    if (checkpoint) {
      updatePrefs({
        khatmaLinkEnabled: Boolean(checkpoint.khatmaPlanId),
        linkedKhatmaPlanId: checkpoint.khatmaPlanId ?? prefs.linkedKhatmaPlanId,
        rangeKind: checkpoint.rangeKind === 'page' ? 'page' : 'custom',
        surahNumber: checkpoint.surahNumber,
        fromAyah: checkpoint.ayahNumber,
        toAyah: Math.max(
          checkpoint.ayahNumber,
          quranRepository.getSurahMeta(checkpoint.surahNumber)?.ayahCount ?? checkpoint.ayahNumber
        ),
        pageNumber: checkpoint.pageNumber,
        lastTab: 'echo',
      });
    } else {
      const maxAyah = quranRepository.getSurahMeta(lastRead.surahNumber)?.ayahCount ?? lastRead.ayahNumber;
      updatePrefs({
        khatmaLinkEnabled: false,
        rangeKind: 'custom',
        surahNumber: lastRead.surahNumber,
        fromAyah: lastRead.ayahNumber,
        toAyah: maxAyah,
        pageNumber: lastRead.pageNumber,
        lastTab: 'echo',
      });
    }
    setActiveTab('echo');
    onChangeMode?.('echo');
    setEchoStartTrigger((n) => n + 1);
  };

  const handleStartFromKhatma = () => {
    if (!activeKhatma) return;
    const portion = computeKhatmaDailyPortion(activeKhatma);
    updatePrefs({
      khatmaLinkEnabled: true,
      linkedKhatmaPlanId: activeKhatma.id,
      rangeKind: 'page',
      pageNumber: portion.fromPage,
      lastTab: 'echo',
    });
    setActiveTab('echo');
    onChangeMode?.('echo');
    setEchoStartTrigger((n) => n + 1);
  };

  const activeTabMeta = HUB_TABS.find((t) => t.id === activeTab) ?? HUB_TABS[0];
  const checkpointSurahName = checkpoint
    ? quranRepository.getSurahMeta(checkpoint.surahNumber)?.nameAr ?? ''
    : '';

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 md:px-10 pb-bottom-stack space-y-5">
      <SubPageHeader
        title="مختبر الحفظ"
        subtitle="تلقين صوتي ميسّر وتسميع هادئ بدون تعقيد"
        onBack={onBack}
      />

      {/* 1-Tap Quick Start Hero Card */}
      <section
        aria-label="بدء سريع"
        className="rounded-2xl border border-hairline bg-sheet p-4 sm:p-5 space-y-3"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="min-w-0 space-y-0.5">
            <p className="text-xs text-ink-muted">
              {checkpoint ? 'جلسة تلقين سابقة' : 'آخر موضع قراءة'}
            </p>
            <p className="text-sm sm:text-base font-medium text-ink truncate">
              {checkpoint
                ? `سورة ${checkpointSurahName} · آية ${formatMushafNumber(checkpoint.ayahNumber, useArabicIndic)}`
                : `${lastRead.surahNameAr} · آية ${formatMushafNumber(lastRead.ayahNumber, useArabicIndic)}`}
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handlePrimaryQuickStart}
              className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-[var(--midad-accent)] px-5 text-sm font-medium text-[var(--midad-on-accent)] hover:opacity-90 transition-opacity cursor-pointer shrink-0"
            >
              <Play size={16} strokeWidth={1.6} />
              <span>{checkpoint ? 'تابع جلسة التلقين' : 'ابدأ من آخر قراءة'}</span>
            </button>

            {!activeKhatma && (
              <button
                type="button"
                onClick={() => setRangePickerOpen(true)}
                className="inline-flex min-h-[48px] items-center justify-center gap-1.5 rounded-xl border border-hairline bg-canvas px-4 text-xs text-ink-secondary hover:text-ink cursor-pointer shrink-0"
              >
                <Compass size={14} strokeWidth={1.5} />
                <span>اختر سورة أو صفحة أخرى</span>
              </button>
            )}
          </div>
        </div>

        {activeKhatma && (
          <div className="flex flex-wrap items-center gap-2 pt-2.5 border-t border-hairline">
            <button
              type="button"
              onClick={handleStartFromKhatma}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-[var(--midad-accent)]/40 bg-accent-soft/60 px-3.5 text-xs text-accent cursor-pointer hover:bg-accent-soft"
            >
              <BookMarked size={13} strokeWidth={1.5} />
              <span>ابدأ من ورد الختمة اليوم</span>
            </button>

            <button
              type="button"
              onClick={() => setRangePickerOpen(true)}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-hairline bg-canvas px-3.5 text-xs text-ink-secondary hover:text-ink cursor-pointer"
            >
              <Compass size={13} strokeWidth={1.5} />
              <span>اختر سورة أو صفحة أخرى</span>
            </button>
          </div>
        )}
      </section>

      {/* Calm 4-Mode Segmented Switcher + 1-line Plain Arabic Subtitle */}
      <div className="space-y-2.5">
        <div
          role="tablist"
          aria-label="أدوات مختبر الحفظ"
          className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 rounded-2xl border border-hairline bg-sheet p-1.5"
        >
          {HUB_TABS.map(({id, label}) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => handleSelectTab(id)}
                className={`min-h-[46px] rounded-xl text-xs sm:text-sm font-medium transition-colors cursor-pointer px-2 ${
                  active
                    ? 'border border-[var(--midad-accent)]/55 bg-accent-soft text-accent'
                    : 'border border-transparent text-ink-secondary hover:text-ink'
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>
        <p className="px-1 text-xs text-ink-muted leading-relaxed">{activeTabMeta.subtitleAr}</p>
      </div>

      {activeTab === 'echo' && (
        <EchoHifzView
          prefs={prefs}
          khatmaPlans={khatmaPlans}
          useArabicIndic={useArabicIndic}
          externalStartTrigger={echoStartTrigger}
          onUpdatePrefs={updatePrefs}
          onKhatmaChanged={() => void loadKhatmas()}
          onOpenKhatma={onOpenKhatma}
          onGoHome={onGoHome}
          onToast={onToast}
        />
      )}

      {activeTab === 'reveal' && (
        <BlankPageRevealView
          prefs={prefs}
          useArabicIndic={useArabicIndic}
          onUpdatePrefs={updatePrefs}
          onToast={onToast}
        />
      )}

      {activeTab === 'revision' && (
        <div className="pt-1">
          <HifzRevisionPanel
            useArabicIndic={useArabicIndic}
            onOpenPage={onOpenPage}
            onOpenMutashabihat={setMutashabihatKey}
          />
        </div>
      )}

      {activeTab === 'mutashabihat' && (
        <section aria-label="الآيات المتشابهة" className="space-y-4">
          <p className="text-xs text-ink-muted leading-relaxed">
            {MUTASHABIHAT_COVERAGE_NOTE_AR}
          </p>
          <ul className="divide-y divide-[var(--midad-hairline)] bg-sheet border border-hairline rounded-2xl overflow-hidden">
            {mutGroups.map((g) => (
              <li key={g.id} className="px-4 py-4 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-ink truncate">{g.titleAr}</p>
                  <p className="text-xs text-ink-muted mt-0.5 line-clamp-2">{g.noteAr}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setMutashabihatKey(g.ayahs[0].ayahKey)}
                  className="px-4 min-h-[44px] text-xs rounded-xl border border-hairline text-accent hover:border-[var(--midad-accent)] shrink-0 cursor-pointer"
                >
                  مقارنة
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Simple Surah / Page Picker Sheet */}
      <AnimatePresence>
        {rangePickerOpen && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="اختيار سورة أو صفحة"
            className="fixed inset-0 z-layer-sheet flex items-end md:items-center justify-center p-0 md:p-6"
          >
            <motion.div
              initial={{opacity: 0}}
              animate={{opacity: 1}}
              exit={{opacity: 0}}
              onClick={() => setRangePickerOpen(false)}
              className="absolute inset-0 bg-black/55"
            />
            <motion.div
              initial={{y: 24, opacity: 0}}
              animate={{y: 0, opacity: 1}}
              exit={{y: 16, opacity: 0}}
              className="relative z-10 w-full md:max-w-lg bg-sheet border border-hairline rounded-t-2xl md:rounded-2xl p-5 space-y-4 safe-pb"
            >
              <div className="flex items-center justify-between">
                <h2 className="text-base font-medium text-ink">اختر سورة أو صفحة أخرى</h2>
                <button
                  type="button"
                  onClick={() => setRangePickerOpen(false)}
                  aria-label="إغلاق"
                  className="w-10 h-10 rounded-lg inline-flex items-center justify-center text-ink-muted hover:text-ink cursor-pointer"
                >
                  <X size={18} strokeWidth={1.5} />
                </button>
              </div>

              <VoiceRangeSelector
                rangeKind={prefs.rangeKind}
                surahNumber={prefs.surahNumber}
                fromAyah={prefs.fromAyah}
                toAyah={prefs.toAyah}
                pageNumber={prefs.pageNumber}
                useArabicIndic={useArabicIndic}
                onChange={(patch) => updatePrefs({...patch, khatmaLinkEnabled: false})}
              />

              <button
                type="button"
                onClick={() => setRangePickerOpen(false)}
                className="w-full min-h-[48px] rounded-xl bg-[var(--midad-accent)] text-[var(--midad-on-accent)] text-sm font-medium cursor-pointer"
              >
                اعتماد النطاق
              </button>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <MutashabihatModal
        ayahKey={mutashabihatKey}
        useArabicIndic={useArabicIndic}
        onJumpToPage={(pg, key) => onOpenPage(pg, key)}
        onClose={() => setMutashabihatKey(null)}
      />
    </div>
  );
};
