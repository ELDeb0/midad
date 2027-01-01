import {describe, it} from 'node:test';
import assert from 'node:assert/strict';
import {
  advanceRevealCursor,
  advanceRevealCursorAlternatives,
  buildDisplayWordTokens,
  evaluateAyahAlternatives,
  evaluateAyahRecitation,
  getFirstLetterHint,
  matchProgressiveWords,
  normalizeArabicWord,
  normalizeQuranWord,
  resolveProgressiveTranscriptAlignment,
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

  it('strips extended Arabic-A marks, zero-width spaces, BiDi isolates, and Arabic-Indic digits', () => {
    assert.equal(normalizeQuranWord('ٱلْحَمْدُ\u200B\u08E4١٢'), 'الحمد');
    assert.equal(normalizeArabicWord('ا\u0654\u064eعُوذُ\u2066\u2069\uFEFF'), 'اعوذ');
    assert.equal(wordsMatch('بِسْمِ\u200B\u08D6', 'بسم'), true);
  });

  it('matches complete Surah An-Nas 114:1-6 (20/20 words including Ayah 6)', () => {
    const anNasFull = buildDisplayWordTokens(
      'قُلْ أَعُوذُ بِرَبِّ ٱلنَّاسِ مَلِكِ ٱلنَّاسِ إِلَـٰهِ ٱلنَّاسِ مِن شَرِّ ٱلْوَسْوَاسِ ٱلْخَنَّاسِ ٱلَّذِى يُوَسْوِسُ فِى صُدُورِ ٱلنَّاسِ مِنَ ٱلْجِنَّةِ وَٱلنَّاسِ'
    );
    assert.equal(anNasFull.length, 20);
    assert.equal(anNasFull[17].raw, 'مِنَ'.normalize('NFC'));
    assert.equal(anNasFull[18].raw, 'ٱلْجِنَّةِ'.normalize('NFC'));
    assert.equal(anNasFull[19].raw, 'وَٱلنَّاسِ'.normalize('NFC'));

    const spoken20 = tokenizeQuranText(
      'قل اعوذ برب الناس ملك الناس اله الناس من شر الوسواس الخناس الذي يوسوس في صدور الناس من الجنة والناس'
    );
    const r20 = matchProgressiveWords(anNasFull, 0, spoken20);
    assert.equal(r20.newlyMatchedIndices.length, 20);
    assert.deepEqual(r20.skippedIndices, []);
    assert.equal(r20.nextCursor, 20);
    assert.equal(r20.completed, true);
  });

  it('reveals 6/20 words for Surah An-Nas prefix regression (cursor -> إِلَٰهِ)', () => {
    const anNas1to5 = buildDisplayWordTokens(
      'قُلْ أَعُوذُ بِرَبِّ ٱلنَّاسِ مَلِكِ ٱلنَّاسِ إِلَـٰهِ ٱلنَّاسِ مِن شَرِّ ٱلْوَسْوَاسِ ٱلْخَنَّاسِ ٱلَّذِى يُوَسْوِسُ فِى صُدُورِ ٱلنَّاسِ'
    );
    assert.equal(anNas1to5.length, 17);

    // 1) Exact partial-prefix regression: 6/17 revealed, cursor at index 6 (إِلَـٰهِ)
    const spoken6 = tokenizeQuranText('قل اعوذ برب الناس ملك الناس');
    const r6 = matchProgressiveWords(anNas1to5, 0, spoken6);
    assert.deepEqual(r6.newlyMatchedIndices, [0, 1, 2, 3, 4, 5]);
    assert.deepEqual(r6.skippedIndices, []);
    assert.equal(r6.nextCursor, 6);
    assert.equal(anNas1to5[r6.nextCursor].raw, 'إِلَـٰهِ');

    // 2) Full 1-5 prefix -> 17/17 completed
    const spoken17 = tokenizeQuranText(
      'قل اعوذ برب الناس ملك الناس اله الناس من شر الوسواس الخناس الذي يوسوس في صدور الناس'
    );
    const r17 = matchProgressiveWords(anNas1to5, 0, spoken17);
    assert.equal(r17.newlyMatchedIndices.length, 17);
    assert.equal(r17.nextCursor, 17);
    assert.equal(r17.completed, true);

    // 3) Repeated word safety: saying 114:1 once stops at 4/17 (never jumps to ayah 2/3/5)
    const r4 = matchProgressiveWords(anNas1to5, 0, tokenizeQuranText('قل اعوذ برب الناس'));
    assert.equal(r4.newlyMatchedIndices.length, 4);
    assert.equal(r4.nextCursor, 4);
    assert.equal(anNas1to5[r4.nextCursor].raw, 'مَلِكِ');

    // 4) Idempotency & interim typo recovery ("قل عود" revised in-place to "قل اعوذ برب الناس ملك الناس")
    let turnStart = 0;
    let cursor = 0;
    const revealed = new Set<number>();
    const stream = ['قل', 'قل عود', 'قل اعوذ برب الناس ملك الناس'];
    for (const chunk of stream) {
      const a = resolveProgressiveTranscriptAlignment(anNas1to5, turnStart, cursor, [chunk]);
      turnStart = a.nextTurnStartCursor;
      for (const idx of a.newlyMatchedIndices) revealed.add(idx);
      cursor = Math.max(cursor, a.nextCursor);
    }
    assert.equal(revealed.size, 6);
    assert.equal(cursor, 6);

    // 5) Fresh single-word segment streaming ("قل", "اعوذ", "برب", "الناس", "ملك", "الناس")
    turnStart = 0;
    cursor = 0;
    revealed.clear();
    for (const word of ['قل', 'اعوذ', 'برب', 'الناس', 'ملك', 'الناس']) {
      const a = resolveProgressiveTranscriptAlignment(anNas1to5, turnStart, cursor, [word]);
      turnStart = a.nextTurnStartCursor;
      for (const idx of a.newlyMatchedIndices) revealed.add(idx);
      cursor = Math.max(cursor, a.nextCursor);
    }
    assert.equal(revealed.size, 6);
    assert.equal(cursor, 6);

    // 6) Anti-stall: wrong word at #2 still reveals 5 words cleanly
    const antiStall = matchProgressiveWords(
      anNas1to5,
      0,
      tokenizeQuranText('قل كلمةخاطئة برب الناس ملك الناس')
    );
    assert.deepEqual(antiStall.newlyMatchedIndices, [0, 2, 3, 4, 5]);
    assert.deepEqual(antiStall.skippedIndices, [1]);
    assert.equal(antiStall.nextCursor, 6);

    // 7) Stray echo of ayah 1 "الناس" after 4/17 MUST NOT jump to ayah 2 "الناس"
    const strayEcho = resolveProgressiveTranscriptAlignment(anNas1to5, 0, 4, ['الناس']);
    assert.deepEqual(strayEcho.newlyMatchedIndices, []);
    assert.equal(strayEcho.nextCursor, 4);
  });

  it('aligns Al-Fatihah 1:1-7, Al-Ikhlas 112:1-4, and Ayah Al-Kursi 2:255 opening cleanly', () => {
    const fatihah = buildDisplayWordTokens(
      'بِسْمِ ٱللَّهِ ٱلرَّحْمَـٰنِ ٱلرَّحِيمِ ٱلْحَمْدُ لِلَّهِ رَبِّ ٱلْعَـٰلَمِينَ ٱلرَّحْمَـٰنِ ٱلرَّحِيمِ مَـٰلِكِ يَوْمِ ٱلدِّينِ إِيَّاكَ نَعْبُدُ وَإِيَّاكَ نَسْتَعِينُ ٱهْدِنَا ٱلصِّرَٰطَ ٱلْمُسْتَقِيمَ صِرَٰطَ ٱلَّذِينَ أَنْعَمْتَ عَلَيْهِمْ غَيْرِ ٱلْمَغْضُوبِ عَلَيْهِمْ وَلَا ٱلضَّآلِّينَ'
    );
    const fRes = matchProgressiveWords(
      fatihah,
      0,
      tokenizeQuranText(
        'بسم الله الرحمن الرحيم الحمد لله رب العالمين الرحمن الرحيم مالك يوم الدين اياك نعبد واياك نستعين اهدنا الصراط المستقيم صراط الذين انعمت عليهم غير المغضوب عليهم ولا الضالين'
      )
    );
    assert.equal(fRes.completed, true);
    assert.equal(fRes.newlyMatchedIndices.length, 29);

    const ikhlas = buildDisplayWordTokens(
      'قُلْ هُوَ ٱللَّهُ أَحَدٌ ٱللَّهُ ٱلصَّمَدُ لَمْ يَلِدْ وَلَمْ يُولَدْ وَلَمْ يَكُن لَّهُۥ كُفُوًا أَحَدٌۢ'
    );
    const iRes = matchProgressiveWords(
      ikhlas,
      0,
      tokenizeQuranText('قل هو الله احد الله الصمد لم يلد ولم يولد ولم يكن له كفوا احد')
    );
    assert.equal(iRes.completed, true);
    assert.equal(iRes.newlyMatchedIndices.length, 15);

    const kursi = buildDisplayWordTokens(
      'ٱللَّهُ لَآ إِلَـٰهَ إِلَّا هُوَ ٱلْحَىُّ ٱلْقَيُّومُ ۚ لَا تَأْخُذُهُۥ سِنَةٌ وَلَا نَوْمٌ'
    );
    const kRes = matchProgressiveWords(
      kursi,
      0,
      tokenizeQuranText('الله لا اله الا هو الحي القيوم')
    );
    assert.equal(kRes.newlyMatchedIndices.length, 7);
    assert.equal(kRes.nextCursor, 7);
  });
});

