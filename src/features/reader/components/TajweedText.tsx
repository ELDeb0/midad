import React, {useMemo} from 'react';
import type {TajweedMode} from '../../../types';
import {TAJWEED_RULES, segmentTajweedText} from '../utils/tajweed';

interface TajweedTextProps {
  text: string;
  mode: TajweedMode;
}

const COLOR_CLASS_MAP = Object.fromEntries(
  TAJWEED_RULES.map((r) => [r.id, r.colorClass])
) as Record<string, string>;

const COLORBLIND_CLASS_MAP = Object.fromEntries(
  TAJWEED_RULES.map((r) => [r.id, r.colorblindClass])
) as Record<string, string>;

/**
 * Renders exact unmodified Uthmani Quran text.
 * When Tajweed mode is enabled, segments rules using theme-tuned soft pigments
 * or colorblind-safe distinct underline patterns.
 */
export const TajweedText: React.FC<TajweedTextProps> = ({text, mode}) => {
  const segments = useMemo(() => {
    if (mode === 'off') return null;
    return segmentTajweedText(text);
  }, [text, mode]);

  if (!segments) {
    return <>{text}</>;
  }

  const classMap = mode === 'colorblind' ? COLORBLIND_CLASS_MAP : COLOR_CLASS_MAP;

  return (
    <>
      {segments.map((seg, idx) => {
        if (seg.rule === 'plain') {
          return <React.Fragment key={idx}>{seg.text}</React.Fragment>;
        }
        return (
          <span key={idx} className={classMap[seg.rule]}>
            {seg.text}
          </span>
        );
      })}
    </>
  );
};
