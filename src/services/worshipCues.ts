import type {PrayerName} from '../types';

export interface WorshipCue {
  id: string;
  kind: 'fasting' | 'friday' | 'sunnah' | 'night';
  titleAr: string;
  subtitleAr: string;
  /** Optional Surah number to jump straight into reader */
  linkedSurah?: number;
}

export interface DailyReflectionQuote {
  id: string;
  textAr: string;
  sourceAr: string;
  kind: 'verse' | 'hadith';
}

const DAILY_REFLECTIONS: readonly DailyReflectionQuote[] = [
  {
    id: 'q-raad-28',
    textAr: 'أَلَا بِذِكْرِ اللَّهِ تَطْمَئِنُّ الْقُلُوبُ',
    sourceAr: 'سورة الرعد • ٢٨',
    kind: 'verse',
  },
  {
    id: 'q-baqarah-152',
    textAr: 'فَاذْكُرُونِي أَذْكُرْكُمْ وَاشْكُرُوا لِي وَلَا تَكْفُرُونِ',
    sourceAr: 'سورة البقرة • ١٥٢',
    kind: 'verse',
  },
  {
    id: 'q-sharh-5',
    textAr: 'فَإِنَّ مَعَ الْعُسْرِ يُسْرًا ﴿٥﴾ إِنَّ مَعَ الْعُسْرِ يُسْرًا',
    sourceAr: 'سورة الشرح • ٥–٦',
    kind: 'verse',
  },
  {
    id: 'h-adhkar-m',
    textAr: 'أحبُّ الأعمالِ إلى اللهِ أدومُها وإن قلَّ',
    sourceAr: 'صحيح البخاري • ٦٤٦٥',
    kind: 'hadith',
  },
  {
    id: 'h-quran-comfort',
    textAr: 'اقرؤوا القرآنَ؛ فإنَّهُ يأتي يومَ القيامةِ شفيعًا لأصحابِهِ',
    sourceAr: 'صحيح مسلم • ٨٠٤',
    kind: 'hadith',
  },
  {
    id: 'q-talaq-3',
    textAr: 'وَمَن يَتَوَكَّلْ عَلَى اللَّهِ فَهُوَ حَسْبُهُ',
    sourceAr: 'سورة الطلاق • ٣',
    kind: 'verse',
  },
  {
    id: 'h-subhan',
    textAr: 'كلمتانِ خفيفتانِ على اللسانِ، ثقيلتانِ في الميزانِ، حبيبتانِ إلى الرحمنِ: سبحانَ اللهِ وبحمدِهِ، سبحانَ اللهِ العظيمِ',
    sourceAr: 'صحيح البخاري • ٦٤٠٦',
    kind: 'hadith',
  },
  {
    id: 'q-baqarah-286',
    textAr: 'لَا يُكَلِّفُ اللَّهُ نَفْسًا إِلَّا وُسْعَهَا',
    sourceAr: 'سورة البقرة • ٢٨٦',
    kind: 'verse',
  },
];

export interface WorshipCueContext {
  weekdayIndex: number; // 0=Sun .. 5=Fri .. 6=Sat
  hijriDay: number; // 1..30
  hijriMonth: number; // 1=Muharram .. 9=Ramadan .. 10=Shawwal .. 12=Dhul Hijjah
  currentPrayer?: PrayerName | null;
}

/**
 * Pure 100%-offline calm worship encouragement engine.
 * Zero guilt, zero streak pressure, strictly grounded in authentic Sunnah timings.
 */
export function computeWorshipCues(ctx: WorshipCueContext): WorshipCue[] {
  const cues: WorshipCue[] = [];
  const {weekdayIndex, hijriDay, hijriMonth, currentPrayer} = ctx;

  // --- Friday Sunnahs ---
  if (weekdayIndex === 5) {
    cues.push({
      id: 'friday-kahf',
      kind: 'friday',
      titleAr: 'سورة الكهف يوم الجمعة',
      subtitleAr: 'نورٌ ما بين الجمعتين، وأكثروا من الصلاة على النبي صلى الله عليه وسلم.',
      linkedSurah: 18,
    });
    if (currentPrayer === 'asr') {
      cues.push({
        id: 'friday-last-hour',
        kind: 'friday',
        titleAr: 'ساعة الإجابة قبيل المغرب',
        subtitleAr: 'اغتنم آخر ساعة من يوم الجمعة بالدعاء والسكينة.',
      });
    }
  }

  // --- Special Annual Fasting Days ---
  if (hijriMonth === 12 && hijriDay === 9) {
    cues.push({
      id: 'fast-arafah',
      kind: 'fasting',
      titleAr: 'يوم عرفة',
      subtitleAr: 'صيامه لغير الحاج يكفّر السنة الماضية والباقية، وأكثروا فيه من الذكر والدعاء.',
    });
  } else if (hijriMonth === 12 && hijriDay >= 1 && hijriDay <= 8) {
    cues.push({
      id: 'dhul-hijjah-10',
      kind: 'fasting',
      titleAr: 'عشر ذي الحجة المباركة',
      subtitleAr: 'أيامٌ يُحبّ فيها العمل الصالح والذكر والتكبير والصيام.',
    });
  } else if (hijriMonth === 1 && (hijriDay === 9 || hijriDay === 10)) {
    cues.push({
      id: 'fast-ashura',
      kind: 'fasting',
      titleAr: hijriDay === 9 ? 'يوم تاسوعاء' : 'يوم عاشوراء',
      subtitleAr: 'من الأيام الفاضلة التي يُسنّ صيامها شكراً لله.',
    });
  } else if (hijriMonth === 10 && hijriDay >= 2 && hijriDay <= 15) {
    cues.push({
      id: 'fast-shawwal',
      kind: 'fasting',
      titleAr: 'ستّ من شوال',
      subtitleAr: 'من صام رمضان وأتبعه ستّاً من شوال كان كصيام الدهر.',
    });
  }

  // --- White Days (13, 14, 15) outside Ramadan/Eid ---
  if (hijriMonth !== 9 && !(hijriMonth === 12 && hijriDay === 13) && hijriDay >= 13 && hijriDay <= 15) {
    cues.push({
      id: 'fast-white-days',
      kind: 'fasting',
      titleAr: 'الأيام البيض',
      subtitleAr: 'صيام ثلاثة أيام من كل شهر سنّةٌ مباركة تعين على الطمأنينة والبركة.',
    });
  }

  // --- Monday / Thursday fasting ---
  if (hijriMonth !== 9 && (weekdayIndex === 1 || weekdayIndex === 4)) {
    cues.push({
      id: 'fast-mon-thu',
      kind: 'fasting',
      titleAr: weekdayIndex === 1 ? 'صيام الاثنين' : 'صيام الخميس',
      subtitleAr: 'تُعرض الأعمال يومي الاثنين والخميس، فصيامهما فرصةٌ لطيفة لمن تيسّر له.',
    });
  }

  // --- Prayer-window gentle Sunnahs ---
  if (currentPrayer === 'sunrise') {
    cues.push({
      id: 'sunnah-duha',
      kind: 'sunnah',
      titleAr: 'وقت صلاة الضحى',
      subtitleAr: 'ركعتان خفيفتان تؤدّيان صدقة كل مفصل، وتمتد إلى ما قبل الظهر.',
    });
  }

  if (currentPrayer === 'isha') {
    cues.push({
      id: 'night-mulk',
      kind: 'night',
      titleAr: 'سورة الملك قبل النوم',
      subtitleAr: 'وردٌ ليليّ هادئ، وتُتبع بصلاة الوتر ولو ركعة.',
      linkedSurah: 67,
    });
  }

  return cues;
}

export function getDailyReflectionQuote(date: Date = new Date()): DailyReflectionQuote {
  const start = new Date(date.getFullYear(), 0, 0);
  const diff = date.getTime() - start.getTime();
  const dayOfYear = Math.floor(diff / 86_400_000);
  return DAILY_REFLECTIONS[Math.abs(dayOfYear) % DAILY_REFLECTIONS.length];
}

export function getArabicWeekdayName(weekdayIndex: number): string {
  const names = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
  return names[weekdayIndex % 7] ?? 'اليوم';
}
