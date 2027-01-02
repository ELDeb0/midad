import React, {useEffect} from 'react';
import {
  MapPin,
  Minus,
  Plus,
  Volume2,
  X,
} from 'lucide-react';
import {PRAYER_CALC_METHODS} from '../../../data/prayerCities';
import {
  NOTIFICATION_SOUND_PRESETS,
  playNotificationSound,
  unlockNotificationAudio,
} from '../../../services/notificationSound';
import {FARD_PRAYERS, PRAYER_LABELS_AR} from '../../../services/prayerService';
import type {FardPrayerName, PrayerSettings} from '../../../types';
import {toArabicIndicDigits} from '../../../utils/bidi';
import {
  applyDisplayPreset,
  clampBrightnessPct,
  clampIqamahMinutes,
  sanitizeCustomTitle,
  type DisplayClockFormat,
  type DisplayLowerMode,
  type DisplayPreset,
  type DisplayRotateIntervalSec,
  type DisplaySettings,
  type DisplayThemeMode,
} from '../utils/displaySettings';

interface DisplaySettingsDrawerProps {
  open: boolean;
  settings: DisplaySettings;
  prayerSettings: PrayerSettings;
  onUpdateSettings: (next: DisplaySettings) => void;
  onOpenPrayerSettings: () => void;
  onClose: () => void;
}

const THEME_OPTIONS: ReadonlyArray<{id: DisplayThemeMode; labelAr: string}> = [
  {id: 'night', labelAr: 'حبر الليل'},
  {id: 'oled', labelAr: 'OLED داكن'},
  {id: 'parchment', labelAr: 'ورق المصحف'},
];

const CLOCK_OPTIONS: ReadonlyArray<{id: DisplayClockFormat; labelAr: string}> = [
  {id: '12h', labelAr: '١٢ ساعة'},
  {id: '24h', labelAr: '٢٤ ساعة'},
];

const LOWER_MODE_OPTIONS: ReadonlyArray<{
  id: DisplayLowerMode;
  labelAr: string;
  descAr: string;
}> = [
  {
    id: 'ayah_tafsir',
    labelAr: 'آية وتفسير متجدد',
    descAr: 'يعرض آيات مختارة مع تفسيرها الميسر بالتناوب.',
  },
  {
    id: 'adhkar',
    labelAr: 'أذكار المسجد والسكينة',
    descAr: 'أذكار مأثورة لدخول المسجد وما بعد الصلاة والتفريج.',
  },
  {
    id: 'clock_only',
    labelAr: 'ساعة ومواقيت فقط',
    descAr: 'هدوء بصري كامل يمنح العدّاد والمواقيت أكبر مساحة.',
  },
];

const ROTATE_INTERVAL_OPTIONS: ReadonlyArray<{
  sec: DisplayRotateIntervalSec;
  labelAr: string;
}> = [
  {sec: 45, labelAr: '٤٥ ثانية'},
  {sec: 90, labelAr: '٩٠ ثانية'},
  {sec: 180, labelAr: '٣ دقائق'},
];

export const DisplaySettingsDrawer: React.FC<DisplaySettingsDrawerProps> = ({
  open,
  settings,
  prayerSettings,
  onUpdateSettings,
  onOpenPrayerSettings,
  onClose,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const activeMethod = PRAYER_CALC_METHODS.find((m) => m.id === prayerSettings.methodId);

  const handlePresetChange = (nextPreset: DisplayPreset) => {
    onUpdateSettings(applyDisplayPreset(settings, nextPreset));
  };

  const handleIqamahStep = (prayer: FardPrayerName, delta: number) => {
    const current = settings.iqamahMinutes[prayer] ?? 15;
    const nextVal = clampIqamahMinutes(current + delta, current);
    onUpdateSettings({
      ...settings,
      iqamahMinutes: {
        ...settings.iqamahMinutes,
        [prayer]: nextVal,
      },
    });
  };

  const pillCls = (selected: boolean) =>
    `min-h-[44px] px-3.5 py-2 rounded-lg border text-xs sm:text-sm font-medium transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-[var(--midad-accent)] focus-visible:outline-offset-2 ${
      selected
        ? 'border-[var(--midad-accent)] bg-accent-soft text-accent'
        : 'border-hairline bg-canvas/40 text-ink-secondary hover:text-ink'
    }`;

  return (
    <div className="fixed inset-0 z-50 flex justify-start" role="presentation">
      <div
        className="fixed inset-0 bg-black/55 backdrop-blur-[2px]"
        onClick={onClose}
        aria-hidden="true"
      />

      <aside
        role="dialog"
        aria-modal="true"
        aria-label="إعدادات وضع الشاشة الثابتة"
        className="relative z-10 w-full max-w-md h-dvh bg-sheet text-ink border-e border-hairline shadow-[0_24px_60px_rgba(0,0,0,0.5)] flex flex-col overflow-hidden"
      >
        <header className="flex items-center justify-between gap-3 px-5 py-4 border-b border-hairline shrink-0">
          <div>
            <h2 className="font-editorial text-xl font-bold text-ink">
              إعدادات الشاشة الثابتة
            </h2>
            <p className="text-xs text-ink-muted mt-0.5">
              تُحفظ تلقائياً على هذا الجهاز دون اتصال
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق الإعدادات"
            className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] rounded-full border border-hairline text-ink-secondary hover:text-ink hover:bg-[var(--midad-hover)] transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-[var(--midad-accent)] focus-visible:outline-offset-2"
          >
            <X size={18} strokeWidth={1.5} aria-hidden="true" />
          </button>
        </header>

        <div className="flex-1 overflow-y-auto px-5 py-5 space-y-5">
          {/* 1. Preset */}
          <section className="space-y-2.5">
            <h3 className="text-xs font-medium text-ink-muted">نمط العرض</h3>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => handlePresetChange('home')}
                aria-pressed={settings.preset === 'home'}
                className={`p-3 rounded-xl border text-right transition-colors cursor-pointer min-h-[68px] focus-visible:outline-2 focus-visible:outline-[var(--midad-accent)] focus-visible:outline-offset-2 ${
                  settings.preset === 'home'
                    ? 'border-[var(--midad-accent)] bg-accent-soft text-ink'
                    : 'border-hairline bg-canvas/35 text-ink-secondary hover:text-ink'
                }`}
              >
                <span className="block text-sm font-semibold">البيت</span>
                <span className="block text-[11px] text-ink-muted mt-1 leading-relaxed">
                  سكينة وتوازن مع آية وتفسير متجدد
                </span>
              </button>
              <button
                type="button"
                onClick={() => handlePresetChange('mosque')}
                aria-pressed={settings.preset === 'mosque'}
                className={`p-3 rounded-xl border text-right transition-colors cursor-pointer min-h-[68px] focus-visible:outline-2 focus-visible:outline-[var(--midad-accent)] focus-visible:outline-offset-2 ${
                  settings.preset === 'mosque'
                    ? 'border-[var(--midad-accent)] bg-accent-soft text-ink'
                    : 'border-hairline bg-canvas/35 text-ink-secondary hover:text-ink'
                }`}
              >
                <span className="block text-sm font-semibold">المسجد</span>
                <span className="block text-[11px] text-ink-muted mt-1 leading-relaxed">
                  خط أوضح وعدّاد إقامة لكل صلاة
                </span>
              </button>
            </div>
          </section>

          {/* 2. Optional Custom Title */}
          <section className="space-y-2">
            <label htmlFor="midad-display-title" className="block text-xs font-medium text-ink-muted">
              اسم المسجد أو البيت (اختياري)
            </label>
            <input
              id="midad-display-title"
              type="text"
              value={settings.customTitle}
              maxLength={48}
              onChange={(e) =>
                onUpdateSettings({
                  ...settings,
                  customTitle: sanitizeCustomTitle(e.target.value),
                })
              }
              placeholder="مثال: مسجد النور أو بيتنا"
              className="w-full min-h-[46px] px-3.5 py-2.5 rounded-xl border border-hairline bg-canvas/60 text-base text-ink placeholder:text-ink-muted/70 focus:outline-none focus:border-[var(--midad-accent)]"
            />
          </section>

          {/* 3. Theme & Clock Format */}
          <section className="space-y-3">
            <h3 className="text-xs font-medium text-ink-muted">المظهر والساعة</h3>
            <div className="grid grid-cols-3 gap-2">
              {THEME_OPTIONS.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => onUpdateSettings({...settings, theme: t.id})}
                  aria-pressed={settings.theme === t.id}
                  className={pillCls(settings.theme === t.id)}
                >
                  {t.labelAr}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-2">
              {CLOCK_OPTIONS.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => onUpdateSettings({...settings, clockFormat: c.id})}
                  aria-pressed={settings.clockFormat === c.id}
                  className={pillCls(settings.clockFormat === c.id)}
                >
                  {c.labelAr}
                </button>
              ))}
            </div>
          </section>

          {/* 4. Lower Panel Content & Interval */}
          <section className="space-y-2.5">
            <h3 className="text-xs font-medium text-ink-muted">محتوى اللوحة السفلية</h3>
            <div className="space-y-2">
              {LOWER_MODE_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onUpdateSettings({...settings, lowerMode: opt.id})}
                  aria-pressed={settings.lowerMode === opt.id}
                  className={`w-full p-3 rounded-xl border text-right transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-[var(--midad-accent)] focus-visible:outline-offset-2 ${
                    settings.lowerMode === opt.id
                      ? 'border-[var(--midad-accent)] bg-accent-soft text-ink'
                      : 'border-hairline bg-canvas/35 text-ink-secondary hover:text-ink'
                  }`}
                >
                  <span className="block text-sm font-medium">{opt.labelAr}</span>
                  <span className="block text-[11px] text-ink-muted mt-0.5">{opt.descAr}</span>
                </button>
              ))}
            </div>

            {settings.lowerMode !== 'clock_only' && (
              <div className="pt-1 space-y-2">
                <span className="block text-xs text-ink-muted">مدة التبديل التلقائي</span>
                <div className="grid grid-cols-3 gap-2">
                  {ROTATE_INTERVAL_OPTIONS.map((item) => (
                    <button
                      key={item.sec}
                      type="button"
                      onClick={() =>
                        onUpdateSettings({...settings, rotateIntervalSec: item.sec})
                      }
                      aria-pressed={settings.rotateIntervalSec === item.sec}
                      className={pillCls(settings.rotateIntervalSec === item.sec)}
                    >
                      {item.labelAr}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </section>

          {/* 5. Iqamah Offsets (Mosque mode) */}
          {settings.preset === 'mosque' && (
            <section className="space-y-3 rounded-xl border border-hairline bg-canvas/35 p-3.5">
              <div>
                <h3 className="text-sm font-semibold text-ink">مدة الإقامة بعد الأذان</h3>
                <p className="text-[11px] text-ink-muted mt-0.5">
                  تظهر تلقائياً عند دخول وقت الأذان حتى انتهاء مدة الإقامة بالدقائق.
                </p>
              </div>
              <div className="space-y-2">
                {FARD_PRAYERS.map((prayer) => {
                  const val = settings.iqamahMinutes[prayer] ?? 15;
                  return (
                    <div
                      key={prayer}
                      className="flex items-center justify-between gap-3 py-1 border-b border-hairline last:border-b-0"
                    >
                      <span className="text-sm text-ink font-medium">
                        {PRAYER_LABELS_AR[prayer]}
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleIqamahStep(prayer, -1)}
                          aria-label={`تقليل مدة إقامة ${PRAYER_LABELS_AR[prayer]}`}
                          className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] rounded-lg border border-hairline bg-sheet text-ink hover:bg-[var(--midad-hover)] cursor-pointer"
                        >
                          <Minus size={15} strokeWidth={1.5} aria-hidden="true" />
                        </button>
                        <span className="w-16 text-center text-sm font-medium font-mono-tabular text-accent">
                          {toArabicIndicDigits(val)} د
                        </span>
                        <button
                          type="button"
                          onClick={() => handleIqamahStep(prayer, 1)}
                          aria-label={`زيادة مدة إقامة ${PRAYER_LABELS_AR[prayer]}`}
                          className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] rounded-lg border border-hairline bg-sheet text-ink hover:bg-[var(--midad-hover)] cursor-pointer"
                        >
                          <Plus size={15} strokeWidth={1.5} aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              <label className="flex items-center justify-between gap-3 pt-2 cursor-pointer min-h-[44px]">
                <span className="text-xs text-ink-secondary">
                  عرض تذكير تسوية الصفوف وإغلاق الهواتف قبل الإقامة
                </span>
                <input
                  type="checkbox"
                  checked={settings.showRowEtiquetteReminder}
                  onChange={(e) =>
                    onUpdateSettings({
                      ...settings,
                      showRowEtiquetteReminder: e.target.checked,
                    })
                  }
                  className="w-5 h-5 accent-[var(--midad-accent)] cursor-pointer shrink-0"
                />
              </label>
            </section>
          )}

          {/* 6. Sound & Adhan chime */}
          <section className="space-y-3 rounded-xl border border-hairline bg-canvas/35 p-3.5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-ink">صوت تنبيه الأذان</h3>
              <button
                type="button"
                onClick={() => {
                  unlockNotificationAudio();
                  playNotificationSound(
                    settings.soundPreset === 'silent' ? 'soft_chime' : settings.soundPreset,
                    0.35,
                    {quietHoursActive: false}
                  );
                }}
                className="inline-flex items-center gap-1.5 min-h-[44px] px-3 rounded-lg border border-hairline text-xs text-accent hover:bg-accent-soft cursor-pointer"
              >
                <Volume2 size={14} strokeWidth={1.5} aria-hidden="true" />
                <span>سماع النغمة</span>
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2">
              {NOTIFICATION_SOUND_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() =>
                    onUpdateSettings({
                      ...settings,
                      soundPreset: preset.id,
                      muted: preset.id === 'silent' ? true : false,
                    })
                  }
                  aria-pressed={settings.soundPreset === preset.id}
                  className={pillCls(settings.soundPreset === preset.id)}
                >
                  {preset.labelAr}
                </button>
              ))}
            </div>
          </section>

          {/* 7. Screen Protection */}
          <section className="space-y-3.5 rounded-xl border border-hairline bg-canvas/35 p-3.5">
            <h3 className="text-sm font-semibold text-ink">حماية الشاشة والسطوع</h3>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs text-ink-secondary">
                <label htmlFor="midad-display-brightness">السطوع الهادئ للشاشة</label>
                <span className="font-mono-tabular text-accent">
                  {toArabicIndicDigits(settings.brightnessPct)}٪
                </span>
              </div>
              <input
                id="midad-display-brightness"
                type="range"
                min={40}
                max={100}
                step={5}
                value={settings.brightnessPct}
                onChange={(e) =>
                  onUpdateSettings({
                    ...settings,
                    brightnessPct: clampBrightnessPct(e.target.value),
                  })
                }
                className="w-full h-9 accent-[var(--midad-accent)] cursor-pointer"
              />
            </div>

            <label className="flex items-center justify-between gap-3 cursor-pointer min-h-[44px]">
              <span className="text-xs text-ink-secondary">
                تعتيم ليلي تلقائي (يخفض الإضاءة والصوت ليلاً)
              </span>
              <input
                type="checkbox"
                checked={settings.nightDimEnabled}
                onChange={(e) =>
                  onUpdateSettings({...settings, nightDimEnabled: e.target.checked})
                }
                className="w-5 h-5 accent-[var(--midad-accent)] cursor-pointer shrink-0"
              />
            </label>

            {settings.nightDimEnabled && (
              <div className="grid grid-cols-2 gap-2.5">
                <label className="space-y-1 text-xs text-ink-muted">
                  <span>من الساعة</span>
                  <input
                    type="time"
                    value={settings.nightDimStart}
                    onChange={(e) =>
                      onUpdateSettings({...settings, nightDimStart: e.target.value})
                    }
                    className="w-full min-h-[44px] px-3 rounded-lg border border-hairline bg-sheet text-base text-ink font-mono-tabular"
                  />
                </label>
                <label className="space-y-1 text-xs text-ink-muted">
                  <span>إلى الساعة</span>
                  <input
                    type="time"
                    value={settings.nightDimEnd}
                    onChange={(e) =>
                      onUpdateSettings({...settings, nightDimEnd: e.target.value})
                    }
                    className="w-full min-h-[44px] px-3 rounded-lg border border-hairline bg-sheet text-base text-ink font-mono-tabular"
                  />
                </label>
              </div>
            )}

            <label className="flex items-center justify-between gap-3 cursor-pointer min-h-[44px]">
              <span className="text-xs text-ink-secondary">
                إزاحة دقيقة كل دقيقة لمنع احتراق شاشات OLED
              </span>
              <input
                type="checkbox"
                checked={settings.oledShiftEnabled}
                onChange={(e) =>
                  onUpdateSettings({...settings, oledShiftEnabled: e.target.checked})
                }
                className="w-5 h-5 accent-[var(--midad-accent)] cursor-pointer shrink-0"
              />
            </label>
          </section>

          {/* 8. Location & Calculation Method */}
          <section className="rounded-xl border border-hairline bg-canvas/35 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h3 className="text-xs font-medium text-ink-muted">الموقع وطريقة الحساب</h3>
                <p className="text-sm font-medium text-ink truncate mt-0.5">
                  {prayerSettings.location
                    ? [
                        prayerSettings.location.cityNameAr,
                        prayerSettings.location.regionNameAr !== prayerSettings.location.cityNameAr
                          ? prayerSettings.location.regionNameAr
                          : '',
                        prayerSettings.location.countryNameAr,
                      ]
                        .filter(Boolean)
                        .join('، ')
                    : 'لم يتم تحديد المدينة بعد'}
                </p>
                {activeMethod && (
                  <p className="text-[11px] text-ink-muted truncate mt-0.5">
                    {activeMethod.labelAr}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={onOpenPrayerSettings}
                className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 rounded-xl border border-[var(--midad-accent)]/50 bg-accent-soft text-xs font-medium text-accent hover:opacity-90 cursor-pointer shrink-0"
              >
                <MapPin size={14} strokeWidth={1.5} aria-hidden="true" />
                <span>تعديل الموقع</span>
              </button>
            </div>
          </section>
        </div>
      </aside>
    </div>
  );
};
