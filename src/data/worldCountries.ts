import type {SavedPrayerLocation} from '../types';
import {getRecommendedMethodForCountryCode, normalizeArabicLocationText} from './prayerCities';

export interface WorldCountryEntry {
  code: string;
  nameAr: string;
  nameEn: string;
  isArab: boolean;
  capitalAr: string;
  lat: number;
  lng: number;
  timezone: string;
  defaultMethodId: number;
  defaultMethod: string;
}

export interface WorldCityEntry {
  id: string;
  nameAr: string;
  nameEn: string;
  lat: number;
  lng: number;
  timezone?: string;
}

export interface WorldRegionGroup {
  id: string;
  regionNameAr: string;
  cities: readonly WorldCityEntry[];
}

// Tuple: [code, nameAr, nameEn, isArab(0|1), capitalAr, lat, lng, timezone]
type CountryTuple = readonly [string, string, string, 0 | 1, string, number, number, string];

const COUNTRY_TUPLES: readonly CountryTuple[] = [
  // ---- Arab League (22) ----
  ['EG', 'مصر', 'Egypt', 1, 'القاهرة', 30.0444, 31.2357, 'Africa/Cairo'],
  ['SA', 'السعودية', 'Saudi Arabia', 1, 'الرياض', 24.7136, 46.6753, 'Asia/Riyadh'],
  ['AE', 'الإمارات العربية المتحدة', 'United Arab Emirates', 1, 'أبوظبي', 24.4539, 54.3773, 'Asia/Dubai'],
  ['KW', 'الكويت', 'Kuwait', 1, 'مدينة الكويت', 29.3759, 47.9774, 'Asia/Kuwait'],
  ['QA', 'قطر', 'Qatar', 1, 'الدوحة', 25.2854, 51.531, 'Asia/Qatar'],
  ['BH', 'البحرين', 'Bahrain', 1, 'المنامة', 26.2285, 50.586, 'Asia/Bahrain'],
  ['OM', 'عُمان', 'Oman', 1, 'مسقط', 23.588, 58.3829, 'Asia/Muscat'],
  ['JO', 'الأردن', 'Jordan', 1, 'عمّان', 31.9454, 35.9284, 'Asia/Amman'],
  ['PS', 'فلسطين', 'Palestine', 1, 'القدس', 31.7683, 35.2137, 'Asia/Jerusalem'],
  ['LB', 'لبنان', 'Lebanon', 1, 'بيروت', 33.8938, 35.5018, 'Asia/Beirut'],
  ['SY', 'سوريا', 'Syria', 1, 'دمشق', 33.5138, 36.2765, 'Asia/Damascus'],
  ['IQ', 'العراق', 'Iraq', 1, 'بغداد', 33.3152, 44.3661, 'Asia/Baghdad'],
  ['YE', 'اليمن', 'Yemen', 1, 'صنعاء', 15.3694, 44.191, 'Asia/Aden'],
  ['SD', 'السودان', 'Sudan', 1, 'الخرطوم', 15.5007, 32.5599, 'Africa/Khartoum'],
  ['LY', 'ليبيا', 'Libya', 1, 'طرابلس', 32.8872, 13.1913, 'Africa/Tripoli'],
  ['TN', 'تونس', 'Tunisia', 1, 'تونس', 36.8065, 10.1815, 'Africa/Tunis'],
  ['DZ', 'الجزائر', 'Algeria', 1, 'الجزائر', 36.7538, 3.0588, 'Africa/Algiers'],
  ['MA', 'المغرب', 'Morocco', 1, 'الرباط', 34.0209, -6.8416, 'Africa/Casablanca'],
  ['MR', 'موريتانيا', 'Mauritania', 1, 'نواكشوط', 18.0735, -15.9582, 'Africa/Nouakchott'],
  ['SO', 'الصومال', 'Somalia', 1, 'مقديشو', 2.0469, 45.3182, 'Africa/Mogadishu'],
  ['DJ', 'جيبوتي', 'Djibouti', 1, 'جيبوتي', 11.5721, 43.1456, 'Africa/Djibouti'],
  ['KM', 'جزر القمر', 'Comoros', 1, 'موروني', -11.7172, 43.2473, 'Indian/Comoro'],

  // ---- Rest of World (UN Sovereign States + Major Territories) ----
  ['AF', 'أفغانستان', 'Afghanistan', 0, 'كابول', 34.5553, 69.2075, 'Asia/Kabul'],
  ['AL', 'ألبانيا', 'Albania', 0, 'تيرانا', 41.3275, 19.8187, 'Europe/Tirane'],
  ['AD', 'أندورا', 'Andorra', 0, 'أندورا لا فيلا', 42.5063, 1.5218, 'Europe/Andorra'],
  ['AO', 'أنغولا', 'Angola', 0, 'لواندا', -8.839, 13.2894, 'Africa/Luanda'],
  ['AG', 'أنتيغوا وبربودا', 'Antigua and Barbuda', 0, 'سانت جونز', 17.1274, -61.8468, 'America/Antigua'],
  ['AR', 'الأرجنتين', 'Argentina', 0, 'بوينس آيرس', -34.6037, -58.3816, 'America/Argentina/Buenos_Aires'],
  ['AM', 'أرمينيا', 'Armenia', 0, 'يريفان', 40.1792, 44.4991, 'Asia/Yerevan'],
  ['AW', 'أروبا', 'Aruba', 0, 'أورنجستاد', 12.5092, -70.0086, 'America/Aruba'],
  ['AU', 'أستراليا', 'Australia', 0, 'كانبرا', -35.2809, 149.13, 'Australia/Sydney'],
  ['AT', 'النمسا', 'Austria', 0, 'فيينا', 48.2082, 16.3738, 'Europe/Vienna'],
  ['AZ', 'أذربيجان', 'Azerbaijan', 0, 'باكو', 40.4093, 49.8671, 'Asia/Baku'],
  ['BS', 'جزر البهاما', 'Bahamas', 0, 'ناساو', 25.048, -77.3554, 'America/Nassau'],
  ['BD', 'بنغلاديش', 'Bangladesh', 0, 'دكا', 23.8103, 90.4125, 'Asia/Dhaka'],
  ['BB', 'باربادوس', 'Barbados', 0, 'بريدجتاون', 13.1132, -59.5988, 'America/Barbados'],
  ['BY', 'بيلاروس', 'Belarus', 0, 'مينسك', 53.9006, 27.559, 'Europe/Minsk'],
  ['BE', 'بلجيكا', 'Belgium', 0, 'بروكسل', 50.8503, 4.3517, 'Europe/Brussels'],
  ['BZ', 'بليز', 'Belize', 0, 'بلموبان', 17.251, -88.759, 'America/Belize'],
  ['BJ', 'بنين', 'Benin', 0, 'بورتو نوفو', 6.4969, 2.6289, 'Africa/Porto-Novo'],
  ['BM', 'برمودا', 'Bermuda', 0, 'هاميلتون', 32.2949, -64.783, 'Atlantic/Bermuda'],
  ['BT', 'بوتان', 'Bhutan', 0, 'تيمفو', 27.4728, 89.6393, 'Asia/Thimphu'],
  ['BO', 'بوليفيا', 'Bolivia', 0, 'سوكري', -19.0196, -65.2619, 'America/La_Paz'],
  ['BA', 'البوسنة والهرسك', 'Bosnia and Herzegovina', 0, 'سراييفو', 43.8563, 18.4131, 'Europe/Sarajevo'],
  ['BW', 'بوتسوانا', 'Botswana', 0, 'غابورون', -24.6282, 25.9231, 'Africa/Gaborone'],
  ['BR', 'البرازيل', 'Brazil', 0, 'برازيليا', -15.7975, -47.8919, 'America/Sao_Paulo'],
  ['BN', 'بروناي', 'Brunei', 0, 'بندر سري بكاوان', 4.9031, 114.9398, 'Asia/Brunei'],
  ['BG', 'بلغاريا', 'Bulgaria', 0, 'صوفيا', 42.6977, 23.3219, 'Europe/Sofia'],
  ['BF', 'بوركينا فاسو', 'Burkina Faso', 0, 'واغادوغو', 12.3714, -1.5197, 'Africa/Ouagadougou'],
  ['BI', 'بوروندي', 'Burundi', 0, 'غيتيغا', -3.4264, 29.9246, 'Africa/Bujumbura'],
  ['CV', 'الرأس الأخضر', 'Cabo Verde', 0, 'برايا', 14.933, -23.5133, 'Atlantic/Cape_Verde'],
  ['KH', 'كمبوديا', 'Cambodia', 0, 'بنوم بنه', 11.5564, 104.9282, 'Asia/Phnom_Penh'],
  ['CM', 'الكاميرون', 'Cameroon', 0, 'ياوندي', 3.848, 11.5021, 'Africa/Douala'],
  ['CA', 'كندا', 'Canada', 0, 'أوتاوا', 45.4215, -75.6972, 'America/Toronto'],
  ['KY', 'جزر كايمان', 'Cayman Islands', 0, 'جورج تاون', 19.2869, -81.3674, 'America/Cayman'],
  ['CF', 'جمهورية أفريقيا الوسطى', 'Central African Republic', 0, 'بانغي', 4.3947, 18.5582, 'Africa/Bangui'],
  ['TD', 'تشاد', 'Chad', 0, 'نجامينا', 12.1348, 15.0557, 'Africa/Ndjamena'],
  ['CL', 'تشيلي', 'Chile', 0, 'سانتياغو', -33.4489, -70.6693, 'America/Santiago'],
  ['CN', 'الصين', 'China', 0, 'بكين', 39.9042, 116.4074, 'Asia/Shanghai'],
  ['CO', 'كولومبيا', 'Colombia', 0, 'بوغوتا', 4.711, -74.0721, 'America/Bogota'],
  ['CG', 'الكونغو', 'Congo', 0, 'برازافيل', -4.2634, 15.2429, 'Africa/Brazzaville'],
  ['CD', 'الكونغو الديمقراطية', 'DR Congo', 0, 'كينشاسا', -4.4419, 15.2663, 'Africa/Kinshasa'],
  ['CR', 'كوستاريكا', 'Costa Rica', 0, 'سان خوسيه', 9.9281, -84.0907, 'America/Costa_Rica'],
  ['CI', 'ساحل العاج', 'Cote d Ivoire', 0, 'ياموسوكرو', 6.8276, -5.2893, 'Africa/Abidjan'],
  ['HR', 'كرواتيا', 'Croatia', 0, 'زغرب', 45.815, 15.9819, 'Europe/Zagreb'],
  ['CU', 'كوبا', 'Cuba', 0, 'هافانا', 23.1136, -82.3666, 'America/Havana'],
  ['CW', 'كوراساو', 'Curacao', 0, 'ويلمستاد', 12.1224, -68.8824, 'America/Curacao'],
  ['CY', 'قبرص', 'Cyprus', 0, 'نيقوسيا', 35.1856, 33.3823, 'Asia/Nicosia'],
  ['CZ', 'التشيك', 'Czechia', 0, 'براغ', 50.0755, 14.4378, 'Europe/Prague'],
  ['DK', 'الدنمارك', 'Denmark', 0, 'كوبنهاغن', 55.6761, 12.5683, 'Europe/Copenhagen'],
  ['DM', 'دومينيكا', 'Dominica', 0, 'روسو', 15.3092, -61.3794, 'America/Dominica'],
  ['DO', 'جمهورية الدومينيكان', 'Dominican Republic', 0, 'سانتو دومينغو', 18.4861, -69.9312, 'America/Santo_Domingo'],
  ['EC', 'الإكوادور', 'Ecuador', 0, 'كيتو', -0.1807, -78.4678, 'America/Guayaquil'],
  ['SV', 'السلفادور', 'El Salvador', 0, 'سان سلفادور', 13.6929, -89.2182, 'America/El_Salvador'],
  ['GQ', 'غينيا الاستوائية', 'Equatorial Guinea', 0, 'مالابو', 3.7504, 8.7371, 'Africa/Malabo'],
  ['ER', 'إريتريا', 'Eritrea', 0, 'أسمرة', 15.3229, 38.9251, 'Africa/Asmara'],
  ['EE', 'إستونيا', 'Estonia', 0, 'تالين', 59.437, 24.7536, 'Europe/Tallinn'],
  ['SZ', 'إسواتيني', 'Eswatini', 0, 'مبابان', -26.3054, 31.1367, 'Africa/Mbabane'],
  ['ET', 'إثيوبيا', 'Ethiopia', 0, 'أديس أبابا', 9.032, 38.7469, 'Africa/Addis_Ababa'],
  ['FO', 'جزر فارو', 'Faroe Islands', 0, 'تورشافن', 62.0079, -6.791, 'Atlantic/Faroe'],
  ['FJ', 'فيجي', 'Fiji', 0, 'سوفا', -18.1416, 178.4419, 'Pacific/Fiji'],
  ['FI', 'فنلندا', 'Finland', 0, 'هلسنكي', 60.1699, 24.9384, 'Europe/Helsinki'],
  ['FR', 'فرنسا', 'France', 0, 'باريس', 48.8566, 2.3522, 'Europe/Paris'],
  ['GF', 'غويانا الفرنسية', 'French Guiana', 0, 'كايين', 4.9224, -52.3135, 'America/Cayenne'],
  ['PF', 'بولينيزيا الفرنسية', 'French Polynesia', 0, 'بابيتي', -17.5516, -149.5585, 'Pacific/Tahiti'],
  ['GA', 'الغابون', 'Gabon', 0, 'ليبرفيل', 0.4162, 9.4673, 'Africa/Libreville'],
  ['GM', 'غامبيا', 'Gambia', 0, 'بانجول', 13.4549, -16.579, 'Africa/Banjul'],
  ['GE', 'جورجيا', 'Georgia', 0, 'تبليسي', 41.7151, 44.8271, 'Asia/Tbilisi'],
  ['DE', 'ألمانيا', 'Germany', 0, 'برلين', 52.52, 13.405, 'Europe/Berlin'],
  ['GH', 'غانا', 'Ghana', 0, 'أكرا', 5.6037, -0.187, 'Africa/Accra'],
  ['GI', 'جبل طارق', 'Gibraltar', 0, 'جبل طارق', 36.1408, -5.3536, 'Europe/Gibraltar'],
  ['GR', 'اليونان', 'Greece', 0, 'أثينا', 37.9838, 23.7275, 'Europe/Athens'],
  ['GL', 'جرينلاند', 'Greenland', 0, 'نوك', 64.1814, -51.6941, 'America/Nuuk'],
  ['GD', 'غرينادا', 'Grenada', 0, 'سانت جورجز', 12.0561, -61.7488, 'America/Grenada'],
  ['GP', 'غوادلوب', 'Guadeloupe', 0, 'باس-تير', 16.0104, -61.7055, 'America/Guadeloupe'],
  ['GT', 'غواتيمالا', 'Guatemala', 0, 'غواتيمالا', 14.6349, -90.5069, 'America/Guatemala'],
  ['GG', 'غيرنزي', 'Guernsey', 0, 'سانت بيتر بورت', 49.4554, -2.5369, 'Europe/Guernsey'],
  ['GN', 'غينيا', 'Guinea', 0, 'كوناكري', 9.6412, -13.5784, 'Africa/Conakry'],
  ['GW', 'غينيا بيساو', 'Guinea-Bissau', 0, 'بيساو', 11.8817, -15.6178, 'Africa/Bissau'],
  ['GY', 'غيانا', 'Guyana', 0, 'جورج تاون', 6.8013, -58.1551, 'America/Guyana'],
  ['HT', 'هايتي', 'Haiti', 0, 'بورت أو برنس', 18.5944, -72.3074, 'America/Port-au-Prince'],
  ['HN', 'هندوراس', 'Honduras', 0, 'تيغوسيغالبا', 14.0723, -87.1921, 'America/Tegucigalpa'],
  ['HK', 'هونغ كونغ', 'Hong Kong', 0, 'هونغ كونغ', 22.3193, 114.1694, 'Asia/Hong_Kong'],
  ['HU', 'المجر', 'Hungary', 0, 'بودابست', 47.4979, 19.0402, 'Europe/Budapest'],
  ['IS', 'آيسلندا', 'Iceland', 0, 'ريكيافيك', 64.1466, -21.9426, 'Atlantic/Reykjavik'],
  ['IN', 'الهند', 'India', 0, 'نيودلهي', 28.6139, 77.209, 'Asia/Kolkata'],
  ['ID', 'إندونيسيا', 'Indonesia', 0, 'جاكرتا', -6.2088, 106.8456, 'Asia/Jakarta'],
  ['IR', 'إيران', 'Iran', 0, 'طهران', 35.6892, 51.389, 'Asia/Tehran'],
  ['IE', 'أيرلندا', 'Ireland', 0, 'دبلن', 53.3498, -6.2603, 'Europe/Dublin'],
  ['IM', 'جزيرة مان', 'Isle of Man', 0, 'دوغلاس', 54.1523, -4.4861, 'Europe/Isle_of_Man'],
  ['IT', 'إيطاليا', 'Italy', 0, 'روما', 41.9028, 12.4964, 'Europe/Rome'],
  ['JM', 'جامايكا', 'Jamaica', 0, 'كينغستون', 17.9714, -76.7931, 'America/Jamaica'],
  ['JP', 'اليابان', 'Japan', 0, 'طوكيو', 35.6762, 139.6503, 'Asia/Tokyo'],
  ['JE', 'جيرزي', 'Jersey', 0, 'سانت هيلير', 49.1868, -2.1066, 'Europe/Jersey'],
  ['KZ', 'كازاخستان', 'Kazakhstan', 0, 'أستانا', 51.1694, 71.4491, 'Asia/Almaty'],
  ['KE', 'كينيا', 'Kenya', 0, 'نيروبي', -1.2921, 36.8219, 'Africa/Nairobi'],
  ['KI', 'كيريباتي', 'Kiribati', 0, 'تاراوا', 1.3382, 173.0176, 'Pacific/Tarawa'],
  ['KP', 'كوريا الشمالية', 'North Korea', 0, 'بيونغ يانغ', 39.0392, 125.7625, 'Asia/Pyongyang'],
  ['KR', 'كوريا الجنوبية', 'South Korea', 0, 'سول', 37.5665, 126.978, 'Asia/Seoul'],
  ['XK', 'كوسوفو', 'Kosovo', 0, 'بريشتينا', 42.6629, 21.1655, 'Europe/Belgrade'],
  ['KG', 'قرغيزستان', 'Kyrgyzstan', 0, 'بشكيك', 42.8746, 74.5698, 'Asia/Bishkek'],
  ['LA', 'لاوس', 'Laos', 0, 'فيينتيان', 17.9757, 102.6331, 'Asia/Vientiane'],
  ['LV', 'لاتفيا', 'Latvia', 0, 'ريغا', 56.9496, 24.1052, 'Europe/Riga'],
  ['LS', 'ليسوتو', 'Lesotho', 0, 'ماسيرو', -29.3151, 27.4869, 'Africa/Maseru'],
  ['LR', 'ليبيريا', 'Liberia', 0, 'مونروفيا', 6.3156, -10.8074, 'Africa/Monrovia'],
  ['LI', 'ليختنشتاين', 'Liechtenstein', 0, 'فادوز', 47.141, 9.5209, 'Europe/Vaduz'],
  ['LT', 'ليتوانيا', 'Lithuania', 0, 'فيلنيوس', 54.6872, 25.2797, 'Europe/Vilnius'],
  ['LU', 'لوكسمبورغ', 'Luxembourg', 0, 'لوكسمبورغ', 49.6116, 6.1319, 'Europe/Luxembourg'],
  ['MO', 'ماكاو', 'Macao', 0, 'ماكاو', 22.1987, 113.5439, 'Asia/Macau'],
  ['MG', 'مدغشقر', 'Madagascar', 0, 'أنتاناناريفو', -18.8792, 47.5079, 'Indian/Antananarivo'],
  ['MW', 'ملاوي', 'Malawi', 0, 'ليلونغوي', -13.9626, 33.7741, 'Africa/Blantyre'],
  ['MY', 'ماليزيا', 'Malaysia', 0, 'كوالالمبور', 3.139, 101.6869, 'Asia/Kuala_Lumpur'],
  ['MV', 'المالديف', 'Maldives', 0, 'ماليه', 4.1755, 73.5093, 'Indian/Maldives'],
  ['ML', 'مالي', 'Mali', 0, 'باماكو', 12.6392, -8.0029, 'Africa/Bamako'],
  ['MT', 'مالطا', 'Malta', 0, 'فاليتا', 35.8989, 14.5146, 'Europe/Malta'],
  ['MH', 'جزر مارشال', 'Marshall Islands', 0, 'ماجورو', 7.1164, 171.1858, 'Pacific/Majuro'],
  ['MQ', 'مارتينيك', 'Martinique', 0, 'فور دو فرانس', 14.6161, -61.0588, 'America/Martinique'],
  ['MU', 'موريشيوس', 'Mauritius', 0, 'بورت لويس', -20.1609, 57.5012, 'Indian/Mauritius'],
  ['MX', 'المكسيك', 'Mexico', 0, 'مكسيكو سيتي', 19.4326, -99.1332, 'America/Mexico_City'],
  ['FM', 'ميكرونيزيا', 'Micronesia', 0, 'باليكير', 6.9147, 158.1611, 'Pacific/Pohnpei'],
  ['MD', 'مولدوفا', 'Moldova', 0, 'كيشيناو', 47.0105, 28.8638, 'Europe/Chisinau'],
  ['MC', 'موناكو', 'Monaco', 0, 'موناكو', 43.7384, 7.4246, 'Europe/Monaco'],
  ['MN', 'منغوليا', 'Mongolia', 0, 'أولان باتور', 47.8864, 106.9057, 'Asia/Ulaanbaatar'],
  ['ME', 'الجبل الأسود', 'Montenegro', 0, 'بودغوريتسا', 42.4304, 19.2594, 'Europe/Podgorica'],
  ['MZ', 'موزمبيق', 'Mozambique', 0, 'مابوتو', -25.9692, 32.5732, 'Africa/Maputo'],
  ['MM', 'ميانمار', 'Myanmar', 0, 'نايبيتاو', 19.7633, 96.0785, 'Asia/Yangon'],
  ['NA', 'ناميبيا', 'Namibia', 0, 'ويندهوك', -22.5609, 17.0658, 'Africa/Windhoek'],
  ['NR', 'ناورو', 'Nauru', 0, 'يارين', -0.5477, 166.9209, 'Pacific/Nauru'],
  ['NP', 'نيبال', 'Nepal', 0, 'كاتماندو', 27.7172, 85.324, 'Asia/Kathmandu'],
  ['NL', 'هولندا', 'Netherlands', 0, 'أمستردام', 52.3676, 4.9041, 'Europe/Amsterdam'],
  ['NC', 'كاليدونيا الجديدة', 'New Caledonia', 0, 'نوميا', -22.2758, 166.458, 'Pacific/Noumea'],
  ['NZ', 'نيوزيلندا', 'New Zealand', 0, 'ويلينغتون', -41.2865, 174.7762, 'Pacific/Auckland'],
  ['NI', 'نيكاراغوا', 'Nicaragua', 0, 'ماناغوا', 12.115, -86.2362, 'America/Managua'],
  ['NE', 'النيجر', 'Niger', 0, 'نيامي', 13.5116, 2.1254, 'Africa/Niamey'],
  ['NG', 'نيجيريا', 'Nigeria', 0, 'أبوجا', 9.0765, 7.3986, 'Africa/Lagos'],
  ['MK', 'مقدونيا الشمالية', 'North Macedonia', 0, 'إسكوبيه', 41.9973, 21.428, 'Europe/Skopje'],
  ['NO', 'النرويج', 'Norway', 0, 'أوسلو', 59.9139, 10.7522, 'Europe/Oslo'],
  ['PK', 'باكستان', 'Pakistan', 0, 'إسلام آباد', 33.6844, 73.0479, 'Asia/Karachi'],
  ['PW', 'بالاو', 'Palau', 0, 'نغيرولمود', 7.5004, 134.6243, 'Pacific/Palau'],
  ['PA', 'بنما', 'Panama', 0, 'بنما', 8.9824, -79.5199, 'America/Panama'],
  ['PG', 'بابوا غينيا الجديدة', 'Papua New Guinea', 0, 'بورت مورسبي', -9.4438, 147.1803, 'Pacific/Port_Moresby'],
  ['PY', 'باراغواي', 'Paraguay', 0, 'أسونسيون', -25.2637, -57.5759, 'America/Asuncion'],
  ['PE', 'بيرو', 'Peru', 0, 'ليما', -12.0464, -77.0428, 'America/Lima'],
  ['PH', 'الفلبين', 'Philippines', 0, 'مانيلا', 14.5995, 120.9842, 'Asia/Manila'],
  ['PL', 'بولندا', 'Poland', 0, 'وارسو', 52.2297, 21.0122, 'Europe/Warsaw'],
  ['PT', 'البرتغال', 'Portugal', 0, 'لشبونة', 38.7223, -9.1393, 'Europe/Lisbon'],
  ['PR', 'بورتوريكو', 'Puerto Rico', 0, 'سان خوان', 18.4655, -66.1057, 'America/Puerto_Rico'],
  ['RE', 'ريونيون', 'Reunion', 0, 'سان دوني', -20.882, 55.4507, 'Indian/Reunion'],
  ['RO', 'رومانيا', 'Romania', 0, 'بوخارست', 44.4268, 26.1025, 'Europe/Bucharest'],
  ['RU', 'روسيا', 'Russia', 0, 'موسكو', 55.7558, 37.6173, 'Europe/Moscow'],
  ['RW', 'رواندا', 'Rwanda', 0, 'كيغالي', -1.9441, 30.0619, 'Africa/Kigali'],
  ['KN', 'سانت كيتس ونيفيس', 'Saint Kitts and Nevis', 0, 'باستير', 17.3026, -62.7177, 'America/St_Kitts'],
  ['LC', 'سانت لوسيا', 'Saint Lucia', 0, 'كاستريس', 14.0101, -60.9875, 'America/St_Lucia'],
  ['VC', 'سانت فنسنت والغرينادين', 'Saint Vincent and the Grenadines', 0, 'كينغستاون', 13.1587, -61.2248, 'America/St_Vincent'],
  ['WS', 'ساموا', 'Samoa', 0, 'أبيا', -13.8507, -171.7514, 'Pacific/Apia'],
  ['SM', 'سان مارينو', 'San Marino', 0, 'سان مارينو', 43.9424, 12.4578, 'Europe/San_Marino'],
  ['ST', 'ساو تومي وبرينسيب', 'Sao Tome and Principe', 0, 'ساو تومي', 0.3365, 6.7273, 'Africa/Sao_Tome'],
  ['SN', 'السنغال', 'Senegal', 0, 'داكار', 14.7167, -17.4677, 'Africa/Dakar'],
  ['RS', 'صربيا', 'Serbia', 0, 'بلغراد', 44.7866, 20.4489, 'Europe/Belgrade'],
  ['SC', 'سيشل', 'Seychelles', 0, 'فيكتوريا', -4.6191, 55.4513, 'Indian/Mahe'],
  ['SL', 'سيراليون', 'Sierra Leone', 0, 'فريتاون', 8.4657, -13.2317, 'Africa/Freetown'],
  ['SG', 'سنغافورة', 'Singapore', 0, 'سنغافورة', 1.3521, 103.8198, 'Asia/Singapore'],
  ['SK', 'سلوفاكيا', 'Slovakia', 0, 'براتيسلافا', 48.1486, 17.1077, 'Europe/Bratislava'],
  ['SI', 'سلوفينيا', 'Slovenia', 0, 'ليوبليانا', 46.0569, 14.5058, 'Europe/Ljubljana'],
  ['SB', 'جزر سليمان', 'Solomon Islands', 0, 'هونيارا', -9.4456, 159.9729, 'Pacific/Guadalcanal'],
  ['ZA', 'جنوب أفريقيا', 'South Africa', 0, 'بريتوريا', -25.7479, 28.2293, 'Africa/Johannesburg'],
  ['SS', 'جنوب السودان', 'South Sudan', 0, 'جوبا', 4.8594, 31.5713, 'Africa/Juba'],
  ['ES', 'إسبانيا', 'Spain', 0, 'مدريد', 40.4168, -3.7038, 'Europe/Madrid'],
  ['LK', 'سريلانكا', 'Sri Lanka', 0, 'كولومبو', 6.9271, 79.8612, 'Asia/Colombo'],
  ['SR', 'سورينام', 'Suriname', 0, 'باراماريبو', 5.852, -55.2038, 'America/Paramaribo'],
  ['SE', 'السويد', 'Sweden', 0, 'ستوكهولم', 59.3293, 18.0686, 'Europe/Stockholm'],
  ['CH', 'سويسرا', 'Switzerland', 0, 'برن', 46.948, 7.4474, 'Europe/Zurich'],
  ['TW', 'تايوان', 'Taiwan', 0, 'تايبيه', 25.033, 121.5654, 'Asia/Taipei'],
  ['TJ', 'طاجيكستان', 'Tajikistan', 0, 'دوشنبه', 38.5598, 68.787, 'Asia/Dushanbe'],
  ['TZ', 'تنزانيا', 'Tanzania', 0, 'دودوما', -6.163, 35.7516, 'Africa/Dar_es_Salaam'],
  ['TH', 'تايلاند', 'Thailand', 0, 'بانكوك', 13.7563, 100.5018, 'Asia/Bangkok'],
  ['TL', 'تيمور الشرقية', 'Timor-Leste', 0, 'ديلي', -8.5569, 125.5603, 'Asia/Dili'],
  ['TG', 'توغو', 'Togo', 0, 'لومي', 6.1319, 1.2228, 'Africa/Lome'],
  ['TO', 'تونغا', 'Tonga', 0, 'نوكو ألوفا', -21.1393, -175.2049, 'Pacific/Tongatapu'],
  ['TT', 'ترينيداد وتوباغو', 'Trinidad and Tobago', 0, 'بورت أوف سبين', 10.6549, -61.5019, 'America/Port_of_Spain'],
  ['TR', 'تركيا', 'Turkey', 0, 'أنقرة', 39.9334, 32.8597, 'Europe/Istanbul'],
  ['TM', 'تركمانستان', 'Turkmenistan', 0, 'عشق آباد', 37.9601, 58.3261, 'Asia/Ashgabat'],
  ['TV', 'توفالو', 'Tuvalu', 0, 'فونافوتي', -8.5211, 179.1962, 'Pacific/Funafuti'],
  ['UG', 'أوغندا', 'Uganda', 0, 'كامبالا', 0.3476, 32.5825, 'Africa/Kampala'],
  ['UA', 'أوكرانيا', 'Ukraine', 0, 'كييف', 50.4501, 30.5234, 'Europe/Kyiv'],
  ['GB', 'المملكة المتحدة', 'United Kingdom', 0, 'لندن', 51.5072, -0.1276, 'Europe/London'],
  ['US', 'الولايات المتحدة', 'United States', 0, 'واشنطن', 38.9072, -77.0369, 'America/New_York'],
  ['UY', 'أوروغواي', 'Uruguay', 0, 'مونتيفيديو', -34.9011, -56.1645, 'America/Montevideo'],
  ['UZ', 'أوزبكستان', 'Uzbekistan', 0, 'طشقند', 41.2995, 69.2401, 'Asia/Tashkent'],
  ['VU', 'فانواتو', 'Vanuatu', 0, 'بورت فيلا', -17.7333, 168.3273, 'Pacific/Efate'],
  ['VA', 'الفاتيكان', 'Vatican City', 0, 'مدينة الفاتيكان', 41.9029, 12.4534, 'Europe/Vatican'],
  ['VE', 'فنزويلا', 'Venezuela', 0, 'كاراكاس', 10.4806, -66.9036, 'America/Caracas'],
  ['VN', 'فيتنام', 'Vietnam', 0, 'هانوي', 21.0278, 105.8342, 'Asia/Ho_Chi_Minh'],
  ['ZM', 'زامبيا', 'Zambia', 0, 'لوساكا', -15.3875, 28.3228, 'Africa/Lusaka'],
  ['ZW', 'زيمبابوي', 'Zimbabwe', 0, 'هراري', -17.8252, 31.0335, 'Africa/Harare'],
];

export const WORLD_COUNTRIES: readonly WorldCountryEntry[] = COUNTRY_TUPLES.map(
  ([code, nameAr, nameEn, isArabFlag, capitalAr, lat, lng, timezone]) => {
    const rec = getRecommendedMethodForCountryCode(code);
    return {
      code,
      nameAr,
      nameEn,
      isArab: isArabFlag === 1,
      capitalAr,
      lat,
      lng,
      timezone,
      defaultMethodId: rec.id,
      defaultMethod: rec.key,
    };
  }
);

export const WORLD_COUNTRY_BY_CODE: Readonly<Record<string, WorldCountryEntry>> = Object.fromEntries(
  WORLD_COUNTRIES.map((c) => [c.code, c])
);

export function getSortedWorldCountries(): {
  arab: WorldCountryEntry[];
  world: WorldCountryEntry[];
} {
  const arab = WORLD_COUNTRIES.filter((c) => c.isArab);
  const world = WORLD_COUNTRIES.filter((c) => !c.isArab).sort((a, b) =>
    a.nameAr.localeCompare(b.nameAr, 'ar')
  );
  return {arab, world};
}

/**
 * Bundled offline administrative regions & major cities:
 * - ALL 27 Egyptian governorates (+ key cities/centers)
 * - ALL 13 Saudi administrative regions (+ key cities)
 * - Complete Arab League states & key global hubs
 */
export const BUNDLED_COUNTRY_REGIONS: Readonly<Record<string, readonly WorldRegionGroup[]>> = {
  // Egypt — All 27 Governorates
  EG: [
    {
      id: 'eg-cairo',
      regionNameAr: 'محافظة القاهرة',
      cities: [
        {id: 'eg-cairo-center', nameAr: 'القاهرة', nameEn: 'Cairo', lat: 30.0444, lng: 31.2357},
        {id: 'eg-nasr-city', nameAr: 'مدينة نصر', nameEn: 'Nasr City', lat: 30.0561, lng: 31.3301},
        {id: 'eg-maadi', nameAr: 'المعادي', nameEn: 'Maadi', lat: 29.9602, lng: 31.2569},
        {id: 'eg-heliopolis', nameAr: 'مصر الجديدة', nameEn: 'Heliopolis', lat: 30.0866, lng: 31.3225},
        {id: 'eg-helwan', nameAr: 'حلوان', nameEn: 'Helwan', lat: 29.8414, lng: 31.3008},
      ],
    },
    {
      id: 'eg-giza',
      regionNameAr: 'محافظة الجيزة',
      cities: [
        {id: 'eg-giza-city', nameAr: 'الجيزة', nameEn: 'Giza', lat: 30.0131, lng: 31.2089},
        {id: 'eg-october', nameAr: 'السادس من أكتوبر', nameEn: '6th of October', lat: 29.9285, lng: 30.9188},
        {id: 'eg-sheikh-zayed', nameAr: 'الشيخ زايد', nameEn: 'Sheikh Zayed', lat: 30.0168, lng: 30.9718},
      ],
    },
    {
      id: 'eg-alexandria',
      regionNameAr: 'محافظة الإسكندرية',
      cities: [
        {id: 'eg-alex-city', nameAr: 'الإسكندرية', nameEn: 'Alexandria', lat: 31.2001, lng: 29.9187},
        {id: 'eg-borg-el-arab', nameAr: 'برج العرب', nameEn: 'Borg El Arab', lat: 30.8442, lng: 29.5469},
      ],
    },
    {
      id: 'eg-qalyubia',
      regionNameAr: 'محافظة القليوبية',
      cities: [
        {id: 'eg-banha', nameAr: 'بنها', nameEn: 'Banha', lat: 30.466, lng: 31.1848},
        {id: 'eg-shubra', nameAr: 'شبرا الخيمة', nameEn: 'Shubra El Kheima', lat: 30.1286, lng: 31.2422},
      ],
    },
    {
      id: 'eg-dakahlia',
      regionNameAr: 'محافظة الدقهلية',
      cities: [
        {id: 'eg-mansoura', nameAr: 'المنصورة', nameEn: 'Mansoura', lat: 31.0409, lng: 31.3785},
        {id: 'eg-mit-ghamr', nameAr: 'ميت غمر', nameEn: 'Mit Ghamr', lat: 30.7192, lng: 31.2628},
        {id: 'eg-talkha', nameAr: 'طلخا', nameEn: 'Talkha', lat: 31.0539, lng: 31.3779},
      ],
    },
    {
      id: 'eg-kafr-el-sheikh',
      regionNameAr: 'محافظة كفر الشيخ',
      cities: [
        {id: 'eg-kafr-el-sheikh-city', nameAr: 'كفر الشيخ', nameEn: 'Kafr El-Sheikh', lat: 31.1117, lng: 30.9399},
        {id: 'eg-desouk', nameAr: 'دسوق', nameEn: 'Desouk', lat: 31.1326, lng: 30.6479},
        {id: 'eg-sidi-salem', nameAr: 'سيدي سالم', nameEn: 'Sidi Salem', lat: 31.2713, lng: 30.7867},
      ],
    },
    {
      id: 'eg-gharbia',
      regionNameAr: 'محافظة الغربية',
      cities: [
        {id: 'eg-tanta', nameAr: 'طنطا', nameEn: 'Tanta', lat: 30.7865, lng: 31.0004},
        {id: 'eg-mahalla', nameAr: 'المحلة الكبرى', nameEn: 'El Mahalla El Kubra', lat: 30.9706, lng: 31.1669},
      ],
    },
    {
      id: 'eg-monufia',
      regionNameAr: 'محافظة المنوفية',
      cities: [
        {id: 'eg-shibin-el-kom', nameAr: 'شبين الكوم', nameEn: 'Shibin El Kom', lat: 30.5503, lng: 31.0106},
        {id: 'eg-sadat-city', nameAr: 'مدينة السادات', nameEn: 'Sadat City', lat: 30.3811, lng: 30.5266},
      ],
    },
    {
      id: 'eg-sharqia',
      regionNameAr: 'محافظة الشرقية',
      cities: [
        {id: 'eg-zagazig', nameAr: 'الزقازيق', nameEn: 'Zagazig', lat: 30.5877, lng: 31.502},
        {id: 'eg-10th-ramadan', nameAr: 'العاشر من رمضان', nameEn: '10th of Ramadan', lat: 30.2995, lng: 31.7426},
      ],
    },
    {
      id: 'eg-damietta',
      regionNameAr: 'محافظة دمياط',
      cities: [
        {id: 'eg-damietta-city', nameAr: 'دمياط', nameEn: 'Damietta', lat: 31.4175, lng: 31.8144},
        {id: 'eg-new-damietta', nameAr: 'دمياط الجديدة', nameEn: 'New Damietta', lat: 31.4362, lng: 31.6788},
      ],
    },
    {
      id: 'eg-port-said',
      regionNameAr: 'محافظة بورسعيد',
      cities: [{id: 'eg-portsaid-city', nameAr: 'بورسعيد', nameEn: 'Port Said', lat: 31.2653, lng: 32.3019}],
    },
    {
      id: 'eg-ismailia',
      regionNameAr: 'محافظة الإسماعيلية',
      cities: [{id: 'eg-ismailia-city', nameAr: 'الإسماعيلية', nameEn: 'Ismailia', lat: 30.5965, lng: 32.2715}],
    },
    {
      id: 'eg-suez',
      regionNameAr: 'محافظة السويس',
      cities: [{id: 'eg-suez-city', nameAr: 'السويس', nameEn: 'Suez', lat: 29.9668, lng: 32.5498}],
    },
    {
      id: 'eg-beheira',
      regionNameAr: 'محافظة البحيرة',
      cities: [
        {id: 'eg-damanhur', nameAr: 'دمنهور', nameEn: 'Damanhur', lat: 31.0341, lng: 30.4682},
        {id: 'eg-kafr-el-dawar', nameAr: 'كفر الدوار', nameEn: 'Kafr El Dawar', lat: 31.1338, lng: 30.1297},
      ],
    },
    {
      id: 'eg-matrouh',
      regionNameAr: 'محافظة مطروح',
      cities: [{id: 'eg-marsa-matrouh', nameAr: 'مرسى مطروح', nameEn: 'Marsa Matruh', lat: 31.3543, lng: 27.2373}],
    },
    {
      id: 'eg-faiyum',
      regionNameAr: 'محافظة الفيوم',
      cities: [{id: 'eg-faiyum-city', nameAr: 'الفيوم', nameEn: 'Faiyum', lat: 29.3084, lng: 30.8428}],
    },
    {
      id: 'eg-beni-suef',
      regionNameAr: 'محافظة بني سويف',
      cities: [{id: 'eg-benisuef-city', nameAr: 'بني سويف', nameEn: 'Beni Suef', lat: 29.0661, lng: 31.0994}],
    },
    {
      id: 'eg-minya',
      regionNameAr: 'محافظة المنيا',
      cities: [{id: 'eg-minya-city', nameAr: 'المنيا', nameEn: 'Minya', lat: 28.1099, lng: 30.7503}],
    },
    {
      id: 'eg-asyut',
      regionNameAr: 'محافظة أسيوط',
      cities: [{id: 'eg-asyut-city', nameAr: 'أسيوط', nameEn: 'Asyut', lat: 27.1809, lng: 31.1837}],
    },
    {
      id: 'eg-sohag',
      regionNameAr: 'محافظة سوهاج',
      cities: [{id: 'eg-sohag-city', nameAr: 'سوهاج', nameEn: 'Sohag', lat: 26.559, lng: 31.6957}],
    },
    {
      id: 'eg-qena',
      regionNameAr: 'محافظة قنا',
      cities: [{id: 'eg-qena-city', nameAr: 'قنا', nameEn: 'Qena', lat: 26.1551, lng: 32.716}],
    },
    {
      id: 'eg-luxor',
      regionNameAr: 'محافظة الأقصر',
      cities: [{id: 'eg-luxor-city', nameAr: 'الأقصر', nameEn: 'Luxor', lat: 25.6872, lng: 32.6396}],
    },
    {
      id: 'eg-aswan',
      regionNameAr: 'محافظة أسوان',
      cities: [{id: 'eg-aswan-city', nameAr: 'أسوان', nameEn: 'Aswan', lat: 24.0889, lng: 32.8998}],
    },
    {
      id: 'eg-red-sea',
      regionNameAr: 'محافظة البحر الأحمر',
      cities: [{id: 'eg-hurghada', nameAr: 'الغردقة', nameEn: 'Hurghada', lat: 27.2579, lng: 33.8116}],
    },
    {
      id: 'eg-new-valley',
      regionNameAr: 'محافظة الوادي الجديد',
      cities: [{id: 'eg-kharga', nameAr: 'الخارجة', nameEn: 'Kharga', lat: 25.44, lng: 30.5586}],
    },
    {
      id: 'eg-north-sinai',
      regionNameAr: 'محافظة شمال سيناء',
      cities: [{id: 'eg-arish', nameAr: 'العريش', nameEn: 'Arish', lat: 31.1321, lng: 33.8033}],
    },
    {
      id: 'eg-south-sinai',
      regionNameAr: 'محافظة جنوب سيناء',
      cities: [
        {id: 'eg-el-tor', nameAr: 'الطور', nameEn: 'El Tor', lat: 28.2417, lng: 33.6222},
        {id: 'eg-sharm', nameAr: 'شرم الشيخ', nameEn: 'Sharm El Sheikh', lat: 27.9158, lng: 34.33},
      ],
    },
  ],

  // Saudi Arabia — All 13 Administrative Regions
  SA: [
    {
      id: 'sa-riyadh',
      regionNameAr: 'منطقة الرياض',
      cities: [
        {id: 'sa-riyadh-city', nameAr: 'الرياض', nameEn: 'Riyadh', lat: 24.7136, lng: 46.6753},
        {id: 'sa-kharj', nameAr: 'الخرج', nameEn: 'Al Kharj', lat: 24.1556, lng: 47.312},
      ],
    },
    {
      id: 'sa-makkah',
      regionNameAr: 'منطقة مكة المكرمة',
      cities: [
        {id: 'sa-makkah-city', nameAr: 'مكة المكرمة', nameEn: 'Makkah', lat: 21.3891, lng: 39.8579},
        {id: 'sa-jeddah-city', nameAr: 'جدة', nameEn: 'Jeddah', lat: 21.4858, lng: 39.1925},
        {id: 'sa-taif-city', nameAr: 'الطائف', nameEn: 'Taif', lat: 21.2854, lng: 40.4262},
      ],
    },
    {
      id: 'sa-madinah',
      regionNameAr: 'منطقة المدينة المنورة',
      cities: [
        {id: 'sa-madinah-city', nameAr: 'المدينة المنورة', nameEn: 'Madinah', lat: 24.5247, lng: 39.5692},
        {id: 'sa-yanbu', nameAr: 'ينبع', nameEn: 'Yanbu', lat: 24.0232, lng: 38.19},
      ],
    },
    {
      id: 'sa-qassim',
      regionNameAr: 'منطقة القصيم',
      cities: [
        {id: 'sa-buraidah', nameAr: 'بريدة', nameEn: 'Buraidah', lat: 26.326, lng: 43.975},
        {id: 'sa-unaizah', nameAr: 'عنيزة', nameEn: 'Unaizah', lat: 26.084, lng: 43.9935},
      ],
    },
    {
      id: 'sa-eastern',
      regionNameAr: 'المنطقة الشرقية',
      cities: [
        {id: 'sa-dammam-city', nameAr: 'الدمام', nameEn: 'Dammam', lat: 26.4207, lng: 50.0888},
        {id: 'sa-khobar', nameAr: 'الخبر', nameEn: 'Khobar', lat: 26.2172, lng: 50.1971},
        {id: 'sa-ahsa', nameAr: 'الأحساء', nameEn: 'Al Ahsa', lat: 25.3833, lng: 49.5833},
        {id: 'sa-jubail', nameAr: 'الجبيل', nameEn: 'Jubail', lat: 27.0174, lng: 49.6225},
      ],
    },
    {
      id: 'sa-asir',
      regionNameAr: 'منطقة عسير',
      cities: [
        {id: 'sa-abha', nameAr: 'أبها', nameEn: 'Abha', lat: 18.2164, lng: 42.5053},
        {id: 'sa-khamis', nameAr: 'خميس مشيط', nameEn: 'Khamis Mushait', lat: 18.3093, lng: 42.7662},
      ],
    },
    {
      id: 'sa-tabuk',
      regionNameAr: 'منطقة تبوك',
      cities: [{id: 'sa-tabuk-city', nameAr: 'تبوك', nameEn: 'Tabuk', lat: 28.3835, lng: 36.5662}],
    },
    {
      id: 'sa-hail',
      regionNameAr: 'منطقة حائل',
      cities: [{id: 'sa-hail-city', nameAr: 'حائل', nameEn: 'Hail', lat: 27.5114, lng: 41.7208}],
    },
    {
      id: 'sa-northern-borders',
      regionNameAr: 'منطقة الحدود الشمالية',
      cities: [{id: 'sa-arar', nameAr: 'عرعر', nameEn: 'Arar', lat: 30.9753, lng: 41.0381}],
    },
    {
      id: 'sa-jazan',
      regionNameAr: 'منطقة جازان',
      cities: [{id: 'sa-jazan-city', nameAr: 'جازان', nameEn: 'Jazan', lat: 16.8894, lng: 42.5706}],
    },
    {
      id: 'sa-najran',
      regionNameAr: 'منطقة نجران',
      cities: [{id: 'sa-najran-city', nameAr: 'نجران', nameEn: 'Najran', lat: 17.5656, lng: 44.2289}],
    },
    {
      id: 'sa-baha',
      regionNameAr: 'منطقة الباحة',
      cities: [{id: 'sa-baha-city', nameAr: 'الباحة', nameEn: 'Al Baha', lat: 20.0129, lng: 41.4677}],
    },
    {
      id: 'sa-jouf',
      regionNameAr: 'منطقة الجوف',
      cities: [{id: 'sa-sakaka', nameAr: 'سكاكا', nameEn: 'Sakaka', lat: 29.9697, lng: 40.2064}],
    },
  ],

  // UAE — 7 Emirates
  AE: [
    {id: 'ae-abudhabi', regionNameAr: 'إمارة أبوظبي', cities: [
      {id: 'ae-abudhabi-city', nameAr: 'أبوظبي', nameEn: 'Abu Dhabi', lat: 24.4539, lng: 54.3773},
      {id: 'ae-alain', nameAr: 'العين', nameEn: 'Al Ain', lat: 24.1302, lng: 55.8023},
    ]},
    {id: 'ae-dubai', regionNameAr: 'إمارة دبي', cities: [{id: 'ae-dubai-city', nameAr: 'دبي', nameEn: 'Dubai', lat: 25.2048, lng: 55.2708}]},
    {id: 'ae-sharjah', regionNameAr: 'إمارة الشارقة', cities: [{id: 'ae-sharjah-city', nameAr: 'الشارقة', nameEn: 'Sharjah', lat: 25.3463, lng: 55.4209}]},
    {id: 'ae-ajman', regionNameAr: 'إمارة عجمان', cities: [{id: 'ae-ajman-city', nameAr: 'عجمان', nameEn: 'Ajman', lat: 25.4052, lng: 55.5136}]},
    {id: 'ae-uaq', regionNameAr: 'إمارة أم القيوين', cities: [{id: 'ae-uaq-city', nameAr: 'أم القيوين', nameEn: 'Umm Al Quwain', lat: 25.5647, lng: 55.5552}]},
    {id: 'ae-rak', regionNameAr: 'إمارة رأس الخيمة', cities: [{id: 'ae-rak-city', nameAr: 'رأس الخيمة', nameEn: 'Ras Al Khaimah', lat: 25.7895, lng: 55.9432}]},
    {id: 'ae-fujairah', regionNameAr: 'إمارة الفجيرة', cities: [{id: 'ae-fujairah-city', nameAr: 'الفجيرة', nameEn: 'Fujairah', lat: 25.1288, lng: 56.3265}]},
  ],

  KW: [
    {id: 'kw-capital', regionNameAr: 'محافظة العاصمة', cities: [{id: 'kw-city', nameAr: 'مدينة الكويت', nameEn: 'Kuwait City', lat: 29.3759, lng: 47.9774}]},
    {id: 'kw-hawalli', regionNameAr: 'محافظة حولي', cities: [{id: 'kw-salmiya', nameAr: 'السالمية', nameEn: 'Salmiya', lat: 29.3339, lng: 48.0761}]},
    {id: 'kw-ahmadi', regionNameAr: 'محافظة الأحمدي', cities: [{id: 'kw-ahmadi-city', nameAr: 'الأحمدي', nameEn: 'Al Ahmadi', lat: 29.0769, lng: 48.0838}]},
    {id: 'kw-jahra', regionNameAr: 'محافظة الجهراء', cities: [{id: 'kw-jahra-city', nameAr: 'الجهراء', nameEn: 'Al Jahra', lat: 29.3375, lng: 47.6581}]},
    {id: 'kw-farwaniya', regionNameAr: 'محافظة الفروانية', cities: [{id: 'kw-farwaniya-city', nameAr: 'الفروانية', nameEn: 'Al Farwaniyah', lat: 29.2775, lng: 47.9586}]},
    {id: 'kw-mubarak', regionNameAr: 'محافظة مبارك الكبير', cities: [{id: 'kw-mubarak-city', nameAr: 'مبارك الكبير', nameEn: 'Mubarak Al-Kabeer', lat: 29.2572, lng: 48.0572}]},
  ],

  QA: [
    {id: 'qa-doha', regionNameAr: 'بلدية الدوحة', cities: [{id: 'qa-doha-city', nameAr: 'الدوحة', nameEn: 'Doha', lat: 25.2854, lng: 51.531}]},
    {id: 'qa-rayyan', regionNameAr: 'بلدية الريان', cities: [{id: 'qa-rayyan-city', nameAr: 'الريان', nameEn: 'Al Rayyan', lat: 25.2522, lng: 51.4393}]},
    {id: 'qa-wakrah', regionNameAr: 'بلدية الوكرة', cities: [{id: 'qa-wakrah-city', nameAr: 'الوكرة', nameEn: 'Al Wakrah', lat: 25.1715, lng: 51.6034}]},
    {id: 'qa-khor', regionNameAr: 'بلدية الخور', cities: [{id: 'qa-khor-city', nameAr: 'الخور', nameEn: 'Al Khor', lat: 25.6804, lng: 51.4969}]},
  ],

  BH: [
    {id: 'bh-capital', regionNameAr: 'محافظة العاصمة', cities: [{id: 'bh-manama', nameAr: 'المنامة', nameEn: 'Manama', lat: 26.2285, lng: 50.586}]},
    {id: 'bh-muharraq', regionNameAr: 'محافظة المحرق', cities: [{id: 'bh-muharraq-city', nameAr: 'المحرق', nameEn: 'Muharraq', lat: 26.2572, lng: 50.6119}]},
    {id: 'bh-northern', regionNameAr: 'المحافظة الشمالية', cities: [{id: 'bh-budaiya', nameAr: 'البديع', nameEn: 'Budaiya', lat: 26.2156, lng: 50.4536}]},
    {id: 'bh-southern', regionNameAr: 'المحافظة الجنوبية', cities: [{id: 'bh-riffa', nameAr: 'الرفاع', nameEn: 'Riffa', lat: 26.13, lng: 50.555}]},
  ],

  OM: [
    {id: 'om-muscat', regionNameAr: 'محافظة مسقط', cities: [{id: 'om-muscat-city', nameAr: 'مسقط', nameEn: 'Muscat', lat: 23.588, lng: 58.3829}]},
    {id: 'om-dhofar', regionNameAr: 'محافظة ظفار', cities: [{id: 'om-salalah', nameAr: 'صلالة', nameEn: 'Salalah', lat: 17.0151, lng: 54.0924}]},
    {id: 'om-batinah', regionNameAr: 'محافظة شمال الباطنة', cities: [{id: 'om-sohar', nameAr: 'صحار', nameEn: 'Sohar', lat: 24.3643, lng: 56.7468}]},
    {id: 'om-dakhiliyah', regionNameAr: 'محافظة الداخلية', cities: [{id: 'om-nizwa', nameAr: 'نزوى', nameEn: 'Nizwa', lat: 22.9333, lng: 57.5333}]},
  ],

  JO: [
    {id: 'jo-amman', regionNameAr: 'محافظة العاصمة', cities: [{id: 'jo-amman-city', nameAr: 'عمّان', nameEn: 'Amman', lat: 31.9454, lng: 35.9284}]},
    {id: 'jo-irbid', regionNameAr: 'محافظة إربد', cities: [{id: 'jo-irbid-city', nameAr: 'إربد', nameEn: 'Irbid', lat: 32.5568, lng: 35.8469}]},
    {id: 'jo-zarqa', regionNameAr: 'محافظة الزرقاء', cities: [{id: 'jo-zarqa-city', nameAr: 'الزرقاء', nameEn: 'Zarqa', lat: 32.0728, lng: 36.088}]},
    {id: 'jo-aqaba', regionNameAr: 'محافظة العقبة', cities: [{id: 'jo-aqaba-city', nameAr: 'العقبة', nameEn: 'Aqaba', lat: 29.5321, lng: 35.0063}]},
    {id: 'jo-karak', regionNameAr: 'محافظة الكرك', cities: [{id: 'jo-karak-city', nameAr: 'الكرك', nameEn: 'Karak', lat: 31.1853, lng: 35.7048}]},
  ],

  PS: [
    {id: 'ps-jerusalem', regionNameAr: 'محافظة القدس', cities: [{id: 'ps-jerusalem-city', nameAr: 'القدس', nameEn: 'Jerusalem', lat: 31.7683, lng: 35.2137}]},
    {id: 'ps-gaza', regionNameAr: 'قطاع غزة', cities: [
      {id: 'ps-gaza-city', nameAr: 'غزة', nameEn: 'Gaza', lat: 31.5017, lng: 34.4668, timezone: 'Asia/Gaza'},
      {id: 'ps-khan-yunis', nameAr: 'خان يونس', nameEn: 'Khan Yunis', lat: 31.3462, lng: 34.306, timezone: 'Asia/Gaza'},
    ]},
    {id: 'ps-ramallah', regionNameAr: 'محافظة رام الله والبيرة', cities: [{id: 'ps-ramallah-city', nameAr: 'رام الله', nameEn: 'Ramallah', lat: 31.9038, lng: 35.2034, timezone: 'Asia/Hebron'}]},
    {id: 'ps-nablus', regionNameAr: 'محافظة نابلس', cities: [{id: 'ps-nablus-city', nameAr: 'نابلس', nameEn: 'Nablus', lat: 32.2211, lng: 35.2544, timezone: 'Asia/Hebron'}]},
    {id: 'ps-hebron', regionNameAr: 'محافظة الخليل', cities: [{id: 'ps-hebron-city', nameAr: 'الخليل', nameEn: 'Hebron', lat: 31.5326, lng: 35.0998, timezone: 'Asia/Hebron'}]},
  ],

  LB: [
    {id: 'lb-beirut', regionNameAr: 'محافظة بيروت', cities: [{id: 'lb-beirut-city', nameAr: 'بيروت', nameEn: 'Beirut', lat: 33.8938, lng: 35.5018}]},
    {id: 'lb-north', regionNameAr: 'محافظة الشمال', cities: [{id: 'lb-tripoli', nameAr: 'طرابلس', nameEn: 'Tripoli', lat: 34.4367, lng: 35.8497}]},
    {id: 'lb-south', regionNameAr: 'محافظة الجنوب', cities: [{id: 'lb-sidon', nameAr: 'صيدا', nameEn: 'Sidon', lat: 33.5571, lng: 35.3729}]},
  ],

  SY: [
    {id: 'sy-damascus', regionNameAr: 'محافظة دمشق', cities: [{id: 'sy-damascus-city', nameAr: 'دمشق', nameEn: 'Damascus', lat: 33.5138, lng: 36.2765}]},
    {id: 'sy-aleppo', regionNameAr: 'محافظة حلب', cities: [{id: 'sy-aleppo-city', nameAr: 'حلب', nameEn: 'Aleppo', lat: 36.2021, lng: 37.1343}]},
    {id: 'sy-homs', regionNameAr: 'محافظة حمص', cities: [{id: 'sy-homs-city', nameAr: 'حمص', nameEn: 'Homs', lat: 34.7324, lng: 36.7137}]},
    {id: 'sy-latakia', regionNameAr: 'محافظة اللاذقية', cities: [{id: 'sy-latakia-city', nameAr: 'اللاذقية', nameEn: 'Latakia', lat: 35.5317, lng: 35.7901}]},
  ],

  IQ: [
    {id: 'iq-baghdad', regionNameAr: 'محافظة بغداد', cities: [{id: 'iq-baghdad-city', nameAr: 'بغداد', nameEn: 'Baghdad', lat: 33.3152, lng: 44.3661}]},
    {id: 'iq-basra', regionNameAr: 'محافظة البصرة', cities: [{id: 'iq-basra-city', nameAr: 'البصرة', nameEn: 'Basra', lat: 30.5085, lng: 47.7804}]},
    {id: 'iq-nineveh', regionNameAr: 'محافظة نينوى', cities: [{id: 'iq-mosul', nameAr: 'الموصل', nameEn: 'Mosul', lat: 36.3489, lng: 43.1577}]},
    {id: 'iq-erbil', regionNameAr: 'محافظة أربيل', cities: [{id: 'iq-erbil-city', nameAr: 'أربيل', nameEn: 'Erbil', lat: 36.1911, lng: 44.0092}]},
  ],

  YE: [
    {id: 'ye-sanaa', regionNameAr: 'أمانة العاصمة', cities: [{id: 'ye-sanaa-city', nameAr: 'صنعاء', nameEn: 'Sanaa', lat: 15.3694, lng: 44.191}]},
    {id: 'ye-aden', regionNameAr: 'محافظة عدن', cities: [{id: 'ye-aden-city', nameAr: 'عدن', nameEn: 'Aden', lat: 12.7855, lng: 45.0187}]},
    {id: 'ye-taiz', regionNameAr: 'محافظة تعز', cities: [{id: 'ye-taiz-city', nameAr: 'تعز', nameEn: 'Taiz', lat: 13.5795, lng: 44.0209}]},
    {id: 'ye-hadramaut', regionNameAr: 'محافظة حضرموت', cities: [{id: 'ye-mukalla', nameAr: 'المكلا', nameEn: 'Al Mukalla', lat: 14.5425, lng: 49.1242}]},
  ],

  SD: [
    {id: 'sd-khartoum', regionNameAr: 'ولاية الخرطوم', cities: [
      {id: 'sd-khartoum-city', nameAr: 'الخرطوم', nameEn: 'Khartoum', lat: 15.5007, lng: 32.5599},
      {id: 'sd-omdurman', nameAr: 'أم درمان', nameEn: 'Omdurman', lat: 15.6445, lng: 32.4777},
    ]},
    {id: 'sd-redsea', regionNameAr: 'ولاية البحر الأحمر', cities: [{id: 'sd-portsudan', nameAr: 'بورتسودان', nameEn: 'Port Sudan', lat: 19.6158, lng: 37.2164}]},
  ],

  LY: [
    {id: 'ly-tripoli', regionNameAr: 'طرابلس', cities: [{id: 'ly-tripoli-city', nameAr: 'طرابلس', nameEn: 'Tripoli', lat: 32.8872, lng: 13.1913}]},
    {id: 'ly-benghazi', regionNameAr: 'بنغازي', cities: [{id: 'ly-benghazi-city', nameAr: 'بنغازي', nameEn: 'Benghazi', lat: 32.1194, lng: 20.0868}]},
    {id: 'ly-misrata', regionNameAr: 'مصراتة', cities: [{id: 'ly-misrata-city', nameAr: 'مصراتة', nameEn: 'Misrata', lat: 32.3754, lng: 15.0925}]},
  ],

  TN: [
    {id: 'tn-tunis', regionNameAr: 'ولاية تونس', cities: [{id: 'tn-tunis-city', nameAr: 'تونس', nameEn: 'Tunis', lat: 36.8065, lng: 10.1815}]},
    {id: 'tn-sfax', regionNameAr: 'ولاية صفاقس', cities: [{id: 'tn-sfax-city', nameAr: 'صفاقس', nameEn: 'Sfax', lat: 34.7406, lng: 10.7603}]},
    {id: 'tn-sousse', regionNameAr: 'ولاية سوسة', cities: [{id: 'tn-sousse-city', nameAr: 'سوسة', nameEn: 'Sousse', lat: 35.8256, lng: 10.6084}]},
  ],

  DZ: [
    {id: 'dz-algiers', regionNameAr: 'ولاية الجزائر', cities: [{id: 'dz-algiers-city', nameAr: 'الجزائر', nameEn: 'Algiers', lat: 36.7538, lng: 3.0588}]},
    {id: 'dz-oran', regionNameAr: 'ولاية وهران', cities: [{id: 'dz-oran-city', nameAr: 'وهران', nameEn: 'Oran', lat: 35.6971, lng: -0.6308}]},
    {id: 'dz-constantine', regionNameAr: 'ولاية قسنطينة', cities: [{id: 'dz-constantine-city', nameAr: 'قسنطينة', nameEn: 'Constantine', lat: 36.365, lng: 6.6147}]},
  ],

  MA: [
    {id: 'ma-rabat', regionNameAr: 'جهة الرباط سلا القنيطرة', cities: [{id: 'ma-rabat-city', nameAr: 'الرباط', nameEn: 'Rabat', lat: 34.0209, lng: -6.8416}]},
    {id: 'ma-casablanca', regionNameAr: 'جهة الدار البيضاء سطات', cities: [{id: 'ma-casa-city', nameAr: 'الدار البيضاء', nameEn: 'Casablanca', lat: 33.5731, lng: -7.5898}]},
    {id: 'ma-marrakesh', regionNameAr: 'جهة مراكش آسفي', cities: [{id: 'ma-marrakesh-city', nameAr: 'مراكش', nameEn: 'Marrakesh', lat: 31.6295, lng: -7.9811}]},
    {id: 'ma-fes', regionNameAr: 'جهة فاس مكناس', cities: [{id: 'ma-fes-city', nameAr: 'فاس', nameEn: 'Fes', lat: 34.0181, lng: -5.0078}]},
    {id: 'ma-tangier', regionNameAr: 'جهة طنجة تطوان الحسيمة', cities: [{id: 'ma-tangier-city', nameAr: 'طنجة', nameEn: 'Tangier', lat: 35.7595, lng: -5.834}]},
  ],

  // Key Global Countries Offline Regions
  GB: [
    {id: 'gb-london', regionNameAr: 'إنجلترا — لندن الكبرى', cities: [{id: 'gb-london-city', nameAr: 'لندن', nameEn: 'London', lat: 51.5072, lng: -0.1276, timezone: 'Europe/London'}]},
    {id: 'gb-west-midlands', regionNameAr: 'إنجلترا — ويست ميدلاندز', cities: [{id: 'gb-birmingham', nameAr: 'برمنغهام', nameEn: 'Birmingham', lat: 52.4862, lng: -1.8904, timezone: 'Europe/London'}]},
    {id: 'gb-manchester', regionNameAr: 'إنجلترا — مانشستر الكبرى', cities: [{id: 'gb-manchester-city', nameAr: 'مانشستر', nameEn: 'Manchester', lat: 53.4808, lng: -2.2426, timezone: 'Europe/London'}]},
    {id: 'gb-scotland', regionNameAr: 'اسكتلندا', cities: [{id: 'gb-edinburgh', nameAr: 'إدنبرة', nameEn: 'Edinburgh', lat: 55.9533, lng: -3.1883, timezone: 'Europe/London'}]},
  ],

  US: [
    {id: 'us-ny', regionNameAr: 'نيويورك', cities: [{id: 'us-nyc', nameAr: 'نيويورك', nameEn: 'New York', lat: 40.7128, lng: -74.006, timezone: 'America/New_York'}]},
    {id: 'us-dc', regionNameAr: 'واشنطن العاصمة', cities: [{id: 'us-dc-city', nameAr: 'واشنطن', nameEn: 'Washington', lat: 38.9072, lng: -77.0369, timezone: 'America/New_York'}]},
    {id: 'us-il', regionNameAr: 'إلينوي', cities: [{id: 'us-chicago', nameAr: 'شيكاغو', nameEn: 'Chicago', lat: 41.8781, lng: -87.6298, timezone: 'America/Chicago'}]},
    {id: 'us-mi', regionNameAr: 'ميشيغان', cities: [{id: 'us-dearborn', nameAr: 'ديربورن / ديترويت', nameEn: 'Detroit', lat: 42.3314, lng: -83.0458, timezone: 'America/Detroit'}]},
    {id: 'us-tx', regionNameAr: 'تكساس', cities: [{id: 'us-houston', nameAr: 'هيوستن', nameEn: 'Houston', lat: 29.7604, lng: -95.3698, timezone: 'America/Chicago'}]},
    {id: 'us-ca', regionNameAr: 'كاليفورنيا', cities: [{id: 'us-la', nameAr: 'لوس أنجلوس', nameEn: 'Los Angeles', lat: 34.0522, lng: -118.2437, timezone: 'America/Los_Angeles'}]},
  ],

  CA: [
    {id: 'ca-on', regionNameAr: 'أونتاريو', cities: [
      {id: 'ca-toronto', nameAr: 'تورونتو', nameEn: 'Toronto', lat: 43.6532, lng: -79.3832, timezone: 'America/Toronto'},
      {id: 'ca-ottawa', nameAr: 'أوتاوا', nameEn: 'Ottawa', lat: 45.4215, lng: -75.6972, timezone: 'America/Toronto'},
    ]},
    {id: 'ca-qc', regionNameAr: 'كيبك', cities: [{id: 'ca-montreal', nameAr: 'مونتريال', nameEn: 'Montreal', lat: 45.5017, lng: -73.5673, timezone: 'America/Toronto'}]},
    {id: 'ca-bc', regionNameAr: 'كولومبيا البريطانية', cities: [{id: 'ca-vancouver', nameAr: 'فانكوفر', nameEn: 'Vancouver', lat: 49.2827, lng: -123.1207, timezone: 'America/Vancouver'}]},
  ],

  JP: [
    {id: 'jp-tokyo', regionNameAr: 'طوكيو', cities: [{id: 'jp-tokyo-city', nameAr: 'طوكيو', nameEn: 'Tokyo', lat: 35.6762, lng: 139.6503, timezone: 'Asia/Tokyo'}]},
    {id: 'jp-osaka', regionNameAr: 'أوساكا', cities: [{id: 'jp-osaka-city', nameAr: 'أوساكا', nameEn: 'Osaka', lat: 34.6937, lng: 135.5023, timezone: 'Asia/Tokyo'}]},
    {id: 'jp-kyoto', regionNameAr: 'كيوتو', cities: [{id: 'jp-kyoto-city', nameAr: 'كيوتو', nameEn: 'Kyoto', lat: 35.0116, lng: 135.7681, timezone: 'Asia/Tokyo'}]},
  ],

  TR: [
    {id: 'tr-istanbul', regionNameAr: 'ولاية إسطنبول', cities: [{id: 'tr-istanbul-city', nameAr: 'إسطنبول', nameEn: 'Istanbul', lat: 41.0082, lng: 28.9784, timezone: 'Europe/Istanbul'}]},
    {id: 'tr-ankara', regionNameAr: 'ولاية أنقرة', cities: [{id: 'tr-ankara-city', nameAr: 'أنقرة', nameEn: 'Ankara', lat: 39.9334, lng: 32.8597, timezone: 'Europe/Istanbul'}]},
    {id: 'tr-izmir', regionNameAr: 'ولاية إزمير', cities: [{id: 'tr-izmir-city', nameAr: 'إزمير', nameEn: 'Izmir', lat: 38.4237, lng: 27.1428, timezone: 'Europe/Istanbul'}]},
    {id: 'tr-konya', regionNameAr: 'ولاية قونية', cities: [{id: 'tr-konya-city', nameAr: 'قونية', nameEn: 'Konya', lat: 37.8746, lng: 32.4932, timezone: 'Europe/Istanbul'}]},
  ],

  FR: [
    {id: 'fr-idf', regionNameAr: 'إيل دو فرانس', cities: [{id: 'fr-paris', nameAr: 'باريس', nameEn: 'Paris', lat: 48.8566, lng: 2.3522, timezone: 'Europe/Paris'}]},
    {id: 'fr-lyon', regionNameAr: 'أوفيرن رون ألب', cities: [{id: 'fr-lyon-city', nameAr: 'ليون', nameEn: 'Lyon', lat: 45.764, lng: 4.8357, timezone: 'Europe/Paris'}]},
    {id: 'fr-marseille', regionNameAr: 'بروفانس ألب كوت دازور', cities: [{id: 'fr-marseille-city', nameAr: 'مارسيليا', nameEn: 'Marseille', lat: 43.2965, lng: 5.3698, timezone: 'Europe/Paris'}]},
  ],

  DE: [
    {id: 'de-berlin', regionNameAr: 'برلين', cities: [{id: 'de-berlin-city', nameAr: 'برلين', nameEn: 'Berlin', lat: 52.52, lng: 13.405, timezone: 'Europe/Berlin'}]},
    {id: 'de-munich', regionNameAr: 'بافاريا', cities: [{id: 'de-munich-city', nameAr: 'ميونخ', nameEn: 'Munich', lat: 48.1351, lng: 11.582, timezone: 'Europe/Berlin'}]},
    {id: 'de-frankfurt', regionNameAr: 'هيسن', cities: [{id: 'de-frankfurt-city', nameAr: 'فرانكفورت', nameEn: 'Frankfurt', lat: 50.1109, lng: 8.6821, timezone: 'Europe/Berlin'}]},
  ],

  MY: [
    {id: 'my-kl', regionNameAr: 'كوالالمبور', cities: [{id: 'my-kl-city', nameAr: 'كوالالمبور', nameEn: 'Kuala Lumpur', lat: 3.139, lng: 101.6869, timezone: 'Asia/Kuala_Lumpur'}]},
    {id: 'my-penang', regionNameAr: 'بينانغ', cities: [{id: 'my-george-town', nameAr: 'جورج تاون', nameEn: 'George Town', lat: 5.4141, lng: 100.3288, timezone: 'Asia/Kuala_Lumpur'}]},
  ],

  ID: [
    {id: 'id-jakarta', regionNameAr: 'جاكرتا', cities: [{id: 'id-jakarta-city', nameAr: 'جاكرتا', nameEn: 'Jakarta', lat: -6.2088, lng: 106.8456, timezone: 'Asia/Jakarta'}]},
    {id: 'id-surabaya', regionNameAr: 'جاوة الشرقية', cities: [{id: 'id-surabaya-city', nameAr: 'سورابايا', nameEn: 'Surabaya', lat: -7.2575, lng: 112.7521, timezone: 'Asia/Jakarta'}]},
  ],

  SG: [
    {id: 'sg-central', regionNameAr: 'سنغافورة', cities: [{id: 'sg-city', nameAr: 'سنغافورة', nameEn: 'Singapore', lat: 1.3521, lng: 103.8198, timezone: 'Asia/Singapore'}]},
  ],

  PK: [
    {id: 'pk-islamabad', regionNameAr: 'إقليم العاصمة إسلام آباد', cities: [{id: 'pk-isb', nameAr: 'إسلام آباد', nameEn: 'Islamabad', lat: 33.6844, lng: 73.0479, timezone: 'Asia/Karachi'}]},
    {id: 'pk-punjab', regionNameAr: 'البنجاب', cities: [{id: 'pk-lahore', nameAr: 'لاهور', nameEn: 'Lahore', lat: 31.5204, lng: 74.3587, timezone: 'Asia/Karachi'}]},
    {id: 'pk-sindh', regionNameAr: 'السند', cities: [{id: 'pk-karachi', nameAr: 'كراتشي', nameEn: 'Karachi', lat: 24.8607, lng: 67.0011, timezone: 'Asia/Karachi'}]},
  ],
};

export function getBundledRegionsForCountry(countryCode: string): WorldRegionGroup[] {
  const iso = countryCode.trim().toUpperCase();
  const bundled = BUNDLED_COUNTRY_REGIONS[iso];
  if (bundled && bundled.length > 0) {
    return bundled.map((r) => ({...r, cities: [...r.cities]}));
  }
  const country = WORLD_COUNTRY_BY_CODE[iso];
  if (!country) return [];
  return [
    {
      id: `${iso.toLowerCase()}-capital`,
      regionNameAr: country.capitalAr,
      cities: [
        {
          id: `${iso.toLowerCase()}-${normalizeArabicLocationText(country.capitalAr).replace(/\s+/g, '-')}`,
          nameAr: country.capitalAr,
          nameEn: country.capitalAr,
          lat: country.lat,
          lng: country.lng,
          timezone: country.timezone,
        },
      ],
    },
  ];
}

export function buildSavedLocationFromBundled(
  country: WorldCountryEntry,
  regionNameAr: string,
  city: WorldCityEntry,
  source: 'manual' | 'search' | 'gps' = 'manual'
): SavedPrayerLocation {
  return {
    id: city.id,
    countryCode: country.code,
    countryNameAr: country.nameAr,
    regionNameAr,
    cityNameAr: city.nameAr,
    countryAr: country.nameAr,
    countryEn: country.nameEn,
    cityAr: city.nameAr,
    cityEn: city.nameEn,
    lat: city.lat,
    lng: city.lng,
    timezone: city.timezone || country.timezone,
    defaultMethodId: country.defaultMethodId,
    calculationMethod: country.defaultMethod,
    source,
    updatedAt: Date.now(),
  };
}

/** Yields all bundled cities as SavedPrayerLocation entries for instant offline search & Haversine lookup */
export function getAllBundledLocations(): SavedPrayerLocation[] {
  const out: SavedPrayerLocation[] = [];
  for (const country of WORLD_COUNTRIES) {
    const regions = getBundledRegionsForCountry(country.code);
    for (const region of regions) {
      for (const city of region.cities) {
        out.push(buildSavedLocationFromBundled(country, region.regionNameAr, city, 'manual'));
      }
    }
  }
  return out;
}
