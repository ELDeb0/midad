import React, {useEffect, useMemo, useState} from 'react';
import {BookOpen, ChevronLeft, Copy, Hand, Share2, SlidersHorizontal, Trash2} from 'lucide-react';
import {useLiveQuery} from 'dexie-react-hooks';
import {db} from '../../db/schema';
import {audioRepository, quranRepository, reciterCatalog} from '../../services';
import type {AyahRecord, TypographySettings} from '../../types';
import {SubPageHeader} from '../layout/SubPageHeader';
import {PWAInstallButton} from '../pwa/PWAInstallButton';
import {OfflineDownloadManager} from '../../features/downloads';
import {HifzHubPage, type HifzHubTabId} from '../../features/hifz';
import {KhatmaPlannerPanel, ShareCardStudio} from '../../features/tools';
import {ReciterPickerSheet} from '../../features/audio';
import {AyahTimingCalibrator} from '../../features/audio/components/AyahTimingCalibrator';
import {extractReciterInitial, isReciterAyahSynced} from '../../features/audio/utils/reciterSearch';
import {CONTEMPLATION_VERSES} from '../../utils';

interface BaseSubPageProps {
  onBack: () => void;
}

export const KhatmaPage: React.FC<
  BaseSubPageProps & {
    lastReadPage: number;
    useArabicIndic: boolean;
    onOpenPage: (pageNumber: number) => void;
  }
> = ({lastReadPage, useArabicIndic, onOpenPage, onBack}) => (
  <div className="max-w-3xl mx-auto px-5 md:px-10 pb-bottom-stack space-y-6">
    <SubPageHeader
      title="الختمة المرنة"
      subtitle="متابعة هادئة لوردك اليومي دون شعور بالتقصير"
      onBack={onBack}
    />
    <div className="pt-2">
      <KhatmaPlannerPanel
        lastReadPage={lastReadPage}
        useArabicIndic={useArabicIndic}
        onOpenPage={onOpenPage}
      />
    </div>
  </div>
);

export const HifzPage: React.FC<
  BaseSubPageProps & {
    useArabicIndic: boolean;
    initialMode?: HifzHubTabId;
    initialSurah?: number;
    initialAyah?: number;
    initialPage?: number;
    initialKhatmaLink?: boolean;
    onChangeMode?: (mode: HifzHubTabId) => void;
    onOpenPage: (pageNumber: number, ayahKey?: string | null) => void;
    onOpenKhatma?: () => void;
    onGoHome?: () => void;
    onToast?: (msg: string) => void;
  }
> = ({
  useArabicIndic,
  initialMode,
  initialSurah,
  initialAyah,
  initialPage,
  initialKhatmaLink,
  onChangeMode,
  onOpenPage,
  onOpenKhatma,
  onGoHome,
  onBack,
  onToast,
}) => (
  <HifzHubPage
    initialMode={initialMode}
    initialSurah={initialSurah}
    initialAyah={initialAyah}
    initialPage={initialPage}
    initialKhatmaLink={initialKhatmaLink}
    useArabicIndic={useArabicIndic}
    onChangeMode={onChangeMode}
    onOpenPage={onOpenPage}
    onOpenKhatma={onOpenKhatma}
    onGoHome={onGoHome}
    onBack={onBack}
    onToast={onToast}
  />
);

export const RecitersPage: React.FC<
  BaseSubPageProps & {
    activeReciterId: string;
    autoTurnPage: boolean;
    normalizeVolume: boolean;
    useArabicIndic: boolean;
    onSetReciterId: (id: string) => void;
    onToggleAutoTurnPage: () => void;
    onToggleNormalizeVolume: () => void;
    onOpenFeedback?: () => void;
  }
> = ({
  activeReciterId,
  autoTurnPage,
  normalizeVolume,
  useArabicIndic,
  onSetReciterId,
  onToggleAutoTurnPage,
  onToggleNormalizeVolume,
  onOpenFeedback,
  onBack,
}) => {
  const [pickerOpen, setPickerOpen] = useState(false);
  const [calibratorOpen, setCalibratorOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const activeReciter = audioRepository.getReciter(activeReciterId);
  const isSynced = isReciterAyahSynced(activeReciter);
  const counts = reciterCatalog.getCounts();
  const calibratedCount =
    useLiveQuery(
      () => db.ayahTimings.where('reciterId').equals(activeReciterId).count(),
      [activeReciterId]
    ) ?? 0;

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 2800);
  };

  return (
    <div className="max-w-3xl mx-auto px-5 md:px-10 pb-bottom-stack space-y-8">
      <SubPageHeader
        title="الشيوخ والتحميلات"
        subtitle={`${counts.ayahSynced} متزامن بالآية · ${counts.surahOnly} تلاوة سورة كاملة`}
        onBack={onBack}
      />

      <section className="space-y-4 pt-2">
        <button
          type="button"
          onClick={() => setPickerOpen(true)}
          className="w-full p-4 rounded-lg bg-sheet border border-hairline hover:border-[var(--midad-accent)] transition-colors flex items-center justify-between gap-3 text-right cursor-pointer"
        >
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-11 h-11 rounded-full border border-[var(--midad-accent)]/50 bg-accent-soft/70 text-accent font-editorial text-lg font-bold inline-flex items-center justify-center shrink-0">
              {extractReciterInitial(activeReciter.nameAr)}
            </span>
            <div className="min-w-0">
              <p className="text-sm font-medium text-ink truncate">{activeReciter.nameAr}</p>
              <p className="text-xs text-ink-muted mt-0.5 truncate">
                {activeReciter.styleAr} · {activeReciter.riwayahLabelAr ?? 'حفص عن عاصم'} ·{' '}
                <span className={isSynced || calibratedCount > 0 ? 'text-accent font-medium' : ''}>
                  {isSynced
                    ? 'متزامن بالآية'
                    : calibratedCount > 0
                      ? `معاير محلياً (${calibratedCount} سورة)`
                      : 'متاح للمعايرة / سورة كاملة'}
                </span>
              </p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1 text-xs text-accent font-medium shrink-0">
            <span>تغيير</span>
            <ChevronLeft size={15} strokeWidth={1.6} />
          </span>
        </button>

        {!isSynced && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-hairline bg-sheet px-4 py-3.5">
            <div className="space-y-0.5 min-w-0">
              <p className="text-xs font-medium text-ink">معايرة تزامن الآيات (اختيارية)</p>
              <p className="text-[11px] text-ink-muted leading-relaxed">
                لا تتوفّر توقيتات رسمية منشورة لهذا القارئ؛ يمكنك معايرة أي سورة بمسافة لوحة المفاتيح أو استيراد ملف JSON وحفظها دائماً على جهازك.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setCalibratorOpen(true)}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-full border border-[var(--midad-accent)]/50 bg-accent-soft px-4 text-xs font-medium text-accent hover:opacity-90 transition-opacity cursor-pointer shrink-0"
            >
              <SlidersHorizontal size={13} strokeWidth={1.5} />
              <span>معايرة تزامن الآيات</span>
            </button>
          </div>
        )}

        <div className="divide-y divide-[var(--midad-hairline)] bg-sheet border border-hairline rounded-lg px-5">
          <div className="py-4 flex items-center justify-between gap-4">
            <div>
              <p className="text-sm text-ink">قلب الصفحة تلقائياً مع التلاوة</p>
              <p className="text-xs text-ink-muted mt-0.5">
                يتوقف تلقائياً إذا قلّبت الصفحة يدوياً
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={autoTurnPage}
              onClick={onToggleAutoTurnPage}
              className={`px-4 min-h-[44px] text-xs rounded-md border transition-colors cursor-pointer shrink-0 ${
                autoTurnPage
                  ? 'border-[var(--midad-accent)] bg-accent-soft text-accent font-medium'
                  : 'border-hairline text-ink-muted hover:text-ink'
              }`}
            >
              {autoTurnPage ? 'مفعّل' : 'متوقف'}
            </button>
          </div>

          <div className="py-4 flex items-center justify-between gap-4">
            <div>
              <p className="text-sm text-ink">موازنة مستوى الصوت بين القراء</p>
              <p className="text-xs text-ink-muted mt-0.5">تنعيم ديناميكي لطيف لمستوى الصوت</p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={normalizeVolume}
              onClick={onToggleNormalizeVolume}
              className={`px-4 min-h-[44px] text-xs rounded-md border transition-colors cursor-pointer shrink-0 ${
                normalizeVolume
                  ? 'border-[var(--midad-accent)] bg-accent-soft text-accent font-medium'
                  : 'border-hairline text-ink-muted hover:text-ink'
              }`}
            >
              {normalizeVolume ? 'مفعّل' : 'متوقف'}
            </button>
          </div>
        </div>
      </section>

      <section aria-labelledby="reciters-dl-heading" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="reciters-dl-heading" className="text-base font-medium text-ink">
            التنزيلات الصوتية للعمل دون اتصال
          </h2>
          <PWAInstallButton />
        </div>
        <OfflineDownloadManager
          activeReciterId={activeReciterId}
          useArabicIndic={useArabicIndic}
        />
      </section>

      <ReciterPickerSheet
        open={pickerOpen}
        selectedReciterId={activeReciterId}
        selectedBitrate={activeReciter.defaultBitrate}
        useArabicIndic={useArabicIndic}
        onSelect={(reciterId) => onSetReciterId(reciterId)}
        onClose={() => setPickerOpen(false)}
      />

      {!isSynced && (
        <AyahTimingCalibrator
          open={calibratorOpen}
          reciter={activeReciter}
          onClose={() => setCalibratorOpen(false)}
          onSaved={() => showToast('حُفظت معايرة تزامن الآيات على جهازك بنجاح')}
          onToast={showToast}
        />
      )}

      {onOpenFeedback && (
        <div className="pt-2 border-t border-hairline flex justify-center">
          <button
            type="button"
            onClick={onOpenFeedback}
            className="inline-flex items-center gap-2 min-h-[44px] px-4 rounded-lg text-xs text-ink-muted hover:text-accent transition-colors cursor-pointer"
          >
            <span>الإبلاغ عن خطأ في التلاوة أو اقتراح قارئ</span>
          </button>
        </div>
      )}

      {toast && (
        <div
          role="status"
          className="fixed bottom-24 left-1/2 -translate-x-1/2 z-layer-modal rounded-full border border-[var(--midad-accent)]/50 bg-sheet px-5 py-2.5 text-xs text-accent shadow-lg"
        >
          {toast}
        </div>
      )}
    </div>
  );
};

export const NotesPage: React.FC<
  BaseSubPageProps & {
    typography: TypographySettings;
    onOpenPage: (pageNumber: number, ayahKey?: string | null) => void;
  }
> = ({typography: _typography, onOpenPage, onBack}) => {
  const [activeTag, setActiveTag] = useState<string | null>(null);
  const allNotes = useLiveQuery(() => db.notes.orderBy('updatedAt').reverse().toArray(), []) ?? [];

  const availableTags = useMemo(() => {
    const set = new Set<string>();
    for (const n of allNotes) {
      for (const t of n.tags ?? []) set.add(t);
    }
    return Array.from(set);
  }, [allNotes]);

  return (
    <div className="max-w-3xl mx-auto px-5 md:px-10 pb-bottom-stack space-y-6">
      <SubPageHeader
        title="تأمّلاتي وملاحظاتي"
        subtitle="كل خواطرك المرتبطة بالآيات محفوظة محلياً"
        onBack={onBack}
      />

      {availableTags.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 pt-1">
          <button
            type="button"
            onClick={() => setActiveTag(null)}
            className={`px-3 min-h-[36px] text-xs rounded-md border cursor-pointer ${
              activeTag === null
                ? 'border-[var(--midad-accent)] bg-accent-soft text-accent'
                : 'border-hairline text-ink-muted hover:text-ink'
            }`}
          >
            الكل
          </button>
          {availableTags.map((tag) => (
            <button
              key={tag}
              type="button"
              onClick={() => setActiveTag(activeTag === tag ? null : tag)}
              className={`px-3 min-h-[36px] text-xs rounded-md border cursor-pointer ${
                activeTag === tag
                  ? 'border-[var(--midad-accent)] bg-accent-soft text-accent'
                  : 'border-hairline text-ink-muted hover:text-ink'
              }`}
            >
              {tag}
            </button>
          ))}
        </div>
      )}

      {allNotes.length === 0 ? (
        <p className="text-sm text-ink-muted py-12 text-center bg-sheet border border-hairline rounded-lg px-4">
          لا توجد تأمّلات محفوظة بعد. اضغط على أي آية داخل المصحف واختر «ملاحظة» لتدوين خاطرتك محلياً.
        </p>
      ) : (
        <ul className="divide-y divide-[var(--midad-hairline)] bg-sheet border border-hairline rounded-lg px-5">
          {allNotes
            .filter((n) => !activeTag || (n.tags ?? []).includes(activeTag))
            .map((n) => {
              const s = quranRepository.getSurahMeta(n.surahNumber);
              return (
                <li key={n.id} className="py-4 flex items-start justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => onOpenPage(n.pageNumber, n.ayahKey)}
                    className="flex-1 text-right space-y-1.5 hover:opacity-80 transition-opacity cursor-pointer min-w-0"
                  >
                    <p className="text-sm text-ink leading-[1.9] whitespace-pre-wrap">{n.body}</p>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
                      <span>{s ? `سورة ${s.nameAr}` : n.ayahKey}</span>
                      <span aria-hidden="true">·</span>
                      <span dir="ltr" className="bidi-ltr font-mono-tabular text-[11px]">
                        {n.ayahKey}
                      </span>
                      {n.tags?.map((t) => (
                        <span key={t} className="text-accent text-[11px]">
                          {t}
                        </span>
                      ))}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => void db.notes.delete(n.id)}
                    aria-label="حذف الملاحظة"
                    className="w-10 h-10 flex items-center justify-center rounded-md text-ink-muted hover:text-ink cursor-pointer shrink-0"
                  >
                    <Trash2 size={15} strokeWidth={1.4} />
                  </button>
                </li>
              );
            })}
        </ul>
      )}
    </div>
  );
};

const HOW_TO_SHARE_STEPS = [
  {
    Icon: BookOpen,
    step: '١',
    title: 'افتح المصحف',
    desc: 'انتقل إلى السورة أو الصفحة التي تقرؤها حالياً.',
  },
  {
    Icon: Hand,
    step: '٢',
    title: 'اضغط على الآية',
    desc: 'ستظهر لك أزرار الآية الهادئة أسفل الشاشة مباشرةً.',
  },
  {
    Icon: Copy,
    step: '٣',
    title: 'اختر «نسخ / كارت»',
    desc: 'افتح استوديو التصميم للآية المختارة بضغطة واحدة.',
  },
  {
    Icon: Share2,
    step: '٤',
    title: 'خصّص الصورة وشاركها',
    desc: 'اختر القالب والمقاس، ثم احفظ PNG أو شارك أو انسخ النص مع المرجع.',
  },
];

export const SharePage: React.FC<
  BaseSubPageProps & {
    activeTafsirId: string;
    useArabicIndic: boolean;
    shareTarget?: {surah: number; ayah: number} | null;
    lastRead?: {surahNumber: number; ayahNumber: number; pageNumber: number; surahNameAr: string};
    onOpenReader?: (pageNumber: number) => void;
    onSelectExample?: (surah: number, ayah: number) => void;
    onClearShareTarget?: () => void;
  }
> = ({
  activeTafsirId,
  useArabicIndic,
  shareTarget,
  lastRead,
  onOpenReader,
  onSelectExample,
  onClearShareTarget,
  onBack,
}) => {
  const [loadedAyahs, setLoadedAyahs] = useState<AyahRecord[] | null>(null);
  const [loadingAyah, setLoadingAyah] = useState(false);

  useEffect(() => {
    if (!shareTarget) {
      setLoadedAyahs(null);
      return;
    }
    let active = true;
    setLoadingAyah(true);
    const key = `${shareTarget.surah}:${shareTarget.ayah}`;
    void quranRepository.getAyahByKey(key).then((rec) => {
      if (!active) return;
      if (rec) {
        setLoadedAyahs([rec]);
      } else {
        // Fallback smoothly from bundled contemplation presets when DB hasn't cached this ayah yet
        const preset = CONTEMPLATION_VERSES.find((v) => v.ayahKey === key);
        if (preset) {
          setLoadedAyahs([
            {
              id: `uthmani-hafs:${preset.ayahKey}`,
              editionId: 'uthmani-hafs',
              ayahKey: preset.ayahKey,
              surahNumber: shareTarget.surah,
              ayahNumber: shareTarget.ayah,
              globalAyahNumber: 0,
              textUthmani: preset.textUthmani,
              textNormalized: preset.textUthmani,
              pageNumber: 1,
              juzNumber: 1,
              hizbNumber: 1,
              rubElHizbNumber: 1,
              manzilNumber: 1,
              rukuNumber: 1,
              sajdah: null,
              source: 'seed-kfgqpc',
              checksumSha256: '',
              cachedAt: Date.now(),
            },
          ]);
        } else {
          setLoadedAyahs([]);
        }
      }
      setLoadingAyah(false);
    });
    return () => {
      active = false;
    };
  }, [shareTarget]);

  const showGuide = !shareTarget;

  return (
    <div className="max-w-4xl mx-auto px-5 md:px-10 pb-bottom-stack space-y-6">
      <SubPageHeader
        title="كارت مشاركة آية"
        subtitle={
          showGuide
            ? 'طريقة مشاركة أي آية كصورة أو نص'
            : 'صمّم بطاقة قرآنية هادئة عالية الدقة للمشاركة أو الحفظ'
        }
        onBack={onBack}
      />

      {showGuide ? (
        <section
          aria-label="طريقة مشاركة أي آية"
          className="pt-2 space-y-7 max-w-2xl mx-auto"
        >
          <div className="rounded-2xl border border-hairline bg-sheet p-6 sm:p-7 space-y-6">
            <div className="space-y-1.5 text-center sm:text-right">
              <h2 className="font-editorial text-xl sm:text-2xl font-medium text-ink">
                طريقة مشاركة أي آية كصورة أو نص
              </h2>
              <p className="text-xs sm:text-sm text-ink-muted leading-relaxed">
                لأفضل تجربة، اختر الآية مباشرةً من داخل المصحف لتُفتح في استوديو البطاقات بدقتها الكاملة.
              </p>
            </div>

            <ol className="relative space-y-4">
              {HOW_TO_SHARE_STEPS.map(({Icon, step, title, desc}) => (
                <li
                  key={step}
                  className="flex items-start gap-4 rounded-xl border border-hairline bg-canvas/70 p-4"
                >
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[var(--midad-accent)]/45 bg-accent-soft text-accent">
                    <Icon size={18} strokeWidth={1.45} />
                  </span>
                  <div className="space-y-1 min-w-0">
                    <p className="text-sm font-medium text-ink">
                      <span className="text-accent ml-1.5">{step}.</span>
                      {title}
                    </p>
                    <p className="text-xs text-ink-secondary leading-relaxed">{desc}</p>
                  </div>
                </li>
              ))}
            </ol>

            {onOpenReader && (
              <div className="flex justify-center pt-1">
                <button
                  type="button"
                  onClick={() => onOpenReader(lastRead?.pageNumber ?? 1)}
                  className="inline-flex min-h-[50px] items-center justify-center gap-2 rounded-full bg-[var(--midad-accent)] px-8 text-sm font-medium text-[var(--midad-on-accent)] hover:opacity-90 transition-opacity cursor-pointer"
                >
                  <BookOpen size={16} strokeWidth={1.6} />
                  <span>افتح المصحف الآن</span>
                </button>
              </div>
            )}
          </div>

          {/* 3 Calm Quick-Example Hairline Pills */}
          <div className="space-y-3 text-center">
            <p className="text-xs text-ink-muted">أو جرّب تصميم بطاقة مباشرة من هذه الأمثلة:</p>
            <div className="flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={() => onSelectExample?.(2, 255)}
                className="min-h-[44px] rounded-full border border-hairline-strong bg-sheet px-5 text-xs font-medium text-ink hover:border-[var(--midad-accent)] hover:text-accent transition-colors cursor-pointer"
              >
                آية الكرسي
              </button>
              <button
                type="button"
                onClick={() => onSelectExample?.(112, 1)}
                className="min-h-[44px] rounded-full border border-hairline-strong bg-sheet px-5 text-xs font-medium text-ink hover:border-[var(--midad-accent)] hover:text-accent transition-colors cursor-pointer"
              >
                سورة الإخلاص
              </button>
              {lastRead && (
                <button
                  type="button"
                  onClick={() => onSelectExample?.(lastRead.surahNumber, lastRead.ayahNumber)}
                  className="min-h-[44px] rounded-full border border-[var(--midad-accent)]/50 bg-accent-soft px-5 text-xs font-medium text-accent hover:opacity-90 transition-opacity cursor-pointer"
                >
                  آخر آية قرأتها
                </button>
              )}
            </div>
          </div>
        </section>
      ) : loadingAyah ? (
        <div className="rounded-xl border border-hairline bg-sheet p-12 text-center text-xs text-ink-muted">
          جارٍ تجهيز الآية في استوديو البطاقات...
        </div>
      ) : (
        <div className="pt-2">
          <ShareCardStudio
            preloadedAyahs={loadedAyahs && loadedAyahs.length > 0 ? loadedAyahs : undefined}
            activeTafsirId={activeTafsirId}
            useArabicIndic={useArabicIndic}
            onOpenGuide={onClearShareTarget}
          />
        </div>
      )}
    </div>
  );
};
