export type DayPeriod = 'dawn' | 'morning' | 'afternoon' | 'evening' | 'night';

export interface QuickJumpItem {
  id: string;
  labelAr: string;
  pageNumber: number;
  ayahKey?: string;
  isContextualHighlight?: boolean;
}

export interface ContemplationVerse {
  ayahKey: string;
  surahNameAr: string;
  ayahNumber: number;
  pageNumber: number;
  textUthmani: string;
  translationEn: string;
}

/**
 * Curated, verified verses of contemplation ("آية للوقوف") — calm reminders without noise.
 */
export const CONTEMPLATION_VERSES: readonly ContemplationVerse[] = [
  {
    ayahKey: '13:28',
    surahNameAr: 'الرعد',
    ayahNumber: 28,
    pageNumber: 252,
    textUthmani: 'أَلَا بِذِكْرِ ٱللَّهِ تَطْمَئِنُّ ٱلْقُلُوبُ',
    translationEn: 'Unquestionably, by the remembrance of Allah hearts are assured.',
  },
  {
    ayahKey: '2:255',
    surahNameAr: 'البقرة',
    ayahNumber: 255,
    pageNumber: 42,
    textUthmani: 'وَسِعَ كُرْسِيُّهُ ٱلسَّمَـٰوَٰتِ وَٱلْأَرْضَ ۖ وَلَا يَـُٔودُهُۥ حِفْظُهُمَا ۚ وَهُوَ ٱلْعَلِىُّ ٱلْعَظِيمُ',
    translationEn: 'His Kursi extends over the heavens and the earth, and their preservation tires Him not.',
  },
  {
    ayahKey: '94:6',
    surahNameAr: 'الشرح',
    ayahNumber: 6,
    pageNumber: 596,
    textUthmani: 'إِنَّ مَعَ ٱلْعُسْرِ يُسْرًا',
    translationEn: 'Indeed, with hardship [will be] ease.',
  },
  {
    ayahKey: '112:1',
    surahNameAr: 'الإخلاص',
    ayahNumber: 1,
    pageNumber: 604,
    textUthmani: 'قُلْ هُوَ ٱللَّهُ أَحَدٌ ۝ ٱللَّهُ ٱلصَّمَدُ',
    translationEn: 'Say, "He is Allah, [who is] One, Allah, the Eternal Refuge."',
  },
  {
    ayahKey: '1:5',
    surahNameAr: 'الفاتحة',
    ayahNumber: 5,
    pageNumber: 1,
    textUthmani: 'إِيَّاكَ نَعْبُدُ وَإِيَّاكَ نَسْتَعِينُ',
    translationEn: 'It is You we worship and You we ask for help.',
  },
];

export function resolveDayPeriod(hour: number): DayPeriod {
  if (hour >= 4 && hour < 7) return 'dawn';
  if (hour >= 7 && hour < 12) return 'morning';
  if (hour >= 12 && hour < 17) return 'afternoon';
  if (hour >= 17 && hour < 20) return 'evening';
  return 'night';
}

export function getGentleGreeting(date: Date = new Date()): {
  period: DayPeriod;
  greetingAr: string;
  subtitleAr: string;
} {
  const period = resolveDayPeriod(date.getHours());
  const isFriday = date.getDay() === 5;

  if (isFriday) {
    return {
      period,
      greetingAr: 'جمعة مباركة بسكينة',
      subtitleAr: 'يومٌ يطيب فيه نور سورة الكهف وكثرة الصلاة على النبي.',
    };
  }

  switch (period) {
    case 'dawn':
      return {
        period,
        greetingAr: 'نسيم الفجر والقرآن',
        subtitleAr: 'بداية هادئة ليومك مع آيات من كتاب الله.',
      };
    case 'morning':
      return {
        period,
        greetingAr: 'صباح السكينة',
        subtitleAr: 'تلاوة متمهّلة على قدر وقتك اليوم، دون عجلة.',
      };
    case 'afternoon':
      return {
        period,
        greetingAr: 'طاب وقتك بالذكر',
        subtitleAr: 'مساحة صافية للوقوف مع آية وتدبّر معناها.',
      };
    case 'evening':
      return {
        period,
        greetingAr: 'مساء الهدوء',
        subtitleAr: 'استراحة هادئة بين حروف المصحف عند انقضاء النهار.',
      };
    case 'night':
    default:
      return {
        period,
        greetingAr: 'سكون الليل',
        subtitleAr: 'نور خافت وتلاوة مريحة للعين والقلب.',
      };
  }
}

export function getContextualQuickJumps(
  lastReadPage: number,
  lastReadAyahKey: string,
  date: Date = new Date()
): QuickJumpItem[] {
  const isFriday = date.getDay() === 5;
  const period = resolveDayPeriod(date.getHours());
  const isEveningOrNight = period === 'evening' || period === 'night';

  const items: QuickJumpItem[] = [
    {
      id: 'last-read',
      labelAr: 'آخر قراءة',
      pageNumber: lastReadPage,
      ayahKey: lastReadAyahKey,
    },
    {
      id: 'al-kahf',
      labelAr: 'سورة الكهف',
      pageNumber: 293,
      isContextualHighlight: isFriday,
    },
    {
      id: 'ayat-al-kursi',
      labelAr: 'آية الكرسي',
      pageNumber: 42,
      ayahKey: '2:255',
    },
    {
      id: 'al-mulk',
      labelAr: 'سورة الملك',
      pageNumber: 562,
      isContextualHighlight: isEveningOrNight,
    },
  ];

  // Bubble contextually highlighted surah right after "آخر قراءة"
  if (isEveningOrNight && !isFriday) {
    return [items[0], items[3], items[2], items[1]];
  }
  return items;
}

export function getDailyContemplationVerse(date: Date = new Date()): ContemplationVerse {
  const startOfYear = new Date(date.getFullYear(), 0, 0);
  const diffDays = Math.floor((date.getTime() - startOfYear.getTime()) / (1000 * 60 * 60 * 24));
  const index = Math.abs(diffDays) % CONTEMPLATION_VERSES.length;
  return CONTEMPLATION_VERSES[index];
}

export function computeKhatmaPercent(completedPages: number, totalPages: number = 604): number {
  if (totalPages <= 0) return 0;
  const clamped = Math.max(0, Math.min(totalPages, completedPages));
  return Math.round((clamped / totalPages) * 1000) / 10;
}
