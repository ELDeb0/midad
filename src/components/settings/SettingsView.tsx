import React, {useEffect, useState} from 'react';
import {BookOpen, Hand, HelpCircle, Maximize2, Search, ShieldCheck} from 'lucide-react';
import {THEME_LIST} from '../../theme/tokens';
import {quranRepository} from '../../services';
import type {SettingsSectionId} from '../../router/midadRouter';
import {getViewTitleAr} from '../../router/midadRouter';
import type {AppSettings, QuranEdition, ThemeMode} from '../../types';
import {HairlineRule} from '../icons/MidadGeometry';
import {SubPageHeader} from '../layout/SubPageHeader';
import {StorageManager} from '../../features/settings/StorageManager';
import {SourcesPrivacyPanel} from '../../features/settings/SourcesPrivacyPanel';
import {PrayerNotificationsSheet} from '../../features/prayer/components/PrayerNotificationsSheet';

interface SettingsViewProps {
  section?: SettingsSectionId;
  settings: AppSettings;
  onBack?: () => void;
  onSetTheme: (theme: ThemeMode) => void;
  onSetReadingMode: (mode: AppSettings['readingMode']) => void;
  onSetTwoPageSpread: (enabled: boolean) => void;
  onSetKeepScreenAwake: (enabled: boolean) => void;
  onSetEdgeTapNavigation: (enabled: boolean) => void;
  onSetSeniorMode: (enabled: boolean) => void;
  onUpdateTypography: (partial: Partial<AppSettings['typography']>) => void;
  onReloadSettings?: () => void;
  onOpenReader?: () => void;
  onOpenAccount?: () => void;
  onOpenFeedback?: () => void;
  onToast?: (message: string) => void;
}

const GUIDE_ITEMS = [
  {
    Icon: Hand,
    title: 'التفاعل مع أي آية',
    text: 'اضغط على أي آية داخل المصحف لفتح شريط خياراتها الهادئ: الاستماع، التفسير، الفاصل، الملاحظة، التكرار، أو تصميم بطاقة مشاركة.',
  },
  {
    Icon: BookOpen,
    title: 'تقليب الصفحات بسلاسة',
    text: 'اسحب يميناً أو يساراً (كما في المصحف الورقي تماماً)، أو استخدم الأسهم في لوحة المفاتيح أو أزرار السابقة والتالية أسفل الصفحة.',
  },
  {
    Icon: Maximize2,
    title: 'خلوة القراءة بدون شرائط',
    text: 'اضغط في أي مساحة فارغة حول النص أو على زر العين في أعلى المصحف لإخفاء كل الأشرطة والقراءة بتركيز كامل.',
  },
  {
    Icon: Search,
    title: 'الوصول السريع لأي موضع',
    text: 'من تبويب «الفهرس» يمكنك التبديل بين السور والأجزاء والفواصل والبحث الشامل، كما يمكنك الضغط على اسم السورة أعلى المصحف للقفز الفوري.',
  },
  {
    Icon: ShieldCheck,
    title: 'زر الرجوع الذكي في الهاتف',
    text: 'عند فتح التفسير أو المشغّل أو أي لوحة سفلية، يغلق زر الرجوع اللوحة أولاً دون إخراجك من صفحة القراءة.',
  },
];

export const SettingsView: React.FC<SettingsViewProps> = ({
  section = 'all',
  settings,
  onBack,
  onSetTheme,
  onSetReadingMode,
  onSetTwoPageSpread,
  onSetKeepScreenAwake,
  onSetEdgeTapNavigation,
  onSetSeniorMode,
  onUpdateTypography,
  onReloadSettings,
  onOpenReader,
  onOpenAccount,
  onOpenFeedback,
  onToast,
}) => {
  const [editions, setEditions] = useState<QuranEdition[]>([]);

  useEffect(() => {
    let active = true;
    void quranRepository.listEditions().then((eds) => {
      if (active) setEditions(eds);
    });
    return () => {
      active = false;
    };
  }, []);

  const showAppearance = section === 'all' || section === 'appearance';
  const showStorage = section === 'all' || section === 'storage';
  const showSources = section === 'all' || section === 'sources';
  const showGuide = section === 'guide';

  const title = getViewTitleAr('settings', section);

  return (
    <div className="max-w-3xl mx-auto px-5 md:px-10 pb-bottom-stack space-y-10">
      {onBack && <SubPageHeader title={title} onBack={onBack} />}

      {showGuide && (
        <section aria-label="دليل استخدام مِداد" className="space-y-6 pt-2">
          <div className="flex items-start gap-3 p-5 rounded-lg bg-sheet border border-hairline">
            <HelpCircle size={20} strokeWidth={1.5} className="text-accent shrink-0 mt-0.5" />
            <p className="text-sm text-ink-secondary leading-relaxed">
              صُمِّم «مِداد» ليجمع هدوء المصحف الورقي مع وضوح الويب الحديث في 4 وجهات واضحة فقط:
              <strong className="text-ink font-medium"> الرئيسية، المصحف، الفهرس، والمزيد</strong>.
            </p>
          </div>

          <ul className="divide-y divide-[var(--midad-hairline)] bg-sheet border border-hairline rounded-xl px-5">
            {GUIDE_ITEMS.map(({Icon, title: itemTitle, text}) => (
              <li key={itemTitle} className="py-5 flex items-start gap-4">
                <span className="w-10 h-10 rounded-lg bg-canvas border border-hairline flex items-center justify-center text-accent shrink-0 mt-0.5">
                  <Icon size={17} strokeWidth={1.5} />
                </span>
                <div className="space-y-1">
                  <h2 className="text-sm font-medium text-ink">{itemTitle}</h2>
                  <p className="text-xs text-ink-secondary leading-relaxed">{text}</p>
                </div>
              </li>
            ))}
          </ul>

          {onOpenReader && (
            <div className="flex justify-center pt-2">
              <button
                type="button"
                onClick={onOpenReader}
                className="px-6 min-h-[48px] rounded-md bg-[var(--midad-accent)] text-[var(--midad-on-accent)] text-sm font-medium hover:opacity-90 transition-opacity cursor-pointer"
              >
                ابدأ القراءة في المصحف
              </button>
            </div>
          )}
        </section>
      )}

      {showAppearance && (
        <div className="space-y-10 pt-2">
          {/* Senior / Comfortable Reading Mode */}
          <section
            aria-label="وضع القراءة المريحة وكبار السن"
            className="p-5 rounded-lg bg-sheet border border-hairline flex flex-col sm:flex-row sm:items-center justify-between gap-4"
          >
            <div className="space-y-1">
              <h2 className="text-sm font-medium text-ink">
                وضع القراءة المريحة / كبار السن
              </h2>
              <p className="text-xs text-ink-muted leading-relaxed">
                يُكبّر الخطوط تلقائياً، ويرفع وضوح التباين، ويوسّع مساحات اللمس (52px فأكثر) بهدوء.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={Boolean(settings.seniorMode)}
              onClick={() => onSetSeniorMode(!settings.seniorMode)}
              className={`px-5 min-h-[46px] text-xs rounded-md border transition-colors cursor-pointer shrink-0 ${
                settings.seniorMode
                  ? 'border-[var(--midad-accent)] bg-accent-soft text-accent font-medium'
                  : 'border-hairline-strong bg-canvas text-ink hover:bg-[var(--midad-hover)]'
              }`}
            >
              {settings.seniorMode ? 'مفعّل حالياً' : 'تفعيل الوضع المريح'}
            </button>
          </section>

          {/* 4 Themes */}
          <section aria-labelledby="theme-heading" className="space-y-4">
            <h2 id="theme-heading" className="text-base font-medium text-ink">
              لوحات الحبر والورق
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {THEME_LIST.map((theme) => {
                const active = settings.theme === theme.id;
                return (
                  <button
                    key={theme.id}
                    type="button"
                    onClick={() => onSetTheme(theme.id)}
                    aria-pressed={active}
                    className={`text-right p-4 rounded-lg border transition-colors cursor-pointer space-y-3 min-h-[112px] ${
                      active
                        ? 'border-[var(--midad-accent)] bg-accent-soft'
                        : 'border-hairline bg-sheet hover:bg-[var(--midad-hover)]'
                    }`}
                  >
                    <div
                      className="w-full h-14 rounded-md border px-3.5 flex items-center justify-between gap-3"
                      style={{
                        backgroundColor: theme.canvasHex,
                        borderColor: theme.hairlineCss,
                      }}
                    >
                      <span className="font-quran text-lg leading-none" style={{color: theme.inkHex}}>
                        بِسْمِ ٱللَّهِ
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span
                          className="w-2.5 h-2.5 rounded-full"
                          style={{backgroundColor: theme.accentHex}}
                          aria-hidden="true"
                        />
                        <span className="text-[11px]" style={{color: theme.secondaryInkHex}}>
                          {active ? 'مفعّل' : ''}
                        </span>
                      </div>
                    </div>
                    <div>
                      <div className="flex items-baseline justify-between gap-2">
                        <p className="text-sm font-medium text-ink">{theme.labelAr}</p>
                        <span dir="ltr" className="bidi-ltr font-mono-tabular text-[11px] text-ink-muted">
                          {theme.labelEn}
                        </span>
                      </div>
                      <p className="text-xs text-ink-muted mt-1 leading-relaxed">
                        {theme.descriptionAr}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          <HairlineRule />

          {/* Independent Typography Scaling Sliders */}
          <section aria-labelledby="type-heading" className="space-y-7">
            <h2 id="type-heading" className="text-base font-medium text-ink">
              أحجام الخطوط المستقلة
            </h2>

            <div className="space-y-3">
              <div className="flex items-center justify-between gap-4">
                <label htmlFor="quran-scale" className="text-sm text-ink-secondary">
                  حجم الخط القرآني (الرسم العثماني)
                </label>
                <span dir="ltr" className="bidi-ltr font-mono-tabular text-xs text-accent">
                  {Math.round(settings.typography.quranFontScale * 100)}%
                </span>
              </div>
              <input
                id="quran-scale"
                type="range"
                min={0.85}
                max={1.5}
                step={0.05}
                value={settings.typography.quranFontScale}
                onChange={(e) => onUpdateTypography({quranFontScale: Number(e.target.value)})}
                className="midad-slider w-full cursor-pointer"
              />
              <p
                className="font-quran text-center py-4 bg-sheet border border-hairline rounded-md text-ink"
                style={{
                  fontSize: `${1.55 * settings.typography.quranFontScale}rem`,
                  lineHeight: settings.typography.lineHeightMultiplier,
                }}
              >
                إِنَّ هَـٰذَا ٱلْقُرْءَانَ يَهْدِى لِلَّتِى هِىَ أَقْوَمُ
              </p>
            </div>

            <div className="space-y-3">
              <div className="flex items-center justify-between gap-4">
                <label htmlFor="tafsir-scale" className="text-sm text-ink-secondary">
                  حجم خط التفسير
                </label>
                <span dir="ltr" className="bidi-ltr font-mono-tabular text-xs text-accent">
                  {Math.round(settings.typography.tafsirFontScale * 100)}%
                </span>
              </div>
              <input
                id="tafsir-scale"
                type="range"
                min={0.85}
                max={1.4}
                step={0.05}
                value={settings.typography.tafsirFontScale}
                onChange={(e) => onUpdateTypography({tafsirFontScale: Number(e.target.value)})}
                className="midad-slider w-full cursor-pointer"
              />
              <p
                className="text-ink-secondary bg-sheet border border-hairline rounded-md px-4 py-3 leading-[1.9]"
                style={{fontSize: `${0.92 * settings.typography.tafsirFontScale}rem`}}
              >
                معاينة التفسير: يُبيّن هذا النص المعنى العام للآية بأسلوب عربي رصين ومريح للقراءة المطوّلة.
              </p>
            </div>

            <div className="space-y-3">
              <div className="flex items-center justify-between gap-4">
                <label htmlFor="translation-scale" className="text-sm text-ink-secondary">
                  حجم خط الترجمة الإنجليزية
                </label>
                <span dir="ltr" className="bidi-ltr font-mono-tabular text-xs text-accent">
                  {Math.round(settings.typography.translationFontScale * 100)}%
                </span>
              </div>
              <input
                id="translation-scale"
                type="range"
                min={0.85}
                max={1.4}
                step={0.05}
                value={settings.typography.translationFontScale}
                onChange={(e) =>
                  onUpdateTypography({translationFontScale: Number(e.target.value)})
                }
                className="midad-slider w-full cursor-pointer"
              />
              <p
                dir="ltr"
                className="bidi-ltr font-translation text-left text-ink-secondary bg-sheet border border-hairline rounded-md px-4 py-3 leading-relaxed italic"
                style={{fontSize: `${0.92 * settings.typography.translationFontScale}rem`}}
              >
                Indeed, this Quran guides to that which is most suitable.
              </p>
            </div>

            <div className="divide-y divide-[var(--midad-hairline)] pt-2">
              <div className="py-4 flex items-center justify-between gap-4">
                <div>
                  <p className="text-sm text-ink">نمط العرض</p>
                  <p className="text-xs text-ink-muted mt-0.5">صفحة متصلة أو آية تحت آية</p>
                </div>
                <div className="flex items-center gap-1 bg-sheet border border-hairline rounded-md p-1">
                  {(
                    [
                      ['page', 'صفحة'],
                      ['verse', 'آية بآية'],
                    ] as const
                  ).map(([mode, label]) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => onSetReadingMode(mode)}
                      className={`px-3.5 min-h-[40px] text-xs rounded transition-colors cursor-pointer whitespace-nowrap ${
                        settings.readingMode === mode
                          ? 'bg-accent-soft text-accent font-medium'
                          : 'text-ink-muted hover:text-ink'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="py-4 flex items-center justify-between gap-4">
                <div>
                  <p className="text-sm text-ink">إظهار الترجمة الإنجليزية أسفل الآيات</p>
                  <p className="text-xs text-ink-muted mt-0.5">عزل اتجاهي كامل (LTR) بخط Lora</p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={settings.typography.showTranslation}
                  onClick={() =>
                    onUpdateTypography({showTranslation: !settings.typography.showTranslation})
                  }
                  className={`px-4 min-h-[44px] text-xs rounded-md border transition-colors cursor-pointer shrink-0 ${
                    settings.typography.showTranslation
                      ? 'border-[var(--midad-accent)] bg-accent-soft text-accent font-medium'
                      : 'border-hairline text-ink-muted hover:text-ink'
                  }`}
                >
                  {settings.typography.showTranslation ? 'ظاهرة' : 'مخفية'}
                </button>
              </div>

              <div className="py-4 flex items-center justify-between gap-4">
                <div>
                  <p className="text-sm text-ink">الأرقام المشرقية داخل المصحف</p>
                  <p className="text-xs text-ink-muted mt-0.5">مثال: ١، ٢، ٣ بدل 1, 2, 3</p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={settings.typography.useArabicIndicNumerals}
                  onClick={() =>
                    onUpdateTypography({
                      useArabicIndicNumerals: !settings.typography.useArabicIndicNumerals,
                    })
                  }
                  className={`px-4 min-h-[44px] text-xs rounded-md border transition-colors cursor-pointer shrink-0 ${
                    settings.typography.useArabicIndicNumerals
                      ? 'border-[var(--midad-accent)] bg-accent-soft text-accent font-medium'
                      : 'border-hairline text-ink-muted hover:text-ink'
                  }`}
                >
                  {settings.typography.useArabicIndicNumerals ? 'مشرقية (١٢٣)' : 'لاتينية (123)'}
                </button>
              </div>

              <div className="py-4 flex items-center justify-between gap-4">
                <div>
                  <p className="text-sm text-ink">عرض صفحتين متقابلتين (مصحف مفتوح)</p>
                  <p className="text-xs text-ink-muted mt-0.5">
                    على الشاشات العريضة: الفردية يميناً والزوجية يساراً
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={settings.twoPageSpread}
                  onClick={() => onSetTwoPageSpread(!settings.twoPageSpread)}
                  className={`px-4 min-h-[44px] text-xs rounded-md border transition-colors cursor-pointer shrink-0 ${
                    settings.twoPageSpread
                      ? 'border-[var(--midad-accent)] bg-accent-soft text-accent font-medium'
                      : 'border-hairline text-ink-muted hover:text-ink'
                  }`}
                >
                  {settings.twoPageSpread ? 'مفعّل' : 'مفردة'}
                </button>
              </div>

              <div className="py-4 flex items-center justify-between gap-4">
                <div>
                  <p className="text-sm text-ink">إبقاء الشاشة مضاءة أثناء القراءة</p>
                  <p className="text-xs text-ink-muted mt-0.5">
                    يمنع خفت الشاشة تلقائياً داخل المصحف (Wake Lock)
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={settings.keepScreenAwake}
                  onClick={() => onSetKeepScreenAwake(!settings.keepScreenAwake)}
                  className={`px-4 min-h-[44px] text-xs rounded-md border transition-colors cursor-pointer shrink-0 ${
                    settings.keepScreenAwake
                      ? 'border-[var(--midad-accent)] bg-accent-soft text-accent font-medium'
                      : 'border-hairline text-ink-muted hover:text-ink'
                  }`}
                >
                  {settings.keepScreenAwake ? 'مفعّل' : 'متوقف'}
                </button>
              </div>

              <div className="py-4 flex items-center justify-between gap-4">
                <div>
                  <p className="text-sm text-ink">تقليب الصفحات بالنقر على الحواف</p>
                  <p className="text-xs text-ink-muted mt-0.5">
                    الحافة اليسرى للتالية واليمنى للسابقة، والوسط للخلوة
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={settings.edgeTapNavigation}
                  onClick={() => onSetEdgeTapNavigation(!settings.edgeTapNavigation)}
                  className={`px-4 min-h-[44px] text-xs rounded-md border transition-colors cursor-pointer shrink-0 ${
                    settings.edgeTapNavigation
                      ? 'border-[var(--midad-accent)] bg-accent-soft text-accent font-medium'
                      : 'border-hairline text-ink-muted hover:text-ink'
                  }`}
                >
                  {settings.edgeTapNavigation ? 'مفعّل' : 'متوقف'}
                </button>
              </div>
            </div>
          </section>
          <HairlineRule />

          {/* Prayer Time Notification Preferences */}
          <section aria-labelledby="prayer-notif-heading" className="space-y-4">
            <h2 id="prayer-notif-heading" className="text-base font-medium text-ink">
              تنبيهات أوقات الصلاة (اختيارية)
            </h2>
            <PrayerNotificationsSheet embedded onToast={onToast} />
          </section>
        </div>
      )}

      {showStorage && (
        <div className="pt-2">
          <StorageManager
            useArabicIndic={settings.typography.useArabicIndicNumerals}
            onSettingsImported={onReloadSettings}
            onOpenAccount={onOpenAccount}
          />
        </div>
      )}

      {showSources && (
        <div className="pt-2">
          <SourcesPrivacyPanel
            editions={editions}
            activeEditionId={settings.activeEditionId}
            useArabicIndic={settings.typography.useArabicIndicNumerals}
            onOpenFeedback={onOpenFeedback}
          />
        </div>
      )}
    </div>
  );
};
