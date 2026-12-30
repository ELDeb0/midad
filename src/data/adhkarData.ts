import type {AdhkarCategory, AdhkarCategoryId, DhikrItem} from '../types';

/**
 * Complete, 100% offline-bundled authentic Adhkar & Duas corpus.
 * Every text is strictly sourced from the Quran, Sahih al-Bukhari, Sahih Muslim,
 * Sunan Abi Dawud, Jami at-Tirmidhi, Sunan an-Nasa'i, Ibn Majah, and Hisn al-Muslim.
 * ZERO emojis anywhere.
 */

const AYAT_AL_KURSI =
  'اللَّهُ لَا إِلَٰهَ إِلَّا هُوَ الْحَيُّ الْقَيُّومُ ۚ لَا تَأْخُذُهُ سِنَةٌ وَلَا نَوْمٌ ۚ لَّهُ مَا فِي السَّمَاوَاتِ وَمَا فِي الْأَرْضِ ۗ مَن ذَا الَّذِي يَشْفَعُ عِندَهُ إِلَّا بِإِذْنِهِ ۚ يَعْلَمُ مَا بَيْنَ أَيْدِيهِمْ وَمَا خَلْفَهُمْ ۖ وَلَا يُحِيطُونَ بِشَيْءٍ مِّنْ عِلْمِهِ إِلَّا بِمَا شَاءَ ۚ وَسِعَ كُرْسِيُّهُ السَّمَاوَاتِ وَالْأَرْضَ ۖ وَلَا يَئُودُهُ حِفْظُهُمَا ۚ وَهُوَ الْعَلِيُّ الْعَظِيمُ';

const SURAH_IKHLAS =
  'بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ ﴿١﴾ قُلْ هُوَ اللَّهُ أَحَدٌ ﴿٢﴾ اللَّهُ الصَّمَدُ ﴿٣﴾ لَمْ يَلِدْ وَلَمْ يُولَدْ ﴿٤﴾ وَلَمْ يَكُن لَّهُ كُفُوًا أَحَدٌ';

const SURAH_FALAQ =
  'بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ ﴿١﴾ قُلْ أَعُوذُ بِرَبِّ الْفَلَقِ ﴿٢﴾ مِن شَرِّ مَا خَلَقَ ﴿٣﴾ وَمِن شَرِّ غَاسِقٍ إِذَا وَقَبَ ﴿٤﴾ وَمِن شَرِّ النَّفَّاثَاتِ فِي الْعُقَدِ ﴿٥﴾ وَمِن شَرِّ حَاسِدٍ إِذَا حَسَدَ';

const SURAH_NAS =
  'بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ ﴿١﴾ قُلْ أَعُوذُ بِرَبِّ النَّاسِ ﴿٢﴾ مَلِكِ النَّاسِ ﴿٣﴾ إِلَٰهِ النَّاسِ ﴿٤﴾ مِن شَرِّ الْوَسْوَاسِ الْخَنَّاسِ ﴿٥﴾ الَّذِي يُوَسْوِسُ فِي صُدُورِ النَّاسِ ﴿٦﴾ مِنَ الْجِنَّةِ وَالنَّاسِ';

const SAYYID_AL_ISTIGHFAR =
  'اللَّهُمَّ أَنْتَ رَبِّي لَا إِلَهَ إِلَّا أَنْتَ، خَلَقْتَنِي وَأَنَا عَبْدُكَ، وَأَنَا عَلَى عَهْدِكَ وَوَعْدِكَ مَا اسْتَطَعْتُ، أَعُوذُ بِكَ مِنْ شَرِّ مَا صَنَعْتُ، أَبُوءُ لَكَ بِنِعْمَتِكَ عَلَيَّ، وَأَبُوءُ بِذَنْبِي فَاغْفِرْ لِي فَإِنَّهُ لَا يَغْفِرُ الذُّنُوبَ إِلَّا أَنْتَ';

export const ADHKAR_CATEGORIES: readonly AdhkarCategory[] = [
  {
    id: 'morning',
    titleAr: 'أذكار الصباح',
    subtitleAr: 'من بعد الفجر إلى ما قبل الزوال',
    group: 'primary',
    recommendedWindow: 'morning',
    items: [
      {
        id: 'am-kursi',
        categoryId: 'morning',
        titleAr: 'آية الكرسي',
        textAr: AYAT_AL_KURSI,
        repeatCount: 1,
        sourceAr: 'سورة البقرة ٢٥٥ • النسائي في الكبرى والحاكم',
        virtueAr: 'من قالها حين يصبح أُجير من الجن حتى يمسي.',
      },
      {
        id: 'am-ikhlas',
        categoryId: 'morning',
        titleAr: 'سورة الإخلاص',
        textAr: SURAH_IKHLAS,
        repeatCount: 3,
        sourceAr: 'أبو داود ٥٠٨٢ • الترمذي ٣٥٧٥',
        virtueAr: 'من قالها مع المعوذتين ثلاثاً حين يصبح وحين يمسي كفته من كل شيء.',
      },
      {
        id: 'am-falaq',
        categoryId: 'morning',
        titleAr: 'سورة الفلق',
        textAr: SURAH_FALAQ,
        repeatCount: 3,
        sourceAr: 'أبو داود ٥٠٨٢ • الترمذي ٣٥٧٥',
      },
      {
        id: 'am-nas',
        categoryId: 'morning',
        titleAr: 'سورة الناس',
        textAr: SURAH_NAS,
        repeatCount: 3,
        sourceAr: 'أبو داود ٥٠٨٢ • الترمذي ٣٥٧٥',
      },
      {
        id: 'am-asbahna',
        categoryId: 'morning',
        textAr:
          'أَصْبَحْنَا وَأَصْبَحَ الْمُلْكُ لِلَّهِ، وَالْحَمْدُ لِلَّهِ، لَا إِلَهَ إِلَّا اللَّهُ وَحْدَهُ لَا شَرِيكَ لَهُ، لَهُ الْمُلْكُ وَلَهُ الْحَمْدُ وَهُوَ عَلَى كُلِّ شَيْءٍ قَدِيرٌ، رَبِّ أَسْأَلُكَ خَيْرَ مَا فِي هَذَا الْيَوْمِ وَخَيْرَ مَا بَعْدَهُ، وَأَعُوذُ بِكَ مِنْ شَرِّ مَا فِي هَذَا الْيَوْمِ وَشَرِّ مَا بَعْدَهُ، رَبِّ أَعُوذُ بِكَ مِنَ الْكَسَلِ وَسُوءِ الْكِبَرِ، رَبِّ أَعُوذُ بِكَ مِنْ عَذَابٍ فِي النَّارِ وَعَذَابٍ فِي الْقَبْرِ',
        repeatCount: 1,
        sourceAr: 'صحيح مسلم ٢٧٢٣',
      },
      {
        id: 'am-bika',
        categoryId: 'morning',
        textAr: 'اللَّهُمَّ بِكَ أَصْبَحْنَا، وَبِكَ أَمْسَيْنَا، وَبِكَ نَحْيَا، وَبِكَ نَمُوتُ، وَإِلَيْكَ النُّشُورُ',
        repeatCount: 1,
        sourceAr: 'الترمذي ٣٣٩١ • أبو داود ٥٠٦٨',
      },
      {
        id: 'am-sayyid',
        categoryId: 'morning',
        titleAr: 'سيد الاستغفار',
        textAr: SAYYID_AL_ISTIGHFAR,
        repeatCount: 1,
        sourceAr: 'صحيح البخاري ٦٣٠٦',
        virtueAr: 'من قالها من النهار موقناً بها فمات من يومه قبل أن يمسي فهو من أهل الجنة.',
      },
      {
        id: 'am-afiyah',
        categoryId: 'morning',
        textAr:
          'اللَّهُمَّ إِنِّي أَسْأَلُكَ الْعَفْوَ وَالْعَافِيَةَ فِي الدُّنْيَا وَالْآخِرَةِ، اللَّهُمَّ إِنِّي أَسْأَلُكَ الْعَفْوَ وَالْعَافِيَةَ فِي دِينِي وَدُنْيَايَ وَأَهْلِي وَمَالِي، اللَّهُمَّ اسْتُرْ عَوْرَاتِي وَآمِنْ رَوْعَاتِي، اللَّهُمَّ احْفَظْنِي مِنْ بَيْنِ يَدَيَّ وَمِنْ خَلْفِي، وَعَنْ يَمِينِي وَعَنْ شِمَالِي، وَمِنْ فَوْقِي، وَأَعُوذُ بِعَظَمَتِكَ أَنْ أُغْتَالَ مِنْ تَحْتِي',
        repeatCount: 1,
        sourceAr: 'أبو داود ٥٠٧٤ • ابن ماجه ٣٨٧١',
      },
      {
        id: 'am-bismillah',
        categoryId: 'morning',
        textAr:
          'بِسْمِ اللَّهِ الَّذِي لَا يَضُرُّ مَعَ اسْمِهِ شَيْءٌ فِي الْأَرْضِ وَلَا فِي السَّمَاءِ وَهُوَ السَّمِيعُ الْعَلِيمُ',
        repeatCount: 3,
        sourceAr: 'أبو داود ٥٠٨٨ • الترمذي ٣٣٨٨',
        virtueAr: 'لم يضره شيء بإذن الله.',
      },
      {
        id: 'am-raditu',
        categoryId: 'morning',
        textAr: 'رَضِيتُ بِاللَّهِ رَبًّا، وَبِالْإِسْلَامِ دِينًا، وَبِمُحَمَّدٍ صَلَّى اللَّهُ عَلَيْهِ وَسَلَّمَ نَبِيًّا',
        repeatCount: 3,
        sourceAr: 'أبو داود ٥٠٧٢ • أحمد ١٨٩٦٧',
      },
      {
        id: 'am-hayy',
        categoryId: 'morning',
        textAr: 'يَا حَيُّ يَا قَيُّومُ بِرَحْمَتِكَ أَسْتَغِيثُ، أَصْلِحْ لِي شَأْنِي كُلَّهُ، وَلَا تَكِلْنِي إِلَى نَفْسِي طَرْفَةَ عَيْنٍ',
        repeatCount: 1,
        sourceAr: 'النسائي في الكبرى ١٠٤٠٥ • الحاكم',
      },
      {
        id: 'am-subhanallah',
        categoryId: 'morning',
        textAr: 'سُبْحَانَ اللَّهِ وَبِحَمْدِهِ',
        repeatCount: 100,
        sourceAr: 'صحيح مسلم ٢٦٩٢',
        virtueAr: 'لم يأت أحد يوم القيامة بأفضل مما جاء به إلا أحد قال مثل ما قال أو زاد عليه.',
      },
      {
        id: 'am-ilm',
        categoryId: 'morning',
        textAr: 'اللَّهُمَّ إِنِّي أَسْأَلُكَ عِلْمًا نَافِعًا، وَرِزْقًا طَيِّبًا، وَعَمَلًا مُتَقَبَّلًا',
        repeatCount: 1,
        sourceAr: 'ابن ماجه ٩٢٥ (بعد صلاة الفجر)',
      },
      {
        id: 'am-tahlil',
        categoryId: 'morning',
        textAr: 'لَا إِلَهَ إِلَّا اللَّهُ وَحْدَهُ لَا شَرِيكَ لَهُ، لَهُ الْمُلْكُ وَلَهُ الْحَمْدُ، وَهُوَ عَلَى كُلِّ شَيْءٍ قَدِيرٌ',
        repeatCount: 10,
        sourceAr: 'صحيح البخاري ٦٤٠٣ • صحيح مسلم ٢٦٩١',
      },
    ],
  },
  {
    id: 'evening',
    titleAr: 'أذكار المساء',
    subtitleAr: 'من بعد العصر أو المغرب إلى الفجر',
    group: 'primary',
    recommendedWindow: 'evening',
    items: [
      {
        id: 'pm-kursi',
        categoryId: 'evening',
        titleAr: 'آية الكرسي',
        textAr: AYAT_AL_KURSI,
        repeatCount: 1,
        sourceAr: 'سورة البقرة ٢٥٥ • النسائي في الكبرى والحاكم',
        virtueAr: 'من قالها حين يمسي أُجير من الجن حتى يصبح.',
      },
      {
        id: 'pm-ikhlas',
        categoryId: 'evening',
        titleAr: 'سورة الإخلاص',
        textAr: SURAH_IKHLAS,
        repeatCount: 3,
        sourceAr: 'أبو داود ٥٠٨٢ • الترمذي ٣٥٧٥',
      },
      {
        id: 'pm-falaq',
        categoryId: 'evening',
        titleAr: 'سورة الفلق',
        textAr: SURAH_FALAQ,
        repeatCount: 3,
        sourceAr: 'أبو داود ٥٠٨٢ • الترمذي ٣٥٧٥',
      },
      {
        id: 'pm-nas',
        categoryId: 'evening',
        titleAr: 'سورة الناس',
        textAr: SURAH_NAS,
        repeatCount: 3,
        sourceAr: 'أبو داود ٥٠٨٢ • الترمذي ٣٥٧٥',
      },
      {
        id: 'pm-amsayna',
        categoryId: 'evening',
        textAr:
          'أَمْسَيْنَا وَأَمْسَى الْمُلْكُ لِلَّهِ، وَالْحَمْدُ لِلَّهِ، لَا إِلَهَ إِلَّا اللَّهُ وَحْدَهُ لَا شَرِيكَ لَهُ، لَهُ الْمُلْكُ وَلَهُ الْحَمْدُ وَهُوَ عَلَى كُلِّ شَيْءٍ قَدِيرٌ، رَبِّ أَسْأَلُكَ خَيْرَ مَا فِي هَذِهِ اللَّيْلَةِ وَخَيْرَ مَا بَعْدَهَا، وَأَعُوذُ بِكَ مِنْ شَرِّ مَا فِي هَذِهِ اللَّيْلَةِ وَشَرِّ مَا بَعْدَهَا، رَبِّ أَعُوذُ بِكَ مِنَ الْكَسَلِ وَسُوءِ الْكِبَرِ، رَبِّ أَعُوذُ بِكَ مِنْ عَذَابٍ فِي النَّارِ وَعَذَابٍ فِي الْقَبْرِ',
        repeatCount: 1,
        sourceAr: 'صحيح مسلم ٢٧٢٣',
      },
      {
        id: 'pm-bika',
        categoryId: 'evening',
        textAr: 'اللَّهُمَّ بِكَ أَمْسَيْنَا، وَبِكَ أَصْبَحْنَا، وَبِكَ نَحْيَا، وَبِكَ نَمُوتُ، وَإِلَيْكَ الْمَصِيرُ',
        repeatCount: 1,
        sourceAr: 'الترمذي ٣٣٩١ • أبو داود ٥٠٦٨',
      },
      {
        id: 'pm-sayyid',
        categoryId: 'evening',
        titleAr: 'سيد الاستغفار',
        textAr: SAYYID_AL_ISTIGHFAR,
        repeatCount: 1,
        sourceAr: 'صحيح البخاري ٦٣٠٦',
        virtueAr: 'من قالها من الليل موقناً بها فمات من ليلته قبل أن يصبح فهو من أهل الجنة.',
      },
      {
        id: 'pm-kalimat',
        categoryId: 'evening',
        textAr: 'أَعُوذُ بِكَلِمَاتِ اللَّهِ التَّامَّاتِ مِنْ شَرِّ مَا خَلَقَ',
        repeatCount: 3,
        sourceAr: 'صحيح مسلم ٢٧٠٩',
      },
      {
        id: 'pm-bismillah',
        categoryId: 'evening',
        textAr:
          'بِسْمِ اللَّهِ الَّذِي لَا يَضُرُّ مَعَ اسْمِهِ شَيْءٌ فِي الْأَرْضِ وَلَا فِي السَّمَاءِ وَهُوَ السَّمِيعُ الْعَلِيمُ',
        repeatCount: 3,
        sourceAr: 'أبو داود ٥٠٨٨ • الترمذي ٣٣٨٨',
      },
      {
        id: 'pm-raditu',
        categoryId: 'evening',
        textAr: 'رَضِيتُ بِاللَّهِ رَبًّا، وَبِالْإِسْلَامِ دِينًا، وَبِمُحَمَّدٍ صَلَّى اللَّهُ عَلَيْهِ وَسَلَّمَ نَبِيًّا',
        repeatCount: 3,
        sourceAr: 'أبو داود ٥٠٧٢ • أحمد ١٨٩٦٧',
      },
      {
        id: 'pm-afiyah',
        categoryId: 'evening',
        textAr:
          'اللَّهُمَّ إِنِّي أَسْأَلُكَ الْعَفْوَ وَالْعَافِيَةَ فِي الدُّنْيَا وَالْآخِرَةِ، اللَّهُمَّ إِنِّي أَسْأَلُكَ الْعَفْوَ وَالْعَافِيَةَ فِي دِينِي وَدُنْيَايَ وَأَهْلِي وَمَالِي، اللَّهُمَّ اسْتُرْ عَوْرَاتِي وَآمِنْ رَوْعَاتِي، اللَّهُمَّ احْفَظْنِي مِنْ بَيْنِ يَدَيَّ وَمِنْ خَلْفِي، وَعَنْ يَمِينِي وَعَنْ شِمَالِي، وَمِنْ فَوْقِي، وَأَعُوذُ بِعَظَمَتِكَ أَنْ أُغْتَالَ مِنْ تَحْتِي',
        repeatCount: 1,
        sourceAr: 'أبو داود ٥٠٧٤ • ابن ماجه ٣٨٧١',
      },
      {
        id: 'pm-subhanallah',
        categoryId: 'evening',
        textAr: 'سُبْحَانَ اللَّهِ وَبِحَمْدِهِ',
        repeatCount: 100,
        sourceAr: 'صحيح مسلم ٢٦٩٢',
      },
      {
        id: 'pm-tahlil',
        categoryId: 'evening',
        textAr: 'لَا إِلَهَ إِلَّا اللَّهُ وَحْدَهُ لَا شَرِيكَ لَهُ، لَهُ الْمُلْكُ وَلَهُ الْحَمْدُ، وَهُوَ عَلَى كُلِّ شَيْءٍ قَدِيرٌ',
        repeatCount: 10,
        sourceAr: 'صحيح البخاري ٦٤٠٣ • صحيح مسلم ٢٦٩١',
      },
    ],
  },
  {
    id: 'post-prayer',
    titleAr: 'أذكار ما بعد الصلاة المفروضة',
    subtitleAr: 'التسبيح والتحميد والتكبير عقب التسليم',
    group: 'primary',
    recommendedWindow: 'post-prayer',
    items: [
      {
        id: 'pp-istighfar',
        categoryId: 'post-prayer',
        titleAr: 'الاستغفار عقب التسليم',
        textAr: 'أَسْتَغْفِرُ اللَّهَ',
        repeatCount: 3,
        sourceAr: 'صحيح مسلم ٥٩١',
      },
      {
        id: 'pp-salam',
        categoryId: 'post-prayer',
        textAr: 'اللَّهُمَّ أَنْتَ السَّلَامُ، وَمِنْكَ السَّلَامُ، تَبَارَكْتَ يَا ذَا الْجَلَالِ وَالْإِكْرَامِ',
        repeatCount: 1,
        sourceAr: 'صحيح مسلم ٥٩١',
      },
      {
        id: 'pp-tahlil-1',
        categoryId: 'post-prayer',
        textAr:
          'لَا إِلَهَ إِلَّا اللَّهُ وَحْدَهُ لَا شَرِيكَ لَهُ، لَهُ الْمُلْكُ وَلَهُ الْحَمْدُ وَهُوَ عَلَى كُلِّ شَيْءٍ قَدِيرٌ، اللَّهُمَّ لَا مَانِعَ لِمَا أَعْطَيْتَ، وَلَا مُعْطِيَ لِمَا مَنَعْتَ، وَلَا يَنْفَعُ ذَا الْجَدِّ مِنْكَ الْجَدُّ',
        repeatCount: 1,
        sourceAr: 'صحيح البخاري ٨٤٤ • صحيح مسلم ٥٩٣',
      },
      {
        id: 'pp-subhan',
        categoryId: 'post-prayer',
        titleAr: 'التسبيح',
        textAr: 'سُبْحَانَ اللَّهِ',
        repeatCount: 33,
        sourceAr: 'صحيح مسلم ٥٩٧',
        virtueAr: 'من سبّح دبر كل صلاة ثلاثاً وثلاثين وحمد وكبّر غُفرت خطاياه وإن كانت مثل زبد البحر.',
      },
      {
        id: 'pp-hamd',
        categoryId: 'post-prayer',
        titleAr: 'التحميد',
        textAr: 'الْحَمْدُ لِلَّهِ',
        repeatCount: 33,
        sourceAr: 'صحيح مسلم ٥٩٧',
      },
      {
        id: 'pp-akbar',
        categoryId: 'post-prayer',
        titleAr: 'التكبير',
        textAr: 'اللَّهُ أَكْبَرُ',
        repeatCount: 33,
        sourceAr: 'صحيح مسلم ٥٩٧',
      },
      {
        id: 'pp-tamam',
        categoryId: 'post-prayer',
        titleAr: 'تمام المئة',
        textAr:
          'لَا إِلَهَ إِلَّا اللَّهُ وَحْدَهُ لَا شَرِيكَ لَهُ، لَهُ الْمُلْكُ وَلَهُ الْحَمْدُ وَهُوَ عَلَى كُلِّ شَيْءٍ قَدِيرٌ',
        repeatCount: 1,
        sourceAr: 'صحيح مسلم ٥٩٧',
      },
      {
        id: 'pp-kursi',
        categoryId: 'post-prayer',
        titleAr: 'آية الكرسي',
        textAr: AYAT_AL_KURSI,
        repeatCount: 1,
        sourceAr: 'النسائي في الكبرى ٩٩٢٨ • صححه ابن حبان',
        virtueAr: 'من قرأها دبر كل صلاة مكتوبة لم يمنعه من دخول الجنة إلا أن يموت.',
      },
      {
        id: 'pp-muawwidhat',
        categoryId: 'post-prayer',
        titleAr: 'المعوذات',
        textAr: `${SURAH_IKHLAS}\n\n${SURAH_FALAQ}\n\n${SURAH_NAS}`,
        repeatCount: 1,
        sourceAr: 'أبو داود ١٥٢٣ • النسائي ١٣٣٦',
        noteAr: 'تُقرأ مرة واحدة بعد الظهر والعصر والعشاء، وثلاث مرات بعد الفجر والمغرب.',
      },
    ],
  },
  {
    id: 'sleep',
    titleAr: 'أذكار قبل النوم',
    subtitleAr: 'سكينة الختام وطمأنينة الليل',
    group: 'primary',
    recommendedWindow: 'sleep',
    items: [
      {
        id: 'sl-kursi',
        categoryId: 'sleep',
        titleAr: 'آية الكرسي',
        textAr: AYAT_AL_KURSI,
        repeatCount: 1,
        sourceAr: 'صحيح البخاري ٢٣١١',
        virtueAr: 'لا يزال عليك من الله حافظ ولا يقربك شيطان حتى تصبح.',
      },
      {
        id: 'sl-baqarah',
        categoryId: 'sleep',
        titleAr: 'خواتيم سورة البقرة',
        textAr:
          'آمَنَ الرَّسُولُ بِمَا أُنزِلَ إِلَيْهِ مِن رَّبِّهِ وَالْمُؤْمِنُونَ ۚ كُلٌّ آمَنَ بِاللَّهِ وَمَلَائِكَتِهِ وَكُتُبِهِ وَرُسُلِهِ لَا نُفَرِّقُ بَيْنَ أَحَدٍ مِّن رُّسُلِهِ ۚ وَقَالُوا سَمِعْنَا وَأَطَعْنَا ۖ غُفْرَانَكَ رَبَّنَا وَإِلَيْكَ الْمَصِيرُ ﴿٢٨٥﴾ لَا يُكَلِّفُ اللَّهُ نَفْسًا إِلَّا وُسْعَهَا ۚ لَهَا مَا كَسَبَتْ وَعَلَيْهَا مَا اكْتَسَبَتْ ۗ رَبَّنَا لَا تُؤَاخِذْنَا إِن نَّسِينَا أَوْ أَخْطَأْنَا ۚ رَبَّنَا وَلَا تَحْمِلْ عَلَيْنَا إِصْرًا كَمَا حَمَلْتَهُ عَلَى الَّذِينَ مِن قَبْلِنَا ۚ رَبَّنَا وَلَا تُحَمِّلْنَا مَا لَا طَاقَةَ لَنَا بِهِ ۖ وَاعْفُ عَنَّا وَاغْفِرْ لَنَا وَارْحَمْنَا ۚ أَنتَ مَوْلَانَا فَانصُرْنَا عَلَى الْقَوْمِ الْكَافِرِينَ',
        repeatCount: 1,
        sourceAr: 'صحيح البخاري ٥٠٠٩ • صحيح مسلم ٨٠٧',
        virtueAr: 'من قرأ بالآيتين من آخر سورة البقرة في ليلة كفتاه.',
      },
      {
        id: 'sl-bismika',
        categoryId: 'sleep',
        textAr: 'بِاسْمِكَ رَبِّي وَضَعْتُ جَنْبِي، وَبِكَ أَرْفَعُهُ، فَإِنْ أَمْسَكْتَ نَفْسِي فَارْحَمْهَا، وَإِنْ أَرْسَلْتَهَا فَاحْفَظْهَا بِمَا تَحْفَظُ بِهِ عِبَادَكَ الصَّالِحِينَ',
        repeatCount: 1,
        sourceAr: 'صحيح البخاري ٦٣٢٠ • صحيح مسلم ٢٧١٤',
      },
      {
        id: 'sl-amutu',
        categoryId: 'sleep',
        textAr: 'بِاسْمِكَ اللَّهُمَّ أَمُوتُ وَأَحْيَا',
        repeatCount: 1,
        sourceAr: 'صحيح البخاري ٦٣٢٤',
      },
      {
        id: 'sl-fatima-tasbih',
        categoryId: 'sleep',
        titleAr: 'تسبيح فاطمة',
        textAr: 'سُبْحَانَ اللَّهِ (٣٣) • الْحَمْدُ لِلَّهِ (٣٣) • اللَّهُ أَكْبَرُ (٣٤)',
        repeatCount: 1,
        sourceAr: 'صحيح البخاري ٣٧٠٥ • صحيح مسلم ٢٧٢٧',
        noteAr: 'يمكنك استخدام التسبيح المتتابع: سبحان الله ٣٣، الحمد لله ٣٣، الله أكبر ٣٤.',
      },
      {
        id: 'sl-aslamtu',
        categoryId: 'sleep',
        textAr:
          'اللَّهُمَّ أَسْلَمْتُ نَفْسِي إِلَيْكَ، وَفَوَّضْتُ أَمْرِي إِلَيْكَ، وَوَجَّهْتُ وَجْهِي إِلَيْكَ، وَأَلْجَأْتُ ظَهْرِي إِلَيْكَ، رَغْبَةً وَرَهْبَةً إِلَيْكَ، لَا مَلْجَأَ وَلَا مَنْجَا مِنْكَ إِلَّا إِلَيْكَ، آمَنْتُ بِكِتَابِكَ الَّذِي أَنْزَلْتَ، وَبِنَبِيِّكَ الَّذِي أَرْسَلْتَ',
        repeatCount: 1,
        sourceAr: 'صحيح البخاري ٢٤٧ • صحيح مسلم ٢٧١٠',
      },
    ],
  },
  {
    id: 'wakeup',
    titleAr: 'أذكار الاستيقاظ من النوم',
    subtitleAr: 'حمد الله على نعمة الحياة والعافية',
    group: 'primary',
    recommendedWindow: 'wakeup',
    items: [
      {
        id: 'wu-ahyaana',
        categoryId: 'wakeup',
        textAr: 'الْحَمْدُ لِلَّهِ الَّذِي أَحْيَانَا بَعْدَ مَا أَمَاتَنَا وَإِلَيْهِ النُّشُورُ',
        repeatCount: 1,
        sourceAr: 'صحيح البخاري ٦٣١٢ • صحيح مسلم ٢٧١١',
      },
      {
        id: 'wu-aafani',
        categoryId: 'wakeup',
        textAr: 'الْحَمْدُ لِلَّهِ الَّذِي عَافَانِي فِي جَسَدِي، وَرَدَّ عَلَيَّ رُوحِي، وَأَذِنَ لِي بِذِكْرِهِ',
        repeatCount: 1,
        sourceAr: 'الترمذي ٣٤٠١ • حصن المسلم',
      },
      {
        id: 'wu-taarra',
        categoryId: 'wakeup',
        titleAr: 'من تعارّ من الليل',
        textAr:
          'لَا إِلَهَ إِلَّا اللَّهُ وَحْدَهُ لَا شَرِيكَ لَهُ، لَهُ الْمُلْكُ وَلَهُ الْحَمْدُ وَهُوَ عَلَى كُلِّ شَيْءٍ قَدِيرٌ، الْحَمْدُ لِلَّهِ، وَسُبْحَانَ اللَّهِ، وَلَا إِلَهَ إِلَّا اللَّهُ، وَاللَّهُ أَكْبَرُ، وَلَا حَوْلَ وَلَا قُوَّةَ إِلَّا بِاللَّهِ',
        repeatCount: 1,
        sourceAr: 'صحيح البخاري ١١٥٤',
        virtueAr: 'ثم قال: اللهم اغفر لي، أو دعا، استُجيب له.',
      },
    ],
  },
  {
    id: 'ramadan',
    titleAr: 'رمضان وأدعيته',
    subtitleAr: 'أدعية الهلال والإفطار وليلة القدر',
    group: 'occasion',
    items: [
      {
        id: 'rm-hilal',
        categoryId: 'ramadan',
        titleAr: 'عند رؤية الهلال',
        textAr: 'اللَّهُمَّ أَهِلَّهُ عَلَيْنَا بِالْيُمْنِ وَالْإِيمَانِ، وَالسَّلَامَةِ وَالْإِسْلَامِ، رَبِّي وَرَبُّكَ اللَّهُ',
        repeatCount: 1,
        sourceAr: 'الترمذي ٣٤٥١ • الدارمي ١٧٢٩',
      },
      {
        id: 'rm-iftar',
        categoryId: 'ramadan',
        titleAr: 'عند الإفطار',
        textAr: 'ذَهَبَ الظَّمَأُ، وَابْتَلَّتِ الْعُرُوقُ، وَثَبَتَ الْأَجْرُ إِنْ شَاءَ اللَّهُ',
        repeatCount: 1,
        sourceAr: 'أبو داود ٢٣٥٧ • الدارقطني',
      },
      {
        id: 'rm-qadr',
        categoryId: 'ramadan',
        titleAr: 'دعاء ليلة القدر',
        textAr: 'اللَّهُمَّ إِنَّكَ عَفُوٌّ تُحِبُّ الْعَفْوَ فَاعْفُ عَنِّي',
        repeatCount: 1,
        sourceAr: 'الترمذي ٣٥١٣ • ابن ماجه ٣٨٥٠',
      },
      {
        id: 'rm-host',
        categoryId: 'ramadan',
        titleAr: 'لمن أفطر عند قوم',
        textAr: 'أَفْطَرَ عِنْدَكُمُ الصَّائِمُونَ، وَأَكَلَ طَعَامَكُمُ الْأَبْرَارُ، وَصَلَّتْ عَلَيْكُمُ الْمَلَائِكَةُ',
        repeatCount: 1,
        sourceAr: 'أبو داود ٣٨٥٤ • ابن ماجه ١٧٤٧',
      },
      {
        id: 'rm-insult',
        categoryId: 'ramadan',
        titleAr: 'إذا سابّه أحد وهو صائم',
        textAr: 'إِنِّي صَائِمٌ، إِنِّي صَائِمٌ',
        repeatCount: 1,
        sourceAr: 'صحيح البخاري ١٩٠٤ • صحيح مسلم ١١٥١',
      },
    ],
  },
  {
    id: 'travel',
    titleAr: 'دعاء السفر',
    subtitleAr: 'ركوب الدابة والسفر والرجوع منه',
    group: 'occasion',
    items: [
      {
        id: 'tr-safar',
        categoryId: 'travel',
        titleAr: 'دعاء السفر والركوب',
        textAr:
          'اللَّهُ أَكْبَرُ، اللَّهُ أَكْبَرُ، اللَّهُ أَكْبَرُ، سُبْحَانَ الَّذِي سَخَّرَ لَنَا هَذَا وَمَا كُنَّا لَهُ مُقْرِنِينَ، وَإِنَّا إِلَى رَبِّنَا لَمُنْقَلِبُونَ، اللَّهُمَّ إِنَّا نَسْأَلُكَ فِي سَفَرِنَا هَذَا الْبِرَّ وَالتَّقْوَى، وَمِنَ الْعَمَلِ مَا تَرْضَى، اللَّهُمَّ هَوِّنْ عَلَيْنَا سَفَرَنَا هَذَا وَاطْوِ عَنَّا بُعْدَهُ، اللَّهُمَّ أَنْتَ الصَّاحِبُ فِي السَّفَرِ، وَالْخَلِيفَةُ فِي الْأَهْلِ، اللَّهُمَّ إِنِّي أَعُوذُ بِكَ مِنْ وَعْثَاءِ السَّفَرِ، وَكَآبَةِ الْمَنْظَرِ، وَسُوءِ الْمُنْقَلَبِ فِي الْمَالِ وَالْأَهْلِ',
        repeatCount: 1,
        sourceAr: 'صحيح مسلم ١٣٤٢',
      },
      {
        id: 'tr-return',
        categoryId: 'travel',
        titleAr: 'عند الرجوع من السفر',
        textAr: 'آيِبُونَ، تَائِبُونَ، عَابِدُونَ، لِرَبِّنَا حَامِدُونَ',
        repeatCount: 1,
        sourceAr: 'صحيح مسلم ١٣٤٢',
        noteAr: 'يُقال بعد دعاء السفر نفسه عند العودة.',
      },
      {
        id: 'tr-resident',
        categoryId: 'travel',
        titleAr: 'دعاء المقيم للمسافر',
        textAr: 'أَسْتَوْدِعُ اللَّهَ دِينَكَ، وَأَمَانَتَكَ، وَخَوَاتِيمَ عَمَلِكَ',
        repeatCount: 1,
        sourceAr: 'أبو داود ٢٦٠٠ • الترمذي ٣٤٤٣',
      },
    ],
  },
  {
    id: 'istikhara',
    titleAr: 'الاستخارة',
    subtitleAr: 'صفة الصلاة والدعاء المأثور',
    group: 'occasion',
    guideStepsAr: [
      'يتوضأ العبد ويصلي ركعتين من غير الفريضة بنية الاستخارة.',
      'يقرأ فيهما ما تيسر من القرآن بعد الفاتحة.',
      'بعد السلام (أو قبل السلام بعد التشهد) يدعو بالدعاء المأثور ويسمّي حاجته.',
      'يمضي بعد ذلك في الأمر مع بذل الأسباب والمشورة، ويُستحسن تكرارها عند التردد.',
    ],
    items: [
      {
        id: 'is-dua',
        categoryId: 'istikhara',
        titleAr: 'دعاء صلاة الاستخارة',
        textAr:
          'اللَّهُمَّ إِنِّي أَسْتَخِيرُكَ بِعِلْمِكَ، وَأَسْتَقْدِرُكَ بِقُدْرَتِكَ، وَأَسْأَلُكَ مِنْ فَضْلِكَ الْعَظِيمِ، فَإِنَّكَ تَقْدِرُ وَلَا أَقْدِرُ، وَتَعْلَمُ وَلَا أَعْلَمُ، وَأَنْتَ عَلَّامُ الْغُيُوبِ، اللَّهُمَّ إِنْ كُنْتَ تَعْلَمُ أَنَّ هَذَا الْأَمْرَ خَيْرٌ لِي فِي دِينِي وَمَعَاشِي وَعَاقِبَةِ أَمْرِي فَاقْدُرْهُ لِي وَيَسِّرْهُ لِي ثُمَّ بَارِكْ لِي فِيهِ، وَإِنْ كُنْتَ تَعْلَمُ أَنَّ هَذَا الْأَمْرَ شَرٌّ لِي فِي دِينِي وَمَعَاشِي وَعَاقِبَةِ أَمْرِي فَاصْرِفْهُ عَنِّي وَاصْرِفْنِي عَنْهُ وَاقْدُرْ لِيَ الْخَيْرَ حَيْثُ كَانَ ثُمَّ أَرْضِنِي بِهِ',
        repeatCount: 1,
        sourceAr: 'صحيح البخاري ١١٦٢',
        noteAr: 'عند قول «هذا الأمر» يسمّي حاجته أو يستحضرها بقلبه.',
      },
    ],
  },
  {
    id: 'khatm-quran',
    titleAr: 'دعاء ختم القرآن',
    subtitleAr: 'أدعية مأثورة جامعة وتنبيه علمي لطيف',
    group: 'occasion',
    scholarlyNoteAr:
      'لم يثبت عن النبي صلى الله عليه وسلم نصّ واحد معيّن واجب لختم القرآن؛ إنما ثبت عن أنس بن مالك رضي الله عنه أنه كان يجمع أهله ويدعو عند الختم. لذا يصح الدعاء بما تيسّر من جوامع الدعاء القرآني والنبوي.',
    items: [
      {
        id: 'kh-q1',
        categoryId: 'khatm-quran',
        titleAr: 'دعاء قرآني جامع',
        textAr: 'رَبَّنَا آتِنَا فِي الدُّنْيَا حَسَنَةً وَفِي الْآخِرَةِ حَسَنَةً وَقِنَا عَذَابَ النَّارِ',
        repeatCount: 1,
        sourceAr: 'سورة البقرة ٢٠١ • صحيح البخاري ٤٥٢٢',
      },
      {
        id: 'kh-q2',
        categoryId: 'khatm-quran',
        titleAr: 'الثبات على الهداية',
        textAr: 'رَبَّنَا لَا تُزِغْ قُلُوبَنَا بَعْدَ إِذْ هَدَيْتَنَا وَهَبْ لَنَا مِن لَّدُنكَ رَحْمَةً ۚ إِنَّكَ أَنتَ الْوَهَّابُ',
        repeatCount: 1,
        sourceAr: 'سورة آل عمران ٨',
      },
      {
        id: 'kh-q3',
        categoryId: 'khatm-quran',
        titleAr: 'الانتفاع بالقرآن',
        textAr:
          'اللَّهُمَّ اجْعَلِ الْقُرْآنَ رَبِيعَ قُلُوبِنَا، وَنُورَ صُدُورِنَا، وَجَلَاءَ أَحْزَانِنَا، وَذَهَابَ هُمُومِنَا',
        repeatCount: 1,
        sourceAr: 'مقتبس من حديث صحيح رواه أحمد ٣٧١٢',
      },
      {
        id: 'kh-q4',
        categoryId: 'khatm-quran',
        titleAr: 'الهدى والتقى والعفاف',
        textAr: 'اللَّهُمَّ إِنِّي أَسْأَلُكَ الْهُدَى وَالتُّقَى وَالْعَفَافَ وَالْغِنَى',
        repeatCount: 1,
        sourceAr: 'صحيح مسلم ٢٧٢١',
      },
    ],
  },
  {
    id: 'adhan-mosque',
    titleAr: 'الأذان والمسجد',
    subtitleAr: 'بعد سماع الأذان ودخول المسجد والخروج منه',
    group: 'extra',
    items: [
      {
        id: 'ms-adhan',
        categoryId: 'adhan-mosque',
        titleAr: 'بعد الأذان',
        textAr:
          'اللَّهُمَّ رَبَّ هَذِهِ الدَّعْوَةِ التَّامَّةِ، وَالصَّلَاةِ الْقَائِمَةِ، آتِ مُحَمَّدًا الْوَسِيلَةَ وَالْفَضِيلَةَ، وَابْعَثْهُ مَقَامًا مَحْمُودًا الَّذِي وَعَدْتَهُ',
        repeatCount: 1,
        sourceAr: 'صحيح البخاري ٦١٤',
        virtueAr: 'حلّت له شفاعة النبي صلى الله عليه وسلم يوم القيامة.',
      },
      {
        id: 'ms-enter',
        categoryId: 'adhan-mosque',
        titleAr: 'دخول المسجد',
        textAr: 'اللَّهُمَّ افْتَحْ لِي أَبْوَابَ رَحْمَتِكَ',
        repeatCount: 1,
        sourceAr: 'صحيح مسلم ٧١٣',
      },
      {
        id: 'ms-exit',
        categoryId: 'adhan-mosque',
        titleAr: 'الخروج من المسجد',
        textAr: 'اللَّهُمَّ إِنِّي أَسْأَلُكَ مِنْ فَضْلِكَ',
        repeatCount: 1,
        sourceAr: 'صحيح مسلم ٧١٣',
      },
    ],
  },
  {
    id: 'home-restroom',
    titleAr: 'المنزل والخلاء',
    subtitleAr: 'أذكار الدخول والخروج اليومية',
    group: 'extra',
    items: [
      {
        id: 'hm-exit',
        categoryId: 'home-restroom',
        titleAr: 'الخروج من المنزل',
        textAr: 'بِسْمِ اللَّهِ، تَوَكَّلْتُ عَلَى اللَّهِ، وَلَا حَوْلَ وَلَا قُوَّةَ إِلَّا بِاللَّهِ',
        repeatCount: 1,
        sourceAr: 'أبو داود ٥٠٩٥ • الترمذي ٣٤٢٦',
      },
      {
        id: 'hm-wc-in',
        categoryId: 'home-restroom',
        titleAr: 'دخول الخلاء',
        textAr: 'اللَّهُمَّ إِنِّي أَعُوذُ بِكَ مِنَ الْخُبُثِ وَالْخَبَائِثِ',
        repeatCount: 1,
        sourceAr: 'صحيح البخاري ١٤٢ • صحيح مسلم ٣٧٥',
      },
      {
        id: 'hm-wc-out',
        categoryId: 'home-restroom',
        titleAr: 'الخروج من الخلاء',
        textAr: 'غُفْرَانَكَ',
        repeatCount: 1,
        sourceAr: 'أبو داود ٣٠ • الترمذي ٧',
      },
    ],
  },
  {
    id: 'distress',
    titleAr: 'الكرب والهم',
    subtitleAr: 'أدعية تفريج الهمّ والسكينة عند الشدة',
    group: 'extra',
    items: [
      {
        id: 'ds-yunus',
        categoryId: 'distress',
        titleAr: 'دعوة ذي النون',
        textAr: 'لَا إِلَهَ إِلَّا أَنْتَ سُبْحَانَكَ إِنِّي كُنْتُ مِنَ الظَّالِمِينَ',
        repeatCount: 1,
        sourceAr: 'سورة الأنبياء ٨٧ • الترمذي ٣٥٠٥',
      },
      {
        id: 'ds-karb',
        categoryId: 'distress',
        titleAr: 'دعاء الكرب',
        textAr:
          'لَا إِلَهَ إِلَّا اللَّهُ الْعَظِيمُ الْحَلِيمُ، لَا إِلَهَ إِلَّا اللَّهُ رَبُّ الْعَرْشِ الْعَظِيمِ، لَا إِلَهَ إِلَّا اللَّهُ رَبُّ السَّمَاوَاتِ وَرَبُّ الْأَرْضِ وَرَبُّ الْعَرْشِ الْكَرِيمِ',
        repeatCount: 1,
        sourceAr: 'صحيح البخاري ٦٣٤٦ • صحيح مسلم ٢٧٣٠',
      },
      {
        id: 'ds-rahmah',
        categoryId: 'distress',
        textAr:
          'اللَّهُمَّ رَحْمَتَكَ أَرْجُو فَلَا تَكِلْنِي إِلَى نَفْسِي طَرْفَةَ عَيْنٍ، وَأَصْلِحْ لِي شَأْنِي كُلَّهُ، لَا إِلَهَ إِلَّا أَنْتَ',
        repeatCount: 1,
        sourceAr: 'أبو داود ٥٠٩٠ • أحمد ٢٠٤٣٠',
      },
    ],
  },
];

export const POST_PRAYER_TASBIH_SEQUENCE: readonly {
  id: string;
  labelAr: string;
  shortLabelAr?: string;
  target: number;
  sourceAr: string;
  isQuranic?: boolean;
}[] = [
  {
    id: 'istighfar',
    labelAr: 'أَسْتَغْفِرُ اللَّهَ',
    shortLabelAr: 'الاستغفار',
    target: 3,
    sourceAr: 'صحيح مسلم ٥٩١',
  },
  {
    id: 'subhan',
    labelAr: 'سُبْحَانَ اللَّهِ',
    shortLabelAr: 'سبحان الله',
    target: 33,
    sourceAr: 'صحيح مسلم ٥٩٧',
  },
  {
    id: 'hamd',
    labelAr: 'الْحَمْدُ لِلَّهِ',
    shortLabelAr: 'الحمد لله',
    target: 33,
    sourceAr: 'صحيح مسلم ٥٩٧',
  },
  {
    id: 'akbar',
    labelAr: 'اللَّهُ أَكْبَرُ',
    shortLabelAr: 'الله أكبر',
    target: 33,
    sourceAr: 'صحيح مسلم ٥٩٧',
  },
  {
    id: 'tamam',
    labelAr: 'لَا إِلَهَ إِلَّا اللَّهُ وَحْدَهُ لَا شَرِيكَ لَهُ، لَهُ الْمُلْكُ وَلَهُ الْحَمْدُ وَهُوَ عَلَى كُلِّ شَيْءٍ قَدِيرٌ',
    shortLabelAr: 'تمام المئة',
    target: 1,
    sourceAr: 'صحيح مسلم ٥٩٧',
  },
  {
    id: 'kursi',
    labelAr: `﴿ ${AYAT_AL_KURSI} ﴾`,
    shortLabelAr: 'آية الكرسي',
    target: 1,
    sourceAr: 'النسائي في الكبرى ٩٩٢٨ • صححه ابن حبان',
    isQuranic: true,
  },
  {
    id: 'muawwidhat',
    labelAr: `﴿ ${SURAH_IKHLAS} ﴾\n\n﴿ ${SURAH_FALAQ} ﴾\n\n﴿ ${SURAH_NAS} ﴾`,
    shortLabelAr: 'المعوذات',
    target: 1,
    sourceAr: 'أبو داود ١٥٢٣ • النسائي ١٣٣٦',
    isQuranic: true,
  },
];

export function getAdhkarCategoryById(id: string | null | undefined): AdhkarCategory | undefined {
  if (!id) return undefined;
  const normalized = id === 'after-prayer' ? 'post-prayer' : id;
  return ADHKAR_CATEGORIES.find((cat) => cat.id === normalized);
}

export function normalizeAdhkarQuery(input: string): string {
  return input
    .toLowerCase()
    .replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/\s+/g, ' ')
    .trim();
}

export function searchAdhkar(query: string): Array<{category: AdhkarCategory; item: DhikrItem}> {
  const q = normalizeAdhkarQuery(query);
  if (!q) return [];
  const results: Array<{category: AdhkarCategory; item: DhikrItem}> = [];
  for (const category of ADHKAR_CATEGORIES) {
    const catNorm = normalizeAdhkarQuery(`${category.titleAr} ${category.subtitleAr}`);
    for (const item of category.items) {
      const itemNorm = normalizeAdhkarQuery(`${item.titleAr ?? ''} ${item.textAr} ${item.sourceAr}`);
      if (catNorm.includes(q) || itemNorm.includes(q)) {
        results.push({category, item});
      }
    }
  }
  return results;
}

export function getCategoryTotalCount(categoryId: AdhkarCategoryId): number {
  const cat = getAdhkarCategoryById(categoryId);
  if (!cat) return 0;
  return cat.items.reduce((sum, item) => sum + item.repeatCount, 0);
}
