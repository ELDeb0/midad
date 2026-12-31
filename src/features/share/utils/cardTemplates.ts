export type ShareAspectRatio = '9:16' | '4:5' | '1:1' | '16:9';

export type ShareTemplateId = 'night' | 'cotton' | 'dawn' | 'emerald' | 'minimal';

export type ShareTextAlign = 'center' | 'justify';

export interface AspectSpec {
  id: ShareAspectRatio;
  labelAr: string;
  labelEn: string;
  fileSuffix: string;
  width: number;
  height: number;
  cssAspect: string;
  baseVerseMaxPx: number;
  baseVerseMinPx: number;
  verseLineHeight: number;
  tafsirPx: number;
  translationPx: number;
  citationPx: number;
}

export const SHARE_ASPECT_RATIOS: readonly AspectSpec[] = [
  {
    id: '9:16',
    labelAr: 'قصة',
    labelEn: '9:16',
    fileSuffix: 'story',
    width: 1080,
    height: 1920,
    cssAspect: '9 / 16',
    baseVerseMaxPx: 76,
    baseVerseMinPx: 30,
    verseLineHeight: 2.15,
    tafsirPx: 32,
    translationPx: 30,
    citationPx: 32,
  },
  {
    id: '4:5',
    labelAr: 'عمودي',
    labelEn: '4:5',
    fileSuffix: 'portrait',
    width: 1080,
    height: 1350,
    cssAspect: '4 / 5',
    baseVerseMaxPx: 66,
    baseVerseMinPx: 26,
    verseLineHeight: 2.08,
    tafsirPx: 28,
    translationPx: 27,
    citationPx: 29,
  },
  {
    id: '1:1',
    labelAr: 'مربّع',
    labelEn: '1:1',
    fileSuffix: 'square',
    width: 1080,
    height: 1080,
    cssAspect: '1 / 1',
    baseVerseMaxPx: 60,
    baseVerseMinPx: 24,
    verseLineHeight: 2.05,
    tafsirPx: 26,
    translationPx: 25,
    citationPx: 27,
  },
  {
    id: '16:9',
    labelAr: 'أفقي',
    labelEn: '16:9',
    fileSuffix: 'wide',
    width: 1920,
    height: 1080,
    cssAspect: '16 / 9',
    baseVerseMaxPx: 62,
    baseVerseMinPx: 26,
    verseLineHeight: 2.0,
    tafsirPx: 27,
    translationPx: 26,
    citationPx: 28,
  },
];

export interface ShareTemplateSpec {
  id: ShareTemplateId;
  labelAr: string;
  backgroundHex: string;
  inkHex: string;
  secondaryInkHex: string;
  accentHex: string;
  borderHex: string;
  borderAlpha: number;
  innerBorderAlpha: number;
  grainHex: string;
  grainAlpha: number;
  grainDensity: number;
  vignetteAlpha: number;
  minimalWhitespace: boolean;
}

export const SHARE_TEMPLATES: readonly ShareTemplateSpec[] = [
  {
    id: 'night',
    labelAr: 'حبر الليل',
    backgroundHex: '#111312',
    inkHex: '#EDE6D6',
    secondaryInkHex: '#A6A79E',
    accentHex: '#C6A265',
    borderHex: '#C6A265',
    borderAlpha: 0.42,
    innerBorderAlpha: 0.16,
    grainHex: '#EDE6D6',
    grainAlpha: 0.022,
    grainDensity: 2400,
    vignetteAlpha: 0.28,
    minimalWhitespace: false,
  },
  {
    id: 'cotton',
    labelAr: 'ورق المصحف',
    backgroundHex: '#F6F1E7',
    inkHex: '#1E1A16',
    secondaryInkHex: '#5E574D',
    accentHex: '#8C6A32',
    borderHex: '#8C6A32',
    borderAlpha: 0.36,
    innerBorderAlpha: 0.16,
    grainHex: '#3A2E21',
    grainAlpha: 0.026,
    grainDensity: 2600,
    vignetteAlpha: 0.06,
    minimalWhitespace: false,
  },
  {
    id: 'dawn',
    labelAr: 'نسيم الفجر',
    backgroundHex: '#EDE3D2',
    inkHex: '#2B231D',
    secondaryInkHex: '#594F45',
    accentHex: '#2B5C52',
    borderHex: '#2B5C52',
    borderAlpha: 0.4,
    innerBorderAlpha: 0.16,
    grainHex: '#2B231D',
    grainAlpha: 0.024,
    grainDensity: 2500,
    vignetteAlpha: 0.07,
    minimalWhitespace: false,
  },
  {
    id: 'emerald',
    labelAr: 'زمردي داكن',
    backgroundHex: '#101A17',
    inkHex: '#EAE5DA',
    secondaryInkHex: '#9EB0A8',
    accentHex: '#BFA063',
    borderHex: '#BFA063',
    borderAlpha: 0.4,
    innerBorderAlpha: 0.16,
    grainHex: '#EAE5DA',
    grainAlpha: 0.022,
    grainDensity: 2400,
    vignetteAlpha: 0.3,
    minimalWhitespace: false,
  },
  {
    id: 'minimal',
    labelAr: 'مخطوطة صامتة',
    backgroundHex: '#FAF8F4',
    inkHex: '#1A1918',
    secondaryInkHex: '#68645E',
    accentHex: '#524B42',
    borderHex: '#1A1918',
    borderAlpha: 0.12,
    innerBorderAlpha: 0.0,
    grainHex: '#1A1918',
    grainAlpha: 0.012,
    grainDensity: 1200,
    vignetteAlpha: 0.02,
    minimalWhitespace: true,
  },
];

export function getAspectSpec(id: ShareAspectRatio): AspectSpec {
  return SHARE_ASPECT_RATIOS.find((a) => a.id === id) ?? SHARE_ASPECT_RATIOS[2];
}

export function getTemplateSpec(id: ShareTemplateId): ShareTemplateSpec {
  return SHARE_TEMPLATES.find((t) => t.id === id) ?? SHARE_TEMPLATES[0];
}

/**
 * Pure word-wrap utility preserving Arabic word order and Uthmanic diacritics intact.
 */
export function wrapTextLines(
  text: string,
  maxWidth: number,
  measureWidth: (str: string) => number
): string[] {
  const words = text.trim().split(/[ \t\r\n]+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = '';
  for (const w of words) {
    const test = current ? `${current} ${w}` : w;
    if (measureWidth(test) > maxWidth && current) {
      lines.push(current);
      current = w;
    } else {
      current = test;
    }
  }
  if (current) lines.push(current);
  return lines;
}

/**
 * Pure binary-search typography auto-fit engine guaranteeing the Quranic verse block
 * fits comfortably inside safe vertical and horizontal bounds with generous breathing room.
 */
export function computeAutoFitFontSize(params: {
  text: string;
  maxWidth: number;
  maxHeight: number;
  minFontPx: number;
  maxFontPx: number;
  lineHeightMultiplier: number;
  measureAtSize: (fontPx: number, sample: string) => number;
}): {fontPx: number; lines: string[]; lineHeightPx: number} {
  const {
    text,
    maxWidth,
    maxHeight,
    minFontPx,
    maxFontPx,
    lineHeightMultiplier,
    measureAtSize,
  } = params;

  const clean = text.trim();
  if (!clean) {
    return {
      fontPx: minFontPx,
      lines: [],
      lineHeightPx: Math.round(minFontPx * lineHeightMultiplier),
    };
  }

  let lo = Math.max(18, Math.floor(minFontPx));
  let hi = Math.max(lo, Math.floor(maxFontPx));
  let bestPx = lo;
  let bestLines = wrapTextLines(clean, maxWidth, (s) => measureAtSize(lo, s));

  while (lo <= hi) {
    const mid = Math.floor((lo + hi) / 2);
    const lines = wrapTextLines(clean, maxWidth, (s) => measureAtSize(mid, s));
    const lh = Math.round(mid * lineHeightMultiplier);
    const totalH = lines.length * lh;
    const widestLine = lines.reduce(
      (max, line) => Math.max(max, measureAtSize(mid, line)),
      0
    );
    const fits = totalH <= maxHeight && widestLine <= maxWidth * 1.02;

    if (fits) {
      bestPx = mid;
      bestLines = lines;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }

  // Slight editorial softening for single short lines so they look dignified, never billboard-loud
  if (bestLines.length === 1 && bestPx > Math.round(maxFontPx * 0.94)) {
    bestPx = Math.round(maxFontPx * 0.94);
    bestLines = wrapTextLines(clean, maxWidth, (s) => measureAtSize(bestPx, s));
  }

  return {
    fontPx: bestPx,
    lines: bestLines,
    lineHeightPx: Math.round(bestPx * lineHeightMultiplier),
  };
}

/**
 * Keeps tafsir or translation excerpt brief and editorial with an ellipsis.
 */
export function truncateExcerpt(text: string, maxChars: number = 175): string {
  const clean = text.trim().replace(/\s+/g, ' ');
  if (clean.length <= maxChars) return clean;
  const sliced = clean.slice(0, maxChars);
  const lastSpace = sliced.lastIndexOf(' ');
  return `${(lastSpace > Math.floor(maxChars * 0.48) ? sliced.slice(0, lastSpace) : sliced).trim()}…`;
}

/**
 * Trims wrapped lines cleanly to `maxLines`, adding an editorial ellipsis (`…`) on the final line.
 */
export function clampWrappedLines(lines: string[], maxLines: number): string[] {
  if (maxLines <= 0) return [];
  if (lines.length <= maxLines) return lines;
  const clipped = lines.slice(0, maxLines);
  const last = clipped[maxLines - 1].replace(/[….,;:،]+$/g, '').trim();
  const parts = last.split(/\s+/).filter(Boolean);
  if (parts.length > 1) {
    parts.pop();
    clipped[maxLines - 1] = `${parts.join(' ')}…`;
  } else {
    clipped[maxLines - 1] = `${last}…`;
  }
  return clipped;
}

export interface ShareCardVerticalLayout {
  verseFit: {fontPx: number; lines: string[]; lineHeightPx: number};
  citationGap: number;
  citationBlockH: number;
  dividerBlockH: number;
  tafsirLines: string[];
  tafsirFontPx: number;
  tafsirLH: number;
  tafsirSourceH: number;
  gapBetweenExtras: number;
  transLines: string[];
  transFontPx: number;
  transLH: number;
  transCreditH: number;
  totalStackH: number;
}

/**
 * Pure vertical budget solver ensuring Verse + Citation + Tafsir + Translation
 * fit strictly inside `totalAvailableH` above the permanent Midad footer safe zone
 * across all 4 aspect ratios (`9:16`, `4:5`, `1:1`, `16:9`) without overlap.
 */
export function computeShareCardVerticalLayout(params: {
  aspect: AspectSpec;
  contentWidth: number;
  totalAvailableH: number;
  verseText: string;
  textScale: number;
  tafsirText: string;
  hasTafsirSource: boolean;
  translationText: string;
  hasTranslationCredit: boolean;
  measureQuran: (fontPx: number, sample: string) => number;
  measureUi: (fontPx: number, sample: string) => number;
  measureLatin: (fontPx: number, sample: string) => number;
}): ShareCardVerticalLayout {
  const {
    aspect,
    contentWidth,
    totalAvailableH,
    verseText,
    textScale,
    tafsirText,
    hasTafsirSource,
    translationText,
    hasTranslationCredit,
    measureQuran,
    measureUi,
    measureLatin,
  } = params;

  const citationGap = 16;
  const citationLineH = Math.round(aspect.citationPx * 1.35) + 10;
  const citationBlockH = citationGap + citationLineH;

  const rawTafsir = tafsirText.trim();
  const rawTrans = translationText.trim();
  const hasTafsir = rawTafsir.length > 0;
  const hasTrans = rawTrans.length > 0;
  const hasExtras = hasTafsir || hasTrans;
  const hasBoth = hasTafsir && hasTrans;
  const dividerBlockH = hasExtras ? 74 : 0;

  const baseTafsirCap =
    aspect.id === '9:16' ? (hasBoth ? 210 : 240) : aspect.id === '16:9' ? (hasBoth ? 145 : 175) : hasBoth ? 135 : 165;
  const baseTransCap =
    aspect.id === '9:16' ? (hasBoth ? 220 : 250) : aspect.id === '16:9' ? (hasBoth ? 155 : 185) : hasBoth ? 145 : 175;

  const desiredMaxVersePx = Math.round(
    aspect.baseVerseMaxPx * Math.min(1.22, Math.max(0.8, textScale))
  );

  const extraScales = [1.0, 0.9, 0.82, 0.74, 0.66];
  const charScales = [1.0, 0.9, 0.78, 0.66, 0.56];

  for (let step = 0; step < extraScales.length; step += 1) {
    const eScale = extraScales[step];
    const cScale = charScales[step];
    const tafsirFontPx = Math.max(17, Math.round(aspect.tafsirPx * eScale));
    const tafsirLH = Math.round(tafsirFontPx * 1.64);
    const transFontPx = Math.max(16, Math.round(aspect.translationPx * eScale));
    const transLH = Math.round(transFontPx * 1.52);

    const tafsirExcerpt = hasTafsir ? truncateExcerpt(rawTafsir, Math.round(baseTafsirCap * cScale)) : '';
    const tafsirLines = tafsirExcerpt
      ? wrapTextLines(tafsirExcerpt, contentWidth * 0.94, (s) => measureUi(tafsirFontPx, s))
      : [];
    const tafsirSourceH = tafsirLines.length > 0 && hasTafsirSource ? Math.round(tafsirFontPx * 1.38) : 0;

    const transExcerpt = hasTrans ? truncateExcerpt(rawTrans, Math.round(baseTransCap * cScale)) : '';
    const transLines = transExcerpt
      ? wrapTextLines(transExcerpt, contentWidth * 0.92, (s) => measureLatin(transFontPx, s))
      : [];
    const transCreditH = transLines.length > 0 && hasTranslationCredit ? Math.round(transFontPx * 1.38) : 0;

    const gapBetweenExtras = tafsirLines.length > 0 && transLines.length > 0 ? Math.round(28 * eScale) : 0;
    const extrasTotalH =
      dividerBlockH +
      tafsirLines.length * tafsirLH +
      tafsirSourceH +
      gapBetweenExtras +
      transLines.length * transLH +
      transCreditH;

    const minVerseBudget = aspect.id === '9:16' ? 210 : 160;
    const verseBudgetH = totalAvailableH - citationBlockH - extrasTotalH;
    if (verseBudgetH < minVerseBudget && step < extraScales.length - 1) {
      continue;
    }

    const minVersePx =
      step >= 3 ? Math.max(20, aspect.baseVerseMinPx - 4) : aspect.baseVerseMinPx;
    const verseFit = computeAutoFitFontSize({
      text: verseText,
      maxWidth: contentWidth,
      maxHeight: Math.max(120, verseBudgetH),
      minFontPx: minVersePx,
      maxFontPx: Math.max(minVersePx, desiredMaxVersePx),
      lineHeightMultiplier: aspect.verseLineHeight,
      measureAtSize: measureQuran,
    });

    const verseBlockH = verseFit.lines.length * verseFit.lineHeightPx;
    const totalStackH = verseBlockH + citationBlockH + extrasTotalH;

    if (totalStackH <= totalAvailableH) {
      return {
        verseFit,
        citationGap,
        citationBlockH,
        dividerBlockH,
        tafsirLines,
        tafsirFontPx,
        tafsirLH,
        tafsirSourceH,
        gapBetweenExtras,
        transLines,
        transFontPx,
        transLH,
        transCreditH,
        totalStackH,
      };
    }
  }

  // Final hard floor guarantee: constrain verse first, then slice/clamp extras strictly inside remaining height
  const verseBudgetCap = hasExtras
    ? Math.max(140, Math.round((totalAvailableH - citationBlockH - dividerBlockH) * 0.48))
    : Math.max(140, totalAvailableH - citationBlockH);
  const floorVersePx = Math.max(19, aspect.baseVerseMinPx - 6);
  const verseFit = computeAutoFitFontSize({
    text: verseText,
    maxWidth: contentWidth,
    maxHeight: verseBudgetCap,
    minFontPx: floorVersePx,
    maxFontPx: Math.max(floorVersePx, desiredMaxVersePx),
    lineHeightMultiplier: aspect.verseLineHeight,
    measureAtSize: measureQuran,
  });

  const verseBlockH = verseFit.lines.length * verseFit.lineHeightPx;
  const remainingForExtras = Math.max(0, totalAvailableH - verseBlockH - citationBlockH - dividerBlockH);

  const tafsirFontPx = Math.max(17, Math.round(aspect.tafsirPx * 0.68));
  const tafsirLH = Math.round(tafsirFontPx * 1.62);
  const transFontPx = Math.max(16, Math.round(aspect.translationPx * 0.68));
  const transLH = Math.round(transFontPx * 1.5);

  let tafsirLines = hasTafsir
    ? wrapTextLines(truncateExcerpt(rawTafsir, baseTafsirCap), contentWidth * 0.94, (s) =>
        measureUi(tafsirFontPx, s)
      )
    : [];
  let transLines = hasTrans
    ? wrapTextLines(truncateExcerpt(rawTrans, baseTransCap), contentWidth * 0.92, (s) =>
        measureLatin(transFontPx, s)
      )
    : [];

  let tafsirSourceH = tafsirLines.length > 0 && hasTafsirSource ? Math.round(tafsirFontPx * 1.38) : 0;
  let transCreditH = transLines.length > 0 && hasTranslationCredit ? Math.round(transFontPx * 1.38) : 0;
  let gapBetweenExtras = tafsirLines.length > 0 && transLines.length > 0 ? 18 : 0;

  const usableLinesBudget = Math.max(0, remainingForExtras - tafsirSourceH - transCreditH - gapBetweenExtras);

  if (tafsirLines.length > 0 && transLines.length > 0) {
    const halfBudget = Math.floor(usableLinesBudget / 2);
    const maxTafsirLines = Math.max(1, Math.floor(halfBudget / tafsirLH));
    const maxTransLines = Math.max(1, Math.floor((usableLinesBudget - Math.min(tafsirLines.length, maxTafsirLines) * tafsirLH) / transLH));
    tafsirLines = clampWrappedLines(tafsirLines, maxTafsirLines);
    transLines = clampWrappedLines(transLines, maxTransLines);
  } else if (tafsirLines.length > 0) {
    const maxTafsirLines = Math.max(1, Math.floor(usableLinesBudget / tafsirLH));
    tafsirLines = clampWrappedLines(tafsirLines, maxTafsirLines);
  } else if (transLines.length > 0) {
    const maxTransLines = Math.max(1, Math.floor(usableLinesBudget / transLH));
    transLines = clampWrappedLines(transLines, maxTransLines);
  }

  tafsirSourceH = tafsirLines.length > 0 && hasTafsirSource ? Math.round(tafsirFontPx * 1.38) : 0;
  transCreditH = transLines.length > 0 && hasTranslationCredit ? Math.round(transFontPx * 1.38) : 0;
  gapBetweenExtras = tafsirLines.length > 0 && transLines.length > 0 ? 18 : 0;

  const totalStackH =
    verseBlockH +
    citationBlockH +
    (tafsirLines.length > 0 || transLines.length > 0 ? dividerBlockH : 0) +
    tafsirLines.length * tafsirLH +
    tafsirSourceH +
    gapBetweenExtras +
    transLines.length * transLH +
    transCreditH;

  return {
    verseFit,
    citationGap,
    citationBlockH,
    dividerBlockH: tafsirLines.length > 0 || transLines.length > 0 ? dividerBlockH : 0,
    tafsirLines,
    tafsirFontPx,
    tafsirLH,
    tafsirSourceH,
    gapBetweenExtras,
    transLines,
    transFontPx,
    transLH,
    transCreditH,
    totalStackH,
  };
}

/**
 * Builds clean lowercase ASCII slug for PNG export filenames, e.g. `midad-al-baqarah-255-story.png`.
 */
export function buildShareFilename(
  surahNameSimple: string,
  firstAyah: number,
  lastAyah: number,
  aspectRatio: ShareAspectRatio
): string {
  const slug = surahNameSimple
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'surah';
  const rangePart = firstAyah === lastAyah ? String(firstAyah) : `${firstAyah}-${lastAyah}`;
  const suffix = getAspectSpec(aspectRatio).fileSuffix;
  return `midad-${slug}-${rangePart}-${suffix}.png`;
}

/**
 * Formats an editorial Arabic citation like `سورة البقرة  •  الآية ٢٥٥`.
 */
export function formatArabicCitation(
  surahNameAr: string,
  firstAyahFormatted: string,
  lastAyahFormatted: string,
  isRange: boolean
): string {
  if (isRange && firstAyahFormatted !== lastAyahFormatted) {
    return `سورة ${surahNameAr}  •  الآيات ${firstAyahFormatted}–${lastAyahFormatted}`;
  }
  return `سورة ${surahNameAr}  •  الآية ${firstAyahFormatted}`;
}

export function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}
