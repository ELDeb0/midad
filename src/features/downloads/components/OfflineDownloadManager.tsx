import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {
  ChevronDown,
  ChevronUp,
  Download,
  HardDrive,
  Pause,
  Play,
  ShieldAlert,
  Trash2,
  X,
} from 'lucide-react';
import {SURAH_CATALOG, getSurahMeta} from '../../../data/surahCatalog';
import {audioRepository} from '../../../services/audioRepository';
import {
  buildAyahKeysForJuz,
  buildAyahKeysForPageRange,
  buildAyahKeysForSurah,
  estimateAudioBytes,
  formatBytesCompact,
} from '../../audio/utils/audioMath';
import {
  downloadManager,
  getStorageBreakdown,
  type DownloadJobState,
  type StorageBreakdown,
} from '../services/downloadManager';
import type {AudioBitrate} from '../../../types';
import {formatMushafNumber} from '../../../utils';

interface OfflineDownloadManagerProps {
  activeReciterId: string;
  useArabicIndic: boolean;
}

type DownloadScope = 'surah' | 'juz' | 'range' | 'full';

const BITRATE_OPTIONS: readonly {value: AudioBitrate; labelAr: string; hintAr: string}[] = [
  {value: 64, labelAr: '64 kbps', hintAr: 'خفيف للباقة'},
  {value: 128, labelAr: '128 kbps', hintAr: 'متوازن'},
  {value: 192, labelAr: '192 kbps', hintAr: 'نقي'},
];

export const OfflineDownloadManager: React.FC<OfflineDownloadManagerProps> = ({
  activeReciterId,
  useArabicIndic,
}) => {
  const [reciterId, setReciterId] = useState(activeReciterId);
  const [bitrate, setBitrate] = useState<AudioBitrate>(128);
  const [scope, setScope] = useState<DownloadScope>('surah');
  const [surahNumber, setSurahNumber] = useState(18);
  const [juzNumber, setJuzNumber] = useState(30);
  const [fromPage, setFromPage] = useState(1);
  const [toPage, setToPage] = useState(21);
  const [job, setJob] = useState<DownloadJobState>(() => downloadManager.getState());
  const [breakdown, setBreakdown] = useState<StorageBreakdown | null>(null);
  const [guideOpen, setGuideOpen] = useState(false);
  const [cachedGroupMode, setCachedGroupMode] = useState<'surah' | 'juz'>('surah');

  const reciters = audioRepository.listReciters();
  const selectedReciter = audioRepository.getReciter(reciterId);

  useEffect(() => {
    setReciterId(activeReciterId);
    const rec = audioRepository.getReciter(activeReciterId);
    if (!rec.availableBitrates.includes(bitrate)) {
      setBitrate(rec.defaultBitrate);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeReciterId]);

  const effectiveBitrate: AudioBitrate = selectedReciter.availableBitrates.includes(bitrate)
    ? bitrate
    : selectedReciter.defaultBitrate;

  const refreshBreakdown = useCallback(async () => {
    const next = await getStorageBreakdown();
    setBreakdown(next);
  }, []);

  useEffect(() => {
    void refreshBreakdown();
    const unsub = downloadManager.subscribe((next) => {
      setJob(next);
      if (next.status === 'completed' || next.status === 'idle') {
        void refreshBreakdown();
      }
    });
    return unsub;
  }, [refreshBreakdown]);

  const targetPlan = useMemo(() => {
    if (scope === 'surah') {
      const keys = buildAyahKeysForSurah(surahNumber);
      const s = getSurahMeta(surahNumber);
      return {label: s ? `سورة ${s.nameAr}` : `سورة ${surahNumber}`, keys};
    }
    if (scope === 'juz') {
      return {label: `الجزء ${formatMushafNumber(juzNumber, useArabicIndic)}`, keys: buildAyahKeysForJuz(juzNumber)};
    }
    if (scope === 'range') {
      const a = Math.max(1, Math.min(604, fromPage));
      const b = Math.max(1, Math.min(604, toPage));
      const lo = Math.min(a, b);
      const hi = Math.max(a, b);
      return {
        label: `الصفحات ${formatMushafNumber(lo, useArabicIndic)}–${formatMushafNumber(hi, useArabicIndic)}`,
        keys: buildAyahKeysForPageRange(lo, hi),
      };
    }
    // Full Mushaf (all 6236 ayahs)
    const keys: string[] = [];
    for (const s of SURAH_CATALOG) {
      for (let a = 1; a <= s.ayahCount; a += 1) keys.push(`${s.number}:${a}`);
    }
    return {label: 'المصحف كاملاً', keys};
  }, [scope, surahNumber, juzNumber, fromPage, toPage, useArabicIndic]);

  const estimatedBytes = estimateAudioBytes(targetPlan.keys.length, effectiveBitrate);
  const progressPct =
    job.keys.length > 0 ? Math.min(100, Math.round((job.currentIndex / job.keys.length) * 100)) : 0;

  const audioShare =
    breakdown && breakdown.totalBytes > 0
      ? (breakdown.audioBytes / breakdown.totalBytes) * 100
      : 0;
  const tafsirShare =
    breakdown && breakdown.totalBytes > 0
      ? (breakdown.tafsirBytes / breakdown.totalBytes) * 100
      : 0;
  const mushafShare =
    breakdown && breakdown.totalBytes > 0
      ? (breakdown.mushafBytes / breakdown.totalBytes) * 100
      : 0;

  return (
    <div className="space-y-6">
      {/* Granular Storage Breakdown Bar */}
      {breakdown && (
        <div className="p-4 rounded-lg bg-sheet border border-hairline space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-2 text-xs font-medium text-ink">
              <HardDrive size={14} strokeWidth={1.5} className="text-accent" />
              توزيع المساحة المحلية
            </span>
            <span dir="ltr" className="bidi-ltr font-mono-tabular text-xs text-ink-secondary">
              {formatBytesCompact(breakdown.totalBytes)}
            </span>
          </div>

          <div className="w-full h-2 rounded-full bg-canvas overflow-hidden flex">
            <div
              style={{width: `${audioShare}%`}}
              className="h-full bg-[var(--midad-accent)] transition-all duration-300"
              title="التلاوات الصوتية"
            />
            <div
              style={{width: `${tafsirShare}%`}}
              className="h-full bg-[var(--midad-ink-secondary)] opacity-70 transition-all duration-300"
              title="التفاسير"
            />
            <div
              style={{width: `${mushafShare}%`}}
              className="h-full bg-[var(--midad-ink-muted)] opacity-50 transition-all duration-300"
              title="نص المصحف"
            />
          </div>

          <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-[11px] text-ink-muted">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-[var(--midad-accent)]" aria-hidden="true" />
              الصوت: <span dir="ltr" className="bidi-ltr font-mono-tabular">{formatBytesCompact(breakdown.audioBytes)}</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-[var(--midad-ink-secondary)] opacity-70" aria-hidden="true" />
              التفسير: <span dir="ltr" className="bidi-ltr font-mono-tabular">{formatBytesCompact(breakdown.tafsirBytes)}</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-[var(--midad-ink-muted)] opacity-50" aria-hidden="true" />
              نص المصحف: <span dir="ltr" className="bidi-ltr font-mono-tabular">{formatBytesCompact(breakdown.mushafBytes)}</span>
            </span>
          </div>
        </div>
      )}

      {/* Resumable Active Queue Card */}
      {job.status !== 'idle' && (
        <div className="p-4 rounded-lg bg-sheet border border-[var(--midad-accent)] space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-sm font-medium text-ink">{job.label}</p>
              <p className="text-xs text-ink-muted mt-0.5">
                {job.status === 'downloading'
                  ? 'جارٍ التنزيل المتدرّج (يمكن الإيقاف والاستئناف)...'
                  : job.status === 'paused'
                    ? 'متوقف مؤقتاً — سيستأنف من نفس الآية'
                    : job.status === 'completed'
                      ? 'اكتمل الحفظ المحلي بنجاح'
                      : 'تعذّر إكمال بعض المقاطع'}
              </p>
            </div>
            <span dir="ltr" className="bidi-ltr font-mono-tabular text-xs text-accent">
              {progressPct}%
            </span>
          </div>

          <div className="w-full h-1.5 rounded-full bg-canvas overflow-hidden">
            <div
              className="h-full bg-[var(--midad-accent)] origin-right transition-transform duration-200"
              style={{width: '100%', transform: `scaleX(${Math.max(0.01, progressPct / 100)})`}}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
            <span className="text-ink-muted">
              {formatMushafNumber(job.currentIndex, useArabicIndic)} /{' '}
              {formatMushafNumber(job.keys.length, useArabicIndic)} آية ·{' '}
              <span dir="ltr" className="bidi-ltr font-mono-tabular">
                {formatBytesCompact(job.downloadedBytes)}
              </span>
            </span>

            <div className="flex items-center gap-2">
              {job.status === 'downloading' ? (
                <button
                  type="button"
                  onClick={() => downloadManager.pauseDownload()}
                  className="inline-flex items-center gap-1.5 px-3 min-h-[34px] rounded-md border border-hairline text-ink hover:bg-[var(--midad-hover)] cursor-pointer"
                >
                  <Pause size={13} strokeWidth={1.6} />
                  <span>إيقاف مؤقت</span>
                </button>
              ) : job.status === 'paused' || job.status === 'error' ? (
                <button
                  type="button"
                  onClick={() => downloadManager.resumeDownload()}
                  className="inline-flex items-center gap-1.5 px-3 min-h-[34px] rounded-md border border-[var(--midad-accent)] bg-accent-soft text-accent cursor-pointer"
                >
                  <Play size={13} strokeWidth={1.6} />
                  <span>استئناف</span>
                </button>
              ) : null}

              <button
                type="button"
                onClick={() => downloadManager.cancelDownload()}
                aria-label="إلغاء وإزالة شريط التنزيل"
                className="w-9 h-9 rounded-md text-ink-muted hover:text-ink hover:bg-[var(--midad-hover)] inline-flex items-center justify-center cursor-pointer"
              >
                <X size={15} strokeWidth={1.5} />
              </button>
            </div>
          </div>

          {job.errorMessage && <p className="text-xs text-accent">{job.errorMessage}</p>}
        </div>
      )}

      {/* Download Planner */}
      <div className="p-4 rounded-lg bg-sheet border border-hairline space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <label htmlFor="dl-reciter" className="text-xs text-ink-secondary">
              القارئ
            </label>
            <div className="relative">
              <select
                id="dl-reciter"
                value={reciterId}
                onChange={(e) => {
                  const nextId = e.target.value;
                  setReciterId(nextId);
                  const r = audioRepository.getReciter(nextId);
                  if (!r.availableBitrates.includes(bitrate)) setBitrate(r.defaultBitrate);
                }}
                className="w-full appearance-none min-h-[42px] pr-3 pl-9 text-xs bg-canvas border border-hairline rounded-md text-ink cursor-pointer"
              >
                {reciters.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.nameAr} ({r.styleAr})
                  </option>
                ))}
              </select>
              <ChevronDown
                size={14}
                strokeWidth={1.5}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted pointer-events-none"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <span className="block text-xs text-ink-secondary">جودة الصوت</span>
            <div className="grid grid-cols-3 gap-1.5">
              {BITRATE_OPTIONS.map((opt) => {
                const supported = selectedReciter.availableBitrates.includes(opt.value);
                const active = effectiveBitrate === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    disabled={!supported}
                    onClick={() => setBitrate(opt.value)}
                    className={`px-2 py-1.5 min-h-[42px] rounded-md border text-center transition-colors ${
                      !supported
                        ? 'border-hairline opacity-35 cursor-not-allowed text-ink-muted'
                        : active
                          ? 'border-[var(--midad-accent)] bg-accent-soft text-accent cursor-pointer'
                          : 'border-hairline text-ink-muted hover:text-ink cursor-pointer'
                    }`}
                  >
                    <span dir="ltr" className="bidi-ltr font-mono-tabular block text-[11px] font-medium">
                      {opt.value}
                    </span>
                    <span className="block text-[10px] leading-tight mt-0.5">{opt.hintAr}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Scope Selector */}
        <div className="space-y-2">
          <span className="block text-xs text-ink-secondary">نطاق التنزيل</span>
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ['surah', 'سورة واحدة'],
                ['juz', 'جزء واحد'],
                ['range', 'نطاق صفحات'],
                ['full', 'المصحف كاملاً'],
              ] as const
            ).map(([s, label]) => (
              <button
                key={s}
                type="button"
                onClick={() => setScope(s)}
                className={`px-3 min-h-[36px] text-xs rounded-md border transition-colors cursor-pointer ${
                  scope === s
                    ? 'border-[var(--midad-accent)] bg-accent-soft text-accent font-medium'
                    : 'border-hairline text-ink-muted hover:text-ink'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {scope === 'surah' && (
            <div className="relative mt-2">
              <select
                aria-label="اختيار السورة للتنزيل"
                value={surahNumber}
                onChange={(e) => setSurahNumber(Number(e.target.value))}
                className="w-full appearance-none min-h-[42px] pr-3 pl-9 text-xs bg-canvas border border-hairline rounded-md text-ink cursor-pointer"
              >
                {SURAH_CATALOG.map((s) => (
                  <option key={s.number} value={s.number}>
                    {formatMushafNumber(s.number, useArabicIndic)}. سورة {s.nameAr} (
                    {formatMushafNumber(s.ayahCount, useArabicIndic)} آية)
                  </option>
                ))}
              </select>
              <ChevronDown
                size={14}
                strokeWidth={1.5}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted pointer-events-none"
              />
            </div>
          )}

          {scope === 'juz' && (
            <select
              aria-label="اختيار الجزء للتنزيل"
              value={juzNumber}
              onChange={(e) => setJuzNumber(Number(e.target.value))}
              className="w-full min-h-[42px] px-3 text-xs bg-canvas border border-hairline rounded-md text-ink mt-2"
            >
              {Array.from({length: 30}, (_, i) => i + 1).map((j) => (
                <option key={j} value={j}>
                  الجزء {formatMushafNumber(j, useArabicIndic)}
                </option>
              ))}
            </select>
          )}

          {scope === 'range' && (
            <div className="flex items-center gap-3 mt-2">
              <label className="flex items-center gap-2 text-xs text-ink-muted">
                <span>من صفحة</span>
                <input
                  type="number"
                  min={1}
                  max={604}
                  value={fromPage}
                  onChange={(e) => setFromPage(Number(e.target.value) || 1)}
                  className="w-20 min-h-[38px] px-2 text-center bg-canvas border border-hairline rounded-md text-ink"
                />
              </label>
              <label className="flex items-center gap-2 text-xs text-ink-muted">
                <span>إلى صفحة</span>
                <input
                  type="number"
                  min={1}
                  max={604}
                  value={toPage}
                  onChange={(e) => setToPage(Number(e.target.value) || 1)}
                  className="w-20 min-h-[38px] px-2 text-center bg-canvas border border-hairline rounded-md text-ink"
                />
              </label>
            </div>
          )}
        </div>

        {/* Live Honest MB Estimate + Start Download CTA */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-hairline">
          <div className="text-xs space-y-0.5">
            <p className="text-ink">
              التقدير قبل التنزيل:{' '}
              <span dir="ltr" className="bidi-ltr font-mono-tabular font-medium text-accent">
                ~{formatBytesCompact(estimatedBytes)}
              </span>{' '}
              ({formatMushafNumber(targetPlan.keys.length, useArabicIndic)} آية ·{' '}
              <span dir="ltr" className="bidi-ltr font-mono-tabular">
                {effectiveBitrate} kbps
              </span>
              )
            </p>
            {scope === 'full' && (
              <p className="text-ink-muted">
                نوصي بتنزيل سورة أو جزء في كل مرة لتوفير مساحة جهازك.
              </p>
            )}
          </div>

          <button
            type="button"
            disabled={targetPlan.keys.length === 0 || job.status === 'downloading'}
            onClick={() =>
              void downloadManager.startDownload({
                label: `${targetPlan.label} — ${selectedReciter.nameAr}`,
                reciterId: selectedReciter.id,
                bitrate: effectiveBitrate,
                keys: targetPlan.keys,
              })
            }
            className="inline-flex items-center justify-center gap-2 px-4 min-h-[44px] rounded-md border border-[var(--midad-accent)] bg-accent-soft text-accent text-xs font-medium hover:opacity-90 disabled:opacity-40 cursor-pointer shrink-0"
          >
            <Download size={14} strokeWidth={1.6} />
            <span>تنزيل للحفظ المحلي</span>
          </button>
        </div>
      </div>

      {/* Cached Audio List with One-Tap Delete per Surah OR per Juz */}
      {breakdown && (breakdown.bySurah.length > 0 || breakdown.byJuz.length > 0) && (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-3">
            <h3 className="text-xs font-medium text-ink-secondary">الصوتيات المحفوظة محلياً</h3>
            <div className="flex items-center gap-1 bg-sheet border border-hairline rounded-md p-0.5">
              {(
                [
                  ['surah', 'حسب السورة'],
                  ['juz', 'حسب الجزء'],
                ] as const
              ).map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setCachedGroupMode(mode)}
                  className={`px-2.5 min-h-[28px] text-[11px] rounded transition-colors cursor-pointer ${
                    cachedGroupMode === mode
                      ? 'bg-accent-soft text-accent font-medium'
                      : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <ul className="divide-y divide-[var(--midad-hairline)] bg-sheet border border-hairline rounded-lg overflow-hidden">
            {cachedGroupMode === 'surah'
              ? breakdown.bySurah.map((item) => {
                  const s = getSurahMeta(item.surahNumber);
                  const r = audioRepository.getReciter(item.reciterId);
                  return (
                    <li
                      key={`${item.reciterId}:${item.surahNumber}:${item.bitrate}`}
                      className="px-4 py-3 flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="text-ink font-medium truncate">
                          {s ? `سورة ${s.nameAr}` : `سورة ${item.surahNumber}`} · {r.nameAr}
                        </p>
                        <p className="text-ink-muted mt-0.5">
                          {formatMushafNumber(item.count, useArabicIndic)} آية ·{' '}
                          <span dir="ltr" className="bidi-ltr font-mono-tabular">
                            {item.bitrate} kbps · {formatBytesCompact(item.bytes)}
                          </span>
                        </p>
                      </div>
                      <button
                        type="button"
                        aria-label={`حذف صوت سورة ${s?.nameAr ?? item.surahNumber}`}
                        onClick={() => {
                          void audioRepository
                            .deleteSurahAudio(item.reciterId, item.surahNumber)
                            .then(() => refreshBreakdown());
                        }}
                        className="w-9 h-9 rounded-md text-ink-muted hover:text-ink hover:bg-[var(--midad-hover)] inline-flex items-center justify-center shrink-0 cursor-pointer"
                      >
                        <Trash2 size={14} strokeWidth={1.5} />
                      </button>
                    </li>
                  );
                })
              : breakdown.byJuz.map((item) => {
                  const r = audioRepository.getReciter(item.reciterId);
                  return (
                    <li
                      key={`juz:${item.reciterId}:${item.juzNumber}:${item.bitrate}`}
                      className="px-4 py-3 flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="text-ink font-medium truncate">
                          الجزء {formatMushafNumber(item.juzNumber, useArabicIndic)} · {r.nameAr}
                        </p>
                        <p className="text-ink-muted mt-0.5">
                          {formatMushafNumber(item.count, useArabicIndic)} آية محفوظة ·{' '}
                          <span dir="ltr" className="bidi-ltr font-mono-tabular">
                            {item.bitrate} kbps · {formatBytesCompact(item.bytes)}
                          </span>
                        </p>
                      </div>
                      <button
                        type="button"
                        aria-label={`حذف صوت الجزء ${item.juzNumber}`}
                        onClick={() => {
                          void audioRepository
                            .deleteJuzAudio(item.reciterId, item.juzNumber)
                            .then(() => refreshBreakdown());
                        }}
                        className="w-9 h-9 rounded-md text-ink-muted hover:text-ink hover:bg-[var(--midad-hover)] inline-flex items-center justify-center shrink-0 cursor-pointer"
                      >
                        <Trash2 size={14} strokeWidth={1.5} />
                      </button>
                    </li>
                  );
                })}
          </ul>
        </div>
      )}

      {/* Expandable Android/iOS Background Playback Guide */}
      <div className="border border-hairline rounded-lg bg-sheet overflow-hidden">
        <button
          type="button"
          onClick={() => setGuideOpen((v) => !v)}
          aria-expanded={guideOpen}
          className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-right cursor-pointer hover:bg-[var(--midad-hover)] transition-colors"
        >
          <span className="inline-flex items-center gap-2 text-xs font-medium text-ink">
            <ShieldAlert size={15} strokeWidth={1.5} className="text-accent" />
            إرشادات منع توقف الصوت بالخلفية
          </span>
          {guideOpen ? (
            <ChevronUp size={16} strokeWidth={1.5} className="text-ink-muted" />
          ) : (
            <ChevronDown size={16} strokeWidth={1.5} className="text-ink-muted" />
          )}
        </button>

        {guideOpen && (
          <div className="px-4 pb-4 pt-1 space-y-3 text-xs text-ink-secondary leading-relaxed border-t border-hairline">
            <div>
              <p className="font-medium text-ink">أجهزة Samsung (One UI)</p>
              <p className="mt-0.5">
                الإعدادات ← التطبيقات ← مِداد أو المتصفح ← البطارية ← اختر «غير مقيّد» لضمان استمرار التلاوة عند إطفاء الشاشة.
              </p>
            </div>
            <div>
              <p className="font-medium text-ink">أجهزة Xiaomi (MIUI / HyperOS)</p>
              <p className="mt-0.5">
                الإعدادات ← التطبيقات ← مِداد ← موفّر البطارية ← اختر «بلا قيود» وفعّل السماح بالتشغيل التلقائي في الخلفية.
              </p>
            </div>
            <div>
              <p className="font-medium text-ink">أجهزة Huawei</p>
              <p className="mt-0.5">
                الإعدادات ← البطارية ← تشغيل التطبيقات ← عطّل الإدارة التلقائية وفعّل «التشغيل في الخلفية».
              </p>
            </div>
            <div>
              <p className="font-medium text-ink">أجهزة iPhone / iPad (iOS)</p>
              <p className="mt-0.5">
                أضف «مِداد» إلى الشاشة الرئيسية عبر زر المشاركة وتأكد من عدم تفعيل «وضع الطاقة المنخفضة» إذا تقطّعت التلاوة عند القفل.
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
