import type {SavedPrayerLocation} from '../types';

export interface PrayerMethodOption {
  id: number;
  key: string;
  labelAr: string;
}

/** AlAdhan official calculation methods used across Arab & global regions */
export const PRAYER_CALC_METHODS: readonly PrayerMethodOption[] = [
  {id: 5, key: 'egypt', labelAr: 'الهيئة المصرية العامة للمساحة'},
  {id: 4, key: 'makkah', labelAr: 'أم القرى — مكة المكرمة'},
  {id: 3, key: 'mwl', labelAr: 'رابطة العالم الإسلامي'},
  {id: 16, key: 'dubai', labelAr: 'دائرة الشؤون الإسلامية بدبي (الإمارات)'},
  {id: 9, key: 'kuwait', labelAr: 'الكويت'},
  {id: 10, key: 'qatar', labelAr: 'قطر'},
  {id: 23, key: 'jordan', labelAr: 'وزارة الأوقاف والشؤون والمقدسات الإسلامية (الأردن)'},
  {id: 21, key: 'morocco', labelAr: 'وزارة الأوقاف والشؤون الإسلامية (المغرب)'},
  {id: 19, key: 'algeria', labelAr: 'وزارة الشؤون الدينية والأوقاف (الجزائر)'},
  {id: 18, key: 'tunisia', labelAr: 'الجمهورية التونسية'},
  {id: 13, key: 'turkey', labelAr: 'رئاسة الشؤون الدينية التركية (ديانت)'},
  {id: 12, key: 'france', labelAr: 'اتحاد المنظمات الإسلامية في فرنسا'},
  {id: 14, key: 'russia', labelAr: 'الإدارة الدينية لمسلمي روسيا'},
  {id: 2, key: 'isna', labelAr: 'الجمعية الإسلامية لأمريكا الشمالية (ISNA)'},
  {id: 1, key: 'karachi', labelAr: 'جامعة العلوم الإسلامية بكراتشي'},
  {id: 11, key: 'singapore', labelAr: 'المجلس الإسلامي السنغافوري (MUIS)'},
  {id: 17, key: 'jakim', labelAr: 'إدارة التنمية الإسلامية الماليزية (JAKIM)'},
  {id: 20, key: 'kemenag', labelAr: 'وزارة الشؤون الدينية الإندونيسية (Kemenag)'},
];

const COUNTRY_CODE_TO_METHOD_ID: Readonly<Record<string, number>> = {
  EG: 5,
  LY: 5,
  SD: 5,
  SS: 5,
  PS: 5,
  SY: 5,
  LB: 5,
  IQ: 3,
  SA: 4,
  OM: 4,
  BH: 4,
  YE: 4,
  AE: 16,
  KW: 9,
  QA: 10,
  JO: 23,
  MA: 21,
  DZ: 19,
  TN: 18,
  TR: 13,
  FR: 12,
  RU: 14,
  US: 2,
  CA: 2,
  PK: 1,
  IN: 1,
  BD: 1,
  AF: 1,
  SG: 11,
  MY: 17,
  BN: 17,
  ID: 20,
};

export function getMethodOptionById(methodId: number): PrayerMethodOption {
  return PRAYER_CALC_METHODS.find((m) => m.id === methodId) ?? PRAYER_CALC_METHODS[2]; // MWL fallback
}

export function getMethodOptionByKey(key?: string): PrayerMethodOption | undefined {
  if (!key) return undefined;
  return PRAYER_CALC_METHODS.find((m) => m.key === key);
}

export function getRecommendedMethodForCountryCode(countryCode?: string): PrayerMethodOption {
  const iso = String(countryCode ?? '').trim().toUpperCase();
  const id = COUNTRY_CODE_TO_METHOD_ID[iso] ?? 3; // Muslim World League global default
  return getMethodOptionById(id);
}

export function getRecommendedMethodForCountry(countryEnOrCode: string): number {
  const trimmed = countryEnOrCode.trim();
  if (trimmed.length === 2) {
    return getRecommendedMethodForCountryCode(trimmed).id;
  }
  const c = trimmed.toLowerCase();
  if (c.includes('egypt')) return 5;
  if (c.includes('saudi') || c.includes('oman') || c.includes('bahrain') || c.includes('yemen')) return 4;
  if (c.includes('uae') || c.includes('emirates')) return 16;
  if (c.includes('kuwait')) return 9;
  if (c.includes('qatar')) return 10;
  if (c.includes('jordan')) return 23;
  if (c.includes('morocco')) return 21;
  if (c.includes('algeria')) return 19;
  if (c.includes('tunisia')) return 18;
  if (c.includes('turkey') || c.includes('türkiye')) return 13;
  if (c.includes('france')) return 12;
  if (c.includes('russia')) return 14;
  if (c.includes('usa') || c.includes('united states') || c.includes('canada')) return 2;
  if (c.includes('pakistan') || c.includes('india') || c.includes('bangladesh') || c.includes('afghanistan')) return 1;
  if (c.includes('singapore')) return 11;
  if (c.includes('malaysia')) return 17;
  if (c.includes('indonesia')) return 20;
  return 3;
}

export function normalizeArabicLocationText(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[\u064B-\u065F\u0670\u06D6-\u06ED]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/[ىي]/g, 'ي')
    .replace(/\s+/g, ' ');
}

function makeCurated(
  id: string,
  countryCode: string,
  countryAr: string,
  countryEn: string,
  regionNameAr: string,
  cityAr: string,
  cityEn: string,
  lat: number,
  lng: number,
  timezone: string,
  defaultMethodId: number
): SavedPrayerLocation {
  const method = getMethodOptionById(defaultMethodId);
  return {
    id,
    countryCode,
    countryNameAr: countryAr,
    regionNameAr,
    cityNameAr: cityAr,
    countryAr,
    countryEn,
    cityAr,
    cityEn,
    lat,
    lng,
    timezone,
    defaultMethodId: method.id,
    calculationMethod: method.key,
    source: 'manual',
    updatedAt: 0,
  };
}

/** Fast quick-pick cities kept lean for initial setup (worldwide catalog loads lazily on demand) */
export const CURATED_PRAYER_CITIES: readonly SavedPrayerLocation[] = [
  makeCurated('eg-cairo', 'EG', 'مصر', 'Egypt', 'القاهرة', 'القاهرة', 'Cairo', 30.0444, 31.2357, 'Africa/Cairo', 5),
  makeCurated('eg-alex', 'EG', 'مصر', 'Egypt', 'الإسكندرية', 'الإسكندرية', 'Alexandria', 31.2001, 29.9187, 'Africa/Cairo', 5),
  makeCurated('eg-giza', 'EG', 'مصر', 'Egypt', 'الجيزة', 'الجيزة', 'Giza', 30.0131, 31.2089, 'Africa/Cairo', 5),
  makeCurated('eg-kafr-el-sheikh', 'EG', 'مصر', 'Egypt', 'كفر الشيخ', 'كفر الشيخ', 'Kafr El-Sheikh', 31.1117, 30.9399, 'Africa/Cairo', 5),
  makeCurated('sa-makkah', 'SA', 'السعودية', 'Saudi Arabia', 'مكة المكرمة', 'مكة المكرمة', 'Makkah', 21.3891, 39.8579, 'Asia/Riyadh', 4),
  makeCurated('sa-madinah', 'SA', 'السعودية', 'Saudi Arabia', 'المدينة المنورة', 'المدينة المنورة', 'Madinah', 24.5247, 39.5692, 'Asia/Riyadh', 4),
  makeCurated('sa-riyadh', 'SA', 'السعودية', 'Saudi Arabia', 'الرياض', 'الرياض', 'Riyadh', 24.7136, 46.6753, 'Asia/Riyadh', 4),
  makeCurated('sa-jeddah', 'SA', 'السعودية', 'Saudi Arabia', 'مكة المكرمة', 'جدة', 'Jeddah', 21.4858, 39.1925, 'Asia/Riyadh', 4),
  makeCurated('ae-dubai', 'AE', 'الإمارات', 'UAE', 'دبي', 'دبي', 'Dubai', 25.2048, 55.2708, 'Asia/Dubai', 16),
  makeCurated('ae-abudhabi', 'AE', 'الإمارات', 'UAE', 'أبوظبي', 'أبوظبي', 'Abu Dhabi', 24.4539, 54.3773, 'Asia/Dubai', 16),
  makeCurated('kw-kuwait', 'KW', 'الكويت', 'Kuwait', 'العاصمة', 'مدينة الكويت', 'Kuwait City', 29.3759, 47.9774, 'Asia/Kuwait', 9),
  makeCurated('qa-doha', 'QA', 'قطر', 'Qatar', 'الدوحة', 'الدوحة', 'Doha', 25.2854, 51.531, 'Asia/Qatar', 10),
  makeCurated('jo-amman', 'JO', 'الأردن', 'Jordan', 'العاصمة', 'عمّان', 'Amman', 31.9454, 35.9284, 'Asia/Amman', 23),
  makeCurated('ps-jerusalem', 'PS', 'فلسطين', 'Palestine', 'القدس', 'القدس', 'Jerusalem', 31.7683, 35.2137, 'Asia/Jerusalem', 5),
  makeCurated('gb-london', 'GB', 'المملكة المتحدة', 'United Kingdom', 'لندن الكبرى', 'لندن', 'London', 51.5072, -0.1276, 'Europe/London', 3),
  makeCurated('us-ny', 'US', 'الولايات المتحدة', 'United States', 'نيويورك', 'نيويورك', 'New York', 40.7128, -74.006, 'America/New_York', 2),
  makeCurated('tr-istanbul', 'TR', 'تركيا', 'Turkey', 'إسطنبول', 'إسطنبول', 'Istanbul', 41.0082, 28.9784, 'Europe/Istanbul', 13),
  makeCurated('jp-tokyo', 'JP', 'اليابان', 'Japan', 'طوكيو', 'طوكيو', 'Tokyo', 35.6762, 139.6503, 'Asia/Tokyo', 3),
];

export function filterPrayerCities(query: string): SavedPrayerLocation[] {
  const q = normalizeArabicLocationText(query);
  if (!q) return [...CURATED_PRAYER_CITIES];
  return CURATED_PRAYER_CITIES.filter((c) => {
    const ar = normalizeArabicLocationText(`${c.cityNameAr} ${c.regionNameAr} ${c.countryNameAr}`);
    return (
      ar.includes(q) ||
      c.cityEn.toLowerCase().includes(q) ||
      c.countryEn.toLowerCase().includes(q)
    );
  });
}
