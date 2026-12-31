import React, {useState} from 'react';
import {Bell, BellOff, CalendarPlus, Volume2, VolumeX, X} from 'lucide-react';
import {FARD_PRAYERS, PRAYER_LABELS_AR, getOrFetchPrayerMonth, loadPrayerSettings} from '../../../services/prayerService';
import {
  downloadPrayerIcs,
  generateMonthlyPrayerIcs,
  loadPrayerNotificationSettings,
  savePrayerNotificationSettings,
  sendTestPrayerNotification,
  type PostPrayerReminderOffset,
  type PreAdhanOffset,
  type PrayerNotificationSettings,
} from '../../../services/prayerNotifications';
import {
  getNotificationPermission,
  requestNotificationPermissionExplicit,
} from '../../../platform/notifications';
import {
  NOTIFICATION_SOUND_PRESETS,
  playNotificationSound,
  unlockNotificationAudio,
} from '../../../services/notificationSound';
import type {PrayerDaySchedule} from '../../../types';
import {toArabicIndicDigits} from '../../../utils/bidi';

export interface PrayerNotificationsSheetProps {
  monthDays?: PrayerDaySchedule[];
  cityAr?: string;
  citySlug?: string;
  minuteOffsets?: Record<string, number>;
  embedded?: boolean;
  onClose?: () => void;
  onToast?: (message: string) => void;
  onEnabledChange?: (enabled: boolean) => void;
}

export const PrayerNotificationsSheet: React.FC<PrayerNotificationsSheetProps> = ({
  monthDays = [],
  cityAr,
  citySlug,
  minuteOffsets,
  embedded = false,
  onClose,
  onToast,
  onEnabledChange,
}) => {
  const [prefs, setPrefs] = useState<PrayerNotificationSettings>(() =>
    loadPrayerNotificationSettings()
  );
  const [perm, setPerm] = useState(() => getNotificationPermission());
  const [exporting, setExporting] = useState(false);

  const commit = (next: PrayerNotificationSettings) => {
    const saved = savePrayerNotificationSettings(next);
    setPrefs(saved);
    onEnabledChange?.(saved.enabled);
  };

  const handleToggleMaster = async () => {
    if (prefs.enabled) {
      commit({...prefs, enabled: false});
      onToast?.('تم إيقاف تنبيهات الصلاة');
      return;
    }

    const currentPerm = getNotificationPermission();
    if (currentPerm === 'unsupported') {
      commit({...prefs, enabled: true});
      onToast?.('الإشعارات الخارجية غير متاحة في هذا المتصفح — ستظهر تنبيهات هادئة داخل التطبيق');
      return;
    }

    const granted =
      currentPerm === 'granted' ? 'granted' : await requestNotificationPermissionExplicit();
    setPerm(granted);
    if (granted === 'granted') {
      commit({...prefs, enabled: true});
      onToast?.('تم تفعيل تنبيهات الصلاة الهادئة');
    } else if (granted === 'denied') {
      commit({...prefs, enabled: false});
      onToast?.('الإذن مرفوض من إعدادات المتصفح — يمكنك تحميل مواقيت الشهر للتقويم (.ics)');
    } else {
      commit({...prefs, enabled: false});
      onToast?.('لم يُمنح إذن الإشعارات');
    }
  };

  const handleExportIcs = async () => {
    setExporting(true);
    try {
      const prayerSettings = loadPrayerSettings();
      let days = monthDays;
      const effectiveCityAr = cityAr ?? prayerSettings.location?.cityAr ?? 'مدينتي';
      const effectiveSlug = citySlug ?? prayerSettings.location?.id ?? 'midad';
      const effectiveOffsets = minuteOffsets ?? prayerSettings.minuteOffsets;

      if (days.length === 0 && prayerSettings.location) {
        const now = new Date();
        const {record} = await getOrFetchPrayerMonth(
          prayerSettings.location,
          now.getFullYear(),
          now.getMonth() + 1,
          prayerSettings.methodId,
          prayerSettings.asrSchool,
          false
        );
        days = record?.days ?? [];
      }

      if (days.length === 0) {
        onToast?.('اختر مدينتك من صفحة مواقيت الصلاة أولاً لتصدير جدول الشهر');
        return;
      }

      const ics = generateMonthlyPrayerIcs(days, effectiveCityAr, effectiveOffsets, prefs);
      downloadPrayerIcs(ics, effectiveSlug);
      onToast?.('تم تحميل ملف مواقيت الشهر (.ics) لإضافته إلى تقويمك');
    } finally {
      setExporting(false);
    }
  };

  const content = (
    <div className="space-y-5">
      {/* Master Opt-in Switch */}
      <div className="flex items-start justify-between gap-4 rounded-xl border border-hairline bg-canvas/70 p-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-[14px] font-medium text-ink">
            {prefs.enabled ? (
              <Bell className="h-4 w-4 text-accent" strokeWidth={1.5} />
            ) : (
              <BellOff className="h-4 w-4 text-ink-muted" strokeWidth={1.5} />
            )}
            <span>تفعيل تنبيهات الصلاة</span>
          </div>
          <p className="text-[12px] leading-relaxed text-ink-muted">
            موقوفة افتراضياً. لا يطلب التطبيق إذن الإشعارات إلا عندما تضغط للتفعيل هنا.
          </p>
          {perm === 'denied' && (
            <p className="text-[11px] text-danger">
              إذن الإشعارات محظور في إعدادات المتصفح حالياً. يمكنك استخدام تصدير التقويم أدناه كبديل مضمون.
            </p>
          )}
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={prefs.enabled}
          onClick={() => void handleToggleMaster()}
          className={`min-h-[44px] shrink-0 rounded-full border px-4 text-[12px] font-medium transition-colors cursor-pointer ${
            prefs.enabled
              ? 'border-[var(--midad-accent)] bg-accent-soft text-accent'
              : 'border-hairline-strong bg-sheet text-ink-secondary hover:text-ink'
          }`}
        >
          {prefs.enabled ? 'مفعّلة' : 'موقوفة'}
        </button>
      </div>

      {/* Honest Browser Limitation Note */}
      <p className="rounded-xl border border-hairline bg-sheet px-4 py-3 text-[12px] leading-relaxed text-ink-secondary">
        ملاحظة صادقة: تُرسل إشعارات المتصفح بدقة أثناء فتح التطبيق أو عمله في الخلفية القريبة، لكن أنظمة الهواتف قد تؤخّر التبويبات المغلقة تماماً. لضمان تنبيهات دقيقة دون اتصال أو عند إغلاق المتصفح، أضف مواقيت الشهر إلى تقويم جهازك بضغطة واحدة.
      </p>

      {/* Per-prayer toggles */}
      <div className="space-y-2.5">
        <span className="block text-[12px] font-medium text-ink-secondary">الصلوات المفعّلة</span>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
          {FARD_PRAYERS.map((p) => {
            const active = prefs.perPrayer[p];
            return (
              <button
                key={p}
                type="button"
                aria-pressed={active}
                onClick={() =>
                  commit({
                    ...prefs,
                    perPrayer: {...prefs.perPrayer, [p]: !active},
                  })
                }
                className={`flex min-h-[48px] items-center justify-center rounded-xl border px-3 text-[13px] transition-colors cursor-pointer ${
                  active
                    ? 'border-[var(--midad-accent)] bg-accent-soft text-accent font-medium'
                    : 'border-hairline bg-canvas/50 text-ink-muted hover:text-ink'
                }`}
              >
                {PRAYER_LABELS_AR[p]}
              </button>
            );
          })}
        </div>
      </div>

      {/* Pre-Adhan Offset */}
      <div className="space-y-2.5">
        <span className="block text-[12px] font-medium text-ink-secondary">موعد التنبيه قبل الأذان</span>
        <div className="grid grid-cols-3 gap-2">
          {([0, 5, 10] as PreAdhanOffset[]).map((mins) => {
            const active = prefs.preAdhanMinutes === mins;
            return (
              <button
                key={mins}
                type="button"
                aria-pressed={active}
                onClick={() => commit({...prefs, preAdhanMinutes: mins})}
                className={`min-h-[46px] rounded-xl border px-3 text-[12px] transition-colors cursor-pointer ${
                  active
                    ? 'border-[var(--midad-accent)] bg-accent-soft text-accent font-medium'
                    : 'border-hairline bg-canvas/50 text-ink-secondary hover:text-ink'
                }`}
              >
                {mins === 0 ? 'عند الأذان' : `قبل ${toArabicIndicDigits(mins)} دقائق`}
              </button>
            );
          })}
        </div>
      </div>

      {/* Post-Prayer Adhkar Reminder */}
      <div className="space-y-2.5">
        <span className="block text-[12px] font-medium text-ink-secondary">
          تذكير هادئ بأذكار ما بعد الصلاة
        </span>
        <div className="grid grid-cols-3 gap-2">
          {([0, 10, 15] as PostPrayerReminderOffset[]).map((mins) => {
            const active = prefs.postPrayerReminderMinutes === mins;
            return (
              <button
                key={mins}
                type="button"
                aria-pressed={active}
                onClick={() => commit({...prefs, postPrayerReminderMinutes: mins})}
                className={`min-h-[46px] rounded-xl border px-3 text-[12px] transition-colors cursor-pointer ${
                  active
                    ? 'border-[var(--midad-accent)] bg-accent-soft text-accent font-medium'
                    : 'border-hairline bg-canvas/50 text-ink-secondary hover:text-ink'
                }`}
              >
                {mins === 0 ? 'إيقاف' : `بعد ${toArabicIndicDigits(mins)} د`}
              </button>
            );
          })}
        </div>
      </div>

      {/* Quiet Hours & Soft Chime */}
      <div className="divide-y divide-[var(--midad-hairline)] rounded-xl border border-hairline bg-canvas/50 px-4">
        <div className="py-3.5 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-[13px] text-ink">ساعات الهدوء</p>
              <p className="text-[11px] text-ink-muted">كتم التنبيهات في وقت راحتك الليلي</p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={prefs.quietHoursEnabled}
              onClick={() => commit({...prefs, quietHoursEnabled: !prefs.quietHoursEnabled})}
              className={`min-h-[40px] rounded-full border px-3.5 text-[12px] cursor-pointer ${
                prefs.quietHoursEnabled
                  ? 'border-[var(--midad-accent)] bg-accent-soft text-accent'
                  : 'border-hairline text-ink-muted'
              }`}
            >
              {prefs.quietHoursEnabled ? 'مفعّلة' : 'موقوفة'}
            </button>
          </div>
          {prefs.quietHoursEnabled && (
            <div className="grid grid-cols-2 gap-3 pt-1">
              <label className="space-y-1 text-[11px] text-ink-muted">
                <span className="block">من</span>
                <input
                  type="time"
                  dir="ltr"
                  value={prefs.quietHoursStart}
                  onChange={(e) => commit({...prefs, quietHoursStart: e.target.value})}
                  className="bidi-ltr min-h-[44px] w-full rounded-lg border border-hairline bg-sheet px-3 text-[16px] sm:text-[13px] text-ink"
                />
              </label>
              <label className="space-y-1 text-[11px] text-ink-muted">
                <span className="block">إلى</span>
                <input
                  type="time"
                  dir="ltr"
                  value={prefs.quietHoursEnd}
                  onChange={(e) => commit({...prefs, quietHoursEnd: e.target.value})}
                  className="bidi-ltr min-h-[44px] w-full rounded-lg border border-hairline bg-sheet px-3 text-[16px] sm:text-[13px] text-ink"
                />
              </label>
            </div>
          )}
        </div>

        <div className="py-4 space-y-3.5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              {prefs.notificationSoundPreset !== 'silent' ? (
                <Volume2 className="h-4 w-4 text-accent shrink-0" strokeWidth={1.5} />
              ) : (
                <VolumeX className="h-4 w-4 text-ink-muted shrink-0" strokeWidth={1.5} />
              )}
              <div>
                <p className="text-[13px] font-medium text-ink">صوت التنبيه</p>
                <p className="text-[11px] text-ink-muted">نغمة داخلية هادئة تعمل دون إنترنت</p>
              </div>
            </div>
            <button
              type="button"
              disabled={prefs.notificationSoundPreset === 'silent'}
              onClick={() => {
                unlockNotificationAudio();
                playNotificationSound(
                  prefs.notificationSoundPreset,
                  prefs.notificationSoundVolume
                );
              }}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-[var(--midad-accent)]/60 bg-accent-soft px-3.5 text-[12px] font-medium text-accent hover:opacity-90 disabled:opacity-40 cursor-pointer shrink-0"
            >
              <Volume2 className="h-3.5 w-3.5" strokeWidth={1.5} />
              <span>سماع النغمة</span>
            </button>
          </div>

          <div
            role="radiogroup"
            aria-label="اختيار نغمة التنبيه"
            className="grid grid-cols-3 gap-2"
          >
            {NOTIFICATION_SOUND_PRESETS.map((preset) => {
              const active = prefs.notificationSoundPreset === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => {
                    commit({
                      ...prefs,
                      notificationSoundPreset: preset.id,
                      softChimeEnabled: preset.id !== 'silent',
                    });
                    if (preset.id !== 'silent') {
                      unlockNotificationAudio();
                      playNotificationSound(preset.id, prefs.notificationSoundVolume);
                    }
                  }}
                  className={`min-h-[44px] rounded-xl border px-2 text-[12px] transition-colors cursor-pointer ${
                    active
                      ? 'border-[var(--midad-accent)] bg-accent-soft text-accent font-medium'
                      : 'border-hairline bg-sheet text-ink-secondary hover:text-ink'
                  }`}
                >
                  {preset.labelAr}
                </button>
              );
            })}
          </div>

          <div className={`space-y-1.5 ${prefs.notificationSoundPreset === 'silent' ? 'opacity-45' : ''}`}>
            <div className="flex items-center justify-between text-[12px]">
              <label htmlFor="midad-notif-volume" className="text-ink-secondary">
                مستوى الصوت
              </label>
              <span dir="ltr" className="bidi-ltr font-mono-tabular text-accent">
                {Math.round(prefs.notificationSoundVolume * 100)}%
              </span>
            </div>
            <input
              id="midad-notif-volume"
              type="range"
              min={10}
              max={100}
              step={5}
              disabled={prefs.notificationSoundPreset === 'silent'}
              value={Math.round(prefs.notificationSoundVolume * 100)}
              onChange={(e) =>
                commit({
                  ...prefs,
                  notificationSoundVolume: Number(e.target.value) / 100,
                })
              }
              className="midad-slider w-full cursor-pointer"
            />
          </div>

          <p className="text-[11px] leading-relaxed text-ink-muted">
            تعمل النغمة المختارة مباشرة أثناء فتح الموقع؛ وعند إغلاقه يستخدم الجهاز نغمة الإشعارات الافتراضية.
          </p>
        </div>
      </div>

      {/* Actions: Test Notification & .ics Monthly Export */}
      <div className="flex flex-col gap-2.5 sm:flex-row">
        <button
          type="button"
          onClick={() => void sendTestPrayerNotification(prefs, onToast)}
          className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-full border border-hairline-strong bg-sheet px-4 text-[13px] font-medium text-ink hover:border-[var(--midad-accent)] cursor-pointer"
        >
          <Bell className="h-4 w-4 text-accent" strokeWidth={1.5} />
          <span>جرّب إشعار الآن</span>
        </button>
        <button
          type="button"
          onClick={() => void handleExportIcs()}
          disabled={exporting}
          className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-full bg-[var(--midad-accent)] px-4 text-[13px] font-medium text-[var(--midad-on-accent)] hover:opacity-90 disabled:opacity-60 cursor-pointer"
        >
          <CalendarPlus className="h-4 w-4" strokeWidth={1.6} />
          <span>{exporting ? 'جاري التجهيز...' : 'إضافة مواقيت الشهر للتقويم (.ics)'}</span>
        </button>
      </div>
    </div>
  );

  if (embedded) {
    return (
      <section aria-label="تنبيهات الصلاة" className="rounded-xl border border-hairline bg-sheet p-5">
        {content}
      </section>
    );
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="إعدادات تنبيهات الصلاة"
      className="fixed inset-0 z-layer-modal flex items-end justify-center bg-black/55 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
    >
      <div className="flex max-h-[88dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl border border-hairline bg-sheet sm:rounded-3xl">
        <div className="flex items-center justify-between border-b border-hairline px-5 py-4">
          <h2 className="text-[16px] font-medium text-ink">تنبيهات الصلاة</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="flex h-10 w-10 items-center justify-center rounded-full border border-hairline text-ink-secondary hover:text-ink cursor-pointer"
          >
            <X className="h-4 w-4" strokeWidth={1.5} />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto overscroll-contain touch-pan-y p-5">
          {content}
        </div>
      </div>
    </div>
  );
};
