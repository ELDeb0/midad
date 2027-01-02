import {db} from '../db/schema';
import {
  CURATED_PRAYER_CITIES,
  getMethodOptionById,
  getMethodOptionByKey,
  getRecommendedMethodForCountryCode,
  normalizeArabicLocationText,
} from '../data/prayerCities';
import type {
  PrayerCityOption,
  PrayerLocationCacheRecord,
  PrayerSettings,
  SavedPrayerLocation,
} from '../types';

export interface OpenMeteoGeoResult {
  id: number;
  name: string;
  latitude: number;
  longitude: number;
  country_code?: string;
  country?: string;
  admin1?: string;
  admin2?: string;
  timezone?: string;
  population?: number;
}

export interface TimezoneNowSnapshot {
  dateKey: string; // YYYY-MM-DD in target timezone
  year: number;
  month: number; // 1..12
  day: number; // 1..31
  weekdayIndex: number; // 0=Sun..6=Sat
  hours: number; // 0..23
  minutes: number; // 0..59
  seconds: number; // 0..59
  nowMinutes: number; // hours * 60 + minutes
  nowSeconds: number; // hours * 3600 + minutes * 60 + seconds
  timezone: string;
  usedFallback: boolean;
}

const LOCATION_CACHE_TTL_MS = 14 * 24 * 60 * 60 * 1000;
const SHORT_WEEKDAY_MAP: Readonly<Record<string, number>> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

const GREGORIAN_MONTHS_AR = [
  'يناير',
  'فبراير',
  'مارس',
  'أبريل',
  'مايو',
  'يونيو',
  'يوليو',
  'أغسطس',
  'سبتمبر',
  'أكتوبر',
  'نوفمبر',
  'ديسمبر',
] as const;

export function isValidCoords(lat: number, lng: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

export function isValidIanaTimezone(timezone?: string | null): boolean {
  const tz = String(timezone ?? '').trim();
  if (!tz) return false;
  try {
    new Intl.DateTimeFormat('en-US', {timeZone: tz});
    return true;
  } catch {
    return false;
  }
}

export function resolveCountryNameAr(countryCode?: string, fallbackName?: string): string {
  const iso = String(countryCode ?? '').trim().toUpperCase();
  const curatedMatch = CURATED_PRAYER_CITIES.find((c) => c.countryCode === iso);
  if (curatedMatch) return curatedMatch.countryNameAr;
  if (iso && typeof Intl !== 'undefined' && 'DisplayNames' in Intl) {
    try {
      const dn = new Intl.DisplayNames(['ar'], {type: 'region'});
      const localized = dn.of(iso);
      if (localized && localized !== iso) return localized;
    } catch {
      // Fallback below
    }
  }
  return fallbackName?.trim() || iso || 'دولة أخرى';
}

export function stripArabicAlPrefix(normText: string): string {
  return normText
    .split(' ')
    .map((tok) => (tok.startsWith('ال') && tok.length > 3 ? tok.slice(2) : tok))
    .join(' ');
}

export function matchesNormalizedLocationQuery(
  candidateFields: string[],
  rawQuery: string
): boolean {
  const q = normalizeArabicLocationText(rawQuery);
  if (!q) return true;
  const qNoAl = stripArabicAlPrefix(q);
  const haystack = normalizeArabicLocationText(candidateFields.join(' '));
  const haystackNoAl = stripArabicAlPrefix(haystack);
  return haystack.includes(q) || haystackNoAl.includes(qNoAl);
}

export function haversineDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

export function findNearestSavedLocation(
  lat: number,
  lng: number,
  candidates: readonly SavedPrayerLocation[]
): {location: SavedPrayerLocation; distanceKm: number} | null {
  if (!isValidCoords(lat, lng) || candidates.length === 0) return null;
  let best = candidates[0];
  let bestDist = haversineDistanceKm(lat, lng, best.lat, best.lng);
  for (let i = 1; i < candidates.length; i += 1) {
    const c = candidates[i];
    const dist = haversineDistanceKm(lat, lng, c.lat, c.lng);
    if (dist < bestDist) {
      best = c;
      bestDist = dist;
    }
  }
  return {location: best, distanceKm: bestDist};
}

/**
 * Normalizes any legacy PrayerCityOption or partial location record into the canonical
 * SavedPrayerLocation shape without losing existing IDs, coordinates, or user methods.
 */
export function normalizeSavedPrayerLocation(
  raw: PrayerCityOption | SavedPrayerLocation | null | undefined,
  fallbackAsrSchool: 0 | 1 = 0
): SavedPrayerLocation | null {
  if (!raw || typeof raw !== 'object') return null;
  const lat = Number(raw.lat);
  const lng = Number(raw.lng);
  if (!isValidCoords(lat, lng)) return null;

  const inferredCodeFromId =
    typeof raw.id === 'string' && /^[a-z]{2}-/i.test(raw.id)
      ? raw.id.slice(0, 2).toUpperCase()
      : '';
  const countryCode = String(raw.countryCode || inferredCodeFromId || 'UN')
    .trim()
    .toUpperCase();

  const recommended = getRecommendedMethodForCountryCode(countryCode);
  const methodOption =
    getMethodOptionByKey(raw.calculationMethod) ??
    (Number.isFinite(raw.defaultMethodId) ? getMethodOptionById(raw.defaultMethodId) : recommended);

  const validTz = isValidIanaTimezone(raw.timezone)
    ? String(raw.timezone).trim()
    : Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';

  const cityNameAr =
    raw.cityNameAr?.trim() || raw.cityAr?.trim() || raw.cityEn?.trim() || 'موقع مخصّص';
  const countryNameAr =
    raw.countryNameAr?.trim() ||
    raw.countryAr?.trim() ||
    resolveCountryNameAr(countryCode, raw.countryEn);
  const regionNameAr = raw.regionNameAr?.trim() || cityNameAr || countryNameAr;

  return {
    id: raw.id || `${countryCode.toLowerCase()}-${lat.toFixed(3)}-${lng.toFixed(3)}`,
    countryCode,
    countryNameAr,
    regionNameAr,
    cityNameAr,
    countryAr: raw.countryAr?.trim() || countryNameAr,
    countryEn: raw.countryEn?.trim() || countryCode,
    cityAr: raw.cityAr?.trim() || cityNameAr,
    cityEn: raw.cityEn?.trim() || cityNameAr,
    lat,
    lng,
    timezone: validTz,
    defaultMethodId: methodOption.id,
    calculationMethod: methodOption.key,
    madhab: raw.madhab ?? (fallbackAsrSchool === 1 ? 'hanafi' : 'shafi'),
    source: raw.source ?? (String(raw.id).startsWith('geo') || String(raw.id).startsWith('gps') ? 'gps' : 'manual'),
    updatedAt: typeof raw.updatedAt === 'number' && raw.updatedAt > 0 ? raw.updatedAt : Date.now(),
  };
}

export function migrateLegacyPrayerSettings(
  parsed: (Partial<Omit<PrayerSettings, 'location'>> & {location?: PrayerCityOption | SavedPrayerLocation | null}) | null | undefined,
  defaults: PrayerSettings
): PrayerSettings {
  if (!parsed || typeof parsed !== 'object') return {...defaults};
  const asrSchool: 0 | 1 = parsed.asrSchool === 1 || parsed.madhab === 'hanafi' ? 1 : 0;
  const location = normalizeSavedPrayerLocation(parsed.location, asrSchool);
  const methodId = Number.isFinite(parsed.methodId)
    ? Number(parsed.methodId)
    : location?.defaultMethodId ?? defaults.methodId;
  const methodOpt = getMethodOptionById(methodId);

  return {
    ...defaults,
    ...parsed,
    location,
    methodId: methodOpt.id,
    calculationMethod: parsed.calculationMethod || methodOpt.key,
    asrSchool,
    madhab: asrSchool === 1 ? 'hanafi' : 'shafi',
    minuteOffsets: {
      ...defaults.minuteOffsets,
      ...(parsed.minuteOffsets ?? {}),
    },
  };
}

/**
 * Resolves exact local wall-clock time and Gregorian date parts in any valid IANA timezone.
 * Falls back cleanly to local system timezone if timezone is empty or unsupported.
 */
export function resolveLocationInTimezoneNow(
  timezone?: string | null,
  nowDate: Date = new Date()
): TimezoneNowSnapshot {
  const tzCandidate = String(timezone ?? '').trim();
  const canUseTz = isValidIanaTimezone(tzCandidate);
  const resolvedTz = canUseTz
    ? tzCandidate
    : Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';

  try {
    const fmt = new Intl.DateTimeFormat('en-US', {
      timeZone: resolvedTz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      weekday: 'short',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
      hourCycle: 'h23',
    });
    const parts = fmt.formatToParts(nowDate);
    const map: Record<string, string> = {};
    for (const p of parts) {
      if (p.type !== 'literal') map[p.type] = p.value;
    }

    const year = Number(map.year) || nowDate.getFullYear();
    const month = Number(map.month) || nowDate.getMonth() + 1;
    const day = Number(map.day) || nowDate.getDate();
    const rawHour = Number(map.hour);
    const hours = Number.isFinite(rawHour) ? (rawHour === 24 ? 0 : rawHour) : nowDate.getHours();
    const minutes = Number.isFinite(Number(map.minute)) ? Number(map.minute) : nowDate.getMinutes();
    const seconds = Number.isFinite(Number(map.second)) ? Number(map.second) : nowDate.getSeconds();
    const weekdayIndex = SHORT_WEEKDAY_MAP[map.weekday] ?? nowDate.getDay();

    return {
      dateKey: `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
      year,
      month,
      day,
      weekdayIndex,
      hours,
      minutes,
      seconds,
      nowMinutes: hours * 60 + minutes,
      nowSeconds: hours * 3600 + minutes * 60 + seconds,
      timezone: resolvedTz,
      usedFallback: !canUseTz,
    };
  } catch {
    const year = nowDate.getFullYear();
    const month = nowDate.getMonth() + 1;
    const day = nowDate.getDate();
    const hours = nowDate.getHours();
    const minutes = nowDate.getMinutes();
    const seconds = nowDate.getSeconds();
    return {
      dateKey: `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
      year,
      month,
      day,
      weekdayIndex: nowDate.getDay(),
      hours,
      minutes,
      seconds,
      nowMinutes: hours * 60 + minutes,
      nowSeconds: hours * 3600 + minutes * 60 + seconds,
      timezone: 'local',
      usedFallback: true,
    };
  }
}

export function formatGregorianLabelArFromDateKey(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  if (!y || !m || !d) return dateKey;
  return `${d} ${GREGORIAN_MONTHS_AR[m - 1] ?? ''} ${y}`;
}

export function addDaysToTimezoneDateKey(
  timezone: string | null | undefined,
  deltaDays: number,
  nowDate: Date = new Date()
): {dateKey: string; year: number; month: number} {
  const snap = resolveLocationInTimezoneNow(timezone, nowDate);
  const utc = new Date(Date.UTC(snap.year, snap.month - 1, snap.day + deltaDays));
  const y = utc.getUTCFullYear();
  const m = utc.getUTCMonth() + 1;
  const d = utc.getUTCDate();
  return {
    dateKey: `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
    year: y,
    month: m,
  };
}

function makeLocationCacheKey(countryCode: string | undefined, query: string): string {
  const scope = countryCode ? countryCode.trim().toUpperCase() : 'GLOBAL';
  return `${scope}:${normalizeArabicLocationText(query)}`;
}

export function mapOpenMeteoResultToSavedLocation(
  item: OpenMeteoGeoResult,
  source: 'search' | 'manual' = 'search'
): SavedPrayerLocation | null {
  if (!isValidCoords(item.latitude, item.longitude)) return null;
  const countryCode = String(item.country_code ?? '').trim().toUpperCase() || 'UN';
  const recMethod = getRecommendedMethodForCountryCode(countryCode);
  const countryNameAr = resolveCountryNameAr(countryCode, item.country);
  const regionNameAr = item.admin1?.trim() || item.admin2?.trim() || countryNameAr;
  const cityNameAr = item.name?.trim() || regionNameAr;
  const tz = isValidIanaTimezone(item.timezone) ? String(item.timezone).trim() : 'UTC';

  return {
    id: `om:${item.id}`,
    countryCode,
    countryNameAr,
    regionNameAr,
    cityNameAr,
    countryAr: countryNameAr,
    countryEn: countryCode,
    cityAr: cityNameAr,
    cityEn: item.name?.trim() || cityNameAr,
    lat: Number(item.latitude.toFixed(4)),
    lng: Number(item.longitude.toFixed(4)),
    timezone: tz,
    defaultMethodId: recMethod.id,
    calculationMethod: recMethod.key,
    source,
    updatedAt: Date.now(),
  };
}

export async function searchOpenMeteoLocations(opts: {
  query: string;
  countryCode?: string;
  count?: number;
  signal?: AbortSignal;
}): Promise<{items: SavedPrayerLocation[]; fromCache: boolean; offline: boolean}> {
  const cleanQuery = opts.query.trim();
  if (cleanQuery.length < 2) {
    return {items: [], fromCache: false, offline: false};
  }

  const cacheId = makeLocationCacheKey(opts.countryCode, cleanQuery);
  const now = Date.now();

  try {
    const cached = await db.prayerLocationCache.get(cacheId);
    if (cached && now - cached.updatedAt < LOCATION_CACHE_TTL_MS && cached.items.length > 0) {
      return {
        items: cached.items,
        fromCache: true,
        offline: typeof navigator !== 'undefined' && navigator.onLine === false,
      };
    }
  } catch {
    // Ignore IDB unavailable errors
  }

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return {items: [], fromCache: false, offline: true};
  }

  const params = new URLSearchParams({
    name: cleanQuery,
    language: 'ar',
    count: String(opts.count ?? 15),
    format: 'json',
  });
  if (opts.countryCode) {
    params.set('countryCode', opts.countryCode.trim().toUpperCase());
  }

  try {
    const res = await fetch(`https://geocoding-api.open-meteo.com/v1/search?${params.toString()}`, {
      signal: opts.signal,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = (await res.json()) as {results?: OpenMeteoGeoResult[]};
    const seen = new Set<string>();
    const mapped: SavedPrayerLocation[] = [];

    for (const raw of json.results ?? []) {
      const loc = mapOpenMeteoResultToSavedLocation(raw, 'search');
      if (!loc) continue;
      const dedupeKey = `${loc.countryCode}:${normalizeArabicLocationText(loc.cityNameAr)}:${normalizeArabicLocationText(loc.regionNameAr)}`;
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);
      mapped.push(loc);
    }

    if (mapped.length > 0) {
      const record: PrayerLocationCacheRecord = {
        id: cacheId,
        countryCode: opts.countryCode?.trim().toUpperCase() || 'GLOBAL',
        query: cleanQuery,
        items: mapped,
        updatedAt: now,
      };
      try {
        await db.prayerLocationCache.put(record);
      } catch {
        // Ignore IDB quota errors
      }
    }

    return {items: mapped, fromCache: false, offline: false};
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    try {
      const fallback = await db.prayerLocationCache.get(cacheId);
      if (fallback) {
        return {items: fallback.items, fromCache: true, offline: true};
      }
    } catch {
      // Ignore
    }
    return {items: [], fromCache: false, offline: true};
  }
}

export async function listCachedLocationsForCountry(
  countryCode: string
): Promise<SavedPrayerLocation[]> {
  const iso = countryCode.trim().toUpperCase();
  if (!iso) return [];
  try {
    const rows = await db.prayerLocationCache.where('countryCode').equals(iso).toArray();
    const seen = new Set<string>();
    const out: SavedPrayerLocation[] = [];
    for (const row of rows) {
      for (const item of row.items) {
        if (!seen.has(item.id)) {
          seen.add(item.id);
          out.push(item);
        }
      }
    }
    return out;
  } catch {
    return [];
  }
}

export type GeolocationErrorReason =
  | 'INSECURE_CONTEXT'
  | 'UNSUPPORTED'
  | 'PERMISSION_DENIED'
  | 'POSITION_UNAVAILABLE'
  | 'TIMEOUT';

export class MidadGeolocationError extends Error {
  reason: GeolocationErrorReason;
  messageAr: string;

  constructor(reason: GeolocationErrorReason, messageAr: string) {
    super(messageAr);
    this.reason = reason;
    this.messageAr = messageAr;
  }
}

function getCurrentPositionPromise(
  options: PositionOptions
): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(resolve, reject, options);
  });
}

function mapGeoError(err: unknown): MidadGeolocationError {
  const code = (err as {code?: number} | null)?.code;
  if (code === 1) {
    return new MidadGeolocationError(
      'PERMISSION_DENIED',
      'تم رفض إذن الموقع من المتصفح — يمكنك اختيار دولتك ومدينتك يدوياً أو تفعيل الإذن من إعدادات المتصفح.'
    );
  }
  if (code === 3) {
    return new MidadGeolocationError(
      'TIMEOUT',
      'استغرق تحديد الموقع وقتاً طويلاً — جرّب التحسين أو اختر مدينتك من القائمة.'
    );
  }
  return new MidadGeolocationError(
    'POSITION_UNAVAILABLE',
    'تعذّر التقاط موقع جهازك حالياً — يمكنك اختيار دولتك ومدينتك يدوياً.'
  );
}

/**
 * Two-stage geolocation request:
 * Stage 1 uses fast network/cell location (`enableHighAccuracy: false`, `maximumAge: 5m`)
 * Stage 2 retries with GPS (`enableHighAccuracy: true`) if Stage 1 fails or high accuracy is explicitly requested.
 */
export async function requestCurrentPositionTwoStage(
  preferHighAccuracy = false
): Promise<{lat: number; lng: number; accuracyMeters: number | null}> {
  if (typeof window !== 'undefined' && window.isSecureContext === false) {
    throw new MidadGeolocationError(
      'INSECURE_CONTEXT',
      'تحديد الموقع التلقائي يتطلب اتصالاً آمناً (HTTPS).'
    );
  }
  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    throw new MidadGeolocationError(
      'UNSUPPORTED',
      'تحديد الموقع غير مدعوم في هذا المتصفح.'
    );
  }

  if (navigator.permissions?.query) {
    try {
      const perm = await navigator.permissions.query({name: 'geolocation'});
      if (perm.state === 'denied') {
        throw new MidadGeolocationError(
          'PERMISSION_DENIED',
          'إذن الموقع محظور في إعدادات المتصفح — يمكنك اختيار دولتك ومدينتك يدوياً بسهولة.'
        );
      }
    } catch (e) {
      if (e instanceof MidadGeolocationError) throw e;
    }
  }

  if (!preferHighAccuracy) {
    try {
      const pos = await getCurrentPositionPromise({
        enableHighAccuracy: false,
        timeout: 10_000,
        maximumAge: 300_000,
      });
      return {
        lat: pos.coords.latitude,
        lng: pos.coords.longitude,
        accuracyMeters: Number.isFinite(pos.coords.accuracy) ? pos.coords.accuracy : null,
      };
    } catch (err) {
      const mapped = mapGeoError(err);
      if (mapped.reason === 'PERMISSION_DENIED') {
        throw mapped;
      }
      // Fall through to Stage 2 GPS retry
    }
  }

  try {
    const pos = await getCurrentPositionPromise({
      enableHighAccuracy: true,
      timeout: 12_000,
      maximumAge: 0,
    });
    return {
      lat: pos.coords.latitude,
      lng: pos.coords.longitude,
      accuracyMeters: Number.isFinite(pos.coords.accuracy) ? pos.coords.accuracy : null,
    };
  } catch (err) {
    throw mapGeoError(err);
  }
}

interface BigDataCloudResponse {
  countryCode?: string;
  countryName?: string;
  principalSubdivision?: string;
  city?: string;
  locality?: string;
  localityInfo?: {
    informative?: Array<{name?: string; description?: string}>;
  };
}

interface NominatimReverseResponse {
  name?: string;
  address?: {
    city?: string;
    town?: string;
    village?: string;
    municipality?: string;
    state?: string;
    governorate?: string;
    province?: string;
    region?: string;
    country?: string;
    country_code?: string;
  };
}

/**
 * Resolves GPS (lat, lng) to Arabic city/region/country/timezone metadata while
 * ALWAYS preserving the exact user GPS coordinates (never snapping to a city center).
 */
export async function resolveGpsCoordinatesToLocation(
  rawLat: number,
  rawLng: number,
  fallbackCandidates: readonly SavedPrayerLocation[]
): Promise<{location: SavedPrayerLocation; reverseGeocoded: boolean}> {
  const exactLat = Number(rawLat.toFixed(5));
  const exactLng = Number(rawLng.toFixed(5));
  const nearest = findNearestSavedLocation(exactLat, exactLng, fallbackCandidates);
  const browserTz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';

  const baselineCountryCode =
    nearest && nearest.distanceKm <= 650 ? nearest.location.countryCode : 'UN';
  const baselineMethod = getRecommendedMethodForCountryCode(baselineCountryCode);

  let countryCode = baselineCountryCode;
  let countryNameAr = nearest && nearest.distanceKm <= 650 ? nearest.location.countryNameAr : 'موقعي الحالي';
  let regionNameAr = nearest && nearest.distanceKm <= 250 ? nearest.location.regionNameAr : 'إحداثيات GPS';
  let cityNameAr = nearest && nearest.distanceKm <= 80 ? nearest.location.cityNameAr : 'موقعي الحالي';
  let timezone =
    nearest && nearest.distanceKm <= 650 && isValidIanaTimezone(nearest.location.timezone)
      ? nearest.location.timezone
      : isValidIanaTimezone(browserTz)
        ? browserTz
        : 'UTC';
  let reverseGeocoded = false;

  const isOnline = typeof navigator === 'undefined' || navigator.onLine !== false;
  if (isOnline) {
    // Attempt 1: BigDataCloud client reverse geocode (4s abort timeout)
    try {
      const ctrl = new AbortController();
      const timer = window.setTimeout(() => ctrl.abort(), 4000);
      try {
        const bdcUrl = `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${encodeURIComponent(
          String(exactLat)
        )}&longitude=${encodeURIComponent(String(exactLng))}&localityLanguage=ar`;
        const res = await fetch(bdcUrl, {signal: ctrl.signal});
        if (res.ok) {
          const data = (await res.json()) as BigDataCloudResponse;
          if (data.countryCode) {
            countryCode = data.countryCode.toUpperCase();
            countryNameAr = resolveCountryNameAr(countryCode, data.countryName);
            regionNameAr = data.principalSubdivision?.trim() || countryNameAr;
            cityNameAr = data.city?.trim() || data.locality?.trim() || regionNameAr;
            const tzInfo = data.localityInfo?.informative?.find(
              (inf) => inf.description === 'time zone' && inf.name && isValidIanaTimezone(inf.name)
            );
            if (tzInfo?.name) {
              timezone = tzInfo.name;
            }
            reverseGeocoded = true;
          }
        }
      } finally {
        window.clearTimeout(timer);
      }
    } catch {
      // Fall through to Attempt 2
    }

    // Attempt 2: Nominatim reverse geocode fallback if BigDataCloud did not succeed
    if (!reverseGeocoded) {
      try {
        const ctrl = new AbortController();
        const timer = window.setTimeout(() => ctrl.abort(), 4000);
        try {
          const nomUrl = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(
            String(exactLat)
          )}&lon=${encodeURIComponent(String(exactLng))}&accept-language=ar&zoom=10`;
          const res = await fetch(nomUrl, {signal: ctrl.signal});
          if (res.ok) {
            const data = (await res.json()) as NominatimReverseResponse;
            const addr = data.address;
            if (addr?.country_code) {
              countryCode = addr.country_code.toUpperCase();
              countryNameAr = resolveCountryNameAr(countryCode, addr.country);
              regionNameAr =
                addr.governorate?.trim() ||
                addr.state?.trim() ||
                addr.province?.trim() ||
                addr.region?.trim() ||
                countryNameAr;
              cityNameAr =
                addr.city?.trim() ||
                addr.town?.trim() ||
                addr.village?.trim() ||
                addr.municipality?.trim() ||
                data.name?.trim() ||
                regionNameAr;
              reverseGeocoded = true;
            }
          }
        } finally {
          window.clearTimeout(timer);
        }
      } catch {
        // Offline / rate-limit safe fallback uses Haversine baseline
      }
    }
  }

  // Update timezone from matched country if browser timezone differs & reverse-geocoded country has a known timezone
  if (reverseGeocoded && countryCode !== baselineCountryCode) {
    const countryMatchTz = fallbackCandidates.find((c) => c.countryCode === countryCode)?.timezone;
    if (countryMatchTz && isValidIanaTimezone(countryMatchTz)) {
      timezone = countryMatchTz;
    }
  }
  if (!isValidIanaTimezone(timezone)) {
    timezone = isValidIanaTimezone(browserTz) ? browserTz : 'UTC';
  }
  const matchedMethod = countryCode !== 'UN' ? getRecommendedMethodForCountryCode(countryCode) : baselineMethod;

  const location: SavedPrayerLocation = {
    id: `gps:${exactLat.toFixed(4)}:${exactLng.toFixed(4)}`,
    countryCode,
    countryNameAr,
    regionNameAr,
    cityNameAr,
    countryAr: countryNameAr,
    countryEn: countryCode,
    cityAr: cityNameAr,
    cityEn: `${exactLat.toFixed(4)}, ${exactLng.toFixed(4)}`,
    lat: exactLat,
    lng: exactLng,
    timezone,
    defaultMethodId: matchedMethod.id,
    calculationMethod: matchedMethod.key,
    source: 'gps',
    updatedAt: Date.now(),
  };

  return {location, reverseGeocoded};
}
