import {describe, it} from 'node:test';
import assert from 'node:assert/strict';
import {
  advanceRevealCursor,
  buildDisplayWordTokens,
  evaluateAyahRecitation,
  getFirstLetterHint,
  normalizeQuranWord,
  tokenizeQuranText,
  wordsMatch,
} from './arabicMatcher';

describe('arabicMatcher normalization & Uthmanic-Imla’ei equivalence', () => {
  it('matches Uthmanic spellings against spoken Imla’ei forms', () => {
    const pairs: Array<[string, string]> = [
      ['ٱلصَّلَوٰةَ', 'الصلاة'],
      ['ٱلزَّكَوٰةَ', 'الزكاة'],
      ['ٱلْحَيَوٰةَ', 'الحياة'],
      ['ٱلرَّحْمَـٰنِ', 'الرحمن'],
      ['ٱلسَّمَـٰوَٰتِ', 'السماوات'],
      ['إِبْرَٰهِيمَ', 'ابراهيم'],
      ['إِسْمَـٰعِيلَ', 'اسماعيل'],
      ['مُوسَىٰ', 'موسى'],
      ['عِيسَىٰ', 'عيسى'],
      ['أُو۟لَـٰٓئِكَ', 'اولئك'],
      ['هَـٰذَا', 'هذا'],
      ['ذَٰلِكَ', 'ذلك'],
      ['ٱلْعَـٰلَمِينَ', 'العالمين'],
      ['مَـٰلِكِ', 'مالك'],
    ];

    for (const [uthmani, spoken] of pairs) {
      assert.equal(
        wordsMatch(uthmani, spoken),
        true,
        `Expected "${uthmani}" (${normalizeQuranWord(uthmani)}) to match "${spoken}" (${normalizeQuranWord(spoken)})`
      );
    }
  });

  it('splits joined vocative ياأيها into spoken pair cleanly', () => {
    assert.deepEqual(tokenizeQuranText('يَٰٓأَيُّهَا ٱلنَّاسُ'), ['يا', 'ايها', 'الناس']);
    const expected = buildDisplayWordTokens('يَٰٓأَيُّهَا ٱلَّذِينَ ءَامَنُوا۟');
    const result = evaluateAyahRecitation(expected, 'يا ايها الذين امنوا', 'balanced');
    assert.equal(result.passed, true);
    assert.equal(result.matchedCount, expected.length);
  });

  it('NEVER falsely fuzzy-matches distinct short words', () => {
    const distinctPairs: Array<[string, string]> = [
      ['مِن', 'عن'],
      ['لَا', 'ما'],
      ['فِي', 'بي'],
      ['لَمْ', 'لن'],
      ['هُوَ', 'هي'],
      ['لَهُ', 'لها'],
      ['قُلْ', 'قال'],
    ];
    for (const [a, b] of distinctPairs) {
      assert.equal(wordsMatch(a, b), false, `Expected "${a}" NOT to match "${b}"`);
    }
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

  it('advances Blank-Page Reveal cursor progressively with 2-word lookahead', () => {
    const tokens = buildDisplayWordTokens('بِسْمِ ٱللَّهِ ٱلرَّحْمَـٰنِ ٱلرَّحِيمِ');
    const step1 = advanceRevealCursor(tokens, 'بسم الله', 0, 0);
    assert.equal(step1.nextCursor, 2);
    assert.deepEqual(step1.newlyMatchedIndices, [0, 1]);
    assert.deepEqual(step1.skippedIndices, []);

    // Skip word 2 ("الرحمن") and speak word 3 ("الرحيم") — lookahead prevents stall
    const step2 = advanceRevealCursor(tokens, 'بسم الله الرحيم', step1.nextCursor, step1.nextSpokenOffset);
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
    // 3 of 4 words spoken (coverage 0.75 >= relaxed 0.72), but ending NOT spoken yet
    const partial = evaluateAyahRecitation(tokens, 'الحمد لله رب', 'relaxed');
    assert.equal(partial.passed, true);
    assert.equal(partial.endsWithFinalWords, false);
    assert.equal(partial.isReadyForEarlyAdvance, false);

    // Final word lands -> safe instant auto-advance!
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
    assert.equal(
      evaluateAyahRecitation(ikhlas1, 'قل هو الله احد', 'strict', {
        surahNumber: 112,
        ayahNumber: 1,
      }).isReadyForEarlyAdvance,
      true
    );
  });

  it('NEVER fuzzy-matches high-risk distinct Quranic pairs', () => {
    const highRisk: Array<[string, string]> = [
      ['الرحمن', 'الرحيم'],
      ['العالمين', 'العالمون'],
      ['مؤمنون', 'مؤمنين'],
      ['مسلمون', 'مسلمين'],
      ['كافرون', 'كافرين'],
      ['صالحون', 'صالحين'],
    ];
    for (const [a, b] of highRisk) {
      assert.equal(wordsMatch(a, b), false, `Expected high-risk pair "${a}" NOT to match "${b}"`);
    }
  });

  it('aligns self-correction within the same breath via DP and outputs structured wordDiff', () => {
    const tokens = buildDisplayWordTokens('ٱلْحَمْدُ لِلَّهِ رَبِّ ٱلْعَـٰلَمِينَ');
    // Learner says wrong word then corrects immediately in same breath
    const selfCorrected = evaluateAyahRecitation(
      tokens,
      'الحمد لرب لله رب العالمين',
      'balanced'
    );
    assert.equal(selfCorrected.passed, true);
    assert.equal(selfCorrected.matchedCount, 4);
    assert.equal(selfCorrected.wordDiff.every((w) => w.status === 'matched'), true);

    // Wrong ending flagged cleanly with wordDiff + missedPhraseAr
    const wrong = evaluateAyahRecitation(tokens, 'الحمد لله رب العالمون', 'strict');
    assert.equal(wrong.passed, false);
    assert.equal(wrong.wordDiff[3].status, 'mismatch');
    assert.ok(wrong.missedPhraseAr?.includes('ٱلْعَـٰلَمِينَ'));
  });
});

