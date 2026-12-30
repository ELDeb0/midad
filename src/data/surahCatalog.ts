import type {SurahMeta} from '../types';

/**
 * Canonical 114-surah catalog with 15-line Madani Mushaf page mapping (pages 1–604).
 * Tuple layout: [number, nameAr, nameSimple, nameTranslatedEn, place ('M'|'D'), revOrder, ayahCount, pageStart, pageEnd, juzStart]
 */
type CompactSurah = readonly [
  number,
  string,
  string,
  string,
  'M' | 'D',
  number,
  number,
  number,
  number,
  number,
];

const COMPACT_SURAHS: readonly CompactSurah[] = [
  [1, 'الفاتحة', 'Al-Fatihah', 'The Opening', 'M', 5, 7, 1, 1, 1],
  [2, 'البقرة', 'Al-Baqarah', 'The Cow', 'D', 87, 286, 2, 49, 1],
  [3, 'آل عمران', 'Ali Imran', 'Family of Imran', 'D', 89, 200, 50, 76, 3],
  [4, 'النساء', 'An-Nisa', 'The Women', 'D', 92, 176, 77, 106, 4],
  [5, 'المائدة', 'Al-Maidah', 'The Table Spread', 'D', 112, 120, 106, 127, 6],
  [6, 'الأنعام', 'Al-Anam', 'The Cattle', 'M', 55, 165, 128, 150, 7],
  [7, 'الأعراف', 'Al-Araf', 'The Heights', 'M', 39, 206, 151, 176, 8],
  [8, 'الأنفال', 'Al-Anfal', 'The Spoils of War', 'D', 88, 75, 177, 186, 9],
  [9, 'التوبة', 'At-Tawbah', 'The Repentance', 'D', 113, 129, 187, 207, 10],
  [10, 'يونس', 'Yunus', 'Jonah', 'M', 51, 109, 208, 221, 11],
  [11, 'هود', 'Hud', 'Hud', 'M', 52, 123, 221, 235, 11],
  [12, 'يوسف', 'Yusuf', 'Joseph', 'M', 53, 111, 235, 248, 12],
  [13, 'الرعد', 'Ar-Rad', 'The Thunder', 'D', 96, 43, 249, 255, 13],
  [14, 'إبراهيم', 'Ibrahim', 'Abraham', 'M', 72, 52, 255, 261, 13],
  [15, 'الحجر', 'Al-Hijr', 'The Rocky Tract', 'M', 54, 99, 262, 267, 14],
  [16, 'النحل', 'An-Nahl', 'The Bee', 'M', 70, 128, 267, 281, 14],
  [17, 'الإسراء', 'Al-Isra', 'The Night Journey', 'M', 50, 111, 282, 293, 15],
  [18, 'الكهف', 'Al-Kahf', 'The Cave', 'M', 69, 110, 293, 304, 15],
  [19, 'مريم', 'Maryam', 'Mary', 'M', 44, 98, 305, 312, 16],
  [20, 'طه', 'Taha', 'Ta-Ha', 'M', 45, 135, 312, 321, 16],
  [21, 'الأنبياء', 'Al-Anbiya', 'The Prophets', 'M', 73, 112, 322, 331, 17],
  [22, 'الحج', 'Al-Hajj', 'The Pilgrimage', 'D', 103, 78, 332, 341, 17],
  [23, 'المؤمنون', 'Al-Muminun', 'The Believers', 'M', 74, 118, 342, 349, 18],
  [24, 'النور', 'An-Nur', 'The Light', 'D', 102, 64, 350, 359, 18],
  [25, 'الفرقان', 'Al-Furqan', 'The Criterion', 'M', 42, 77, 359, 366, 18],
  [26, 'الشعراء', 'Ash-Shuara', 'The Poets', 'M', 47, 227, 367, 376, 19],
  [27, 'النمل', 'An-Naml', 'The Ant', 'M', 48, 93, 377, 385, 19],
  [28, 'القصص', 'Al-Qasas', 'The Stories', 'M', 49, 88, 385, 396, 20],
  [29, 'العنكبوت', 'Al-Ankabut', 'The Spider', 'M', 85, 69, 396, 404, 20],
  [30, 'الروم', 'Ar-Rum', 'The Romans', 'M', 84, 60, 404, 410, 21],
  [31, 'لقمان', 'Luqman', 'Luqman', 'M', 57, 34, 411, 414, 21],
  [32, 'السجدة', 'As-Sajdah', 'The Prostration', 'M', 75, 30, 415, 417, 21],
  [33, 'الأحزاب', 'Al-Ahzab', 'The Combined Forces', 'D', 90, 73, 418, 427, 21],
  [34, 'سبأ', 'Saba', 'Sheba', 'M', 58, 54, 428, 434, 22],
  [35, 'فاطر', 'Fatir', 'Originator', 'M', 43, 45, 434, 440, 22],
  [36, 'يس', 'Ya-Sin', 'Ya-Sin', 'M', 41, 83, 440, 445, 22],
  [37, 'الصافات', 'As-Saffat', 'Those Ranged in Ranks', 'M', 56, 182, 446, 452, 23],
  [38, 'ص', 'Sad', 'Sad', 'M', 38, 88, 453, 458, 23],
  [39, 'الزمر', 'Az-Zumar', 'The Troops', 'M', 59, 75, 458, 467, 23],
  [40, 'غافر', 'Ghafir', 'The Forgiver', 'M', 60, 85, 467, 476, 24],
  [41, 'فصلت', 'Fussilat', 'Explained in Detail', 'M', 61, 54, 477, 482, 24],
  [42, 'الشورى', 'Ash-Shura', 'The Consultation', 'M', 62, 53, 483, 489, 25],
  [43, 'الزخرف', 'Az-Zukhruf', 'The Ornaments of Gold', 'M', 63, 89, 489, 495, 25],
  [44, 'الدخان', 'Ad-Dukhan', 'The Smoke', 'M', 64, 59, 496, 498, 25],
  [45, 'الجاثية', 'Al-Jathiyah', 'The Crouching', 'M', 65, 37, 499, 502, 25],
  [46, 'الأحقاف', 'Al-Ahqaf', 'The Wind-Curved Sandhills', 'M', 66, 35, 502, 506, 26],
  [47, 'محمد', 'Muhammad', 'Muhammad', 'D', 95, 38, 507, 510, 26],
  [48, 'الفتح', 'Al-Fath', 'The Victory', 'D', 111, 29, 511, 515, 26],
  [49, 'الحجرات', 'Al-Hujurat', 'The Rooms', 'D', 106, 18, 515, 517, 26],
  [50, 'ق', 'Qaf', 'Qaf', 'M', 34, 45, 518, 520, 26],
  [51, 'الذاريات', 'Adh-Dhariyat', 'The Winnowing Winds', 'M', 67, 60, 520, 523, 26],
  [52, 'الطور', 'At-Tur', 'The Mount', 'M', 76, 49, 523, 525, 27],
  [53, 'النجم', 'An-Najm', 'The Star', 'M', 23, 62, 526, 528, 27],
  [54, 'القمر', 'Al-Qamar', 'The Moon', 'M', 37, 55, 528, 531, 27],
  [55, 'الرحمن', 'Ar-Rahman', 'The Most Merciful', 'D', 97, 78, 531, 534, 27],
  [56, 'الواقعة', 'Al-Waqiah', 'The Inevitable', 'M', 46, 96, 534, 537, 27],
  [57, 'الحديد', 'Al-Hadid', 'The Iron', 'D', 94, 29, 537, 541, 27],
  [58, 'المجادلة', 'Al-Mujadila', 'The Pleading Woman', 'D', 105, 22, 542, 545, 28],
  [59, 'الحشر', 'Al-Hashr', 'The Exile', 'D', 101, 24, 545, 548, 28],
  [60, 'الممتحنة', 'Al-Mumtahanah', 'She That Is Examined', 'D', 91, 13, 549, 551, 28],
  [61, 'الصف', 'As-Saf', 'The Ranks', 'D', 109, 14, 551, 552, 28],
  [62, 'الجمعة', 'Al-Jumuah', 'The Congregation', 'D', 110, 11, 553, 554, 28],
  [63, 'المنافقون', 'Al-Munafiqun', 'The Hypocrites', 'D', 104, 11, 554, 555, 28],
  [64, 'التغابن', 'At-Taghabun', 'Mutual Disillusion', 'D', 108, 18, 556, 557, 28],
  [65, 'الطلاق', 'At-Talaq', 'The Divorce', 'D', 99, 12, 558, 559, 28],
  [66, 'التحريم', 'At-Tahrim', 'The Prohibition', 'D', 107, 12, 560, 561, 28],
  [67, 'الملك', 'Al-Mulk', 'The Sovereignty', 'M', 77, 30, 562, 564, 29],
  [68, 'القلم', 'Al-Qalam', 'The Pen', 'M', 2, 52, 564, 566, 29],
  [69, 'الحاقة', 'Al-Haqqah', 'The Reality', 'M', 78, 52, 566, 568, 29],
  [70, 'المعارج', 'Al-Maarij', 'The Ascending Stairways', 'M', 79, 44, 568, 570, 29],
  [71, 'نوح', 'Nuh', 'Noah', 'M', 71, 28, 570, 571, 29],
  [72, 'الجن', 'Al-Jinn', 'The Jinn', 'M', 40, 28, 572, 573, 29],
  [73, 'المزمل', 'Al-Muzzammil', 'The Enshrouded One', 'M', 3, 20, 574, 575, 29],
  [74, 'المدثر', 'Al-Muddaththir', 'The Cloaked One', 'M', 4, 56, 575, 577, 29],
  [75, 'القيامة', 'Al-Qiyamah', 'The Resurrection', 'M', 31, 40, 577, 578, 29],
  [76, 'الإنسان', 'Al-Insan', 'The Human', 'D', 98, 31, 578, 580, 29],
  [77, 'المرسلات', 'Al-Mursalat', 'The Emissaries', 'M', 33, 50, 580, 581, 29],
  [78, 'النبأ', 'An-Naba', 'The Tidings', 'M', 80, 40, 582, 583, 30],
  [79, 'النازعات', 'An-Naziat', 'Those Who Drag Forth', 'M', 81, 46, 583, 584, 30],
  [80, 'عبس', 'Abasa', 'He Frowned', 'M', 24, 42, 585, 585, 30],
  [81, 'التكوير', 'At-Takwir', 'The Overthrowing', 'M', 7, 29, 586, 586, 30],
  [82, 'الانفطار', 'Al-Infitar', 'The Cleaving', 'M', 82, 19, 587, 587, 30],
  [83, 'المطففين', 'Al-Mutaffifin', 'The Defrauding', 'M', 86, 36, 587, 589, 30],
  [84, 'الانشقاق', 'Al-Inshiqaq', 'The Sundering', 'M', 83, 25, 589, 589, 30],
  [85, 'البروج', 'Al-Buruj', 'The Mansions of Stars', 'M', 27, 22, 590, 590, 30],
  [86, 'الطارق', 'At-Tariq', 'The Nightcommer', 'M', 36, 17, 591, 591, 30],
  [87, 'الأعلى', 'Al-Ala', 'The Most High', 'M', 8, 19, 591, 592, 30],
  [88, 'الغاشية', 'Al-Ghashiyah', 'The Overwhelming', 'M', 68, 26, 592, 592, 30],
  [89, 'الفجر', 'Al-Fajr', 'The Dawn', 'M', 10, 30, 593, 594, 30],
  [90, 'البلد', 'Al-Balad', 'The City', 'M', 35, 20, 594, 594, 30],
  [91, 'الشمس', 'Ash-Shams', 'The Sun', 'M', 26, 15, 595, 595, 30],
  [92, 'الليل', 'Al-Layl', 'The Night', 'M', 9, 21, 595, 596, 30],
  [93, 'الضحى', 'Ad-Duhaa', 'The Morning Hours', 'M', 11, 11, 596, 596, 30],
  [94, 'الشرح', 'Ash-Sharh', 'The Relief', 'M', 12, 8, 596, 596, 30],
  [95, 'التين', 'At-Tin', 'The Fig', 'M', 28, 8, 597, 597, 30],
  [96, 'العلق', 'Al-Alaq', 'The Clot', 'M', 1, 19, 597, 597, 30],
  [97, 'القدر', 'Al-Qadr', 'The Power', 'M', 25, 5, 598, 598, 30],
  [98, 'البينة', 'Al-Bayyinah', 'The Clear Proof', 'D', 100, 8, 598, 599, 30],
  [99, 'الزلزلة', 'Az-Zalzalah', 'The Earthquake', 'D', 93, 8, 599, 599, 30],
  [100, 'العاديات', 'Al-Adiyat', 'The Courser', 'M', 14, 11, 599, 600, 30],
  [101, 'القارعة', 'Al-Qariah', 'The Calamity', 'M', 30, 11, 600, 600, 30],
  [102, 'التكاثر', 'At-Takathur', 'The Rivalry', 'M', 16, 8, 600, 600, 30],
  [103, 'العصر', 'Al-Asr', 'The Declining Day', 'M', 13, 3, 601, 601, 30],
  [104, 'الهمزة', 'Al-Humazah', 'The Traducer', 'M', 32, 9, 601, 601, 30],
  [105, 'الفيل', 'Al-Fil', 'The Elephant', 'M', 19, 5, 601, 601, 30],
  [106, 'قريش', 'Quraysh', 'Quraysh', 'M', 29, 4, 602, 602, 30],
  [107, 'الماعون', 'Al-Maun', 'The Small Kindnesses', 'M', 17, 7, 602, 602, 30],
  [108, 'الكوثر', 'Al-Kawthar', 'The Abundance', 'M', 15, 3, 602, 602, 30],
  [109, 'الكافرون', 'Al-Kafirun', 'The Disbelievers', 'M', 18, 6, 603, 603, 30],
  [110, 'النصر', 'An-Nasr', 'The Divine Support', 'D', 114, 3, 603, 603, 30],
  [111, 'المسد', 'Al-Masad', 'The Palm Fiber', 'M', 6, 5, 603, 603, 30],
  [112, 'الإخلاص', 'Al-Ikhlas', 'The Sincerity', 'M', 22, 4, 604, 604, 30],
  [113, 'الفلق', 'Al-Falaq', 'The Daybreak', 'M', 20, 5, 604, 604, 30],
  [114, 'الناس', 'An-Nas', 'Mankind', 'M', 21, 6, 604, 604, 30],
];

export const SURAH_CATALOG: readonly SurahMeta[] = COMPACT_SURAHS.map(
  ([
    number,
    nameAr,
    nameSimple,
    nameTranslatedEn,
    place,
    revelationOrder,
    ayahCount,
    pageStart,
    pageEnd,
    juzStart,
  ]) => ({
    number,
    nameAr,
    nameSimple,
    nameTranslatedEn,
    revelationPlace: place === 'M' ? 'makkah' : 'madinah',
    revelationOrder,
    ayahCount,
    bismillahPre: number !== 1 && number !== 9,
    pages: [pageStart, pageEnd] as [number, number],
    juzStart,
  })
);

/**
 * Madani 15-line Mushaf starting page number for each of the 30 Juz (index 0 = Juz 1).
 */
export const JUZ_START_PAGES: readonly number[] = [
  1, 22, 42, 62, 82, 102, 121, 142, 162, 182,
  201, 222, 242, 262, 282, 302, 322, 342, 362, 382,
  402, 422, 442, 462, 482, 502, 522, 542, 562, 582,
];

export function getSurahMeta(surahNumber: number): SurahMeta | undefined {
  return SURAH_CATALOG.find((s) => s.number === surahNumber);
}

export function getJuzForPage(pageNumber: number): number {
  const clamped = Math.min(604, Math.max(1, Math.round(pageNumber)));
  for (let i = JUZ_START_PAGES.length - 1; i >= 0; i -= 1) {
    if (clamped >= JUZ_START_PAGES[i]) {
      return i + 1;
    }
  }
  return 1;
}

export function getSurahsOnPage(pageNumber: number): SurahMeta[] {
  const clamped = Math.min(604, Math.max(1, Math.round(pageNumber)));
  return SURAH_CATALOG.filter((s) => clamped >= s.pages[0] && clamped <= s.pages[1]);
}
