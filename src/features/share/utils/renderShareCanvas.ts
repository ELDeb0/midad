import {
  computeShareCardVerticalLayout,
  getAspectSpec,
  getTemplateSpec,
  hexToRgba,
  type ShareAspectRatio,
  type ShareTemplateId,
  type ShareTextAlign,
} from './cardTemplates';

export interface RenderShareCardOptions {
  verseText: string;
  citationText: string;
  templateId: ShareTemplateId;
  aspectRatio: ShareAspectRatio;
  textAlign: ShareTextAlign;
  textScale: number; // 0.8..1.25 user nudge layered inside auto-fit bounds
  showTranslation: boolean;
  translationText?: string;
  translationCredit?: string;
  showTafsir: boolean;
  tafsirText?: string;
  tafsirSourceName?: string;
}

const QURAN_FONT_STACK = '"Amiri Quran", "KFGQPC Uthmanic Script HAFS", "Amiri", serif';
const UI_FONT_STACK = '"IBM Plex Sans Arabic", system-ui, sans-serif';
const LATIN_FONT_STACK = '"Lora", Georgia, serif';

let fontsPreloadedOnce = false;

/**
 * Guarantees Arabic Quranic, Arabic UI, and Latin editorial webfonts are loaded before Canvas drawing
 * so diacritics and tashkeel never fall back to broken system glyphs on PNG export.
 */
async function ensureShareFontsLoaded(): Promise<void> {
  if (typeof document === 'undefined' || !document.fonts) return;
  try {
    if (!fontsPreloadedOnce) {
      await Promise.allSettled([
        document.fonts.load('400 56px "Amiri Quran"'),
        document.fonts.load('400 28px "IBM Plex Sans Arabic"'),
        document.fonts.load('500 28px "IBM Plex Sans Arabic"'),
        document.fonts.load('600 28px "IBM Plex Sans Arabic"'),
        document.fonts.load('400 24px "Lora"'),
        document.fonts.load('italic 400 28px "Lora"'),
      ]);
      fontsPreloadedOnce = true;
    }
    await document.fonts.ready;
  } catch {
    // Gracefully proceed if fonts API rejects in restricted sandboxes
  }
}

/**
 * Draws the subtle geometric Midad nib + open book + brass ink drop emblem
 * matching `<MidadLogoMark />` vector geometry.
 */
function drawMidadEmblem(
  ctx: CanvasRenderingContext2D,
  centerX: number,
  centerY: number,
  size: number,
  inkHex: string,
  accentHex: string,
  alpha: number
): void {
  const s = size / 40;
  ctx.save();
  ctx.translate(centerX - size / 2, centerY - size / 2);
  ctx.scale(s, s);
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = inkHex;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Symmetrical open-book leaves
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(20, 31.8);
  ctx.bezierCurveTo(16.6, 29.4, 11.4, 28.9, 7.2, 30.2);
  ctx.lineTo(7.2, 25.2);
  ctx.bezierCurveTo(11.4, 23.9, 16.6, 24.4, 20, 26.8);
  ctx.bezierCurveTo(23.4, 24.4, 28.6, 23.9, 32.8, 25.2);
  ctx.lineTo(32.8, 30.2);
  ctx.bezierCurveTo(28.6, 28.9, 23.4, 29.4, 20, 31.8);
  ctx.closePath();
  ctx.stroke();

  // Spine crease
  ctx.beginPath();
  ctx.moveTo(20, 26.8);
  ctx.lineTo(20, 31.8);
  ctx.stroke();

  // Geometric reed-pen nib
  ctx.beginPath();
  ctx.moveTo(20, 11.2);
  ctx.lineTo(24.2, 19.6);
  ctx.lineTo(20, 26.4);
  ctx.lineTo(15.8, 19.6);
  ctx.closePath();
  ctx.stroke();

  // Nib slit
  ctx.lineWidth = 1.25;
  ctx.beginPath();
  ctx.moveTo(20, 11.6);
  ctx.lineTo(20, 20.6);
  ctx.stroke();

  // Brass ink drop (مِداد)
  ctx.fillStyle = accentHex;
  ctx.beginPath();
  ctx.arc(20, 6.8, 2.2, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

/**
 * Draws a Mamluk-inspired geometric hairline divider with a centered diamond rosette.
 */
function drawMamlukDivider(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  totalWidth: number,
  accentHex: string,
  lineAlpha: number
): void {
  const half = totalWidth / 2;
  const gap = 16;
  ctx.save();
  ctx.strokeStyle = hexToRgba(accentHex, lineAlpha);
  ctx.lineWidth = 1.5;

  // Left & right hairline arms
  ctx.beginPath();
  ctx.moveTo(cx - half, cy);
  ctx.lineTo(cx - gap, cy);
  ctx.moveTo(cx + gap, cy);
  ctx.lineTo(cx + half, cy);
  ctx.stroke();

  // Outer faint diamond ticks
  ctx.strokeStyle = hexToRgba(accentHex, Math.min(1, lineAlpha + 0.16));
  ctx.lineWidth = 1.25;
  ctx.beginPath();
  ctx.moveTo(cx - gap - 6, cy - 3);
  ctx.lineTo(cx - gap, cy);
  ctx.lineTo(cx - gap - 6, cy + 3);
  ctx.moveTo(cx + gap + 6, cy - 3);
  ctx.lineTo(cx + gap, cy);
  ctx.lineTo(cx + gap + 6, cy + 3);
  ctx.stroke();

  // Center rosette diamond
  const d = 7;
  ctx.beginPath();
  ctx.moveTo(cx, cy - d);
  ctx.lineTo(cx + d, cy);
  ctx.lineTo(cx, cy + d);
  ctx.lineTo(cx - d, cy);
  ctx.closePath();
  ctx.stroke();

  // Subtle brass dot core
  ctx.fillStyle = hexToRgba(accentHex, Math.min(1, lineAlpha + 0.25));
  ctx.beginPath();
  ctx.arc(cx, cy, 2, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

/**
 * Draws a single RTL line either centered or cleanly word-justified across `targetWidth`.
 */
function drawRtlVerseLine(
  ctx: CanvasRenderingContext2D,
  line: string,
  centerX: number,
  baselineY: number,
  rightEdgeX: number,
  targetWidth: number,
  mode: 'center' | 'justify'
): void {
  if (mode === 'center') {
    ctx.direction = 'rtl';
    ctx.textAlign = 'center';
    ctx.fillText(line, centerX, baselineY);
    return;
  }

  const words = line.trim().split(/[ \t\r\n]+/).filter(Boolean);
  if (words.length <= 1) {
    ctx.direction = 'rtl';
    ctx.textAlign = 'center';
    ctx.fillText(line, centerX, baselineY);
    return;
  }

  const wordWidths = words.map((w) => ctx.measureText(w).width);
  const sumWidths = wordWidths.reduce((acc, v) => acc + v, 0);
  const remaining = targetWidth - sumWidths;
  const maxGap = remaining / (words.length - 1);

  // Guard against awkward over-stretched rivers on sparse lines
  if (remaining <= 0 || maxGap > 64) {
    ctx.direction = 'rtl';
    ctx.textAlign = 'center';
    ctx.fillText(line, centerX, baselineY);
    return;
  }

  ctx.direction = 'rtl';
  ctx.textAlign = 'right';
  let x = rightEdgeX;
  for (let i = 0; i < words.length; i += 1) {
    ctx.fillText(words[i], x, baselineY);
    x -= wordWidths[i] + maxGap;
  }
}

/**
 * Draws delicate archival double hairline border with corner square joints.
 */
function drawManuscriptFrame(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  pad: number,
  accentHex: string,
  outerAlpha: number,
  innerAlpha: number,
  minimal: boolean
): void {
  ctx.save();
  ctx.strokeStyle = hexToRgba(accentHex, outerAlpha);
  ctx.lineWidth = minimal ? 1 : 1.75;
  ctx.strokeRect(pad, pad, W - pad * 2, H - pad * 2);

  if (minimal || innerAlpha <= 0) {
    ctx.restore();
    return;
  }

  const innerOffset = 12;
  const ip = pad + innerOffset;
  ctx.strokeStyle = hexToRgba(accentHex, innerAlpha);
  ctx.lineWidth = 1;
  ctx.strokeRect(ip, ip, W - ip * 2, H - ip * 2);

  // Refined corner manuscript squares at the intersection of outer & inner frames
  ctx.strokeStyle = hexToRgba(accentHex, Math.min(1, outerAlpha + 0.16));
  ctx.lineWidth = 1.5;
  const corners: [number, number][] = [
    [pad, pad],
    [W - ip, pad],
    [pad, H - ip],
    [W - ip, H - ip],
  ];
  for (const [cx, cy] of corners) {
    ctx.strokeRect(cx, cy, innerOffset, innerOffset);
  }

  // Subtle brass corner accent ticks extending along the outer perimeter
  const tick = 34;
  ctx.beginPath();
  // top-left
  ctx.moveTo(pad, pad + tick);
  ctx.lineTo(pad, pad);
  ctx.lineTo(pad + tick, pad);
  // top-right
  ctx.moveTo(W - pad - tick, pad);
  ctx.lineTo(W - pad, pad);
  ctx.lineTo(W - pad, pad + tick);
  // bottom-left
  ctx.moveTo(pad, H - pad - tick);
  ctx.lineTo(pad, H - pad);
  ctx.lineTo(pad + tick, H - pad);
  // bottom-right
  ctx.moveTo(W - pad - tick, H - pad);
  ctx.lineTo(W - pad, H - pad);
  ctx.lineTo(W - pad, H - pad - tick);
  ctx.stroke();

  ctx.restore();
}

/**
 * Renders a museum-grade Arabic editorial Share Card at exact native pixel dimensions:
 * - 9:16  => 1080 × 1920
 * - 4:5   => 1080 × 1350
 * - 1:1   => 1080 × 1080
 * - 16:9  => 1920 × 1080
 */
export async function renderShareCardToCanvas(
  canvas: HTMLCanvasElement,
  options: RenderShareCardOptions
): Promise<void> {
  await ensureShareFontsLoaded();

  const aspect = getAspectSpec(options.aspectRatio);
  const tpl = getTemplateSpec(options.templateId);
  const W = aspect.width;
  const H = aspect.height;

  canvas.width = W;
  canvas.height = H;

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.save();

  // 1. Background canvas fill
  ctx.fillStyle = tpl.backgroundHex;
  ctx.fillRect(0, 0, W, H);

  // 2. Soft archival vignette radiating from the reading center
  if (tpl.vignetteAlpha > 0) {
    const grad = ctx.createRadialGradient(
      W / 2,
      H * 0.46,
      Math.min(W, H) * 0.12,
      W / 2,
      H / 2,
      Math.max(W, H) * 0.72
    );
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(1, `rgba(0,0,0,${tpl.vignetteAlpha})`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);
  }

  // 3. Deterministic baked archival paper grain
  if (tpl.grainDensity > 0 && tpl.grainAlpha > 0) {
    ctx.fillStyle = hexToRgba(tpl.grainHex, tpl.grainAlpha);
    let seed = 202607;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let i = 0; i < tpl.grainDensity; i += 1) {
      const gx = rand() * W;
      const gy = rand() * H;
      const r = rand() > 0.75 ? 1.6 : 1.0;
      ctx.fillRect(gx, gy, r, r);
    }
  }

  // 4. Double hairline editorial manuscript frame
  const pad = tpl.minimalWhitespace
    ? Math.round(Math.min(W, H) * 0.072)
    : Math.round(Math.min(W, H) * 0.054);
  drawManuscriptFrame(
    ctx,
    W,
    H,
    pad,
    tpl.borderHex,
    tpl.borderAlpha,
    tpl.innerBorderAlpha,
    tpl.minimalWhitespace
  );

  // 5. Reserved footer safe zone for the permanently fixed Midad logo & wordmark
  const sideInset = tpl.minimalWhitespace ? Math.round(W * 0.115) : Math.round(W * 0.09);
  const contentWidth = W - pad * 2 - sideInset * 2;
  const topSafeY = pad + Math.round(H * (tpl.minimalWhitespace ? 0.075 : 0.1));
  const brandY = H - pad - Math.round(H * 0.044);
  const footerSafeTopY = brandY - Math.round(H * 0.058);
  const totalAvailableH = Math.max(240, footerSafeTopY - topSafeY);

  // 6. Quiet header ornament centered near top frame
  if (!tpl.minimalWhitespace) {
    drawMamlukDivider(
      ctx,
      W / 2,
      pad + Math.round(H * 0.054),
      Math.min(240, contentWidth * 0.34),
      tpl.accentHex,
      0.5
    );
  }

  // 7. Compute non-overlapping sequential layout across Verse, Tafsir (RTL), and Translation (LTR)
  const ornamentWrappedVerse = `﴿\u00A0${options.verseText.trim()}\u00A0﴾`;
  const layout = computeShareCardVerticalLayout({
    aspect,
    contentWidth,
    totalAvailableH,
    verseText: ornamentWrappedVerse,
    textScale: options.textScale,
    tafsirText: options.showTafsir ? (options.tafsirText ?? '') : '',
    hasTafsirSource: Boolean(options.tafsirSourceName),
    translationText: options.showTranslation ? (options.translationText ?? '') : '',
    hasTranslationCredit: Boolean(options.translationCredit),
    measureQuran: (px, sample) => {
      ctx.font = `400 ${px}px ${QURAN_FONT_STACK}`;
      return ctx.measureText(sample).width;
    },
    measureUi: (px, sample) => {
      ctx.direction = 'rtl';
      ctx.font = `400 ${px}px ${UI_FONT_STACK}`;
      return ctx.measureText(sample).width;
    },
    measureLatin: (px, sample) => {
      ctx.direction = 'ltr';
      ctx.font = `italic 400 ${px}px ${LATIN_FONT_STACK}`;
      return ctx.measureText(sample).width;
    },
  });

  // Vertically center the stack strictly inside `[topSafeY, footerSafeTopY]`
  let cursorY =
    topSafeY +
    Math.max(0, (totalAvailableH - layout.totalStackH) / 2) +
    layout.verseFit.fontPx * 0.82;

  // 8. Draw Quranic Verse with crisp Uthmanic diacritics and optional justify
  const centerX = W / 2;
  const rightEdgeX = W / 2 + contentWidth / 2;
  ctx.fillStyle = tpl.inkHex;
  ctx.font = `400 ${layout.verseFit.fontPx}px ${QURAN_FONT_STACK}`;
  ctx.textBaseline = 'alphabetic';

  for (let i = 0; i < layout.verseFit.lines.length; i += 1) {
    const isLast = i === layout.verseFit.lines.length - 1;
    const lineMode: 'center' | 'justify' =
      options.textAlign === 'justify' && !isLast && layout.verseFit.lines.length > 1
        ? 'justify'
        : 'center';
    drawRtlVerseLine(
      ctx,
      layout.verseFit.lines[i],
      centerX,
      cursorY,
      rightEdgeX,
      contentWidth,
      lineMode
    );
    cursorY += layout.verseFit.lineHeightPx;
  }

  // 9. Draw Arabic Citation right beneath verse (`سورة البقرة  •  الآية ٢٥٥`)
  cursorY += layout.citationGap;
  ctx.direction = 'rtl';
  ctx.textAlign = 'center';
  ctx.fillStyle = tpl.accentHex;
  ctx.font = `500 ${aspect.citationPx}px ${UI_FONT_STACK}`;
  ctx.fillText(options.citationText, centerX, cursorY);
  cursorY += layout.citationBlockH - layout.citationGap;

  // 10. Optional Mamluk divider + Brief Tafsir (RTL) + English Translation (LTR) — strictly independent & non-exclusive
  const hasExtras = layout.tafsirLines.length > 0 || layout.transLines.length > 0;
  if (hasExtras) {
    drawMamlukDivider(
      ctx,
      centerX,
      cursorY + 28,
      Math.min(220, contentWidth * 0.3),
      tpl.accentHex,
      tpl.minimalWhitespace ? 0.25 : 0.45
    );
    cursorY += layout.dividerBlockH;

    if (layout.tafsirLines.length > 0) {
      ctx.direction = 'rtl';
      ctx.textAlign = 'center';
      ctx.fillStyle = tpl.secondaryInkHex;
      ctx.font = `400 ${layout.tafsirFontPx}px ${UI_FONT_STACK}`;
      for (const line of layout.tafsirLines) {
        ctx.fillText(line, centerX, cursorY);
        cursorY += layout.tafsirLH;
      }
      if (options.tafsirSourceName && layout.tafsirSourceH > 0) {
        ctx.fillStyle = hexToRgba(tpl.accentHex, 0.82);
        ctx.font = `500 ${Math.max(15, layout.tafsirFontPx - 6)}px ${UI_FONT_STACK}`;
        ctx.fillText(`— ${options.tafsirSourceName}`, centerX, cursorY - 2);
        cursorY += layout.tafsirSourceH;
      }
      if (layout.transLines.length > 0 && layout.gapBetweenExtras > 0) {
        // Subtle editorial hairline rule between Arabic Tafsir and English Translation
        const ruleW = Math.min(110, contentWidth * 0.16);
        const ruleY = cursorY + layout.gapBetweenExtras * 0.22;
        ctx.save();
        ctx.strokeStyle = hexToRgba(tpl.accentHex, 0.28);
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(centerX - ruleW / 2, ruleY);
        ctx.lineTo(centerX + ruleW / 2, ruleY);
        ctx.stroke();
        ctx.restore();
        cursorY += layout.gapBetweenExtras;
      }
    }

    if (layout.transLines.length > 0) {
      ctx.direction = 'ltr';
      ctx.textAlign = 'center';
      ctx.fillStyle = tpl.secondaryInkHex;
      ctx.font = `italic 400 ${layout.transFontPx}px ${LATIN_FONT_STACK}`;
      for (const line of layout.transLines) {
        ctx.fillText(line, centerX, cursorY);
        cursorY += layout.transLH;
      }
      if (options.translationCredit && layout.transCreditH > 0) {
        ctx.fillStyle = hexToRgba(tpl.secondaryInkHex, 0.74);
        ctx.font = `400 ${Math.max(14, layout.transFontPx - 7)}px ${LATIN_FONT_STACK}`;
        ctx.fillText(`— ${options.translationCredit}`, centerX, cursorY - 2);
      }
    }
  }

  // 11. Permanently fixed Midad emblem + wordmark anchored in reserved bottom footer safe zone
  const emblemSize = aspect.id === '9:16' ? 36 : 30;
  const labelPx = aspect.id === '9:16' ? 24 : 21;

  ctx.direction = 'rtl';
  ctx.font = `600 ${labelPx}px ${UI_FONT_STACK}`;
  const labelW = ctx.measureText('مِداد').width;
  const gap = 10;
  const totalBrandW = emblemSize + gap + labelW;
  const startX = W / 2 + totalBrandW / 2;

  drawMidadEmblem(
    ctx,
    startX - emblemSize / 2,
    brandY - Math.round(labelPx * 0.25),
    emblemSize,
    tpl.inkHex,
    tpl.accentHex,
    0.84
  );

  ctx.textAlign = 'right';
  ctx.fillStyle = hexToRgba(tpl.inkHex, 0.8);
  ctx.fillText('مِداد', startX - emblemSize - gap, brandY + 2);

  ctx.restore();
}

function dataUrlToBlob(dataUrl: string): Blob | null {
  try {
    const parts = dataUrl.split(',');
    if (parts.length < 2) return null;
    const mimeMatch = parts[0].match(/:(.*?);/);
    const mime = mimeMatch?.[1] ?? 'image/png';
    const binary = atob(parts[1]);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new Blob([bytes], {type: mime});
  } catch {
    return null;
  }
}

export function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob | null> {
  if (!canvas || canvas.width <= 0 || canvas.height <= 0) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      canvas.toBlob(
        (blob) => {
          if (blob) {
            resolve(blob);
            return;
          }
          try {
            resolve(dataUrlToBlob(canvas.toDataURL('image/png', 1)));
          } catch {
            resolve(null);
          }
        },
        'image/png',
        1
      );
    } catch {
      try {
        resolve(dataUrlToBlob(canvas.toDataURL('image/png', 1)));
      } catch {
        resolve(null);
      }
    }
  });
}
