import React, {useEffect, useRef, useState} from 'react';
import {Check, Database, Download, Trash2, Upload} from 'lucide-react';
import {db} from '../../db/schema';
import {estimateStorageUsage, offlineCacheBridge} from '../../platform/nativeBridge';
import {activeSyncAdapter} from '../../services/syncAdapter';
import {formatMushafNumber} from '../../utils';
import {
  MIDAD_BACKUP_SCHEMA_VERSION,
  createBackupFilename,
  validateBackupJson,
  type MidadBackupPayload,
} from './utils/backupSchema';
import {
  loadPrayerNotificationSettings,
  savePrayerNotificationSettings,
} from '../../services/prayerNotifications';
import {
  clampNotificationSoundVolume,
  normalizeNotificationSoundPreset,
} from '../../services/notificationSound';
import {loadPrayerSettings, savePrayerSettings} from '../../services/prayerService';

interface StorageManagerProps {
  useArabicIndic: boolean;
  onSettingsImported?: () => void;
  onOpenAccount?: () => void;
}

export const StorageManager: React.FC<StorageManagerProps> = ({
  useArabicIndic,
  onSettingsImported,
  onOpenAccount,
}) => {
  const [usageBytes, setUsageBytes] = useState<number>(0);
  const [quotaBytes, setQuotaBytes] = useState<number>(0);
  const [counts, setCounts] = useState({
    bookmarks: 0,
    notes: 0,
    khatmaPlans: 0,
    hifzItems: 0,
    cachedAudio: 0,
  });
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [cleaning, setCleaning] = useState(false);
  const [pendingImport, setPendingImport] = useState<{
    payload: MidadBackupPayload;
    summary: {bookmarks: number; notes: number; khatmaPlans: number; hifzItems: number};
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const syncStatus = activeSyncAdapter.getStatus();

  const refreshStats = async () => {
    const [est, bm, n, k, h, aud] = await Promise.all([
      estimateStorageUsage(),
      db.bookmarks.count(),
      db.notes.count(),
      db.khatmaPlans.count(),
      db.hifzSrs.count(),
      db.audioManifest.count(),
    ]);
    if (est) {
      setUsageBytes(est.usageBytes);
      setQuotaBytes(est.quotaBytes);
    }
    setCounts({bookmarks: bm, notes: n, khatmaPlans: k, hifzItems: h, cachedAudio: aud});
  };

  useEffect(() => {
    void refreshStats();
  }, []);

  const flashStatus = (msg: string) => {
    setStatusMessage(msg);
    setTimeout(() => setStatusMessage(null), 3500);
  };

  /**
   * One-tap cleanup for TEMPORARY caches only — NEVER deletes bookmarks, notes, khatma plans, or hifz queue!
   */
  const handleCleanTemporaryCache = async () => {
    setCleaning(true);
    try {
      const names = await offlineCacheBridge.listCacheNames();
      for (const name of names) {
        if (name.includes('midad-quran-api') || name.includes('audio') || name.includes('runtime')) {
          await offlineCacheBridge.deleteCache(name);
        }
      }
      await db.audioManifest.clear();
      await refreshStats();
      flashStatus('نُظّفت الملفات المؤقتة بأمان؛ وبقيت فواصلك وملاحظاتك وختماتك محفوظة كاملة.');
    } catch {
      flashStatus('تعذّر تنظيف الملفات المؤقتة حالياً.');
    } finally {
      setCleaning(false);
    }
  };

  const handleExportBackup = async () => {
    const [
      bookmarks,
      silkRibbons,
      notes,
      khatmaPlans,
      hifzSrs,
      settingsEntry,
      adhkarProgress,
      dailyWird,
      prayerLog,
    ] = await Promise.all([
      db.bookmarks.toArray(),
      db.silkRibbons.toArray(),
      db.notes.toArray(),
      db.khatmaPlans.toArray(),
      db.hifzSrs.toArray(),
      db.settings.get('primary'),
      db.adhkarProgress.toArray(),
      db.dailyWird.get('primary'),
      db.prayerLog.toArray(),
    ]);

    const notifPrefs = loadPrayerNotificationSettings();
    const prayerSettings = loadPrayerSettings();
    const payload: MidadBackupPayload = {
      app: 'midad',
      schemaVersion: MIDAD_BACKUP_SCHEMA_VERSION,
      exportedAt: Date.now(),
      data: {
        bookmarks,
        silkRibbons,
        notes,
        khatmaPlans,
        hifzSrs,
        settings: settingsEntry?.value ?? null,
        adhkarProgress,
        dailyWird: dailyWird ?? null,
        prayerLog,
        prayerSettings,
        notificationSoundPreset: notifPrefs.notificationSoundPreset,
        notificationSoundVolume: notifPrefs.notificationSoundVolume,
      },
    };

    const blob = new Blob([JSON.stringify(payload, null, 2)], {type: 'application/json'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = createBackupFilename();
    a.click();
    URL.revokeObjectURL(url);
    flashStatus('تم تنزيل نسخة احتياطية نظيفة.');
  };

  const handlePickImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const text = await file.text();
    const res = validateBackupJson(text);
    if (!res.valid || !res.payload || !res.summary) {
      flashStatus(res.errorAr ?? 'تعذّر قراءة ملف النسخة الاحتياطية.');
      return;
    }
    setPendingImport({payload: res.payload, summary: res.summary});
  };

  const applyImport = async (mode: 'merge' | 'replace') => {
    if (!pendingImport) return;
    const {data} = pendingImport.payload;

    await db.transaction(
      'rw',
      [
        db.bookmarks,
        db.silkRibbons,
        db.notes,
        db.khatmaPlans,
        db.hifzSrs,
        db.settings,
        db.adhkarProgress,
        db.dailyWird,
        db.prayerLog,
      ],
      async () => {
        if (mode === 'replace') {
          await Promise.all([
            db.bookmarks.clear(),
            db.silkRibbons.clear(),
            db.notes.clear(),
            db.khatmaPlans.clear(),
            db.hifzSrs.clear(),
            db.adhkarProgress.clear(),
            db.dailyWird.clear(),
            db.prayerLog.clear(),
          ]);
        }
        if (data.bookmarks.length > 0) await db.bookmarks.bulkPut(data.bookmarks);
        if (data.silkRibbons.length > 0) await db.silkRibbons.bulkPut(data.silkRibbons);
        if (data.notes.length > 0) await db.notes.bulkPut(data.notes);
        if (data.khatmaPlans.length > 0) await db.khatmaPlans.bulkPut(data.khatmaPlans);
        if (data.hifzSrs.length > 0) await db.hifzSrs.bulkPut(data.hifzSrs);
        if (Array.isArray(data.adhkarProgress) && data.adhkarProgress.length > 0) {
          await db.adhkarProgress.bulkPut(data.adhkarProgress);
        }
        if (data.dailyWird) {
          await db.dailyWird.put(data.dailyWird);
        }
        if (Array.isArray(data.prayerLog) && data.prayerLog.length > 0) {
          await db.prayerLog.bulkPut(data.prayerLog);
        }
        if (data.settings) {
          await db.settings.put({
            key: 'primary',
            value: data.settings,
            updatedAt: Date.now(),
          });
        }
      }
    );

    if (data.prayerSettings && typeof data.prayerSettings === 'object') {
      savePrayerSettings(data.prayerSettings);
    }

    if (data.notificationSoundPreset !== undefined || data.notificationSoundVolume !== undefined) {
      const currentNotif = loadPrayerNotificationSettings();
      const preset = normalizeNotificationSoundPreset(
        data.notificationSoundPreset ?? currentNotif.notificationSoundPreset
      );
      const volume = clampNotificationSoundVolume(
        data.notificationSoundVolume ?? currentNotif.notificationSoundVolume
      );
      savePrayerNotificationSettings({
        ...currentNotif,
        notificationSoundPreset: preset,
        notificationSoundVolume: volume,
        softChimeEnabled: preset !== 'silent',
      });
    }

    setPendingImport(null);
    await refreshStats();
    onSettingsImported?.();
    flashStatus(
      mode === 'merge'
        ? 'تم دمج النسخة الاحتياطية مع بياناتك الحالية بنجاح.'
        : 'تم استبدال البيانات بالنسخة الاحتياطية بنجاح.'
    );
  };

  const usedMb = (usageBytes / (1024 * 1024)).toFixed(2);
  const quotaMb = quotaBytes > 0 ? (quotaBytes / (1024 * 1024)).toFixed(0) : null;

  return (
    <section aria-labelledby="storage-manager-heading" className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="storage-manager-heading" className="text-base font-medium text-ink">
            مدير التخزين والنسخ الاحتياطي
          </h2>
          <p className="text-xs text-ink-muted mt-0.5">
            تبقى فواصلك وملاحظاتك وختماتك محفوظة محلياً ولا تُحذف أبداً عند تنظيف الملفات المؤقتة.
          </p>
        </div>
        <button
          type="button"
          disabled={cleaning}
          onClick={() => void handleCleanTemporaryCache()}
          className="inline-flex items-center gap-2 px-4 min-h-[44px] rounded-md border border-hairline-strong text-xs font-medium text-ink hover:bg-[var(--midad-hover)] disabled:opacity-50 transition-colors cursor-pointer"
        >
          <Trash2 size={14} strokeWidth={1.5} />
          <span>{cleaning ? 'جارٍ التنظيف...' : 'تنظيف الملفات المؤقتة'}</span>
        </button>
      </div>

      {/* Exact Storage Inspector */}
      <dl className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        <div className="p-4 rounded-lg bg-sheet border border-hairline">
          <dt className="text-xs text-ink-muted flex items-center gap-1.5">
            <Database size={13} strokeWidth={1.5} className="text-accent" />
            <span>المساحة المستخدمة</span>
          </dt>
          <dd dir="ltr" className="bidi-ltr font-mono-tabular text-base font-medium text-ink mt-1 text-right">
            {usageBytes > 0 ? `${usedMb} MB` : '0.00 MB'}
          </dd>
          {quotaMb && (
            <p className="text-[11px] text-ink-muted mt-0.5">
              متاح حتى{' '}
              <bdi dir="ltr" className="inline-block font-mono-tabular">
                {Number(quotaMb).toLocaleString('en-US')} MB
              </bdi>
            </p>
          )}
        </div>

        <div className="p-4 rounded-lg bg-sheet border border-hairline">
          <dt className="text-xs text-ink-muted">بياناتك المحمية</dt>
          <dd className="text-sm font-medium text-ink mt-1.5">
            {formatMushafNumber(counts.bookmarks, useArabicIndic)} فواصل ·{' '}
            {formatMushafNumber(counts.notes, useArabicIndic)} تأمّلات
          </dd>
          <p className="text-[11px] text-ink-muted mt-0.5">
            {formatMushafNumber(counts.khatmaPlans, useArabicIndic)} ختمات ·{' '}
            {formatMushafNumber(counts.hifzItems, useArabicIndic)} للحفظ
          </p>
        </div>

        <div className="p-4 rounded-lg bg-sheet border border-hairline col-span-2 sm:col-span-1">
          <dt className="text-xs text-ink-muted">حالة المزامنة</dt>
          <dd className="text-xs font-medium text-accent mt-1.5">{syncStatus.providerName}</dd>
          <p className="text-[11px] text-ink-muted mt-0.5">دون الحاجة إلى إنشاء حساب</p>
        </div>
      </dl>

      {/* Full JSON Backup Export & Import */}
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => void handleExportBackup()}
          className="inline-flex items-center gap-2 px-4 min-h-[44px] rounded-md border border-[var(--midad-accent)] bg-accent-soft text-xs font-medium text-accent hover:opacity-90 transition-opacity cursor-pointer"
        >
          <Download size={14} strokeWidth={1.6} />
          <span>تصدير نسخة احتياطية</span>
        </button>

        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="inline-flex items-center gap-2 px-4 min-h-[44px] rounded-md border border-hairline-strong bg-sheet text-xs font-medium text-ink hover:bg-[var(--midad-hover)] transition-colors cursor-pointer"
        >
          <Upload size={14} strokeWidth={1.5} />
          <span>استيراد نسخة احتياطية</span>
        </button>

        <input
          ref={fileInputRef}
          type="file"
          accept="application/json,.json"
          aria-label="اختيار ملف النسخة الاحتياطية"
          className="hidden"
          onChange={(e) => void handlePickImportFile(e)}
        />
      </div>

      {onOpenAccount && (
        <p className="text-xs text-ink-muted">
          <button
            type="button"
            onClick={onOpenAccount}
            className="text-accent hover:underline cursor-pointer"
          >
            أو احفظ بياناتك سحابياً بحساب اختياري
          </button>
        </p>
      )}

      {/* Merge / Replace Prompt when a valid backup file is chosen */}
      {pendingImport && (
        <div
          role="dialog"
          aria-label="تأكيد استيراد النسخة الاحتياطية"
          className="p-5 rounded-lg bg-sheet border border-[var(--midad-accent)]/60 space-y-3"
        >
          <p className="text-sm font-medium text-ink">
            تم التحقق من سلامة الملف بنجاح
          </p>
          <p className="text-xs text-ink-secondary leading-relaxed">
            يحتوي على {formatMushafNumber(pendingImport.summary.bookmarks, useArabicIndic)} فواصل،{' '}
            {formatMushafNumber(pendingImport.summary.notes, useArabicIndic)} تأمّلات،{' '}
            {formatMushafNumber(pendingImport.summary.khatmaPlans, useArabicIndic)} خطط ختمة، و
            {formatMushafNumber(pendingImport.summary.hifzItems, useArabicIndic)} آيات للحفظ. كيف تودّ استعادتها؟
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void applyImport('merge')}
              className="px-4 min-h-[42px] rounded-md border border-[var(--midad-accent)] bg-accent-soft text-xs font-medium text-accent cursor-pointer"
            >
              دمج مع البيانات الحالية
            </button>
            <button
              type="button"
              onClick={() => void applyImport('replace')}
              className="px-4 min-h-[42px] rounded-md border border-hairline-strong bg-canvas text-xs font-medium text-ink cursor-pointer"
            >
              استبدال البيانات الحالية
            </button>
            <button
              type="button"
              onClick={() => setPendingImport(null)}
              className="px-3 min-h-[42px] text-xs text-ink-muted hover:text-ink cursor-pointer"
            >
              إلغاء
            </button>
          </div>
        </div>
      )}

      {statusMessage && (
        <p role="status" aria-live="polite" className="inline-flex items-center gap-1.5 text-xs text-accent">
          <Check size={14} strokeWidth={1.7} />
          <span>{statusMessage}</span>
        </p>
      )}
    </section>
  );
};
