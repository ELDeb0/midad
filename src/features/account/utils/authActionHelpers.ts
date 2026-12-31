import type {ActionCodeSettings} from 'firebase/auth';

export type SupportedAuthActionMode = 'verifyEmail' | 'resetPassword';

export interface ParsedAuthActionParams {
  mode: SupportedAuthActionMode | 'unsupported' | 'missing';
  rawMode: string;
  oobCode: string;
  continueUrl: string | null;
  lang: string | null;
}

/**
 * Resolves the canonical public origin for Firebase Auth action links (`/auth/action`),
 * preferring `VITE_SITE_URL` when configured and falling back to `window.location.origin`.
 */
export function buildAuthActionUrl(siteUrlOverride?: string): string {
  let rawOrigin = typeof siteUrlOverride === 'string' ? siteUrlOverride.trim() : '';

  if (!rawOrigin) {
    try {
      const env = (import.meta as {env?: Record<string, unknown>}).env;
      if (env && typeof env.VITE_SITE_URL === 'string') {
        rawOrigin = env.VITE_SITE_URL.trim();
      }
    } catch {
      // Ignore environments without import.meta.env
    }
  }

  if (!rawOrigin && typeof window !== 'undefined' && window.location?.origin) {
    rawOrigin = window.location.origin.trim();
  }

  const base = rawOrigin.replace(/\/+$/, '');
  return base ? `${base}/auth/action` : '/auth/action';
}

export function getAuthActionCodeSettings(siteUrlOverride?: string): ActionCodeSettings {
  return {
    url: buildAuthActionUrl(siteUrlOverride),
    handleCodeInApp: false,
  };
}

/**
 * Parses Firebase Auth action URL query parameters (`mode`, `oobCode`, `continueUrl`, `lang`).
 */
export function parseAuthActionParams(search: string): ParsedAuthActionParams {
  const qs = search.startsWith('?') ? search.slice(1) : search;
  const params = new URLSearchParams(qs);
  const rawMode = (params.get('mode') ?? '').trim();
  const oobCode = (params.get('oobCode') ?? '').trim();
  const rawContinueUrl = (params.get('continueUrl') ?? '').trim();
  const rawLang = (params.get('lang') ?? '').trim();

  let mode: ParsedAuthActionParams['mode'] = 'missing';
  if (rawMode === 'verifyEmail' || rawMode === 'resetPassword') {
    mode = rawMode;
  } else if (rawMode.length > 0) {
    mode = 'unsupported';
  }

  return {
    mode,
    rawMode,
    oobCode,
    continueUrl: rawContinueUrl || null,
    lang: rawLang || null,
  };
}
