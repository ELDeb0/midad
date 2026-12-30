export interface SharePayloadInput {
  ayahTexts: readonly string[];
  surahNameAr: string;
  firstAyahNumber: number;
  lastAyahNumber: number;
  includeTafsir?: boolean;
  tafsirText?: string;
  tafsirSource?: string;
  includeTranslation?: boolean;
  translationText?: string;
  translationSource?: string;
  stripTashkeel?: boolean;
}

/**
 * Strips Quranic tashkeel / combining diacritics cleanly for limited plain-text editors
 * while preserving Arabic letters and spaces intact.
 */
export function stripTashkeelPreservingArabic(text: string): string {
  return text
    .replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED]/g, '')
    .replace(/ٱ/g, 'ا')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Formats WhatsApp / Telegram / Notes safe Unicode Quran share payload:
 * ﴿ٱللَّهُ لَآ إِلَٰهَ إِلَّا هُوَ ٱلْحَىُّ ٱلْقَيُّومُ﴾ [البقرة: 255]
 */
export function buildSharePayload(input: SharePayloadInput): string {
  const joined = input.ayahTexts.map((t) => t.trim()).filter(Boolean).join(' ');
  const body = input.stripTashkeel ? stripTashkeelPreservingArabic(joined) : joined;
  const citationRange =
    input.firstAyahNumber === input.lastAyahNumber
      ? `${input.firstAyahNumber}`
      : `${input.firstAyahNumber}–${input.lastAyahNumber}`;

  const lines: string[] = [`﴿${body}﴾ [${input.surahNameAr}: ${citationRange}]`];

  if (input.includeTafsir && input.tafsirText?.trim()) {
    lines.push('');
    lines.push(input.tafsirText.trim());
    if (input.tafsirSource?.trim()) {
      lines.push(`— ${input.tafsirSource.trim()}`);
    }
  }

  if (input.includeTranslation && input.translationText?.trim()) {
    lines.push('');
    lines.push(input.translationText.trim());
    if (input.translationSource?.trim()) {
      lines.push(`— ${input.translationSource.trim()}`);
    }
  }

  return lines.join('\n');
}
