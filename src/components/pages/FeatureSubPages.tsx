import React, {useMemo, useState} from 'react';
import {ChevronLeft, Trash2} from 'lucide-react';
import {useLiveQuery} from 'dexie-react-hooks';
import {db} from '../../db/schema';
import {audioRepository, quranRepository, reciterCatalog} from '../../services';
import type {TypographySettings} from '../../types';
import {SubPageHeader} from '../layout/SubPageHeader';
import {PWAInstallButton} from '../pwa/PWAInstallButton';
import {OfflineDownloadManager} from '../../features/downloads';
import {HifzRevisionPanel, MutashabihatModal} from '../../features/hifz';
import {KhatmaPlannerPanel, ShareCardStudio} from '../../features/tools';
import {ReciterPickerSheet} from '../../features/audio';
import {extractReciterInitial, isReciterAyahSynced} from '../../features/audio/utils/reciterSearch';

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
    onOpenPage: (pageNumber: number, ayahKey?: string | null) => void;
  }
> = ({useArabicIndic, onOpenPage, onBack}) => {
  const [mutashabihatKey, setMutashabihatKey] = useState<string | null>(null);
  return (
    <div className="max-w-3xl mx-auto px-5 md:px-10 pb-bottom-stack space-y-6">
      <SubPageHeader
        title="مختبر الحفظ والمتشابهات"
        subtitle="مراجعة متباعدة وتكرار ومقارنة الآيات المتشابهة"
        onBack={onBack}
      />
      <div className="pt-2">
        <HifzRevisionPanel
          useArabicIndic={useArabicIndic}
          onOpenPage={onOpenPage}
          onOpenMutashabihat={setMutashabihatKey}
        />
      </div>
      <MutashabihatModal
        ayahKey={mutashabihatKey}
        useArabicIndic={useArabicIndic}
        onJumpToPage={(pg, key) => onOpenPage(pg, key)}
        onClose={() => setMutashabihatKey(null)}
      />
    </div>
  );
};

export const RecitersPage: React.FC<
  BaseSubPageProps & {
    activeReciterId: string;
    autoTurnPage: boolean;
    normalizeVolume: boolean;
    useArabicIndic: boolean;
    onSetReciterId: (id: string) => void;
    onToggleAutoTurnPage: () => void;
    onToggleNormalizeVolume: () => void;
  }
> = ({
  activeReciterId,
  autoTurnPage,
  normalizeVolume,
  useArabicIndic,
  onSetReciterId,
  onToggleAutoTurnPage,
  onToggleNormalizeVolume,
  onBack,
}) => {
  const [pickerOpen, setPickerOpen] = useState(false);
  const activeReciter = audioRepository.getReciter(activeReciterId);
  const isSynced = isReciterAyahSynced(activeReciter);
  const counts = reciterCatalog.getCounts();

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
                <span className={isSynced ? 'text-accent font-medium' : ''}>
                  {isSynced ? 'متزامن بالآية' : 'تلاوة سورة كاملة'}
                </span>
              </p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1 text-xs text-accent font-medium shrink-0">
            <span>تغيير</span>
            <ChevronLeft size={15} strokeWidth={1.6} />
          </span>
        </button>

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

export const SharePage: React.FC<
  BaseSubPageProps & {
    activeTafsirId: string;
    useArabicIndic: boolean;
  }
> = ({activeTafsirId, useArabicIndic, onBack}) => (
  <div className="max-w-5xl mx-auto px-5 md:px-10 pb-bottom-stack space-y-6">
    <SubPageHeader
      title="كارت مشاركة آية"
      subtitle="صمّم بطاقة قرآنية هادئة عالية الدقة للمشاركة أو الحفظ"
      onBack={onBack}
    />
    <div className="pt-2">
      <ShareCardStudio activeTafsirId={activeTafsirId} useArabicIndic={useArabicIndic} />
    </div>
  </div>
);
