// Site Configuration — single source of truth for canonical URLs & attribution.
export const SITE_URL: string = (() => {
  const envUrl =
    typeof import.meta !== 'undefined' && import.meta.env?.VITE_SITE_URL
      ? String(import.meta.env.VITE_SITE_URL).trim()
      : '';
  if (envUrl && /^https?:\/\//i.test(envUrl) && !/localhost|127\.0\.0\.1/i.test(envUrl)) {
    return envUrl.replace(/\/+$/, '');
  }
  return 'https://midad.app';
})();

export const SITE_NAME_AR = 'مِداد';
export const SITE_NAME_FULL = 'مِداد | Midad';
export const SITE_TAGLINE_AR = 'القرآن الكريم — قراءة واستماع وتفسير بلا إعلانات';
export const CREATOR_NAME_AR = 'عمر سامح السعيد';
export const CREATOR_NAME_EN = 'Omar Sameh';
export const CREATOR_INSTAGRAM_URL = 'https://www.instagram.com/omar_samehh._/';
