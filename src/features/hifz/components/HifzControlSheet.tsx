import React, {useEffect, useMemo, useState} from 'react';
import {AnimatePresence, motion} from 'framer-motion';
import {Check, ChevronDown, EyeOff, Play, Repeat, VolumeX, X} from 'lucide-react';
import {audioEngine} from '../../../services/audioEngine';
import {hifzRepository} from '../services/hifzRepository';
import {
  ECHO_MULTIPLIERS,
  type PeekMaskMode,
  type PeekMaskStyle,
} from '../utils/hifzLogic';
import type {EchoMultiplier, HifzConfidence} from '../../../types';
import {formatMushafNumber} from '../../../utils';

interface HifzControlSheetProps {
  open: boolean;
  pageKeys: string[];
  prefilledKeys: string[];
  useArabicIndic: boolean;
  maskMode: PeekMaskMode;
  maskStyle: PeekMaskStyle;
  onChangeMaskMode: (mode: PeekMaskMode) => void;
  onChangeMaskStyle: (style: PeekMaskStyle) => void;
  onResetRevealed: () => void;
  onClose: () => void;
}

const REPEAT_PRESETS: readonly number[] = [1, 2, 3, 5, 7, 10, 0]; // 0 = infinite
const BLOCK_PRESETS: readonly number[] = [0, 1, 2, 3, 5, -1]; // -1 = infinite

export const HifzControlSheet: React.FC<HifzControlSheetProps> = ({
  open,
  pageKeys,
  prefilledKeys,
  useArabicIndic,
  maskMode,
  maskStyle,
  onChangeMaskMode,
  onChangeMaskStyle,
  onResetRevealed,
  onClose,
}) => {
  const [fromIdx, setFromIdx] = useState(0);
  const [toIdx, setToIdx] = useState(Math.max(0, pageKeys.length - 1));
  const [eachRepeats, setEachRepeats] = useState(3);
  const [blockRepeats, setBlockRepeats] = useState(2);
  const [cumulative, setCumulative] = useState(false);
  const [echoEnabled, setEchoEnabled] = useState(false);
  const [echoMultiplier, setEchoMultiplier] = useState<EchoMultiplier>(1.25);
  const [confidenceFeedback, setConfidenceFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (!open || pageKeys.length === 0) return;
    if (prefilledKeys.length > 0) {
      const start = pageKeys.indexOf(prefilledKeys[0]);
      const end = pageKeys.indexOf(prefilledKeys[prefilledKeys.length - 1]);
      if (start >= 0 && end >= 0) {
        setFromIdx(Math.min(start, end));
        setToIdx(Math.max(start, end));
        return;
      }
    }
    setFromIdx(0);
    setToIdx(pageKeys.length - 1);
  }, [open, pageKeys, prefilledKeys]);

  const activeRangeKeys = useMemo(() => {
    if (pageKeys.length === 0) return [];
    const lo = Math.max(0, Math.min(fromIdx, toIdx));
    const hi = Math.min(pageKeys.length - 1, Math.max(fromIdx, toIdx));
    return pageKeys.slice(lo, hi + 1);
  }, [pageKeys, fromIdx, toIdx]);

  const handleStart = () => {
    if (activeRangeKeys.length === 0) return;
    void audioEngine.startHifzSession({
      keys: activeRangeKeys,
      eachAyahRepeats: eachRepeats,
      blockRepeats,
      cumulative,
      echoEnabled,
      echoMultiplier,
    });
    onClose();
  };

  const handleLogConfidence = async (confidence: HifzConfidence) => {
    if (activeRangeKeys.length === 0) return;
    const count = await hifzRepository.logConfidence(activeRangeKeys, confidence);
    const labelAr =
      confidence === 'easy'
        ? 'سهل — جُدولت لموعد أبعد'
        : confidence === 'medium'
          ? 'متوسط — ستُعرض للتثبيت قريباً'
          : 'صعب — حُفظت في قائمة التثبيت الهادئ';
    setConfidenceFeedback(
      `${labelAr} (${formatMushafNumber(count, useArabicIndic)} آيات)`
    );
    setTimeout(() => setConfidenceFeedback(null), 2800);
  };

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-layer-sheet flex items-end md:items-center justify-center p-0 md:p-6"
          role="dialog"
          aria-modal="true"
          aria-label="منظومة الحفظ والتسميع"
        >
          <motion.div
            initial={{opacity: 0}}
            animate={{opacity: 1}}
            exit={{opacity: 0}}
            transition={{duration: 0.18}}
            onClick={onClose}
            className="absolute inset-0 bg-black/55"
          />

          <motion.div
            initial={{y: 24, opacity: 0}}
            animate={{y: 0, opacity: 1}}
            exit={{y: 16, opacity: 0}}
            transition={{duration: 0.2, ease: [0.16, 1, 0.3, 1]}}
            className="relative z-10 w-full md:max-w-xl max-h-[90dvh] bg-canvas border border-hairline rounded-t-2xl md:rounded-2xl flex flex-col overflow-hidden safe-pb"
          >
            {/* Header */}
            <div className="flex items-center justify-between px-5 py-4 border-b border-hairline shrink-0">
              <div>
                <h2 className="text-base font-medium text-ink">منظومة الحفظ والتسميع</h2>
                <p className="text-xs text-ink-muted mt-0.5">
                  تكرار وربط وترديد وإخفاء للتسميع بهدوء دون تشتيت
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="إغلاق منظومة الحفظ"
                className="w-10 h-10 rounded-md text-ink-muted hover:text-ink hover:bg-[var(--midad-hover)] inline-flex items-center justify-center cursor-pointer"
              >
                <X size={18} strokeWidth={1.5} />
              </button>
            </div>

            <div className="overflow-y-auto px-5 py-5 space-y-6 flex-1">
              {/* 1. Flexible Repeat & Link Engine */}
              <section className="space-y-4">
                <div className="flex items-center gap-2 text-xs font-medium text-ink">
                  <Repeat size={14} strokeWidth={1.5} className="text-accent" />
                  <span>نظام التكرار والربط</span>
                </div>

                {pageKeys.length > 0 && (
                  <div className="grid grid-cols-2 gap-3">
                    <label className="space-y-1 text-xs text-ink-muted">
                      <span>من الآية</span>
                      <div className="relative">
                        <select
                          value={fromIdx}
                          onChange={(e) => setFromIdx(Number(e.target.value))}
                          className="w-full min-h-[40px] px-3 pl-8 bg-sheet border border-hairline rounded-md text-ink text-xs appearance-none cursor-pointer focus:border-[var(--midad-accent)] focus:outline-none"
                        >
                          {pageKeys.map((k, idx) => (
                            <option key={k} value={idx}>
                              {k}
                            </option>
                          ))}
                        </select>
                        <ChevronDown
                          size={14}
                          strokeWidth={1.6}
                          aria-hidden="true"
                          className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-muted"
                        />
                      </div>
                    </label>
                    <label className="space-y-1 text-xs text-ink-muted">
                      <span>إلى الآية</span>
                      <div className="relative">
                        <select
                          value={toIdx}
                          onChange={(e) => setToIdx(Number(e.target.value))}
                          className="w-full min-h-[40px] px-3 pl-8 bg-sheet border border-hairline rounded-md text-ink text-xs appearance-none cursor-pointer focus:border-[var(--midad-accent)] focus:outline-none"
                        >
                          {pageKeys.map((k, idx) => (
                            <option key={k} value={idx}>
                              {k}
                            </option>
                          ))}
                        </select>
                        <ChevronDown
                          size={14}
                          strokeWidth={1.6}
                          aria-hidden="true"
                          className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-muted"
                        />
                      </div>
                    </label>
                  </div>
                )}

                <div className="space-y-2">
                  <span className="block text-xs text-ink-secondary">
                    تكرار كل آية بمفردها (N)
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {REPEAT_PRESETS.map((n) => (
                      <button
                        key={n}
                        type="button"
                        onClick={() => setEachRepeats(n)}
                        className={`px-3 min-h-[34px] text-xs rounded-md border cursor-pointer transition-colors ${
                          eachRepeats === n
                            ? 'border-[var(--midad-accent)] bg-accent-soft text-accent font-medium'
                            : 'border-hairline text-ink-muted hover:text-ink'
                        }`}
                      >
                        {n === 0 ? '∞' : formatMushafNumber(n, useArabicIndic)}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <span className="block text-xs text-ink-secondary">
                    تكرار المقطع كاملاً لربط الانتقالات (M)
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {BLOCK_PRESETS.map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setBlockRepeats(m)}
                        className={`px-3 min-h-[34px] text-xs rounded-md border cursor-pointer transition-colors ${
                          blockRepeats === m
                            ? 'border-[var(--midad-accent)] bg-accent-soft text-accent font-medium'
                            : 'border-hairline text-ink-muted hover:text-ink'
                        }`}
                      >
                        {m === 0 ? 'بدون' : m === -1 ? '∞' : formatMushafNumber(m, useArabicIndic)}
                      </button>
                    ))}
                  </div>
                </div>

                <button
                  type="button"
                  role="switch"
                  aria-checked={cumulative}
                  onClick={() => setCumulative((v) => !v)}
                  className={`w-full p-3 rounded-lg border text-right flex items-center justify-between gap-3 cursor-pointer transition-colors ${
                    cumulative
                      ? 'border-[var(--midad-accent)] bg-accent-soft text-accent'
                      : 'border-hairline bg-sheet text-ink-secondary'
                  }`}
                >
                  <div>
                    <p className="text-xs font-medium">التكرار التراكمي للربط</p>
                    <p className="text-[11px] opacity-80 mt-0.5">
                      الآية ١ ← (١+٢) ← (١+٢+٣) ← (١+٢+٣+٤)
                    </p>
                  </div>
                  <span className="text-[11px]">{cumulative ? 'مفعّل' : 'متوقف'}</span>
                </button>
              </section>

              {/* 2. Echo / Pause Mode */}
              <section className="space-y-3 pt-4 border-t border-hairline">
                <div className="flex items-center justify-between gap-3">
                  <div className="inline-flex items-center gap-2 text-xs font-medium text-ink">
                    <VolumeX size={14} strokeWidth={1.5} className="text-accent" />
                    <span>وضع الترديد الصامت (مهلة خلف القارئ)</span>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={echoEnabled}
                    onClick={() => setEchoEnabled((v) => !v)}
                    className={`px-3 min-h-[32px] text-xs rounded-md border cursor-pointer ${
                      echoEnabled
                        ? 'border-[var(--midad-accent)] bg-accent-soft text-accent font-medium'
                        : 'border-hairline text-ink-muted'
                    }`}
                  >
                    {echoEnabled ? 'مفعّل' : 'متوقف'}
                  </button>
                </div>

                {echoEnabled && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {ECHO_MULTIPLIERS.map((mult) => (
                      <button
                        key={mult}
                        type="button"
                        onClick={() => setEchoMultiplier(mult)}
                        className={`px-3 min-h-[34px] text-xs rounded-md border cursor-pointer ${
                          echoMultiplier === mult
                            ? 'border-[var(--midad-accent)] bg-accent-soft text-accent font-medium'
                            : 'border-hairline text-ink-muted hover:text-ink'
                        }`}
                      >
                        <span dir="ltr" className="bidi-ltr font-mono-tabular">
                          {mult}x
                        </span>
                      </button>
                    ))}
                    <span className="text-[11px] text-ink-muted mr-1">
                      من طول الآية (حلقة صامتة دون صافرة)
                    </span>
                  </div>
                )}
              </section>

              {/* Start Repeat Session CTA */}
              <button
                type="button"
                disabled={activeRangeKeys.length === 0}
                onClick={handleStart}
                className="w-full min-h-[46px] rounded-md border border-[var(--midad-accent)] bg-accent-soft text-accent text-xs font-medium inline-flex items-center justify-center gap-2 hover:opacity-90 disabled:opacity-40 cursor-pointer"
              >
                <Play size={15} strokeWidth={1.6} />
                <span>
                  بدء جلسة التكرار ({formatMushafNumber(activeRangeKeys.length, useArabicIndic)} آيات)
                </span>
              </button>

              {/* 3. Peek-to-Recite Blur Mask */}
              <section className="space-y-3 pt-4 border-t border-hairline">
                <div className="flex items-center justify-between gap-2">
                  <div className="inline-flex items-center gap-2 text-xs font-medium text-ink">
                    <EyeOff size={14} strokeWidth={1.5} className="text-accent" />
                    <span>إخفاء للتسميع (انقر لكشف كل كلمة)</span>
                  </div>
                  {maskMode !== 'off' && (
                    <button
                      type="button"
                      onClick={onResetRevealed}
                      className="text-[11px] text-accent hover:underline cursor-pointer"
                    >
                      إعادة الإخفاء
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      ['off', 'إظهار النص'],
                      ['except-first', 'أول كلمة فقط'],
                      ['last-word', 'إخفاء آخر كلمة'],
                      ['all', 'إخفاء الآية كاملة'],
                    ] as const
                  ).map(([m, label]) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => onChangeMaskMode(m)}
                      className={`px-3 min-h-[34px] text-xs rounded-md border cursor-pointer transition-colors ${
                        maskMode === m
                          ? 'border-[var(--midad-accent)] bg-accent-soft text-accent font-medium'
                          : 'border-hairline text-ink-muted hover:text-ink'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                {maskMode !== 'off' && (
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-ink-muted">شكل الحجاب:</span>
                    {(
                      [
                        ['blur', 'ضبابية ورقية'],
                        ['dots', 'نقاط حبر هادئة'],
                      ] as const
                    ).map(([st, label]) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => onChangeMaskStyle(st)}
                        className={`px-3 min-h-[32px] text-[11px] rounded-md border cursor-pointer ${
                          maskStyle === st
                            ? 'border-[var(--midad-accent)] bg-accent-soft text-accent'
                            : 'border-hairline text-ink-muted'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                )}
              </section>

              {/* 4. Calm Spaced Revision Confidence Logging */}
              <section className="space-y-3 pt-4 border-t border-hairline">
                <p className="text-xs font-medium text-ink">
                  تسجيل ثقة التسميع لهذا المقطع (مراجعة متباعدة هادئة)
                </p>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      ['easy', 'سهل'],
                      ['medium', 'متوسط'],
                      ['hard', 'صعب'],
                    ] as const
                  ).map(([conf, label]) => (
                    <button
                      key={conf}
                      type="button"
                      onClick={() => void handleLogConfidence(conf)}
                      className="min-h-[40px] rounded-md border border-hairline bg-sheet text-xs text-ink hover:border-[var(--midad-accent)] hover:text-accent transition-colors cursor-pointer"
                    >
                      {label}
                    </button>
                  ))}
                </div>
                {confidenceFeedback && (
                  <p role="status" className="inline-flex items-center gap-1.5 text-xs text-accent">
                    <Check size={13} strokeWidth={1.7} />
                    <span>{confidenceFeedback}</span>
                  </p>
                )}
              </section>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
