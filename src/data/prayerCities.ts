import type {PrayerCityOption} from '../types';

export interface PrayerMethodOption {
  id: number;
  labelAr: string;
}

/** AlAdhan calculation methods used across Arab & global regions */
export const PRAYER_CALC_METHODS: readonly PrayerMethodOption[] = [
  {id: 5, labelAr: 'الهيئة المصرية العامة للمساحة'},
  {id: 4, labelAr: 'أم القرى — مكة المكرمة'},
  {id: 3, labelAr: 'رابطة العالم الإسلامي'},
  {id: 2, labelAr: 'الجمعية الإسلامية لأمريكا الشمالية (ISNA)'},
  {id: 1, labelAr: 'جامعة العلوم الإسلامية بكراتشي'},
  {id: 13, labelAr: 'رئاسة الشؤون الدينية التركية'},
  {id: 16, labelAr: 'دائرة الشؤون الإسلامية بدبي'},
  {id: 10, labelAr: 'قطر'},
  {id: 9, labelAr: 'الكويت'},
];

export const CURATED_PRAYER_CITIES: readonly PrayerCityOption[] = [
  // مصر
  {id: 'eg-cairo', countryAr: 'مصر', countryEn: 'Egypt', cityAr: 'القاهرة', cityEn: 'Cairo', lat: 30.0444, lng: 31.2357, timezone: 'Africa/Cairo', defaultMethodId: 5},
  {id: 'eg-alex', countryAr: 'مصر', countryEn: 'Egypt', cityAr: 'الإسكندرية', cityEn: 'Alexandria', lat: 31.2001, lng: 29.9187, timezone: 'Africa/Cairo', defaultMethodId: 5},
  {id: 'eg-giza', countryAr: 'مصر', countryEn: 'Egypt', cityAr: 'الجيزة', cityEn: 'Giza', lat: 30.0131, lng: 31.2089, timezone: 'Africa/Cairo', defaultMethodId: 5},
  {id: 'eg-mansoura', countryAr: 'مصر', countryEn: 'Egypt', cityAr: 'المنصورة', cityEn: 'Mansoura', lat: 31.0409, lng: 31.3785, timezone: 'Africa/Cairo', defaultMethodId: 5},
  {id: 'eg-tanta', countryAr: 'مصر', countryEn: 'Egypt', cityAr: 'طنطا', cityEn: 'Tanta', lat: 30.7865, lng: 31.0004, timezone: 'Africa/Cairo', defaultMethodId: 5},
  {id: 'eg-asyut', countryAr: 'مصر', countryEn: 'Egypt', cityAr: 'أسيوط', cityEn: 'Asyut', lat: 27.1809, lng: 31.1837, timezone: 'Africa/Cairo', defaultMethodId: 5},
  {id: 'eg-luxor', countryAr: 'مصر', countryEn: 'Egypt', cityAr: 'الأقصر', cityEn: 'Luxor', lat: 25.6872, lng: 32.6396, timezone: 'Africa/Cairo', defaultMethodId: 5},
  // السعودية
  {id: 'sa-makkah', countryAr: 'السعودية', countryEn: 'Saudi Arabia', cityAr: 'مكة المكرمة', cityEn: 'Makkah', lat: 21.3891, lng: 39.8579, timezone: 'Asia/Riyadh', defaultMethodId: 4},
  {id: 'sa-madinah', countryAr: 'السعودية', countryEn: 'Saudi Arabia', cityAr: 'المدينة المنورة', cityEn: 'Madinah', lat: 24.5247, lng: 39.5692, timezone: 'Asia/Riyadh', defaultMethodId: 4},
  {id: 'sa-riyadh', countryAr: 'السعودية', countryEn: 'Saudi Arabia', cityAr: 'الرياض', cityEn: 'Riyadh', lat: 24.7136, lng: 46.6753, timezone: 'Asia/Riyadh', defaultMethodId: 4},
  {id: 'sa-jeddah', countryAr: 'السعودية', countryEn: 'Saudi Arabia', cityAr: 'جدة', cityEn: 'Jeddah', lat: 21.4858, lng: 39.1925, timezone: 'Asia/Riyadh', defaultMethodId: 4},
  {id: 'sa-dammam', countryAr: 'السعودية', countryEn: 'Saudi Arabia', cityAr: 'الدمام', cityEn: 'Dammam', lat: 26.4207, lng: 50.0888, timezone: 'Asia/Riyadh', defaultMethodId: 4},
  // الخليج والشام والعراق
  {id: 'ae-dubai', countryAr: 'الإمارات', countryEn: 'UAE', cityAr: 'دبي', cityEn: 'Dubai', lat: 25.2048, lng: 55.2708, timezone: 'Asia/Dubai', defaultMethodId: 16},
  {id: 'ae-abudhabi', countryAr: 'الإمارات', countryEn: 'UAE', cityAr: 'أبوظبي', cityEn: 'Abu Dhabi', lat: 24.4539, lng: 54.3773, timezone: 'Asia/Dubai', defaultMethodId: 16},
  {id: 'kw-kuwait', countryAr: 'الكويت', countryEn: 'Kuwait', cityAr: 'الكويت', cityEn: 'Kuwait City', lat: 29.3759, lng: 47.9774, timezone: 'Asia/Kuwait', defaultMethodId: 9},
  {id: 'qa-doha', countryAr: 'قطر', countryEn: 'Qatar', cityAr: 'الدوحة', cityEn: 'Doha', lat: 25.2854, lng: 51.531, timezone: 'Asia/Qatar', defaultMethodId: 10},
  {id: 'jo-amman', countryAr: 'الأردن', countryEn: 'Jordan', cityAr: 'عمّان', cityEn: 'Amman', lat: 31.9454, lng: 35.9284, timezone: 'Asia/Amman', defaultMethodId: 3},
  {id: 'ps-jerusalem', countryAr: 'فلسطين', countryEn: 'Palestine', cityAr: 'القدس', cityEn: 'Jerusalem', lat: 31.7683, lng: 35.2137, timezone: 'Asia/Jerusalem', defaultMethodId: 3},
  {id: 'ps-gaza', countryAr: 'فلسطين', countryEn: 'Palestine', cityAr: 'غزة', cityEn: 'Gaza', lat: 31.5017, lng: 34.4668, timezone: 'Asia/Gaza', defaultMethodId: 3},
  {id: 'iq-baghdad', countryAr: 'العراق', countryEn: 'Iraq', cityAr: 'بغداد', cityEn: 'Baghdad', lat: 33.3152, lng: 44.3661, timezone: 'Asia/Baghdad', defaultMethodId: 3},
  {id: 'sy-damascus', countryAr: 'سوريا', countryEn: 'Syria', cityAr: 'دمشق', cityEn: 'Damascus', lat: 33.5138, lng: 36.2765, timezone: 'Asia/Damascus', defaultMethodId: 3},
  {id: 'lb-beirut', countryAr: 'لبنان', countryEn: 'Lebanon', cityAr: 'بيروت', cityEn: 'Beirut', lat: 33.8938, lng: 35.5018, timezone: 'Asia/Beirut', defaultMethodId: 3},
  {id: 'om-muscat', countryAr: 'عُمان', countryEn: 'Oman', cityAr: 'مسقط', cityEn: 'Muscat', lat: 23.588, lng: 58.3829, timezone: 'Asia/Muscat', defaultMethodId: 4},
  {id: 'bh-manama', countryAr: 'البحرين', countryEn: 'Bahrain', cityAr: 'المنامة', cityEn: 'Manama', lat: 26.2285, lng: 50.586, timezone: 'Asia/Bahrain', defaultMethodId: 4},
  // المغرب العربي والسودان
  {id: 'ma-rabat', countryAr: 'المغرب', countryEn: 'Morocco', cityAr: 'الرباط', cityEn: 'Rabat', lat: 34.0209, lng: -6.8416, timezone: 'Africa/Casablanca', defaultMethodId: 3},
  {id: 'ma-casablanca', countryAr: 'المغرب', countryEn: 'Morocco', cityAr: 'الدار البيضاء', cityEn: 'Casablanca', lat: 33.5731, lng: -7.5898, timezone: 'Africa/Casablanca', defaultMethodId: 3},
  {id: 'dz-algiers', countryAr: 'الجزائر', countryEn: 'Algeria', cityAr: 'الجزائر', cityEn: 'Algiers', lat: 36.7538, lng: 3.0588, timezone: 'Africa/Algiers', defaultMethodId: 3},
  {id: 'tn-tunis', countryAr: 'تونس', countryEn: 'Tunisia', cityAr: 'تونس', cityEn: 'Tunis', lat: 36.8065, lng: 10.1815, timezone: 'Africa/Tunis', defaultMethodId: 3},
  {id: 'ly-tripoli', countryAr: 'ليبيا', countryEn: 'Libya', cityAr: 'طرابلس', cityEn: 'Tripoli', lat: 32.8872, lng: 13.1913, timezone: 'Africa/Tripoli', defaultMethodId: 5},
  {id: 'sd-khartoum', countryAr: 'السودان', countryEn: 'Sudan', cityAr: 'الخرطوم', cityEn: 'Khartoum', lat: 15.5007, lng: 32.5599, timezone: 'Africa/Khartoum', defaultMethodId: 5},
  {id: 'ye-sanaa', countryAr: 'اليمن', countryEn: 'Yemen', cityAr: 'صنعاء', cityEn: 'Sanaa', lat: 15.3694, lng: 44.191, timezone: 'Asia/Sanaa', defaultMethodId: 4},
  // مدن عالمية
  {id: 'tr-istanbul', countryAr: 'تركيا', countryEn: 'Turkey', cityAr: 'إسطنبول', cityEn: 'Istanbul', lat: 41.0082, lng: 28.9784, timezone: 'Europe/Istanbul', defaultMethodId: 13},
  {id: 'gb-london', countryAr: 'بريطانيا', countryEn: 'United Kingdom', cityAr: 'لندن', cityEn: 'London', lat: 51.5072, lng: -0.1276, timezone: 'Europe/London', defaultMethodId: 3},
  {id: 'fr-paris', countryAr: 'فرنسا', countryEn: 'France', cityAr: 'باريس', cityEn: 'Paris', lat: 48.8566, lng: 2.3522, timezone: 'Europe/Paris', defaultMethodId: 3},
  {id: 'de-berlin', countryAr: 'ألمانيا', countryEn: 'Germany', cityAr: 'برلين', cityEn: 'Berlin', lat: 52.52, lng: 13.405, timezone: 'Europe/Berlin', defaultMethodId: 3},
  {id: 'us-ny', countryAr: 'الولايات المتحدة', countryEn: 'USA', cityAr: 'نيويورك', cityEn: 'New York', lat: 40.7128, lng: -74.006, timezone: 'America/New_York', defaultMethodId: 2},
  {id: 'ca-toronto', countryAr: 'كندا', countryEn: 'Canada', cityAr: 'تورونتو', cityEn: 'Toronto', lat: 43.6532, lng: -79.3832, timezone: 'America/Toronto', defaultMethodId: 2},
  {id: 'my-kl', countryAr: 'ماليزيا', countryEn: 'Malaysia', cityAr: 'كوالالمبور', cityEn: 'Kuala Lumpur', lat: 3.139, lng: 101.6869, timezone: 'Asia/Kuala_Lumpur', defaultMethodId: 3},
  {id: 'id-jakarta', countryAr: 'إندونيسيا', countryEn: 'Indonesia', cityAr: 'جاكرتا', cityEn: 'Jakarta', lat: -6.2088, lng: 106.8456, timezone: 'Asia/Jakarta', defaultMethodId: 3},
];

export function filterPrayerCities(query: string): PrayerCityOption[] {
  const q = query
    .toLowerCase()
    .trim()
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي');
  if (!q) return [...CURATED_PRAYER_CITIES];
  return CURATED_PRAYER_CITIES.filter((c) => {
    const ar = `${c.cityAr} ${c.countryAr}`
      .replace(/[أإآٱ]/g, 'ا')
      .replace(/ة/g, 'ه')
      .replace(/ى/g, 'ي');
    return (
      ar.includes(q) ||
      c.cityEn.toLowerCase().includes(q) ||
      c.countryEn.toLowerCase().includes(q)
    );
  });
}

export function getRecommendedMethodForCountry(countryEn: string): number {
  const c = countryEn.toLowerCase();
  if (c.includes('egypt')) return 5;
  if (c.includes('saudi') || c.includes('oman') || c.includes('bahrain') || c.includes('yemen')) return 4;
  if (c.includes('uae') || c.includes('emirates')) return 16;
  if (c.includes('kuwait')) return 9;
  if (c.includes('qatar')) return 10;
  if (c.includes('turkey')) return 13;
  if (c.includes('usa') || c.includes('united states') || c.includes('canada')) return 2;
  return 3;
}
