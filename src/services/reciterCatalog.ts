import {db} from '../db/schema';
import mp3SnapshotRaw from '../data/verifiedMp3QuranSnapshot.json';
import {
  buildBaseReciterKey,
  classifyRiwayahKey,
  classifyStyleAr,
  isReciterAyahSynced,
  normalizeReciterArabic,
} from '../features/audio/utils/reciterSearch';
import type {
  AudioBitrate,
  AudioMirror,
  ReciterCatalogCacheEntry,
  ReciterProfile,
} from '../types';
import {getGlobalAyahIndex} from '../data/madaniPageMap';

const CATALOG_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

/**
 * Normalizes a streaming server base URL:
 * - Upgrades http:// to https:// to prevent mixed-content browser blocks
 * - Collapses accidental duplicate slashes in the path (preserving https://)
 * - Guarantees a single trailing slash
 */
export function normalizeHttpsServerUrl(rawServer: string): string | null {
  const trimmed = rawServer.trim();
  if (!trimmed) return null;
  let candidate = trimmed;
  if (candidate.startsWith('http://')) {
    candidate = `https://${candidate.slice('http://'.length)}`;
  } else if (candidate.startsWith('//')) {
    candidate = `https:${candidate}`;
  }
  if (!candidate.startsWith('https://')) return null;

  const rest = candidate.slice('https://'.length).replace(/\/{2,}/g, '/').replace(/\/+$/, '');
  if (!rest || !rest.includes('.')) return null;
  return `https://${rest}/`;
}

/**
 * Builds a clean zero-padded Surah-level MP3 URL (e.g., ".../001.mp3").
 * Guarantees zero double slashes or missing slashes.
 */
export function buildSurahStreamUrl(server: string, surahNumber: number): string {
  const base = server.replace(/\/+$/, '');
  const s = String(Math.max(1, Math.min(114, Math.floor(surahNumber)))).padStart(3, '0');
  return `${base}/${s}.mp3`;
}

/**
 * Builds an exact EveryAyah / QDC zero-padded ayah MP3 URL (e.g., ".../001001.mp3").
 * NEVER emits "1:1.mp3".
 */
export function buildEveryAyahUrl(
  baseUrlOrFolder: string,
  surahNumber: number,
  ayahNumber: number
): string {
  const s = String(Math.max(1, Math.min(114, Math.floor(surahNumber)))).padStart(3, '0');
  const a = String(Math.max(1, Math.floor(ayahNumber))).padStart(3, '0');
  const file = `${s}${a}.mp3`;
  if (baseUrlOrFolder.startsWith('https://') || baseUrlOrFolder.startsWith('http://')) {
    const clean = normalizeHttpsServerUrl(baseUrlOrFolder);
    if (clean) return `${clean}${file}`;
  }
  const cleanFolder = baseUrlOrFolder.replace(/^\/+|\/+$/g, '').replace(/\/{2,}/g, '/');
  return `https://everyayah.com/data/${cleanFolder}/${file}`;
}

/**
 * Live-verified alternate HTTPS mirrors (HTTP 200 audio/mpeg confirmed) for resilient failover.
 */
const VERIFIED_MIRRORS: Record<string, AudioMirror[]> = {
  alafasy: [
    {provider: 'quran-com', baseUrl: 'https://verses.quran.com/Alafasy/mp3/'},
    {provider: 'alquran-cloud', baseUrl: 'ar.alafasy', bitrate: 128},
  ],
  husary: [
    {provider: 'alquran-cloud', baseUrl: 'ar.husary', bitrate: 128},
  ],
  'husary-mujawwad': [
    {provider: 'alquran-cloud', baseUrl: 'ar.husarymujawwad', bitrate: 128},
  ],
  'husary-muallim': [
    {
      provider: 'everyayah',
      baseUrl: 'https://mirrors.quranicaudio.com/everyayah/Husary_Muallim_128kbps/',
    },
  ],
  minshawi: [
    {provider: 'quran-com', baseUrl: 'https://verses.quran.com/Minshawi/Murattal/mp3/'},
    {provider: 'alquran-cloud', baseUrl: 'ar.minshawi', bitrate: 128},
  ],
  'minshawi-mujawwad': [
    {provider: 'quran-com', baseUrl: 'https://verses.quran.com/Minshawi/Mujawwad/mp3/'},
    {provider: 'alquran-cloud', baseUrl: 'ar.minshawimujawwad', bitrate: 64},
  ],
  abdulbasit: [
    {provider: 'quran-com', baseUrl: 'https://verses.quran.com/AbdulBaset/Mujawwad/mp3/'},
  ],
  'abdulbasit-murattal': [
    {provider: 'quran-com', baseUrl: 'https://verses.quran.com/AbdulBaset/Murattal/mp3/'},
    {provider: 'alquran-cloud', baseUrl: 'ar.abdulbasitmurattal', bitrate: 192},
  ],
  maher: [
    {provider: 'alquran-cloud', baseUrl: 'ar.mahermuaiqly', bitrate: 128},
  ],
  sudais: [
    {provider: 'quran-com', baseUrl: 'https://verses.quran.com/Sudais/mp3/'},
    {provider: 'alquran-cloud', baseUrl: 'ar.abdurrahmaansudais', bitrate: 192},
  ],
  shuraim: [
    {provider: 'quran-com', baseUrl: 'https://verses.quran.com/Shuraym/mp3/'},
    {provider: 'alquran-cloud', baseUrl: 'ar.saoodshuraym', bitrate: 64},
  ],
  shatri: [
    {provider: 'quran-com', baseUrl: 'https://verses.quran.com/Shatri/mp3/'},
    {provider: 'alquran-cloud', baseUrl: 'ar.shaatree', bitrate: 128},
  ],
  'hani-rifai': [
    {provider: 'quran-com', baseUrl: 'https://verses.quran.com/Rifai/mp3/'},
    {provider: 'alquran-cloud', baseUrl: 'ar.hanirifai', bitrate: 192},
  ],
  hudhaify: [
    {provider: 'alquran-cloud', baseUrl: 'ar.hudhaify', bitrate: 128},
  ],
  ajamy: [
    {provider: 'alquran-cloud', baseUrl: 'ar.ahmedajamy', bitrate: 128},
  ],
  ayyoub: [
    {provider: 'alquran-cloud', baseUrl: 'ar.muhammadayyoub', bitrate: 128},
  ],
  jibreel: [
    {provider: 'alquran-cloud', baseUrl: 'ar.muhammadjibreel', bitrate: 128},
  ],
  basfar: [
    {provider: 'alquran-cloud', baseUrl: 'ar.abdullahbasfar', bitrate: 192},
  ],
};

/**
 * Curated most reliable iconic voices ("الأكثر ثباتاً").
 */
const CORE_TIER_AYAH_IDS = new Set([
  'alafasy',
  'husary',
  'husary-mujawwad',
  'husary-muallim',
  'minshawi',
  'minshawi-mujawwad',
  'abdulbasit-murattal',
  'abdulbasit',
  'maher',
  'sudais',
  'shuraim',
  'dosari',
  'ghamadi',
  'shatri',
  'hudhaify',
  'banna',
]);

const CORE_TIER_MP3Q_SLUGS = [
  'islam-sobhi',
  'hazza-balushi',
  'raad-kurdi',
  'bandar-baleela',
  'khalid-jalil',
];

interface Mp3QuranSnapshotMoshaf {
  reciterId: number;
  nameAr: string;
  nameEn: string;
  moshafId: number;
  moshafNameAr: string;
  rewayaId: number;
  rewayaNameAr: string;
  moshafType: number;
  server: string;
  surahTotal: number;
  surahList: number[];
}

interface Mp3QuranApiReciter {
  id: number;
  name: string;
  moshaf?: {
    id: number;
    name: string;
    rewaya_id: number;
    server: string;
    surah_total: number;
    moshaf_type: number;
    surah_list: string;
  }[];
}

const EGYPTIAN_KEYWORDS = [
  'حصري', 'منشاوي', 'عبدالباسط', 'عبد الباسط', 'بنا', 'رفعت',
  'مصطفى اسماعيل', 'طبلاوي', 'شعيشع', 'طاروطي', 'نعينع', 'جبريل',
  'حجاج السويسي', 'علي حجاج', 'كامل يوسف', 'عبدالحكيم', 'سلامه', 'صوفي',
];

const HARAMAIN_KEYWORDS = [
  'عفاسي', 'معيقلي', 'سديس', 'شريم', 'دوسري', 'قطامي', 'غامدي',
  'عجمي', 'علي جابر', 'محمد ايوب', 'ادريس ابكر', 'فارس عباد',
  'خالد جليل', 'بليله', 'بو خاطر', 'بوخاطر', 'طنيجي', 'هاني رفاعي',
  'بصفر', 'شاطري', 'جهني', 'خياط', 'حذيفي', 'اخضر', 'بدير',
  'محسن قاسم', 'مطرود', 'قحطاني', 'سهل ياسين', 'نبيل رفاعي',
];

const MODERN_KEYWORDS = [
  'اسلام صبحي', 'هزاع بلوشي', 'لحيدان', 'رعد كردي', 'وديع يمني',
  'قزابري', 'عيون كوشي', 'ايمن سويد', 'منصور سالمي', 'ماجد زامل',
  'عمر هشام', 'هيثم دخين', 'بدر تركي', 'شعبان',
];

function classifySchool(nameAr: string): ReciterProfile['school'] {
  const n = normalizeReciterArabic(nameAr);
  if (EGYPTIAN_KEYWORDS.some((k) => n.includes(normalizeReciterArabic(k)))) return 'egyptian';
  if (HARAMAIN_KEYWORDS.some((k) => n.includes(normalizeReciterArabic(k)))) return 'haramain';
  if (MODERN_KEYWORDS.some((k) => n.includes(normalizeReciterArabic(k)))) return 'modern';
  return 'other';
}

/**
 * 46 live-verified EveryAyah ayah-by-ayah synced streams (HEAD 200, audio/mpeg, CORS: *).
 * ZERO guessed folders — every single entry below was verified directly against everyayah.com.
 */
export const VERIFIED_AYAH_SYNCED_RECITERS: readonly ReciterProfile[] = [
  // ---- المدرسة المصرية ----
  makeEA('husary', 'محمود خليل الحصري', 'Mahmoud Khalil Al-Husary', 'مرتل', 'hafs', 'Husary_128kbps', [64, 128], 128, 'egyptian'),
  makeEA('husary-mujawwad', 'محمود خليل الحصري', 'Mahmoud Khalil Al-Husary (Mujawwad)', 'مجود', 'hafs', 'Husary_128kbps_Mujawwad', [64, 128], 128, 'egyptian'),
  makeEA('husary-muallim', 'محمود خليل الحصري', 'Mahmoud Khalil Al-Husary (Muallim)', 'معلم', 'hafs', 'Husary_Muallim_128kbps', [128], 128, 'egyptian'),
  makeEA('minshawi', 'محمد صديق المنشاوي', 'Muhammad Siddiq Al-Minshawi', 'مرتل', 'hafs', 'Minshawy_Murattal_128kbps', [128], 128, 'egyptian'),
  makeEA('minshawi-mujawwad', 'محمد صديق المنشاوي', 'Muhammad Siddiq Al-Minshawi (Mujawwad)', 'مجود', 'hafs', 'Minshawy_Mujawwad_192kbps', [64, 192], 192, 'egyptian'),
  makeEA('minshawi-teacher', 'محمد صديق المنشاوي', 'Muhammad Siddiq Al-Minshawi (Muallim)', 'معلم', 'hafs', 'Minshawy_Teacher_128kbps', [128], 128, 'egyptian'),
  makeEA('abdulbasit', 'عبد الباسط عبد الصمد', 'Abdul Basit Abdus Samad (Mujawwad)', 'مجود', 'hafs', 'Abdul_Basit_Mujawwad_128kbps', [128], 128, 'egyptian'),
  makeEA('abdulbasit-murattal', 'عبد الباسط عبد الصمد', 'Abdul Basit Abdus Samad (Murattal)', 'مرتل', 'hafs', 'Abdul_Basit_Murattal_192kbps', [64, 192], 192, 'egyptian'),
  makeEA('banna', 'محمود علي البنا', 'Mahmoud Ali Al-Banna', 'مرتل', 'hafs', 'Mahmoud_Ali_Al_Banna_32kbps', [32], 32, 'egyptian'),
  makeEA('mustafa-ismail', 'مصطفى إسماعيل', 'Mustafa Ismail', 'مرتل', 'hafs', 'Mustafa_Ismail_48kbps', [48], 48, 'egyptian'),
  makeEA('tablawi', 'محمد محمود الطبلاوي', 'Muhammad Al-Tablawi', 'مرتل', 'hafs', 'Mohammad_al_Tablaway_128kbps', [64, 128], 128, 'egyptian'),
  makeEA('nuaina', 'أحمد نعينع', 'Ahmed Neana', 'مرتل', 'hafs', 'Ahmed_Neana_128kbps', [128], 128, 'egyptian'),
  makeEA('jibreel', 'محمد جبريل', 'Muhammad Jibreel', 'مرتل', 'hafs', 'Muhammad_Jibreel_128kbps', [64, 128], 128, 'egyptian'),
  makeEA('ali-hajjaj', 'علي حجاج السويسي', 'Ali Hajjaj Al-Suesy', 'مرتل', 'hafs', 'Ali_Hajjaj_AlSuesy_128kbps', [128], 128, 'egyptian'),

  // ---- الحرمين والخليج واليمن ----
  makeEA('alafasy', 'مشاري راشد العفاسي', 'Mishary Rashid Alafasy', 'مرتل', 'hafs', 'Alafasy_128kbps', [64, 128], 128, 'haramain'),
  makeEA('maher', 'ماهر المعيقلي', 'Maher Al-Muaiqly', 'مرتل', 'hafs', 'MaherAlMuaiqly128kbps', [64, 128], 128, 'haramain'),
  makeEA('sudais', 'عبد الرحمن السديس', 'Abdurrahman As-Sudais', 'مرتل', 'hafs', 'Abdurrahmaan_As-Sudais_192kbps', [64, 192], 192, 'haramain'),
  makeEA('shuraim', 'سعود الشريم', 'Saud Ash-Shuraim', 'مرتل', 'hafs', 'Saood_ash-Shuraym_128kbps', [64, 128], 128, 'haramain'),
  makeEA('dosari', 'ياسر الدوسري', 'Yasser Al-Dosari', 'مرتل', 'hafs', 'Yasser_Ad-Dussary_128kbps', [128], 128, 'haramain'),
  makeEA('qatami', 'ناصر القطامي', 'Nasser Al-Qatami', 'مرتل', 'hafs', 'Nasser_Alqatami_128kbps', [128], 128, 'haramain'),
  makeEA('ghamadi', 'سعد الغامدي', 'Saad Al-Ghamdi', 'مرتل', 'hafs', 'Ghamadi_40kbps', [40], 40, 'haramain'),
  makeEA('ajamy', 'أحمد بن علي العجمي', 'Ahmed ibn Ali Al-Ajamy', 'مرتل', 'hafs', 'Ahmed_ibn_Ali_al-Ajamy_128kbps_ketaballah.net', [128], 128, 'haramain'),
  makeEA('ali-jaber', 'علي جابر', 'Ali Jaber', 'مرتل', 'hafs', 'Ali_Jaber_64kbps', [64], 64, 'haramain'),
  makeEA('ayyoub', 'محمد أيوب', 'Muhammad Ayyoub', 'مرتل', 'hafs', 'Muhammad_Ayyoub_128kbps', [128], 128, 'haramain'),
  makeEA('abbad', 'فارس عباد', 'Fares Abbad', 'مرتل', 'hafs', 'Fares_Abbad_64kbps', [64], 64, 'haramain'),
  makeEA('bukhatir', 'صلاح بو خاطر', 'Salah Bukhatir', 'مرتل', 'hafs', 'Salaah_AbdulRahman_Bukhatir_128kbps', [128], 128, 'haramain'),
  makeEA('tunaiji', 'خليفة الطنيجي', 'Khalifa Al-Tunaiji', 'مرتل', 'hafs', 'khalefa_al_tunaiji_64kbps', [64], 64, 'haramain'),
  makeEA('hani-rifai', 'هاني الرفاعي', 'Hani Ar-Rifai', 'مرتل', 'hafs', 'Hani_Rifai_192kbps', [64, 192], 192, 'haramain'),
  makeEA('basfar', 'عبد الله بصفر', 'Abdullah Basfar', 'مرتل', 'hafs', 'Abdullah_Basfar_192kbps', [64, 192], 192, 'haramain'),
  makeEA('shatri', 'أبو بكر الشاطري', 'Abu Bakr Ash-Shatri', 'مرتل', 'hafs', 'Abu_Bakr_Ash-Shaatree_128kbps', [64, 128], 128, 'haramain'),
  makeEA('hudhaify', 'علي الحذيفي', 'Ali Al-Hudhaify', 'مرتل', 'hafs', 'Hudhaify_128kbps', [64, 128], 128, 'haramain'),
  makeEA('akhdar', 'إبراهيم الأخضر', 'Ibrahim Al-Akhdar', 'مرتل', 'hafs', 'Ibrahim_Akhdar_32kbps', [32], 32, 'haramain'),
  makeEA('juhany', 'عبد الله عواد الجهني', 'Abdullah Awad Al-Juhany', 'مرتل', 'hafs', 'Abdullaah_3awwaad_Al-Juhaynee_128kbps', [128], 128, 'haramain'),
  makeEA('sahood', 'عبد المحسن القاسم', 'Abdul Muhsin Al-Qasim', 'مرتل', 'hafs', 'Muhsin_Al_Qasim_192kbps', [192], 192, 'haramain'),
  makeEA('budair', 'صلاح البدير', 'Salah Al-Budair', 'مرتل', 'hafs', 'Salah_Al_Budair_128kbps', [128], 128, 'haramain'),
  makeEA('qahtani', 'خالد القحطاني', 'Khalid Al-Qahtani', 'مرتل', 'hafs', 'Khaalid_Abdullaah_al-Qahtaanee_192kbps', [192], 192, 'haramain'),
  makeEA('matroud', 'عبد الله المطرود', 'Abdullah Matroud', 'مرتل', 'hafs', 'Abdullah_Matroud_128kbps', [128], 128, 'haramain'),
  makeEA('sahl-yassin', 'سهل ياسين', 'Sahl Yassin', 'مرتل', 'hafs', 'Sahl_Yassin_128kbps', [128], 128, 'haramain'),
  makeEA('nabil-rifai', 'نبيل الرفاعي', 'Nabil Ar-Rifai', 'مرتل', 'hafs', 'Nabil_Rifa3i_48kbps', [48], 48, 'haramain'),

  // ---- معلم وقراءات أخرى وأصوات عالمية ----
  makeEA('ayman-sowaid', 'أيمن سويد', 'Ayman Sowaid', 'معلم', 'hafs', 'Ayman_Sowaid_64kbps', [64], 64, 'modern'),
  makeEA('ibrahim-dosary-warsh', 'إبراهيم الدوسري', 'Ibrahim Al-Dosary (Warsh)', 'مرتل', 'warsh', 'Warsh/warsh_ibrahim_aldosary_128kbps', [128], 128, 'other', 'ورش عن نافع'),
  makeEA('yassin-jazaery-warsh', 'ياسين الجزائري', 'Yassin Al-Jazaery (Warsh)', 'مرتل', 'warsh', 'Warsh/warsh_yassin_al_jazaery_64kbps', [64], 64, 'other', 'ورش عن نافع'),
  makeEA('muhammad-abdulkareem', 'محمد عبد الكريم', 'Muhammad AbdulKareem', 'مرتل', 'hafs', 'Muhammad_AbdulKareem_128kbps', [128], 128, 'other'),
  makeEA('akram-alaqimy', 'أكرم العلاقمي', 'Akram Al-Alaqimy', 'مرتل', 'hafs', 'Akram_AlAlaqimy_128kbps', [128], 128, 'other'),
  makeEA('abdulaziz-ahmad', 'عزيز عليلي', 'Aziz Alili', 'مرتل', 'hafs', 'Aziz_Alili_128kbps', [128], 128, 'other'),
  makeEA('parhizgar', 'شهريار برهيزكار', 'Shahriar Parhizgar', 'مرتل', 'hafs', 'Parhizgar_48kbps', [48], 48, 'other'),
];

function makeEA(
  id: string,
  nameAr: string,
  nameEn: string,
  styleAr: ReciterProfile['styleAr'],
  riwayah: ReciterProfile['riwayah'],
  providerPath: string,
  availableBitrates: AudioBitrate[],
  defaultBitrate: AudioBitrate,
  school: ReciterProfile['school'],
  riwayahLabelAr: string = 'حفص عن عاصم'
): ReciterProfile {
  return {
    id,
    nameAr,
    nameEn,
    styleAr,
    riwayah,
    riwayahLabelAr,
    provider: 'everyayah',
    providerPath,
    availableBitrates,
    defaultBitrate,
    supportsAyahGapless: true,
    syncMode: 'ayah',
    surahTotal: 114,
    baseReciterKey: buildBaseReciterKey(nameAr),
    school,
    isVerified: true,
    isCoreTier: CORE_TIER_AYAH_IDS.has(id),
    alternateMirrors: VERIFIED_MIRRORS[id],
    attributionNote: 'EveryAyah Verified Ayah-by-Ayah Archive',
  };
}

function mapMp3MoshafToProfile(item: Mp3QuranSnapshotMoshaf): ReciterProfile | null {
  const normalizedServer = normalizeHttpsServerUrl(item.server ?? '');
  if (!normalizedServer) return null;
  const riwayahLabelAr = item.rewayaNameAr || 'حفص عن عاصم';
  const riwayah = classifyRiwayahKey(riwayahLabelAr);
  const styleAr = classifyStyleAr(item.moshafNameAr || item.rewayaNameAr);
  const cleanAr = item.nameAr.replace(/\s+/g, ' ').trim();
  const isCoreTier = CORE_TIER_MP3Q_SLUGS.some((slug) => normalizedServer.includes(`/${slug}/`));
  return {
    id: `mp3q-${item.reciterId}-${item.moshafId}`,
    nameAr: cleanAr,
    nameEn: item.nameEn || cleanAr,
    styleAr,
    riwayah,
    riwayahLabelAr,
    provider: 'mp3quran',
    providerPath: normalizedServer,
    surahServerUrl: normalizedServer,
    surahList: item.surahList,
    surahTotal: item.surahTotal || item.surahList.length,
    availableBitrates: [128],
    defaultBitrate: 128,
    supportsAyahGapless: false,
    syncMode: 'surah',
    baseReciterKey: buildBaseReciterKey(cleanAr),
    school: classifySchool(cleanAr),
    isVerified: true,
    isCoreTier,
    attributionNote: 'MP3Quran Public Audio API v3',
  };
}

/**
 * Merges verified Ayah-synced reciters with Surah-level MP3Quran reciters,
 * avoiding confusing exact duplicates (if the same Qari + riwayah + style
 * already exists as an ayah-synced stream, we keep the superior ayah-synced entry!).
 */
function mergeAndDedupeCatalog(
  ayahReciters: readonly ReciterProfile[],
  mp3Reciters: readonly ReciterProfile[]
): ReciterProfile[] {
  const coveredKeys = new Set<string>();
  const result: ReciterProfile[] = [];

  for (const r of ayahReciters) {
    const base = r.baseReciterKey || buildBaseReciterKey(r.nameAr);
    coveredKeys.add(`${base}::${r.riwayah}::${r.styleAr}`);
    result.push(r);
  }

  const seenMp3 = new Set<string>();
  for (const m of mp3Reciters) {
    const base = m.baseReciterKey || buildBaseReciterKey(m.nameAr);
    const dedupeKey = `${base}::${m.riwayah}::${m.riwayahLabelAr ?? ''}::${m.styleAr}`;
    const ayahKey = `${base}::${m.riwayah}::${m.styleAr}`;
    // Skip redundant Surah-level entry when exact same Qari+riwayah+style already has verified ayah sync
    if (coveredKeys.has(ayahKey) && m.riwayah === 'hafs') continue;
    if (seenMp3.has(dedupeKey)) continue;
    seenMp3.add(dedupeKey);
    result.push(m);
  }

  return result;
}

/**
 * Live-verified Surah-level reciters from trusted HTTPS archives beyond MP3Quran v3
 * (e.g., Way2Quran). Every URL and surahList entry is strictly verified HTTP 200 audio/mpeg.
 */
export const VERIFIED_SPECIAL_SURAH_RECITERS: readonly ReciterProfile[] = [
  {
    id: 'abdulrahman-mossad',
    nameAr: 'عبد الرحمن مسعد',
    nameEn: 'Abdul Rahman Musaad',
    searchAliases: [
      'عبدالرحمن مسعد',
      'عبد الرحمن مسعد',
      'الشيخ عبد الرحمن مسعد',
      'الشيخ عبدالرحمن مسعد',
      'مسعد',
      'abdulrahman mossad',
      'abdelrahman mossad',
      'abdul rahman musaad',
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
    baseReciterKey: buildBaseReciterKey('عبد الرحمن مسعد'),
    school: 'modern',
    isVerified: true,
    isCoreTier: true,
    attributionNote: 'Way2Quran Verified HTTPS Archive (20 سورة كاملة — بث بالسورة)',
  },
];

const SNAPSHOT_MP3_PROFILES: ReciterProfile[] = (
  (mp3SnapshotRaw as {moshafs: Mp3QuranSnapshotMoshaf[]}).moshafs ?? []
)
  .map(mapMp3MoshafToProfile)
  .filter((x): x is ReciterProfile => x !== null);

const INITIAL_CATALOG: ReciterProfile[] = mergeAndDedupeCatalog(
  VERIFIED_AYAH_SYNCED_RECITERS,
  [...VERIFIED_SPECIAL_SURAH_RECITERS, ...SNAPSHOT_MP3_PROFILES]
);

type CatalogListener = (reciters: readonly ReciterProfile[]) => void;

class ReciterCatalogService {
  private reciters: ReciterProfile[] = INITIAL_CATALOG;
  private byId = new Map<string, ReciterProfile>(INITIAL_CATALOG.map((r) => [r.id, r]));
  private listeners = new Set<CatalogListener>();
  private hydrated = false;
  private refreshing = false;

  list(): readonly ReciterProfile[] {
    return this.reciters;
  }

  getById(id: string): ReciterProfile {
    return this.byId.get(id) ?? VERIFIED_AYAH_SYNCED_RECITERS[0];
  }

  getCounts(): {ayahSynced: number; surahOnly: number; total: number; uniqueQaris: number} {
    let ayahSynced = 0;
    let surahOnly = 0;
    const unique = new Set<string>();
    for (const r of this.reciters) {
      if (isReciterAyahSynced(r)) ayahSynced += 1;
      else surahOnly += 1;
      unique.add(r.baseReciterKey || buildBaseReciterKey(r.nameAr));
    }
    return {ayahSynced, surahOnly, total: this.reciters.length, uniqueQaris: unique.size};
  }

  /**
   * Returns a curated list of beloved verified ayah-synced fallback reciters
   * for seamless switching from Surah-only streams or broken links.
   */
  getRecommendedSyncedReciters(excludeId?: string, unavailableIds?: ReadonlySet<string>): ReciterProfile[] {
    const ids = ['alafasy', 'husary', 'minshawi', 'abdulbasit-murattal', 'maher', 'sudais', 'shuraim', 'shatri'];
    const filtered = ids
      .filter((id) => id !== excludeId && !unavailableIds?.has(id))
      .map((id) => this.getById(id));
    if (filtered.length > 0) return filtered.slice(0, 6);
    return ids.filter((id) => id !== excludeId).map((id) => this.getById(id)).slice(0, 6);
  }

  subscribe(listener: CatalogListener): () => void {
    this.listeners.add(listener);
    listener(this.reciters);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private setCatalog(next: ReciterProfile[]): void {
    this.reciters = next;
    this.byId = new Map(next.map((r) => [r.id, r]));
    for (const l of this.listeners) l(this.reciters);
  }

  /**
   * Resolves a Surah-level MP3 URL strictly checking `surahList` availability.
   * Returns null if this moshaf does not contain the requested Surah.
   */
  resolveSurahStreamUrl(reciter: ReciterProfile, surahNumber: number): string | null {
    if (!reciter.surahServerUrl) return null;
    if (reciter.surahList && reciter.surahList.length > 0 && !reciter.surahList.includes(surahNumber)) {
      return null;
    }
    const cleanServer = normalizeHttpsServerUrl(reciter.surahServerUrl);
    if (!cleanServer) return null;
    return buildSurahStreamUrl(cleanServer, surahNumber);
  }

  /**
   * Resolves verified alternate mirror HTTPS URLs for resilient failover when a primary CDN fails/stalls.
   */
  resolveMirrorUrls(
    reciter: ReciterProfile,
    surahNumber: number,
    ayahNumber: number
  ): string[] {
    const mirrors = reciter.alternateMirrors ?? VERIFIED_MIRRORS[reciter.id] ?? [];
    if (mirrors.length === 0) return [];
    const globalIdx = getGlobalAyahIndex(surahNumber, ayahNumber);
    const urls: string[] = [];
    for (const mirror of mirrors) {
      if (mirror.provider === 'quran-com' || mirror.provider === 'everyayah') {
        urls.push(buildEveryAyahUrl(mirror.baseUrl, surahNumber, ayahNumber));
      } else if (mirror.provider === 'alquran-cloud' && globalIdx !== null && globalIdx > 0) {
        const br = mirror.bitrate ?? 128;
        urls.push(`https://cdn.islamic.network/quran/audio/${br}/${mirror.baseUrl}/${globalIdx}.mp3`);
      } else if (mirror.provider === 'mp3quran') {
        const clean = normalizeHttpsServerUrl(mirror.baseUrl);
        if (clean) urls.push(buildSurahStreamUrl(clean, surahNumber));
      }
    }
    return urls;
  }

  /**
   * Hydrates merged catalog from IndexedDB immediately, then silently refreshes
   * from MP3Quran API v3 in the background if older than 7 days.
   */
  async hydrate(): Promise<void> {
    if (this.hydrated) return;
    this.hydrated = true;

    let cached: ReciterCatalogCacheEntry | undefined;
    try {
      cached = await db.reciterCatalog.get('primary');
    } catch {
      // Ignore IDB restrictions
    }

    if (cached && Array.isArray(cached.reciters) && cached.reciters.length > INITIAL_CATALOG.length) {
      const existingIds = new Set(cached.reciters.map((r) => r.id));
      const missingSpecial = VERIFIED_SPECIAL_SURAH_RECITERS.filter((r) => !existingIds.has(r.id));
      this.setCatalog(missingSpecial.length > 0 ? [...missingSpecial, ...cached.reciters] : cached.reciters);
    }

    const isStale = !cached || Date.now() - cached.updatedAt > CATALOG_TTL_MS;
    if (isStale && typeof navigator !== 'undefined' && navigator.onLine !== false) {
      void this.refreshFromRemote();
    }
  }

  async refreshFromRemote(): Promise<void> {
    if (this.refreshing) return;
    this.refreshing = true;
    try {
      const [arRes, enRes, rewRes] = await Promise.all([
        fetch('https://mp3quran.net/api/v3/reciters?language=ar'),
        fetch('https://mp3quran.net/api/v3/reciters?language=eng'),
        fetch('https://mp3quran.net/api/v3/riwayat?language=ar'),
      ]);
      if (!arRes.ok) return;
      const arJson = (await arRes.json()) as {reciters?: Mp3QuranApiReciter[]};
      const enJson = enRes.ok ? ((await enRes.json()) as {reciters?: {id: number; name: string}[]}) : {};
      const rewJson = rewRes.ok ? ((await rewRes.json()) as {riwayat?: {id: number; name: string}[]}) : {};

      const enMap = new Map((enJson.reciters ?? []).map((r) => [r.id, r.name.trim()]));
      const rewMap = new Map((rewJson.riwayat ?? []).map((r) => [r.id, r.name.trim()]));

      const remoteProfiles: ReciterProfile[] = [];
      for (const r of arJson.reciters ?? []) {
        for (const m of r.moshaf ?? []) {
          const list = (m.surah_list || '')
            .split(',')
            .map((s) => Number(s.trim()))
            .filter((n) => Number.isFinite(n) && n >= 1 && n <= 114);
          if (list.length === 0) continue;
          const profile = mapMp3MoshafToProfile({
            reciterId: r.id,
            nameAr: r.name,
            nameEn: enMap.get(r.id) ?? '',
            moshafId: m.id,
            moshafNameAr: m.name,
            rewayaId: m.rewaya_id,
            rewayaNameAr: rewMap.get(m.rewaya_id) ?? 'حفص عن عاصم',
            moshafType: m.moshaf_type,
            server: m.server,
            surahTotal: m.surah_total || list.length,
            surahList: list,
          });
          if (profile) remoteProfiles.push(profile);
        }
      }

      if (remoteProfiles.length > 0) {
        const merged = mergeAndDedupeCatalog(
          VERIFIED_AYAH_SYNCED_RECITERS,
          [...VERIFIED_SPECIAL_SURAH_RECITERS, ...remoteProfiles]
        );
        this.setCatalog(merged);
        const counts = this.getCounts();
        try {
          await db.reciterCatalog.put({
            id: 'primary',
            reciters: merged,
            ayahSyncedCount: counts.ayahSynced,
            surahOnlyCount: counts.surahOnly,
            updatedAt: Date.now(),
          });
        } catch {
          // Ignore IDB errors
        }
      }
    } catch {
      // Offline / API timeout: silently keep verified fallback snapshot
    } finally {
      this.refreshing = false;
    }
  }

  // ---- Favorites & Recents (IndexedDB) ----

  async getPrefs(): Promise<{favoriteIds: string[]; recentIds: string[]}> {
    try {
      const entry = await db.reciterPrefs.get('primary');
      return {
        favoriteIds: entry?.favoriteIds ?? ['alafasy', 'husary', 'minshawi'],
        recentIds: entry?.recentIds ?? [],
      };
    } catch {
      return {favoriteIds: ['alafasy', 'husary', 'minshawi'], recentIds: []};
    }
  }

  async toggleFavorite(reciterId: string): Promise<string[]> {
    const prefs = await this.getPrefs();
    const set = new Set(prefs.favoriteIds);
    if (set.has(reciterId)) set.delete(reciterId);
    else set.add(reciterId);
    const favoriteIds = Array.from(set);
    try {
      await db.reciterPrefs.put({
        id: 'primary',
        favoriteIds,
        recentIds: prefs.recentIds,
        updatedAt: Date.now(),
      });
    } catch {
      // Ignore
    }
    return favoriteIds;
  }

  async recordRecent(reciterId: string): Promise<string[]> {
    const prefs = await this.getPrefs();
    const recentIds = [reciterId, ...prefs.recentIds.filter((id) => id !== reciterId)].slice(0, 10);
    try {
      await db.reciterPrefs.put({
        id: 'primary',
        favoriteIds: prefs.favoriteIds,
        recentIds,
        updatedAt: Date.now(),
      });
    } catch {
      // Ignore
    }
    return recentIds;
  }
}

export const reciterCatalog = new ReciterCatalogService();
