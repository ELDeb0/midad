import type {IncomingMessage, ServerResponse} from 'node:http';

export type ApiRequest = IncomingMessage & {
  query?: Record<string, string | string[] | undefined>;
};

export type ApiResponse = ServerResponse<IncomingMessage>;

export const DEFAULT_ORIGIN = 'https://midad-five-iota.vercel.app';
export const DEFAULT_OG_IMAGE_PATH = '/og-default.png';
export const DEFAULT_TITLE = 'مِداد | القرآن الكريم قراءةً واستماعاً وتفسيراً بدون إعلانات';
export const DEFAULT_DESCRIPTION =
  'اقرأ القرآن الكريم واستمع لتلاوات موثّقة مع التفسير والترجمة وأدوات الحفظ في مصحف رقمي هادئ يعمل دون اتصال، مجاني تماماً وبلا إعلانات أو تتبع.';

const ALLOWED_ORIGINS_HOSTS = new Set<string>([
  'midad-five-iota.vercel.app',
  'midad.app',
  'www.midad.app',
  'ais-dev-d6rdrv746cirofasvxlmuq-707605437279.europe-west1.run.app',
  'ais-pre-d6rdrv746cirofasvxlmuq-707605437279.europe-west1.run.app',
]);

export const SADAQAH_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;

export function isValidSadaqahId(raw: string | null | undefined): raw is string {
  return typeof raw === 'string' && SADAQAH_ID_RE.test(raw);
}

export function escapeHtml(raw: string): string {
  return String(raw)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function stripHtmlAndCollapse(raw: string): string {
  return String(raw)
    .replace(/<[^>]*>/g, ' ')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function truncateText(raw: string, maxChars: number): string {
  const cleaned = stripHtmlAndCollapse(raw);
  if (cleaned.length <= maxChars) return cleaned;
  const slice = cleaned.slice(0, Math.max(1, maxChars - 1));
  const lastSpace = slice.lastIndexOf(' ');
  const cut = lastSpace >= Math.floor(maxChars * 0.65) ? slice.slice(0, lastSpace) : slice;
  return `${cut.trimEnd()}…`;
}

export function toArabicIndicDigits(value: number | string): string {
  const digits = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
  return String(value).replace(/\d/g, (d) => digits[Number(d)] ?? d);
}

export function getQueryParam(req: ApiRequest, key: string): string {
  if (req.query && key in req.query) {
    const val = req.query[key];
    return Array.isArray(val) ? String(val[0] ?? '') : String(val ?? '');
  }
  const rawUrl = req.url ?? '/';
  try {
    const u = new URL(rawUrl, DEFAULT_ORIGIN);
    return u.searchParams.get(key) ?? '';
  } catch {
    return '';
  }
}

export function resolveSafeOrigin(req: ApiRequest): string {
  const envSiteUrl = String(process.env.SITE_URL ?? '').trim();
  if (envSiteUrl) {
    try {
      const parsed = new URL(envSiteUrl);
      if (parsed.protocol === 'https:' && parsed.hostname) {
        return `${parsed.protocol}//${parsed.host}`.replace(/\/+$/, '');
      }
    } catch {
      // Fall through to allowlist / canonical fallback
    }
  }

  const forwardedHostRaw = req.headers['x-forwarded-host'];
  const hostRaw = req.headers.host;
  const candidate = String(
    Array.isArray(forwardedHostRaw)
      ? forwardedHostRaw[0]
      : forwardedHostRaw ?? hostRaw ?? ''
  )
    .split(',')[0]
    .trim()
    .toLowerCase();

  if (candidate) {
    const hostOnly = candidate.split(':')[0] ?? '';
    if (ALLOWED_ORIGINS_HOSTS.has(hostOnly)) {
      return `https://${hostOnly}`;
    }
  }

  return DEFAULT_ORIGIN;
}

export function isSafeHttpsImageUrl(raw: string): boolean {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed || trimmed.length > 2048) return false;
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'https:') return false;
  if (parsed.username || parsed.password) return false;
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) return false;
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === 'metadata.google.internal'
  ) {
    return false;
  }
  // Reject IPv6 loopback / link-local / unique-local / IPv4-mapped literals
  if (host.includes(':')) {
    return false;
  }
  // Reject IPv4 literals (private, loopback, link-local, metadata, or raw IPs)
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(host) || /^0x[0-9a-f]+$/i.test(host) || /^\d+$/.test(host)) {
    return false;
  }
  return true;
}

export function decodeSafePhotoDataUrl(
  raw: string,
  maxBytes = 350 * 1024
): {mime: 'image/jpeg' | 'image/png' | 'image/webp'; buffer: Buffer} | null {
  const trimmed = String(raw ?? '').trim();
  const match = trimmed.match(/^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=\s]+)$/);
  if (!match) return null;
  const rawMime = match[1].toLowerCase();
  const b64 = match[2].replace(/\s+/g, '');
  if (!b64 || b64.length > Math.ceil((maxBytes * 4) / 3) + 64) {
    return null;
  }
  const buffer = Buffer.from(b64, 'base64');
  if (buffer.length < 12 || buffer.length > maxBytes) {
    return null;
  }

  const mime: 'image/jpeg' | 'image/png' | 'image/webp' =
    rawMime === 'image/png'
      ? 'image/png'
      : rawMime === 'image/webp'
        ? 'image/webp'
        : 'image/jpeg';

  // Verify binary magic bytes match declared MIME
  if (mime === 'image/jpeg') {
    if (buffer[0] !== 0xff || buffer[1] !== 0xd8 || buffer[2] !== 0xff) return null;
  } else if (mime === 'image/png') {
    if (
      buffer[0] !== 0x89 ||
      buffer[1] !== 0x50 ||
      buffer[2] !== 0x4e ||
      buffer[3] !== 0x47
    ) {
      return null;
    }
  } else if (mime === 'image/webp') {
    if (
      buffer.subarray(0, 4).toString('ascii') !== 'RIFF' ||
      buffer.subarray(8, 12).toString('ascii') !== 'WEBP'
    ) {
      return null;
    }
  }

  return {mime, buffer};
}

export interface PublicMemorialOgDoc {
  id: string;
  deceasedName: string;
  deceasedGender: 'male' | 'female';
  shortDua: string;
  photoUrl: string;
  photoDataUrl: string;
}

function getStringField(
  fields: Record<string, {stringValue?: unknown}> | undefined,
  key: string
): string {
  const raw = fields?.[key]?.stringValue;
  return typeof raw === 'string' ? raw : '';
}

/**
 * Reads ONLY a single public `sadaqah_public/{id}` document via Firestore REST v1 API.
 * Strictly honors the configured named `databaseId` env var (never touches private collections).
 */
export async function fetchPublicMemorialViaRest(
  id: string,
  timeoutMs = 4000
): Promise<PublicMemorialOgDoc | null> {
  if (!isValidSadaqahId(id)) {
    return null;
  }

  const projectId = String(
    process.env.FIREBASE_PROJECT_ID || process.env.VITE_FIREBASE_PROJECT_ID || ''
  ).trim();
  const databaseId = String(
    process.env.FIREBASE_DATABASE_ID || process.env.VITE_FIREBASE_DATABASE_ID || ''
  ).trim();

  if (!projectId || !databaseId) {
    return null;
  }
  if (!/^[a-zA-Z0-9_-]+$/.test(projectId) || !/^[a-zA-Z0-9_-]+$/.test(databaseId)) {
    return null;
  }

  const endpoint =
    `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}` +
    `/databases/${encodeURIComponent(databaseId)}` +
    `/documents/sadaqah_public/${encodeURIComponent(id)}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(endpoint, {
      method: 'GET',
      headers: {Accept: 'application/json'},
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const json = (await res.json()) as {
      fields?: Record<string, {stringValue?: unknown}>;
    };
    const fields = json?.fields;
    if (!fields) return null;

    const deceasedName = stripHtmlAndCollapse(getStringField(fields, 'deceasedName'));
    if (!deceasedName) return null;

    return {
      id,
      deceasedName,
      deceasedGender:
        getStringField(fields, 'deceasedGender') === 'female' ? 'female' : 'male',
      shortDua: stripHtmlAndCollapse(getStringField(fields, 'shortDua')),
      photoUrl: getStringField(fields, 'photoUrl').trim(),
      photoDataUrl: getStringField(fields, 'photoDataUrl').trim(),
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchUthmaniAyahText(
  surah: number,
  ayah: number,
  timeoutMs = 3500
): Promise<string | null> {
  const meta = getSurahInfo(surah);
  if (!meta || !Number.isInteger(ayah) || ayah < 1 || ayah > meta.ayahCount) {
    return null;
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const url = `https://api.quran.com/api/v4/verses/by_key/${surah}:${ayah}?fields=text_uthmani`;
    const res = await fetch(url, {
      method: 'GET',
      headers: {Accept: 'application/json'},
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const json = (await res.json()) as {verse?: {text_uthmani?: unknown}};
    const text = json?.verse?.text_uthmani;
    return typeof text === 'string' && text.trim() ? stripHtmlAndCollapse(text) : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

// Compact canonical 114-surah lookup: [nameAr, ayahCount] (1-indexed via surah - 1)
const SURAH_NAMES_AND_COUNTS: ReadonlyArray<readonly [string, number]> = [
  ['الفاتحة', 7], ['البقرة', 286], ['آل عمران', 200], ['النساء', 176], ['المائدة', 120],
  ['الأنعام', 165], ['الأعراف', 206], ['الأنفال', 75], ['التوبة', 129], ['يونس', 109],
  ['هود', 123], ['يوسف', 111], ['الرعد', 43], ['إبراهيم', 52], ['الحجر', 99],
  ['النحل', 128], ['الإسراء', 111], ['الكهف', 110], ['مريم', 98], ['طه', 135],
  ['الأنبياء', 112], ['الحج', 78], ['المؤمنون', 118], ['النور', 64], ['الفرقان', 77],
  ['الشعراء', 227], ['النمل', 93], ['القصص', 88], ['العنكبوت', 69], ['الروم', 60],
  ['لقمان', 34], ['السجدة', 30], ['الأحزاب', 73], ['سبأ', 54], ['فاطر', 45],
  ['يس', 83], ['الصافات', 182], ['ص', 88], ['الزمر', 75], ['غافر', 85],
  ['فصلت', 54], ['الشورى', 53], ['الزخرف', 89], ['الدخان', 59], ['الجاثية', 37],
  ['الأحقاف', 35], ['محمد', 38], ['الفتح', 29], ['الحجرات', 18], ['ق', 45],
  ['الذاريات', 60], ['الطور', 49], ['النجم', 62], ['القمر', 55], ['الرحمن', 78],
  ['الواقعة', 96], ['الحديد', 29], ['المجادلة', 22], ['الحشر', 24], ['الممتحنة', 13],
  ['الصف', 14], ['الجمعة', 11], ['المنافقون', 11], ['التغابن', 18], ['الطلاق', 12],
  ['التحريم', 12], ['الملك', 30], ['القلم', 52], ['الحاقة', 52], ['المعارج', 44],
  ['نوح', 28], ['الجن', 28], ['المزمل', 20], ['المدثر', 56], ['القيامة', 40],
  ['الإنسان', 31], ['المرسلات', 50], ['النبأ', 40], ['النازعات', 46], ['عبس', 42],
  ['التكوير', 29], ['الانفطار', 19], ['المطففين', 36], ['الانشقاق', 25], ['البروج', 22],
  ['الطارق', 17], ['الأعلى', 19], ['الغاشية', 26], ['الفجر', 30], ['البلد', 20],
  ['الشمس', 15], ['الليل', 21], ['الضحى', 11], ['الشرح', 8], ['التين', 8],
  ['العلق', 19], ['القدر', 5], ['البينة', 8], ['الزلزلة', 8], ['العاديات', 11],
  ['القارعة', 11], ['التكاثر', 8], ['العصر', 3], ['الهمزة', 9], ['الفيل', 5],
  ['قريش', 4], ['الماعون', 7], ['الكوثر', 3], ['الكافرون', 6], ['النصر', 3],
  ['المسد', 5], ['الإخلاص', 4], ['الفلق', 5], ['الناس', 6],
];

export function getSurahInfo(surah: number): {number: number; nameAr: string; ayahCount: number} | null {
  if (!Number.isInteger(surah) || surah < 1 || surah > 114) return null;
  const entry = SURAH_NAMES_AND_COUNTS[surah - 1];
  if (!entry) return null;
  return {number: surah, nameAr: entry[0], ayahCount: entry[1]};
}
