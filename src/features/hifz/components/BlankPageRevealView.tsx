import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {AnimatePresence, motion} from 'framer-motion';
import {
  ChevronDown,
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
  buildDisplayWordTokens,
  getFirstLetterHint,
  normalizeArabicWord,
  resolveProgressiveTranscriptAlignment,
  tokenizeQuranText,
  type DisplayWordToken,
} from '../../../services/arabicMatcher';
import {
  VoiceRecitationEngine,
  diagnoseVoiceEnvironment,
  isSpeechRecognitionSupported,
  type VoiceEngineSnapshot,
  type VoiceEnvDiagnostics,
} from '../../../services/voiceRecitationEngine';
import type {AyahRecord} from '../../../types';
import {formatMushafNumber} from '../../../utils';
import {hifzRepository} from '../services/hifzRepository';
import {
  HUSARY_MUALLIM_LABEL_AR,
  loadHifzRangeAyahs,
  resolveHusaryMuallimUrls,
  type VoiceHifzPreferences,
} from '../utils/voiceHifzPrefs';
import {MicTestPanel} from './MicTestPanel';
import {VoiceRangeSelector} from './VoiceRangeSelector';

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
 * - Multi-alternative matching (maxAlternatives = 3) with 3-word anti-stuck lookahead.
 * - Every hidden/stuck word slot is directly tappable to reveal/skip in 1 tap.
 * - Audio prompts locked cleanly to Al-Husary Mu'allim (zero reciter dropdown).
 * - Simplified Settings sheet (<= 5 calm controls).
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

  useEffect(() => {
    if (!settingsOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSettingsOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [settingsOpen]);
  const [manualMode, setManualMode] = useState(() => !isSpeechRecognitionSupported());

  const [revealedSet, setRevealedSet] = useState<Set<number>>(() => new Set());
  const [assistedSet, setAssistedSet] = useState<Set<number>>(() => new Set());
  const [hintedSet, setHintedSet] = useState<Set<number>>(() => new Set());
  const [skippedSet, setSkippedSet] = useState<Set<number>>(() => new Set());
  const [tempRevealedAyahs, setTempRevealedAyahs] = useState<Set<string>>(() => new Set());
  const [wordCursor, setWordCursor] = useState(0);
  const [selfRevealedCount, setSelfRevealedCount] = useState(0);
  const [helpCount, setHelpCount] = useState(0);
  const [lastHeardText, setLastHeardText] = useState('');
  const [lastMatchSummary, setLastMatchSummary] = useState<{
    matched: boolean;
    matchedCount: number;
    tokens: string[];
  } | null>(null);
  const [showHeardDebug, setShowHeardDebug] = useState(false);
  const ayahHelpCountsRef = useRef<Record<string, number>>({});
  const [sessionActive, setSessionActive] = useState(false);
  const [rangeComplete, setRangeComplete] = useState(false);
  const [announcement, setAnnouncement] = useState('');

  const engineRef = useRef<VoiceRecitationEngine | null>(null);
  const [engineSnap, setEngineSnap] = useState<VoiceEngineSnapshot | null>(null);
  const [envDiag, setEnvDiag] = useState<VoiceEnvDiagnostics | null>(null);
  const [envNoticeDismissed, setEnvNoticeDismissed] = useState(false);

  useEffect(() => {
    let active = true;
    void diagnoseVoiceEnvironment().then((res) => {
      if (active) setEnvDiag(res);
    });
    return () => {
      active = false;
    };
  }, []);

  const cursorRef = useRef(0);
  const turnStartCursorRef = useRef(0);
  const revealedRef = useRef<Set<number>>(new Set());
  const skippedRef = useRef<Set<number>>(new Set());
  const selfRevealedCountRef = useRef(0);
  const flatTokensRef = useRef<DisplayWordToken[]>([]);
  const flatSlotsRef = useRef<FlatWordSlot[]>([]);
  const sessionActiveRef = useRef(false);
  const prefsRef = useRef(prefs);
  prefsRef.current = prefs;
  sessionActiveRef.current = sessionActive;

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
    return {ayahGroups: groups, flatSlots: slots, ayahWordRanges: ranges};
  }, [ayahs]);

  const resetRevealState = useCallback(
    (sourceAyahs: AyahRecord[], showStarter: boolean) => {
      const initialRevealed = new Set<number>();
      let g = 0;
      sourceAyahs.forEach((ay) => {
        const toks = buildDisplayWordTokens(ay.textUthmani);
        if (showStarter && toks.length > 0) initialRevealed.add(g);
        g += toks.length;
      });

      let firstHidden = 0;
      while (initialRevealed.has(firstHidden) && firstHidden < g) firstHidden += 1;

      revealedRef.current = initialRevealed;
      skippedRef.current = new Set();
      cursorRef.current = firstHidden;
      turnStartCursorRef.current = firstHidden;
      selfRevealedCountRef.current = 0;

      setRevealedSet(initialRevealed);
      setAssistedSet(new Set());
      setHintedSet(new Set());
      setSkippedSet(new Set());
      setTempRevealedAyahs(new Set());
      setWordCursor(firstHidden);
      setSelfRevealedCount(0);
      setHelpCount(0);
      setLastHeardText('');
      setLastMatchSummary(null);
      ayahHelpCountsRef.current = {};
      setRangeComplete(false);
      engineRef.current?.resetTranscript();
    },
    []
  );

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

  const processTranscript = useCallback(
    (combinedTranscript: string, alternatives?: string[]) => {
      if (combinedTranscript) setLastHeardText(combinedTranscript);
      const tokens = flatTokensRef.current;
      if (tokens.length === 0 || cursorRef.current >= tokens.length) return;

      const alts =
        alternatives && alternatives.length > 0 ? alternatives : [combinedTranscript];
      const alignment = resolveProgressiveTranscriptAlignment(
        tokens,
        turnStartCursorRef.current,
        cursorRef.current,
        alts
      );

      // Keep turnStartCursor synced when SpeechRecognition starts a fresh segment
      turnStartCursorRef.current = alignment.nextTurnStartCursor;

      // Track newly revealed / skipped indices monotonically without shrinking revealed words
      const newlyAdded: number[] = [];
      for (const idx of alignment.newlyMatchedIndices) {
        if (!revealedRef.current.has(idx)) {
          newlyAdded.push(idx);
        }
      }
      const newlySkipped: number[] = [];
      for (const idx of alignment.skippedIndices) {
        if (!revealedRef.current.has(idx) && !skippedRef.current.has(idx)) {
          newlySkipped.push(idx);
        }
      }

      setLastMatchSummary({
        matched: alignment.newlyMatchedIndices.length > 0,
        matchedCount: alignment.newlyMatchedIndices.length,
        tokens: alignment.spokenTokens,
      });

      if (newlyAdded.length > 0 || newlySkipped.length > 0 || alignment.nextCursor > cursorRef.current) {
        const nextRevealed = new Set(revealedRef.current);
        for (const idx of newlyAdded) nextRevealed.add(idx);

        const nextSkipped = new Set(skippedRef.current);
        for (const idx of alignment.newlyMatchedIndices) nextSkipped.delete(idx);
        for (const idx of newlySkipped) nextSkipped.add(idx);

        // Advance cursor synchronously past any revealed or newly skipped slots
        let nextCur = Math.max(cursorRef.current, alignment.nextCursor);
        while (nextRevealed.has(nextCur) && nextCur < tokens.length) nextCur += 1;

        revealedRef.current = nextRevealed;
        skippedRef.current = nextSkipped;
        cursorRef.current = nextCur;

        if (newlyAdded.length > 0) {
          selfRevealedCountRef.current += newlyAdded.length;
          setSelfRevealedCount(selfRevealedCountRef.current);
        }

        setRevealedSet(nextRevealed);
        setSkippedSet(nextSkipped);
        setWordCursor(nextCur);

        if (newlySkipped.length > 0) setAnnouncement('انتبه لكلمة هنا');
        if (alignment.completed || nextCur >= tokens.length) {
          markRangeFinished();
        }
      }
    },
    [markRangeFinished]
  );

  useEffect(() => {
    const engine = new VoiceRecitationEngine({
      onStateChange: (snap) => {
        setEngineSnap(snap);
        if (snap.manualFallbackRequired) setManualMode(true);
      },
      onTranscript: (combined, _finalText, _interimText, alternatives) => {
        processTranscript(combined, alternatives);
      },
      onListeningTimeout: () => {
        if (sessionActiveRef.current && cursorRef.current < flatTokensRef.current.length) {
          turnStartCursorRef.current = cursorRef.current;
          engine.startListeningAfterEchoBuffer({
            delayMs: 300,
            playReadyChime: false,
            resetTranscript: true,
          });
        }
      },
    });
    engineRef.current = engine;
    setEngineSnap(engine.getSnapshot());

    const onVisibility = () => {
      if (document.visibilityState !== 'visible') {
        engine.pause();
        setSessionActive(false);
        sessionActiveRef.current = false;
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
      locale: 'ar-SA',
      echoBufferMs: 400,
      chimesEnabled: prefs.smartGuidanceEnabled,
      voiceGuidanceEnabled: false,
    });
  }, [prefs.smartGuidanceEnabled]);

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
    if (rangeComplete) resetRevealState(ayahs, prefs.showFirstWordStarter);
    setSessionActive(true);
    sessionActiveRef.current = true;
    turnStartCursorRef.current = cursorRef.current;

    if (manualMode || !isSpeechRecognitionSupported()) {
      engine.setState('listening', 'الوضع اليدوي مفعّل — استعمل أزرار المساعدة');
      return;
    }
    engine.startListeningAfterEchoBuffer({
      delayMs: 300,
      playReadyChime: prefs.smartGuidanceEnabled,
      announcementAr: 'ابدأ التسميع بالصوت',
      resetTranscript: true,
    });
  };

  const handleResetAyah = useCallback(
    (ayahKey: string) => {
      const range = ayahWordRanges.get(ayahKey);
      if (!range) return;
      const nextRevealed = new Set(revealedRef.current);
      for (let i = range.start; i < range.end; i += 1) {
        if (!(prefsRef.current.showFirstWordStarter && i === range.start)) nextRevealed.delete(i);
      }
      revealedRef.current = nextRevealed;
      setRevealedSet(nextRevealed);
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
      const nextSkipped = new Set(skippedRef.current);
      for (let i = range.start; i < range.end; i += 1) nextSkipped.delete(i);
      skippedRef.current = nextSkipped;
      setSkippedSet(nextSkipped);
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
      turnStartCursorRef.current = targetStart;
      setWordCursor(targetStart);
      setRangeComplete(false);
      setLastMatchSummary(null);
      engineRef.current?.resetTranscript();
      setAnnouncement('أُعيد إخفاء الآية للمحاولة من جديد');
    },
    [ayahWordRanges]
  );

  const registerAyahHelp = useCallback((ayahKey: string) => {
    setHelpCount((c) => c + 1);
    ayahHelpCountsRef.current[ayahKey] = (ayahHelpCountsRef.current[ayahKey] ?? 0) + 1;
  }, []);

  const handleHintFirstLetter = () => {
    if (!currentSlot) return;
    setHintedSet((prev) => new Set(prev).add(currentSlot.globalIndex));
    registerAyahHelp(currentSlot.ayahKey);
    void hifzRepository.recordPeek(currentSlot.ayahKey);
    setAnnouncement(`أول حرف: ${getFirstLetterHint(currentSlot.token.raw)}`);
  };

  // Allow tapping ANY hidden/stuck word directly on the page to reveal/skip it in 1 tap
  const handleTapHiddenSlot = (slot: FlatWordSlot) => {
    const idx = slot.globalIndex;
    const nextRevealed = new Set(revealedRef.current);
    nextRevealed.add(idx);
    revealedRef.current = nextRevealed;
    setRevealedSet(nextRevealed);

    const nextSkipped = new Set(skippedRef.current);
    nextSkipped.delete(idx);
    skippedRef.current = nextSkipped;
    setSkippedSet(nextSkipped);

    if (idx === cursorRef.current) {
      let nextCur = idx + 1;
      while (nextRevealed.has(nextCur) && nextCur < flatTokensRef.current.length) nextCur += 1;
      cursorRef.current = nextCur;
      turnStartCursorRef.current = nextCur;
      setWordCursor(nextCur);
      if (nextCur >= flatTokensRef.current.length) {
        window.setTimeout(() => markRangeFinished(), 150);
      }
    }
    setAssistedSet((prev) => new Set(prev).add(idx));
    registerAyahHelp(slot.ayahKey);
    void hifzRepository.recordPeek(slot.ayahKey);
    setAnnouncement(`كُشفت الكلمة: ${slot.token.raw}`);
  };

  const handleRevealOneWord = () => {
    if (!currentSlot) return;
    handleTapHiddenSlot(currentSlot);
  };

  const handleAudioPrompt = async () => {
    const engine = engineRef.current;
    if (!engine || !currentAyah) return;
    audioEngine.pause();
    const urls = resolveHusaryMuallimUrls(currentAyah.surahNumber, currentAyah.ayahNumber);
    const wasActive = sessionActiveRef.current;
    registerAyahHelp(currentAyah.ayahKey);

    const res = await engine.playSheikhAyah(
      urls,
      prefs.playbackRate,
      `استماع للآية ${formatMushafNumber(currentAyah.ayahNumber, true)}`
    );
    if (!res.completed) {
      onToast?.('تعذّر تشغيل صوت الشيخ الحصري مؤقتاً.');
    }

    if (wasActive && !manualMode && isSpeechRecognitionSupported()) {
      turnStartCursorRef.current = cursorRef.current;
      engine.startListeningAfterEchoBuffer({
        delayMs: 400,
        playReadyChime: prefs.smartGuidanceEnabled,
        resetTranscript: true,
      });
    } else if (wasActive) {
      engine.setState('listening');
    } else {
      engine.setState('idle');
    }
  };

  const handleToggleRevealAyah = () => {
    if (!currentAyah) return;
    const key = currentAyah.ayahKey;
    setTempRevealedAyahs((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else {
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
    <div className="space-y-4 pb-44 md:pb-24">
      <div role="status" aria-live="polite" aria-atomic="true" className="sr-only">
        {announcement}
      </div>

      {/* Top Locked Qari Label & Settings */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-hairline bg-sheet/80 px-4 py-2.5 text-xs">
        <span className="text-ink-secondary truncate">
          {firstSurahMeta ? `سورة ${firstSurahMeta.nameAr}` : 'المصحف الشريف'} · صفحة{' '}
          {formatMushafNumber(resolvedPage, useArabicIndic)}
        </span>
        <button
          type="button"
          onClick={() => setSettingsOpen(true)}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-2.5 text-accent font-medium hover:bg-accent-soft transition-colors cursor-pointer"
        >
          <SlidersHorizontal size={14} strokeWidth={1.5} />
          <span>الإعدادات</span>
        </button>
      </div>

      {/* Primary Action Button */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
        <button
          type="button"
          onClick={handleToggleSession}
          disabled={loadingRange || ayahs.length === 0}
          className={`inline-flex min-h-[56px] w-full sm:w-auto items-center justify-center gap-2.5 rounded-xl px-6 text-sm sm:text-base font-medium transition-opacity cursor-pointer disabled:opacity-45 ${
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

        <button
          type="button"
          onClick={() => {
            const next = !manualMode;
            setManualMode(next);
            if (next) engineRef.current?.stopMicImmediate();
          }}
          className={`inline-flex min-h-[52px] items-center justify-center gap-1.5 rounded-xl border px-4 text-xs cursor-pointer ${
            manualMode
              ? 'border-[var(--midad-accent)]/55 bg-accent-soft text-accent'
              : 'border-hairline bg-sheet text-ink-secondary'
          }`}
        >
          {manualMode ? <MicOff size={15} strokeWidth={1.5} /> : <Mic size={15} strokeWidth={1.5} />}
          <span>{manualMode ? 'الوضع اليدوي' : 'الميكروفون جاهز'}</span>
        </button>
      </div>

      {/* Honest Environment Warning Banner (iframe / insecure HTTP / denied mic / unsupported browser) */}
      {!envNoticeDismissed &&
        !manualMode &&
        envDiag &&
        (!envDiag.speechSupported ||
          !envDiag.isSecureContext ||
          envDiag.micPermission === 'denied' ||
          envDiag.inIframe) && (
          <div
            role="status"
            className="rounded-2xl border border-[#C97B63]/40 bg-[#C97B63]/10 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs text-ink"
          >
            <p className="text-[#C97B63] leading-relaxed">
              {!envDiag.speechSupported
                ? 'المتصفح الحالي لا يدعم التعرّف الصوتي العربي المباشر. يمكنك استخدام الوضع اليدوي بهدوء.'
                : !envDiag.isSecureContext
                  ? 'يتطلّب الميكروفون اتصالاً آمناً (HTTPS). انتقل للوضع اليدوي أو افتح الرابط الآمن.'
                  : envDiag.micPermission === 'denied'
                    ? 'إذن الميكروفون مرفوض في إعدادات المتصفح. فعّل الإذن أو انتقل للوضع اليدوي.'
                    : 'التطبيق يعمل داخل إطار مضمّن (iframe) وقد يحجب المتصفح الميكروفون هنا. يمكنك تجربة التسميع أو التحويل للوضع اليدوي.'}
            </p>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setManualMode(true);
                  engineRef.current?.stopMicImmediate();
                }}
                className="min-h-[44px] px-4 rounded-xl border border-[var(--midad-accent)]/60 bg-sheet text-accent font-medium cursor-pointer"
              >
                الوضع اليدوي
              </button>
              <button
                type="button"
                aria-label="إخفاء التنبيه"
                onClick={() => setEnvNoticeDismissed(true)}
                className="w-10 h-10 rounded-xl border border-hairline bg-sheet inline-flex items-center justify-center text-ink-muted cursor-pointer"
              >
                <X size={15} strokeWidth={1.5} />
              </button>
            </div>
          </div>
        )}

      {/* Always-Visible Compact Live Transparency Strip */}
      <div
        role="status"
        aria-live="polite"
        className="rounded-xl border border-hairline bg-sheet px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
      >
        <div className="min-w-0 flex-1 space-y-0.5">
          <span className="inline-flex items-center gap-2 text-[11px] text-ink-secondary">
            <span
              className={`h-2 w-2 rounded-full shrink-0 ${
                engineSnap?.errorMessageAr
                  ? 'bg-[#C97B63]'
                  : engineSnap?.combinedTranscript
                    ? 'bg-[#5DA396]'
                    : isListening
                      ? 'bg-[var(--midad-accent)] animate-pulse'
                      : isSheikh
                        ? 'bg-[#5DA396] animate-pulse'
                        : 'bg-ink-muted/40'
              }`}
            />
            <span>
              {engineSnap?.errorMessageAr
                ? `تعذّر الوصول للميكروفون (${engineSnap.errorCode ?? 'خطأ'})`
                : engineSnap?.combinedTranscript
                  ? 'التقط كلاماً'
                  : engineSnap?.isSpeechActive
                    ? 'سمع صوتاً'
                    : isListening
                      ? 'يستمع الآن — تكلّم بوضوح'
                      : engineSnap?.state === 'starting_mic'
                        ? 'جاري تشغيل الميكروفون...'
                        : isSheikh
                          ? 'تلاوة الشيخ الحصري جارية...'
                          : manualMode
                            ? 'الوضع اليدوي — اضغط «كلمة» أو على أي فراغ لإظهاره'
                            : 'اضغط «ابدأ التسميع بالصوت» لفتح الميكروفون'}
            </span>
          </span>
          {!manualMode && (
            <p className="text-xs text-ink truncate">
              <span className="text-ink-muted">سمعت الآن: </span>
              <span>{engineSnap?.combinedTranscript || lastHeardText || '—'}</span>
            </p>
          )}
        </div>
        <span className="text-ink-muted tabular-nums shrink-0">
          {formatMushafNumber(revealedCount, useArabicIndic)} / {formatMushafNumber(totalWords, useArabicIndic)} كلمة
        </span>
      </div>

      {/* Collapsible "ماذا سمع الميكروفون؟" Strip */}
      {(lastHeardText || engineSnap?.combinedTranscript || Boolean(engineSnap?.errorMessageAr)) && (
        <div className="px-1">
          <button
            type="button"
            aria-expanded={showHeardDebug}
            onClick={() => setShowHeardDebug((v) => !v)}
            className="inline-flex min-h-[36px] items-center gap-1.5 text-[11px] text-ink-muted hover:text-accent cursor-pointer"
          >
            <span>ماذا سمع الميكروفون؟</span>
            <ChevronDown
              size={13}
              strokeWidth={1.5}
              className={`transition-transform ${showHeardDebug ? 'rotate-180' : ''}`}
            />
          </button>
          {showHeardDebug && (() => {
            const rawHeard = engineSnap?.combinedTranscript || lastHeardText || '';
            const normHeardTokens =
              lastMatchSummary?.tokens.length
                ? lastMatchSummary.tokens
                : tokenizeQuranText(rawHeard);
            const expectedRaw = currentSlot?.token.raw ?? '—';
            const expectedNorm = currentSlot
              ? normalizeArabicWord(currentSlot.token.raw) || currentSlot.token.normalized
              : '—';
            const isMatched = Boolean(lastMatchSummary?.matched || revealedCount > 0);
            return (
              <div className="mt-1 rounded-xl border border-hairline bg-sheet px-3.5 py-2.5 text-[11px] space-y-1.5 leading-relaxed">
                {currentSlot && (
                  <p className="text-ink-secondary">
                    <span className="text-ink-muted">المتوقع الآن: </span>
                    <span className="font-quran text-sm text-ink">{expectedRaw}</span>
                    <span className="text-ink-muted"> ← </span>
                    <span className="text-accent">{expectedNorm}</span>
                  </p>
                )}
                <p className="text-ink-secondary">
                  <span className="text-ink-muted">المسموع (آخر كلمات): </span>
                  <span className="text-ink">{rawHeard || 'لم يُلتقط نص بعد'}</span>
                  {normHeardTokens.length > 0 && (
                    <span className="block text-ink-muted mt-0.5">
                      [{normHeardTokens.slice(-8).join('، ')}]
                    </span>
                  )}
                </p>
                <p className="text-ink-secondary">
                  <span className="text-ink-muted">نتيجة التطابق: </span>
                  <span className={isMatched ? 'text-[#5DA396] font-medium' : 'text-[#C97B63] font-medium'}>
                    {isMatched ? 'مطابق' : 'غير مطابق'}
                  </span>
                  <span className="text-ink-muted tabular-nums">
                    {' '}
                    ({formatMushafNumber(revealedCount, useArabicIndic)} /{' '}
                    {formatMushafNumber(totalWords, useArabicIndic)} كلمة)
                  </span>
                </p>
              </div>
            );
          })()}
        </div>
      )}

      {hasAnySkipped && (
        <div
          role="status"
          className="rounded-xl border border-[#C97B63]/35 bg-[#C97B63]/10 px-4 py-2 text-xs text-[#C97B63]"
        >
          تم تجاوز كلمة غير واضحة — اضغط على الفراغ المظلّل لإظهارها في لمسة واحدة.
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

      {/* Empty Mushaf Frame (CLS = 0) */}
      <section
        aria-label="صفحة التسميع الخالية"
        className="rounded-3xl border border-hairline-strong bg-sheet p-5 sm:p-8 shadow-[0_12px_36px_rgba(0,0,0,0.16)]"
      >
        <div className="flex items-center justify-between gap-3 border-b border-hairline pb-3 mb-6 text-xs text-ink-muted">
          <span>{firstSurahMeta ? `سورة ${firstSurahMeta.nameAr}` : 'المصحف الشريف'}</span>
          <span>الجزء {formatMushafNumber(pageMeta.juz, useArabicIndic)}</span>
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
                endIdx > startIdx && slots.every((s) => revealedSet.has(s.globalIndex));
              const isTempShown = tempRevealedAyahs.has(ayah.ayahKey);
              const prevSurah =
                groupIdx > 0 ? ayahGroups[groupIdx - 1].ayah.surahNumber : ayah.surahNumber;
              const startsNewSurah = groupIdx > 0 && ayah.surahNumber !== prevSurah;
              const ayahSurahMeta = quranRepository.getSurahMeta(ayah.surahNumber);
              const showBasmala =
                ayah.ayahNumber === 1 && Boolean(ayahSurahMeta?.bismillahPre);

              return (
                <React.Fragment key={ayah.ayahKey}>
                  {startsNewSurah && (
                    <div
                      role="separator"
                      className="my-5 flex items-center gap-3 text-center font-editorial text-sm sm:text-base font-medium text-accent leading-normal"
                    >
                      <span className="h-px flex-1 bg-hairline-strong/75" aria-hidden="true" />
                      <span className="px-3 py-1 rounded-full border border-[var(--midad-accent)]/35 bg-accent-soft/50">
                        {ayahSurahMeta ? `سورة ${ayahSurahMeta.nameAr}` : ''}
                      </span>
                      <span className="h-px flex-1 bg-hairline-strong/75" aria-hidden="true" />
                    </div>
                  )}
                  {showBasmala && (
                    <div
                      aria-label="البسملة"
                      className="mb-3 mt-1 text-center font-quran text-[20px] sm:text-[23px] leading-[1.9] text-ink-secondary/90"
                    >
                      بِسْمِ ٱللَّهِ ٱلرَّحْمَـٰنِ ٱلرَّحِيمِ
                    </div>
                  )}
                  {slots.map((slot) => {
                    const revealed = revealedSet.has(slot.globalIndex) || isTempShown;
                    const assisted = assistedSet.has(slot.globalIndex);
                    const hinted = hintedSet.has(slot.globalIndex);
                    const skipped = skippedSet.has(slot.globalIndex);
                    const isActiveCaret = !rangeComplete && wordCursor === slot.globalIndex;

                    return (
                      <span key={slot.globalIndex} className="relative inline-block mx-1 align-baseline">
                        <span
                          aria-hidden={!revealed}
                          className={`inline-block transition-opacity duration-200 motion-reduce:transition-none ${
                            revealed ? 'opacity-100 text-ink' : 'opacity-0 pointer-events-none'
                          }`}
                        >
                          {slot.token.raw}
                        </span>

                        {/* EVERY hidden/stuck word is directly tappable in 1 tap so user never stalls */}
                        {!revealed && (
                          <button
                            type="button"
                            onClick={() => handleTapHiddenSlot(slot)}
                            aria-label={skipped ? 'كلمة فائتة — اضغط لإظهارها' : 'اضغط لإظهار الكلمة'}
                            className={`absolute inset-x-0 bottom-[0.38em] top-[0.5em] rounded-sm flex items-center justify-center transition-colors cursor-pointer ${
                              skipped
                                ? 'border-b-2 border-[#C97B63]/85 bg-[#C97B63]/14 hover:bg-[#C97B63]/22'
                                : isActiveCaret
                                  ? 'border-b-2 border-[var(--midad-accent)] bg-accent-soft/45 animate-pulse'
                                  : prefs.revealStyle === 'guides'
                                    ? 'border-b border-hairline-strong/80 hover:bg-accent-soft/25'
                                    : 'border-b border-transparent hover:bg-accent-soft/20'
                            }`}
                          >
                            {hinted && (
                              <span className="text-[19px] sm:text-[22px] text-accent font-editorial leading-none">
                                {getFirstLetterHint(slot.token.raw)}
                              </span>
                            )}
                          </button>
                        )}

                        {assisted && revealed && (
                          <span
                            aria-label="كلمة بمساعدة"
                            className="absolute -bottom-0.5 left-1/2 -translate-x-1/2 h-1.5 w-1.5 rounded-full bg-[var(--midad-accent)]"
                          />
                        )}
                      </span>
                    );
                  })}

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

      {rangeComplete && (
        <div
          role="status"
          className="rounded-2xl border border-[#5DA396]/50 bg-[#5DA396]/10 px-5 py-4 text-center space-y-2"
        >
          <p className="font-editorial text-lg font-bold text-ink">أتممت التسميع بحمد الله</p>
          <p className="text-xs sm:text-sm text-ink-secondary">
            أظهرت {formatMushafNumber(selfRevealedCount, useArabicIndic)} كلمة بنفسك · استعنت بالمساعدة{' '}
            {formatMushafNumber(helpCount, useArabicIndic)} مرة
          </p>
          <button
            type="button"
            onClick={() => resetRevealState(ayahs, prefs.showFirstWordStarter)}
            className="inline-flex min-h-[48px] items-center gap-2 rounded-xl border border-[var(--midad-accent)]/60 bg-sheet px-5 text-xs font-medium text-accent cursor-pointer"
          >
            <RotateCcw size={15} strokeWidth={1.5} />
            <span>إعادة الصفحة خالية</span>
          </button>
        </div>
      )}

      {/* Pinned Smart Assistance Dock aligned cleanly above bottom nav */}
      <div
        aria-label="مساعدات الحفظ"
        className="fixed md:sticky bottom-[calc(var(--bottom-stack-h,70px)+8px)] md:bottom-3 inset-x-0 md:inset-x-auto z-30 px-3 md:px-0 pointer-events-none"
      >
        <div className="mx-auto max-w-2xl rounded-2xl border border-hairline-strong bg-sheet/95 backdrop-blur-md p-1.5 shadow-[0_12px_32px_rgba(0,0,0,0.3)] pointer-events-auto">
          <div className="grid grid-cols-5 gap-1">
            <button
              type="button"
              disabled={!currentSlot}
              onClick={handleHintFirstLetter}
              className="min-h-[52px] rounded-xl flex flex-col items-center justify-center gap-1 text-[11px] text-ink-secondary hover:bg-canvas hover:text-accent disabled:opacity-35 cursor-pointer"
            >
              <Lightbulb size={17} strokeWidth={1.45} />
              <span>أول حرف</span>
            </button>
            <button
              type="button"
              disabled={!currentSlot}
              onClick={handleRevealOneWord}
              className="min-h-[52px] rounded-xl flex flex-col items-center justify-center gap-1 text-[11px] text-ink-secondary hover:bg-canvas hover:text-accent disabled:opacity-35 cursor-pointer"
            >
              <HelpCircle size={17} strokeWidth={1.45} />
              <span>تخطي كلمة</span>
            </button>
            <button
              type="button"
              disabled={!currentAyah}
              onClick={() => void handleAudioPrompt()}
              className="min-h-[52px] rounded-xl flex flex-col items-center justify-center gap-1 text-[11px] text-ink-secondary hover:bg-canvas hover:text-accent disabled:opacity-35 cursor-pointer"
            >
              <Volume2 size={17} strokeWidth={1.45} />
              <span>استمع</span>
            </button>
            <button
              type="button"
              disabled={!currentAyah}
              onClick={handleToggleRevealAyah}
              className={`min-h-[52px] rounded-xl flex flex-col items-center justify-center gap-1 text-[11px] disabled:opacity-35 cursor-pointer ${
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
              className="min-h-[52px] rounded-xl flex flex-col items-center justify-center gap-1 text-[11px] text-ink-secondary hover:bg-canvas hover:text-accent disabled:opacity-35 cursor-pointer"
            >
              <RotateCcw size={17} strokeWidth={1.45} />
              <span>إعادة</span>
            </button>
          </div>
        </div>
      </div>

      {/* Simplified Settings Sheet — STRICTLY <= 5 CONTROLS */}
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
                <h2 className="text-base font-medium text-ink">إعدادات المختبر</h2>
                <button
                  type="button"
                  onClick={() => setSettingsOpen(false)}
                  aria-label="إغلاق الإعدادات"
                  className="w-11 h-11 rounded-lg inline-flex items-center justify-center text-ink-muted hover:text-ink cursor-pointer"
                >
                  <X size={18} strokeWidth={1.5} />
                </button>
              </div>

              <div className="overflow-y-auto px-5 py-5 space-y-5 text-xs">
                {/* 1. الموضع */}
                <div className="space-y-2">
                  <span className="text-sm font-medium text-ink block">١. الموضع</span>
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
                </div>

                {/* 2. طريقة الإخفاء */}
                <div className="space-y-2">
                  <span className="text-sm font-medium text-ink block">٢. طريقة الإخفاء</span>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      aria-pressed={!prefs.showFirstWordStarter}
                      onClick={() => onUpdatePrefs({showFirstWordStarter: false})}
                      className={`min-h-[52px] rounded-xl border cursor-pointer ${
                        !prefs.showFirstWordStarter
                          ? 'border-[var(--midad-accent)] bg-accent-soft text-accent font-medium'
                          : 'border-hairline bg-canvas text-ink-secondary'
                      }`}
                    >
                      إخفاء كامل
                    </button>
                    <button
                      type="button"
                      aria-pressed={prefs.showFirstWordStarter}
                      onClick={() => onUpdatePrefs({showFirstWordStarter: true})}
                      className={`min-h-[52px] rounded-xl border cursor-pointer ${
                        prefs.showFirstWordStarter
                          ? 'border-[var(--midad-accent)] bg-accent-soft text-accent font-medium'
                          : 'border-hairline bg-canvas text-ink-secondary'
                      }`}
                    >
                      أول كلمة مساعدة
                    </button>
                  </div>
                </div>

                {/* 3. سرعة الحصري */}
                <div className="space-y-2">
                  <span className="text-sm font-medium text-ink block">٣. سرعة الحصري</span>
                  <p className="text-[11px] text-ink-muted">القارئ: {HUSARY_MUALLIM_LABEL_AR}</p>
                  <div className="grid grid-cols-2 gap-2">
                    {(
                      [
                        [1.0, 'عادي', '1.0x'],
                        [0.85, 'أبطأ', '0.85x'],
                      ] as const
                    ).map(([spd, labelAr, rateLabel]) => (
                      <button
                        key={spd}
                        type="button"
                        aria-pressed={prefs.playbackRate === spd}
                        onClick={() => onUpdatePrefs({playbackRate: spd})}
                        className={`min-h-[52px] rounded-xl border inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                          prefs.playbackRate === spd
                            ? 'border-[var(--midad-accent)] bg-accent-soft text-accent font-medium'
                            : 'border-hairline bg-canvas text-ink-secondary'
                        }`}
                      >
                        <span>{labelAr}</span>
                        <span dir="ltr" className="bidi-ltr tabular-nums">{rateLabel}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* 4. الخيارات الذكية */}
                <div className="space-y-2">
                  <span className="text-sm font-medium text-ink block">٤. الخيارات الذكية</span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={prefs.smartGuidanceEnabled}
                    onClick={() =>
                      onUpdatePrefs({smartGuidanceEnabled: !prefs.smartGuidanceEnabled})
                    }
                    className={`w-full min-h-[52px] px-4 rounded-xl border flex items-center justify-between cursor-pointer ${
                      prefs.smartGuidanceEnabled
                        ? 'border-[var(--midad-accent)] bg-accent-soft text-accent font-medium'
                        : 'border-hairline bg-canvas text-ink-secondary'
                    }`}
                  >
                    <span>التوجيه الصوتي والاهتزاز</span>
                    <span>{prefs.smartGuidanceEnabled ? 'مفعّل' : 'متوقف'}</span>
                  </button>
                </div>

                {/* Quiet Bottom Utilities */}
                <div className="pt-3 border-t border-hairline space-y-2.5">
                  <MicTestPanel
                    locale="ar-SA"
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
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};
