/**
 * Deterministic, 100% offline build-time Integrity & Matcher Verification Gate for Midad.
 * Runs the REAL TypeScript source modules via esbuild in-memory (no duplicated logic,
 * no temp files, no network requests) so Vercel builds stay fast (< 1s) and reliable.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

function fail(label, err) {
  console.error(`\n[VERIFY FAIL] ${label}`);
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
}

/**
 * Bundles real TypeScript modules in-memory into an ESM data URL so we execute
 * the exact production code without writing temp files or needing runtime flags.
 */
async function loadTsModules() {
  const virtualEntry = `
    export { SURAH_CATALOG, getSurahMeta, getSurahsOnPage } from './src/data/surahCatalog.ts';
    export {
      TOTAL_QURAN_AYAHS,
      TOTAL_MUSHAF_PAGES,
      SURAH_START_GLOBALS,
      PAGE_START_GLOBALS,
      JUZ_START_GLOBALS,
      HIZB_START_GLOBALS,
      getGlobalAyahIndex,
      getSurahAyahFromGlobal,
      getMadaniCoordsForAyah,
      getExpectedAyahCountForPage,
      getExactPageForJuz,
      getExactPageForHizb,
      getExactPageForRub,
    } from './src/data/madaniPageMap.ts';
    export { PAGE_META_MAP, getPageMeta } from './src/data/pageMeta.ts';
    export {
      buildDisplayWordTokens,
      evaluateAyahRecitation,
      matchProgressiveWords,
      resolveProgressiveTranscriptAlignment,
      tokenizeQuranText,
      wordsMatch,
    } from './src/services/arabicMatcher.ts';
    export {
      HUSARY_MUALLIM_RECITER_ID,
      resolveHusaryMuallimUrls,
    } from './src/features/hifz/utils/voiceHifzPrefs.ts';
    export {
      RUQYAH_QURAN_PASSAGES,
      RUQYAH_PROPHETIC_DUAS,
      SAKINA_GROUP_SIX,
      SAKINA_GROUP_REASSURANCE,
      RUQYAH_ETIQUETTE_ITEMS,
    } from './src/data/ruqyahData.ts';
    export { DISPLAY_CURATED_VERSES } from './src/data/displayContentData.ts';
    export {
      PRAYER_CALC_METHODS,
      getRecommendedMethodForCountryCode,
    } from './src/data/prayerCities.ts';
    export {
      BUNDLED_COUNTRY_REGIONS,
      WORLD_COUNTRIES,
    } from './src/data/worldCountries.ts';
    export {
      isValidCoords,
      isValidIanaTimezone,
    } from './src/services/prayerLocationService.ts';
  `;

  const stubBrowserDepsPlugin = {
    name: 'stub-browser-deps',
    setup(b) {
      b.onResolve({filter: /\/services$|\/services\/index$/}, (args) => {
        if (args.importer.includes('voiceHifzPrefs.ts')) {
          return {path: 'stub-services', namespace: 'stub'};
        }
        return null;
      });
      b.onResolve({filter: /\/db\/seed$/}, () => ({path: 'stub-seed', namespace: 'stub'}));
      b.onResolve({filter: /\/audio\/utils\/reciterSearch$/}, () => ({path: 'stub-reciter-search', namespace: 'stub'}));
      b.onResolve({filter: /\/hifzLogic$/}, () => ({path: 'stub-hifz-logic', namespace: 'stub'}));
      b.onLoad({filter: /.*/, namespace: 'stub'}, (args) => {
        if (args.path === 'stub-services') {
          return {
            contents: 'export const audioRepository = {}; export const quranRepository = {}; export const reciterCatalog = {};',
            loader: 'js',
          };
        }
        if (args.path === 'stub-seed') {
          return {contents: 'export const DEFAULT_EDITION_ID = "hafs-uthmani-madani";', loader: 'js'};
        }
        if (args.path === 'stub-reciter-search') {
          return {contents: 'export const isReciterAyahSynced = () => true;', loader: 'js'};
        }
        return {contents: 'export const buildHifzPlaybackSchedule = () => [];', loader: 'js'};
      });
    },
  };

  const result = await build({
    stdin: {
      contents: virtualEntry,
      resolveDir: ROOT,
      loader: 'ts',
      sourcefile: 'verify-entry.ts',
    },
    bundle: true,
    platform: 'node',
    format: 'esm',
    write: false,
    logLevel: 'silent',
    plugins: [stubBrowserDepsPlugin],
  });

  const code = result.outputFiles[0].text;
  const dataUrl = `data:text/javascript;base64,${Buffer.from(code, 'utf8').toString('base64')}`;
  return import(dataUrl);
}

function readSeedSurahTexts(surahNumber) {
  const seedSrc = fs.readFileSync(path.join(ROOT, 'src/db/seed.ts'), 'utf8');
  const pattern = new RegExp(
    `surah:\\s*${surahNumber},\\s*ayah:\\s*(\\d+),[\\s\\S]*?text:\\s*'([^']+)'`,
    'g'
  );
  return [...seedSrc.matchAll(pattern)]
    .map((m) => ({ayah: Number(m[1]), text: m[2]}))
    .sort((a, b) => a.ayah - b.ayah);
}

function assertStrictlyAscending(name, arr, maxVal) {
  assert.ok(arr.length > 0, `${name} must not be empty`);
  assert.equal(arr[0], 1, `${name}[0] must start at 1 (got ${arr[0]})`);
  for (let i = 1; i < arr.length; i += 1) {
    assert.ok(
      arr[i] > arr[i - 1],
      `${name} gap/overlap at index ${i}: ${arr[i - 1]} -> ${arr[i]}`
    );
  }
  assert.ok(arr[arr.length - 1] <= maxVal, `${name} exceeds ${maxVal}`);
}

const startedAt = Date.now();
console.log('=== Midad Pre-Build Integrity & Matcher Gate ===');

let mod;
try {
  mod = await loadTsModules();
} catch (err) {
  fail('Loading production TypeScript modules', err);
}

// ---------------------------------------------------------------------------
// 1. Official Hafs Metadata Integrity
// ---------------------------------------------------------------------------
try {
  const {
    SURAH_CATALOG,
    getSurahMeta,
    getSurahsOnPage,
    TOTAL_QURAN_AYAHS,
    TOTAL_MUSHAF_PAGES,
    SURAH_START_GLOBALS,
    PAGE_START_GLOBALS,
    JUZ_START_GLOBALS,
    HIZB_START_GLOBALS,
    getMadaniCoordsForAyah,
    getExpectedAyahCountForPage,
    getExactPageForJuz,
    getExactPageForHizb,
    getExactPageForRub,
    PAGE_META_MAP,
  } = mod;

  assert.equal(SURAH_CATALOG.length, 114, 'Expected exactly 114 Surahs');
  assert.equal(TOTAL_QURAN_AYAHS, 6236, 'TOTAL_QURAN_AYAHS must equal 6236');
  assert.equal(TOTAL_MUSHAF_PAGES, 604, 'TOTAL_MUSHAF_PAGES must equal 604');

  let ayahSum = 0;
  for (let i = 0; i < 114; i += 1) {
    const s = SURAH_CATALOG[i];
    assert.equal(s.number, i + 1, `Surah numbering break at index ${i}: got ${s.number}`);
    assert.ok(typeof s.nameAr === 'string' && s.nameAr.trim().length > 0, `Empty nameAr for Surah ${s.number}`);
    assert.ok(Number.isInteger(s.ayahCount) && s.ayahCount >= 3, `Invalid ayahCount for Surah ${s.number}`);
    assert.ok(s.pages[0] >= 1 && s.pages[1] <= 604 && s.pages[0] <= s.pages[1], `Invalid pages for Surah ${s.number}`);
    ayahSum += s.ayahCount;

    const startGlobal = SURAH_START_GLOBALS[i];
    const nextStartGlobal = i < 113 ? SURAH_START_GLOBALS[i + 1] : TOTAL_QURAN_AYAHS + 1;
    assert.equal(
      nextStartGlobal - startGlobal,
      s.ayahCount,
      `SURAH_START_GLOBALS mismatch for Surah ${s.number}`
    );
  }
  assert.equal(ayahSum, 6236, `Sum of ayahCount across 114 Surahs must equal 6236 (got ${ayahSum})`);

  const criticalCounts = [
    [1, 7],
    [2, 286],
    [3, 200],
    [4, 176],
    [7, 206],
    [9, 129],
    [18, 110],
    [26, 227],
    [55, 78],
    [67, 30],
    [74, 56],
    [108, 3],
    [112, 4],
    [113, 5],
    [114, 6],
  ];
  for (const [surahNum, expectedCount] of criticalCounts) {
    const meta = getSurahMeta(surahNum);
    assert.ok(meta, `Missing metadata for Surah ${surahNum}`);
    assert.equal(
      meta.ayahCount,
      expectedCount,
      `Surah ${surahNum} (${meta.nameAr}) expected ${expectedCount} ayahs, got ${meta.ayahCount}`
    );
    const lastCoords = getMadaniCoordsForAyah(surahNum, expectedCount);
    assert.ok(lastCoords, `Missing coordinates for final ayah ${surahNum}:${expectedCount}`);
    assert.equal(
      getMadaniCoordsForAyah(surahNum, expectedCount + 1),
      null,
      `Overflow ayah ${surahNum}:${expectedCount + 1} must be null`
    );
  }

  assert.equal(SURAH_START_GLOBALS.length, 114, 'SURAH_START_GLOBALS must have 114 entries');
  assert.equal(PAGE_START_GLOBALS.length, 604, 'PAGE_START_GLOBALS must have 604 entries');
  assert.equal(JUZ_START_GLOBALS.length, 30, 'JUZ_START_GLOBALS must have 30 entries');
  assert.equal(HIZB_START_GLOBALS.length, 60, 'HIZB_START_GLOBALS must have 60 entries');
  assert.equal(PAGE_META_MAP.length, 604, 'PAGE_META_MAP must have 604 entries');

  assertStrictlyAscending('SURAH_START_GLOBALS', SURAH_START_GLOBALS, 6236);
  assertStrictlyAscending('PAGE_START_GLOBALS', PAGE_START_GLOBALS, 6236);
  assertStrictlyAscending('JUZ_START_GLOBALS', JUZ_START_GLOBALS, 6236);
  assertStrictlyAscending('HIZB_START_GLOBALS', HIZB_START_GLOBALS, 6236);

  let pageAyahSum = 0;
  for (let p = 1; p <= 604; p += 1) {
    const cnt = getExpectedAyahCountForPage(p);
    assert.ok(cnt >= 1, `Page ${p} has invalid ayah count ${cnt}`);
    pageAyahSum += cnt;
  }
  assert.equal(pageAyahSum, 6236, `604-page ayah sum must equal 6236 (got ${pageAyahSum})`);

  for (let j = 1; j <= 30; j += 1) {
    const pg = getExactPageForJuz(j);
    assert.ok(pg >= 1 && pg <= 604, `Juz ${j} page out of range: ${pg}`);
  }
  for (let h = 1; h <= 60; h += 1) {
    const pg = getExactPageForHizb(h);
    assert.ok(pg >= 1 && pg <= 604, `Hizb ${h} page out of range: ${pg}`);
  }
  for (let r = 1; r <= 240; r += 1) {
    const pg = getExactPageForRub(r);
    assert.ok(pg >= 1 && pg <= 604, `Rub ${r} page out of range: ${pg}`);
  }

  const page604Surahs = getSurahsOnPage(604).map((s) => s.number);
  assert.deepEqual(page604Surahs, [112, 113, 114], 'Page 604 must cover Surahs 112, 113, 114');
  assert.equal(getExpectedAyahCountForPage(604), 15, 'Page 604 must have exactly 15 ayahs');

  console.log('[PASS] Hafs metadata: 114 Surahs, 6236 Ayahs, 604 Pages, 30 Juz, 60 Hizb, 240 Rub, Page 604 = 112+113+114 (15 ayahs)');
  console.log(`[PASS] Critical Surah counts verified: ${criticalCounts.map(([s, c]) => `${s}:${c}`).join(', ')}`);
} catch (err) {
  fail('Official Hafs Metadata Integrity', err);
}

// ---------------------------------------------------------------------------
// 2. Seed Database & Source Guard Checks
// ---------------------------------------------------------------------------
try {
  const s1 = readSeedSurahTexts(1);
  const s112 = readSeedSurahTexts(112);
  const s113 = readSeedSurahTexts(113);
  const s114 = readSeedSurahTexts(114);
  assert.equal(s1.length, 7, `Seed Surah 1 must have 7 ayahs (got ${s1.length})`);
  assert.equal(s112.length, 4, `Seed Surah 112 must have 4 ayahs (got ${s112.length})`);
  assert.equal(s113.length, 5, `Seed Surah 113 must have 5 ayahs (got ${s113.length})`);
  assert.equal(s114.length, 6, `Seed Surah 114 must have 6 ayahs (got ${s114.length})`);
  assert.equal(s114[5].ayah, 6, 'Seed Surah 114 must end at ayah 6');
  assert.ok(s114[5].text.includes('جِن') && s114[5].text.includes('نَّاسِ'), 'Seed 114:6 text mismatch');

  const selectorSrc = fs.readFileSync(
    path.join(ROOT, 'src/features/hifz/components/VoiceRangeSelector.tsx'),
    'utf8'
  );
  assert.ok(
    !/Math\.min\([^)]*5\s*,\s*nextMax\)/.test(selectorSrc),
    'Regression detected: VoiceRangeSelector.tsx must NOT cap toAyah at 5'
  );
  console.log('[PASS] Offline seed complete (1:7, 112:4, 113:5, 114:6 -> 15 ayahs on p.604) & no range cap regression');
} catch (err) {
  fail('Seed & Source Regression Guards', err);
}

// ---------------------------------------------------------------------------
// 3. Al-Husary Al-Mu'allim Audio URL Builder Check
// ---------------------------------------------------------------------------
try {
  const {HUSARY_MUALLIM_RECITER_ID, resolveHusaryMuallimUrls} = mod;
  assert.equal(HUSARY_MUALLIM_RECITER_ID, 'husary-muallim');

  const audioChecks = [
    [1, 1, '001001.mp3'],
    [2, 286, '002286.mp3'],
    [18, 110, '018110.mp3'],
    [114, 6, '114006.mp3'],
  ];
  for (const [surah, ayah, file] of audioChecks) {
    const urls = resolveHusaryMuallimUrls(surah, ayah);
    assert.ok(Array.isArray(urls) && urls.length >= 2, `Expected primary + mirror URLs for ${surah}:${ayah}`);
    for (const u of urls) {
      assert.ok(u.startsWith('https://'), `Audio URL must be HTTPS: ${u}`);
      assert.ok(u.includes('Husary_Muallim'), `Audio URL must be locked to Husary_Muallim: ${u}`);
      assert.ok(u.endsWith(`/${file}`), `Expected ${surah}:${ayah} URL to end with /${file}, got ${u}`);
    }
  }
  console.log('[PASS] Al-Husary Al-Mu\'allim audio URL builder: 001001.mp3, 002286.mp3, 018110.mp3, 114006.mp3');
} catch (err) {
  fail('Al-Husary Al-Mu\'allim Audio URL Builder', err);
}

// ---------------------------------------------------------------------------
// 4. Voice Recitation Matcher Regression Suite (real arabicMatcher.ts)
// ---------------------------------------------------------------------------
try {
  const {
    buildDisplayWordTokens,
    evaluateAyahRecitation,
    matchProgressiveWords,
    resolveProgressiveTranscriptAlignment,
    tokenizeQuranText,
    wordsMatch,
  } = mod;

  const s114 = readSeedSurahTexts(114);
  const anNasFull = buildDisplayWordTokens(s114.map((a) => a.text).join(' '));
  assert.equal(anNasFull.length, 20, `Surah 114 must tokenize to 20 words (got ${anNasFull.length})`);
  assert.equal(anNasFull[17].raw, 'مِنَ'.normalize('NFC'));
  assert.equal(anNasFull[18].raw, 'ٱلْجِنَّةِ'.normalize('NFC'));
  assert.equal(anNasFull[19].raw, 'وَٱلنَّاسِ'.normalize('NFC'));

  // Full Surah 114 -> 20 / 20
  const fullRes = matchProgressiveWords(
    anNasFull,
    0,
    tokenizeQuranText('قل اعوذ برب الناس ملك الناس اله الناس من شر الوسواس الخناس الذي يوسوس في صدور الناس من الجنة والناس')
  );
  assert.equal(fullRes.newlyMatchedIndices.length, 20, 'Full Surah 114 must match 20/20 words');
  assert.deepEqual(fullRes.skippedIndices, []);
  assert.equal(fullRes.nextCursor, 20);
  assert.equal(fullRes.completed, true);

  // Screenshot regression -> 6 / 20 (stops at ayah 3 إِلَـٰهِ)
  const shotRes = matchProgressiveWords(
    anNasFull,
    0,
    tokenizeQuranText('قل اعوذ برب الناس ملك الناس')
  );
  assert.equal(shotRes.newlyMatchedIndices.length, 6, 'Screenshot regression must reveal 6/20 words');
  assert.equal(shotRes.nextCursor, 6);
  assert.equal(anNasFull[shotRes.nextCursor].raw, 'إِلَـٰهِ'.normalize('NFC'));

  // Repeated-word guard -> 4 / 20 + stray echo stays at 4
  const repRes = matchProgressiveWords(
    anNasFull,
    0,
    tokenizeQuranText('قل اعوذ برب الناس')
  );
  assert.equal(repRes.newlyMatchedIndices.length, 4, 'Repeated-word guard must stop at 4/20 words');
  assert.equal(repRes.nextCursor, 4);
  const strayRes = resolveProgressiveTranscriptAlignment(anNasFull, 0, 4, ['الناس']);
  assert.deepEqual(strayRes.newlyMatchedIndices, []);
  assert.equal(strayRes.nextCursor, 4);

  // Anti-stall bypass
  const antiStall = matchProgressiveWords(
    anNasFull,
    0,
    tokenizeQuranText('قل كلمةخاطئة برب الناس ملك الناس')
  );
  assert.deepEqual(antiStall.newlyMatchedIndices, [0, 2, 3, 4, 5]);
  assert.deepEqual(antiStall.skippedIndices, [1]);
  assert.equal(antiStall.nextCursor, 6);

  // Uthmanic equivalence checks
  assert.equal(wordsMatch('ٱلرَّحْمَـٰنِ', 'الرحمن'), true);
  assert.equal(wordsMatch('ٱلرَّحْمَـٰنِ', 'الرحمان'), true);
  assert.equal(wordsMatch('ٱلصَّلَوٰةَ', 'الصلاة'), true);
  assert.equal(wordsMatch('أُو۟لَـٰٓئِكَ', 'اولئك'), true);
  assert.equal(
    evaluateAyahRecitation(buildDisplayWordTokens('يَٰٓأَيُّهَا'), 'يا ايها', 'strict').passed,
    true
  );
  assert.equal(
    evaluateAyahRecitation(buildDisplayWordTokens('الٓمٓ'), 'الف لام ميم', 'strict').passed,
    true
  );
  assert.equal(
    evaluateAyahRecitation(buildDisplayWordTokens('يسٓ'), 'يا سين', 'strict').passed,
    true
  );

  // Strict negative rejections
  const negativePairs = [
    ['من', 'عن'],
    ['لا', 'ما'],
    ['الرحمن', 'الرحيم'],
    ['العالمين', 'العالمون'],
  ];
  for (const [a, b] of negativePairs) {
    assert.equal(wordsMatch(a, b), false, `Negative pair must NOT match: ${a} vs ${b}`);
  }

  console.log('[PASS] arabicMatcher regressions: 114 full (20/20), screenshot (6/20), repeated-word guard (4/20), anti-stall, Uthmanic & negative pairs');
} catch (err) {
  fail('Voice Recitation Matcher Regression Suite', err);
}

// ---------------------------------------------------------------------------
// 5. Local Static JSON Asset Sanity Check
// ---------------------------------------------------------------------------
try {
  const dataDir = path.join(ROOT, 'src/data');
  const jsonFiles = fs.readdirSync(dataDir).filter((f) => f.endsWith('.json'));
  for (const file of jsonFiles) {
    const raw = fs.readFileSync(path.join(dataDir, file), 'utf8');
    const parsed = JSON.parse(raw);
    assert.ok(parsed && (Array.isArray(parsed) ? parsed.length > 0 : Object.keys(parsed).length > 0), `Empty JSON asset: ${file}`);
    if (file === 'mutashabihat.json' && Array.isArray(parsed)) {
      for (const group of parsed) {
        assert.ok(Array.isArray(group.ayahs) && group.ayahs.length >= 2, `Invalid mutashabihat group in ${file}`);
      }
    }
  }
  console.log(`[PASS] Local static JSON assets verified (${jsonFiles.join(', ')})`);
} catch (err) {
  fail('Local Static JSON Asset Check', err);
}

// ---------------------------------------------------------------------------
// 6. Ruqyah & Verses of Tranquility Integrity Check
// ---------------------------------------------------------------------------
try {
  const {
    getSurahMeta,
    getMadaniCoordsForAyah,
    RUQYAH_QURAN_PASSAGES,
    RUQYAH_PROPHETIC_DUAS,
    SAKINA_GROUP_SIX,
    SAKINA_GROUP_REASSURANCE,
    RUQYAH_ETIQUETTE_ITEMS,
  } = mod;

  assert.equal(RUQYAH_QURAN_PASSAGES.length, 6, 'Expected 6 ordered Ruqyah Quran passages');
  assert.equal(RUQYAH_PROPHETIC_DUAS.length, 7, 'Expected 7 authentic Prophetic Ruqyah duas');
  assert.equal(SAKINA_GROUP_SIX.length, 6, 'Expected 6 Sakina verses');
  assert.equal(SAKINA_GROUP_REASSURANCE.length, 7, 'Expected 7 Reassurance verses');
  assert.ok(RUQYAH_ETIQUETTE_ITEMS.length >= 5, 'Expected Ruqyah etiquette items');

  const allQuranRefs = [
    ...RUQYAH_QURAN_PASSAGES,
    ...SAKINA_GROUP_SIX,
    ...SAKINA_GROUP_REASSURANCE,
  ];
  for (const ref of allQuranRefs) {
    assert.ok(
      Number.isInteger(ref.surah) && ref.surah >= 1 && ref.surah <= 114,
      `Ruqyah surah out of range in ${ref.id}: ${ref.surah}`
    );
    const meta = getSurahMeta(ref.surah);
    assert.ok(meta, `Missing Surah meta for ${ref.id} (${ref.surah})`);
    assert.ok(
      Number.isInteger(ref.fromAyah) &&
        Number.isInteger(ref.toAyah) &&
        ref.fromAyah >= 1 &&
        ref.fromAyah <= ref.toAyah &&
        ref.toAyah <= meta.ayahCount,
      `Invalid ayah bounds in ${ref.id}: ${ref.surah}:${ref.fromAyah}-${ref.toAyah} (max ${meta.ayahCount})`
    );
    for (let a = ref.fromAyah; a <= ref.toAyah; a += 1) {
      assert.ok(
        getMadaniCoordsForAyah(ref.surah, a),
        `Missing Madani coords for ${ref.id} at ${ref.surah}:${a}`
      );
    }
  }

  const nasPassage = RUQYAH_QURAN_PASSAGES.find((p) => p.surah === 114);
  assert.ok(nasPassage && nasPassage.fromAyah === 1 && nasPassage.toAyah === 6, 'Ruqyah Surah 114 must span ayahs 1..6');

  const ruqyahDataSrc = fs.readFileSync(path.join(ROOT, 'src/data/ruqyahData.ts'), 'utf8');
  assert.ok(
    !ruqyahDataSrc.includes('قُلْ هُوَ ٱللَّهُ') && !ruqyahDataSrc.includes('قُلْ أَعُوذُ بِرَبِّ ٱلنَّاسِ'),
    'ruqyahData.ts must never hardcode Quranic verses'
  );

  console.log('[PASS] Ruqyah & Sakina citations verified (6 Ruqyah Quran passages, 7 Duas, 6 Sakina + 7 Reassurance, Surah 114:1-6 intact)');
} catch (err) {
  fail('Ruqyah & Sakina Integrity Check', err);
}

// ---------------------------------------------------------------------------
// 7. Ambient Display Curated Verses Integrity Check
// ---------------------------------------------------------------------------
try {
  const {getSurahMeta, getMadaniCoordsForAyah, DISPLAY_CURATED_VERSES} = mod;
  assert.ok(Array.isArray(DISPLAY_CURATED_VERSES) && DISPLAY_CURATED_VERSES.length >= 10, 'Expected >= 10 Display curated verses');

  for (const ref of DISPLAY_CURATED_VERSES) {
    assert.ok(
      Number.isInteger(ref.surah) && ref.surah >= 1 && ref.surah <= 114,
      `Display surah out of range: ${ref.surah}`
    );
    const meta = getSurahMeta(ref.surah);
    assert.ok(meta, `Missing Surah meta for display ref ${ref.surah}:${ref.ayah}`);
    assert.ok(
      Number.isInteger(ref.ayah) && ref.ayah >= 1 && ref.ayah <= meta.ayahCount,
      `Display ayah out of bounds: ${ref.surah}:${ref.ayah} (max ${meta.ayahCount})`
    );
    assert.ok(
      getMadaniCoordsForAyah(ref.surah, ref.ayah),
      `Missing Madani coords for display ref ${ref.surah}:${ref.ayah}`
    );
  }

  const displayDataSrc = fs.readFileSync(path.join(ROOT, 'src/data/displayContentData.ts'), 'utf8');
  assert.ok(
    !displayDataSrc.includes('اللَّهُ لَا إِلَـٰهَ إِلَّا هُوَ') && !displayDataSrc.includes('بِذِكْرِ اللَّهِ تَطْمَئِنُّ'),
    'displayContentData.ts must never hardcode Quranic verses'
  );

  console.log(`[PASS] Ambient Display curated verses verified (${DISPLAY_CURATED_VERSES.length} refs valid, zero hardcoded Quranic text)`);
} catch (err) {
  fail('Ambient Display Integrity Check', err);
}

// ---------------------------------------------------------------------------
// 8. Global Prayer Locations & Countries Integrity Check
// ---------------------------------------------------------------------------
try {
  const {
    WORLD_COUNTRIES,
    BUNDLED_COUNTRY_REGIONS,
    PRAYER_CALC_METHODS,
    getRecommendedMethodForCountryCode,
    isValidCoords,
    isValidIanaTimezone,
  } = mod;

  assert.ok(WORLD_COUNTRIES.length >= 195, `Expected >= 195 countries, got ${WORLD_COUNTRIES.length}`);
  const seenCodes = new Set();
  const emojiRegex = /[\u{1F1E6}-\u{1F1FF}\u{1F300}-\u{1FAFF}]/u;
  for (const c of WORLD_COUNTRIES) {
    assert.match(c.code, /^[A-Z]{2}$/, `Invalid country code: ${c.code}`);
    assert.ok(!seenCodes.has(c.code), `Duplicate country code: ${c.code}`);
    seenCodes.add(c.code);
    assert.ok(isValidCoords(c.lat, c.lng), `Invalid coordinates for ${c.code}`);
    assert.ok(isValidIanaTimezone(c.timezone), `Invalid IANA timezone for ${c.code}: ${c.timezone}`);
    assert.ok(!emojiRegex.test(c.nameAr) && !emojiRegex.test(c.capitalAr), `Emoji disallowed in ${c.code}`);
  }
  assert.equal(BUNDLED_COUNTRY_REGIONS.EG.length, 27, 'Egypt must bundle all 27 governorates');
  assert.equal(BUNDLED_COUNTRY_REGIONS.SA.length, 13, 'Saudi Arabia must bundle all 13 regions');
  assert.ok(PRAYER_CALC_METHODS.length >= 15, 'Expected >= 15 official prayer calc methods');
  assert.equal(getRecommendedMethodForCountryCode('EG').id, 5);
  assert.equal(getRecommendedMethodForCountryCode('SA').id, 4);
  assert.equal(getRecommendedMethodForCountryCode('JP').id, 3);

  console.log(`[PASS] Global prayer location dataset verified (${WORLD_COUNTRIES.length} countries, EG: 27 governorates, SA: 13 regions, zero emojis)`);
} catch (err) {
  fail('Global Prayer Locations Integrity Check', err);
}

const elapsedMs = Date.now() - startedAt;
console.log(`=== ALL INTEGRITY CHECKS PASSED (${elapsedMs}ms) ===`);
