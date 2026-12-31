import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {RotateCcw, Undo2, Check} from 'lucide-react';
import {toArabicIndicDigits} from '../../../utils/bidi';

export interface TasbihStep {
  id: string;
  labelAr: string;
  shortLabelAr?: string;
  target: number;
  sourceAr?: string;
  isQuranic?: boolean;
}

export interface AnimatedTasbihProps {
  steps: readonly TasbihStep[];
  /** Changing this key re-hydrates internal counts cleanly (e.g. switching prayer pill) */
  syncKey?: string;
  /** Optional initial counts per step id (for resuming today's progress) */
  initialCounts?: Record<string, number>;
  /** Compact inline layout for Home Sanctuary post-prayer card */
  compact?: boolean;
  /** Called whenever a step count updates */
  onCountChange?: (stepId: string, count: number, allCounts: Record<string, number>) => void;
  /** Called on explicit full sequence reset */
  onReset?: () => void;
  /** Called once when the entire sequence completes */
  onSequenceComplete?: () => void;
}

const HAPTIC_PREF_KEY = 'midad:tasbih:haptic:v1';
const AUTO_ADV_PREF_KEY = 'midad:tasbih:autoAdv:v1';

function readBoolPref(key: string, fallback: boolean): boolean {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (raw === null) return fallback;
    return raw === '1';
  } catch {
    return fallback;
  }
}

/**
 * Reusable GPU-smooth Animated Tasbih counter.
 * - Concentric SVG ring driven by stroke-dashoffset
 * - Subtle geometric beads arc pulse on every tap
 * - Optional haptic vibration & calm auto-advance across sequences
 * - Zero emojis, full RTL, 48x48+ minimum interactive targets
 */
export const AnimatedTasbih: React.FC<AnimatedTasbihProps> = ({
  steps,
  syncKey,
  initialCounts,
  compact = false,
  onCountChange,
  onReset,
  onSequenceComplete,
}) => {
  const [counts, setCounts] = useState<Record<string, number>>(() => {
    const map: Record<string, number> = {};
    for (const s of steps) {
      map[s.id] = Math.min(s.target, Math.max(0, initialCounts?.[s.id] ?? 0));
    }
    return map;
  });

  const [activeIndex, setActiveIndex] = useState<number>(() => {
    const firstIncomplete = steps.findIndex((s) => (initialCounts?.[s.id] ?? 0) < s.target);
    return firstIncomplete >= 0 ? firstIncomplete : Math.max(0, steps.length - 1);
  });

  const [history, setHistory] = useState<Array<{index: number; stepId: string; prev: number}>>([]);
  const [haptic, setHaptic] = useState<boolean>(() => readBoolPref(HAPTIC_PREF_KEY, true));
  const [autoAdvance, setAutoAdvance] = useState<boolean>(() => readBoolPref(AUTO_ADV_PREF_KEY, true));
  const [pulsePhase, setPulsePhase] = useState(false);
  const [stepGlow, setStepGlow] = useState(false);
  const completeFiredRef = useRef(false);
  const advanceTimerRef = useRef<number | null>(null);
  const prevSyncKeyRef = useRef<string | undefined>(syncKey);

  useEffect(() => {
    if (syncKey !== undefined && syncKey !== prevSyncKeyRef.current) {
      prevSyncKeyRef.current = syncKey;
      const map: Record<string, number> = {};
      for (const s of steps) {
        map[s.id] = Math.min(s.target, Math.max(0, initialCounts?.[s.id] ?? 0));
      }
      setCounts(map);
      const firstIncomplete = steps.findIndex((s) => (map[s.id] ?? 0) < s.target);
      setActiveIndex(firstIncomplete >= 0 ? firstIncomplete : Math.max(0, steps.length - 1));
      setHistory([]);
      completeFiredRef.current = steps.every((s) => (map[s.id] ?? 0) >= s.target);
    }
  }, [initialCounts, steps, syncKey]);

  useEffect(() => {
    return () => {
      if (advanceTimerRef.current !== null) window.clearTimeout(advanceTimerRef.current);
    };
  }, []);

  const currentStep = steps[activeIndex] ?? steps[0];
  const currentCount = counts[currentStep?.id ?? ''] ?? 0;
  const totalTarget = useMemo(() => steps.reduce((sum, s) => sum + s.target, 0), [steps]);
  const totalDone = useMemo(
    () => steps.reduce((sum, s) => sum + Math.min(s.target, counts[s.id] ?? 0), 0),
    [steps, counts]
  );
  const allComplete = totalTarget > 0 && totalDone >= totalTarget;

  const size = compact ? 142 : 172;
  const strokeWidth = compact ? 4.5 : 5;
  const radius = (size - strokeWidth * 2 - 16) / 2;
  const circumference = 2 * Math.PI * radius;
  const stepRatio = currentStep && currentStep.target > 0 ? Math.min(1, currentCount / currentStep.target) : 0;
  const dashOffset = circumference * (1 - stepRatio);

  const beadCount = compact ? 18 : 24;
  const beads = useMemo(() => {
    const out: Array<{x: number; y: number; active: boolean}> = [];
    const beadR = radius + (compact ? 7 : 9);
    const center = size / 2;
    for (let i = 0; i < beadCount; i += 1) {
      const angle = (i / beadCount) * Math.PI * 2 - Math.PI / 2;
      out.push({
        x: center + beadR * Math.cos(angle),
        y: center + beadR * Math.sin(angle),
        active: i / beadCount < stepRatio,
      });
    }
    return out;
  }, [beadCount, compact, radius, size, stepRatio]);

  const toggleHaptic = useCallback(() => {
    setHaptic((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(HAPTIC_PREF_KEY, next ? '1' : '0');
      } catch {
        // Ignore
      }
      return next;
    });
  }, []);

  const toggleAutoAdvance = useCallback(() => {
    setAutoAdvance((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(AUTO_ADV_PREF_KEY, next ? '1' : '0');
      } catch {
        // Ignore
      }
      return next;
    });
  }, []);

  const handleTap = useCallback(() => {
    if (!currentStep) return;
    if (currentCount >= currentStep.target) {
      if (activeIndex < steps.length - 1) {
        setActiveIndex(activeIndex + 1);
      }
      return;
    }

    if (haptic && typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate(15);
      } catch {
        // Ignore unsupported vibration
      }
    }

    setPulsePhase(true);
    window.setTimeout(() => setPulsePhase(false), 180);

    const nextCount = currentCount + 1;
    const nextCounts = {...counts, [currentStep.id]: nextCount};
    setCounts(nextCounts);
    setHistory((h) => [...h.slice(-19), {index: activeIndex, stepId: currentStep.id, prev: currentCount}]);
    onCountChange?.(currentStep.id, nextCount, nextCounts);

    if (nextCount >= currentStep.target) {
      setStepGlow(true);
      if (advanceTimerRef.current !== null) window.clearTimeout(advanceTimerRef.current);
      const nextIncomplete = steps.findIndex(
        (s, idx) => idx > activeIndex && (nextCounts[s.id] ?? 0) < s.target
      );
      const isNowAllDone = steps.every((s) => (nextCounts[s.id] ?? 0) >= s.target);

      advanceTimerRef.current = window.setTimeout(() => {
        setStepGlow(false);
        if (autoAdvance && nextIncomplete >= 0) {
          setActiveIndex(nextIncomplete);
        }
        if (isNowAllDone && !completeFiredRef.current) {
          completeFiredRef.current = true;
          onSequenceComplete?.();
        }
      }, 380);
    }
  }, [activeIndex, autoAdvance, counts, currentCount, currentStep, haptic, onCountChange, onSequenceComplete, steps]);

  const handleUndo = useCallback(() => {
    if (history.length === 0) return;
    const last = history[history.length - 1];
    setHistory((h) => h.slice(0, -1));
    const nextCounts = {...counts, [last.stepId]: last.prev};
    setCounts(nextCounts);
    setActiveIndex(last.index);
    completeFiredRef.current = false;
    onCountChange?.(last.stepId, last.prev, nextCounts);
  }, [counts, history, onCountChange]);

  const handleReset = useCallback(() => {
    if (advanceTimerRef.current !== null) window.clearTimeout(advanceTimerRef.current);
    const cleared: Record<string, number> = {};
    for (const s of steps) cleared[s.id] = 0;
    setCounts(cleared);
    setActiveIndex(0);
    setHistory([]);
    completeFiredRef.current = false;
    onReset?.();
    if (!onReset && steps[0]) onCountChange?.(steps[0].id, 0, cleared);
  }, [onCountChange, onReset, steps]);

  if (!currentStep) return null;

  return (
    <div className={`flex flex-col items-center ${compact ? 'gap-3' : 'gap-4'}`}>
      {steps.length > 1 && (
        <div className="flex flex-wrap items-center justify-center gap-1.5" role="tablist" aria-label="تسلسل التسبيح">
          {steps.map((step, idx) => {
            const done = (counts[step.id] ?? 0) >= step.target;
            const isActive = idx === activeIndex;
            const shortLabel =
              step.shortLabelAr ?? (step.labelAr.length > 18 ? 'تمام المئة' : step.labelAr);
            return (
              <button
                key={step.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setActiveIndex(idx)}
                className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-full border px-3 text-[12px] font-medium transition-colors cursor-pointer ${
                  isActive
                    ? 'border-[var(--midad-accent)] bg-accent-soft text-accent'
                    : done
                    ? 'border-hairline-strong bg-sheet text-ink-secondary'
                    : 'border-hairline bg-transparent text-ink-muted hover:text-ink'
                }`}
              >
                {done && <Check className="h-3 w-3 text-accent" strokeWidth={1.75} />}
                <span>{shortLabel}</span>
                <span className="tabular-nums opacity-75">{toArabicIndicDigits(step.target)}</span>
              </button>
            );
          })}
        </div>
      )}

      <div className="max-w-lg px-2 text-center">
        <p
          className={`whitespace-pre-line transition-opacity duration-200 text-ink ${
            currentStep.isQuranic
              ? compact
                ? 'font-quran text-[17px] leading-[2.2] max-h-[150px] overflow-y-auto'
                : 'font-quran text-[20px] sm:text-[22px] leading-[2.3] max-h-[210px] overflow-y-auto'
              : compact
              ? 'font-editorial text-[17px] leading-loose'
              : 'font-editorial text-[22px] sm:text-[25px] leading-loose'
          }`}
        >
          {currentStep.labelAr}
        </p>
        {!compact && currentStep.sourceAr && (
          <p className="mt-1.5 text-[11px] text-ink-muted">{currentStep.sourceAr}</p>
        )}
      </div>

      <button
        type="button"
        onClick={handleTap}
        aria-label={`اضغط للتسبيح، العدد الحالي ${currentCount} من ${currentStep.target}`}
        className={`group relative flex select-none items-center justify-center rounded-full transition-transform duration-150 ${
          pulsePhase ? 'scale-[0.97]' : 'scale-100 hover:scale-[1.01]'
        }`}
        style={{width: size, height: size, touchAction: 'manipulation'}}
      >
        <svg
          width={size}
          height={size}
          viewBox={`0 0 ${size} ${size}`}
          className="absolute inset-0"
          aria-hidden="true"
        >
          {beads.map((b, i) => (
            <circle
              key={i}
              cx={b.x}
              cy={b.y}
              r={b.active ? 2.2 : 1.35}
              className="transition-all duration-300"
              style={{
                fill: b.active ? 'var(--midad-accent)' : 'var(--midad-hairline-strong)',
                opacity: b.active ? 0.92 : 0.45,
              }}
            />
          ))}

          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="var(--midad-hairline-strong)"
            strokeWidth={strokeWidth}
            opacity={0.45}
          />

          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="var(--midad-accent)"
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
            transform={`rotate(-90 ${size / 2} ${size / 2})`}
            style={{
              transition: 'stroke-dashoffset 220ms cubic-bezier(0.22, 1, 0.36, 1)',
            }}
          />

          {stepGlow && (
            <circle
              cx={size / 2}
              cy={size / 2}
              r={radius}
              fill="none"
              stroke="var(--midad-accent)"
              strokeWidth={2}
              opacity={0.65}
              className="animate-ping"
              style={{transformOrigin: 'center', animationDuration: '380ms'}}
            />
          )}
        </svg>

        <div className="relative z-10 flex flex-col items-center justify-center rounded-full">
          {allComplete ? (
            <>
              <Check className={`${compact ? 'h-8 w-8' : 'h-10 w-10'} text-accent`} strokeWidth={1.6} />
              <span className="mt-1 text-[13px] font-medium text-accent">تمّ بحمد الله</span>
            </>
          ) : (
            <>
              <span
                className={`font-mono-tabular font-medium tracking-tight text-ink ${
                  compact ? 'text-[38px] leading-none' : 'text-[46px] leading-none'
                }`}
              >
                {currentCount}
              </span>
              <span className="mt-1.5 text-[12px] font-mono-tabular text-ink-muted">
                من {currentStep.target}
              </span>
              <span className="mt-1 text-[11px] text-ink-muted">اضغط للعدّ</span>
            </>
          )}
        </div>
      </button>

      <div className="flex flex-wrap items-center justify-center gap-2">
        <button
          type="button"
          onClick={handleUndo}
          disabled={history.length === 0}
          className="inline-flex min-h-[42px] items-center gap-1.5 rounded-full border border-hairline px-3.5 text-[12px] text-ink-secondary transition-colors hover:border-hairline-strong hover:text-ink disabled:opacity-40"
        >
          <Undo2 className="h-3.5 w-3.5" strokeWidth={1.45} />
          <span>تراجع</span>
        </button>

        <button
          type="button"
          disabled={totalDone === 0}
          onClick={handleReset}
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-hairline px-3.5 text-[12px] text-ink-secondary transition-colors hover:border-hairline-strong hover:text-ink disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
        >
          <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.45} />
          <span>تصفير</span>
        </button>

        <button
          type="button"
          onClick={toggleAutoAdvance}
          aria-pressed={autoAdvance}
          className={`inline-flex min-h-[42px] items-center gap-1.5 rounded-full border px-3.5 text-[12px] transition-colors ${
            autoAdvance
              ? 'border-[var(--midad-accent)] bg-accent-soft text-accent'
              : 'border-hairline text-ink-muted hover:text-ink'
          }`}
        >
          <span>انتقال تلقائي</span>
        </button>

        {!compact && (
          <button
            type="button"
            onClick={toggleHaptic}
            aria-pressed={haptic}
            className={`inline-flex min-h-[42px] items-center gap-1.5 rounded-full border px-3.5 text-[12px] transition-colors ${
              haptic
                ? 'border-[var(--midad-accent)] bg-accent-soft text-accent'
                : 'border-hairline text-ink-muted hover:text-ink'
            }`}
          >
            <span>الاهتزاز</span>
          </button>
        )}
      </div>

      {steps.length > 1 && (
        <div className="w-full max-w-xs">
          <div className="mb-1.5 flex items-center justify-between text-[11px] text-ink-muted">
            <span>إجمالي التسبيح</span>
            <span className="tabular-nums">
              {toArabicIndicDigits(totalDone)} / {toArabicIndicDigits(totalTarget)}
            </span>
          </div>
          <div className="h-[2px] w-full overflow-hidden rounded-full bg-[var(--midad-hairline-strong)]/60">
            <div
              className="h-full bg-[var(--midad-accent)] transition-[width] duration-300 ease-out"
              style={{width: `${totalTarget > 0 ? Math.min(100, (totalDone / totalTarget) * 100) : 0}%`}}
            />
          </div>
        </div>
      )}
    </div>
  );
};
