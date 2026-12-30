import test from 'node:test';
import assert from 'node:assert/strict';
import type {ReciterProfile} from '../../../types';
import {
  buildBaseReciterKey,
  classifyRiwayahKey,
  classifyStyleAr,
  extractReciterInitial,
  filterReciters,
  groupRecitersByBaseName,
  matchesReciterQuery,
  normalizeReciterArabic,
} from './reciterSearch';

const SAMPLE_RECITERS: ReciterProfile[] = [
  {
    id: 'husary',
    nameAr: 'محمود خليل الحصري',
    nameEn: 'Mahmoud Khalil Al-Husary',
    styleAr: 'مرتل',
    riwayah: 'hafs',
    riwayahLabelAr: 'حفص عن عاصم',
    provider: 'everyayah',
    providerPath: 'Husary_128kbps',
    availableBitrates: [64, 128],
    defaultBitrate: 128,
    supportsAyahGapless: true,
    syncMode: 'ayah',
    school: 'egyptian',
    attributionNote: 'EveryAyah',
  },
  {
    id: 'husary-mujawwad',
    nameAr: 'محمود خليل الحصري',
    nameEn: 'Mahmoud Khalil Al-Husary (Mujawwad)',
    styleAr: 'مجود',
    riwayah: 'hafs',
    riwayahLabelAr: 'حفص عن عاصم',
    provider: 'everyayah',
    providerPath: 'Husary_128kbps_Mujawwad',
    availableBitrates: [64, 128],
    defaultBitrate: 128,
    supportsAyahGapless: true,
    syncMode: 'ayah',
    school: 'egyptian',
    attributionNote: 'EveryAyah',
  },
  {
    id: 'mp3q-husary-warsh',
    nameAr: 'محمود خليل الحصري',
    nameEn: 'Mahmoud Khalil Al-Husary',
    styleAr: 'مرتل',
    riwayah: 'warsh',
    riwayahLabelAr: 'ورش عن نافع',
    provider: 'mp3quran',
    providerPath: 'https://cdn.mp3quran.net/audio/husary/r2/',
    surahServerUrl: 'https://cdn.mp3quran.net/audio/husary/r2/',
    surahTotal: 114,
    availableBitrates: [128],
    defaultBitrate: 128,
    supportsAyahGapless: false,
    syncMode: 'surah',
    school: 'egyptian',
    attributionNote: 'MP3Quran',
  },
  {
    id: 'alafasy',
    nameAr: 'مشاري راشد العفاسي',
    nameEn: 'Mishary Rashid Alafasy',
    styleAr: 'مرتل',
    riwayah: 'hafs',
    riwayahLabelAr: 'حفص عن عاصم',
    provider: 'everyayah',
    providerPath: 'Alafasy_128kbps',
    availableBitrates: [64, 128],
    defaultBitrate: 128,
    supportsAyahGapless: true,
    syncMode: 'ayah',
    school: 'haramain',
    attributionNote: 'EveryAyah',
  },
  {
    id: 'mp3q-islam-sobhi',
    nameAr: 'إسلام صبحي',
    nameEn: 'Islam Sobhi',
    styleAr: 'مرتل',
    riwayah: 'hafs',
    riwayahLabelAr: 'حفص عن عاصم',
    provider: 'mp3quran',
    providerPath: 'https://cdn.mp3quran.net/audio/islam-sobhi/r1/',
    surahServerUrl: 'https://cdn.mp3quran.net/audio/islam-sobhi/r1/',
    surahTotal: 109,
    availableBitrates: [128],
    defaultBitrate: 128,
    supportsAyahGapless: false,
    syncMode: 'surah',
    school: 'modern',
    attributionNote: 'MP3Quran',
  },
];

test('normalizeReciterArabic ignores hamza variants, ta-marbuta, tashkeel, and leading ال', () => {
  assert.equal(normalizeReciterArabic('إِسْلامُ صُبْحِي'), 'اسلام صبحي');
  assert.equal(normalizeReciterArabic('الشيخ الحصري'), 'حصري');
  assert.equal(normalizeReciterArabic('أحمد العجمي'), normalizeReciterArabic('احمد عجمي'));
});

test('matchesReciterQuery finds reciters by forgiving Arabic and English queries', () => {
  assert.equal(matchesReciterQuery(SAMPLE_RECITERS[0], 'حصري'), true);
  assert.equal(matchesReciterQuery(SAMPLE_RECITERS[0], 'الحصرى'), true);
  assert.equal(matchesReciterQuery(SAMPLE_RECITERS[3], 'alafasy'), true);
  assert.equal(matchesReciterQuery(SAMPLE_RECITERS[4], 'اسلام صبحي'), true);
  assert.equal(matchesReciterQuery(SAMPLE_RECITERS[2], 'ورش'), true);
  assert.equal(matchesReciterQuery(SAMPLE_RECITERS[3], 'منشاوي'), false);
});

test('groupRecitersByBaseName collapses multiple styles and riwayat of the same Qari cleanly', () => {
  const groups = groupRecitersByBaseName(
    SAMPLE_RECITERS,
    new Set(['alafasy']),
    new Set(['husary'])
  );
  assert.equal(groups.length, 3);
  // Favorite sorts first
  assert.equal(groups[0].displayNameAr, 'مشاري راشد العفاسي');
  const husary = groups.find((g) => g.displayNameAr === 'محمود خليل الحصري');
  assert.ok(husary);
  assert.equal(husary.variants.length, 3);
  assert.equal(husary.hasAyahSynced, true);
  assert.equal(husary.hasOffline, true);
  assert.equal(husary.primaryVariant.id, 'husary');
});

test('filterReciters filters strictly by ayah sync, complete-114, other-riwayah, and style', () => {
  const ayahOnly = filterReciters(SAMPLE_RECITERS, {
    query: '',
    filter: 'ayah',
    favoriteIds: new Set(),
    cachedIds: new Set(),
  });
  assert.equal(ayahOnly.length, 3);

  const completeOnly = filterReciters(SAMPLE_RECITERS, {
    query: '',
    filter: 'complete-114',
    favoriteIds: new Set(),
    cachedIds: new Set(),
  });
  assert.equal(completeOnly.some((r) => r.id === 'mp3q-islam-sobhi'), false);
  assert.equal(completeOnly.length, 4);

  const otherRiwayah = filterReciters(SAMPLE_RECITERS, {
    query: '',
    filter: 'other-riwayah',
    favoriteIds: new Set(),
    cachedIds: new Set(),
  });
  assert.equal(otherRiwayah.length, 1);
  assert.equal(otherRiwayah[0].id, 'mp3q-husary-warsh');

  const mujawwad = filterReciters(SAMPLE_RECITERS, {
    query: '',
    filter: 'mujawwad',
    favoriteIds: new Set(),
    cachedIds: new Set(),
  });
  assert.equal(mujawwad.length, 1);
  assert.equal(mujawwad[0].id, 'husary-mujawwad');
});

test('extractReciterInitial, buildBaseReciterKey, classifyRiwayahKey, classifyStyleAr', () => {
  assert.equal(extractReciterInitial('محمود خليل الحصري'), 'ح');
  assert.equal(extractReciterInitial('الشيخ أبو بكر الشاطري'), 'ش');
  assert.equal(buildBaseReciterKey('محمود خليل الحصري (المعلّم)'), buildBaseReciterKey('محمود خليل الحصري'));
  assert.equal(classifyRiwayahKey('ورش عن نافع من طريق الأزرق'), 'warsh');
  assert.equal(classifyRiwayahKey('قالون عن نافع'), 'qaloon');
  assert.equal(classifyRiwayahKey('الدوري عن أبي عمرو'), 'al-duri');
  assert.equal(classifyRiwayahKey('حفص عن عاصم'), 'hafs');
  assert.equal(classifyStyleAr('حفص عن عاصم - المصحف المعلم'), 'معلم');
  assert.equal(classifyStyleAr('حفص عن عاصم - المصحف المجود'), 'مجود');
  assert.equal(classifyStyleAr('حفص عن عاصم - مرتل'), 'مرتل');
});

test('matchesReciterQuery finds Sheikh Abdulrahman Mossad via Arabic and English aliases', () => {
  const mossad: ReciterProfile = {
    id: 'abdulrahman-mossad',
    nameAr: 'عبد الرحمن مسعد',
    nameEn: 'Abdul Rahman Musaad',
    searchAliases: [
      'عبدالرحمن مسعد',
      'عبد الرحمن مسعد',
      'مسعد',
      'abdulrahman mossad',
      'abdelrahman mossad',
      'mossad',
      'musaad',
    ],
    previewSurahNumber: 67,
    styleAr: 'مرتل',
    riwayah: 'hafs',
    riwayahLabelAr: 'حفص عن عاصم',
    provider: 'way2quran',
    providerPath: 'https://media.way2quran.com/abdul-rahman-musaad/hafs-an-asim/',
    surahServerUrl: 'https://media.way2quran.com/abdul-rahman-musaad/hafs-an-asim/',
    surahList: [11, 15, 17, 25, 32, 49, 67, 73, 78, 87, 88, 93, 94, 95, 100, 101, 107, 112, 113, 114],
    surahTotal: 20,
    availableBitrates: [128],
    defaultBitrate: 128,
    supportsAyahGapless: false,
    syncMode: 'surah',
    school: 'modern',
    attributionNote: 'Way2Quran',
  };

  assert.equal(matchesReciterQuery(mossad, 'عبدالرحمن مسعد'), true);
  assert.equal(matchesReciterQuery(mossad, 'عبد الرحمن مسعد'), true);
  assert.equal(matchesReciterQuery(mossad, 'مسعد'), true);
  assert.equal(matchesReciterQuery(mossad, 'mossad'), true);
  assert.equal(matchesReciterQuery(mossad, 'musaad'), true);
  assert.equal(matchesReciterQuery(mossad, 'abdelrahman mossad'), true);
  assert.equal(mossad.surahList?.includes(1), false);
  assert.equal(mossad.surahList?.includes(67), true);
  assert.equal(mossad.surahList?.length, 20);
});
