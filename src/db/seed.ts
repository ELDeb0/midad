import {db} from './schema';
import {getExpectedAyahCountForPage} from '../data/madaniPageMap';
import type {
  AsbabAlNuzulRecord,
  AyahRecord,
  IrabEntryRecord,
  MushafPageRecord,
  QuranEdition,
  SearchIndexRecord,
  SilkRibbonDefinition,
  TafsirEntryRecord,
  WordMeaningRecord,
} from '../types';
import {computeAyahChecksum, normalizeArabicForSearch, sha256Hex, tokenizeArabicText} from '../utils';

export const DEFAULT_EDITION_ID = 'hafs-uthmani-madani';

export const QURAN_EDITIONS: QuranEdition[] = [
  {
    id: DEFAULT_EDITION_ID,
    riwayah: 'hafs',
    nameAr: 'رواية حفص عن عاصم — الرسم العثماني',
    nameEn: 'Hafs an Asim — Uthmani Madani Script',
    scriptStyle: 'uthmani',
    isDefault: true,
    isAvailableOffline: true,
    totalPages: 604,
    source: {
      provider: 'seed-kfgqpc',
      labelAr: 'مجمع الملك فهد لطباعة المصحف الشريف / تنزيل',
      labelEn: 'KFGQPC Uthmanic Script / Tanzil Verified Corpus',
      editionId: 'quran-uthmani',
      licenseNote: 'النص القرآني محفوظ كما هو دون أي تعديل، متاح للوقف الرقمي والقراءة الحرة.',
      verificationNote: 'يُتحقق من كل آية محلياً عبر بصمة رقمية موثّقة فور التخزين على جهازك.',
      sourceUrl: 'https://tanzil.net',
    },
  },
  {
    id: 'warsh-uthmani',
    riwayah: 'warsh',
    nameAr: 'رواية ورش عن نافع',
    nameEn: 'Warsh an Nafi (Extensible Adapter)',
    scriptStyle: 'uthmani',
    isDefault: false,
    isAvailableOffline: false,
    totalPages: 604,
    source: {
      provider: 'alquran-cloud-v1',
      labelAr: 'مصدر قابل للتنزيل عبر واجهة الروايات',
      labelEn: 'On-demand via AlQuran.cloud Edition Adapter',
      editionId: 'ar.warsh',
      licenseNote: 'متاح كامتداد مستقبلي عند تفعيل الروايات المتعددة.',
      verificationNote: 'يتطلب مطابقة مرجعية قبل التفعيل الكامل للقراءة.',
    },
  },
  {
    id: 'qaloon-uthmani',
    riwayah: 'qaloon',
    nameAr: 'رواية قالون عن نافع',
    nameEn: 'Qaloon an Nafi (Extensible Adapter)',
    scriptStyle: 'uthmani',
    isDefault: false,
    isAvailableOffline: false,
    totalPages: 604,
    source: {
      provider: 'alquran-cloud-v1',
      labelAr: 'مصدر قابل للتنزيل عبر واجهة الروايات',
      labelEn: 'Extensible Edition Adapter',
      editionId: 'ar.qaloon',
      licenseNote: 'متاح كامتداد مستقبلي ضمن معمارية مِداد.',
      verificationNote: 'قيد التحقق المصدري قبل الفتح العام.',
    },
  },
  {
    id: 'al-duri-uthmani',
    riwayah: 'al-duri',
    nameAr: 'رواية الدوري عن أبي عمرو',
    nameEn: 'Al-Duri an Abi Amr (Extensible Adapter)',
    scriptStyle: 'uthmani',
    isDefault: false,
    isAvailableOffline: false,
    totalPages: 604,
    source: {
      provider: 'alquran-cloud-v1',
      labelAr: 'مصدر قابل للتنزيل عبر واجهة الروايات',
      labelEn: 'Extensible Edition Adapter',
      editionId: 'ar.duri',
      licenseNote: 'متاح كامتداد مستقبلي ضمن معمارية مِداد.',
      verificationNote: 'قيد التحقق المصدري قبل الفتح العام.',
    },
  },
];

interface RawSeedAyah {
  surah: number;
  ayah: number;
  global: number;
  page: number;
  juz: number;
  hizb: number;
  rub: number;
  text: string;
  tafsirMuyassar: string;
  translationEn: string;
}

const RAW_SEED_AYAHS: RawSeedAyah[] = [
  // Surah 1: Al-Fatihah (Page 1)
  {
    surah: 1,
    ayah: 1,
    global: 1,
    page: 1,
    juz: 1,
    hizb: 1,
    rub: 1,
    text: 'بِسْمِ ٱللَّهِ ٱلرَّحْمَـٰنِ ٱلرَّحِيمِ',
    tafsirMuyassar:
      'أبتدئ قراءتي مستعيناً بالله تعالى، الإله المعبود بحق، ذي الرحمة العامة لجميع خلقه والرحمة الخاصة بعباده المؤمنين.',
    translationEn: 'In the name of Allah, the Entirely Merciful, the Especially Merciful.',
  },
  {
    surah: 1,
    ayah: 2,
    global: 2,
    page: 1,
    juz: 1,
    hizb: 1,
    rub: 1,
    text: 'ٱلْحَمْدُ لِلَّهِ رَبِّ ٱلْعَـٰلَمِينَ',
    tafsirMuyassar:
      'الثناء التام بصفات الكمال والجلال لله وحده، مالك جميع الخلائق ومدبّر أمورهم ومربيهم بنعمه الظاهرة والباطنة.',
    translationEn: '[All] praise is [due] to Allah, Lord of the worlds —',
  },
  {
    surah: 1,
    ayah: 3,
    global: 3,
    page: 1,
    juz: 1,
    hizb: 1,
    rub: 1,
    text: 'ٱلرَّحْمَـٰنِ ٱلرَّحِيمِ',
    tafsirMuyassar:
      'الرحمن ذو الرحمة الواسعة الشاملة لجميع الكائنات، الرحيم بالمؤمنين رحمةً دائمةً في الدنيا والآخرة.',
    translationEn: 'The Entirely Merciful, the Especially Merciful,',
  },
  {
    surah: 1,
    ayah: 4,
    global: 4,
    page: 1,
    juz: 1,
    hizb: 1,
    rub: 1,
    text: 'مَـٰلِكِ يَوْمِ ٱلدِّينِ',
    tafsirMuyassar:
      'هو وحده المتفرد بالملك والسلطان والحكم يوم القيامة، يوم يُجازى كل عامل بعمله عدلاً وفضلاً.',
    translationEn: 'Sovereign of the Day of Recompense.',
  },
  {
    surah: 1,
    ayah: 5,
    global: 5,
    page: 1,
    juz: 1,
    hizb: 1,
    rub: 1,
    text: 'إِيَّاكَ نَعْبُدُ وَإِيَّاكَ نَسْتَعِينُ',
    tafsirMuyassar:
      'إنا نخصك وحدك بالعبادة والخضوع والمحبة، ونخصك وحدك بطلب العون والتوفيق في جميع شؤوننا.',
    translationEn: 'It is You we worship and You we ask for help.',
  },
  {
    surah: 1,
    ayah: 6,
    global: 6,
    page: 1,
    juz: 1,
    hizb: 1,
    rub: 1,
    text: 'ٱهْدِنَا ٱلصِّرَٰطَ ٱلْمُسْتَقِيمَ',
    tafsirMuyassar:
      'دلّنا وأرشدنا ووفّقنا إلى الطريق الواضح القويم الذي لا اعوجاج فيه، وهو الإسلام الذي يبلغنا رضوانك.',
    translationEn: 'Guide us to the straight path —',
  },
  {
    surah: 1,
    ayah: 7,
    global: 7,
    page: 1,
    juz: 1,
    hizb: 1,
    rub: 1,
    text: 'صِرَٰطَ ٱلَّذِينَ أَنْعَمْتَ عَلَيْهِمْ غَيْرِ ٱلْمَغْضُوبِ عَلَيْهِمْ وَلَا ٱلضَّآلِّينَ',
    tafsirMuyassar:
      'طريق الذين تفضلت عليهم بالهداية من النبيين والصديقين والشهداء والصالحين، لا طريق من غضبت عليهم لعلمهم بالحق وتركهم له، ولا التائهين عن الحق بجهل.',
    translationEn:
      'The path of those upon whom You have bestowed favor, not of those who have evoked [Your] anger or of those who are astray.',
  },
  // Ayat al-Kursi (2:255, Page 42)
  {
    surah: 2,
    ayah: 255,
    global: 262,
    page: 42,
    juz: 3,
    hizb: 5,
    rub: 17,
    text: 'ٱللَّهُ لَآ إِلَـٰهَ إِلَّا هُوَ ٱلْحَىُّ ٱلْقَيُّومُ ۚ لَا تَأْخُذُهُۥ سِنَةٌ وَلَا نَوْمٌ ۚ لَّهُۥ مَا فِى ٱلسَّمَـٰوَٰتِ وَمَا فِى ٱلْأَرْضِ ۗ مَن ذَا ٱلَّذِى يَشْفَعُ عِندَهُۥٓ إِلَّا بِإِذْنِهِۦ ۚ يَعْلَمُ مَا بَيْنَ أَيْدِيهِمْ وَمَا خَلْفَهُمْ ۖ وَلَا يُحِيطُونَ بِشَىْءٍ مِّنْ عِلْمِهِۦٓ إِلَّا بِمَا شَآءَ ۚ وَسِعَ كُرْسِيُّهُ ٱلسَّمَـٰوَٰتِ وَٱلْأَرْضَ ۖ وَلَا يَـُٔودُهُۥ حِفْظُهُمَا ۚ وَهُوَ ٱلْعَلِىُّ ٱلْعَظِيمُ',
    tafsirMuyassar:
      'الله وحده لا معبود بحق سواه، الحيّ الكامل الحياة، القيّوم القائم على تدبير كل شيء. لا يصيبه نعاس ولا نوم، له ملك ما في السماوات والأرض. لا يجرؤ أحد على الشفاعة عنده إلا بإذنه. علمه محيط بما مضى وما يستقبل، ولا يثقله حفظ السماوات والأرض، وهو العلي بذاته وقدره وقهره، العظيم في كل كمال.',
    translationEn:
      'Allah — there is no deity except Him, the Ever-Living, the Sustainer of [all] existence. Neither drowsiness overtakes Him nor sleep. To Him belongs whatever is in the heavens and whatever is on the earth. Who is it that can intercede with Him except by His permission? He knows what is [presently] before them and what will be after them, and they encompass not a thing of His knowledge except for what He wills. His Kursi extends over the heavens and the earth, and their preservation tires Him not. And He is the Most High, the Most Great.',
  },
  // Surah 112: Al-Ikhlas (Page 604)
  {
    surah: 112,
    ayah: 1,
    global: 6222,
    page: 604,
    juz: 30,
    hizb: 60,
    rub: 240,
    text: 'قُلْ هُوَ ٱللَّهُ أَحَدٌ',
    tafsirMuyassar: 'قل أيها النبي: هو الله المتفرد بالألوهية والربوبية والأسماء والصفات، لا شريك له.',
    translationEn: 'Say, "He is Allah, [who is] One,',
  },
  {
    surah: 112,
    ayah: 2,
    global: 6223,
    page: 604,
    juz: 30,
    hizb: 60,
    rub: 240,
    text: 'ٱللَّهُ ٱلصَّمَدُ',
    tafsirMuyassar: 'الله وحده المقصود في الحوائج، الكامل في سؤدده وعظمته، الغني عن كل ما سواه.',
    translationEn: 'Allah, the Eternal Refuge.',
  },
  {
    surah: 112,
    ayah: 3,
    global: 6224,
    page: 604,
    juz: 30,
    hizb: 60,
    rub: 240,
    text: 'لَمْ يَلِدْ وَلَمْ يُولَدْ',
    tafsirMuyassar: 'ليس له ولد ولا والد ولا صاحبة، تعالى وتنزّه عن مشابهة المخلوقات.',
    translationEn: 'He neither begets nor is born,',
  },
  {
    surah: 112,
    ayah: 4,
    global: 6225,
    page: 604,
    juz: 30,
    hizb: 60,
    rub: 240,
    text: 'وَلَمْ يَكُن لَّهُۥ كُفُوًا أَحَدٌۢ',
    tafsirMuyassar: 'ولم يكن له مماثل ولا نظير في أسمائه وصفاته وأفعاله سبحانه.',
    translationEn: 'Nor is there to Him any equivalent."',
  },
  // Surah 113: Al-Falaq (Page 604)
  {
    surah: 113,
    ayah: 1,
    global: 6226,
    page: 604,
    juz: 30,
    hizb: 60,
    rub: 240,
    text: 'قُلْ أَعُوذُ بِرَبِّ ٱلْفَلَقِ',
    tafsirMuyassar: 'قل ألتجئ وأعتصم برب الصبح الذي يفلق ظلمة الليل بنور النهار.',
    translationEn: 'Say, "I seek refuge in the Lord of daybreak',
  },
  {
    surah: 113,
    ayah: 2,
    global: 6227,
    page: 604,
    juz: 30,
    hizb: 60,
    rub: 240,
    text: 'مِن شَرِّ مَا خَلَقَ',
    tafsirMuyassar: 'من شر جميع المخلوقات وأذاها.',
    translationEn: 'From the evil of that which He created',
  },
  {
    surah: 113,
    ayah: 3,
    global: 6228,
    page: 604,
    juz: 30,
    hizb: 60,
    rub: 240,
    text: 'وَمِن شَرِّ غَاسِقٍ إِذَا وَقَبَ',
    tafsirMuyassar: 'ومن شر الليل إذا أظلم ودخل بشدة ظلامه.',
    translationEn: 'And from the evil of darkness when it settles',
  },
  {
    surah: 113,
    ayah: 4,
    global: 6229,
    page: 604,
    juz: 30,
    hizb: 60,
    rub: 240,
    text: 'وَمِن شَرِّ ٱلنَّفَّـٰثَـٰتِ فِى ٱلْعُقَدِ',
    tafsirMuyassar: 'ومن شر السواحر اللاتي ينفخن في العقد ابتغاء الأذى.',
    translationEn: 'And from the evil of the blowers in knots',
  },
  {
    surah: 113,
    ayah: 5,
    global: 6230,
    page: 604,
    juz: 30,
    hizb: 60,
    rub: 240,
    text: 'وَمِن شَرِّ حَاسِدٍ إِذَا حَسَدَ',
    tafsirMuyassar: 'ومن شر حاسد يتمنى زوال النعمة عن غيره إذا أظهر حسده.',
    translationEn: 'And from the evil of an envier when he envies."',
  },
  // Surah 114: An-Nas (Page 604)
  {
    surah: 114,
    ayah: 1,
    global: 6231,
    page: 604,
    juz: 30,
    hizb: 60,
    rub: 240,
    text: 'قُلْ أَعُوذُ بِرَبِّ ٱلنَّاسِ',
    tafsirMuyassar: 'قل أعتصم برب الناس ومالكهم ومدبر شؤونهم وحده.',
    translationEn: 'Say, "I seek refuge in the Lord of mankind,',
  },
  {
    surah: 114,
    ayah: 2,
    global: 6232,
    page: 604,
    juz: 30,
    hizb: 60,
    rub: 240,
    text: 'مَلِكِ ٱلنَّاسِ',
    tafsirMuyassar: 'المتصرف المطلق في شؤون الناس أجمعين.',
    translationEn: 'The Sovereign of mankind,',
  },
  {
    surah: 114,
    ayah: 3,
    global: 6233,
    page: 604,
    juz: 30,
    hizb: 60,
    rub: 240,
    text: 'إِلَـٰهِ ٱلنَّاسِ',
    tafsirMuyassar: 'المعبود بحق وحده الذي لا يستحق العبادة سواه.',
    translationEn: 'The God of mankind,',
  },
  {
    surah: 114,
    ayah: 4,
    global: 6234,
    page: 604,
    juz: 30,
    hizb: 60,
    rub: 240,
    text: 'مِن شَرِّ ٱلْوَسْوَاسِ ٱلْخَنَّاسِ',
    tafsirMuyassar: 'من شر الشيطان الموسوس الذي يختفي ويتوارى عند ذكر الله.',
    translationEn: 'From the evil of the retreating whisperer —',
  },
  {
    surah: 114,
    ayah: 5,
    global: 6235,
    page: 604,
    juz: 30,
    hizb: 60,
    rub: 240,
    text: 'ٱلَّذِى يُوَسْوِسُ فِى صُدُورِ ٱلنَّاسِ',
    tafsirMuyassar: 'الذي يلقي الشكوك والوساوس في قلوب الناس في حال غفلتهم.',
    translationEn: 'Who whispers [evil] into the breasts of mankind —',
  },
  {
    surah: 114,
    ayah: 6,
    global: 6236,
    page: 604,
    juz: 30,
    hizb: 60,
    rub: 240,
    text: 'مِنَ ٱلْجِنَّةِ وَٱلنَّاسِ',
    tafsirMuyassar: 'سواء كان من شياطين الجن أو من شياطين الإنس.',
    translationEn: 'From among the jinn and mankind."',
  },
];

export const PRESET_SILK_RIBBONS: Omit<SilkRibbonDefinition, 'createdAt'>[] = [
  {id: 'ribbon-daily', labelAr: 'الورد اليومي', colorHex: '#C6A265', isPreset: true, order: 1},
  {id: 'ribbon-hifz', labelAr: 'موضع الحفظ', colorHex: '#3D7A6E', isPreset: true, order: 2},
  {id: 'ribbon-review', labelAr: 'المراجعة', colorHex: '#A85A4A', isPreset: true, order: 3},
  {id: 'ribbon-tadabbur', labelAr: 'التدبّر', colorHex: '#54688A', isPreset: true, order: 4},
];

const SEED_WORD_MEANINGS: Omit<WordMeaningRecord, 'cachedAt'>[] = [
  {id: '1:1:1', ayahKey: '1:1', position: 1, wordUthmani: 'بِسْمِ', meaningAr: 'أبتدئ مستعيناً باسم', meaningEn: 'In the name of', root: 'س م و', morphHintAr: 'جار ومجرور متعلق بمحذوف'},
  {id: '1:1:3', ayahKey: '1:1', position: 3, wordUthmani: 'ٱلرَّحْمَـٰنِ', meaningAr: 'ذي الرحمة الواسعة الشاملة', meaningEn: 'The Entirely Merciful', root: 'ر ح م', morphHintAr: 'صيغة مبالغة على وزن فَعْلان'},
  {id: '1:1:4', ayahKey: '1:1', position: 4, wordUthmani: 'ٱلرَّحِيمِ', meaningAr: 'الموصل رحمته بعباده المؤمنين', meaningEn: 'The Especially Merciful', root: 'ر ح م', morphHintAr: 'صفة مشبهة على وزن فَعِيل'},
  {id: '1:2:1', ayahKey: '1:2', position: 1, wordUthmani: 'ٱلْحَمْدُ', meaningAr: 'الثناء الكامل بالجميل والكمال', meaningEn: 'All praise', root: 'ح م د', morphHintAr: 'مبتدأ مرفوع بالضمة، أل للاستغراق'},
  {id: '1:2:3', ayahKey: '1:2', position: 3, wordUthmani: 'رَبِّ', meaningAr: 'الخالق المالك المدبّر المربّي', meaningEn: 'Lord / Sustainer', root: 'ر ب ب', morphHintAr: 'نعت أو بدل مجرور مضاف'},
  {id: '1:2:4', ayahKey: '1:2', position: 4, wordUthmani: 'ٱلْعَـٰلَمِينَ', meaningAr: 'جميع المخلوقات من إنس وجن وملائكة', meaningEn: 'The worlds', root: 'ع ل م', morphHintAr: 'مضاف إليه مجرور بالياء (ملحق بجمع المذكر)'},
  {id: '1:6:2', ayahKey: '1:6', position: 2, wordUthmani: 'ٱلصِّرَٰطَ', meaningAr: 'الطريق الواضح القويم', meaningEn: 'The path', root: 'ص ر ط', morphHintAr: 'مفعول به ثانٍ منصوب بالفتحة'},
  {id: '1:6:3', ayahKey: '1:6', position: 3, wordUthmani: 'ٱلْمُسْتَقِيمَ', meaningAr: 'المعتدل الذي لا اعوجاج فيه', meaningEn: 'The straight', root: 'ق و م', morphHintAr: 'نعت منصوب، اسم فاعل من استقام'},
  {id: '2:255:5', ayahKey: '2:255', position: 5, wordUthmani: 'ٱلْحَىُّ', meaningAr: 'الكامل الحياة الدائمة أزلاً وأبداً', meaningEn: 'The Ever-Living', root: 'ح ي ي', morphHintAr: 'صفة مشبهة خبر أو نعت مرفوع'},
  {id: '2:255:6', ayahKey: '2:255', position: 6, wordUthmani: 'ٱلْقَيُّومُ', meaningAr: 'القائم بنفسه المقيم لغيره', meaningEn: 'The Sustainer of all existence', root: 'ق و م', morphHintAr: 'صيغة مبالغة على وزن فَيْعُول'},
  {id: '2:255:9', ayahKey: '2:255', position: 9, wordUthmani: 'سِنَةٌ', meaningAr: 'النعاس وبداية النوم', meaningEn: 'Drowsiness', root: 'و س ن', morphHintAr: 'فاعل مرفوع بالضمة (الواو حُذفت)'},
  {id: '2:255:44', ayahKey: '2:255', position: 44, wordUthmani: 'يَـُٔودُهُۥ', meaningAr: 'يثقله ويعجزه', meaningEn: 'Tires Him', root: 'أ و د', morphHintAr: 'فعل مضارع مرفوع، والهاء مفعول به'},
  {id: '112:2:2', ayahKey: '112:2', position: 2, wordUthmani: 'ٱلصَّمَدُ', meaningAr: 'السيد الكامل المقصود في الحوائج', meaningEn: 'The Eternal Refuge', root: 'ص م د', morphHintAr: 'خبر مرفوع بالضمة'},
  {id: '113:1:4', ayahKey: '113:1', position: 4, wordUthmani: 'ٱلْفَلَقِ', meaningAr: 'الصبح الذي ينفلق عنه الليل', meaningEn: 'The daybreak', root: 'ف ل ق', morphHintAr: 'مضاف إليه مجرور، فَعَل بمعنى مفعول'},
  {id: '114:4:4', ayahKey: '114:4', position: 4, wordUthmani: 'ٱلْخَنَّاسِ', meaningAr: 'الذي يختبئ وينصرف عند الذكر', meaningEn: 'The retreating one', root: 'خ ن س', morphHintAr: 'صيغة مبالغة على وزن فَعَّال'},
];

const SEED_ASBAB_AL_NUZUL: Omit<AsbabAlNuzulRecord, 'cachedAt'>[] = [
  {
    id: 'asbab:1:1',
    sourceId: 'wahidi-summary',
    ayahKey: '1:1',
    summaryAr:
      'افتتح الله بها كتابه العزيز في مكة تعليمًا للعباد كيف يبدؤون قراءتهم وثناءهم ودعاءهم بسم الله وحمده؛ ولم يُنقل سبب نزولٍ لحادثةٍ منفردة، فهي فاتحة الكتاب وأمّ القرآن.',
    attribution: 'ملخص مستفاد من كتب أسباب النزول وعلوم القرآن',
  },
  {
    id: 'asbab:112:1',
    sourceId: 'wahidi-summary',
    ayahKey: '112:1',
    summaryAr:
      'روي أن المشركين قالوا للنبي ﷺ: انسب لنا ربك (صفه لنا)، فأنزل الله تعالى سورة الإخلاص الجامعة لصفات التوحيد الخالص وتنزيه الخالق عن الشبيه والولد.',
    attribution: 'ملخص مأثور من أسباب النزول — الإمام الواحدي',
  },
];

const SEED_IRAB: Omit<IrabEntryRecord, 'cachedAt'>[] = [
  {
    id: 'irab:1:1',
    sourceId: 'irab-summary',
    ayahKey: '1:1',
    analysisAr:
      'بِسْمِ: جار ومجرور متعلقان بمحذوف تقديره (أبتدئ). ٱللَّهِ: لفظ الجلالة مضاف إليه مجرور بالكسرة. ٱلرَّحْمَـٰنِ: نعت أول مجرور. ٱلرَّحِيمِ: نعت ثانٍ مجرور.',
    attribution: 'ملخص ميسّر في إعراب القرآن الكريم',
  },
  {
    id: 'irab:1:2',
    sourceId: 'irab-summary',
    ayahKey: '1:2',
    analysisAr:
      'ٱلْحَمْدُ: مبتدأ مرفوع وعلامة رفعه الضمة. لِلَّهِ: جار ومجرور متعلقان بخبر محذوف تقديره (كائن أو مستحق). رَبِّ: نعت مجرور مضاف. ٱلْعَـٰلَمِينَ: مضاف إليه مجرور بالياء لأنه ملحق بجمع المذكر السالم.',
    attribution: 'ملخص ميسّر في إعراب القرآن الكريم',
  },
  {
    id: 'irab:2:255',
    sourceId: 'irab-summary',
    ayahKey: '2:255',
    analysisAr:
      'ٱللَّهُ: لفظ الجلالة مبتدأ مرفوع. لَآ إِلَـٰهَ: لا نافية للجنس واسمها مبني على الفتح في محل نصب. إِلَّا هُوَ: أداة استثناء وضمير منفصل بدل من محل اسم لا. ٱلْحَىُّ ٱلْقَيُّومُ: خبران أو نعتان مرفوعان، والجملة الاسمية في محل رفع خبر المبتدأ.',
    attribution: 'ملخص ميسّر في إعراب القرآن الكريم',
  },
];

let seedPromise: Promise<void> | null = null;

/**
 * Ensures deterministic, verified seed records exist inside Dexie IndexedDB
 * so Midad opens instantly offline with zero network dependency on first launch.
 */
export async function ensureSeedDatabase(): Promise<void> {
  if (seedPromise) return seedPromise;

  seedPromise = (async () => {
    const now = Date.now();
    // Always ensure v2 preset silk ribbons, enriched word meanings, and sciences exist
    const ribbonCount = await db.silkRibbons.count();
    if (ribbonCount === 0) {
      await db.silkRibbons.bulkPut(PRESET_SILK_RIBBONS.map((r) => ({...r, createdAt: now})));
    }
    const asbabCount = await db.asbabAlNuzul.count();
    if (asbabCount === 0) {
      await db.asbabAlNuzul.bulkPut(SEED_ASBAB_AL_NUZUL.map((a) => ({...a, cachedAt: now})));
    }
    const irabCount = await db.irabEntries.count();
    if (irabCount === 0) {
      await db.irabEntries.bulkPut(SEED_IRAB.map((i) => ({...i, cachedAt: now})));
    }

    const existingEditions = await db.editions.count();
    const existingSeedAyahs = await db.ayahs
      .where('editionId')
      .equals(DEFAULT_EDITION_ID)
      .count();

    if (existingEditions > 0 && existingSeedAyahs >= RAW_SEED_AYAHS.length) {
      // Backfill morphological hints if missing on existing seed DB
      const wordCount = await db.wordMeanings.count();
      if (wordCount < SEED_WORD_MEANINGS.length) {
        await db.wordMeanings.bulkPut(SEED_WORD_MEANINGS.map((w) => ({...w, cachedAt: now})));
      }

      // Startup integrity check: detect any poisoned/truncated cached page or missing seed ayah
      const cachedAyahs = await db.ayahs
        .where('editionId')
        .equals(DEFAULT_EDITION_ID)
        .toArray();
      const cachedPages = await db.pages
        .where('editionId')
        .equals(DEFAULT_EDITION_ID)
        .toArray();

      const presentKeys = new Set(cachedAyahs.map((a) => a.ayahKey));
      const missingSeedAyah = RAW_SEED_AYAHS.some(
        (raw) => !presentKeys.has(`${raw.surah}:${raw.ayah}`)
      );

      const pageKeysMap = new Map<number, Set<string>>();
      for (const a of cachedAyahs) {
        let set = pageKeysMap.get(a.pageNumber);
        if (!set) {
          set = new Set<string>();
          pageKeysMap.set(a.pageNumber, set);
        }
        set.add(a.ayahKey);
      }

      const poisonedPages = new Set<number>();
      for (const [pg, keys] of pageKeysMap.entries()) {
        const expected = getExpectedAyahCountForPage(pg);
        const isSeedOnly42 = pg === 42 && keys.size === 1 && keys.has('2:255');
        if (!isSeedOnly42 && keys.size < expected) {
          poisonedPages.add(pg);
        }
      }
      for (const pRec of cachedPages) {
        const expected = getExpectedAyahCountForPage(pRec.pageNumber);
        const isSeedOnly42 =
          pRec.pageNumber === 42 &&
          pRec.ayahKeys.length === 1 &&
          pRec.ayahKeys[0] === '2:255';
        if (!isSeedOnly42 && pRec.ayahKeys.length < expected) {
          poisonedPages.add(pRec.pageNumber);
        }
      }

      if (poisonedPages.size > 0) {
        const badPageIds = Array.from(poisonedPages).map((pg) => `${DEFAULT_EDITION_ID}:p${pg}`);
        const badAyahIds = cachedAyahs
          .filter((a) => poisonedPages.has(a.pageNumber))
          .map((a) => a.id);
        await db.transaction('rw', [db.ayahs, db.pages, db.searchIndex], async () => {
          if (badAyahIds.length > 0) {
            await db.ayahs.bulkDelete(badAyahIds);
            await db.searchIndex.bulkDelete(badAyahIds);
          }
          await db.pages.bulkDelete(badPageIds);
        });
      }

      const needsSeedRepair =
        missingSeedAyah ||
        poisonedPages.has(1) ||
        poisonedPages.has(42) ||
        poisonedPages.has(604);
      if (!needsSeedRepair) {
        return;
      }
    }

    await db.editions.bulkPut(QURAN_EDITIONS);

    const ayahRecords: AyahRecord[] = [];
    const searchRecords: SearchIndexRecord[] = [];
    const tafsirRecords: TafsirEntryRecord[] = [];
    const pageGroups = new Map<number, AyahRecord[]>();

    for (const raw of RAW_SEED_AYAHS) {
      const ayahKey = `${raw.surah}:${raw.ayah}`;
      const checksumSha256 = await computeAyahChecksum(DEFAULT_EDITION_ID, ayahKey, raw.text);
      const textNormalized = normalizeArabicForSearch(raw.text);

      const record: AyahRecord = {
        id: `${DEFAULT_EDITION_ID}:${ayahKey}`,
        editionId: DEFAULT_EDITION_ID,
        ayahKey,
        surahNumber: raw.surah,
        ayahNumber: raw.ayah,
        globalAyahNumber: raw.global,
        textUthmani: raw.text,
        textNormalized,
        pageNumber: raw.page,
        juzNumber: raw.juz,
        hizbNumber: raw.hizb,
        rubElHizbNumber: raw.rub,
        manzilNumber: raw.surah === 1 ? 1 : raw.surah === 2 ? 1 : 7,
        rukuNumber: 1,
        sajdah: null,
        source: 'seed-kfgqpc',
        checksumSha256,
        cachedAt: now,
      };
      ayahRecords.push(record);

      const list = pageGroups.get(raw.page) ?? [];
      list.push(record);
      pageGroups.set(raw.page, list);

      searchRecords.push({
        id: `${DEFAULT_EDITION_ID}:${ayahKey}`,
        editionId: DEFAULT_EDITION_ID,
        ayahKey,
        surahNumber: raw.surah,
        ayahNumber: raw.ayah,
        pageNumber: raw.page,
        textNormalized,
        tokens: tokenizeArabicText(raw.text),
      });

      tafsirRecords.push({
        id: `muyassar-ar:${ayahKey}`,
        sourceId: 'muyassar-ar',
        category: 'tafsir',
        ayahKey,
        surahNumber: raw.surah,
        ayahNumber: raw.ayah,
        language: 'ar',
        direction: 'rtl',
        text: raw.tafsirMuyassar,
        attribution: 'مختصر التفسير الميسر — مجمع الملك فهد لطباعة المصحف الشريف',
        cachedAt: now,
      });

      tafsirRecords.push({
        id: `sahih-en:${ayahKey}`,
        sourceId: 'sahih-en',
        category: 'translation',
        ayahKey,
        surahNumber: raw.surah,
        ayahNumber: raw.ayah,
        language: 'en',
        direction: 'ltr',
        text: raw.translationEn,
        attribution: 'Saheeh International (English Translation)',
        cachedAt: now,
      });
    }

    const pageRecords: MushafPageRecord[] = [];
    for (const [pageNumber, ayahs] of pageGroups.entries()) {
      const sorted = [...ayahs].sort((a, b) => a.globalAyahNumber - b.globalAyahNumber);
      const surahNumbers = Array.from(new Set(sorted.map((a) => a.surahNumber)));
      const digest = await sha256Hex(sorted.map((a) => `${a.ayahKey}:${a.checksumSha256}`).join('\n'));
      pageRecords.push({
        id: `${DEFAULT_EDITION_ID}:p${pageNumber}`,
        editionId: DEFAULT_EDITION_ID,
        pageNumber,
        juzNumber: sorted[0].juzNumber,
        hizbNumber: sorted[0].hizbNumber,
        rubElHizbNumber: sorted[0].rubElHizbNumber,
        surahNumbers,
        ayahKeys: sorted.map((a) => a.ayahKey),
        linesPerPage: 15,
        checksumSha256: digest,
        source: 'seed-kfgqpc',
        cachedAt: now,
      });
    }

    const wordRecords: WordMeaningRecord[] = SEED_WORD_MEANINGS.map((w) => ({
      ...w,
      cachedAt: now,
    }));

    await db.transaction(
      'rw',
      [db.ayahs, db.pages, db.searchIndex, db.tafsirEntries, db.wordMeanings],
      async () => {
        await db.ayahs.bulkPut(ayahRecords);
        await db.pages.bulkPut(pageRecords);
        await db.searchIndex.bulkPut(searchRecords);
        await db.tafsirEntries.bulkPut(tafsirRecords);
        await db.wordMeanings.bulkPut(wordRecords);
      }
    );
  })();

  try {
    await seedPromise;
  } catch (err) {
    seedPromise = null;
    throw err;
  }
}
