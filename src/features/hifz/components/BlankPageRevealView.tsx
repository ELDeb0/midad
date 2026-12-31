import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {AnimatePresence, motion} from 'framer-motion';
import {
  Eye,
  EyeOff,
  HelpCircle,
  Lightbulb,
  Mic,
  MicOff,
  Pause,
  RotateCcw,
  SlidersHorizontal,
  Volume2,
  X,
} from 'lucide-react';
import {getPageMeta} from '../../../data/pageMeta';
import {audioEngine, quranRepository} from '../../../services';
import {
  advanceRevealCursor,
  buildDisplayWordTokens,
  getFirstLetterHint,
  type DisplayWordToken,
} from '../../../services/arabicMatcher';
import {
  VoiceRecitationEngine,
  isSpeechRecognitionSupported,
  type SpeechLocale,
  type VoiceEngineSnapshot,
} from '../../../services/voiceRecitationEngine';
import type {AyahRecord} from '../../../types';
import {formatMushafNumber} from '../../../utils';
import {hifzRepository} from '../services/hifzRepository';
import {
  getSyncedHifzReciters,
  loadHifzRangeAyahs,
  resolveAyahAudioUrls,
  type VoiceHifzPreferences,
} from '../utils/voiceHifzPrefs';
import {VoiceRangeSelector} from './VoiceRangeSelector';
import {MicTestPanel} from './MicTestPanel';

interface BlankPageRevealViewProps {
  prefs: VoiceHifzPreferences;
  useArabicIndic: boolean;
  onUpdatePrefs: (patch: Partial<VoiceHifzPreferences>) => void;
  onToast?: (msg: string) => void;
}

interface FlatWordSlot {
  globalIndex: number;
  ayahKey: string;
  ayahIndex: number;
  localIndex: number;
  token: DisplayWordToken;
}

/**
 * Mode 2: التسميع على صفحة خالية | Blank-Page Voice Reveal Mode.
 * Zero layout shift (CLS = 0): exact Uthmanic word widths are reserved cleanly
 * while words progressively ink-in as recited aloud accurately.
 */
export const BlankPageRevealView: React.FC<BlankPageRevealViewProps> = ({
  prefs,
  useArabicIndic,
  onUpdatePrefs,
  onToast,
}) => {
  const [ayahs, setAyahs] = useState<AyahRecord[]>([]);
  const [resolvedPage, setResolvedPage] = useState<number>(prefs.pageNumber);
  const [loadingRange, setLoadingRange] = useState(false);
  const [rangeError, setRangeError] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [manualMode, setManualMode] = useState(() => !isSpeechRecognitionSupported());

  // Reveal tracking state
  const [revealedSet, setRevealedSet] = useState<Set<number>>(() => new Set());
  const [assistedSet, setAssistedSet] = useState<Set<number>>(() => new Set());
  const [hintedSet, setHintedSet] = useState<Set<number>>(() => new Set());
  const [skippedSet, setSkippedSet] = useState<Set<number>>(() => new Set());
  const [tempRevealedAyahs, setTempRevealedAyahs] = useState<Set<string>>(() => new Set());
  const [wordCursor, setWordCursor] = useState(0);
  const [selfRevealedCount, setSelfRevealedCount] = useState(0);
  const [helpCount, setHelpCount] = useState(0);
  const ayahHelpCountsRef = useRef<Record<string, number>>({});
  const [sessionActive, setSessionActive] = useState(false);
  const [rangeComplete, setRangeComplete] = useState(false);
  const [announcement, setAnnouncement] = useState('');

  const syncedReciters = useMemo(() => getSyncedHifzReciters(), []);
  const engineRef = useRef<VoiceRecitationEngine | null>(null);
  const [engineSnap, setEngineSnap] = useState<VoiceEngineSnapshot | null>(null);

  const cursorRef = useRef(0);
  const spokenOffsetRef = useRef(0);
  const flatTokensRef = useRef<DisplayWordToken[]>([]);
  const flatSlotsRef = useRef<FlatWordSlot[]>([]);
  const sessionActiveRef = useRef(false);
  const prefsRef = useRef(prefs);
  prefsRef.current = prefs;
  sessionActiveRef.current = sessionActive;

  // Build flat word geometry preserving per-ayah grouping
  const {ayahGroups, flatSlots, ayahWordRanges} = useMemo(() => {
    const groups: Array<{ayah: AyahRecord; slots: FlatWordSlot[]; startIdx: number; endIdx: number}> = [];
    const slots: FlatWordSlot[] = [];
    const tokens: DisplayWordToken[] = [];
    const ranges = new Map<string, {start: number; end: number}>();

    let gIdx = 0;
    ayahs.forEach((ayah, ayahIndex) => {
      const displayTokens = buildDisplayWordTokens(ayah.textUthmani);
      const startIdx = gIdx;
      const ayahSlots: FlatWordSlot[] = [];
      displayTokens.forEach((tok, localIndex) => {
        const slot: FlatWordSlot = {
          globalIndex: gIdx,
          ayahKey: ayah.ayahKey,
          ayahIndex,
          localIndex,
          token: tok,
        };
        ayahSlots.push(slot);
        slots.push(slot);
        tokens.push({...tok, index: gIdx});
        gIdx += 1;
      });
      ranges.set(ayah.ayahKey, {start: startIdx, end: gIdx});
      groups.push({ayah, slots: ayahSlots, startIdx, endIdx: gIdx});
    });

    flatSlotsRef.current = slots;
    flatTokensRef.current = tokens;
    return {ayahGroups: groups, flatSlots: slots, flatTokens: tokens, ayahWordRanges: ranges};
  }, [ayahs]);

  // Reset reveal state cleanly when ayahs or starter-word option change
  const resetRevealState = useCallback(
    (sourceAyahs: AyahRecord[], showStarter: boolean) => {
      const initialRevealed = new Set<number>();
      let g = 0;
      sourceAyahs.forEach((ay) => {
        const toks = buildDisplayWordTokens(ay.textUthmani);
        if (showStarter && toks.length > 0) {
          initialRevealed.add(g);
        }
        g += toks.length;
      });

      // Find first unrevealed index
      let firstHidden = 0;
      while (initialRevealed.has(firstHidden) && firstHidden < g) {
        firstHidden += 1;
      }

      setRevealedSet(initialRevealed);
      setAssistedSet(new Set());
      setHintedSet(new Set());
      setSkippedSet(new Set());
      setTempRevealedAyahs(new Set());
      setWordCursor(firstHidden);
      cursorRef.current = firstHidden;
      spokenOffsetRef.current = 0;
      setSelfRevealedCount(0);
      setHelpCount(0);
      ayahHelpCountsRef.current = {};
      setRangeComplete(false);
      engineRef.current?.resetTranscript();
    },
    []
  );

  // Load selected range offline-first
  useEffect(() => {
    let active = true;
    setLoadingRange(true);
    setRangeError(null);
    void loadHifzRangeAyahs({
      rangeKind: prefs.rangeKind,
      surahNumber: prefs.surahNumber,
      fromAyah: prefs.fromAyah,
      toAyah: prefs.toAyah,
      pageNumber: prefs.pageNumber,
    })
      .then((res) => {
        if (!active) return;
        setAyahs(res.ayahs);
        setResolvedPage(res.pageNumber);
        resetRevealState(res.ayahs, prefs.showFirstWordStarter);
        if (res.ayahs.length === 0) {
          setRangeError('تعذّر تحميل آيات هذا النطاق حالياً. تحقّق من الاتصال أو اختر سورة أخرى.');
        }
      })
      .catch(() => {
        if (!active) return;
        setRangeError('تعذّر تحميل آيات هذا النطاق حالياً.');
      })
      .finally(() => {
        if (active) setLoadingRange(false);
      });
    return () => {
      active = false;
    };
  }, [
    prefs.rangeKind,
    prefs.surahNumber,
    prefs.fromAyah,
    prefs.toAyah,
    prefs.pageNumber,
    prefs.showFirstWordStarter,
    resetRevealState,
  ]);

  const markRangeFinished = useCallback(() => {
    setRangeComplete(true);
    setSessionActive(false);
    sessionActiveRef.current = false;
    engineRef.current?.markRangeComplete('أحسنت، اكتملت صفحة التسميع بحمد الله');
    setAnnouncement('أحسنت، اكتملت صفحة التسميع بحمد الله');
    if (ayahs.length > 0) {
      void hifzRepository.logConfidence(
        ayahs.map((a) => a.ayahKey),
        helpCount <= 2 ? 'easy' : helpCount <= 6 ? 'medium' : 'hard'
      );
    }
  }, [ayahs, helpCount]);

  // Helper to apply progressive transcript matching
  const processTranscript = useCallback(
    (combinedTranscript: string) => {
      const tokens = flatTokensRef.current;
      if (tokens.length === 0 || cursorRef.current >= tokens.length) return;

      const advance = advanceRevealCursor(
        tokens,
        combinedTranscript,
        cursorRef.current,
        spokenOffsetRef.current
      );

      spokenOffsetRef.current = advance.nextSpokenOffset;

      if (advance.newlyMatchedIndices.length > 0 || advance.skippedIndices.length > 0) {
        setRevealedSet((prev) => {
          const next = new Set(prev);
          for (const idx of advance.newlyMatchedIndices) {
            next.add(idx);
          }
          // Skip over starter-word indices that are already revealed
          let nextCur = advance.nextCursor;
          while (next.has(nextCur) && nextCur < tokens.length) {
            nextCur += 1;
          }
          cursorRef.current = nextCur;
          setWordCursor(nextCur);
          return next;
        });

        if (advance.newlyMatchedIndices.length > 0) {
          setSelfRevealedCount((c) => c + advance.newlyMatchedIndices.length);
          setSkippedSet((prev) => {
            const next = new Set(prev);
            for (const idx of advance.newlyMatchedIndices) next.delete(idx);
            for (const idx of advance.skippedIndices) next.add(idx);
            return next;
          });
        }

        if (advance.skippedIndices.length > 0) {
          setAnnouncement('انتبه لكلمة هنا');
        }

        if (advance.completed || cursorRef.current >= tokens.length) {
          markRangeFinished();
        }
      }
    },
    [markRangeFinished]
  );

  // Instantiate shared engine once
  useEffect(() => {
    const engine = new VoiceRecitationEngine({
      onStateChange: (snap) => {
        setEngineSnap(snap);
        if (snap.manualFallbackRequired) {
          setManualMode(true);
        }
      },
      onTranscript: (combined) => {
        processTranscript(combined);
      },
      onListeningTimeout: () => {
        // Keep listening gently in Reveal mode unless user paused or finished
        if (sessionActiveRef.current && cursorRef.current < flatTokensRef.current.length) {
          engine.startListeningAfterEchoBuffer({
            delayMs: 250,
            playReadyChime: false,
            resetTranscript: true,
          });
          spokenOffsetRef.current = 0;
        }
      },
    });
    engineRef.current = engine;
    setEngineSnap(engine.getSnapshot());

    const onVisibility = () => {
      if (document.visibilityState !== 'visible') {
        engine.pause();
        setSessionActive(false);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      engine.dispose();
      engineRef.current = null;
    };
  }, [processTranscript]);

  useEffect(() => {
    engineRef.current?.configure({
      locale: prefs.locale,
      echoBufferMs: prefs.echoBufferMs,
      chimesEnabled: prefs.chimesEnabled,
      voiceGuidanceEnabled: false,
    });
  }, [prefs.locale, prefs.echoBufferMs, prefs.chimesEnabled]);

  const currentSlot = flatSlots[wordCursor] ?? null;
  const currentAyahKey = currentSlot?.ayahKey ?? ayahs[0]?.ayahKey ?? null;
  const currentAyah = useMemo(
    () => ayahs.find((a) => a.ayahKey === currentAyahKey) ?? ayahs[0] ?? null,
    [ayahs, currentAyahKey]
  );

  const handleToggleSession = () => {
    const engine = engineRef.current;
    if (!engine || ayahs.length === 0) return;
    if (sessionActive) {
      engine.pause();
      setSessionActive(false);
      sessionActiveRef.current = false;
      return;
    }
    audioEngine.pause();
    if (rangeComplete) {
      resetRevealState(ayahs, prefs.showFirstWordStarter);
    }
    setSessionActive(true);
    sessionActiveRef.current = true;
    spokenOffsetRef.current = 0;

    if (manualMode || !isSpeechRecognitionSupported()) {
      engine.setState('listening', 'الوضع اليدوي مفعّل — استعمل أزرار المساعدة');
      return;
    }
    engine.startListeningAfterEchoBuffer({
      delayMs: 250,
      playReadyChime: true,
      announcementAr: 'ابدأ التسميع بالصوت',
      resetTranscript: true,
    });
  };

  // --- Helper 5: Reset current ayah (re-hide) ---
  const handleResetAyah = useCallback(
    (ayahKey: string) => {
      const range = ayahWordRanges.get(ayahKey);
      if (!range) return;
      setRevealedSet((prev) => {
        const next = new Set(prev);
        for (let i = range.start; i < range.end; i += 1) {
          if (!(prefsRef.current.showFirstWordStarter && i === range.start)) {
            next.delete(i);
          }
        }
        return next;
      });
      setAssistedSet((prev) => {
        const next = new Set(prev);
        for (let i = range.start; i < range.end; i += 1) next.delete(i);
        return next;
      });
      setHintedSet((prev) => {
        const next = new Set(prev);
        for (let i = range.start; i < range.end; i += 1) next.delete(i);
        return next;
      });
      setSkippedSet((prev) => {
        const next = new Set(prev);
        for (let i = range.start; i < range.end; i += 1) next.delete(i);
        return next;
      });
      setTempRevealedAyahs((prev) => {
        const next = new Set(prev);
        next.delete(ayahKey);
        return next;
      });
      ayahHelpCountsRef.current[ayahKey] = 0;
      const targetStart =
        prefsRef.current.showFirstWordStarter && range.end - range.start > 1
          ? range.start + 1
          : range.start;
      cursorRef.current = targetStart;
      setWordCursor(targetStart);
      spokenOffsetRef.current = 0;
      setRangeComplete(false);
      engineRef.current?.resetTranscript();
      setAnnouncement('أُعيد إخفاء الآية للمحاولة من جديد');
    },
    [ayahWordRanges]
  );

  const registerAyahHelp = useCallback(
    (ayahKey: string) => {
      setHelpCount((c) => c + 1);
      const nextVal = (ayahHelpCountsRef.current[ayahKey] ?? 0) + 1;
      ayahHelpCountsRef.current[ayahKey] = nextVal;
      if (prefsRef.current.autoRepeatOnTwoHelps && nextVal > 2) {
        onToast?.('تجاوزت كلمتي مساعدة — أُعيدت الآية لتثبيتها بهدوء.');
        window.setTimeout(() => handleResetAyah(ayahKey), 350);
      }
    },
    [handleResetAyah, onToast]
  );

  // --- Helper 1: أول حرف (First Letter Hint) ---
  const handleHintFirstLetter = () => {
    if (!currentSlot) return;
    setHintedSet((prev) => new Set(prev).add(currentSlot.globalIndex));
    registerAyahHelp(currentSlot.ayahKey);
    void hifzRepository.recordPeek(currentSlot.ayahKey);
    setAnnouncement(`أول حرف: ${getFirstLetterHint(currentSlot.token.raw)}`);
  };

  // --- Tap directly on any skipped/missed word slot to reveal it gently ---
  const handleTapSkippedSlot = (slot: FlatWordSlot) => {
    const idx = slot.globalIndex;
    setRevealedSet((prev) => {
      const next = new Set(prev);
      next.add(idx);
      return next;
    });
    setAssistedSet((prev) => new Set(prev).add(idx));
    setSkippedSet((prev) => {
      const next = new Set(prev);
      next.delete(idx);
      return next;
    });
    registerAyahHelp(slot.ayahKey);
    void hifzRepository.recordPeek(slot.ayahKey);
    setAnnouncement(`كُشفت الكلمة: ${slot.token.raw}`);
  };

  // --- Helper 2: كلمة (Peek 1 word and advance cursor) ---
  const handleRevealOneWord = () => {
    if (!currentSlot) return;
    const idx = currentSlot.globalIndex;
    setRevealedSet((prev) => {
      const next = new Set(prev);
      next.add(idx);
      let nextCur = idx + 1;
      while (next.has(nextCur) && nextCur < flatTokensRef.current.length) {
        nextCur += 1;
      }
      cursorRef.current = nextCur;
      setWordCursor(nextCur);
      if (nextCur >= flatTokensRef.current.length) {
        window.setTimeout(() => markRangeFinished(), 150);
      }
      return next;
    });
    setAssistedSet((prev) => new Set(prev).add(idx));
    setSkippedSet((prev) => {
      const next = new Set(prev);
      next.delete(idx);
      return next;
    });
    registerAyahHelp(currentSlot.ayahKey);
    void hifzRepository.recordPeek(currentSlot.ayahKey);
  };

  // --- Helper 3: استمع (Audio prompt with strict acoustic isolation!) ---
  const handleAudioPrompt = async () => {
    const engine = engineRef.current;
    if (!engine || !currentAyah) return;
    audioEngine.pause();
    const urls = resolveAyahAudioUrls(currentAyah.surahNumber, currentAyah.ayahNumber, prefs.reciterId);
    const wasActive = sessionActiveRef.current;
    registerAyahHelp(currentAyah.ayahKey);

    await engine.playSheikhAyah(
      urls,
      0.85,
      `استماع للآية ${formatMushafNumber(currentAyah.ayahNumber, true)}`
    );

    if (wasActive && !manualMode && isSpeechRecognitionSupported()) {
      spokenOffsetRef.current = 0;
      engine.startListeningAfterEchoBuffer({
        delayMs: prefs.echoBufferMs,
        playReadyChime: true,
        resetTranscript: true,
      });
    } else if (wasActive) {
      engine.setState('listening');
    } else {
      engine.setState('idle');
    }
  };

  // --- Helper 4: الآية (Temporarily reveal/hide full current ayah) ---
  const handleToggleRevealAyah = () => {
    if (!currentAyah) return;
    const key = currentAyah.ayahKey;
    setTempRevealedAyahs((prev) => {
      const next = new Set(prev);
      if (next.has(key)) {
        next.delete(key);
      } else {
        next.add(key);
        registerAyahHelp(key);
        void hifzRepository.recordPeek(key);
      }
      return next;
    });
  };

  const pageMeta = getPageMeta(resolvedPage);
  const firstSurahMeta = ayahs[0] ? quranRepository.getSurahMeta(ayahs[0].surahNumber) : null;
  const isListening = engineSnap?.state === 'listening' && sessionActive && !manualMode;
  const isSheikh = engineSnap?.state === 'sheikh_reciting';
  const hasAnySkipped = skippedSet.size > 0;
  const currentAyahTempShown = currentAyah ? tempRevealedAyahs.has(currentAyah.ayahKey) : false;
  const totalWords = flatSlots.length;
  const revealedCount = revealedSet.size;

  return (
    <div className="space-y-4 pb-36 md:pb-24">
      <div role="status" aria-live="polite" aria-atomic="true" className="sr-only">
        {announcement}
      </div>

      {/* Compact active range trigger + quiet 1-line note */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-hairline bg-sheet/75 px-4 py-2.5 text-xs">
        <span className="text-ink-secondary">
          {firstSurahMeta ? `سورة ${firstSurahMeta.nameAr}` : 'المصحف الشريف'} · صفحة{' '}
          {formatMushafNumber(resolvedPage, useArabicIndic)}
        </span>
        <button
          type="button"
          onClick={() => setSettingsOpen(true)}
          className="min-h-[34px] rounded-lg px-2.5 text-accent font-medium hover:bg-accent-soft transition-colors cursor-pointer"
        >
          تغيير النطاق
        </button>
      </div>

      {/* Top Controls Strip */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
        <button
          type="button"
          onClick={handleToggleSession}
          disabled={loadingRange || ayahs.length === 0}
          className={`inline-flex min-h-[52px] w-full sm:w-auto items-center justify-center gap-2.5 rounded-xl px-5 text-sm font-medium transition-opacity cursor-pointer disabled:opacity-45 ${
            sessionActive
              ? 'border border-[var(--midad-accent)] bg-accent-soft text-accent'
              : 'bg-[var(--midad-accent)] text-[var(--midad-on-accent)] hover:opacity-90'
          }`}
        >
          {sessionActive ? (
            <>
              <Pause size={18} strokeWidth={1.6} />
              <span>إيقاف مؤقت</span>
            </>
          ) : (
            <>
              <Mic size={18} strokeWidth={1.6} />
              <span>{rangeComplete ? 'إعادة التسميع' : 'ابدأ التسميع بالصوت'}</span>
            </>
          )}
        </button>

        <div className="grid grid-cols-2 sm:flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              const next = !manualMode;
              setManualMode(next);
              if (next) engineRef.current?.stopMicImmediate();
            }}
            className={`inline-flex min-h-[48px] items-center justify-center gap-1.5 rounded-xl border px-3 text-xs cursor-pointer ${
              manualMode
                ? 'border-[var(--midad-accent)]/55 bg-accent-soft text-accent'
                : 'border-hairline bg-sheet text-ink-secondary'
            }`}
          >
            {manualMode ? <MicOff size={14} strokeWidth={1.5} /> : <Mic size={14} strokeWidth={1.5} />}
            <span>{manualMode ? 'يدوي' : 'صوتي'}</span>
          </button>

          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-hairline bg-sheet px-3.5 text-xs text-ink cursor-pointer"
          >
            <SlidersHorizontal size={15} strokeWidth={1.5} className="text-accent" />
            <span>إعدادات</span>
          </button>
        </div>
      </div>

      {/* Live Status Indicator */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs">
        <span className="inline-flex items-center gap-2 text-ink-secondary">
          <span
            className={`h-2 w-2 rounded-full ${
              isListening
                ? 'bg-[var(--midad-accent)] animate-pulse'
                : isSheikh
                  ? 'bg-[#5DA396] animate-pulse'
                  : 'bg-ink-muted/40'
            }`}
          />
          <span>
            {isListening
              ? 'الميكروفون يستمع — اقرأ بهدوء لتظهر الكلمات'
              : isSheikh
                ? 'تلاوة الشيخ جارية...'
                : manualMode
                  ? 'الوضع اليدوي — اضغط «كلمة» أو «أول حرف» للمتابعة'
                  : 'اضغط «ابدأ التسميع بالصوت» لفتح الميكروفون'}
          </span>
        </span>
        <span className="text-ink-muted tabular-nums">
          {formatMushafNumber(revealedCount, useArabicIndic)} / {formatMushafNumber(totalWords, useArabicIndic)} كلمة
        </span>
      </div>

      {hasAnySkipped && (
        <div
          role="status"
          className="rounded-xl border border-[#C97B63]/35 bg-[#C97B63]/10 px-4 py-2 text-xs text-[#C97B63]"
        >
          انتبه لكلمة هنا — يمكنك العودة إليها أو الضغط على «كلمة» لإظهارها.
        </div>
      )}

      {engineSnap?.errorMessageAr && (
        <div
          role="status"
          className="rounded-xl border border-hairline bg-sheet px-4 py-3 text-xs text-ink-secondary"
        >
          {engineSnap.errorMessageAr}
        </div>
      )}

      {rangeError && (
        <div
          role="alert"
          className="rounded-xl border border-[#C97B63]/40 bg-[#C97B63]/10 px-4 py-3 text-xs text-[#C97B63]"
        >
          {rangeError}
        </div>
      )}

      {/* Authentic Empty Mushaf Parchment Frame (CLS = 0) */}
      <section
        aria-label="صفحة التسميع الخالية"
        className="rounded-3xl border border-hairline-strong bg-sheet p-5 sm:p-8 shadow-[0_12px_36px_rgba(0,0,0,0.16)]"
      >
        {/* Subtle Page Orientation Header */}
        <div className="flex items-center justify-between gap-3 border-b border-hairline pb-3 mb-6 text-xs text-ink-muted">
          <span>{firstSurahMeta ? `سورة ${firstSurahMeta.nameAr}` : 'المصحف الشريف'}</span>
          <span>
            الجزء {formatMushafNumber(pageMeta.juz, useArabicIndic)}
          </span>
          <span className="tabular-nums">
            صفحة {formatMushafNumber(resolvedPage, useArabicIndic)}
          </span>
        </div>

        {loadingRange ? (
          <div className="space-y-4 py-6" aria-busy="true">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="h-9 rounded-lg bg-canvas border border-hairline animate-pulse" />
            ))}
          </div>
        ) : (
          <div
            dir="rtl"
            className="font-quran text-[24px] sm:text-[28px] leading-[2.55] text-justify [text-align-last:center] select-none"
          >
            {ayahGroups.map(({ayah, slots, startIdx, endIdx}, groupIdx) => {
              const ayahComplete =
                endIdx > startIdx &&
                slots.every((s) => revealedSet.has(s.globalIndex));
              const isTempShown = tempRevealedAyahs.has(ayah.ayahKey);
              const prevSurah = groupIdx > 0 ? ayahGroups[groupIdx - 1].ayah.surahNumber : ayah.surahNumber;
              const startsNewSurah = groupIdx > 0 && ayah.surahNumber !== prevSurah;
              const newSurahMeta = startsNewSurah
                ? quranRepository.getSurahMeta(ayah.surahNumber)
                : null;

              return (
                <React.Fragment key={ayah.ayahKey}>
                  {startsNewSurah && (
                    <div
                      role="separator"
                      aria-label={newSurahMeta ? `سورة ${newSurahMeta.nameAr}` : 'سورة جديدة'}
                      className="my-5 flex items-center gap-3 text-center font-editorial text-sm sm:text-base font-medium text-accent leading-normal"
                    >
                      <span className="h-px flex-1 bg-hairline-strong/75" aria-hidden="true" />
                      <span className="px-3 py-1 rounded-full border border-[var(--midad-accent)]/35 bg-accent-soft/50">
                        {newSurahMeta ? `سورة ${newSurahMeta.nameAr}` : ''}
                      </span>
                      <span className="h-px flex-1 bg-hairline-strong/75" aria-hidden="true" />
                    </div>
                  )}
                  {slots.map((slot) => {
                    const revealed = revealedSet.has(slot.globalIndex) || isTempShown;
                    const assisted = assistedSet.has(slot.globalIndex);
                    const hinted = hintedSet.has(slot.globalIndex);
                    const skipped = skippedSet.has(slot.globalIndex);
                    const isActiveCaret = !rangeComplete && wordCursor === slot.globalIndex;

                    return (
                      <span
                        key={slot.globalIndex}
                        className="relative inline-block mx-1 align-baseline"
                      >
                        {/* Exact Uthmanic width reserved invisibly when hidden -> ZERO CLS */}
                        <span
                          aria-hidden={!revealed}
                          className={`inline-block transition-opacity duration-200 motion-reduce:transition-none ${
                            revealed
                              ? 'opacity-100 text-ink'
                              : 'opacity-0 pointer-events-none'
                          }`}
                        >
                          {slot.token.raw}
                        </span>

                        {/* Hidden slot overlay (guides or pure blank paper); skipped slots are directly tappable */}
                        {!revealed &&
                          (skipped ? (
                            <button
                              type="button"
                              onClick={() => handleTapSkippedSlot(slot)}
                              aria-label="كلمة فائتة — اضغط لإظهارها"
                              title="اضغط لإظهار الكلمة"
                              className="absolute inset-x-0 bottom-[0.38em] top-[0.5em] rounded-sm flex items-center justify-center border-b-2 border-[#C97B63]/85 bg-[#C97B63]/12 hover:bg-[#C97B63]/20 transition-colors cursor-pointer"
                            >
                              {hinted && (
                                <span className="text-[19px] sm:text-[22px] text-accent font-editorial leading-none">
                                  {getFirstLetterHint(slot.token.raw)}
                                </span>
                              )}
                            </button>
                          ) : (
                            <span
                              aria-hidden="true"
                              className={`absolute inset-x-0 bottom-[0.42em] top-[0.55em] rounded-sm flex items-center justify-center ${
                                isActiveCaret
                                  ? 'border-b-2 border-[var(--midad-accent)] bg-accent-soft/45 animate-pulse'
                                  : prefs.revealStyle === 'guides'
                                    ? 'border-b border-hairline-strong/80'
                                    : 'border-b border-transparent'
                              }`}
                            >
                              {hinted && (
                                <span className="text-[19px] sm:text-[22px] text-accent font-editorial leading-none">
                                  {getFirstLetterHint(slot.token.raw)}
                                </span>
                              )}
                            </span>
                          ))}

                        {/* Subtle brass dot marking assisted word */}
                        {assisted && revealed && (
                          <span
                            aria-label="كلمة بمساعدة"
                            className="absolute -bottom-0.5 left-1/2 -translate-x-1/2 h-1.5 w-1.5 rounded-full bg-[var(--midad-accent)]"
                          />
                        )}
                      </span>
                    );
                  })}

                  {/* Ayah Number Medallion Ornament */}
                  {prefs.showAyahNumbers && (
                    <span
                      className={`inline-flex items-center justify-center mx-1.5 h-8 min-w-[2rem] px-1.5 rounded-full border text-sm font-sans tabular-nums align-middle transition-colors ${
                        ayahComplete
                          ? 'border-[var(--midad-accent)] bg-accent-soft text-accent'
                          : 'border-hairline text-ink-muted'
                      }`}
                    >
                      {formatMushafNumber(ayah.ayahNumber, useArabicIndic)}
                    </span>
                  )}
                </React.Fragment>
              );
            })}
          </div>
        )}
      </section>

      {/* Calm Revision Summary Banner on Completion */}
      {rangeComplete && (
        <div
          role="status"
          className="rounded-2xl border border-[#5DA396]/50 bg-[#5DA396]/10 px-5 py-4 text-center space-y-2"
        >
          <p className="font-editorial text-lg font-bold text-ink">
            أتممت التسميع بحمد الله
          </p>
          <p className="text-xs sm:text-sm text-ink-secondary">
            أظهرت {formatMushafNumber(selfRevealedCount, useArabicIndic)} كلمة بنفسك · استعنت بالمساعدة{' '}
            {formatMushafNumber(helpCount, useArabicIndic)} مرة · بدون أي درجات مخيفة
          </p>
          <div className="pt-1">
            <button
              type="button"
              onClick={() => resetRevealState(ayahs, prefs.showFirstWordStarter)}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[var(--midad-accent)]/60 bg-sheet px-5 text-xs font-medium text-accent cursor-pointer"
            >
              <RotateCcw size={15} strokeWidth={1.5} />
              <span>إعادة الصفحة خالية</span>
            </button>
          </div>
        </div>
      )}

      {/* Pinned Smart Assistance Bar (مساعدات الحفظ — 5 helpers, >= 48px, zero bottom-nav overlap) */}
      <div
        aria-label="مساعدات الحفظ"
        className="fixed md:sticky bottom-[calc(env(safe-area-inset-bottom,0px)+70px)] md:bottom-3 inset-x-0 md:inset-x-auto z-30 px-3 md:px-0 pointer-events-none"
      >
        <div className="mx-auto max-w-2xl rounded-2xl border border-hairline-strong bg-sheet/95 backdrop-blur-md p-1.5 shadow-[0_12px_32px_rgba(0,0,0,0.3)] pointer-events-auto">
          <div className="grid grid-cols-5 gap-1">
            <button
              type="button"
              disabled={!currentSlot}
              onClick={handleHintFirstLetter}
              className="min-h-[52px] rounded-xl flex flex-col items-center justify-center gap-1 text-[11px] text-ink-secondary hover:bg-canvas hover:text-accent disabled:opacity-35 cursor-pointer transition-colors"
            >
              <Lightbulb size={17} strokeWidth={1.45} />
              <span>أول حرف</span>
            </button>

            <button
              type="button"
              disabled={!currentSlot}
              onClick={handleRevealOneWord}
              className="min-h-[52px] rounded-xl flex flex-col items-center justify-center gap-1 text-[11px] text-ink-secondary hover:bg-canvas hover:text-accent disabled:opacity-35 cursor-pointer transition-colors"
            >
              <HelpCircle size={17} strokeWidth={1.45} />
              <span>كلمة</span>
            </button>

            <button
              type="button"
              disabled={!currentAyah}
              onClick={() => void handleAudioPrompt()}
              className="min-h-[52px] rounded-xl flex flex-col items-center justify-center gap-1 text-[11px] text-ink-secondary hover:bg-canvas hover:text-accent disabled:opacity-35 cursor-pointer transition-colors"
            >
              <Volume2 size={17} strokeWidth={1.45} />
              <span>استمع</span>
            </button>

            <button
              type="button"
              disabled={!currentAyah}
              onClick={handleToggleRevealAyah}
              className={`min-h-[52px] rounded-xl flex flex-col items-center justify-center gap-1 text-[11px] disabled:opacity-35 cursor-pointer transition-colors ${
                currentAyahTempShown
                  ? 'bg-accent-soft text-accent font-medium'
                  : 'text-ink-secondary hover:bg-canvas hover:text-accent'
              }`}
            >
              {currentAyahTempShown ? (
                <EyeOff size={17} strokeWidth={1.45} />
              ) : (
                <Eye size={17} strokeWidth={1.45} />
              )}
              <span>{currentAyahTempShown ? 'إخفاء' : 'الآية'}</span>
            </button>

            <button
              type="button"
              disabled={ayahs.length === 0}
              onClick={() =>
                currentAyah
                  ? handleResetAyah(currentAyah.ayahKey)
                  : resetRevealState(ayahs, prefs.showFirstWordStarter)
              }
              className="min-h-[52px] rounded-xl flex flex-col items-center justify-center gap-1 text-[11px] text-ink-secondary hover:bg-canvas hover:text-accent disabled:opacity-35 cursor-pointer transition-colors"
            >
              <RotateCcw size={17} strokeWidth={1.45} />
              <span>إعادة</span>
            </button>
          </div>
        </div>
      </div>

      {/* Collapsible Blank-Page Settings Sheet */}
      <AnimatePresence>
        {settingsOpen && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="إعدادات الصفحة الخالية"
            className="fixed inset-0 z-layer-sheet flex items-end md:items-center justify-center p-0 md:p-6"
          >
            <motion.div
              initial={{opacity: 0}}
              animate={{opacity: 1}}
              exit={{opacity: 0}}
              onClick={() => setSettingsOpen(false)}
              className="absolute inset-0 bg-black/55"
            />
            <motion.div
              initial={{y: 24, opacity: 0}}
              animate={{y: 0, opacity: 1}}
              exit={{y: 16, opacity: 0}}
              className="relative z-10 w-full md:max-w-lg max-h-[88dvh] bg-sheet border border-hairline rounded-t-2xl md:rounded-2xl flex flex-col overflow-hidden safe-pb"
            >
              <div className="flex items-center justify-between px-5 py-4 border-b border-hairline shrink-0">
                <h2 className="text-base font-medium text-ink">إعدادات التسميع على صفحة خالية</h2>
                <button
                  type="button"
                  onClick={() => setSettingsOpen(false)}
                  aria-label="إغلاق الإعدادات"
                  className="w-11 h-11 rounded-lg inline-flex items-center justify-center text-ink-muted hover:text-ink cursor-pointer"
                >
                  <X size={18} strokeWidth={1.5} />
                </button>
              </div>

              <div className="overflow-y-auto px-5 py-5 space-y-4 text-xs">
                <VoiceRangeSelector
                  rangeKind={prefs.rangeKind}
                  surahNumber={prefs.surahNumber}
                  fromAyah={prefs.fromAyah}
                  toAyah={prefs.toAyah}
                  pageNumber={prefs.pageNumber}
                  useArabicIndic={useArabicIndic}
                  disabled={sessionActive && isListening}
                  onChange={(patch) => onUpdatePrefs(patch)}
                />

                <p className="rounded-xl border border-hairline bg-canvas/70 px-3.5 py-2.5 text-[11px] text-ink-muted leading-relaxed">
                  يُعالج الصوت مباشرةً عبر خدمة المتصفح ولا يُسجَّل في خوادم مِداد. يقيس التعرّف الكلمات لا أحكام التجويد التفصيلية.
                </p>

                <div className="space-y-2">
                  <span className="text-ink font-medium block">شكل الصفحة الخالية</span>
                  <div className="grid grid-cols-2 gap-2">
                    {(
                      [
                        ['blank', 'فراغ خالص — صفحة بيضاء'],
                        ['guides', 'خطوط إرشادية باهتة'],
                      ] as const
                    ).map(([val, label]) => (
                      <button
                        key={val}
                        type="button"
                        onClick={() => onUpdatePrefs({revealStyle: val})}
                        className={`min-h-[48px] px-3 rounded-xl border cursor-pointer ${
                          prefs.revealStyle === val
                            ? 'border-[var(--midad-accent)] bg-accent-soft text-accent font-medium'
                            : 'border-hairline bg-canvas text-ink-secondary'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <button
                  type="button"
                  role="switch"
                  aria-checked={prefs.showAyahNumbers}
                  onClick={() => onUpdatePrefs({showAyahNumbers: !prefs.showAyahNumbers})}
                  className={`w-full min-h-[48px] px-4 rounded-xl border flex items-center justify-between cursor-pointer ${
                    prefs.showAyahNumbers
                      ? 'border-[var(--midad-accent)] bg-accent-soft text-accent'
                      : 'border-hairline bg-canvas text-ink-secondary'
                  }`}
                >
                  <span>إظهار أرقام الآيات</span>
                  <span>{prefs.showAyahNumbers ? 'مفعّل' : 'متوقف'}</span>
                </button>

                <button
                  type="button"
                  role="switch"
                  aria-checked={prefs.showFirstWordStarter}
                  onClick={() =>
                    onUpdatePrefs({showFirstWordStarter: !prefs.showFirstWordStarter})
                  }
                  className={`w-full min-h-[48px] px-4 rounded-xl border flex items-center justify-between cursor-pointer ${
                    prefs.showFirstWordStarter
                      ? 'border-[var(--midad-accent)] bg-accent-soft text-accent'
                      : 'border-hairline bg-canvas text-ink-secondary'
                  }`}
                >
                  <span>إظهار أول كلمة لكل آية كبداية</span>
                  <span>{prefs.showFirstWordStarter ? 'مفعّل' : 'متوقف'}</span>
                </button>

                <button
                  type="button"
                  role="switch"
                  aria-checked={prefs.autoRepeatOnTwoHelps}
                  onClick={() =>
                    onUpdatePrefs({autoRepeatOnTwoHelps: !prefs.autoRepeatOnTwoHelps})
                  }
                  className={`w-full min-h-[48px] px-4 rounded-xl border flex items-center justify-between cursor-pointer ${
                    prefs.autoRepeatOnTwoHelps
                      ? 'border-[var(--midad-accent)] bg-accent-soft text-accent'
                      : 'border-hairline bg-canvas text-ink-secondary'
                  }`}
                >
                  <span>إعادة الآية تلقائياً عند الاستعانة بأكثر من كلمتين</span>
                  <span>{prefs.autoRepeatOnTwoHelps ? 'مفعّل' : 'متوقف'}</span>
                </button>

                <label className="block space-y-1.5">
                  <span className="text-ink font-medium">القارئ لزر «استمع»</span>
                  <select
                    value={prefs.reciterId}
                    onChange={(e) => onUpdatePrefs({reciterId: e.target.value})}
                    className="min-h-[48px] w-full rounded-xl border border-hairline bg-canvas px-3 text-[16px] sm:text-sm text-ink"
                  >
                    {syncedReciters.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.nameAr} — {r.styleAr}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block space-y-1.5">
                  <span className="text-ink font-medium">لهجة محرك التعرّف</span>
                  <select
                    value={prefs.locale}
                    onChange={(e) => onUpdatePrefs({locale: e.target.value as SpeechLocale})}
                    className="min-h-[48px] w-full rounded-xl border border-hairline bg-canvas px-3 text-[16px] sm:text-sm text-ink"
                  >
                    <option value="ar-SA">العربية الفصحى (ar-SA)</option>
                    <option value="ar-EG">العربية المصرية (ar-EG)</option>
                  </select>
                </label>

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-ink font-medium">فاصل الصدى بعد صوت الشيخ</span>
                    <span dir="ltr" className="bidi-ltr text-accent tabular-nums">
                      {prefs.echoBufferMs}ms
                    </span>
                  </div>
                  <input
                    type="range"
                    min={250}
                    max={700}
                    step={25}
                    value={prefs.echoBufferMs}
                    onChange={(e) => onUpdatePrefs({echoBufferMs: Number(e.target.value)})}
                    className="midad-slider w-full cursor-pointer"
                  />
                </div>

                <MicTestPanel
                  locale={prefs.locale}
                  onBeforeStart={() => {
                    if (sessionActiveRef.current) {
                      engineRef.current?.pause();
                      setSessionActive(false);
                      sessionActiveRef.current = false;
                    }
                  }}
                />

                <button
                  type="button"
                  onClick={() => {
                    resetRevealState(ayahs, prefs.showFirstWordStarter);
                    setSettingsOpen(false);
                  }}
                  className="w-full min-h-[48px] rounded-xl border border-hairline-strong bg-canvas text-ink inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <RotateCcw size={15} strokeWidth={1.5} />
                  <span>إعادة إخفاء النطاق بالكامل</span>
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};
