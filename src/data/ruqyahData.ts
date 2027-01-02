export interface RuqyahQuranPassageRef {
  id: string;
  kind: 'quran';
  surah: number;
  fromAyah: number;
  toAyah: number;
  titleAr: string;
  surahNameAr: string;
  repeatCount: number;
  sourceAr: string;
  virtueAr: string;
  noteAr?: string;
}

export interface RuqyahPropheticDuaItem {
  id: string;
  kind: 'dua';
  titleAr: string;
  textAr: string;
  repeatCount: number;
  sourceAr: string;
  virtueAr: string;
  noteAr?: string;
}

export type RuqyahSequenceItem = RuqyahQuranPassageRef | RuqyahPropheticDuaItem;

export interface SakinaPassageRef {
  id: string;
  group: 'sakina-six' | 'reassurance';
  surah: number;
  fromAyah: number;
  toAyah: number;
  surahNameAr: string;
  themeAr: string;
  reflectionAr: string;
}

export interface RuqyahEtiquetteItem {
  id: string;
  titleAr: string;
  bodyAr: string;
  emphasis?: boolean;
}

/**
 * Sequential Quranic passages in Authentic Ruqyah (Tab 1).
 * Note: ZERO hardcoded Quranic Arabic verse strings live here; all passages are
 * hydrated dynamically at runtime from verified `quranRepository`.
 */
export const RUQYAH_QURAN_PASSAGES: readonly RuqyahQuranPassageRef[] = [
  {
    id: 'rq-fatihah',
    kind: 'quran',
    surah: 1,
    fromAyah: 1,
    toAyah: 7,
    titleAr: 'سورة الفاتحة',
    surahNameAr: 'الفاتحة',
    repeatCount: 1,
    sourceAr: 'القرآن الكريم • سورة الفاتحة (١–٧)',
    virtueAr: 'أمّ الكتاب والسبع المثاني؛ ثبت في الصحيحين أنها رقيةٌ وشافٍ بإذن الله.',
  },
  {
    id: 'rq-kursi',
    kind: 'quran',
    surah: 2,
    fromAyah: 255,
    toAyah: 255,
    titleAr: 'آية الكرسي',
    surahNameAr: 'البقرة',
    repeatCount: 1,
    sourceAr: 'القرآن الكريم • سورة البقرة (٢٥٥)',
    virtueAr: 'أعظم آية في كتاب الله، حرزٌ وحفظٌ وطمأنينة للقلب.',
  },
  {
    id: 'rq-baqarah-end',
    kind: 'quran',
    surah: 2,
    fromAyah: 285,
    toAyah: 286,
    titleAr: 'خواتيم سورة البقرة',
    surahNameAr: 'البقرة',
    repeatCount: 1,
    sourceAr: 'القرآن الكريم • سورة البقرة (٢٨٥–٢٨٦)',
    virtueAr: 'من قرأ الآيتين من آخر سورة البقرة في ليلة كفتاه، كما في الصحيحين.',
  },
  {
    id: 'rq-ikhlas',
    kind: 'quran',
    surah: 112,
    fromAyah: 1,
    toAyah: 4,
    titleAr: 'سورة الإخلاص',
    surahNameAr: 'الإخلاص',
    repeatCount: 3,
    sourceAr: 'القرآن الكريم • سورة الإخلاص (١–٤)',
    virtueAr: 'تعدل ثلث القرآن، وتُقرأ مع المعوذتين ثلاث مرات للتحصين والرقية.',
  },
  {
    id: 'rq-falaq',
    kind: 'quran',
    surah: 113,
    fromAyah: 1,
    toAyah: 5,
    titleAr: 'سورة الفلق',
    surahNameAr: 'الفلق',
    repeatCount: 3,
    sourceAr: 'القرآن الكريم • سورة الفلق (١–٥)',
    virtueAr: 'للاستعاذة برب الفلق من كل شرٍّ وغاسق وحاسد، ثلاث مرات.',
  },
  {
    id: 'rq-nas',
    kind: 'quran',
    surah: 114,
    fromAyah: 1,
    toAyah: 6,
    titleAr: 'سورة الناس',
    surahNameAr: 'الناس',
    repeatCount: 3,
    sourceAr: 'القرآن الكريم • سورة الناس (١–٦)',
    virtueAr: 'ختام المعوذات؛ للاستعاذة برب الناس من الوسواس والأذى، ثلاث مرات.',
  },
];

/**
 * 7 Authentic Prophetic Ruqyah Supplications (verified Hadith attributions).
 */
export const RUQYAH_PROPHETIC_DUAS: readonly RuqyahPropheticDuaItem[] = [
  {
    id: 'rq-dua-kalimat',
    kind: 'dua',
    titleAr: 'الاستعاذة بكلمات الله التامات',
    textAr: 'أَعُوذُ بِكَلِمَاتِ اللهِ التَّامَّاتِ مِنْ شَرِّ مَا خَلَقَ',
    repeatCount: 3,
    sourceAr: 'صحيح مسلم',
    virtueAr: 'تحصينٌ جامعٌ من شرور المخلوقات ومن كل أذى بإذن الله.',
  },
  {
    id: 'rq-dua-jibril',
    kind: 'dua',
    titleAr: 'رقية جبريل عليه السلام',
    textAr:
      'بِسْمِ اللهِ أَرْقِيكَ، مِنْ كُلِّ شَيْءٍ يُؤْذِيكَ، مِنْ شَرِّ كُلِّ نَفْسٍ أَوْ عَيْنِ حَاسِدٍ، اللهُ يَشْفِيكَ، بِسْمِ اللهِ أَرْقِيكَ',
    repeatCount: 3,
    sourceAr: 'صحيح مسلم',
    virtueAr: 'رقيةٌ مأثورة رقى بها جبريلُ عليه السلام النبيَّ ﷺ عند الشكوى.',
  },
  {
    id: 'rq-dua-rabban-nas',
    kind: 'dua',
    titleAr: 'دعاء كشف البأس والشفاء',
    textAr:
      'اللَّهُمَّ رَبَّ النَّاسِ، أَذْهِبِ الْبَاسَ، اشْفِهِ وَأَنْتَ الشَّافِي، لَا شِفَاءَ إِلَّا شِفَاؤُكَ، شِفَاءً لَا يُغَادِرُ سَقَمًا',
    repeatCount: 3,
    sourceAr: 'متفق عليه',
    virtueAr: 'طلب الشفاء التام من الشافي سبحانه مع تفويض الأمر إليه وحده.',
  },
  {
    id: 'rq-dua-pain',
    kind: 'dua',
    titleAr: 'رقية موضع الألم',
    textAr: 'أَعُوذُ بِاللهِ وَقُدْرَتِهِ مِنْ شَرِّ مَا أَجِدُ وَأُحَاذِرُ',
    repeatCount: 7,
    sourceAr: 'صحيح مسلم',
    virtueAr: 'الاستعاذة بعزّة الله وقدرته عند الإحساس بوجع أو ألم في الجسد.',
    noteAr:
      'تُقال «بِسْمِ اللهِ» ثلاث مرات قبلها، ثم هذا الدعاء سبع مرات مع وضع اليد اليمنى على موضع الألم.',
  },
  {
    id: 'rq-dua-tammah',
    kind: 'dua',
    titleAr: 'التحصين من الشيطان والهامة والعين',
    textAr:
      'أَعُوذُ بِكَلِمَاتِ اللهِ التَّامَّةِ مِنْ كُلِّ شَيْطَانٍ وَهَامَّةٍ، وَمِنْ كُلِّ عَيْنٍ لَامَّةٍ',
    repeatCount: 3,
    sourceAr: 'صحيح البخاري',
    virtueAr: 'عوذة النبي ﷺ للحسن والحسين رضي الله عنهما، وإبراهيم عليه السلام لبنيه.',
  },
  {
    id: 'rq-dua-arsh',
    kind: 'dua',
    titleAr: 'دعاء عيادة المريض وطلب الشفاء',
    textAr: 'أَسْأَلُ اللهَ الْعَظِيمَ رَبَّ الْعَرْشِ الْعَظِيمِ أَنْ يَشْفِيَكَ',
    repeatCount: 7,
    sourceAr: 'سنن أبي داود والترمذي',
    virtueAr: 'يُقال سبع مرات للمريض أو لنفسه بنية طلب العافية والفرج من الله.',
  },
  {
    id: 'rq-dua-karb',
    kind: 'dua',
    titleAr: 'دعاء الكرب والطمأنينة',
    textAr:
      'لَا إِلَٰهَ إِلَّا اللهُ الْعَظِيمُ الْحَلِيمُ، لَا إِلَٰهَ إِلَّا اللهُ رَبُّ الْعَرْشِ الْعَظِيمِ، لَا إِلَٰهَ إِلَّا اللهُ رَبُّ السَّمَاوَاتِ وَرَبُّ الْأَرْضِ وَرَبُّ الْعَرْشِ الْكَرِيمِ',
    repeatCount: 1,
    sourceAr: 'متفق عليه',
    virtueAr: 'دعاء الكرب والهمّ وتثبيت القلب بالسكينة عند الضيق والشدائد.',
    noteAr: 'للكرب والطمأنينة وسكينة القلب.',
  },
];

export const RUQYAH_SEQUENCE: readonly RuqyahSequenceItem[] = [
  ...RUQYAH_QURAN_PASSAGES,
  ...RUQYAH_PROPHETIC_DUAS,
];

/**
 * Tab 2 Group 1: آيات السكينة الست — resolved dynamically from quranRepository.
 */
export const SAKINA_GROUP_SIX: readonly SakinaPassageRef[] = [
  {
    id: 'sk-2-248',
    group: 'sakina-six',
    surah: 2,
    fromAyah: 248,
    toAyah: 248,
    surahNameAr: 'البقرة',
    themeAr: 'نزول السكينة بالبشارة والبرهان',
    reflectionAr: 'فيها بيان أن السكينة هبةٌ يودعها الله في قلوب عباده ليثبّت بها اليقين.',
  },
  {
    id: 'sk-9-26',
    group: 'sakina-six',
    surah: 9,
    fromAyah: 26,
    toAyah: 26,
    surahNameAr: 'التوبة',
    themeAr: 'السكينة بعد الضيق والتأييد الخفي',
    reflectionAr: 'يُنزل الله سكينته على المؤمنين حين تضيق الأسباب الظاهرة.',
  },
  {
    id: 'sk-9-40',
    group: 'sakina-six',
    surah: 9,
    fromAyah: 40,
    toAyah: 40,
    surahNameAr: 'التوبة',
    themeAr: '﴿ لَا تَحْزَنْ إِنَّ ٱللَّهَ مَعَنَا ﴾',
    reflectionAr: 'آية المعية الربانية في الغار وما أورثته من طمأنينة راسخة وثبات.',
  },
  {
    id: 'sk-48-4',
    group: 'sakina-six',
    surah: 48,
    fromAyah: 4,
    toAyah: 4,
    surahNameAr: 'الفتح',
    themeAr: 'سكينةٌ تزيد الإيمان',
    reflectionAr: 'السكينة في قلوب المؤمنين سببٌ لازدياد الإيمان والثبات عند المحن.',
  },
  {
    id: 'sk-48-18',
    group: 'sakina-six',
    surah: 48,
    fromAyah: 18,
    toAyah: 18,
    surahNameAr: 'الفتح',
    themeAr: 'الرضا والسكينة والفتح القريب',
    reflectionAr: 'مَن صَدق مع الله أنزل الله عليه السكينة وأثابه فرجاً وفتحاً قريباً.',
  },
  {
    id: 'sk-48-26',
    group: 'sakina-six',
    surah: 48,
    fromAyah: 26,
    toAyah: 26,
    surahNameAr: 'الفتح',
    themeAr: 'تغليب السكينة والوقار على القلب',
    reflectionAr: 'ينزع الله حميّة القلق والانفعال ليحلّ مكانها الوقار والهدوء.',
  },
];

/**
 * Tab 2 Group 2: آيات الطمأنينة وجبر الخاطر — resolved dynamically from quranRepository.
 */
export const SAKINA_GROUP_REASSURANCE: readonly SakinaPassageRef[] = [
  {
    id: 'sr-13-28',
    group: 'reassurance',
    surah: 13,
    fromAyah: 28,
    toAyah: 28,
    surahNameAr: 'الرعد',
    themeAr: 'طمأنينة القلوب بذكر الله',
    reflectionAr: 'لا يسكن اضطراب النفس سكوناً حقيقياً إلا بالاتصال بالله وذكره.',
  },
  {
    id: 'sr-94-5-6',
    group: 'reassurance',
    surah: 94,
    fromAyah: 5,
    toAyah: 6,
    surahNameAr: 'الشرح',
    themeAr: 'اليُسر المصاحب للعُسر',
    reflectionAr: 'وعدٌ إلهيٌّ مؤكد بأن العسر محفوفٌ بيسرين يفرّجان الكرب.',
  },
  {
    id: 'sr-3-173',
    group: 'reassurance',
    surah: 3,
    fromAyah: 173,
    toAyah: 173,
    surahNameAr: 'آل عمران',
    themeAr: 'الكفاية بالتوكل وحسن الظن',
    reflectionAr: 'كلمة الفزع إلى الله: «حسبنا الله ونعم الوكيل» عند اشتداد الخوف.',
  },
  {
    id: 'sr-65-3',
    group: 'reassurance',
    surah: 65,
    fromAyah: 3,
    toAyah: 3,
    surahNameAr: 'الطلاق',
    themeAr: 'التوكل وكفاية الله للعبد',
    reflectionAr: 'من فوّض أمره إلى الله بصدق كفاه الله ما أهمّه وأصلح له شأنه.',
  },
  {
    id: 'sr-2-153',
    group: 'reassurance',
    surah: 2,
    fromAyah: 153,
    toAyah: 153,
    surahNameAr: 'البقرة',
    themeAr: 'الاستعانة بالصبر والصلاة',
    reflectionAr: 'ملاذ المؤمن عند الهموم: صبرٌ جميلٌ وصلاةٌ خاشعة، ومعيّة الله للصابرين.',
  },
  {
    id: 'sr-21-87',
    group: 'reassurance',
    surah: 21,
    fromAyah: 87,
    toAyah: 87,
    surahNameAr: 'الأنبياء',
    themeAr: 'نداء يونس عليه السلام في الظلمات',
    reflectionAr: 'توحيدٌ وتسبيحٌ واعترافٌ بالتقصير يفتح أبواب الفرج في أحلك الشدائد.',
  },
  {
    id: 'sr-39-53',
    group: 'reassurance',
    surah: 39,
    fromAyah: 53,
    toAyah: 53,
    surahNameAr: 'الزمر',
    themeAr: 'سعة الرحمة وعدم القنوط',
    reflectionAr: 'نداء الأمل الدائم: لا تقنط من رحمة الله فإنه يغفر الذنوب جميعاً.',
  },
];

export const ALL_SAKINA_PASSAGES: readonly SakinaPassageRef[] = [
  ...SAKINA_GROUP_SIX,
  ...SAKINA_GROUP_REASSURANCE,
];

/**
 * Tab 3: آداب الرقية وضوابطها — Concise, dignified, grounded guide.
 */
export const RUQYAH_ETIQUETTE_ITEMS: readonly RuqyahEtiquetteItem[] = [
  {
    id: 'et-tawakkul',
    titleAr: 'التوكل وحسن الظن بالله',
    bodyAr:
      'الشفاء والحفظ بيد الله وحده، والرقية سببٌ مشروعٌ يُستجلب به العون باليقين والالتجاء الصادق لا بالتجرِبة أو القلق.',
  },
  {
    id: 'et-taharah',
    titleAr: 'الطهارة والوضوء وهدوء النفس',
    bodyAr:
      'يُستحب الوضوء واستقبال القبلة إن تيسّر، وقراءة الرقية بقلبٍ حاضر وصوتٍ مطمئنٍ خالٍ من الصراخ أو الانفعال.',
  },
  {
    id: 'et-tadabbur',
    titleAr: 'التلاوة بتدبّر وألفاظٍ واضحة مفهومة',
    bodyAr:
      'يُرقى بكتاب الله وبما صحّ عن النبي ﷺ من الأدعية المأثورة بلسانٍ عربيٍّ مبين، بعيداً عن الطلاسم أو الصيغ المحدثة.',
  },
  {
    id: 'et-nafth',
    titleAr: 'النفث اللطيف في الكفين ووضع اليد على الألم',
    bodyAr:
      'من الهدي النبوي جمع الكفين والنفث فيهما نفثاً لطيفاً بعد المعوذات ومسح ما تيسّر من الجسد، ووضع اليد اليمنى على موضع الوجع عند الدعاء.',
  },
  {
    id: 'et-water-oil',
    titleAr: 'جواز القراءة في الماء أو زيت الزيتون المباح',
    bodyAr:
      'يجوز أن يقرأ المسلم الآيات والأدعية المأثورة وينفث نفثاً يسيراً في ماءٍ للشرب أو زيت زيتون للدهان مع التزام الاعتدال والبعد عن الغلو.',
  },
  {
    id: 'et-medical',
    titleAr: 'التوازن بين الرقية والعلاج الطبي',
    bodyAr:
      'الرقية الشرعية سببٌ روحيٌّ عظيم، والأخذ بالأسباب الطبية واستشارة الطبيب عند المرض من هدي الإسلام ولا يُعارض التوكل.',
    emphasis: true,
  },
];

export function buildPassageAyahKeys(ref: {
  surah: number;
  fromAyah: number;
  toAyah: number;
}): string[] {
  const keys: string[] = [];
  for (let a = ref.fromAyah; a <= ref.toAyah; a += 1) {
    keys.push(`${ref.surah}:${a}`);
  }
  return keys;
}

export function computeRuqyahCompletionRatio(
  counts: Record<string, number>
): {doneSteps: number; totalSteps: number; ratio: number} {
  let doneSteps = 0;
  let totalSteps = 0;
  for (const item of RUQYAH_SEQUENCE) {
    totalSteps += item.repeatCount;
    doneSteps += Math.min(item.repeatCount, Math.max(0, counts[item.id] ?? 0));
  }
  return {
    doneSteps,
    totalSteps,
    ratio: totalSteps > 0 ? Math.min(1, doneSteps / totalSteps) : 0,
  };
}
