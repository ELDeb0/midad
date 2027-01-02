import {useEffect} from 'react';
import {SITE_NAME_AR, SITE_URL} from '../config/siteConfig';
import {getSurahMeta} from '../data/surahCatalog';
import {buildRoutePath, type SettingsSectionId} from '../router/midadRouter';
import type {AppView} from '../types';

const DEFAULT_TITLE = `${SITE_NAME_AR} | القرآن الكريم قراءةً واستماعاً وتفسيراً بدون إعلانات`;
const DEFAULT_DESCRIPTION =
  'اقرأ القرآن الكريم واستمع لتلاوات موثّقة مع التفسير والترجمة وأدوات الحفظ في مصحف رقمي هادئ يعمل دون اتصال، مجاني تماماً وبلا إعلانات أو تتبع.';

interface DocumentMetaInput {
  view: AppView;
  page?: number;
  surah?: number;
  ayah?: number;
  indexTab?: 'surahs' | 'juz' | 'bookmarks' | 'search';
  settingsSection?: SettingsSectionId;
}

function setMetaTag(selector: string, attr: 'content' | 'href', value: string): void {
  const el = document.querySelector(selector);
  if (el) {
    el.setAttribute(attr, value);
  }
}

export function resolveRouteMeta(input: DocumentMetaInput): {
  title: string;
  description: string;
  canonicalUrl: string;
  robots: string;
} {
  let title = DEFAULT_TITLE;
  let description = DEFAULT_DESCRIPTION;
  let canonicalPath = '/';
  let robots = 'index, follow';

  switch (input.view) {
    case 'home':
      canonicalPath = '/';
      break;
    case 'reader': {
      const surahMeta = input.surah ? getSurahMeta(input.surah) : null;
      if (surahMeta && input.ayah) {
        title = `سورة ${surahMeta.nameAr} | ${SITE_NAME_AR} — القرآن الكريم`;
        description = `اقرأ سورة ${surahMeta.nameAr} (${surahMeta.ayahCount} آية) برسم عثماني واضح مع التلاوة الصوتية والتفسير المختصر والترجمة دون إعلانات.`;
        canonicalPath = buildRoutePath({
          view: 'reader',
          surah: surahMeta.number,
          ayah: input.ayah,
        });
      } else {
        const pg = Math.min(604, Math.max(1, input.page ?? 1));
        title = `صفحة ${pg} من المصحف الشريف | ${SITE_NAME_AR}`;
        description = `تلاوة وقراءة صفحة ${pg} من المصحف المدني ذي ١٥ سطراً مع التفسير وأدوات الحفظ والتكرار دون اتصال.`;
        canonicalPath = `/read/page/${pg}`;
      }
      break;
    }
    case 'index':
      title = `الفهرس والبحث في القرآن الكريم | ${SITE_NAME_AR}`;
      description =
        'تصفح فهرس السور الـ١١٤ والأجزاء الثلاثين والفواصل المحفوظة والبحث النصي السريع داخل القرآن الكريم.';
      canonicalPath = input.indexTab && input.indexTab !== 'surahs' ? `/index?tab=${input.indexTab}` : '/index';
      break;
    case 'reciters':
      title = `القُرّاء والتلاوات الموثّقة | ${SITE_NAME_AR}`;
      description =
        'مكتبة واسعة من القُرّاء بتلاوات متزامنة آية بآية مع قلب الصفحة تلقائياً وتلاوات متصلة للسور مع معاينة صوتية فورية.';
      canonicalPath = '/reciters';
      break;
    case 'khatma':
      title = `الختمة المرنة | ${SITE_NAME_AR}`;
      description =
        'نظّم ختمتك للقرآن الكريم بهدوء ومتابعة يومية مرنة مرتبطة مباشرة بموضع قراءتك في المصحف.';
      canonicalPath = '/khatma';
      break;
    case 'hifz':
      title = `مختبر الحفظ والمتشابهات | ${SITE_NAME_AR}`;
      description =
        'أدوات حفظ القرآن الكريم: التكرار والربط وإخفاء الكلمات للتسميع واستعراض الآيات المتشابهة بهدوء.';
      canonicalPath = '/hifz';
      break;
    case 'notes':
      title = `تأمّلاتي وملاحظاتي | ${SITE_NAME_AR}`;
      description =
        'احفظ خواطرك وتدبّراتك القرآنية وملاحظاتك الخاصة محلياً على جهازك بخصوصية تامة ودون إعلانات.';
      canonicalPath = '/notes';
      break;
    case 'share':
      title = `استوديو بطاقة الآية | ${SITE_NAME_AR}`;
      description =
        'صمّم بطاقات قرآنية أنيقة عالية الدقة (قصة، عمودي، مربع، أفقي) بخط عثماني مضبوط ومشاركة فورية.';
      canonicalPath = '/share';
      break;
    case 'settings':
      title = `الإعدادات والمظهر والأوفلاين | ${SITE_NAME_AR}`;
      description =
        'خصّص الخطوط والمظهر القرائي الأربعة وإعدادات العمل دون اتصال وحفظ الأجزاء والمصادر الموثّقة.';
      canonicalPath =
        input.settingsSection && input.settingsSection !== 'all'
          ? `/settings?section=${input.settingsSection}`
          : '/settings';
      break;
    case 'more':
      title = `المزيد من أدوات ${SITE_NAME_AR} | القرآن الكريم`;
      description =
        'الوصول السريع إلى الختمة المرنة ومختبر الحفظ ومكتبة القُرّاء واستوديو بطاقة الآية والملاحظات والإعدادات.';
      canonicalPath = '/more';
      break;
    case 'adhkar':
      title = `الأذكار والأدعية الموثّقة والسبحة الهادئة | ${SITE_NAME_AR}`;
      description =
        'أذكار الصباح والمساء والنوم والاستيقاظ وما بعد الصلاة ورمضان والسفر والاستخارة ودعاء ختم القرآن مع عداد تسبيح تفاعلي يعمل دون اتصال.';
      canonicalPath = '/adhkar';
      break;
    case 'ruqyah':
      title = `الرقية الشرعية وآيات السكينة | ${SITE_NAME_AR}`;
      description =
        'الرقية الشرعية من القرآن الكريم والسنة الصحيحة، وآيات السكينة والطمأنينة وجبر الخاطر، وآداب الرقية بأسلوب هادئ يعمل دون اتصال.';
      canonicalPath = '/ruqyah';
      break;
    case 'display':
      title = `وضع الشاشة الثابتة — للبيت والمسجد | ${SITE_NAME_AR}`;
      description =
        'شاشة هادئة دائمة العرض للساعة والتاريخ الهجري ومواقيت الصلاة وعدّاد الإقامة والآيات المفسّرة وأذكار المسجد دون اتصال أو إعلانات.';
      canonicalPath = '/display';
      break;
    case 'prayer':
      title = `مواقيت الصلاة ومتابعة الفرائض | ${SITE_NAME_AR}`;
      description =
        'مواقيت الصلاة الدقيقة حسب مدينتك دون تتبع خفي، مع حفظ الشهر كاملاً أوفلاين وجدول متابعة يومي وأسبوعي هادئ للصلوات.';
      canonicalPath = '/prayer';
      break;
    case 'downloads':
      title = `مركز التحميلات والعمل دون اتصال | ${SITE_NAME_AR}`;
      description =
        'اختر وحمّل النص القرآني والتفاسير والأذكار ومواقيت الصلاة والتلاوات الصوتية للاستماع والقراءة بدون إنترنت.';
      canonicalPath = '/downloads';
      break;
    case 'account':
      title = `الحساب والمزامنة السحابية | ${SITE_NAME_AR}`;
      description =
        'حساب اختياري لحفظ فواصل وملاحظات وختمة مِداد ومزامنتها عبر أجهزتك بخصوصية تامة ودون إعلانات.';
      canonicalPath = '/account';
      robots = 'noindex, nofollow';
      break;
    case 'forgotPassword':
      title = `استعادة كلمة المرور | ${SITE_NAME_AR}`;
      description =
        'اطلب رابطاً آمناً لاستعادة كلمة المرور لحسابك في مِداد بهدوء وخصوصية.';
      canonicalPath = '/forgot-password';
      robots = 'noindex, nofollow';
      break;
    case 'authAction':
      title = `تأكيد إجراء الحساب | ${SITE_NAME_AR}`;
      description =
        'تفعيل البريد الإلكتروني أو إعادة تعيين كلمة المرور لحساب مِداد.';
      canonicalPath = '/auth/action';
      robots = 'noindex, nofollow';
      break;
    case 'feedback':
      title = `صندوق الشكاوى والاقتراحات | ${SITE_NAME_AR}`;
      description =
        'أرسل شكوى أو اقتراحاً أو بلاغاً عن خطأ تقني أو تصحيح نص لإدارة مِداد بخصوصية تامة.';
      canonicalPath = '/feedback';
      robots = 'noindex, nofollow';
      break;
    case 'notFound':
      title = `الصفحة غير موجودة | ${SITE_NAME_AR}`;
      description = 'الرابط المطلوب غير موجود، يمكنك العودة مباشرة إلى المصحف الشريف أو الرئيسية.';
      canonicalPath = '/';
      robots = 'noindex, follow';
      break;
  }

  return {
    title,
    description,
    canonicalUrl: `${SITE_URL}${canonicalPath}`,
    robots,
  };
}

/**
 * Synchronizes document title, meta description, canonical URL, OpenGraph URL/title,
 * and robots directives on every SPA route transition.
 */
export function useDocumentMeta(input: DocumentMetaInput): void {
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const meta = resolveRouteMeta(input);
    document.title = meta.title;
    setMetaTag('meta[name="description"]', 'content', meta.description);
    setMetaTag('link[rel="canonical"]', 'href', meta.canonicalUrl);
    setMetaTag('meta[property="og:title"]', 'content', meta.title);
    setMetaTag('meta[property="og:description"]', 'content', meta.description);
    setMetaTag('meta[property="og:url"]', 'content', meta.canonicalUrl);
    setMetaTag('meta[name="twitter:title"]', 'content', meta.title);
    setMetaTag('meta[name="twitter:description"]', 'content', meta.description);
    setMetaTag('meta[name="robots"]', 'content', meta.robots);
  }, [
    input.view,
    input.page,
    input.surah,
    input.ayah,
    input.indexTab,
    input.settingsSection,
  ]);
}
