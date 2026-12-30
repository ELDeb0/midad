import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  Check,
  Download,
  HardDrive,
  Pause,
  ShieldCheck,
  Trash2,
  Wifi,
} from 'lucide-react';
import {
  OFFLINE_TAFSIR_PACKS,
  cacheCurrentPrayerMonthPack,
  clearTemporaryCachesOnly,
  deleteTafsirPack,
  downloadAudioPack,
  downloadTafsirPack,
  estimateAudioPackMb,
  getCorePackStatus,
  getStorageBreakdown,
  isOnMeteredConnection,
  isWifiOnlyEnabled,
  listOfflineManifests,
  requestPersistentStorage,
  setWifiOnlyEnabled,
  type StorageBreakdown,
} from '../../services/offlineVaultService';
import {audioRepository} from '../../services/audioRepository';
import {reciterCatalog} from '../../services/reciterCatalog';
import {SURAH_CATALOG} from '../../data/surahCatalog';
import type {AudioBitrate, OfflineManifestRecord, ReciterProfile} from '../../types';
import {toArabicIndicDigits} from '../../utils/bidi';

export interface DownloadsVaultPageProps {
  onToast?: (msg: string) => void;
}

function formatBytesMb(bytes: number): string {
  if (bytes <= 0) return '0 م.ب';
  const mb = bytes / (1024 * 1024);
  if (mb < 1) return `${Math.max(1, Math.round(bytes / 1024))} ك.ب`;
  if (mb >= 1024) return `${(mb / 1024).toFixed(1)} ج.ب`;
  return `${mb.toFixed(1)} م.ب`;
}

export const DownloadsVaultPage: React.FC<DownloadsVaultPageProps> = ({onToast}) => {
  const [storage, setStorage] = useState<StorageBreakdown>({
    usageBytes: 0,
    quotaBytes: 0,
    audioBytes: 0,
    persisted: false,
  });
  const [coreStatus, setCoreStatus] = useState({surahsCount: 114, ayahsCount: 6236, fontsReady: true});
  const [manifests, setManifests] = useState<Record<string, OfflineManifestRecord>>({});
  const [wifiOnly, setWifiOnly] = useState<boolean>(() => isWifiOnlyEnabled());
  const [reciters, setReciters] = useState<readonly ReciterProfile[]>(() => reciterCatalog.list());

  // Granular audio downloader state
  const [selectedReciterId, setSelectedReciterId] = useState<string>('alafasy');
  const [selectedBitrate, setSelectedBitrate] = useState<AudioBitrate>(128);
  const [selectedScope, setSelectedScope] = useState<'surah' | 'juz' | 'full'>('surah');
  const [selectedSurah, setSelectedSurah] = useState<number>(67);
  const [selectedJuz, setSelectedJuz] = useState<number>(30);
  const [activeAudioProgress, setActiveAudioProgress] = useState<{done: number; total: number} | null>(null);
  const [activeTafsirProgress, setActiveTafsirProgress] = useState<{id: string; done: number; total: number} | null>(
    null
  );
  const audioAbortRef = useRef<AbortController | null>(null);
  const tafsirAbortRef = useRef<AbortController | null>(null);

  const refreshStats = useCallback(async () => {
    const [st, core, list] = await Promise.all([
      getStorageBreakdown(),
      getCorePackStatus(),
      listOfflineManifests(),
    ]);
    setStorage(st);
    setCoreStatus(core);
    const map: Record<string, OfflineManifestRecord> = {};
    for (const m of list) map[m.id] = m;
    setManifests(map);
  }, []);

  useEffect(() => {
    void refreshStats();
    return reciterCatalog.subscribe((list) => setReciters(list));
  }, [refreshStats]);

  const selectedReciter = useMemo(() => reciterCatalog.getById(selectedReciterId), [selectedReciterId]);

  useEffect(() => {
    if (!selectedReciter.availableBitrates.includes(selectedBitrate)) {
      setSelectedBitrate(selectedReciter.defaultBitrate);
    }
  }, [selectedBitrate, selectedReciter]);

  const availableSurahsForReciter = useMemo(() => {
    if (!selectedReciter.surahList || selectedReciter.surahList.length === 0) return SURAH_CATALOG;
    const allow = new Set(selectedReciter.surahList);
    return SURAH_CATALOG.filter((s) => allow.has(s.number));
  }, [selectedReciter]);

  useEffect(() => {
    if (
      availableSurahsForReciter.length > 0 &&
      !availableSurahsForReciter.some((s) => s.number === selectedSurah)
    ) {
      setSelectedSurah(availableSurahsForReciter[0].number);
    }
  }, [availableSurahsForReciter, selectedSurah]);

  const estimatedAudioMb = useMemo(
    () => estimateAudioPackMb(selectedReciter, selectedBitrate, selectedScope, selectedSurah),
    [selectedBitrate, selectedReciter, selectedScope, selectedSurah]
  );

  const checkWifiGuard = (): boolean => {
    if (wifiOnly && isOnMeteredConnection()) {
      onToast?.('التنزيل عبر Wi-Fi فقط مفعّل — أوقفه إن أردت استخدام البيانات');
      return false;
    }
    return true;
  };

  const handleDownloadAudio = async () => {
    if (!checkWifiGuard()) return;
    if (audioAbortRef.current) {
      audioAbortRef.current.abort();
      audioAbortRef.current = null;
      return;
    }
    const ctrl = new AbortController();
    audioAbortRef.current = ctrl;
    setActiveAudioProgress({done: 0, total: 1});
    const res = await downloadAudioPack(
      {
        reciterId: selectedReciter.id,
        bitrate: selectedBitrate,
        scope: selectedScope,
        surahNumber: selectedSurah,
        juzNumber: selectedJuz,
      },
      (done, total) => setActiveAudioProgress({done, total}),
      ctrl.signal
    );
    audioAbortRef.current = null;
    setActiveAudioProgress(null);
    void refreshStats();
    if (res.paused) onToast?.('تم إيقاف التحميل مؤقتاً — يمكنك الاستئناف في أي وقت');
    else if (res.total === 0) onToast?.('السورة غير متاحة لهذا القارئ');
    else onToast?.(`اكتمل تحميل ${toArabicIndicDigits(res.completed)} ملف صوتي`);
  };

  const handleDownloadTafsir = async (packId: string) => {
    if (activeTafsirProgress?.id === packId && tafsirAbortRef.current) {
      tafsirAbortRef.current.abort();
      tafsirAbortRef.current = null;
      return;
    }
    if (!checkWifiGuard()) return;
    const ctrl = new AbortController();
    tafsirAbortRef.current = ctrl;
    setActiveTafsirProgress({id: packId, done: 0, total: 114});
    const rec = await downloadTafsirPack(
      packId,
      (done, total) => setActiveTafsirProgress({id: packId, done, total}),
      ctrl.signal
    );
    tafsirAbortRef.current = null;
    setActiveTafsirProgress(null);
    void refreshStats();
    if (rec.status === 'complete') onToast?.(`تم حفظ ${rec.labelAr} للعمل دون اتصال`);
    else if (rec.status === 'paused') onToast?.('تم إيقاف تحميل التفسير مؤقتاً');
    else onToast?.('تعذّر إكمال تحميل التفسير — تحقق من الاتصال');
  };

  const handleDeleteTafsir = async (packId: string) => {
    await deleteTafsirPack(packId);
    void refreshStats();
    onToast?.('حُذفت حزمة التفسير من الجهاز');
  };

  const handleCachePrayerMonth = async () => {
    const rec = await cacheCurrentPrayerMonthPack();
    void refreshStats();
    if (rec) onToast?.(`تم حفظ ${rec.labelAr} لهذا الشهر دون اتصال`);
    else onToast?.('اختر مدينتك أولاً من صفحة الصلاة');
  };

  const handlePersist = async () => {
    const ok = await requestPersistentStorage();
    void refreshStats();
    onToast?.(ok ? 'تم تفعيل التخزين المحمي ضد المسح التلقائي' : 'المتصفح لم يمنح التخزين الدائم بعد');
  };

  const handleClearTemp = async () => {
    const n = await clearTemporaryCachesOnly();
    void refreshStats();
    onToast?.(n > 0 ? `تم تنظيف ${toArabicIndicDigits(n)} ذاكرة مؤقتة دون مساس بالتنزيلات` : 'لا توجد ذاكرة مؤقتة زائدة');
  };

  const handleClearAllAudio = async () => {
    await audioRepository.clearAllAudio();
    void refreshStats();
    onToast?.('تم تفريغ الصوتيات المحفوظة');
  };

  const usedPct = storage.quotaBytes > 0 ? Math.min(100, (storage.usageBytes / storage.quotaBytes) * 100) : 4;
  const audioPct =
    storage.quotaBytes > 0 ? Math.min(usedPct, (storage.audioBytes / storage.quotaBytes) * 100) : 1;

  return (
    <div className="mx-auto w-full max-w-3xl px-4 pb-28 pt-6 sm:px-6">
      <header className="mb-6">
        <p className="text-[12px] font-medium text-accent">العمل الكامل دون اتصال</p>
        <h1 className="mt-1 font-editorial text-[28px] font-medium leading-tight text-ink sm:text-[32px]">
          مركز التحميلات والأوفلاين
        </h1>
        <p className="mt-1.5 text-[13px] text-ink-muted">
          تحكّم كامل في حزم المصحف والتفسير والصوتيات ومواقيت الصلاة على جهازك.
        </p>
      </header>

      {/* Segmented Storage Bar */}
      <section className="mb-6 rounded-2xl border border-hairline bg-sheet p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-[14px] font-medium text-ink">
            <HardDrive className="h-4 w-4 text-accent" strokeWidth={1.45} />
            <span>مساحة التخزين المحلية</span>
          </div>
          <span className="font-mono-tabular text-[12px] text-ink-secondary" dir="rtl">
            {formatBytesMb(storage.usageBytes)}
            <span className="mx-1.5 text-ink-muted">من</span>
            {storage.quotaBytes > 0 ? formatBytesMb(storage.quotaBytes) : 'متاحة'}
          </span>
        </div>

        <div className="flex h-2 w-full overflow-hidden rounded-full bg-canvas">
          <div
            className="h-full bg-[var(--midad-accent)] transition-[width] duration-300"
            style={{width: `${Math.max(1, audioPct)}%`}}
          />
          <div
            className="h-full bg-[var(--midad-ink-muted)]/45 transition-[width] duration-300"
            style={{width: `${Math.max(1, usedPct - audioPct)}%`}}
          />
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-4 text-[11px] text-ink-muted">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[var(--midad-accent)]" />
            الصوتيات: {formatBytesMb(storage.audioBytes)}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[var(--midad-ink-muted)]/60" />
            المصحف والتفسير والبيانات
          </span>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-hairline pt-4">
          <button
            type="button"
            onClick={() => {
              const next = !wifiOnly;
              setWifiOnly(next);
              setWifiOnlyEnabled(next);
              onToast?.(next ? 'تم تفعيل التحميل عبر Wi-Fi فقط' : 'يُسمح بالتحميل عبر جميع الشبكات');
            }}
            aria-pressed={wifiOnly}
            className={`inline-flex min-h-[42px] items-center gap-1.5 rounded-full border px-3.5 text-[12px] transition-colors ${
              wifiOnly
                ? 'border-[var(--midad-accent)] bg-accent-soft text-accent'
                : 'border-hairline text-ink-secondary hover:text-ink'
            }`}
          >
            <Wifi className="h-3.5 w-3.5" strokeWidth={1.5} />
            <span>Wi-Fi فقط</span>
          </button>

          <button
            type="button"
            onClick={() => void handlePersist()}
            className={`inline-flex min-h-[42px] items-center gap-1.5 rounded-full border px-3.5 text-[12px] transition-colors ${
              storage.persisted
                ? 'border-[var(--midad-accent)]/45 bg-accent-soft/40 text-accent'
                : 'border-hairline text-ink-secondary hover:text-ink'
            }`}
          >
            <ShieldCheck className="h-3.5 w-3.5" strokeWidth={1.5} />
            <span>{storage.persisted ? 'التخزين محمي' : 'حماية من المسح التلقائي'}</span>
          </button>

          <button
            type="button"
            onClick={() => void handleClearTemp()}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-full border border-hairline px-3.5 text-[12px] text-ink-secondary hover:border-hairline-strong hover:text-ink"
          >
            <Trash2 className="h-3.5 w-3.5" strokeWidth={1.45} />
            <span>تنظيف الذاكرة المؤقتة</span>
          </button>
        </div>
      </section>

      {/* Core Bundled Packs */}
      <section className="mb-6 space-y-2.5">
        <h2 className="text-[13px] font-medium text-ink-secondary">الحزم الأساسية</h2>

        <div className="flex items-center justify-between gap-3 rounded-2xl border border-hairline bg-sheet px-5 py-4">
          <div>
            <p className="text-[14px] font-medium text-ink">المصحف الشريف وفهرس البحث</p>
            <p className="mt-0.5 text-[12px] text-ink-muted">
              {toArabicIndicDigits(coreStatus.surahsCount || 114)} سورة •{' '}
              {coreStatus.ayahsCount >= 6236
                ? `${toArabicIndicDigits(6236)} آية`
                : `جاري الفهرسة (${toArabicIndicDigits(coreStatus.ayahsCount)} / ${toArabicIndicDigits(6236)})`}{' '}
              • {coreStatus.fontsReady ? 'الخطوط جاهزة' : 'جاري تهيئة الخط'}
            </p>
          </div>
          <span className="inline-flex items-center gap-1 rounded-full bg-accent-soft px-3 py-1 text-[11px] font-medium text-accent">
            <Check className="h-3 w-3" strokeWidth={1.8} />
            محفوظ
          </span>
        </div>

        <div className="flex items-center justify-between gap-3 rounded-2xl border border-hairline bg-sheet px-5 py-4">
          <div>
            <p className="text-[14px] font-medium text-ink">حزمة الأذكار والأدعية الموثّقة</p>
            <p className="mt-0.5 text-[12px] text-ink-muted">١٢ باباً كاملاً مع المسبحة المتتابعة — مدمجة محلياً</p>
          </div>
          <span className="inline-flex items-center gap-1 rounded-full bg-accent-soft px-3 py-1 text-[11px] font-medium text-accent">
            <Check className="h-3 w-3" strokeWidth={1.8} />
            محفوظ
          </span>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-hairline bg-sheet px-5 py-4">
          <div>
            <p className="text-[14px] font-medium text-ink">جدول مواقيت الصلاة الشهري</p>
            <p className="mt-0.5 text-[12px] text-ink-muted">
              {manifests['prayer-month']?.status === 'complete'
                ? `${manifests['prayer-month'].labelAr} (${toArabicIndicDigits(manifests['prayer-month'].completedItems)} يوماً)`
                : 'احفظ مواقيت مدينتك للعمل دون إنترنت طوال الشهر'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleCachePrayerMonth()}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-full border border-[var(--midad-accent)]/50 bg-accent-soft px-4 text-[12px] font-medium text-accent"
          >
            <Download className="h-3.5 w-3.5" strokeWidth={1.5} />
            <span>تحديث وحفظ الشهر</span>
          </button>
        </div>
      </section>

      {/* Granular Audio Downloader */}
      <section className="mb-6 rounded-2xl border border-hairline bg-sheet p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-[15px] font-medium text-ink">مدير تحميل التلاوات</h2>
            <p className="mt-0.5 text-[12px] text-ink-muted">
              تحميل مستأنف يحفظ التقدّم تلقائياً ويحترم قائمة السور المتاحة لكل قارئ.
            </p>
          </div>
          {storage.audioBytes > 0 && (
            <button
              type="button"
              onClick={() => void handleClearAllAudio()}
              className="text-[12px] text-danger hover:underline"
            >
              مسح الصوتيات
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-1.5 text-[12px] text-ink-secondary">
            <span>القارئ</span>
            <select
              value={selectedReciterId}
              onChange={(e) => setSelectedReciterId(e.target.value)}
              className="min-h-[46px] rounded-xl border border-hairline bg-canvas px-3 text-[13px] text-ink"
            >
              {reciters.slice(0, 80).map((r) => (
                <option key={r.id} value={r.id}>
                  {r.nameAr} — {r.styleAr}
                  {r.surahTotal && r.surahTotal < 114 ? ` (${r.surahTotal} سورة)` : ''}
                </option>
              ))}
            </select>
          </label>

          <label className="flex flex-col gap-1.5 text-[12px] text-ink-secondary">
            <span>الجودة (معدل البت)</span>
            <div className="flex gap-2">
              {selectedReciter.availableBitrates.map((br) => (
                <button
                  key={br}
                  type="button"
                  onClick={() => setSelectedBitrate(br)}
                  className={`min-h-[46px] flex-1 rounded-xl border text-[12px] font-mono-tabular transition-colors ${
                    selectedBitrate === br
                      ? 'border-[var(--midad-accent)] bg-accent-soft text-accent'
                      : 'border-hairline bg-canvas text-ink-secondary'
                  }`}
                >
                  {br}k
                </button>
              ))}
            </div>
          </label>
        </div>

        <div className="mt-3 flex gap-2">
          {[
            {id: 'surah' as const, label: 'سورة واحدة'},
            {id: 'juz' as const, label: 'جزء كامل'},
            {id: 'full' as const, label: 'كل المتاح'},
          ].map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setSelectedScope(opt.id)}
              className={`min-h-[44px] flex-1 rounded-xl border text-[13px] transition-colors ${
                selectedScope === opt.id
                  ? 'border-[var(--midad-accent)] bg-accent-soft text-accent'
                  : 'border-hairline bg-canvas text-ink-secondary hover:text-ink'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {selectedScope === 'surah' && (
          <label className="mt-3 flex flex-col gap-1.5 text-[12px] text-ink-secondary">
            <span>اختر السورة ({toArabicIndicDigits(availableSurahsForReciter.length)} متاحة)</span>
            <select
              value={selectedSurah}
              onChange={(e) => setSelectedSurah(Number(e.target.value))}
              className="min-h-[46px] rounded-xl border border-hairline bg-canvas px-3 text-[13px] text-ink"
            >
              {availableSurahsForReciter.map((s) => (
                <option key={s.number} value={s.number}>
                  {toArabicIndicDigits(s.number)}. {s.nameAr}
                </option>
              ))}
            </select>
          </label>
        )}

        {selectedScope === 'juz' && (
          <label className="mt-3 flex flex-col gap-1.5 text-[12px] text-ink-secondary">
            <span>اختر الجزء</span>
            <select
              value={selectedJuz}
              onChange={(e) => setSelectedJuz(Number(e.target.value))}
              className="min-h-[46px] rounded-xl border border-hairline bg-canvas px-3 text-[13px] text-ink"
            >
              {Array.from({length: 30}, (_, i) => i + 1).map((j) => (
                <option key={j} value={j}>
                  الجزء {toArabicIndicDigits(j)}
                </option>
              ))}
            </select>
          </label>
        )}

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-hairline pt-4">
          <div className="text-[12px] text-ink-muted">
            الحجم التقديري:{' '}
            <span className="bidi-ltr font-mono-tabular text-ink">~{estimatedAudioMb} MB</span>
          </div>

          <button
            type="button"
            onClick={() => void handleDownloadAudio()}
            className="inline-flex min-h-[48px] items-center gap-2 rounded-full bg-[var(--midad-accent)] px-6 text-[13px] font-medium text-[var(--midad-on-accent)]"
          >
            {activeAudioProgress ? (
              <>
                <Pause className="h-4 w-4" strokeWidth={1.7} />
                <span>
                  إيقاف ({toArabicIndicDigits(activeAudioProgress.done)}/{toArabicIndicDigits(activeAudioProgress.total)})
                </span>
              </>
            ) : (
              <>
                <Download className="h-4 w-4" strokeWidth={1.7} />
                <span>تحميل للاستماع أوفلاين</span>
              </>
            )}
          </button>
        </div>

        {activeAudioProgress && (
          <div className="mt-3 h-[2px] w-full overflow-hidden rounded-full bg-[var(--midad-hairline-strong)]/60">
            <div
              className="h-full bg-[var(--midad-accent)] transition-[width] duration-200"
              style={{
                width: `${
                  activeAudioProgress.total > 0
                    ? Math.round((activeAudioProgress.done / activeAudioProgress.total) * 100)
                    : 0
                }%`,
              }}
            />
          </div>
        )}
      </section>

      {/* Per-book Tafsir Packs */}
      <section className="space-y-2.5">
        <h2 className="text-[13px] font-medium text-ink-secondary">كتب التفسير والمعاني</h2>
        {OFFLINE_TAFSIR_PACKS.map((pack) => {
          const manifest = manifests[`tafsir:${pack.id}`];
          const isBundled = pack.apiSource === 'bundled';
          const isComplete = isBundled || manifest?.status === 'complete';
          const isDownloading = activeTafsirProgress?.id === pack.id;

          return (
            <div
              key={pack.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-hairline bg-sheet px-5 py-4"
            >
              <div className="min-w-0 flex-1">
                <p className="text-[14px] font-medium text-ink">{pack.labelAr}</p>
                <p className="mt-0.5 text-[12px] text-ink-muted">
                  {pack.subtitleAr} • <span className="bidi-ltr font-mono-tabular">~{pack.estimatedMb} MB</span>
                </p>
                {isDownloading && activeTafsirProgress && (
                  <div className="mt-2 h-[2px] w-full max-w-[200px] overflow-hidden rounded-full bg-[var(--midad-hairline-strong)]/60">
                    <div
                      className="h-full bg-[var(--midad-accent)] transition-[width] duration-200"
                      style={{width: `${Math.round((activeTafsirProgress.done / activeTafsirProgress.total) * 100)}%`}}
                    />
                  </div>
                )}
              </div>

              <div className="flex items-center gap-2">
                {isBundled ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-accent-soft px-3 py-1 text-[11px] font-medium text-accent">
                    <Check className="h-3 w-3" strokeWidth={1.8} />
                    مدمج
                  </span>
                ) : isComplete ? (
                  <>
                    <span className="inline-flex items-center gap-1 rounded-full bg-accent-soft px-3 py-1 text-[11px] font-medium text-accent">
                      <Check className="h-3 w-3" strokeWidth={1.8} />
                      محفوظ
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleDeleteTafsir(pack.id)}
                      aria-label={`حذف ${pack.labelAr}`}
                      className="flex h-10 w-10 items-center justify-center rounded-full border border-hairline text-ink-muted hover:text-danger"
                    >
                      <Trash2 className="h-4 w-4" strokeWidth={1.45} />
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => void handleDownloadTafsir(pack.id)}
                    className="inline-flex min-h-[42px] items-center gap-1.5 rounded-full border border-hairline-strong bg-canvas px-4 text-[12px] text-ink hover:border-[var(--midad-accent)] hover:text-accent"
                  >
                    {isDownloading ? (
                      <>
                        <Pause className="h-3.5 w-3.5 text-accent" strokeWidth={1.5} />
                        <span className="tabular-nums">
                          {toArabicIndicDigits(activeTafsirProgress?.done ?? 0)}/{toArabicIndicDigits(114)}
                        </span>
                      </>
                    ) : (
                      <>
                        <Download className="h-3.5 w-3.5 text-accent" strokeWidth={1.5} />
                        <span>{manifest?.status === 'paused' ? 'استئناف' : 'تحميل'}</span>
                      </>
                    )}
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </section>
    </div>
  );
};
export default DownloadsVaultPage;
