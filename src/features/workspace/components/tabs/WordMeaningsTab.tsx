import React, {useMemo, useState} from 'react';
import {Search} from 'lucide-react';
import type {AyahRecord, WordMeaningRecord} from '../../../../types';
import {normalizeArabicForSearch} from '../../../../utils';

interface WordMeaningsTabProps {
  ayah: AyahRecord;
  wordMeanings: WordMeaningRecord[];
  onSearchRoot: (query: string) => void;
}

/**
 * Interactive Word-by-Word tab ("المعاني"):
 * Tap ANY word in the Uthmanic ayah text to inspect its contextual meaning,
 * root letters, morphological hint, and jump to every cached occurrence of that root.
 */
export const WordMeaningsTab: React.FC<WordMeaningsTabProps> = ({
  ayah,
  wordMeanings,
  onSearchRoot,
}) => {
  const words = useMemo(() => {
    const raw = ayah.textUthmani
      .split(/\s+/)
      .filter((tok) => tok && !/^[ۚۖۗۙۛۜ۞۩۝]+$/.test(tok));
    return raw;
  }, [ayah.textUthmani]);

  const meaningByPosition = useMemo(() => {
    const map = new Map<number, WordMeaningRecord>();
    for (const m of wordMeanings) {
      map.set(m.position, m);
    }
    return map;
  }, [wordMeanings]);

  const meaningByNormalized = useMemo(() => {
    const map = new Map<string, WordMeaningRecord>();
    for (const m of wordMeanings) {
      map.set(normalizeArabicForSearch(m.wordUthmani), m);
    }
    return map;
  }, [wordMeanings]);

  const [selectedIdx, setSelectedIdx] = useState<number>(() => {
    if (wordMeanings.length > 0) {
      const idx = words.findIndex(
        (w, i) =>
          meaningByPosition.has(i + 1) ||
          meaningByNormalized.has(normalizeArabicForSearch(w))
      );
      return idx >= 0 ? idx : 0;
    }
    return 0;
  });

  const activeWord = words[selectedIdx] ?? words[0] ?? '';
  const activeMeaning =
    meaningByPosition.get(selectedIdx + 1) ??
    meaningByNormalized.get(normalizeArabicForSearch(activeWord)) ??
    null;

  const rootQuery = activeMeaning?.root
    ? activeMeaning.root.replace(/\s+/g, '')
    : normalizeArabicForSearch(activeWord);

  return (
    <div className="space-y-5">
      <p className="text-xs text-ink-muted leading-relaxed">
        انقر على أي كلمة من الآية لعرض معناها السياقي وجذرها اللغوي:
      </p>

      {/* Nicely spaced interactive Uthmanic words */}
      <div className="flex flex-wrap gap-2 justify-start p-4 rounded-lg bg-canvas border border-hairline">
        {words.map((word, idx) => {
          const isSelected = idx === selectedIdx;
          const hasRichMeaning =
            meaningByPosition.has(idx + 1) ||
            meaningByNormalized.has(normalizeArabicForSearch(word));

          return (
            <button
              key={`${ayah.ayahKey}-w-${idx}`}
              type="button"
              onClick={() => setSelectedIdx(idx)}
              aria-pressed={isSelected}
              className={`font-quran text-xl px-2.5 py-1.5 rounded-md border transition-colors cursor-pointer leading-[1.9] ${
                isSelected
                  ? 'border-[var(--midad-accent)] bg-accent-soft text-accent'
                  : hasRichMeaning
                    ? 'border-hairline-strong bg-sheet text-ink hover:border-[var(--midad-accent)]'
                    : 'border-transparent text-ink-secondary hover:bg-[var(--midad-hover)] hover:text-ink'
              }`}
            >
              {word}
            </button>
          );
        })}
      </div>

      {/* Whisper-quiet selected word card */}
      <div className="p-4 rounded-lg bg-canvas border border-hairline space-y-3">
        <div className="flex items-baseline justify-between gap-3">
          <span className="font-quran text-2xl text-ink">{activeWord}</span>
          {activeMeaning?.root && (
            <span className="text-xs text-accent font-medium">
              الجذر: {activeMeaning.root}
            </span>
          )}
        </div>

        {activeMeaning ? (
          <div className="space-y-2">
            <p className="text-sm text-ink leading-relaxed">{activeMeaning.meaningAr}</p>
            {activeMeaning.meaningEn && (
              <p dir="ltr" className="bidi-ltr font-translation text-xs italic text-ink-muted text-left">
                {activeMeaning.meaningEn}
              </p>
            )}
            {activeMeaning.morphHintAr && (
              <p className="text-xs text-ink-muted pt-1 border-t border-hairline">
                إشارة صرفية ونحوية: {activeMeaning.morphHintAr}
              </p>
            )}
          </div>
        ) : (
          <p className="text-xs text-ink-muted leading-relaxed">
            لا يتوفر تفصيل مفرداتي مخزّن محلياً لهذه الكلمة بعد، ويمكنك البحث عن مواضعها في النص القرآني المحفوظ على جهازك.
          </p>
        )}

        <button
          type="button"
          onClick={() => onSearchRoot(rootQuery)}
          className="inline-flex items-center gap-2 px-3.5 min-h-[38px] text-xs font-medium rounded-md border border-hairline-strong text-ink hover:bg-[var(--midad-hover)] transition-colors cursor-pointer"
        >
          <Search size={13} strokeWidth={1.5} />
          <span>ابحث عن كل مواضع هذا الجذر</span>
        </button>
      </div>
    </div>
  );
};
