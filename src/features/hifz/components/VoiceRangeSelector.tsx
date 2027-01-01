import React, {useEffect, useState} from 'react';
import {ChevronDown} from 'lucide-react';
import {SURAH_CATALOG, getSurahMeta} from '../../../data/surahCatalog';
import {formatMushafNumber} from '../../../utils';
import type {HifzRangeKind} from '../utils/voiceHifzPrefs';

function normalizeDigits(raw: string): string {
  return raw.replace(/[٠-٩]/g, (ch) => String(ch.charCodeAt(0) - 0x0660));
}

interface VoiceRangeSelectorProps {
  rangeKind: HifzRangeKind;
  surahNumber: number;
  fromAyah: number;
  toAyah: number;
  pageNumber: number;
  useArabicIndic: boolean;
  disabled?: boolean;
  onChange: (patch: {
    rangeKind?: HifzRangeKind;
    surahNumber?: number;
    fromAyah?: number;
    toAyah?: number;
    pageNumber?: number;
  }) => void;
}

/**
 * Calm, accessible Quranic range selector shared by Echo Mode & Blank-Page Reveal Mode.
 * Supports: single ayah | custom surah:ayah range | full Madani page (1–604).
 */
export const VoiceRangeSelector: React.FC<VoiceRangeSelectorProps> = ({
  rangeKind,
  surahNumber,
  fromAyah,
  toAyah,
  pageNumber,
  useArabicIndic,
  disabled = false,
  onChange,
}) => {
  const meta = getSurahMeta(surahNumber);
  const maxAyah = meta?.ayahCount ?? 1;

  const [pageDraft, setPageDraft] = useState(String(pageNumber));
  const [fromDraft, setFromDraft] = useState(String(fromAyah));
  const [toDraft, setToDraft] = useState(String(toAyah));

  useEffect(() => {
    setPageDraft(String(pageNumber));
  }, [pageNumber]);

  useEffect(() => {
    setFromDraft(String(fromAyah));
  }, [fromAyah]);

  useEffect(() => {
    setToDraft(String(toAyah));
  }, [toAyah]);

  const commitPage = (raw: string) => {
    const cleaned = normalizeDigits(raw).replace(/[^\d]/g, '');
    const n = Number(cleaned);
    const clamped = Number.isFinite(n) && n >= 1 ? Math.min(604, Math.floor(n)) : pageNumber;
    setPageDraft(String(clamped));
    if (clamped !== pageNumber) onChange({pageNumber: clamped});
  };

  const commitFrom = (raw: string) => {
    const cleaned = normalizeDigits(raw).replace(/[^\d]/g, '');
    const n = Number(cleaned);
    const clamped = Number.isFinite(n) && n >= 1 ? Math.min(maxAyah, Math.floor(n)) : fromAyah;
    setFromDraft(String(clamped));
    onChange({
      fromAyah: clamped,
      ...(rangeKind === 'single' ? {toAyah: clamped} : clamped > toAyah ? {toAyah: clamped} : {}),
    });
  };

  const commitTo = (raw: string) => {
    const cleaned = normalizeDigits(raw).replace(/[^\d]/g, '');
    const n = Number(cleaned);
    const clamped =
      Number.isFinite(n) && n >= 1
        ? Math.max(fromAyah, Math.min(maxAyah, Math.floor(n)))
        : Math.max(fromAyah, toAyah);
    setToDraft(String(clamped));
    onChange({toAyah: clamped});
  };

  return (
    <div className="rounded-2xl border border-hairline bg-sheet p-3.5 space-y-2.5">
      <div
        role="radiogroup"
        aria-label="نوع النطاق"
        className="grid grid-cols-3 gap-1.5 rounded-xl border border-hairline bg-canvas p-1"
      >
        {(
          [
            ['single', 'آية واحدة'],
            ['custom', 'نطاق مخصص'],
            ['page', 'صفحة كاملة'],
          ] as const
        ).map(([val, label]) => {
          const active = rangeKind === val;
          return (
            <button
              key={val}
              type="button"
              role="radio"
              aria-checked={active}
              disabled={disabled}
              onClick={() => {
                if (
                  val === 'custom' &&
                  rangeKind === 'single' &&
                  toAyah === fromAyah &&
                  maxAyah > fromAyah
                ) {
                  onChange({rangeKind: val, toAyah: maxAyah});
                } else {
                  onChange({rangeKind: val});
                }
              }}
              className={`min-h-[44px] rounded-lg text-xs font-medium transition-colors cursor-pointer disabled:opacity-50 ${
                active
                  ? 'border border-[var(--midad-accent)]/55 bg-accent-soft text-accent'
                  : 'border border-transparent text-ink-secondary hover:text-ink'
              }`}
            >
              {label}
            </button>
          );
        })}
      </div>

      {rangeKind === 'page' ? (
        <div className="flex items-center gap-3">
          <label htmlFor="hifz-page-input" className="text-xs text-ink-secondary shrink-0">
            رقم الصفحة (١–٦٠٤)
          </label>
          <input
            id="hifz-page-input"
            type="text"
            inputMode="numeric"
            value={pageDraft}
            disabled={disabled}
            onChange={(e) => {
              const next = e.target.value;
              setPageDraft(next);
              const cleaned = normalizeDigits(next).replace(/[^\d]/g, '');
              const n = Number(cleaned);
              if (cleaned && Number.isInteger(n) && n >= 1 && n <= 604) {
                onChange({pageNumber: n});
              }
            }}
            onBlur={(e) => commitPage(e.target.value)}
            className="min-h-[48px] w-28 rounded-xl border border-hairline bg-canvas px-3 text-center text-[16px] text-ink tabular-nums focus:border-[var(--midad-accent)] focus:outline-none disabled:opacity-50"
          />
          <span className="text-xs text-ink-muted tabular-nums">
            صفحة {formatMushafNumber(pageNumber, useArabicIndic)}
          </span>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <label className="space-y-1 text-xs text-ink-secondary block sm:col-span-1">
            <span>السورة ({formatMushafNumber(SURAH_CATALOG.length, useArabicIndic)})</span>
            <div className="relative">
              <select
                value={surahNumber}
                disabled={disabled}
                onChange={(e) => {
                  const nextSurah = Number(e.target.value) || 1;
                  const nextMax = getSurahMeta(nextSurah)?.ayahCount ?? 1;
                  onChange({
                    surahNumber: nextSurah,
                    fromAyah: 1,
                    toAyah: rangeKind === 'single' ? 1 : nextMax,
                  });
                }}
                className="min-h-[48px] w-full appearance-none rounded-xl border border-hairline bg-canvas ps-3 pe-9 text-[16px] sm:text-sm text-ink focus:border-[var(--midad-accent)] focus:outline-none disabled:opacity-50 cursor-pointer"
              >
                {SURAH_CATALOG.map((s) => (
                  <option key={s.number} value={s.number}>
                    {formatMushafNumber(s.number, useArabicIndic)}. {s.nameAr}
                  </option>
                ))}
              </select>
              <ChevronDown
                size={15}
                strokeWidth={1.5}
                aria-hidden="true"
                className="pointer-events-none absolute end-3 top-1/2 -translate-y-1/2 text-ink-muted"
              />
            </div>
          </label>

          <label className="space-y-1 text-xs text-ink-secondary block">
            <span>
              {rangeKind === 'single'
                ? `الآية (١–${formatMushafNumber(maxAyah, useArabicIndic)})`
                : 'من الآية'}
            </span>
            <input
              type="text"
              inputMode="numeric"
              value={fromDraft}
              disabled={disabled}
              onChange={(e) => {
                const next = e.target.value;
                setFromDraft(next);
                const cleaned = normalizeDigits(next).replace(/[^\d]/g, '');
                const n = Number(cleaned);
                if (cleaned && Number.isInteger(n) && n >= 1 && n <= maxAyah) {
                  onChange({
                    fromAyah: n,
                    ...(rangeKind === 'single' ? {toAyah: n} : n > toAyah ? {toAyah: n} : {}),
                  });
                }
              }}
              onBlur={(e) => commitFrom(e.target.value)}
              className="min-h-[48px] w-full rounded-xl border border-hairline bg-canvas px-3 text-center text-[16px] text-ink tabular-nums focus:border-[var(--midad-accent)] focus:outline-none disabled:opacity-50"
            />
          </label>

          {rangeKind === 'custom' && (
            <label className="space-y-1 text-xs text-ink-secondary block">
              <span>إلى الآية (الحد {formatMushafNumber(maxAyah, useArabicIndic)})</span>
              <input
                type="text"
                inputMode="numeric"
                value={toDraft}
                disabled={disabled}
                onChange={(e) => {
                  const next = e.target.value;
                  setToDraft(next);
                  const cleaned = normalizeDigits(next).replace(/[^\d]/g, '');
                  const n = Number(cleaned);
                  if (cleaned && Number.isInteger(n) && n >= fromAyah && n <= maxAyah) {
                    onChange({toAyah: n});
                  }
                }}
                onBlur={(e) => commitTo(e.target.value)}
                className="min-h-[48px] w-full rounded-xl border border-hairline bg-canvas px-3 text-center text-[16px] text-ink tabular-nums focus:border-[var(--midad-accent)] focus:outline-none disabled:opacity-50"
              />
            </label>
          )}
        </div>
      )}
    </div>
  );
};
