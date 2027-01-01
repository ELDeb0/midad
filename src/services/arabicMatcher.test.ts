import {describe, it} from 'node:test';
import assert from 'node:assert/strict';
import {
  advanceRevealCursor,
  advanceRevealCursorAlternatives,
  buildDisplayWordTokens,
  evaluateAyahAlternatives,
  evaluateAyahRecitation,
  getFirstLetterHint,
  normalizeQuranWord,
  tokenizeQuranText,
  wordsMatch,
} from './arabicMatcher';

describe('arabicMatcher normalization & Uthmanic-Imla’ei equivalence', () => {
  it('matches Uthmanic spellings against spoken Imla’ei forms (Variant A & B)', () => {
    const pairs: Array<[string, string]> = [
      ['ٱلصَّلَوٰةَ', 'الصلاة'],
      ['ٱلزَّكَوٰةَ', 'الزكاة'],
      ['ٱلْحَيَوٰةَ', 'الحياة'],
      ['ٱلرَّحْمَـٰنِ', 'الرحمن'],
      ['ٱلرَّحْمَـٰنِ', 'الرحمان'],
      ['ٱلسَّمَـٰوَٰتِ', 'السماوات'],
      ['ٱلسَّمَـٰوَٰتِ', 'السموات'],
      ['سَمَـٰوَٰتٍ', 'سموات'],
      ['إِبْرَٰهِيمَ', 'ابراهيم'],
      ['إِسْمَـٰعِيلَ', 'اسماعيل'],
      ['مُوسَىٰ', 'موسى'],
      ['عِيسَىٰ', 'عيسى'],
      ['أُو۟لَـٰٓئِكَ', 'اولئك'],
      ['هَـٰذَا', 'هذا'],
      ['هَـٰذَا', 'هاذا'],
      ['ذَٰلِكَ', 'ذلك'],
      ['ذَٰلِكَ', 'ذالك'],
      ['لَٰكِن', 'لكن'],
      ['لَٰكِن', 'لاكن'],
      ['ٱلْكِتَٰبَ', 'الكتب'],
      ['ٱلْكِتَٰبَ', 'الكتاب'],
      ['ٱلْعَـٰلَمِينَ', 'العالمين'],
      ['مَـٰلِكِ', 'مالك'],
      ['ءَامَنُوا۟', 'امنو'],
      ['عَلِيمًا', 'عليما'],
      ['عَلِيمًا', 'عليم'],
      ['شَيْـًٔا', 'شيا'],
      ['هَٰٓؤُلَآءِ', 'هولا'],
    ];

    for (const [uthmani, spoken] of pairs) {
      assert.equal(
        wordsMatch(uthmani, spoken),
        true,
        `Expected "${uthmani}" (${normalizeQuranWord(uthmani)}) to match "${spoken}" (${normalizeQuranWord(spoken)})`
      );
    }
  });

  it('splits joined vocative ياأيها into spoken pair cleanly and accepts يايها', () => {
    assert.deepEqual(tokenizeQuranText('يَٰٓأَيُّهَا ٱلنَّاسُ'), ['يا', 'ايها', 'الناس']);
    const expected = buildDisplayWordTokens('يَٰٓأَيُّهَا ٱلَّذِينَ ءَامَنُوا۟');
    assert.equal(evaluateAyahRecitation(expected, 'يا ايها الذين امنوا', 'balanced').passed, true);
    assert.equal(evaluateAyahRecitation(expected, 'يايها الذين امنو', 'balanced').passed, true);
    assert.equal(evaluateAyahRecitation(expected, 'يا ايها الذين امنوا', 'balanced').matchedCount, expected.length);
  });

  it('matches Huruf Muqatta’at opening letters seamlessly', () => {
    const alifLamMeem = buildDisplayWordTokens('الٓمٓ');
    assert.equal(evaluateAyahRecitation(alifLamMeem, 'الف لام ميم', 'strict').isReadyForEarlyAdvance, true);
    assert.equal(evaluateAyahRecitation(alifLamMeem, 'الم', 'strict').isReadyForEarlyAdvance, true);

    const yaSeen = buildDisplayWordTokens('يسٓ');
    assert.equal(evaluateAyahRecitation(yaSeen, 'يا سين', 'strict').isReadyForEarlyAdvance, true);
    assert.equal(evaluateAyahRecitation(yaSeen, 'ياسين', 'strict').isReadyForEarlyAdvance, true);

    const kafHa = buildDisplayWordTokens('كٓهيعٓصٓ');
    assert.equal(evaluateAyahRecitation(kafHa, 'كاف ها يا عين صاد', 'strict').isReadyForEarlyAdvance, true);

    const haMeem = buildDisplayWordTokens('حمٓ');
    assert.equal(evaluateAyahRecitation(haMeem, 'حا ميم', 'strict').isReadyForEarlyAdvance, true);
  });

  it('matches 2-to-1 merged and 1-to-2 split spoken tokens', () => {
    const innaAllah = buildDisplayWordTokens('إِنَّ ٱللَّهَ غَفُورٌ');
    const mergedRes = evaluateAyahRecitation(innaAllah, 'انالله غفور', 'strict');
    assert.equal(mergedRes.passed, true);
    assert.equal(mergedRes.matchedCount, 3);

    const laIlaha = buildDisplayWordTokens('لَآ إِلَٰهَ إِلَّا هُوَ');
    assert.equal(evaluateAyahRecitation(laIlaha, 'لااله الا هو', 'strict').passed, true);

    const innama = buildDisplayWordTokens('إِنَّمَا ٱلْمُؤْمِنُونَ إِخْوَةٌ');
    assert.equal(evaluateAyahRecitation(innama, 'ان ما المؤمنون اخوة', 'strict').passed, true);
  });

  it('NEVER falsely fuzzy-matches distinct short words or high-risk pairs', () => {
    const distinctPairs: Array<[string, string]> = [
      ['مِن', 'عن'],
      ['لَا', 'ما'],
      ['فِي', 'بي'],
      ['لَمْ', 'لن'],
      ['هُوَ', 'هي'],
      ['لَهُ', 'لها'],
      ['قُلْ', 'قال'],
      ['الرحمن', 'الرحيم'],
      ['العالمين', 'العالمون'],
      ['مؤمنون', 'مؤمنين'],
      ['مسلمون', 'مسلمين'],
      ['المؤمنين', 'المسلمين'],
      ['كافرون', 'كافرين'],
      ['صالحون', 'صالحين'],
      ['يغفر', 'يعذب'],
    ];
    for (const [a, b] of distinctPairs) {
      assert.equal(wordsMatch(a, b), false, `Expected "${a}" NOT to match "${b}"`);
    }
  });

  it('evaluates SpeechRecognition alternatives and picks the winning match', () => {
    const tokens = buildDisplayWordTokens('ٱلرَّحْمَـٰنِ ٱلرَّحِيمِ');
    const res = evaluateAyahAlternatives(
      tokens,
      ['الرحمن الرحم', 'الرحمان الرحيم'],
      'strict'
    );
    assert.equal(res.passed, true);
    assert.equal(res.matchedCount, 2);

    const rev = advanceRevealCursorAlternatives(
      tokens,
      ['الرهمن', 'الرحمان الرحيم'],
      0,
      0
    );
    assert.equal(rev.completed, true);
    assert.equal(rev.nextCursor, 2);
  });

  it('allows Levenshtein <= 1 strictly for longer words (>= 5 chars)', () => {
    assert.equal(wordsMatch('المستقيم', 'المستقين'), true);
    assert.equal(wordsMatch('نستعين', 'نستعيم'), true);
    assert.equal(wordsMatch('المستقيم', 'العالمين'), false);
  });

  it('evaluates full ayah accuracy with forgiving sensitivity thresholds', () => {
    const alIkhlas1 = buildDisplayWordTokens('قُلْ هُوَ ٱللَّهُ أَحَدٌ');
    assert.equal(evaluateAyahRecitation(alIkhlas1, 'قل هو الله احد', 'strict').passed, true);
    assert.equal(evaluateAyahRecitation(alIkhlas1, 'قل هو الله', 'relaxed').passed, true);
    assert.equal(evaluateAyahRecitation(alIkhlas1, 'قل هو الله', 'balanced').coverage, 0.75);
    assert.equal(evaluateAyahRecitation(alIkhlas1, 'قل هو الله', 'balanced').passed, false);
    assert.equal(evaluateAyahRecitation(alIkhlas1, '', 'relaxed').passed, false);
  });

  it('advances Blank-Page Reveal cursor smoothly past an unrecognized word (anti-stuck rule)', () => {
    const tokens = buildDisplayWordTokens('ٱلْحَمْدُ لِلَّهِ رَبِّ ٱلْعَـٰلَمِينَ');
    // Speaker says word 0 ("الحمد"), word 1 misheard, then clearly matches next 2 consecutive words ("رب العالمين")
    const step = advanceRevealCursor(tokens, 'الحمد كذا رب العالمين', 0, 0);
    assert.equal(step.nextCursor, 4);
    assert.deepEqual(step.skippedIndices, [1]);
    assert.equal(step.completed, true);

    const fatihah = buildDisplayWordTokens('بِسْمِ ٱللَّهِ ٱلرَّحْمَـٰنِ ٱلرَّحِيمِ');
    const step1 = advanceRevealCursor(fatihah, 'بسم الله', 0, 0);
    assert.equal(step1.nextCursor, 2);
    const step2 = advanceRevealCursor(fatihah, 'بسم الله الرحيم', step1.nextCursor, step1.nextSpokenOffset);
    assert.equal(step2.nextCursor, 4);
    assert.deepEqual(step2.skippedIndices, [2]);
    assert.equal(step2.completed, true);
  });

  it('produces clean first-letter hints keeping definite article الـ', () => {
    assert.equal(getFirstLetterHint('ٱلرَّحْمَـٰنِ'), 'الر…');
    assert.equal(getFirstLetterHint('ٱلْحَمْدُ'), 'الح…');
    assert.equal(getFirstLetterHint('قُلْ'), 'ق…');
  });

  it('guards early auto-advance until final words are spoken accurately', () => {
    const tokens = buildDisplayWordTokens('ٱلْحَمْدُ لِلَّهِ رَبِّ ٱلْعَـٰلَمِينَ');
    const partial = evaluateAyahRecitation(tokens, 'الحمد لله رب', 'relaxed');
    assert.equal(partial.passed, true);
    assert.equal(partial.endsWithFinalWords, false);
    assert.equal(partial.isReadyForEarlyAdvance, false);

    const full = evaluateAyahRecitation(tokens, 'الحمد لله رب العالمين', 'strict');
    assert.equal(full.threshold, 0.9);
    assert.equal(full.passed, true);
    assert.equal(full.endsWithFinalWords, true);
    assert.equal(full.isReadyForEarlyAdvance, true);
  });

  it('handles optional leading Basmala cleanly on Surah start (except 1:1 and 9:1)', () => {
    const baqarah1 = buildDisplayWordTokens('الٓمٓ');
    const withBasmala = evaluateAyahRecitation(baqarah1, 'بسم الله الرحمن الرحيم الم', 'balanced', {
      surahNumber: 2,
      ayahNumber: 1,
    });
    assert.equal(withBasmala.passed, true);
    assert.equal(withBasmala.isReadyForEarlyAdvance, true);

    const ikhlas1 = buildDisplayWordTokens('قُلْ هُوَ ٱللَّهُ أَحَدٌ');
    assert.equal(
      evaluateAyahRecitation(ikhlas1, 'بسم الله الرحمن الرحيم قل هو الله احد', 'strict', {
        surahNumber: 112,
        ayahNumber: 1,
      }).isReadyForEarlyAdvance,
      true
    );
  });

  it('aligns self-correction within the same breath via DP and outputs structured wordDiff', () => {
    const tokens = buildDisplayWordTokens('ٱلْحَمْدُ لِلَّهِ رَبِّ ٱلْعَـٰلَمِينَ');
    const selfCorrected = evaluateAyahRecitation(
      tokens,
      'الحمد لرب لله رب العالمين',
      'balanced'
    );
    assert.equal(selfCorrected.passed, true);
    assert.equal(selfCorrected.matchedCount, 4);
    assert.equal(selfCorrected.wordDiff.every((w) => w.status === 'matched'), true);

    const wrong = evaluateAyahRecitation(tokens, 'الحمد لله رب العالمون', 'strict');
    assert.equal(wrong.passed, false);
    assert.equal(wrong.wordDiff[3].status, 'mismatch');
    assert.ok(wrong.missedPhraseAr?.includes('ٱلْعَـٰلَمِينَ'));
  });

  it('strips extended Arabic-A marks, zero-width spaces, and Arabic-Indic digits', () => {
    assert.equal(normalizeQuranWord('ٱلْحَمْدُ\u200B\u08E4١٢'), 'الحمد');
    assert.equal(wordsMatch('بِسْمِ\u200B\u08D6', 'بسم'), true);
  });
});

