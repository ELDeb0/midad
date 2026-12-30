import React from 'react';
import {
  splitAyahForMask,
  type PeekMaskMode,
  type PeekMaskStyle,
} from '../utils/hifzLogic';

interface PeekMaskedTextProps {
  ayahKey: string;
  textUthmani: string;
  mode: PeekMaskMode;
  style: PeekMaskStyle;
  revealedTokens: Set<string>;
  onRevealToken: (ayahKey: string, tokenIndex: number) => void;
}

/**
 * Renders Uthmanic text softly veiled for Peek-to-Recite testing right inside the Mushaf.
 * Single tap reveals one word cleanly (or the full masked ayah if double-tapped / selected)
 * without disturbing page flow or visual memorization landmarks (خريطة الحفظ البصرية).
 */
export const PeekMaskedText: React.FC<PeekMaskedTextProps> = ({
  ayahKey,
  textUthmani,
  mode,
  style,
  revealedTokens,
  onRevealToken,
}) => {
  const tokens = splitAyahForMask(textUthmani, mode);

  return (
    <>
      {tokens.map((tok, i) => {
        const tokenKey = `${ayahKey}:${tok.index}`;
        const isRevealed = revealedTokens.has(tokenKey);
        const veiled = tok.shouldMask && !isRevealed;

        if (!veiled) {
          return (
            <span key={tokenKey}>
              {tok.text}
              {i < tokens.length - 1 ? ' ' : ''}
            </span>
          );
        }

        return (
          <React.Fragment key={tokenKey}>
            <span
              role="button"
              tabIndex={0}
              aria-label="اضغط لإظهار الكلمة"
              onClick={(e) => {
                e.stopPropagation();
                onRevealToken(ayahKey, tok.index);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  e.stopPropagation();
                  onRevealToken(ayahKey, tok.index);
                }
              }}
              className={
                style === 'dots'
                  ? 'inline-block text-transparent select-none border-b border-dotted border-[var(--midad-accent)]/60 rounded-[2px] px-1 cursor-pointer hover:border-[var(--midad-accent)] transition-colors'
                  : 'inline-block blur-[6px] opacity-35 hover:opacity-55 select-none rounded-[2px] cursor-pointer transition-[filter,opacity] duration-200'
              }
            >
              {tok.text}
            </span>
            {i < tokens.length - 1 ? ' ' : ''}
          </React.Fragment>
        );
      })}
    </>
  );
};
