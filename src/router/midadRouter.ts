import {getSurahMeta} from '../data/surahCatalog';
import {clampMushafPage} from '../utils/bidi';
import type {AppView} from '../types';

export type IndexTabId = 'surahs' | 'juz' | 'bookmarks' | 'search';
export type SettingsSectionId = 'appearance' | 'storage' | 'sources' | 'guide' | 'all';

export interface ParsedRoute {
  view: AppView;
  page?: number;
  surah?: number;
  ayah?: number;
  indexTab?: IndexTabId;
  searchQuery?: string;
  settingsSection?: SettingsSectionId;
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

  if (cleanPath === '/more') return {view: 'more'};
  if (cleanPath === '/khatma') return {view: 'khatma'};
  if (cleanPath === '/hifz') return {view: 'hifz'};
  if (cleanPath === '/reciters') return {view: 'reciters'};
  if (cleanPath === '/notes') return {view: 'notes'};
  if (cleanPath === '/share') return {view: 'share'};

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
    case 'more':
      return '/more';
    case 'khatma':
      return '/khatma';
    case 'hifz':
      return '/hifz';
    case 'reciters':
      return '/reciters';
    case 'notes':
      return '/notes';
    case 'share':
      return '/share';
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
 * Maps any sub-view to its parent top-level nav highlight (ONLY 4 destinations).
 */
export function getTopLevelNavDestination(
  view: AppView
): 'home' | 'reader' | 'index' | 'more' {
  if (view === 'home' || view === 'reader' || view === 'index') {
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
