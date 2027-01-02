import {getSurahMeta} from '../data/surahCatalog';
import {clampMushafPage} from '../utils/bidi';
import type {AppView} from '../types';

export type IndexTabId = 'surahs' | 'juz' | 'bookmarks' | 'search';
export type SettingsSectionId = 'appearance' | 'storage' | 'sources' | 'guide' | 'all';
export type AccountTabId = 'signin' | 'signup' | 'reset';

export interface ParsedRoute {
  view: AppView;
  page?: number;
  surah?: number;
  ayah?: number;
  adhkarCategoryId?: string;
  indexTab?: IndexTabId;
  searchQuery?: string;
  settingsSection?: SettingsSectionId;
  authTab?: AccountTabId;
  redirect?: string;
  feedbackRef?: string;
  feedbackLabelAr?: string;
  sadaqahTab?: 'duas' | 'wall';
  sadaqahId?: string;
  hifzMode?: 'echo' | 'reveal' | 'revision' | 'mutashabihat';
  hifzKhatmaLink?: boolean;
}

const SADAQAH_ID_PATTERN = /^[a-zA-Z0-9_-]{1,128}$/;

export function isValidSadaqahId(raw: string | null | undefined): raw is string {
  return typeof raw === 'string' && SADAQAH_ID_PATTERN.test(raw);
}

/**
 * Validates that an internal redirect path starts with a single `/` and contains
 * no protocol scheme, double-slash, backslash, whitespace, or HTML injection chars.
 */
export function sanitizeSafeInternalRedirect(
  raw: string | null | undefined
): string | undefined {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed || trimmed.length > 120) return undefined;
  if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.startsWith('/\\')) {
    return undefined;
  }
  if (/[\u0000-\u001F\u007F\s:\\<>]/.test(trimmed)) {
    return undefined;
  }
  return trimmed;
}

const INDEX_TABS: ReadonlySet<string> = new Set(['surahs', 'juz', 'bookmarks', 'search']);
const SETTINGS_SECTIONS: ReadonlySet<string> = new Set([
  'appearance',
  'storage',
  'sources',
  'guide',
  'all',
]);

/**
 * Pure URL parser for Midad's clean, static-host-safe SPA routes.
 * Unknown paths and out-of-range Mushaf/Surah routes resolve to `view: 'notFound'`.
 */
export function parseRoute(pathname: string, search = ''): ParsedRoute {
  const cleanPath = (pathname || '/').replace(/\/+$/, '') || '/';
  const params = new URLSearchParams(search.startsWith('?') ? search : `?${search}`);

  // Support legacy ?autostart=1 shortcut cleanly
  if (cleanPath === '/' && params.get('autostart') === '1') {
    return {view: 'reader', page: 1};
  }

  if (cleanPath === '/') {
    return {view: 'home'};
  }

  // /read/page/:page — strictly validate 1..604
  const pageMatch = cleanPath.match(/^\/read\/page\/(\d+)$/);
  if (pageMatch) {
    const pg = Number(pageMatch[1]);
    if (!Number.isInteger(pg) || pg < 1 || pg > 604) {
      return {view: 'notFound'};
    }
    return {
      view: 'reader',
      page: pg,
    };
  }

  // /read/:surah/:ayah — strictly validate surah 1..114 and ayah 1..ayahCount
  const ayahMatch = cleanPath.match(/^\/read\/(\d+)\/(\d+)$/);
  if (ayahMatch) {
    const surah = Number(ayahMatch[1]);
    const ayah = Number(ayahMatch[2]);
    if (!Number.isInteger(surah) || surah < 1 || surah > 114) {
      return {view: 'notFound'};
    }
    const meta = getSurahMeta(surah);
    if (!meta || !Number.isInteger(ayah) || ayah < 1 || ayah > meta.ayahCount) {
      return {view: 'notFound'};
    }
    return {
      view: 'reader',
      surah,
      ayah,
    };
  }

  if (cleanPath === '/read') {
    return {view: 'reader'};
  }

  if (cleanPath === '/index') {
    const rawTab = params.get('tab') ?? '';
    const rawQ = params.get('q') ?? '';
    return {
      view: 'index',
      indexTab: INDEX_TABS.has(rawTab) ? (rawTab as IndexTabId) : 'surahs',
      searchQuery: rawQ || undefined,
    };
  }

  const adhkarCatMatch = cleanPath.match(/^\/adhkar\/([a-z0-9-]+)$/);
  if (adhkarCatMatch) {
    const rawCat = adhkarCatMatch[1];
    return {
      view: 'adhkar',
      adhkarCategoryId: rawCat === 'after-prayer' ? 'post-prayer' : rawCat,
    };
  }
  if (cleanPath === '/adhkar') return {view: 'adhkar'};
  if (cleanPath === '/ruqyah') return {view: 'ruqyah'};
  if (cleanPath === '/display') return {view: 'display'};
  if (cleanPath === '/prayer') return {view: 'prayer'};
  if (cleanPath === '/downloads') return {view: 'downloads'};
  if (cleanPath === '/more') return {view: 'more'};
  if (cleanPath === '/khatma') return {view: 'khatma'};
  if (cleanPath === '/hifz') {
    const rawMode = (params.get('mode') ?? '').toLowerCase();
    const hifzMode: ParsedRoute['hifzMode'] =
      rawMode === 'repeat'
        ? 'echo'
        : rawMode === 'echo' || rawMode === 'reveal' || rawMode === 'revision' || rawMode === 'mutashabihat'
          ? rawMode
          : undefined;
    const rawPage = Number(params.get('page'));
    const rawSurah = Number(params.get('surah'));
    const rawAyah = Number(params.get('ayah'));
    const res: ParsedRoute = {view: 'hifz'};
    if (hifzMode) res.hifzMode = hifzMode;
    if (params.get('khatma') === '1') res.hifzKhatmaLink = true;
    if (Number.isInteger(rawPage) && rawPage >= 1 && rawPage <= 604) {
      res.page = rawPage;
    } else if (Number.isInteger(rawSurah) && rawSurah >= 1 && rawSurah <= 114) {
      res.surah = rawSurah;
      const meta = getSurahMeta(rawSurah);
      if (meta && Number.isInteger(rawAyah) && rawAyah >= 1 && rawAyah <= meta.ayahCount) {
        res.ayah = rawAyah;
      }
    }
    return res;
  }
  if (cleanPath === '/reciters') return {view: 'reciters'};
  if (cleanPath === '/notes') return {view: 'notes'};
  if (cleanPath === '/share') {
    const s = Number(params.get('surah'));
    const a = Number(params.get('ayah'));
    if (Number.isInteger(s) && s >= 1 && s <= 114 && Number.isInteger(a) && a >= 1) {
      return {view: 'share', surah: s, ayah: a};
    }
    return {view: 'share'};
  }
  if (cleanPath === '/account') {
    const rawTab = (params.get('tab') ?? '').toLowerCase();
    const authTab: AccountTabId | undefined =
      rawTab === 'signup'
        ? 'signup'
        : rawTab === 'reset'
        ? 'reset'
        : rawTab === 'login' || rawTab === 'signin'
        ? 'signin'
        : undefined;
    const redirect = sanitizeSafeInternalRedirect(params.get('redirect'));
    const result: ParsedRoute = {view: 'account'};
    if (authTab) result.authTab = authTab;
    if (redirect) result.redirect = redirect;
    return result;
  }
  if (cleanPath === '/forgot-password') return {view: 'forgotPassword'};
  if (cleanPath === '/auth/action') return {view: 'authAction'};
  if (cleanPath === '/feedback/inbox') return {view: 'feedbackInbox'};
  if (cleanPath === '/feedback') {
    const rawRef = (params.get('ref') ?? '').trim();
    const safeRef =
      rawRef.startsWith('/') && !rawRef.startsWith('//') && !/[:\\<>]/.test(rawRef)
        ? rawRef.slice(0, 120)
        : undefined;
    return safeRef ? {view: 'feedback', feedbackRef: safeRef} : {view: 'feedback'};
  }
  if (cleanPath === '/sadaqah/submit') return {view: 'sadaqahSubmit'};
  if (cleanPath === '/sadaqah/review') return {view: 'sadaqahReview'};
  const sadaqahDetailMatch = cleanPath.match(/^\/sadaqah\/([^/]+)$/);
  if (sadaqahDetailMatch) {
    const candidateId = sadaqahDetailMatch[1];
    if (!isValidSadaqahId(candidateId)) {
      return {view: 'notFound'};
    }
    return {view: 'sadaqah', sadaqahTab: 'wall', sadaqahId: candidateId};
  }
  if (cleanPath === '/sadaqah') {
    const rawTab = (params.get('tab') ?? '').toLowerCase();
    const sadaqahTab: 'duas' | 'wall' | undefined =
      rawTab === 'wall' ? 'wall' : rawTab === 'duas' ? 'duas' : undefined;
    return sadaqahTab ? {view: 'sadaqah', sadaqahTab} : {view: 'sadaqah'};
  }

  if (cleanPath === '/settings') {
    const rawSec = params.get('section') ?? '';
    return {
      view: 'settings',
      settingsSection: SETTINGS_SECTIONS.has(rawSec)
        ? (rawSec as SettingsSectionId)
        : 'all',
    };
  }

  // Catch-all dignified theme-matched 404 page
  return {view: 'notFound'};
}

/**
 * Pure URL builder ensuring canonical paths for all Midad views.
 */
export function buildRoutePath(route: ParsedRoute): string {
  switch (route.view) {
    case 'home':
      return '/';
    case 'reader':
      if (route.surah && route.ayah) {
        return `/read/${route.surah}/${route.ayah}`;
      }
      return `/read/page/${clampMushafPage(route.page ?? 1)}`;
    case 'index': {
      const params = new URLSearchParams();
      if (route.indexTab && route.indexTab !== 'surahs') {
        params.set('tab', route.indexTab);
      }
      if (route.searchQuery) {
        params.set('q', route.searchQuery);
      }
      const qs = params.toString();
      return qs ? `/index?${qs}` : '/index';
    }
    case 'adhkar':
      return route.adhkarCategoryId ? `/adhkar/${route.adhkarCategoryId}` : '/adhkar';
    case 'ruqyah':
      return '/ruqyah';
    case 'display':
      return '/display';
    case 'prayer':
      return '/prayer';
    case 'downloads':
      return '/downloads';
    case 'more':
      return '/more';
    case 'khatma':
      return '/khatma';
    case 'hifz': {
      const params = new URLSearchParams();
      if (route.hifzMode) params.set('mode', route.hifzMode);
      if (route.hifzKhatmaLink) params.set('khatma', '1');
      if (route.page && route.page >= 1 && route.page <= 604) {
        params.set('page', String(route.page));
      } else if (route.surah && route.surah >= 1 && route.surah <= 114) {
        params.set('surah', String(route.surah));
        if (route.ayah && route.ayah >= 1) params.set('ayah', String(route.ayah));
      }
      const qs = params.toString();
      return qs ? `/hifz?${qs}` : '/hifz';
    }
    case 'reciters':
      return '/reciters';
    case 'notes':
      return '/notes';
    case 'share':
      if (route.surah && route.ayah) {
        return `/share?surah=${route.surah}&ayah=${route.ayah}`;
      }
      return '/share';
    case 'account': {
      const safeRedirect = sanitizeSafeInternalRedirect(route.redirect);
      const queryParts: string[] = [];
      if (route.authTab && (route.authTab !== 'signin' || safeRedirect)) {
        queryParts.push(
          `tab=${route.authTab === 'signin' ? 'login' : route.authTab}`
        );
      }
      if (safeRedirect) {
        const encodedRedirect = /^\/[A-Za-z0-9/_-]+$/.test(safeRedirect)
          ? safeRedirect
          : encodeURIComponent(safeRedirect);
        queryParts.push(`redirect=${encodedRedirect}`);
      }
      return queryParts.length > 0 ? `/account?${queryParts.join('&')}` : '/account';
    }
    case 'forgotPassword':
      return '/forgot-password';
    case 'authAction':
      if (
        typeof window !== 'undefined' &&
        window.location.pathname === '/auth/action' &&
        window.location.search
      ) {
        return `/auth/action${window.location.search}`;
      }
      return '/auth/action';
    case 'feedback':
      if (route.feedbackRef) {
        return `/feedback?ref=${encodeURIComponent(route.feedbackRef)}`;
      }
      return '/feedback';
    case 'feedbackInbox':
      return '/feedback/inbox';
    case 'sadaqah':
      if (route.sadaqahId && isValidSadaqahId(route.sadaqahId)) {
        return `/sadaqah/${route.sadaqahId}`;
      }
      return route.sadaqahTab === 'wall' ? '/sadaqah?tab=wall' : '/sadaqah';
    case 'sadaqahSubmit':
      return '/sadaqah/submit';
    case 'sadaqahReview':
      return '/sadaqah/review';
    case 'settings':
      if (route.settingsSection && route.settingsSection !== 'all') {
        return `/settings?section=${route.settingsSection}`;
      }
      return '/settings';
    case 'notFound':
    default:
      return typeof window !== 'undefined' ? window.location.pathname : '/';
  }
}

/**
 * Maps any sub-view to its parent top-level nav highlight (5 calm balanced destinations).
 */
export function getTopLevelNavDestination(
  view: AppView
): 'home' | 'reader' | 'adhkar' | 'prayer' | 'more' {
  if (view === 'home' || view === 'reader' || view === 'adhkar' || view === 'prayer') {
    return view;
  }
  return 'more';
}

/**
 * Human-readable Arabic title / breadcrumb for the active route.
 */
export function getViewTitleAr(view: AppView, settingsSection?: SettingsSectionId): string {
  switch (view) {
    case 'home':
      return 'الرئيسية';
    case 'reader':
      return 'المصحف';
    case 'index':
      return 'الفهرس';
    case 'adhkar':
      return 'الأذكار والأدعية';
    case 'ruqyah':
      return 'الرقية الشرعية وآيات السكينة';
    case 'display':
      return 'وضع الشاشة الثابتة';
    case 'prayer':
      return 'مواقيت الصلاة والمتابعة';
    case 'downloads':
      return 'مركز التحميلات والأوفلاين';
    case 'more':
      return 'المزيد';
    case 'khatma':
      return 'الختمة المرنة';
    case 'hifz':
      return 'مختبر الحفظ والمتشابهات';
    case 'reciters':
      return 'الشيوخ والتحميلات';
    case 'notes':
      return 'تأمّلاتي وملاحظاتي';
    case 'share':
      return 'كارت مشاركة آية';
    case 'account':
      return 'الحساب والمزامنة السحابية';
    case 'forgotPassword':
      return 'استعادة كلمة المرور';
    case 'authAction':
      return 'تأكيد إجراء الحساب';
    case 'feedback':
      return 'صندوق الشكاوى والاقتراحات';
    case 'feedbackInbox':
      return 'الشكاوى والاقتراحات الواردة';
    case 'sadaqah':
      return 'الصدقة الجارية ودعاء الميت';
    case 'sadaqahSubmit':
      return 'إضافة شخص متوفى';
    case 'sadaqahReview':
      return 'مراجعة طلبات الصدقة الجارية';
    case 'settings':
      if (settingsSection === 'appearance') return 'الخطوط والمظهر';
      if (settingsSection === 'storage') return 'حالة الأوفلاين والنسخ الاحتياطي';
      if (settingsSection === 'sources') return 'المصادر والخصوصية والمطور';
      if (settingsSection === 'guide') return 'كيف أستخدم مِداد؟';
      return 'الإعدادات';
    case 'notFound':
      return 'الصفحة غير موجودة';
  }
}

/**
 * Browser History helpers for safe SPA routing + Android/mobile Back button closing sheets first.
 */
export function navigateToRoute(route: ParsedRoute, replace = false): void {
  if (typeof window === 'undefined') return;
  const target = buildRoutePath(route);
  const current = window.location.pathname + window.location.search;
  if (current === target) return;
  if (replace) {
    window.history.replaceState({midadRoute: true}, '', target);
  } else {
    window.history.pushState({midadRoute: true}, '', target);
  }
}

export function pushOverlayHistory(overlayId: string): void {
  if (typeof window === 'undefined') return;
  const state = window.history.state as {midadOverlay?: string} | null;
  if (state?.midadOverlay === overlayId) return;
  const url = window.location.pathname + window.location.search;
  window.history.pushState({...(state ?? {}), midadOverlay: overlayId}, '', url);
}

export function popOverlayHistoryIfActive(overlayId: string): boolean {
  if (typeof window === 'undefined') return false;
  const state = window.history.state as {midadOverlay?: string} | null;
  if (state?.midadOverlay === overlayId) {
    window.history.back();
    return true;
  }
  return false;
}
