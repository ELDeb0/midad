import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {AnimatePresence, motion} from 'framer-motion';
import {
  BookMarked,
  Check,
  ChevronDown,
  ChevronLeft,
  Eye,
  EyeOff,
  Lightbulb,
  Mic,
  MicOff,
  Pause,
  Play,
  RotateCcw,
  SlidersHorizontal,
  Volume2,
  X,
} from 'lucide-react';
import {audioEngine, quranRepository} from '../../../services';
import {
  buildDisplayWordTokens,
  evaluateAyahAlternatives,
  getFirstLetterHint,
  normalizeArabicWord,
  tokenizeQuranText,
  type WordDiffItem,
} from '../../../services/arabicMatcher';
import {
  LONG_AYAH_CALIBRATE_WORD_THRESHOLD,
  computeBreathingPauseMs,
  resolveVerifiedAyahChunkPlan,
  splitAyahDisplayWords,
  type AyahChunkPlan,
  type EchoPausePreset,
  type WaqfSafeChunk,
} from '../../../services/ayahChunker';
import {
  VoiceRecitationEngine,
  diagnoseVoiceEnvironment,
  isSpeechRecognitionSupported,
  type VoiceEngineSnapshot,
  type VoiceEnvDiagnostics,
} from '../../../services/voiceRecitationEngine';
import type {AyahRecord, KhatmaPlanRecord} from '../../../types';
import {formatMushafNumber} from '../../../utils';
import {khatmaService} from '../../khatma/services/khatmaService';
import {
  computeKhatmaDailyPortion,
  type KhatmaDailyPortionRange,
} from '../../khatma/utils/khatmaVoiceSync';
import {hifzRepository} from '../services/hifzRepository';
import {
  HUSARY_MUALLIM_LABEL_AR,
  buildVoicePracticeQueue,
  loadHifzPagesRange,
  loadHifzRangeAyahs,
  resolveHusaryMuallimUrls,
  saveEchoCheckpoint,
  type VoiceHifzPreferences,
} from '../utils/voiceHifzPrefs';
import {MicTestPanel} from './MicTestPanel';
import {VoiceRangeSelector} from './VoiceRangeSelector';
import {WaqfCalibratorModal} from './WaqfCalibratorModal';

interface EchoHifzViewProps {
  prefs: VoiceHifzPreferences;
  khatmaPlans: KhatmaPlanRecord[];
  useArabicIndic: boolean;
  externalStartTrigger?: number;
  onUpdatePrefs: (patch: Partial<VoiceHifzPreferences>) => void;
  onKhatmaChanged?: () => void;
  onOpenKhatma?: () => void;
  onGoHome?: () => void;
  onToast?: (msg: string) => void;
}

const REPEAT_OPTIONS: ReadonlyArray<1 | 2 | 3 | 5> = [1, 2, 3, 5];

function triggerGentleHaptic(pattern: number | number[] = 18): void {
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    try {
      navigator.vibrate(pattern);
    } catch {
      // Safe no-op where vibration is restricted
    }
  }
}

function stateLabelAr(
  state: VoiceEngineSnapshot['state'],
  isChunked: boolean,
  isFullConnectPass: boolean,
  breathingPauseLeftSec: number | null
): string {
  if (breathingPauseLeftSec !== null && breathingPauseLeftSec > 0) {
    return isChunked
      ? 'وقفة تنفّس — ردّد المقطع الآن'
      : 'وقفة تنفّس — ردّد الآية الآن';
  }
  switch (state) {
    case 'sheikh_reciting':
      return isFullConnectPass
        ? 'استمع للآية كاملة للربط'
        : isChunked
          ? 'استمع للمقطع بصوت الحصري'
          : 'استمع لتلاوة الشيخ الحصري';
    case 'starting_mic':
      return 'يُهيَّأ الميكروفون...';
    case 'listening':
      return isChunked
        ? 'دورك الآن — ردّد المقطع بصوت واضح'
        : 'دورك الآن — ردّد الآية بصوت واضح';
    case 'evaluating':
      return 'جارٍ مطابقة الكلمات...';
    case 'feedback_correct':
      return isChunked && !isFullConnectPass
        ? 'أحسنت — ننتقل للمقطع التالي'
        : 'أحسنت — انتقال تلقائي';
    case 'feedback_retry':
      return isChunked ? 'لنعد المقطع معاً بهدوء' : 'لنعد الآية معاً بهدوء';
    case 'paused':
      return 'الجلسة متوقفة مؤقتاً';
    case 'range_complete':
      return 'اكتملت الجلسة بحمد الله';
    case 'unsupported_or_error':
      return 'الوضع اليدوي متاح بدون ميكروفون';
    default:
      return 'جاهز لبدء الترديد';
  }
}

/**
 * Mode 1: الترديد والتلقين | Simplified Voice-Guided Echo Mode.
 *
 * Key guarantees:
 * - Locked EXCLUSIVELY to Sheikh Mahmoud Khalil Al-Husary — المصحف المعلم
 *   (zero reciter dropdown, verified primary + QuranicAudio mirror HTTPS streams).
 * - Automatic Quranic Waqf + real-waveform RMS breath-silence chunking on long ayahs
 *   with clean 15ms fades, generous breathing pauses, and a final full-ayah connective pass.
 * - Multi-alternative SpeechRecognition evaluation (maxAlternatives = 3) with dual Uthmanic
 *   normalization, Huruf Muqatta'at, token merge/split, and collapsible "ماذا سمع الميكروفون؟".
 * - Calm, decluttered Settings sheet with strictly <= 5 primary controls.
 */
export const EchoHifzView: React.FC<EchoHifzViewProps> = ({
  prefs,
  khatmaPlans,
  useArabicIndic,
  externalStartTrigger = 0,
  onUpdatePrefs,
  onKhatmaChanged,
  onOpenKhatma,
  onGoHome,
  onToast,
}) => {
  const [ayahs, setAyahs] = useState<AyahRecord[]>([]);
  const [pageLastAyahKeys, setPageLastAyahKeys] = useState<Set<string>>(() => new Set());
  const [khatmaPortion, setKhatmaPortion] = useState<KhatmaDailyPortionRange | null>(null);
  const [khatmaPortionDone, setKhatmaPortionDone] = useState(false);
  const [loadingRange, setLoadingRange] = useState(false);
  const [rangeError, setRangeError] = useState<string | null>(null);
  const [audioLoadError, setAudioLoadError] = useState(false);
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

  const [queue, setQueue] = useState<string[]>([]);
  const [queueIdx, setQueueIdx] = useState(0);
  const [sessionActive, setSessionActive] = useState(false);
  const [consecutiveRetries, setConsecutiveRetries] = useState(0);
  const [completedCount, setCompletedCount] = useState(0);
  const [liveMatchedWords, setLiveMatchedWords] = useState(0);
  const [liveTotalWords, setLiveTotalWords] = useState(0);
  const [lastWordDiff, setLastWordDiff] = useState<WordDiffItem[] | null>(null);
  const [lastMissedPhraseAr, setLastMissedPhraseAr] = useState<string | null>(null);
  const [lastHeardText, setLastHeardText] = useState('');
  const [showHeardDebug, setShowHeardDebug] = useState(false);
  const [hintVisible, setHintVisible] = useState(false);
  const [assertiveAnnouncement, setAssertiveAnnouncement] = useState('');
  const [politeAnnouncement, setPoliteAnnouncement] = useState('');
  const [tomorrowOverrideRange, setTomorrowOverrideRange] = useState<{
    fromPage: number;
    toPage: number;
  } | null>(null);

  // Long-ayah verified Waqf chunking & manual calibration state
  const [activeChunks, setActiveChunks] = useState<WaqfSafeChunk[] | null>(null);
  const [chunkPlanSource, setChunkPlanSource] = useState<AyahChunkPlan['source'] | null>(null);
  const [chunkIdx, setChunkIdx] = useState(0);
  const [isFullConnectPass, setIsFullConnectPass] = useState(false);
  const [breathingPauseSec, setBreathingPauseSec] = useState<number | null>(null);
  const [breathingPauseTotalSec, setBreathingPauseTotalSec] = useState<number>(0);
  const [calibratorOpen, setCalibratorOpen] = useState(false);
  const [calibratorRevision, setCalibratorRevision] = useState(0);
  const [envDiag, setEnvDiag] = useState<VoiceEnvDiagnostics | null>(null);
  const [envNoticeDismissed, setEnvNoticeDismissed] = useState(false);

  const engineRef = useRef<VoiceRecitationEngine | null>(null);
  const [engineSnap, setEngineSnap] = useState<VoiceEngineSnapshot | null>(null);

  useEffect(() => {
    let active = true;
    void diagnoseVoiceEnvironment().then((res) => {
      if (active) setEnvDiag(res);
    });
    return () => {
      active = false;
    };
  }, []);

  // Resolve linked Khatma plan (only when user opted in)
  const linkedPlan = useMemo(() => {
    if (!prefs.khatmaLinkEnabled || khatmaPlans.length === 0) return null;
    if (prefs.linkedKhatmaPlanId) {
      const exact = khatmaPlans.find((p) => p.id === prefs.linkedKhatmaPlanId);
      if (exact) return exact;
    }
    return khatmaPlans.find((p) => p.isActive) ?? khatmaPlans[0] ?? null;
  }, [khatmaPlans, prefs.khatmaLinkEnabled, prefs.linkedKhatmaPlanId]);

  // Refs so async speech/audio callbacks always read fresh state
  const prefsRef = useRef(prefs);
  const ayahsMapRef = useRef<Map<string, AyahRecord>>(new Map());
  const pageLastKeysRef = useRef<Set<string>>(new Set());
  const linkedPlanRef = useRef<KhatmaPlanRecord | null>(null);
  const queueRef = useRef<string[]>([]);
  const queueIdxRef = useRef(0);
  const chunkSegRef = useRef<AyahChunkPlan | null>(null);
  const chunkIdxRef = useRef(0);
  const fullConnectPassRef = useRef(false);
  const retriesRef = useRef(0);
  const sessionActiveRef = useRef(false);
  const manualModeRef = useRef(manualMode);
  const earlyAdvanceFiredRef = useRef(false);
  const interimDebounceRef = useRef<number | null>(null);
  const pauseTimerRef = useRef<number | null>(null);
  const pauseIntervalRef = useRef<number | null>(null);
  const chunkAbortRef = useRef<AbortController | null>(null);
  const lastMissedPhraseRef = useRef<string | null>(null);
  const lastTriggerRef = useRef(externalStartTrigger);

  prefsRef.current = prefs;
  pageLastKeysRef.current = pageLastAyahKeys;
  linkedPlanRef.current = linkedPlan;
  queueRef.current = queue;
  queueIdxRef.current = queueIdx;
  retriesRef.current = consecutiveRetries;
  sessionActiveRef.current = sessionActive;
  manualModeRef.current = manualMode;

  const ayahsByKey = useMemo(() => {
    const map = new Map<string, AyahRecord>();
    for (const a of ayahs) map.set(a.ayahKey, a);
    ayahsMapRef.current = map;
    return map;
  }, [ayahs]);

  const activeAyahKey = queue[queueIdx] ?? ayahs[0]?.ayahKey ?? null;
  const activeAyah = activeAyahKey ? ayahsByKey.get(activeAyahKey) ?? null : null;
  const activeSurahMeta = activeAyah ? quranRepository.getSurahMeta(activeAyah.surahNumber) : null;

  const activeAyahWords = useMemo(
    () => (activeAyah ? splitAyahDisplayWords(activeAyah.textUthmani) : []),
    [activeAyah]
  );

  const activePhraseText = useMemo(() => {
    if (!activeAyah) return '';
    if (activeChunks && !isFullConnectPass && activeChunks[chunkIdx]) {
      return activeChunks[chunkIdx].text;
    }
    return activeAyah.textUthmani;
  }, [activeAyah, activeChunks, chunkIdx, isFullConnectPass]);

  const isCurrentChunked = Boolean(activeChunks && activeChunks.length > 1 && !isFullConnectPass);
  const isLongAyah = activeAyahWords.length > LONG_AYAH_CALIBRATE_WORD_THRESHOLD;

  // Repeat progress for current ayah (e.g. "تكرار ٢ من ٣")
  const activeRepeatMeta = useMemo(() => {
    if (!activeAyahKey || queue.length === 0 || prefs.eachAyahRepeats <= 1) return null;
    let start = queueIdx;
    while (start > 0 && queue[start - 1] === activeAyahKey) start -= 1;
    let end = queueIdx;
    while (end < queue.length - 1 && queue[end + 1] === activeAyahKey) end += 1;
    const totalForCurrent = end - start + 1;
    const currentNum = queueIdx - start + 1;
    if (totalForCurrent <= 1) return null;
    return {current: currentNum, total: totalForCurrent};
  }, [activeAyahKey, prefs.eachAyahRepeats, queue, queueIdx]);

  useEffect(() => {
    setTomorrowOverrideRange(null);
    setKhatmaPortionDone(false);
  }, [prefs.khatmaLinkEnabled, linkedPlan?.id]);

  const announce = useCallback((text: string, assertive = false) => {
    if (!text) return;
    if (assertive) {
      setAssertiveAnnouncement('');
      window.setTimeout(() => setAssertiveAnnouncement(text), 20);
    } else {
      setPoliteAnnouncement(text);
    }
  }, []);

  const clearInterimDebounce = useCallback(() => {
    if (interimDebounceRef.current !== null) {
      window.clearTimeout(interimDebounceRef.current);
      interimDebounceRef.current = null;
    }
  }, []);

  const clearBreathingTimers = useCallback(() => {
    if (pauseTimerRef.current !== null) {
      window.clearTimeout(pauseTimerRef.current);
      pauseTimerRef.current = null;
    }
    if (pauseIntervalRef.current !== null) {
      window.clearInterval(pauseIntervalRef.current);
      pauseIntervalRef.current = null;
    }
    setBreathingPauseSec(null);
    setBreathingPauseTotalSec(0);
  }, []);

  const abortChunkFetch = useCallback(() => {
    if (chunkAbortRef.current) {
      chunkAbortRef.current.abort();
      chunkAbortRef.current = null;
    }
  }, []);

  // Load selected range offline-first (supports Khatma multi-page + cross-surah)
  useEffect(() => {
    let active = true;
    setLoadingRange(true);
    setRangeError(null);
    setKhatmaPortionDone(false);

    const load = async () => {
      if (prefs.khatmaLinkEnabled && linkedPlan) {
        const portion = computeKhatmaDailyPortion(linkedPlan);
        const fromP = tomorrowOverrideRange?.fromPage ?? portion.fromPage;
        const toP = tomorrowOverrideRange?.toPage ?? portion.toPage;
        const res = await loadHifzPagesRange(fromP, toP);
        if (!active) return;
        setKhatmaPortion({...portion, fromPage: res.fromPage, toPage: res.toPage});
        setPageLastAyahKeys(res.pageLastAyahKeys);
        setAyahs(res.ayahs);
        if (res.ayahs.length === 0) {
          setRangeError('تعذّر تحميل صفحات ورد الختمة حالياً. تحقّق من الاتصال أو حمّل الجزء أوفلاين.');
        }
        return;
      }

      setKhatmaPortion(null);
      const res = await loadHifzRangeAyahs({
        rangeKind: prefs.rangeKind,
        surahNumber: prefs.surahNumber,
        fromAyah: prefs.fromAyah,
        toAyah: prefs.toAyah,
        pageNumber: prefs.pageNumber,
      });
      if (!active) return;
      const lastMap = new Map<number, string>();
      for (const ay of res.ayahs) lastMap.set(ay.pageNumber, ay.ayahKey);
      setPageLastAyahKeys(new Set(lastMap.values()));
      setAyahs(res.ayahs);
      if (res.ayahs.length === 0) {
        setRangeError('تعذّر تحميل آيات هذا النطاق حالياً. تحقّق من الاتصال أو جرّب سورة محفوظة.');
      }
    };

    void load()
      .catch(() => {
        if (!active) return;
        setRangeError('تعذّر تحميل آيات هذا النطاق. جرّب مرة أخرى.');
      })
      .finally(() => {
        if (active) setLoadingRange(false);
      });

    return () => {
      active = false;
    };
  }, [
    prefs.khatmaLinkEnabled,
    prefs.rangeKind,
    prefs.surahNumber,
    prefs.fromAyah,
    prefs.toAyah,
    prefs.pageNumber,
    linkedPlan?.id,
    tomorrowOverrideRange,
  ]);

  const runAyahStepRef = useRef<
    (idx: number, opts?: {chunkIndex?: number; fullConnectPass?: boolean; rateOverride?: number}) => Promise<void>
  >(async () => {});
  const evaluateTurnRef = useRef<
    (transcript: string, alternatives: string[], isInterimCheck?: boolean) => Promise<void>
  >(async () => {});

  // Instantiate shared engine once
  useEffect(() => {
    const engine = new VoiceRecitationEngine({
      onStateChange: (snap) => {
        setEngineSnap(snap);
        if (snap.manualFallbackRequired) {
          setManualMode(true);
        }
        if (snap.announcementAr) {
          const urgent =
            snap.state === 'listening' ||
            snap.state === 'feedback_correct' ||
            snap.state === 'feedback_retry' ||
            snap.state === 'range_complete' ||
            snap.state === 'unsupported_or_error';
          announce(snap.announcementAr, urgent);
        }
      },
      onTranscript: (combined, _finalText, _interimText, alternatives) => {
        if (combined) setLastHeardText(combined);
        if (!sessionActiveRef.current || manualModeRef.current || earlyAdvanceFiredRef.current) {
          return;
        }
        clearInterimDebounce();
        const alts = alternatives && alternatives.length > 0 ? alternatives : [combined];
        interimDebounceRef.current = window.setTimeout(() => {
          interimDebounceRef.current = null;
          if (!sessionActiveRef.current || earlyAdvanceFiredRef.current) return;
          void evaluateTurnRef.current(combined, alts, true);
        }, 180);
      },
      onListeningTimeout: (transcript, alternatives) => {
        clearInterimDebounce();
        if (transcript) setLastHeardText(transcript);
        if (earlyAdvanceFiredRef.current) return;
        const alts = alternatives && alternatives.length > 0 ? alternatives : [transcript];
        void evaluateTurnRef.current(transcript, alts, false);
      },
    });
    engineRef.current = engine;
    setEngineSnap(engine.getSnapshot());

    const onVisibility = () => {
      if (document.visibilityState !== 'visible') {
        clearInterimDebounce();
        clearBreathingTimers();
        abortChunkFetch();
        engine.pause();
        setSessionActive(false);
        sessionActiveRef.current = false;
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      clearInterimDebounce();
      clearBreathingTimers();
      abortChunkFetch();
      document.removeEventListener('visibilitychange', onVisibility);
      engine.dispose();
      engineRef.current = null;
    };
  }, [abortChunkFetch, announce, clearBreathingTimers, clearInterimDebounce]);

  // Keep engine synced with unified smart guidance toggle + optimal baked defaults
  useEffect(() => {
    engineRef.current?.configure({
      locale: 'ar-SA',
      echoBufferMs: 400,
      chimesEnabled: prefs.smartGuidanceEnabled,
      voiceGuidanceEnabled: prefs.smartGuidanceEnabled,
    });
  }, [prefs.smartGuidanceEnabled]);

  const waitBreathingPause = useCallback(
    (pauseMs: number): Promise<boolean> => {
      clearBreathingTimers();
      const totalSec = Math.max(1, Math.ceil(pauseMs / 1000));
      setBreathingPauseTotalSec(totalSec);
      setBreathingPauseSec(totalSec);

      return new Promise((resolve) => {
        const startedAt = Date.now();
        pauseIntervalRef.current = window.setInterval(() => {
          if (!sessionActiveRef.current) {
            clearBreathingTimers();
            resolve(false);
            return;
          }
          const left = Math.max(0, Math.ceil((pauseMs - (Date.now() - startedAt)) / 1000));
          setBreathingPauseSec(left);
        }, 250);

        pauseTimerRef.current = window.setTimeout(() => {
          clearBreathingTimers();
          resolve(sessionActiveRef.current);
        }, pauseMs);
      });
    },
    [clearBreathingTimers]
  );

  const handlePassedStep = useCallback(
    async (ayah: AyahRecord, idx: number, skipVoiceFeedback = false) => {
      const engine = engineRef.current;
      clearInterimDebounce();
      clearBreathingTimers();
      setConsecutiveRetries(0);
      retriesRef.current = 0;
      setLastWordDiff(null);
      setLastMissedPhraseAr(null);
      lastMissedPhraseRef.current = null;
      setHintVisible(false);
      if (prefsRef.current.smartGuidanceEnabled) triggerGentleHaptic(18);

      // If currently practicing a chunk inside a long ayah, advance to next chunk or final connective pass!
      const seg = chunkSegRef.current;
      const inChunk = seg && seg.chunks.length > 1 && !fullConnectPassRef.current;
      if (inChunk) {
        const nextChunkIdx = chunkIdxRef.current + 1;
        if (engine && !skipVoiceFeedback) {
          engine.stopMicImmediate();
          await Promise.all([
            engine.emitFeedback(
              'correct',
              nextChunkIdx < seg.chunks.length ? 'أحسنت' : 'أحسنت، الآن نستمع للآية كاملة',
              'feedback_correct',
              nextChunkIdx < seg.chunks.length ? 'أحسنت، ننتقل للمقطع التالي' : 'أحسنت، تلاوة الآية كاملة للربط'
            ),
            new Promise<void>((resolve) => window.setTimeout(resolve, 600)),
          ]);
        }
        if (!sessionActiveRef.current && !manualModeRef.current) return;
        earlyAdvanceFiredRef.current = false;
        setLiveMatchedWords(0);

        if (nextChunkIdx < seg.chunks.length) {
          setChunkIdx(nextChunkIdx);
          chunkIdxRef.current = nextChunkIdx;
          void runAyahStepRef.current(idx, {chunkIndex: nextChunkIdx});
        } else {
          // Final smooth end-to-end connective pass!
          setIsFullConnectPass(true);
          fullConnectPassRef.current = true;
          void runAyahStepRef.current(idx, {fullConnectPass: true});
        }
        return;
      }

      // Full ayah completed!
      setCompletedCount((c) => c + 1);
      void hifzRepository.logConfidence([ayah.ayahKey], 'easy');

      const nextIdx = idx + 1;
      const nextKey = queueRef.current[nextIdx];
      const nextAyah = nextKey ? ayahsMapRef.current.get(nextKey) : undefined;

      saveEchoCheckpoint({
        surahNumber: (nextAyah ?? ayah).surahNumber,
        ayahNumber: (nextAyah ?? ayah).ayahNumber,
        pageNumber: (nextAyah ?? ayah).pageNumber,
        rangeKind: prefsRef.current.rangeKind,
        fromAyah: (nextAyah ?? ayah).ayahNumber,
        toAyah: prefsRef.current.toAyah,
        khatmaPlanId: linkedPlanRef.current?.id ?? null,
        updatedAt: Date.now(),
      });

      let completedTodayKhatma = false;
      const activeKhatma = linkedPlanRef.current;
      if (prefsRef.current.khatmaLinkEnabled && activeKhatma) {
        const isLastOnPage = pageLastKeysRef.current.has(ayah.ayahKey);
        const khatmaRes = await khatmaService.recordVoiceAyahCompleted(activeKhatma.id, {
          ayahKey: ayah.ayahKey,
          pageNumber: ayah.pageNumber,
          isLastAyahOfPage: isLastOnPage,
          nextAyahKey: nextAyah?.ayahKey,
        });
        if (khatmaRes?.newlyCompletedPage) onKhatmaChanged?.();
        if (khatmaRes?.portionCompleteToday) completedTodayKhatma = true;
      }

      if (nextIdx >= queueRef.current.length) {
        if (completedTodayKhatma || (prefsRef.current.khatmaLinkEnabled && activeKhatma)) {
          setKhatmaPortionDone(true);
        }
        setActiveChunks(null);
        setChunkPlanSource(null);
        chunkSegRef.current = null;
        setIsFullConnectPass(false);
        fullConnectPassRef.current = false;
        engine?.markRangeComplete(
          completedTodayKhatma
            ? 'أتممت ورد اليوم من الختمة، تقبّل الله منك'
            : 'أحسنت، اكتملت الجلسة بحمد الله'
        );
        setSessionActive(false);
        sessionActiveRef.current = false;
        return;
      }

      if (engine && !skipVoiceFeedback) {
        engine.stopMicImmediate();
        await Promise.all([
          engine.emitFeedback(
            'correct',
            'أحسنت',
            'feedback_correct',
            'أحسنت، ننتقل تلقائياً للآية التالية'
          ),
          new Promise<void>((resolve) => window.setTimeout(resolve, 650)),
        ]);
      }

      if (!sessionActiveRef.current && !manualModeRef.current) return;
      setQueueIdx(nextIdx);
      queueIdxRef.current = nextIdx;
      setChunkIdx(0);
      chunkIdxRef.current = 0;
      setActiveChunks(null);
      setChunkPlanSource(null);
      chunkSegRef.current = null;
      setIsFullConnectPass(false);
      fullConnectPassRef.current = false;
      setLiveMatchedWords(0);
      earlyAdvanceFiredRef.current = false;
      void runAyahStepRef.current(nextIdx, {chunkIndex: 0, fullConnectPass: false});
    },
    [clearBreathingTimers, clearInterimDebounce, onKhatmaChanged]
  );

  const handleRetryStep = useCallback(
    async (idx: number, rateOverride?: number, missedPhrase?: string | null) => {
      const engine = engineRef.current;
      clearInterimDebounce();
      clearBreathingTimers();
      const nextRetryCount = retriesRef.current + 1;
      setConsecutiveRetries(nextRetryCount);
      retriesRef.current = nextRetryCount;
      setShowHeardDebug(true);
      if (prefsRef.current.smartGuidanceEnabled) triggerGentleHaptic([24, 60, 24]);

      const phrase = missedPhrase ?? lastMissedPhraseRef.current;
      const gentleRate = rateOverride ?? (nextRetryCount >= 2 ? 0.85 : undefined);
      const cueMsg =
        nextRetryCount >= 2 && phrase
          ? `لنعد من عند ${phrase}`
          : 'لنعد بهدوء معاً';

      if (engine) {
        await engine.emitFeedback('retry', cueMsg, 'feedback_retry', cueMsg);
      }
      if (!sessionActiveRef.current) return;
      if (nextRetryCount >= 3 && !rateOverride) {
        setSessionActive(false);
        sessionActiveRef.current = false;
        return;
      }
      setLiveMatchedWords(0);
      earlyAdvanceFiredRef.current = false;
      void runAyahStepRef.current(idx, {
        chunkIndex: chunkIdxRef.current,
        fullConnectPass: fullConnectPassRef.current,
        rateOverride: gentleRate,
      });
    },
    [clearBreathingTimers, clearInterimDebounce]
  );

  evaluateTurnRef.current = async (
    transcript: string,
    alternatives: string[],
    isInterimCheck = false
  ) => {
    const idx = queueIdxRef.current;
    const key = queueRef.current[idx];
    const ayah = key ? ayahsMapRef.current.get(key) : undefined;
    if (!ayah || !sessionActiveRef.current) return;

    const seg = chunkSegRef.current;
    const targetText =
      seg && seg.chunks.length > 1 && !fullConnectPassRef.current && seg.chunks[chunkIdxRef.current]
        ? seg.chunks[chunkIdxRef.current].text
        : ayah.textUthmani;

    const expected = buildDisplayWordTokens(targetText);
    const result = evaluateAyahAlternatives(
      expected,
      alternatives.length > 0 ? alternatives : [transcript],
      'balanced',
      {
        surahNumber: ayah.surahNumber,
        ayahNumber: ayah.ayahNumber,
      }
    );

    if (result.bestTranscript) setLastHeardText(result.bestTranscript);
    setLiveTotalWords(result.totalWords);
    setLiveMatchedWords(result.matchedCount);

    if (isInterimCheck) {
      if (result.isReadyForEarlyAdvance && !earlyAdvanceFiredRef.current) {
        earlyAdvanceFiredRef.current = true;
        engineRef.current?.stopMicImmediate();
        await handlePassedStep(ayah, idx);
      }
      return;
    }

    if (result.passed) {
      earlyAdvanceFiredRef.current = true;
      await handlePassedStep(ayah, idx);
    } else {
      setLastWordDiff(result.wordDiff);
      setLastMissedPhraseAr(result.missedPhraseAr);
      lastMissedPhraseRef.current = result.missedPhraseAr;
      await handleRetryStep(idx, undefined, result.missedPhraseAr);
    }
  };

  runAyahStepRef.current = async (idx, opts) => {
    const engine = engineRef.current;
    const key = queueRef.current[idx];
    const ayah = key ? ayahsMapRef.current.get(key) : undefined;
    if (!engine || !ayah) return;

    audioEngine.pause();
    clearBreathingTimers();
    clearInterimDebounce();
    earlyAdvanceFiredRef.current = false;
    setAudioLoadError(false);
    setLiveMatchedWords(0);

    const p = prefsRef.current;
    const surahName = quranRepository.getSurahMeta(ayah.surahNumber)?.nameAr ?? '';
    const urls = resolveHusaryMuallimUrls(ayah.surahNumber, ayah.ayahNumber);
    const rate = opts?.rateOverride ?? p.playbackRate;
    const fullPass = Boolean(opts?.fullConnectPass);
    setIsFullConnectPass(fullPass);
    fullConnectPassRef.current = fullPass;

    // Verified Waqf-safe chunking ONLY (manual anchors OR exact 1:1 QDC word segments).
    // Never uses proportional math or blind waveform slicing!
    const shouldTryChunk = p.chunkLongAyahs && splitAyahDisplayWords(ayah.textUthmani).length >= 6;
    let seg = chunkSegRef.current;
    const expectedCacheKey = `${ayah.ayahKey}@${calibratorRevision}`;
    if (shouldTryChunk && (!seg || seg.ayahKey !== expectedCacheKey)) {
      abortChunkFetch();
      const ctrl = new AbortController();
      chunkAbortRef.current = ctrl;
      engine.setState('sheikh_reciting', 'جارٍ التحقّق من مواضع الوقف الصحيحة...');
      const plan = await resolveVerifiedAyahChunkPlan(
        ayah.surahNumber,
        ayah.ayahNumber,
        ayah.textUthmani,
        ctrl.signal
      );
      if (ctrl.signal.aborted || !sessionActiveRef.current) return;
      if (plan) {
        seg = {...plan, ayahKey: expectedCacheKey};
        chunkSegRef.current = seg;
        setActiveChunks(plan.chunks);
        setChunkPlanSource(plan.source);
      } else {
        seg = null;
        chunkSegRef.current = null;
        setActiveChunks(null);
        setChunkPlanSource(null);
      }
    } else if (!shouldTryChunk) {
      seg = null;
      chunkSegRef.current = null;
      setActiveChunks(null);
      setChunkPlanSource(null);
    }

    const activeChunkIdx = opts?.chunkIndex ?? 0;
    const playingChunk = seg && seg.chunks.length > 1 && !fullPass ? seg.chunks[activeChunkIdx] : null;
    if (playingChunk) {
      setChunkIdx(activeChunkIdx);
      chunkIdxRef.current = activeChunkIdx;
      setLiveTotalWords(buildDisplayWordTokens(playingChunk.text).length);
    } else {
      setLiveTotalWords(buildDisplayWordTokens(ayah.textUthmani).length);
    }

    let playDurationSec = 4.5;
    let playbackOk = false;

    if (playingChunk && seg) {
      const segRes = await engine.playAyahSliceUrl(
        playingChunk.audioUrl,
        playingChunk.startMs,
        playingChunk.endMs,
        rate,
        `استمع للمقطع ${formatMushafNumber(activeChunkIdx + 1, true)} من ${formatMushafNumber(seg.chunks.length, true)}`
      );
      if (segRes.token !== engine.getSessionToken() || !sessionActiveRef.current) return;
      playbackOk = segRes.completed;
      playDurationSec = segRes.durationMs > 0 ? segRes.durationMs / 1000 : playingChunk.durationSec;

      // Graceful fallback to full-ayah authentic playback if QDC byte-range slice fails
      if (!playbackOk && sessionActiveRef.current) {
        seg = null;
        chunkSegRef.current = null;
        setActiveChunks(null);
        setChunkPlanSource(null);
        const fullRes = await engine.playSheikhAyah(
          urls,
          rate,
          `استمع إلى سورة ${surahName}، الآية ${formatMushafNumber(ayah.ayahNumber, true)}`
        );
        if (fullRes.token !== engine.getSessionToken() || !sessionActiveRef.current) return;
        playbackOk = fullRes.completed;
        playDurationSec = fullRes.durationMs > 0 ? fullRes.durationMs / 1000 : 4.5;
      }
    } else {
      const playRes = await engine.playSheikhAyah(
        urls,
        rate,
        fullPass
          ? `استمع إلى سورة ${surahName}، الآية ${formatMushafNumber(ayah.ayahNumber, true)} كاملة للربط`
          : `استمع إلى سورة ${surahName}، الآية ${formatMushafNumber(ayah.ayahNumber, true)}`
      );
      if (playRes.token !== engine.getSessionToken() || !sessionActiveRef.current) return;
      playbackOk = playRes.completed;
      playDurationSec = playRes.durationMs > 0 ? playRes.durationMs / 1000 : 4.5;
    }

    if (!playbackOk) {
      setAudioLoadError(true);
      onToast?.('تعذّر تشغيل صوت الشيخ الحصري مؤقتاً — يمكنك المتابعة بالتسميع اليدوي.');
      engine.setState('listening', 'متابعة بدون صوت الشيخ — ردّد ثم اضغط التالي');
      return;
    }

    // Final smooth connective pass on a long ayah finishes cleanly with a calm pause -> next ayah
    if (fullPass && seg && seg.chunks.length > 1) {
      const connectPause = Math.max(1800, Math.min(3200, Math.round(playDurationSec * 250)));
      const stillActive = await waitBreathingPause(connectPause);
      if (!stillActive) return;
      await handlePassedStep(ayah, idx, true);
      return;
    }

    // ALWAYS provide a real, generous breathing pause between Sheikh and learner!
    const pauseMs = computeBreathingPauseMs(
      playDurationSec,
      p.pausePreset,
      Boolean(playingChunk)
    );

    if (manualModeRef.current || !isSpeechRecognitionSupported()) {
      engine.setState('listening', 'وقفة تنفّس — ردّد الآن ثم اضغط التالي');
      void waitBreathingPause(pauseMs);
      return;
    }

    const silenceTimeoutMs = playingChunk ? 2600 : 3200;
    const maxListeningMs = Math.max(pauseMs + 3500, 9500);

    engine.startListeningAfterEchoBuffer({
      delayMs: 400,
      silenceTimeoutMs,
      maxListeningMs,
      playReadyChime: p.smartGuidanceEnabled,
      announcementAr: playingChunk
        ? 'دورك الآن — ردّد المقطع'
        : 'دورك الآن — ردّد الآية',
    });
  };

  const handleStartSession = useCallback(() => {
    if (ayahs.length === 0) return;
    audioEngine.pause();
    clearBreathingTimers();
    abortChunkFetch();
    const builtQueue = buildVoicePracticeQueue(
      ayahs.map((a) => a.ayahKey),
      prefs.eachAyahRepeats,
      1,
      false
    );

    let startIdx = 0;
    const resumeKey = prefs.khatmaLinkEnabled ? linkedPlan?.voiceResumeAyahKey : undefined;
    if (resumeKey) {
      const found = builtQueue.indexOf(resumeKey);
      if (found >= 0) startIdx = found;
    }

    setQueue(builtQueue);
    queueRef.current = builtQueue;
    setQueueIdx(startIdx);
    queueIdxRef.current = startIdx;
    setChunkIdx(0);
    chunkIdxRef.current = 0;
    setActiveChunks(null);
    setChunkPlanSource(null);
    chunkSegRef.current = null;
    setIsFullConnectPass(false);
    fullConnectPassRef.current = false;
    setConsecutiveRetries(0);
    retriesRef.current = 0;
    setLastWordDiff(null);
    setLastMissedPhraseAr(null);
    setLastHeardText('');
    setShowHeardDebug(false);
    lastMissedPhraseRef.current = null;
    setHintVisible(false);
    setCompletedCount(0);
    setKhatmaPortionDone(false);
    setLiveMatchedWords(0);
    earlyAdvanceFiredRef.current = false;
    setSessionActive(true);
    sessionActiveRef.current = true;
    void runAyahStepRef.current(startIdx, {chunkIndex: 0, fullConnectPass: false});
  }, [
    abortChunkFetch,
    ayahs,
    clearBreathingTimers,
    linkedPlan?.voiceResumeAyahKey,
    prefs.eachAyahRepeats,
    prefs.khatmaLinkEnabled,
  ]);

  useEffect(() => {
    if (
      externalStartTrigger > lastTriggerRef.current &&
      !loadingRange &&
      ayahs.length > 0
    ) {
      lastTriggerRef.current = externalStartTrigger;
      handleStartSession();
    }
  }, [ayahs.length, externalStartTrigger, handleStartSession, loadingRange]);

  const handlePauseToggle = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    clearInterimDebounce();
    clearBreathingTimers();
    abortChunkFetch();
    if (sessionActiveRef.current) {
      engine.pause();
      setSessionActive(false);
      sessionActiveRef.current = false;
    } else if (queueRef.current.length > 0 && engine.getSnapshot().state !== 'range_complete') {
      setSessionActive(true);
      sessionActiveRef.current = true;
      void runAyahStepRef.current(queueIdxRef.current, {
        chunkIndex: chunkIdxRef.current,
        fullConnectPass: fullConnectPassRef.current,
      });
    } else {
      handleStartSession();
    }
  }, [abortChunkFetch, clearBreathingTimers, clearInterimDebounce, handleStartSession]);

  const handleFinishRecitingNow = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    clearInterimDebounce();
    if (engine.getSnapshot().state === 'listening') {
      const {transcript, alternatives} = engine.finishListeningTurn();
      void evaluateTurnRef.current(transcript, alternatives, false);
    }
  }, [clearInterimDebounce]);

  const handleRepeatCurrent = useCallback(
    (rateOverride?: number) => {
      if (queueRef.current.length === 0) {
        if (ayahs.length > 0) handleStartSession();
        return;
      }
      clearBreathingTimers();
      earlyAdvanceFiredRef.current = false;
      setSessionActive(true);
      sessionActiveRef.current = true;
      void runAyahStepRef.current(queueIdxRef.current, {
        chunkIndex: chunkIdxRef.current,
        fullConnectPass: fullConnectPassRef.current,
        rateOverride,
      });
    },
    [ayahs.length, clearBreathingTimers, handleStartSession]
  );

  const handleSkipOrNext = useCallback(() => {
    if (!activeAyah) return;
    engineRef.current?.stopMicImmediate();
    clearBreathingTimers();
    setSessionActive(true);
    sessionActiveRef.current = true;
    void handlePassedStep(activeAyah, queueIdxRef.current, true);
  }, [activeAyah, clearBreathingTimers, handlePassedStep]);

  const handleContinueTomorrowWird = () => {
    if (!linkedPlan || !khatmaPortion) return;
    const nextFrom = Math.min(604, khatmaPortion.toPage + 1);
    const nextTo = Math.min(604, nextFrom + Math.max(0, khatmaPortion.dailyTargetPages - 1));
    setTomorrowOverrideRange({fromPage: nextFrom, toPage: nextTo});
    setKhatmaPortionDone(false);
    setQueue([]);
    setQueueIdx(0);
  };

  // Keyboard / headset shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.code === 'Space') {
        e.preventDefault();
        if (engineRef.current?.getSnapshot().state === 'listening' && !manualModeRef.current) {
          handleFinishRecitingNow();
        } else {
          handlePauseToggle();
        }
      } else if (e.key === 'r' || e.key === 'R') {
        e.preventDefault();
        handleRepeatCurrent();
      } else if (e.key === 'n' || e.key === 'N' || e.key === 'ArrowLeft') {
        e.preventDefault();
        handleSkipOrNext();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleFinishRecitingNow, handlePauseToggle, handleRepeatCurrent, handleSkipOrNext]);

  const currentState = engineSnap?.state ?? 'idle';
  const isListening = currentState === 'listening';
  const isAudioOrSpeech = Boolean(engineSnap?.isSpeechActive || engineSnap?.isAudioActive);
  const isSheikh = currentState === 'sheikh_reciting';
  const isCorrect = currentState === 'feedback_correct' || currentState === 'range_complete';
  const isRetry = currentState === 'feedback_retry';

  const liveStep: 1 | 2 | 3 = isCorrect
    ? 3
    : isListening || currentState === 'starting_mic' || currentState === 'evaluating' || breathingPauseSec !== null
      ? 2
      : 1;

  const khatmaBadgeText = useMemo(() => {
    if (!prefs.khatmaLinkEnabled || !khatmaPortion || !activeAyah) return null;
    const totalSpan = Math.max(1, khatmaPortion.toPage - khatmaPortion.fromPage + 1);
    const currentOffset = Math.max(
      1,
      Math.min(totalSpan, activeAyah.pageNumber - khatmaPortion.fromPage + 1)
    );
    return `ورد اليوم · صفحة ${formatMushafNumber(currentOffset, useArabicIndic)} من ${formatMushafNumber(totalSpan, useArabicIndic)}`;
  }, [activeAyah, khatmaPortion, prefs.khatmaLinkEnabled, useArabicIndic]);

  const pauseProgressPct =
    breathingPauseSec !== null && breathingPauseTotalSec > 0
      ? Math.max(0, Math.min(100, (breathingPauseSec / breathingPauseTotalSec) * 100))
      : 0;

  return (
    <div className="space-y-4">
      <div role="status" aria-live="assertive" aria-atomic="true" className="sr-only">
        {assertiveAnnouncement}
      </div>
      <div role="status" aria-live="polite" aria-atomic="true" className="sr-only">
        {politeAnnouncement}
      </div>

      {/* Top Locked Qari Label + Settings Button */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-hairline bg-sheet px-3.5 text-xs text-ink-secondary min-w-0 max-w-full">
          <Volume2 size={14} strokeWidth={1.5} className="text-accent shrink-0" />
          <span className="truncate">القارئ: {HUSARY_MUALLIM_LABEL_AR}</span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            aria-pressed={prefs.hideTextFocus}
            onClick={() => onUpdatePrefs({hideTextFocus: !prefs.hideTextFocus})}
            className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border px-3 text-xs cursor-pointer shrink-0 ${
              prefs.hideTextFocus
                ? 'border-[var(--midad-accent)]/60 bg-accent-soft text-accent font-medium'
                : 'border-hairline bg-sheet text-ink-secondary hover:text-ink'
            }`}
          >
            {prefs.hideTextFocus ? <EyeOff size={15} strokeWidth={1.5} /> : <Eye size={15} strokeWidth={1.5} />}
            <span>{prefs.hideTextFocus ? 'إظهار' : 'إخفاء'}</span>
          </button>

          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-hairline bg-sheet px-3.5 text-xs text-ink hover:border-hairline-strong cursor-pointer shrink-0"
          >
            <SlidersHorizontal size={15} strokeWidth={1.5} className="text-accent" />
            <span>الإعدادات</span>
          </button>
        </div>
      </div>

      {prefs.khatmaLinkEnabled && linkedPlan && khatmaBadgeText && (
        <div className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--midad-accent)]/40 bg-accent-soft/60 px-3 py-1.5 text-[11px] text-accent">
          <BookMarked size={13} strokeWidth={1.5} />
          <span>{khatmaBadgeText}</span>
        </div>
      )}

      {rangeError && (
        <div role="alert" className="rounded-xl border border-[#C97B63]/40 bg-[#C97B63]/10 px-4 py-3 text-xs text-[#C97B63]">
          {rangeError}
        </div>
      )}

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

      {audioLoadError && (
        <div
          role="status"
          className="rounded-2xl border border-[#C97B63]/40 bg-[#C97B63]/10 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs text-ink"
        >
          <span className="text-[#C97B63]">
            تعذّر تحميل صوت الشيخ الحصري مؤقتاً. لم يتم تبديل القارئ.
          </span>
          <button
            type="button"
            onClick={() => {
              setAudioLoadError(false);
              setManualMode(true);
              engineRef.current?.stopMicImmediate();
              setSessionActive(true);
              sessionActiveRef.current = true;
            }}
            className="min-h-[44px] px-4 rounded-xl border border-[var(--midad-accent)]/60 bg-sheet text-accent font-medium shrink-0 cursor-pointer"
          >
            متابعة بدون صوت الشيخ (تسميع يدوي)
          </button>
        </div>
      )}

      {/* Focused Stage */}
      <section
        aria-label="منصة الترديد والتلقين"
        className={`rounded-3xl border bg-sheet px-5 py-6 sm:px-8 sm:py-7 text-center space-y-5 transition-colors ${
          isListening
            ? 'border-[var(--midad-accent)]/70'
            : isCorrect
              ? 'border-[#5DA396]/60'
              : 'border-hairline'
        }`}
      >
        {/* Header + Chunk Pill */}
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center justify-center gap-2 text-xs text-accent font-medium">
            <span>
              {activeSurahMeta ? `سورة ${activeSurahMeta.nameAr}` : 'مختبر الحفظ'}
              {activeAyah ? ` · الآية ${formatMushafNumber(activeAyah.ayahNumber, useArabicIndic)}` : ''}
            </span>
            {activeRepeatMeta && (
              <span className="rounded-full border border-hairline bg-canvas px-2.5 py-0.5 text-[11px] text-ink-secondary tabular-nums">
                تكرار {formatMushafNumber(activeRepeatMeta.current, useArabicIndic)} من{' '}
                {formatMushafNumber(activeRepeatMeta.total, useArabicIndic)}
              </span>
            )}
            {isCurrentChunked && activeChunks && (
              <span className="rounded-full border border-[var(--midad-accent)]/55 bg-accent-soft px-3 py-0.5 text-[11px] text-accent tabular-nums">
                مقطع {formatMushafNumber(chunkIdx + 1, useArabicIndic)} من{' '}
                {formatMushafNumber(activeChunks.length, useArabicIndic)}
              </span>
            )}
            {isFullConnectPass && (
              <span className="rounded-full border border-[#5DA396]/55 bg-[#5DA396]/10 px-3 py-0.5 text-[11px] text-[#5DA396]">
                ربط الآية كاملة
              </span>
            )}
          </div>
          <p className="text-base sm:text-lg font-medium text-ink">
            {stateLabelAr(currentState, isCurrentChunked, isFullConnectPass, breathingPauseSec)}
          </p>
        </div>

        {/* 3-Step Live Strip */}
        <div aria-label="مراحل الترديد" className="grid grid-cols-3 gap-1.5 max-w-md mx-auto text-[11px]">
          {(
            [
              [1, 'استمع للحصري'],
              [2, 'ردّد الآن'],
              [3, 'انتقال تلقائي'],
            ] as const
          ).map(([stepNum, label]) => {
            const active = liveStep === stepNum && (sessionActive || isCorrect);
            const passed = liveStep > stepNum && (sessionActive || isCorrect);
            return (
              <div
                key={stepNum}
                className={`rounded-xl border px-2 py-2 transition-colors ${
                  active
                    ? 'border-[var(--midad-accent)]/70 bg-accent-soft text-accent font-medium'
                    : passed
                      ? 'border-[#5DA396]/45 bg-[#5DA396]/10 text-[#5DA396]'
                      : 'border-hairline bg-canvas/60 text-ink-muted'
                }`}
              >
                {label}
              </div>
            );
          })}
        </div>

        {/* Breathing Halo + Optional Countdown Ring */}
        <div className="flex justify-center" aria-hidden="true">
          <div className="relative flex h-24 w-24 sm:h-28 sm:w-28 items-center justify-center">
            <motion.svg
              viewBox="0 0 120 120"
              className="absolute inset-0 h-full w-full"
              animate={
                isListening
                  ? {
                      scale: isAudioOrSpeech ? [1, 1.13, 1] : [1, 1.05, 1],
                      opacity: isAudioOrSpeech ? [0.65, 1, 0.65] : [0.45, 0.78, 0.45],
                    }
                  : isSheikh
                    ? {scale: [1, 1.05, 1], opacity: [0.45, 0.85, 0.45]}
                    : isCorrect
                      ? {scale: [1, 1.08, 1], opacity: [0.7, 1, 0.8]}
                      : {scale: 1, opacity: 0.45}
              }
              transition={
                isListening || isSheikh
                  ? {duration: isAudioOrSpeech ? 1.3 : 2.2, repeat: Infinity, ease: 'easeInOut'}
                  : {duration: 0.35}
              }
            >
              <circle
                cx="60"
                cy="60"
                r="52"
                fill="none"
                stroke={isCorrect ? '#5DA396' : isRetry ? '#C97B63' : 'var(--midad-accent)'}
                strokeWidth="1.4"
                strokeDasharray={isListening ? 'none' : '4 5'}
              />
              {breathingPauseSec !== null && (
                <circle
                  cx="60"
                  cy="60"
                  r="46"
                  fill="none"
                  stroke="var(--midad-accent)"
                  strokeWidth="2.5"
                  strokeDasharray={`${(pauseProgressPct / 100) * 289} 289`}
                  transform="rotate(-90 60 60)"
                />
              )}
            </motion.svg>
            <span
              className={`relative z-10 flex h-16 w-16 items-center justify-center rounded-full border transition-colors ${
                isListening
                  ? 'border-[var(--midad-accent)] bg-accent-soft text-accent'
                  : isSheikh
                    ? 'border-[var(--midad-accent)]/60 bg-canvas text-accent'
                    : isCorrect
                      ? 'border-[#5DA396]/60 bg-[#5DA396]/15 text-[#5DA396]'
                      : 'border-hairline bg-canvas text-ink-secondary'
              }`}
            >
              {breathingPauseSec !== null ? (
                <span className="text-lg font-medium tabular-nums text-accent">
                  {formatMushafNumber(breathingPauseSec, useArabicIndic)}
                </span>
              ) : isListening ? (
                <Mic size={26} strokeWidth={1.45} />
              ) : isSheikh ? (
                <Volume2 size={26} strokeWidth={1.45} />
              ) : isCorrect ? (
                <Check size={26} strokeWidth={1.6} />
              ) : manualMode ? (
                <MicOff size={24} strokeWidth={1.45} />
              ) : (
                <Mic size={24} strokeWidth={1.45} />
              )}
            </span>
          </div>
        </div>

        {/* Phrase / Ayah Text */}
        {activeAyah && !prefs.hideTextFocus && (
          <div className="space-y-2.5">
            <p className="font-quran text-ink leading-[2.45] max-w-2xl mx-auto px-2 text-[25px] sm:text-[30px]">
              {lastWordDiff && lastWordDiff.length > 0
                ? lastWordDiff.map((item, wi) => {
                    const needsAttention =
                      item.status === 'missed' || item.status === 'mismatch';
                    return (
                      <React.Fragment key={item.index}>
                        {wi > 0 ? ' ' : ''}
                        <span
                          className={
                            needsAttention
                              ? 'inline-block border-b-2 border-[#C97B63]/85 pb-0.5 text-ink'
                              : item.status === 'matched'
                                ? 'text-ink'
                                : 'text-ink-secondary'
                          }
                        >
                          {item.expected}
                        </span>
                      </React.Fragment>
                    );
                  })
                : activePhraseText}
            </p>
            {lastMissedPhraseAr && (
              <p role="status" className="text-xs text-[#C97B63] leading-relaxed max-w-md mx-auto">
                {lastWordDiff?.some((d) => d.status === 'mismatch')
                  ? `توقّفنا عند: «${lastMissedPhraseAr}»`
                  : `كلمة فائتة: «${lastMissedPhraseAr}»`}
              </p>
            )}
          </div>
        )}

        {/* Hint */}
        {activeAyah && hintVisible && (
          <p
            role="status"
            className="inline-flex items-center gap-2 rounded-xl border border-[var(--midad-accent)]/40 bg-accent-soft/55 px-4 py-2 text-xs text-accent"
          >
            تلميح البداية: «
            {buildDisplayWordTokens(activePhraseText)
              .slice(0, 2)
              .map((t) => getFirstLetterHint(t.raw))
              .join(' ')}
            »
          </p>
        )}

        {/* Quiet full-ayah Waqf preservation note & optional 1-tap manual calibrator */}
        {activeAyah && isLongAyah && !isCurrentChunked && !isFullConnectPass && (
          <div className="flex flex-wrap items-center justify-center gap-2 text-[11px] text-ink-muted">
            <span>تُتلى هذه الآية كاملة للحفاظ على مواضع الوقف الصحيحة</span>
            <button
              type="button"
              onClick={() => {
                if (sessionActiveRef.current) {
                  engineRef.current?.pause();
                  setSessionActive(false);
                  sessionActiveRef.current = false;
                }
                setCalibratorOpen(true);
              }}
              className="inline-flex min-h-[36px] items-center rounded-lg border border-hairline bg-canvas px-2.5 text-accent hover:border-[var(--midad-accent)]/50 cursor-pointer"
            >
              تحديد مواضع الوقف يدوياً
            </button>
          </div>
        )}

        {activeAyah && isCurrentChunked && chunkPlanSource === 'manual_anchor' && (
          <div className="flex items-center justify-center gap-2 text-[11px] text-ink-muted">
            <span>تقطيع حسب وقفاتك المحفوظة</span>
            <button
              type="button"
              onClick={() => {
                if (sessionActiveRef.current) {
                  engineRef.current?.pause();
                  setSessionActive(false);
                  sessionActiveRef.current = false;
                }
                setCalibratorOpen(true);
              }}
              className="text-accent underline underline-offset-4 cursor-pointer"
            >
              تعديل
            </button>
          </div>
        )}

        {/* Always-Visible Compact Live Transparency Strip during active voice session */}
        {!manualMode && (sessionActive || isListening || currentState === 'starting_mic' || engineSnap?.errorMessageAr) && (
          <div
            role="status"
            aria-live="polite"
            className="max-w-lg mx-auto rounded-xl border border-hairline bg-canvas px-3.5 py-2 text-right text-xs flex items-center justify-between gap-3"
          >
            <div className="min-w-0 flex-1 space-y-0.5">
              <p className="text-[11px] text-ink-muted flex items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className={`h-2 w-2 rounded-full shrink-0 ${
                    engineSnap?.errorMessageAr
                      ? 'bg-[#C97B63]'
                      : engineSnap?.combinedTranscript
                        ? 'bg-[#5DA396]'
                        : isListening
                          ? 'bg-[var(--midad-accent)] animate-pulse'
                          : 'bg-ink-muted/45'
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
                          : currentState === 'starting_mic'
                            ? 'جاري تشغيل الميكروفون...'
                            : 'الميكروفون متوقف مؤقتاً'}
                </span>
              </p>
              <p className="text-ink truncate">
                <span className="text-ink-muted">سمعت الآن: </span>
                <span>{engineSnap?.combinedTranscript || lastHeardText || '—'}</span>
              </p>
            </div>
            {isListening && liveTotalWords > 0 && (
              <span className="text-[11px] text-accent tabular-nums shrink-0">
                {formatMushafNumber(liveMatchedWords, useArabicIndic)} /{' '}
                {formatMushafNumber(liveTotalWords, useArabicIndic)}
              </span>
            )}
          </div>
        )}

        {/* Retry 3+ Calm Panel */}
        {consecutiveRetries >= 3 && activeAyah && currentState !== 'range_complete' && (
          <div className="rounded-2xl border border-[var(--midad-accent)]/35 bg-accent-soft/45 p-4 space-y-3 text-xs text-ink max-w-lg mx-auto">
            <p className="text-ink-secondary">لا بأس أبداً — اختر الطريقة التي تناسبك:</p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => handleRepeatCurrent(0.85)}
                className="min-h-[52px] rounded-xl border border-[var(--midad-accent)]/55 bg-sheet px-3 font-medium text-accent cursor-pointer"
              >
                أبطأ <span dir="ltr" className="bidi-ltr">0.85x</span>
              </button>
              <button
                type="button"
                onClick={handleSkipOrNext}
                className="min-h-[52px] rounded-xl border border-hairline-strong bg-sheet px-3 text-ink cursor-pointer"
              >
                {isCurrentChunked ? 'المقطع التالي' : 'انتقل للتالية'}
              </button>
            </div>
          </div>
        )}

        {/* Error / Mic Notice */}
        {engineSnap?.errorMessageAr && (
          <div
            role="status"
            className="rounded-xl border border-hairline bg-canvas px-4 py-3 text-xs text-ink-secondary leading-relaxed max-w-lg mx-auto"
          >
            {engineSnap.errorMessageAr}
          </div>
        )}

        {/* Collapsible "ماذا سمع الميكروفون؟" Strip */}
        {(lastHeardText || isRetry || Boolean(engineSnap?.errorMessageAr)) && (
          <div className="max-w-lg mx-auto">
            <button
              type="button"
              aria-expanded={showHeardDebug}
              onClick={() => setShowHeardDebug((v) => !v)}
              className="inline-flex min-h-[38px] items-center gap-1.5 text-[11px] text-ink-muted hover:text-accent cursor-pointer"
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
              const normHeardTokens = tokenizeQuranText(rawHeard);
              const expectedTokens = buildDisplayWordTokens(activePhraseText);
              const firstMissing = lastWordDiff?.find(
                (d) => d.status === 'missed' || d.status === 'mismatch'
              );
              const targetWordRaw = firstMissing?.expected ?? expectedTokens[0]?.raw ?? '—';
              const targetWordNorm =
                targetWordRaw !== '—' ? normalizeArabicWord(targetWordRaw) : '—';
              const totalCount = liveTotalWords || expectedTokens.length;
              const isMatched =
                currentState === 'feedback_correct' ||
                (totalCount > 0 && liveMatchedWords >= totalCount);
              return (
                <div className="mt-1.5 rounded-xl border border-hairline bg-canvas px-3.5 py-2.5 text-right text-[11px] space-y-1.5 leading-relaxed">
                  <p className="text-ink-secondary">
                    <span className="text-ink-muted">المتوقع الآن: </span>
                    <span className="font-quran text-sm text-ink">{targetWordRaw}</span>
                    {targetWordNorm !== '—' && (
                      <>
                        <span className="text-ink-muted"> ← </span>
                        <span className="text-accent">{targetWordNorm}</span>
                      </>
                    )}
                  </p>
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
                    <span
                      className={
                        isMatched ? 'text-[#5DA396] font-medium' : 'text-[#C97B63] font-medium'
                      }
                    >
                      {isMatched ? 'مطابق' : 'غير مطابق'}
                    </span>
                    <span className="text-ink-muted tabular-nums">
                      {' '}
                      ({formatMushafNumber(liveMatchedWords, useArabicIndic)} /{' '}
                      {formatMushafNumber(totalCount, useArabicIndic)} كلمة)
                    </span>
                  </p>
                </div>
              );
            })()}
          </div>
        )}

        {/* Primary Action Area (>= 52px comfortable touch targets) */}
        <div className="space-y-3 pt-1 max-w-md mx-auto">
          {currentState === 'range_complete' && khatmaPortionDone ? (
            <div className="rounded-2xl border border-[#5DA396]/50 bg-[#5DA396]/10 p-5 space-y-4">
              <p className="font-editorial text-xl font-bold text-ink">
                أتممت ورد اليوم من الختمة — تقبّل الله منك
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {onGoHome && (
                  <button
                    type="button"
                    onClick={onGoHome}
                    className="min-h-[52px] rounded-xl border border-hairline-strong bg-sheet px-4 text-sm font-medium text-ink cursor-pointer"
                  >
                    العودة للرئيسية
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleContinueTomorrowWird}
                  className="min-h-[52px] rounded-xl bg-[var(--midad-accent)] px-4 text-sm font-medium text-[var(--midad-on-accent)] cursor-pointer"
                >
                  متابعة إلى ورد الغد
                </button>
              </div>
            </div>
          ) : currentState === 'range_complete' ? (
            <div className="space-y-3">
              <p className="text-sm text-ink-secondary">
                أتممت {formatMushafNumber(completedCount, useArabicIndic)} آية بحمد الله.
              </p>
              <button
                type="button"
                onClick={handleStartSession}
                className="w-full min-h-[64px] rounded-2xl bg-[var(--midad-accent)] text-[var(--midad-on-accent)] text-base font-medium inline-flex items-center justify-center gap-2.5 cursor-pointer"
              >
                <RotateCcw size={18} strokeWidth={1.5} />
                <span>إعادة الجلسة</span>
              </button>
            </div>
          ) : !sessionActive && currentState === 'idle' ? (
            <button
              type="button"
              disabled={loadingRange || ayahs.length === 0}
              onClick={handleStartSession}
              className="w-full min-h-[68px] rounded-2xl bg-[var(--midad-accent)] text-[var(--midad-on-accent)] text-base sm:text-lg font-medium inline-flex items-center justify-center gap-3 hover:opacity-90 transition-opacity disabled:opacity-45 cursor-pointer"
            >
              <Play size={20} strokeWidth={1.6} />
              <span>ابدأ</span>
            </button>
          ) : isListening && !manualMode ? (
            <button
              type="button"
              onClick={handleFinishRecitingNow}
              className="w-full min-h-[68px] rounded-2xl border-2 border-[var(--midad-accent)] bg-accent-soft text-accent text-base sm:text-lg font-medium inline-flex items-center justify-center gap-3 cursor-pointer"
            >
              <Check size={22} strokeWidth={1.65} />
              <span>أنهيت الترديد</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={handlePauseToggle}
              className="w-full min-h-[68px] rounded-2xl bg-[var(--midad-accent)] text-[var(--midad-on-accent)] text-base sm:text-lg font-medium inline-flex items-center justify-center gap-3 cursor-pointer"
            >
              {sessionActive ? <Pause size={20} strokeWidth={1.6} /> : <Play size={20} strokeWidth={1.6} />}
              <span>{sessionActive ? 'إيقاف مؤقت' : 'متابعة'}</span>
            </button>
          )}

          {/* Compact 3-button helper row */}
          {activeAyah && currentState !== 'range_complete' && (
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => handleRepeatCurrent()}
                className="min-h-[52px] rounded-xl border border-hairline bg-canvas text-ink inline-flex items-center justify-center gap-1.5 text-xs hover:border-hairline-strong cursor-pointer"
              >
                <RotateCcw size={15} strokeWidth={1.5} />
                <span>{isCurrentChunked ? 'أعد المقطع' : 'أعد'}</span>
              </button>
              <button
                type="button"
                onClick={handleSkipOrNext}
                className="min-h-[52px] rounded-xl border border-[#5DA396]/50 bg-[#5DA396]/10 text-[#5DA396] inline-flex items-center justify-center gap-1.5 text-xs font-medium hover:opacity-90 cursor-pointer"
              >
                <span>{isCurrentChunked ? 'المقطع التالي' : 'تخطي / صح'}</span>
                <ChevronLeft size={15} strokeWidth={1.5} />
              </button>
              <button
                type="button"
                onClick={() => {
                  setHintVisible((v) => !v);
                  if (prefs.hideTextFocus) onUpdatePrefs({hideTextFocus: false});
                }}
                className="min-h-[52px] rounded-xl border border-hairline bg-canvas text-ink inline-flex items-center justify-center gap-1.5 text-xs hover:border-hairline-strong cursor-pointer"
              >
                <Lightbulb size={15} strokeWidth={1.5} />
                <span>تلميح</span>
              </button>
            </div>
          )}
        </div>
      </section>

      {/* Simplified Settings Sheet — STRICTLY MAX 5 CONTROLS */}
      <AnimatePresence>
        {settingsOpen && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="إعدادات المختبر"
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
                    onChange={(patch) => onUpdatePrefs({...patch, khatmaLinkEnabled: false})}
                  />
                </div>

                {/* 2. التكرار */}
                <div className="space-y-2">
                  <span className="text-sm font-medium text-ink block">٢. التكرار</span>
                  <div className="grid grid-cols-4 gap-2">
                    {REPEAT_OPTIONS.map((num) => (
                      <button
                        key={num}
                        type="button"
                        aria-pressed={prefs.eachAyahRepeats === num}
                        onClick={() => onUpdatePrefs({eachAyahRepeats: num})}
                        className={`min-h-[52px] rounded-xl border text-sm font-medium tabular-nums cursor-pointer ${
                          prefs.eachAyahRepeats === num
                            ? 'border-[var(--midad-accent)] bg-accent-soft text-accent'
                            : 'border-hairline bg-canvas text-ink-secondary'
                        }`}
                      >
                        {formatMushafNumber(num, useArabicIndic)}
                      </button>
                    ))}
                  </div>
                </div>

                {/* 3. تقطيع الآيات الطويلة + فاصل الترديد */}
                <div className="space-y-2.5">
                  <span className="text-sm font-medium text-ink block">٣. تقطيع الآيات الطويلة</span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={prefs.chunkLongAyahs}
                    onClick={() => onUpdatePrefs({chunkLongAyahs: !prefs.chunkLongAyahs})}
                    className={`w-full min-h-[52px] px-4 rounded-xl border flex items-center justify-between cursor-pointer ${
                      prefs.chunkLongAyahs
                        ? 'border-[var(--midad-accent)] bg-accent-soft text-accent font-medium'
                        : 'border-hairline bg-canvas text-ink-secondary'
                    }`}
                  >
                    <span>تقطيع تلقائي عند الوقف والتنفّس</span>
                    <span>{prefs.chunkLongAyahs ? 'مفعّل' : 'متوقف'}</span>
                  </button>
                  <div className="grid grid-cols-2 gap-2">
                    {(
                      [
                        ['comfortable', 'فاصل مريح'],
                        ['long', 'فاصل طويل'],
                      ] as ReadonlyArray<readonly [EchoPausePreset, string]>
                    ).map(([preset, label]) => (
                      <button
                        key={preset}
                        type="button"
                        aria-pressed={prefs.pausePreset === preset}
                        onClick={() => onUpdatePrefs({pausePreset: preset})}
                        className={`min-h-[48px] rounded-xl border cursor-pointer ${
                          prefs.pausePreset === preset
                            ? 'border-[var(--midad-accent)] bg-accent-soft text-accent font-medium'
                            : 'border-hairline bg-canvas text-ink-secondary'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* 4. سرعة الحصري */}
                <div className="space-y-2">
                  <span className="text-sm font-medium text-ink block">٤. سرعة الحصري</span>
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

                {/* 5. الخيارات الذكية */}
                <div className="space-y-2">
                  <span className="text-sm font-medium text-ink block">٥. الخيارات الذكية</span>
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

                  {khatmaPlans.length > 0 && (
                    <button
                      type="button"
                      role="switch"
                      aria-checked={prefs.khatmaLinkEnabled}
                      onClick={() => onUpdatePrefs({khatmaLinkEnabled: !prefs.khatmaLinkEnabled})}
                      className={`w-full min-h-[52px] px-4 rounded-xl border flex items-center justify-between cursor-pointer ${
                        prefs.khatmaLinkEnabled
                          ? 'border-[var(--midad-accent)] bg-accent-soft text-accent font-medium'
                          : 'border-hairline bg-canvas text-ink-secondary'
                      }`}
                    >
                      <span>ربط بالختمة الحالية</span>
                      <span>{prefs.khatmaLinkEnabled ? 'مفعّل' : 'متوقف'}</span>
                    </button>
                  )}

                  {khatmaPlans.length === 0 && onOpenKhatma && (
                    <button
                      type="button"
                      onClick={() => {
                        setSettingsOpen(false);
                        onOpenKhatma();
                      }}
                      className="text-xs text-accent underline underline-offset-4 cursor-pointer px-1"
                    >
                      أنشئ ختمة لربط وردك اليومي
                    </button>
                  )}
                </div>

                {/* Quiet Bottom Utility Section: Mic Test + Manual Mode */}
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
                    aria-pressed={manualMode}
                    onClick={() => {
                      const next = !manualMode;
                      setManualMode(next);
                      if (next) engineRef.current?.stopMicImmediate();
                    }}
                    className="w-full min-h-[48px] rounded-xl border border-hairline bg-canvas px-4 text-xs text-ink-secondary hover:text-ink cursor-pointer"
                  >
                    {manualMode
                      ? 'الوضع اليدوي مفعّل — اضغط لتفعيل الميكروفون'
                      : 'الوضع اليدوي (بدون ميكروفون)'}
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Manual Waqf Calibrator Modal */}
      {activeAyah && (
        <WaqfCalibratorModal
          open={calibratorOpen}
          ayahKey={activeAyah.ayahKey}
          surahNameAr={activeSurahMeta?.nameAr ?? ''}
          ayahNumber={activeAyah.ayahNumber}
          textUthmani={activeAyah.textUthmani}
          audioUrls={resolveHusaryMuallimUrls(activeAyah.surahNumber, activeAyah.ayahNumber)}
          useArabicIndic={useArabicIndic}
          onClose={() => setCalibratorOpen(false)}
          onSaved={() => {
            chunkSegRef.current = null;
            setActiveChunks(null);
            setChunkPlanSource(null);
            setChunkIdx(0);
            chunkIdxRef.current = 0;
            setCalibratorRevision((r) => r + 1);
            onToast?.('تم حفظ مواضع الوقف محلياً لهذه الآية.');
          }}
        />
      )}
    </div>
  );
};
