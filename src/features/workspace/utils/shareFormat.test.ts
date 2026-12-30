import test from 'node:test';
import assert from 'node:assert/strict';
import {buildSharePayload, stripTashkeelPreservingArabic} from './shareFormat.ts';

test('stripTashkeelPreservingArabic removes diacritics cleanly while preserving Arabic letters', () => {
  const input = 'بِسْمِ ٱللَّهِ ٱلرَّحْمَـٰنِ ٱلرَّحِيمِ';
  const stripped = stripTashkeelPreservingArabic(input);
  assert.equal(stripped.includes('\u064E'), false); // no fatha
  assert.equal(stripped.includes('\u0650'), false); // no kasra
  assert.equal(stripped.includes('\u0651'), false); // no shadda
  assert.ok(stripped.startsWith('بسم الله'));
});

test('buildSharePayload preserves diacritics inside ornate parentheses with clean citation', () => {
  const out = buildSharePayload({
    ayahTexts: ['ٱللَّهُ لَآ إِلَـٰهَ إِلَّا هُوَ ٱلْحَىُّ ٱلْقَيُّومُ'],
    surahNameAr: 'البقرة',
    firstAyahNumber: 255,
    lastAyahNumber: 255,
  });
  assert.equal(out, '﴿ٱللَّهُ لَآ إِلَـٰهَ إِلَّا هُوَ ٱلْحَىُّ ٱلْقَيُّومُ﴾ [البقرة: 255]');
});

test('buildSharePayload supports ranges, optional tafsir, translation, and tashkeel stripping', () => {
  const out = buildSharePayload({
    ayahTexts: ['قُلْ هُوَ ٱللَّهُ أَحَدٌ', 'ٱللَّهُ ٱلصَّمَدُ'],
    surahNameAr: 'الإخلاص',
    firstAyahNumber: 1,
    lastAyahNumber: 2,
    includeTafsir: true,
    tafsirText: 'توحيد الله الخالص.',
    tafsirSource: 'التفسير الميسر',
    includeTranslation: true,
    translationText: 'Say, He is Allah, One.',
    translationSource: 'Saheeh International',
    stripTashkeel: true,
  });
  assert.ok(out.startsWith('﴿قل هو الله أحد الله الصمد﴾ [الإخلاص: 1–2]'));
  assert.ok(out.includes('توحيد الله الخالص.'));
  assert.ok(out.includes('— التفسير الميسر'));
  assert.ok(out.includes('Say, He is Allah, One.'));
  assert.ok(out.includes('— Saheeh International'));
});
