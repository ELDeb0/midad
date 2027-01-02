import React, {useCallback, useEffect, useState} from 'react';
import {RotateCcw} from 'lucide-react';
import {SubPageHeader} from '../../components/layout/SubPageHeader';
import {
  ALL_SAKINA_PASSAGES,
  RUQYAH_QURAN_PASSAGES,
  buildPassageAyahKeys,
  computeRuqyahCompletionRatio,
  type RuqyahSequenceItem,
  type SakinaPassageRef,
} from '../../data/ruqyahData';
import {clipboardBridge, shareBridge} from '../../platform/nativeBridge';
import {audioEngine} from '../../services';
import {
  getRuqyahProgress,
  resetRuqyahProgress,
  saveRuqyahCount,
} from '../../services/ruqyahProgressService';
import {useMidadStore} from '../../store/useMidadStore';
import {toArabicIndicDigits} from '../../utils/bidi';
import {formatLoadedPassagePlainText} from './components/RuqyahQuranPassageCard';
import {RuqyahEtiquetteTab} from './components/RuqyahEtiquetteTab';
import {RuqyahResetModal} from './components/RuqyahResetModal';
import {RuqyahSequentialTab, type RuqyahViewMode} from './components/RuqyahSequentialTab';
import {SakinaVersesTab} from './components/SakinaVersesTab';
import {
  loadQuranPassagesMap,
  type LoadedPassageState,
  type QuranPassageSpec,
} from './utils/ruqyahQuranLoader';

export interface RuqyahToastAction {
  label: string;
  onAction: () => void;
}

export interface RuqyahPageProps {
  onBack: () => void;
  onOpenReaderAyah: (surah: number, ayah: number) => void;
  onOpenShareStudio: (surah: number, ayah: number) => void;
  onToast?: (msg: string, action?: RuqyahToastAction) => void;
}

type RuqyahTabId = 'sequential' | 'sakina' | 'etiquette';

const FONT_SIZE_KEY = 'midad:ruqyah:fontSize:v1';
const MODE_PREF_KEY = 'midad:ruqyah:viewMode:v1';

const ALL_RUQYAH_QURAN_SPECS: readonly QuranPassageSpec[] = [
  ...RUQYAH_QURAN_PASSAGES,
  ...ALL_SAKINA_PASSAGES,
];

function readStoredFontSize(): number {
  if (typeof window === 'undefined') return 22;
  try {
    const val = Number(window.localStorage.getItem(FONT_SIZE_KEY));
    if (Number.isFinite(val) && val >= 18 && val <= 32) return val;
  } catch {
    // Ignore storage restriction
  }
  return 22;
}

function readDefaultViewMode(): RuqyahViewMode {
  if (typeof window === 'undefined') return 'card';
  try {
    const stored = window.localStorage.getItem(MODE_PREF_KEY);
    if (stored === 'card' || stored === 'list') return stored;
    return window.innerWidth < 768 ? 'card' : 'list';
  } catch {
    return 'card';
  }
}

export const RuqyahPage: React.FC<RuqyahPageProps> = ({
  onBack,
  onOpenReaderAyah,
  onOpenShareStudio,
  onToast,
}) => {
  const audio = useMidadStore((s) => s.audio);

  const [activeTab, setActiveTab] = useState<RuqyahTabId>('sequential');
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [viewMode, setViewMode] = useState<RuqyahViewMode>(readDefaultViewMode);
  const [fontSize, setFontSize] = useState<number>(readStoredFontSize);
  const [passagesMap, setPassagesMap] = useState<Record<string, LoadedPassageState>>({});
  const [confirmResetAllOpen, setConfirmResetAllOpen] = useState(false);

  const refreshPassages = useCallback(async () => {
    const initialLoading: Record<string, LoadedPassageState> = {};
    for (const spec of ALL_RUQYAH_QURAN_SPECS) {
      initialLoading[spec.id] = {status: 'loading', ayahs: [], combinedText: ''};
    }
    setPassagesMap((prev) => ({...initialLoading, ...prev}));

    const loaded = await loadQuranPassagesMap(ALL_RUQYAH_QURAN_SPECS, true);
    setPassagesMap(loaded);
  }, []);

  useEffect(() => {
    let active = true;
    void getRuqyahProgress().then((rec) => {
      if (active) setCounts(rec.counts ?? {});
    });
    void refreshPassages();
    return () => {
      active = false;
    };
  }, [refreshPassages]);

  const handleChangeViewMode = (mode: RuqyahViewMode) => {
    setViewMode(mode);
    try {
      window.localStorage.setItem(MODE_PREF_KEY, mode);
    } catch {
      // Ignore
    }
  };

  const handleChangeFontSize = (next: number) => {
    const clamped = Math.min(32, Math.max(18, next));
    setFontSize(clamped);
    try {
      window.localStorage.setItem(FONT_SIZE_KEY, String(clamped));
    } catch {
      // Ignore
    }
  };

  const handleStepTap = async (item: RuqyahSequenceItem) => {
    const prev = counts[item.id] ?? 0;
    const next = Math.min(item.repeatCount, prev + 1);
    setCounts((cur) => ({...cur, [item.id]: next}));
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate(next >= item.repeatCount ? 22 : 8);
      } catch {
        // Ignore
      }
    }
    const saved = await saveRuqyahCount(item.id, next);
    setCounts(saved.counts);
  };

  const handleResetSingleItem = async (item: RuqyahSequenceItem) => {
    const prev = counts[item.id] ?? 0;
    if (prev <= 0) return;
    setCounts((cur) => ({...cur, [item.id]: 0}));
    const saved = await saveRuqyahCount(item.id, 0);
    setCounts(saved.counts);

    onToast?.('تم تصفير العداد', {
      label: 'تراجع',
      onAction: () => {
        setCounts((cur) => ({...cur, [item.id]: prev}));
        void saveRuqyahCount(item.id, prev).then((restored) => {
          setCounts(restored.counts);
        });
      },
    });
  };

  const handleResetAll = async () => {
    setConfirmResetAllOpen(false);
    setCounts({});
    await resetRuqyahProgress();
    onToast?.('تم تصفير جميع عدّادات الرقية الشرعية');
  };

  const buildItemCopyText = (item: RuqyahSequenceItem): string => {
    if (item.kind === 'quran') {
      const passageText = formatLoadedPassagePlainText(
        passagesMap[item.id],
        item.sourceAr
      );
      return `${passageText}\n\n[${item.sourceAr}]`;
    }
    return `${item.textAr}\n\n[${item.sourceAr}]`;
  };

  const handleCopySequenceItem = async (item: RuqyahSequenceItem) => {
    const ok = await clipboardBridge.copyText(buildItemCopyText(item));
    if (ok) onToast?.('تم نسخ النص إلى الحافظة');
  };

  const handleShareSequenceItem = async (item: RuqyahSequenceItem) => {
    const text = buildItemCopyText(item);
    const outcome = await shareBridge.share({
      title: `${item.titleAr} — مِداد`,
      text,
    });
    if (outcome === 'copied') {
      onToast?.('تم نسخ النص للمشاركة');
    }
  };

  const handleCopySakinaPassage = async (item: SakinaPassageRef) => {
    const label =
      item.fromAyah === item.toAyah
        ? `سورة ${item.surahNameAr} • الآية ${toArabicIndicDigits(item.fromAyah)}`
        : `سورة ${item.surahNameAr} • الآيات ${toArabicIndicDigits(item.fromAyah)}–${toArabicIndicDigits(item.toAyah)}`;
    const text = `${formatLoadedPassagePlainText(passagesMap[item.id], label)}\n\n[${label}]`;
    const ok = await clipboardBridge.copyText(text);
    if (ok) onToast?.('تم نسخ الآية الكريمة إلى الحافظة');
  };

  const handleToggleAudioPassage = async (spec: {
    surah: number;
    fromAyah: number;
    toAyah: number;
  }) => {
    const isPlayingHere =
      (audio.isPlaying || audio.isLoading) &&
      audio.currentAyahKey !== null &&
      (() => {
        const parts = audio.currentAyahKey.split(':');
        if (parts.length !== 2) return false;
        const s = Number(parts[0]);
        const a = Number(parts[1]);
        return s === spec.surah && a >= spec.fromAyah && a <= spec.toAyah;
      })();

    if (isPlayingHere) {
      audioEngine.pause();
      return;
    }

    const keys = buildPassageAyahKeys(spec);
    if (keys.length === 0) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      onToast?.('التلاوة الصوتية غير متاحة أثناء عدم الاتصال ما لم تكن محمّلة مسبقاً');
    }
    const [first, ...rest] = keys;
    await audioEngine.playAyah(first, rest);
  };

  const completion = computeRuqyahCompletionRatio(counts);

  return (
    <div
      dir="rtl"
      className="mx-auto w-full max-w-3xl px-4 sm:px-6 md:px-10 pb-bottom-stack space-y-6"
    >
      <SubPageHeader
        title="الرقية الشرعية وآيات السكينة"
        subtitle="الرقية الشرعية، آيات السكينة والطمأنينة، وآداب الرقية الموثّقة"
        onBack={onBack}
        rightSlot={
          activeTab === 'sequential' ? (
            <button
              type="button"
              disabled={completion.doneSteps <= 0}
              onClick={() => setConfirmResetAllOpen(true)}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-hairline px-3.5 text-[12px] font-medium text-ink-secondary hover:border-[var(--midad-accent)] hover:text-accent disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
              <span>تصفير الكل</span>
            </button>
          ) : null
        }
      />

      {/* Calm Intro Banner */}
      <div className="space-y-1.5 pt-1">
        <p className="text-[12px] font-medium text-accent">السكينة والتحصين المأثور</p>
        <p className="text-[13px] leading-relaxed text-ink-muted">
          الرقية الشرعية من القرآن الكريم والسنة الصحيحة، وآيات السكينة وجبر الخاطر، مع آداب الرقية بأسلوب هادئ متوازن.
        </p>
      </div>

      {/* 3 Calm Segmented Tabs */}
      <div
        role="tablist"
        aria-label="أقسام الرقية والسكينة"
        className="grid grid-cols-3 gap-1.5 rounded-2xl border border-hairline bg-sheet p-1.5"
      >
        {(
          [
            {id: 'sequential', label: 'الرقية الشرعية'},
            {id: 'sakina', label: 'آيات السكينة'},
            {id: 'etiquette', label: 'آداب الرقية'},
          ] as const
        ).map((tab) => {
          const selected = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => setActiveTab(tab.id)}
              className={`min-h-[48px] sm:min-h-[44px] rounded-xl px-2 text-[12px] sm:text-[13px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                selected
                  ? 'bg-accent-soft text-accent border border-[var(--midad-accent)]/35'
                  : 'text-ink-muted hover:text-ink border border-transparent'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {activeTab === 'sequential' && (
        <RuqyahSequentialTab
          counts={counts}
          passagesMap={passagesMap}
          viewMode={viewMode}
          fontSize={fontSize}
          activeAudioAyahKey={audio.currentAyahKey}
          audioPlayingOrLoading={audio.isPlaying || audio.isLoading}
          onChangeViewMode={handleChangeViewMode}
          onChangeFontSize={handleChangeFontSize}
          onStepTap={(item) => void handleStepTap(item)}
          onCopyItem={(item) => void handleCopySequenceItem(item)}
          onShareItem={(item) => void handleShareSequenceItem(item)}
          onResetSingleItem={(item) => void handleResetSingleItem(item)}
          onRequestResetAll={() => setConfirmResetAllOpen(true)}
          onRetryPassages={() => void refreshPassages()}
          onToggleAudioPassage={(item) => void handleToggleAudioPassage(item)}
          onOpenReaderAyah={onOpenReaderAyah}
          onGoToSakinaTab={() => setActiveTab('sakina')}
        />
      )}

      {activeTab === 'sakina' && (
        <SakinaVersesTab
          passagesMap={passagesMap}
          fontSize={fontSize}
          activeAudioAyahKey={audio.currentAyahKey}
          audioPlayingOrLoading={audio.isPlaying || audio.isLoading}
          onChangeFontSize={handleChangeFontSize}
          onRetryPassages={() => void refreshPassages()}
          onToggleAudioPassage={(item) => void handleToggleAudioPassage(item)}
          onOpenReaderAyah={onOpenReaderAyah}
          onOpenShareStudio={onOpenShareStudio}
          onCopySakinaPassage={(item) => void handleCopySakinaPassage(item)}
        />
      )}

      {activeTab === 'etiquette' && <RuqyahEtiquetteTab />}

      <RuqyahResetModal
        open={confirmResetAllOpen}
        onCancel={() => setConfirmResetAllOpen(false)}
        onConfirm={() => void handleResetAll()}
      />
    </div>
  );
};

export default RuqyahPage;
