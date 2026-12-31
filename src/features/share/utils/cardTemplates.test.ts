import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SHARE_ASPECT_RATIOS,
  SHARE_TEMPLATES,
  buildShareFilename,
  computeAutoFitFontSize,
  formatArabicCitation,
  getAspectSpec,
  getTemplateSpec,
  truncateExcerpt,
  wrapTextLines,
} from './cardTemplates.ts';

test('SHARE_ASPECT_RATIOS and SHARE_TEMPLATES include all exact studio specs', () => {
  assert.deepEqual(
    SHARE_ASPECT_RATIOS.map((a) => [a.id, a.width, a.height]),
    [
      ['9:16', 1080, 1920],
      ['4:5', 1080, 1350],
      ['1:1', 1080, 1080],
      ['16:9', 1920, 1080],
    ]
  );
  assert.deepEqual(
    SHARE_TEMPLATES.map((t) => t.id),
    ['night', 'cotton', 'dawn', 'emerald', 'minimal']
  );
  assert.equal(getAspectSpec('9:16').fileSuffix, 'story');
  assert.equal(getTemplateSpec('emerald').backgroundHex, '#101A17');
  assert.equal(getTemplateSpec('cotton').backgroundHex, '#F6F1E7');
  assert.equal(getTemplateSpec('minimal').minimalWhitespace, true);
});

test('wrapTextLines wraps Arabic words preserving order, diacritics, and glued ornaments', () => {
  const lines = wrapTextLines(
    'إِنَّ مَعَ ٱلْعُسْرِ يُسْرًا فَاذْكُرُونِي أَذْكُرْكُمْ',
    16,
    (str) => str.split(' ').length * 6
  );
  assert.ok(lines.length >= 2);
  assert.equal(lines.join(' '), 'إِنَّ مَعَ ٱلْعُسْرِ يُسْرًا فَاذْكُرُونِي أَذْكُرْكُمْ');

  const ornamented = wrapTextLines(
    '﴿\u00A0أَلَا بِذِكْرِ ٱللَّهِ تَطْمَئِنُّ ٱلْقُلُوبُ\u00A0﴾',
    26,
    (str) => str.length
  );
  for (const line of ornamented) {
    assert.notEqual(line.trim(), '﴾');
    assert.notEqual(line.trim(), '﴿');
  }
});

test('computeAutoFitFontSize scales down long verses to stay within safe bounds', () => {
  const longVerse =
    'ٱللَّهُ لَآ إِلَـٰهَ إِلَّا هُوَ ٱلْحَىُّ ٱلْقَيُّومُ لَا تَأْخُذُهُۥ سِنَةٌ وَلَا نَوْمٌ '.repeat(4);
  const fit = computeAutoFitFontSize({
    text: `﴿ ${longVerse} ﴾`,
    maxWidth: 700,
    maxHeight: 500,
    minFontPx: 24,
    maxFontPx: 72,
    lineHeightMultiplier: 2.1,
    measureAtSize: (px, s) => s.length * px * 0.34,
  });
  assert.ok(fit.fontPx >= 24 && fit.fontPx < 72);
  assert.ok(fit.lines.length * fit.lineHeightPx <= 500);
});

test('buildShareFilename and formatArabicCitation produce clean outputs', () => {
  assert.equal(
    buildShareFilename('Al-Baqarah', 255, 255, '9:16'),
    'midad-al-baqarah-255-story.png'
  );
  assert.equal(
    buildShareFilename('Al-Fatihah', 1, 3, '1:1'),
    'midad-al-fatihah-1-3-square.png'
  );
  assert.equal(
    formatArabicCitation('البقرة', '٢٥٥', '٢٥٥', false),
    'سورة البقرة  •  الآية ٢٥٥'
  );
  assert.equal(
    formatArabicCitation('البقرة', '٢٥٥', '٢٥٧', true),
    'سورة البقرة  •  الآيات ٢٥٥–٢٥٧'
  );
});

test('truncateExcerpt shortens long tafsir cleanly at word boundary', () => {
  const longText = 'إن مع العسر يسراً '.repeat(20);
  const out = truncateExcerpt(longText, 80);
  assert.ok(out.length <= 82);
  assert.ok(out.endsWith('…'));
});

test('computeShareCardVerticalLayout keeps Tafsir + Translation together inside safe bounds across all aspect ratios', async () => {
  const {computeShareCardVerticalLayout} = await import('./cardTemplates.ts');
  const longVerse =
    '﴿\u00A0ٱللَّهُ لَآ إِلَـٰهَ إِلَّا هُوَ ٱلْحَىُّ ٱلْقَيُّومُ ۚ لَا تَأْخُذُهُۥ سِنَةٌ وَلَا نَوْمٌ ۚ لَّهُۥ مَا فِى ٱلسَّمَـٰوَٰتِ وَمَا فِى ٱلْأَرْضِ ۗ مَن ذَا ٱلَّذِى يَشْفَعُ عِندَهُۥٓ إِلَّا بِإِذْنِهِۦ\u00A0﴾';
  const longTafsir =
    'الله الذي لا معبود بحق سواه، الحيّ الذي له جميع معاني الحياة الكاملة، القيّوم القائم بنفسه المقيم لغيره، لا يغلبه نعاس ولا نوم.'.repeat(2);
  const longTrans =
    'Allah - there is no deity except Him, the Ever-Living, the Self-Sustaining. Neither drowsiness overtakes Him nor sleep. To Him belongs whatever is in the heavens and whatever is on the earth.'.repeat(2);

  for (const aspect of SHARE_ASPECT_RATIOS) {
    const pad = Math.round(Math.min(aspect.width, aspect.height) * 0.054);
    const sideInset = Math.round(aspect.width * 0.09);
    const contentWidth = aspect.width - pad * 2 - sideInset * 2;
    const topSafeY = pad + Math.round(aspect.height * 0.1);
    const brandY = aspect.height - pad - Math.round(aspect.height * 0.044);
    const footerSafeTopY = brandY - Math.round(aspect.height * 0.058);
    const totalAvailableH = footerSafeTopY - topSafeY;

    const layout = computeShareCardVerticalLayout({
      aspect,
      contentWidth,
      totalAvailableH,
      verseText: longVerse,
      textScale: 1,
      tafsirText: longTafsir,
      hasTafsirSource: true,
      translationText: longTrans,
      hasTranslationCredit: true,
      measureQuran: (px, s) => s.length * px * 0.34,
      measureUi: (px, s) => s.length * px * 0.44,
      measureLatin: (px, s) => s.length * px * 0.48,
    });

    assert.ok(layout.tafsirLines.length > 0, `Tafsir missing on ${aspect.id}`);
    assert.ok(layout.transLines.length > 0, `Translation missing on ${aspect.id}`);
    assert.ok(
      layout.totalStackH <= totalAvailableH,
      `Overflow on ${aspect.id}: stack=${layout.totalStackH} > avail=${totalAvailableH}`
    );
  }
});
