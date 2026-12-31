import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {AnimatePresence, motion} from 'framer-motion';
import {
  BookMarked,
  Check,
  ChevronLeft,
  Eye,
  EyeOff,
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
  LONG_AYAH_WORD_THRESHOLD,
  buildDisplayWordTokens,
  evaluateAyahRecitation,
  getFirstLetterHint,
  type MatchSensitivity,
  type WordDiffItem,
} from '../../../services/arabicMatcher';
import {MicTestPanel} from './MicTestPanel';
import {
  VoiceRecitationEngine,
  isSpeechRecognitionSupported,
  type SpeechLocale,
  type VoiceEngineSnapshot,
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
  buildVoicePracticeQueue,
  getSyncedHifzReciters,
  loadHifzPagesRange,
  loadHifzRangeAyahs,
  resolveAyahAudioUrls,
  saveEchoCheckpoint,
  type VoiceHifzPreferences,
} from '../utils/voiceHifzPrefs';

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

const SPEED_OPTIONS: ReadonlyArray<VoiceHifzPreferences['playbackRate']> = [
  0.75, 0.85, 1.0, 1.15,
];

function stateLabelAr(state: VoiceEngineSnapshot['state']): string {
  switch (state) {
    case 'sheikh_reciting':
      return 'استمع إلى تلاوة الشيخ';
    case 'starting_mic':
      return 'يُهيَّأ الميكروفون...';
    case 'listening':
      return 'دورك الآن — ردّد الآية بصوت واضح';
    case 'evaluating':
      return 'جارٍ مطابقة الكلمات...';
    case 'feedback_correct':
      return 'أحسنت — انتقال تلقائي';
    case 'feedback_retry':
      return 'لنعد الآية معاً بهدوء';
    case 'paused':
      return 'الجلسة متوقفة مؤقتاً';
    case 'range_complete':
      return 'اكتملت الجلسة بحمد الله';
    case 'unsupported_or_error':
      return 'الوضع اليدوي متاح بدون ميكروفون';
    default:
      return 'جاهز لبدء التلقين';
  }
}

/**
 * Mode 1: التلقين الصوتي | Streamlined Voice-Guided Echo Mode.
 * Features:
 * - Instant early auto-advance (~180ms interim check) once coverage + final word(s) pass
 * - Smart Basmala handling at Surah start & generous long-ayah waqf silence windows
 * - Strict acoustic echo guard (mic aborted BEFORE Sheikh audio, +350ms post-audio buffer)
 * - Strictly opt-in Khatma sync (zero double-counting on repeats)
 * - Progressive disclosure: serene focused stage + tidy collapsible Settings sheet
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
  const [settingsOpen, setSettingsOpen] = useState(false);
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
  const [hintVisible, setHintVisible] = useState(false);
  const [assertiveAnnouncement, setAssertiveAnnouncement] = useState('');
  const [politeAnnouncement, setPoliteAnnouncement] = useState('');
  const [tomorrowOverrideRange, setTomorrowOverrideRange] = useState<{
    fromPage: number;
    toPage: number;
  } | null>(null);

  const syncedReciters = useMemo(() => getSyncedHifzReciters(), []);
  const engineRef = useRef<VoiceRecitationEngine | null>(null);
  const [engineSnap, setEngineSnap] = useState<VoiceEngineSnapshot | null>(null);

  // Resolve linked Khatma plan (only when user opted in)
  const linkedPlan = useMemo(() => {
    if (!prefs.khatmaLinkEnabled || khatmaPlans.length === 0) return null;
    if (prefs.linkedKhatmaPlanId) {
      const exact = khatmaPlans.find((p) => p.id === prefs.linkedKhatmaPlanId);
      if (exact) return exact;
    }
    return khatmaPlans.find((p) => p.isActive) ?? khatmaPlans[0] ?? null;
  }, [khatmaPlans, prefs.khatmaLinkEnabled, prefs.linkedKhatmaPlanId]);

  // Refs so async speech callbacks always read fresh state
  const prefsRef = useRef(prefs);
  const ayahsMapRef = useRef<Map<string, AyahRecord>>(new Map());
  const pageLastKeysRef = useRef<Set<string>>(new Set());
  const linkedPlanRef = useRef<KhatmaPlanRecord | null>(null);
  const queueRef = useRef<string[]>([]);
  const queueIdxRef = useRef(0);
  const retriesRef = useRef(0);
  const sessionActiveRef = useRef(false);
  const manualModeRef = useRef(manualMode);
  const earlyAdvanceFiredRef = useRef(false);
  const interimDebounceRef = useRef<number | null>(null);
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

  // Repeat progress for current ayah (e.g. "2 من 3")
  const activeRepeatMeta = useMemo(() => {
    if (!activeAyahKey || queue.length === 0 || prefs.eachAyahRepeats <= 1) return null;
    let totalForCurrent = 0;
    let currentNum = 0;
    // Count contiguous block around queueIdx
    let start = queueIdx;
    while (start > 0 && queue[start - 1] === activeAyahKey) start -= 1;
    let end = queueIdx;
    while (end < queue.length - 1 && queue[end + 1] === activeAyahKey) end += 1;
    totalForCurrent = end - start + 1;
    currentNum = queueIdx - start + 1;
    if (totalForCurrent <= 1) return null;
    return {current: currentNum, total: totalForCurrent};
  }, [activeAyahKey, prefs.eachAyahRepeats, queue, queueIdx]);

  // Reset tomorrow override when unlinking/changing Khatma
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

  // Load selected range offline-first (supports Khatma multi-page + cross-surah!)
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
        setKhatmaPortion({
          ...portion,
          fromPage: res.fromPage,
          toPage: res.toPage,
        });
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

      // Build last-ayah-of-page map for single/custom/page ranges too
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

  const clearInterimDebounce = useCallback(() => {
    if (interimDebounceRef.current !== null) {
      window.clearTimeout(interimDebounceRef.current);
      interimDebounceRef.current = null;
    }
  }, []);

  // Refs for recursive step functions
  const runAyahStepRef = useRef<(idx: number, rateOverride?: number) => Promise<void>>(
    async () => {}
  );
  const evaluateTurnRef = useRef<(transcript: string, isInterimCheck?: boolean) => Promise<void>>(
    async () => {}
  );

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
      onTranscript: (combined) => {
        if (!sessionActiveRef.current || manualModeRef.current || earlyAdvanceFiredRef.current) {
          return;
        }
        clearInterimDebounce();
        interimDebounceRef.current = window.setTimeout(() => {
          interimDebounceRef.current = null;
          if (!sessionActiveRef.current || earlyAdvanceFiredRef.current) return;
          void evaluateTurnRef.current(combined, true);
        }, 180);
      },
      onListeningTimeout: (transcript) => {
        clearInterimDebounce();
        if (earlyAdvanceFiredRef.current) return;
        void evaluateTurnRef.current(transcript, false);
      },
    });
    engineRef.current = engine;
    setEngineSnap(engine.getSnapshot());

    const onVisibility = () => {
      if (document.visibilityState !== 'visible') {
        clearInterimDebounce();
        engine.pause();
        setSessionActive(false);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      clearInterimDebounce();
      document.removeEventListener('visibilitychange', onVisibility);
      engine.dispose();
      engineRef.current = null;
    };
  }, [announce, clearInterimDebounce]);

  // Keep engine configuration synced with user prefs
  useEffect(() => {
    engineRef.current?.configure({
      locale: prefs.locale,
      echoBufferMs: prefs.echoBufferMs,
      chimesEnabled: prefs.chimesEnabled,
      voiceGuidanceEnabled: prefs.voiceGuidanceEnabled,
    });
  }, [prefs.locale, prefs.echoBufferMs, prefs.chimesEnabled, prefs.voiceGuidanceEnabled]);

  const handlePassedAyah = useCallback(
    async (ayah: AyahRecord, idx: number, skipVoiceFeedback = false) => {
      const engine = engineRef.current;
      clearInterimDebounce();
      setConsecutiveRetries(0);
      setLastWordDiff(null);
      setLastMissedPhraseAr(null);
      lastMissedPhraseRef.current = null;
      setHintVisible(false);
      setCompletedCount((c) => c + 1);
      void hifzRepository.logConfidence([ayah.ayahKey], 'easy');

      const nextIdx = idx + 1;
      const nextKey = queueRef.current[nextIdx];
      const nextAyah = nextKey ? ayahsMapRef.current.get(nextKey) : undefined;

      // Persist checkpoint for seamless resume after refresh / phone call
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

      // Safe idempotent Khatma progress update (NEVER double-counts repeats!)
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
        if (khatmaRes?.newlyCompletedPage) {
          onKhatmaChanged?.();
        }
        if (khatmaRes?.portionCompleteToday) {
          completedTodayKhatma = true;
        }
      }

      if (nextIdx >= queueRef.current.length) {
        if (completedTodayKhatma || (prefsRef.current.khatmaLinkEnabled && activeKhatma)) {
          setKhatmaPortionDone(true);
        }
        engine?.markRangeComplete(
          completedTodayKhatma
            ? 'أتممت ورد اليوم من الختمة، تقبّل الله منك'
            : 'أحسنت، اكتملت الجلسة بحمد الله'
        );
        setSessionActive(false);
        sessionActiveRef.current = false;
        if (prefsRef.current.voiceGuidanceEnabled && !skipVoiceFeedback) {
          await engine?.emitFeedback(
            'correct',
            completedTodayKhatma ? 'أتممت ورد اليوم من الختمة' : 'أحسنت، اكتملت الجلسة',
            'range_complete',
            completedTodayKhatma ? 'أتممت ورد اليوم من الختمة' : 'أحسنت، اكتملت الجلسة'
          );
        }
        return;
      }

      // Brief dignified confirmation (~650ms) then automatic hands-free advance
      if (engine && !skipVoiceFeedback) {
        engine.stopMicImmediate();
        const feedbackPromise = engine.emitFeedback(
          'correct',
          'أحسنت',
          'feedback_correct',
          'أحسنت، ننتقل تلقائياً للآية التالية'
        );
        await Promise.all([
          feedbackPromise,
          new Promise<void>((resolve) => window.setTimeout(resolve, 650)),
        ]);
      }

      if (!sessionActiveRef.current && !manualModeRef.current) return;
      setQueueIdx(nextIdx);
      queueIdxRef.current = nextIdx;
      setLiveMatchedWords(0);
      earlyAdvanceFiredRef.current = false;
      void runAyahStepRef.current(nextIdx);
    },
    [clearInterimDebounce, onKhatmaChanged]
  );

  const handleRetryAyah = useCallback(
    async (idx: number, rateOverride?: number, missedPhrase?: string | null) => {
      const engine = engineRef.current;
      clearInterimDebounce();
      const nextRetryCount = retriesRef.current + 1;
      setConsecutiveRetries(nextRetryCount);
      retriesRef.current = nextRetryCount;

      const phrase = missedPhrase ?? lastMissedPhraseRef.current;
      // Progressive gentle retry ladder:
      // Attempt 1: soft low tone + normal replay
      // Attempt 2: missed phrase cue + 0.85x
      // Attempt 3+: calm options panel shown inline; replay softly at 0.85x (or manual override)
      const gentleRate =
        rateOverride ?? (nextRetryCount >= 2 ? 0.85 : undefined);
      const cueMsg =
        nextRetryCount >= 2 && phrase
          ? `لنعد من عند ${phrase}`
          : nextRetryCount >= 2
            ? 'لنعد الآية ببطء معاً'
            : 'لنعد الآية معاً';

      if (engine) {
        await engine.emitFeedback('retry', cueMsg, 'feedback_retry', cueMsg);
      }
      if (!sessionActiveRef.current) return;
      // Pause automatic replay on Attempt 3+ so the calm options panel lets the learner choose
      if (nextRetryCount >= 3 && !rateOverride) {
        setSessionActive(false);
        sessionActiveRef.current = false;
        return;
      }
      setLiveMatchedWords(0);
      earlyAdvanceFiredRef.current = false;
      void runAyahStepRef.current(idx, gentleRate);
    },
    [clearInterimDebounce]
  );

  evaluateTurnRef.current = async (transcript: string, isInterimCheck = false) => {
    const idx = queueIdxRef.current;
    const key = queueRef.current[idx];
    const ayah = key ? ayahsMapRef.current.get(key) : undefined;
    if (!ayah || !sessionActiveRef.current) return;

    const expected = buildDisplayWordTokens(ayah.textUthmani);
    const result = evaluateAyahRecitation(
      expected,
      transcript,
      prefsRef.current.sensitivity,
      {
        surahNumber: ayah.surahNumber,
        ayahNumber: ayah.ayahNumber,
      }
    );

    setLiveTotalWords(result.totalWords);
    setLiveMatchedWords(result.matchedCount);

    if (isInterimCheck) {
      // Instant early auto-advance ONLY when coverage AND ending words both pass!
      if (result.isReadyForEarlyAdvance && !earlyAdvanceFiredRef.current) {
        earlyAdvanceFiredRef.current = true;
        engineRef.current?.stopMicImmediate();
        await handlePassedAyah(ayah, idx);
      }
      return;
    }

    // Timeout / manual finish check: accept if coverage passed (forgiving fallback for slow endings)
    if (result.passed) {
      earlyAdvanceFiredRef.current = true;
      await handlePassedAyah(ayah, idx);
    } else {
      setLastWordDiff(result.wordDiff);
      setLastMissedPhraseAr(result.missedPhraseAr);
      lastMissedPhraseRef.current = result.missedPhraseAr;
      await handleRetryAyah(idx, undefined, result.missedPhraseAr);
    }
  };

  runAyahStepRef.current = async (idx: number, rateOverride?: number) => {
    const engine = engineRef.current;
    const key = queueRef.current[idx];
    const ayah = key ? ayahsMapRef.current.get(key) : undefined;
    if (!engine || !ayah) return;

    audioEngine.pause();
    earlyAdvanceFiredRef.current = false;
    setLiveMatchedWords(0);
    setLiveTotalWords(buildDisplayWordTokens(ayah.textUthmani).length);

    const p = prefsRef.current;
    const surahName = quranRepository.getSurahMeta(ayah.surahNumber)?.nameAr ?? '';
    const urls = resolveAyahAudioUrls(ayah.surahNumber, ayah.ayahNumber, p.reciterId);
    const rate = rateOverride ?? p.playbackRate;
    const listenLoops = Math.max(1, Math.min(3, p.listenBeforeRepeat));

    let lastDurationMs = 4500;
    const tokenBefore = engine.getSessionToken();

    for (let rep = 0; rep < listenLoops; rep += 1) {
      if (!sessionActiveRef.current) return;
      const playRes = await engine.playSheikhAyah(
        urls,
        rate,
        `استمع إلى سورة ${surahName}، الآية ${formatMushafNumber(ayah.ayahNumber, true)}`
      );
      if (playRes.token !== engine.getSessionToken() || !sessionActiveRef.current) return;
      if (playRes.durationMs > 0) lastDurationMs = playRes.durationMs;
      if (!playRes.completed && rep === 0) {
        onToast?.('تعذّر تشغيل صوت القارئ حالياً؛ يمكنك المتابعة بالقراءة أو إعادة المحاولة.');
        break;
      }
    }

    if (!sessionActiveRef.current || (tokenBefore === engine.getSessionToken() && urls.length === 0)) {
      return;
    }

    if (manualModeRef.current || !isSpeechRecognitionSupported()) {
      engine.setState('listening', 'دورك الآن — ردّد الآية ثم اضغط التالي');
      return;
    }

    // Smart breathing silence window & generous cap for long ayahs (> 22 words)
    const wordCount = buildDisplayWordTokens(ayah.textUthmani).length;
    const silenceTimeoutMs = wordCount > LONG_AYAH_WORD_THRESHOLD ? 3400 : 2500;
    const maxListeningMs = Math.max(10000, Math.round(lastDurationMs * 2.4));

    engine.startListeningAfterEchoBuffer({
      delayMs: p.echoBufferMs,
      silenceTimeoutMs,
      maxListeningMs,
      playReadyChime: true,
      announcementAr: 'دورك الآن — ردّد الآية',
    });
  };

  const handleStartSession = useCallback(() => {
    if (ayahs.length === 0) return;
    audioEngine.pause();
    const builtQueue = buildVoicePracticeQueue(
      ayahs.map((a) => a.ayahKey),
      prefs.eachAyahRepeats,
      prefs.blockRepeats,
      prefs.cumulative
    );

    // If linked to Khatma with a saved resume ayah inside this portion, start right there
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
    setConsecutiveRetries(0);
    retriesRef.current = 0;
    setLastWordDiff(null);
    setLastMissedPhraseAr(null);
    lastMissedPhraseRef.current = null;
    setHintVisible(false);
    setCompletedCount(0);
    setKhatmaPortionDone(false);
    setLiveMatchedWords(0);
    earlyAdvanceFiredRef.current = false;
    setSessionActive(true);
    sessionActiveRef.current = true;
    void runAyahStepRef.current(startIdx);
  }, [ayahs, linkedPlan?.voiceResumeAyahKey, prefs.blockRepeats, prefs.cumulative, prefs.eachAyahRepeats, prefs.khatmaLinkEnabled]);

  // Allow Hub Quick-Start card to trigger session start smoothly once ayahs finish loading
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
    if (sessionActiveRef.current) {
      engine.pause();
      setSessionActive(false);
      sessionActiveRef.current = false;
    } else if (queueRef.current.length > 0 && engine.getSnapshot().state !== 'range_complete') {
      setSessionActive(true);
      sessionActiveRef.current = true;
      void runAyahStepRef.current(queueIdxRef.current);
    } else {
      handleStartSession();
    }
  }, [clearInterimDebounce, handleStartSession]);

  const handleFinishRecitingNow = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    clearInterimDebounce();
    if (engine.getSnapshot().state === 'listening') {
      const transcript = engine.finishListeningTurn();
      void evaluateTurnRef.current(transcript, false);
    }
  }, [clearInterimDebounce]);

  const handleRepeatCurrent = useCallback(
    (rateOverride?: number) => {
      if (queueRef.current.length === 0) {
        if (ayahs.length > 0) handleStartSession();
        return;
      }
      earlyAdvanceFiredRef.current = false;
      setSessionActive(true);
      sessionActiveRef.current = true;
      void runAyahStepRef.current(queueIdxRef.current, rateOverride);
    },
    [ayahs.length, handleStartSession]
  );

  const handleStepAyah = useCallback(
    (delta: number) => {
      if (queueRef.current.length === 0) return;
      clearInterimDebounce();
      earlyAdvanceFiredRef.current = false;
      const next = Math.max(0, Math.min(queueRef.current.length - 1, queueIdxRef.current + delta));
      setQueueIdx(next);
      queueIdxRef.current = next;
      setConsecutiveRetries(0);
      retriesRef.current = 0;
      setLastWordDiff(null);
      setLastMissedPhraseAr(null);
      lastMissedPhraseRef.current = null;
      setHintVisible(false);
      setLiveMatchedWords(0);
      if (sessionActiveRef.current) {
        void runAyahStepRef.current(next);
      } else {
        const key = queueRef.current[next];
        const ay = key ? ayahsMapRef.current.get(key) : null;
        if (ay) announce(`الآية ${formatMushafNumber(ay.ayahNumber, true)}`, true);
      }
    },
    [announce, clearInterimDebounce]
  );

  const handleContinueTomorrowWird = () => {
    if (!linkedPlan || !khatmaPortion) return;
    const nextFrom = Math.min(604, khatmaPortion.toPage + 1);
    const nextTo = Math.min(604, nextFrom + Math.max(0, khatmaPortion.dailyTargetPages - 1));
    setTomorrowOverrideRange({fromPage: nextFrom, toPage: nextTo});
    setKhatmaPortionDone(false);
    setQueue([]);
    setQueueIdx(0);
  };

  // Accessible keyboard & headset shortcuts: Space / R / N / H / ArrowLeft / ArrowRight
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
      } else if (e.key === 'h' || e.key === 'H') {
        e.preventDefault();
        handleRepeatCurrent(0.8);
      } else if (e.key === 'n' || e.key === 'N' || e.key === 'ArrowLeft') {
        e.preventDefault();
        handleStepAyah(1);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        handleStepAyah(-1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleFinishRecitingNow, handlePauseToggle, handleRepeatCurrent, handleStepAyah]);

  const currentState = engineSnap?.state ?? 'idle';
  const isListening = currentState === 'listening';
  const isAudioOrSpeech = Boolean(engineSnap?.isSpeechActive || engineSnap?.isAudioActive);
  const isSheikh = currentState === 'sheikh_reciting';
  const isCorrect = currentState === 'feedback_correct' || currentState === 'range_complete';
  const isRetry = currentState === 'feedback_retry';

  // Active step in the 3-step live strip
  const liveStep: 1 | 2 | 3 = isCorrect
    ? 3
    : isListening || currentState === 'starting_mic' || currentState === 'evaluating'
      ? 2
      : 1;

  // Intra-page Khatma progress label (e.g., "ورد اليوم • صفحة ٢ من ٤ • الآية ١٥")
  const khatmaBadgeText = useMemo(() => {
    if (!prefs.khatmaLinkEnabled || !khatmaPortion || !activeAyah) return null;
    const totalSpan = Math.max(1, khatmaPortion.toPage - khatmaPortion.fromPage + 1);
    const currentOffset = Math.max(
      1,
      Math.min(totalSpan, activeAyah.pageNumber - khatmaPortion.fromPage + 1)
    );
    return `ورد اليوم · صفحة ${formatMushafNumber(currentOffset, useArabicIndic)} من ${formatMushafNumber(totalSpan, useArabicIndic)} · آية ${formatMushafNumber(activeAyah.ayahNumber, useArabicIndic)}`;
  }, [activeAyah, khatmaPortion, prefs.khatmaLinkEnabled, useArabicIndic]);

  return (
    <div className={`space-y-4 ${prefs.highContrastMode ? 'contrast-125' : ''}`}>
      {/* Screen-reader live regions */}
      <div role="status" aria-live="assertive" aria-atomic="true" className="sr-only">
        {assertiveAnnouncement}
      </div>
      <div role="status" aria-live="polite" aria-atomic="true" className="sr-only">
        {politeAnnouncement}
      </div>

      {/* Minimal Top Utility Bar (just Hide Text & Session Settings) */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            aria-pressed={prefs.hideTextFocus}
            onClick={() => onUpdatePrefs({hideTextFocus: !prefs.hideTextFocus})}
            className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border px-3 text-xs transition-colors cursor-pointer shrink-0 ${
              prefs.hideTextFocus
                ? 'border-[var(--midad-accent)]/60 bg-accent-soft text-accent font-medium'
                : 'border-hairline bg-sheet text-ink-secondary hover:text-ink'
            }`}
          >
            {prefs.hideTextFocus ? <EyeOff size={15} strokeWidth={1.5} /> : <Eye size={15} strokeWidth={1.5} />}
            <span>{prefs.hideTextFocus ? 'إظهار النص' : 'إخفاء النص'}</span>
          </button>

          {prefs.khatmaLinkEnabled && linkedPlan && (
            <span className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--midad-accent)]/40 bg-accent-soft/60 px-3 min-h-[44px] text-[11px] text-accent truncate">
              <BookMarked size={13} strokeWidth={1.5} className="shrink-0" />
              <span className="truncate">{khatmaBadgeText ?? `مرتبط بـ ${linkedPlan.title}`}</span>
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={() => setSettingsOpen(true)}
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-hairline bg-sheet px-3.5 text-xs text-ink hover:border-hairline-strong cursor-pointer shrink-0"
        >
          <SlidersHorizontal size={15} strokeWidth={1.5} className="text-accent" />
          <span>إعدادات الجلسة</span>
        </button>
      </div>

      {rangeError && (
        <div
          role="alert"
          className="rounded-xl border border-[#C97B63]/40 bg-[#C97B63]/10 px-4 py-3 text-xs text-[#C97B63]"
        >
          {rangeError}
        </div>
      )}

      {/* Calm, Uncluttered Primary Stage */}
      <section
        aria-label="منصة التلقين الصوتي"
        className={`rounded-3xl border bg-sheet px-5 py-6 sm:px-8 sm:py-7 text-center space-y-5 transition-colors ${
          isListening
            ? 'border-[var(--midad-accent)]/70'
            : isCorrect
              ? 'border-[#5DA396]/60'
              : 'border-hairline'
        }`}
      >
        {/* Surah / Ayah / Repeat Counter Header */}
        <div className="space-y-1">
          <p className="text-xs text-accent font-medium">
            {activeSurahMeta ? `سورة ${activeSurahMeta.nameAr}` : 'مختبر التلقين الصوتي'}
            {activeAyah && (
              <>
                {' · '}الآية {formatMushafNumber(activeAyah.ayahNumber, useArabicIndic)}
              </>
            )}
            {activeRepeatMeta && (
              <>
                {' · '}تكرار {formatMushafNumber(activeRepeatMeta.current, useArabicIndic)} من{' '}
                {formatMushafNumber(activeRepeatMeta.total, useArabicIndic)}
              </>
            )}
          </p>
          <p className={`font-medium text-ink ${prefs.highContrastMode ? 'text-xl sm:text-2xl' : 'text-base sm:text-lg'}`}>
            {stateLabelAr(currentState)}
          </p>
        </div>

        {/* Live 3-Step Hairline Progress Strip */}
        <div
          aria-label="مراحل التلقين"
          className="grid grid-cols-3 gap-1.5 max-w-md mx-auto text-[11px]"
        >
          {(
            [
              [1, '١. استمع للشيخ'],
              [2, '٢. ردّد الآن'],
              [3, '٣. انتقال تلقائي'],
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

        {/* Gentle Breathing Geometric Halo */}
        <div className="flex justify-center" aria-hidden="true">
          <div className="relative flex h-24 w-24 sm:h-28 sm:w-28 items-center justify-center">
            <motion.svg
              viewBox="0 0 120 120"
              className="absolute inset-0 h-full w-full"
              animate={
                isListening
                  ? {
                      scale: isAudioOrSpeech ? [1, 1.13, 1] : [1, 1.06, 1],
                      opacity: isAudioOrSpeech ? [0.65, 1, 0.65] : [0.45, 0.78, 0.45],
                    }
                  : isSheikh
                    ? {scale: [1, 1.05, 1], opacity: [0.45, 0.85, 0.45]}
                    : isCorrect
                      ? {scale: [1, 1.08, 1], opacity: [0.7, 1, 0.8]}
                      : {scale: 1, opacity: 0.4}
              }
              transition={
                isListening || isSheikh
                  ? {duration: isAudioOrSpeech ? 1.3 : isListening ? 2.2 : 2.7, repeat: Infinity, ease: 'easeInOut'}
                  : {duration: 0.35}
              }
            >
              <circle
                cx="60"
                cy="60"
                r="52"
                fill="none"
                stroke={isCorrect ? '#5DA396' : isRetry ? '#C97B63' : 'var(--midad-accent)'}
                strokeWidth="1.35"
                strokeDasharray={isListening ? 'none' : '4 5'}
              />
              <circle
                cx="60"
                cy="60"
                r="40"
                fill="none"
                stroke={isCorrect ? '#5DA396' : 'var(--midad-accent)'}
                strokeWidth="1.1"
                opacity="0.6"
              />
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
              {isListening ? (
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

        {/* Spacious Ayah Text with calm terracotta underline diff on missed/mismatched words */}
        {activeAyah && !prefs.hideTextFocus && (
          <div className="space-y-2.5">
            <p
              className={`font-quran text-ink leading-[2.4] max-w-2xl mx-auto px-2 ${
                prefs.highContrastMode ? 'text-[28px] sm:text-[34px]' : 'text-[25px] sm:text-[30px]'
              }`}
            >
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
                : activeAyah.textUthmani}
            </p>
            {lastMissedPhraseAr && (
              <p
                role="status"
                className="text-xs text-[#C97B63] leading-relaxed max-w-md mx-auto"
              >
                {lastWordDiff?.some((d) => d.status === 'mismatch')
                  ? `توقّفنا عند: «${lastMissedPhraseAr}»`
                  : `كلمة فائتة: «${lastMissedPhraseAr}»`}
              </p>
            )}
          </div>
        )}

        {/* Calm first-letter hint when requested on hidden text or retry 3+ */}
        {activeAyah && hintVisible && (
          <p
            role="status"
            className="inline-flex items-center gap-2 rounded-xl border border-[var(--midad-accent)]/40 bg-accent-soft/55 px-4 py-2 text-xs text-accent"
          >
            تلميح البداية: «
            {buildDisplayWordTokens(activeAyah.textUthmani)
              .slice(0, 2)
              .map((t) => getFirstLetterHint(t.raw))
              .join(' ')}
            »
          </p>
        )}

        {/* Live Word-Progress Feedback while speaking */}
        {isListening && !manualMode && liveTotalWords > 0 && (
          <div className="flex flex-col items-center gap-2">
            <span className="inline-flex items-center gap-2 rounded-full border border-[var(--midad-accent)]/40 bg-accent-soft/60 px-4 py-1.5 text-xs text-accent tabular-nums">
              قرأت {formatMushafNumber(liveMatchedWords, useArabicIndic)} من{' '}
              {formatMushafNumber(liveTotalWords, useArabicIndic)} كلمات
            </span>
            {engineSnap?.combinedTranscript && (
              <p className="text-xs text-ink-secondary max-w-lg mx-auto line-clamp-2">
                {engineSnap.combinedTranscript}
              </p>
            )}
          </div>
        )}

        {/* Progressive Retry Ladder — Attempt 3+ Calm Options Panel */}
        {consecutiveRetries >= 3 && activeAyah && currentState !== 'range_complete' && (
          <div className="rounded-2xl border border-[var(--midad-accent)]/35 bg-accent-soft/45 p-4 space-y-3 text-xs text-ink max-w-lg mx-auto">
            <p className="text-ink-secondary">
              لا بأس أبداً — اختر الطريقة التي تناسبك الآن:
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => handleRepeatCurrent(0.75)}
                className="min-h-[44px] rounded-xl border border-[var(--midad-accent)]/55 bg-sheet px-3 font-medium text-accent cursor-pointer"
              >
                <span dir="ltr" className="bidi-ltr">0.75x</span> أبطئ
              </button>
              <button
                type="button"
                onClick={() => {
                  setHintVisible(true);
                  if (prefs.hideTextFocus) onUpdatePrefs({hideTextFocus: false});
                }}
                className="min-h-[44px] rounded-xl border border-hairline-strong bg-sheet px-3 text-ink cursor-pointer"
              >
                إظهار تلميح
              </button>
              <button
                type="button"
                onClick={() => handleStepAyah(1)}
                disabled={queueIdx >= queue.length - 1}
                className="min-h-[44px] rounded-xl border border-hairline-strong bg-sheet px-3 text-ink disabled:opacity-35 cursor-pointer"
              >
                انتقل للتالية
              </button>
              <button
                type="button"
                onClick={() => {
                  setManualMode(true);
                  engineRef.current?.stopMicImmediate();
                  setSessionActive(true);
                  sessionActiveRef.current = true;
                }}
                className="min-h-[44px] rounded-xl border border-hairline-strong bg-sheet px-3 text-ink cursor-pointer"
              >
                الوضع اليدوي
              </button>
            </div>
          </div>
        )}

        {/* Fallback Banner when browser SpeechRecognition unsupported or mic denied */}
        {engineSnap?.errorMessageAr && (
          <div
            role="status"
            className="rounded-xl border border-hairline bg-canvas px-4 py-3 text-xs text-ink-secondary leading-relaxed max-w-lg mx-auto"
          >
            {engineSnap.errorMessageAr}
          </div>
        )}

        {/* Primary Action Area — Calm, Focused, Uncluttered */}
        <div className="space-y-3 pt-1 max-w-md mx-auto">
          {currentState === 'range_complete' && khatmaPortionDone ? (
            <div className="rounded-2xl border border-[#5DA396]/50 bg-[#5DA396]/10 p-5 space-y-4">
              <p className="font-editorial text-xl font-bold text-ink">
                أتممت ورد اليوم من الختمة — تقبل الله منك
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {onGoHome && (
                  <button
                    type="button"
                    onClick={onGoHome}
                    className="min-h-[48px] rounded-xl border border-hairline-strong bg-sheet px-4 text-sm font-medium text-ink cursor-pointer"
                  >
                    العودة للرئيسية
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleContinueTomorrowWird}
                  className="min-h-[48px] rounded-xl bg-[var(--midad-accent)] px-4 text-sm font-medium text-[var(--midad-on-accent)] cursor-pointer"
                >
                  متابعة إلى ورد الغد
                </button>
              </div>
            </div>
          ) : currentState === 'range_complete' ? (
            <div className="space-y-3">
              <p className="text-sm text-ink-secondary">
                أتممت {formatMushafNumber(completedCount, useArabicIndic)} خطوة ترديد — حُفظت للمراجعة المتباعدة تلقائياً.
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
              className="w-full min-h-[76px] rounded-2xl bg-[var(--midad-accent)] text-[var(--midad-on-accent)] text-base sm:text-lg font-medium inline-flex items-center justify-center gap-3 hover:opacity-90 transition-opacity disabled:opacity-45 cursor-pointer"
            >
              <Play size={21} strokeWidth={1.6} />
              <span>ابدأ التلقين</span>
            </button>
          ) : isListening && !manualMode ? (
            <button
              type="button"
              onClick={handleFinishRecitingNow}
              className="w-full min-h-[76px] rounded-2xl border-2 border-[var(--midad-accent)] bg-accent-soft text-accent text-base sm:text-lg font-medium inline-flex items-center justify-center gap-3 cursor-pointer"
            >
              <Check size={22} strokeWidth={1.65} />
              <span>أنهيت الترديد</span>
            </button>
          ) : manualMode && sessionActive ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => activeAyah && void handlePassedAyah(activeAyah, queueIdx, true)}
                className="min-h-[68px] rounded-2xl bg-[var(--midad-accent)] text-[var(--midad-on-accent)] text-sm font-medium inline-flex items-center justify-center gap-2 cursor-pointer px-4"
              >
                <Check size={19} strokeWidth={1.65} />
                <span>قرأت الآية صحيحة — التالي</span>
              </button>
              <button
                type="button"
                onClick={() => handleRepeatCurrent()}
                className="min-h-[68px] rounded-2xl border border-hairline-strong bg-canvas text-ink text-sm font-medium inline-flex items-center justify-center gap-2 cursor-pointer px-4"
              >
                <RotateCcw size={17} strokeWidth={1.5} />
                <span>أعد الآية</span>
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={handlePauseToggle}
              className="w-full min-h-[76px] rounded-2xl bg-[var(--midad-accent)] text-[var(--midad-on-accent)] text-base sm:text-lg font-medium inline-flex items-center justify-center gap-3 cursor-pointer"
            >
              {sessionActive ? <Pause size={21} strokeWidth={1.6} /> : <Play size={21} strokeWidth={1.6} />}
              <span>{sessionActive ? 'توقف مؤقت' : 'متابعة التلقين'}</span>
            </button>
          )}

          {/* Always-visible escape hatch during listening or retry */}
          {!manualMode && activeAyah && currentState !== 'range_complete' && (isListening || isRetry || consecutiveRetries > 0) && (
            <button
              type="button"
              onClick={() => {
                engineRef.current?.stopMicImmediate();
                setSessionActive(true);
                sessionActiveRef.current = true;
                void handlePassedAyah(activeAyah, queueIdx, true);
              }}
              className="w-full min-h-[48px] rounded-xl border border-[#5DA396]/55 bg-[#5DA396]/10 text-[#5DA396] text-xs sm:text-sm font-medium inline-flex items-center justify-center gap-2 hover:opacity-90 cursor-pointer"
            >
              <Check size={16} strokeWidth={1.65} />
              <span>قرأتها صحيحة — التالي</span>
            </button>
          )}

          {/* Exactly Two Calm Secondary Buttons */}
          {queue.length > 0 && currentState !== 'range_complete' && (
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => handleRepeatCurrent()}
                className="min-h-[50px] rounded-xl border border-hairline bg-canvas text-ink inline-flex items-center justify-center gap-2 text-xs sm:text-sm hover:border-hairline-strong cursor-pointer"
              >
                <RotateCcw size={15} strokeWidth={1.5} />
                <span>أعد الآية</span>
              </button>
              <button
                type="button"
                onClick={() => handleStepAyah(1)}
                disabled={queueIdx >= queue.length - 1}
                className="min-h-[50px] rounded-xl border border-hairline bg-canvas text-ink inline-flex items-center justify-center gap-2 text-xs sm:text-sm hover:border-hairline-strong disabled:opacity-35 cursor-pointer"
              >
                <span>التالية</span>
                <ChevronLeft size={16} strokeWidth={1.5} />
              </button>
            </div>
          )}

          {/* Quiet Manual Mode Toggle */}
          <div className="pt-0.5">
            <button
              type="button"
              onClick={() => {
                const next = !manualMode;
                setManualMode(next);
                if (next) engineRef.current?.stopMicImmediate();
              }}
              className="min-h-[40px] px-3 text-xs text-ink-muted hover:text-accent underline underline-offset-4 cursor-pointer"
            >
              {manualMode ? 'تفعيل الميكروفون' : 'الوضع اليدوي بدون ميكروفون'}
            </button>
          </div>
        </div>

        {/* Whisper-quiet single-line privacy note */}
        <p className="text-[11px] text-ink-muted leading-relaxed max-w-lg mx-auto">
          يُعالج الصوت عبر خدمة المتصفح ولا يُسجَّل في خوادم مِداد · يقيّم التعرّف دقّة الكلمات فقط لا أحكام التجويد التفصيلية.
        </p>
      </section>

      {/* Collapsible Settings Bottom Sheet (Progressive Disclosure) */}
      <AnimatePresence>
        {settingsOpen && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="إعدادات الجلسة"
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
                <h2 className="text-base font-medium text-ink">إعدادات الجلسة</h2>
                <button
                  type="button"
                  onClick={() => setSettingsOpen(false)}
                  aria-label="إغلاق إعدادات الجلسة"
                  className="w-11 h-11 rounded-lg inline-flex items-center justify-center text-ink-muted hover:text-ink cursor-pointer"
                >
                  <X size={18} strokeWidth={1.5} />
                </button>
              </div>

              <div className="overflow-y-auto px-5 py-5 space-y-5 text-xs">
                {/* Optional Khatma Link Toggle */}
                <div className="rounded-xl border border-hairline bg-canvas p-4 space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <div className="space-y-0.5">
                      <p className="text-sm font-medium text-ink">ربط بالختمة الحالية</p>
                      <p className="text-[11px] text-ink-muted">
                        اختياري — يحسب الصفحة الجديدة مرة واحدة فقط دون مضاعفة عند التكرار
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={prefs.khatmaLinkEnabled}
                      disabled={khatmaPlans.length === 0}
                      onClick={() => onUpdatePrefs({khatmaLinkEnabled: !prefs.khatmaLinkEnabled})}
                      className={`min-h-[40px] px-3.5 rounded-lg border shrink-0 cursor-pointer disabled:opacity-45 ${
                        prefs.khatmaLinkEnabled
                          ? 'border-[var(--midad-accent)] bg-accent-soft text-accent font-medium'
                          : 'border-hairline bg-sheet text-ink-secondary'
                      }`}
                    >
                      {prefs.khatmaLinkEnabled ? 'مفعّل' : 'متوقف'}
                    </button>
                  </div>

                  {khatmaPlans.length === 0 ? (
                    <button
                      type="button"
                      onClick={() => {
                        setSettingsOpen(false);
                        onOpenKhatma?.();
                      }}
                      className="text-xs text-accent underline underline-offset-4 cursor-pointer"
                    >
                      لا توجد ختمة نشطة — أنشئ ختمة
                    </button>
                  ) : prefs.khatmaLinkEnabled && khatmaPlans.length > 1 ? (
                    <select
                      value={linkedPlan?.id ?? ''}
                      onChange={(e) => onUpdatePrefs({linkedKhatmaPlanId: e.target.value})}
                      className="min-h-[44px] w-full rounded-lg border border-hairline bg-sheet px-3 text-[16px] sm:text-xs text-ink"
                    >
                      {khatmaPlans.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.title} (ص {formatMushafNumber(p.currentPage, useArabicIndic)})
                        </option>
                      ))}
                    </select>
                  ) : null}
                </div>

                {/* Reciter */}
                <label className="block space-y-1.5">
                  <span className="text-ink font-medium">القارئ</span>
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

                {/* Speed */}
                <div className="space-y-2">
                  <span className="text-ink font-medium block">سرعة القراءة</span>
                  <div className="grid grid-cols-4 gap-2">
                    {SPEED_OPTIONS.map((spd) => (
                      <button
                        key={spd}
                        type="button"
                        onClick={() => onUpdatePrefs({playbackRate: spd})}
                        className={`min-h-[44px] rounded-xl border tabular-nums cursor-pointer ${
                          prefs.playbackRate === spd
                            ? 'border-[var(--midad-accent)] bg-accent-soft text-accent font-medium'
                            : 'border-hairline bg-canvas text-ink-secondary'
                        }`}
                      >
                        <span dir="ltr" className="bidi-ltr">{spd}x</span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Sensitivity & Listen loops */}
                <div className="grid grid-cols-2 gap-3">
                  <label className="block space-y-1.5">
                    <span className="text-ink font-medium">حساسية التصحيح</span>
                    <select
                      value={prefs.sensitivity}
                      onChange={(e) =>
                        onUpdatePrefs({sensitivity: e.target.value as MatchSensitivity})
                      }
                      className="min-h-[48px] w-full rounded-xl border border-hairline bg-canvas px-3 text-[16px] sm:text-sm text-ink"
                    >
                      <option value="relaxed">متساهل (٧٢٪)</option>
                      <option value="balanced">متوازن (٨٠٪)</option>
                      <option value="strict">دقيق (٩٠٪)</option>
                    </select>
                  </label>

                  <label className="block space-y-1.5">
                    <span className="text-ink font-medium">استماع قبل الترديد</span>
                    <select
                      value={prefs.listenBeforeRepeat}
                      onChange={(e) =>
                        onUpdatePrefs({
                          listenBeforeRepeat: Number(e.target.value) as 1 | 2 | 3,
                        })
                      }
                      className="min-h-[48px] w-full rounded-xl border border-hairline bg-canvas px-3 text-[16px] sm:text-sm text-ink"
                    >
                      <option value={1}>مرة واحدة</option>
                      <option value={2}>مرتين</option>
                      <option value={3}>ثلاث مرات</option>
                    </select>
                  </label>
                </div>

                {/* Repeats */}
                <div className="grid grid-cols-2 gap-3">
                  <label className="block space-y-1.5">
                    <span className="text-ink font-medium">تكرار كل آية</span>
                    <input
                      type="number"
                      min={1}
                      max={10}
                      value={prefs.eachAyahRepeats}
                      onChange={(e) =>
                        onUpdatePrefs({
                          eachAyahRepeats: Math.max(1, Math.min(10, Number(e.target.value) || 1)),
                        })
                      }
                      className="min-h-[48px] w-full rounded-xl border border-hairline bg-canvas px-3 text-center text-[16px] text-ink tabular-nums"
                    />
                  </label>
                  <label className="block space-y-1.5">
                    <span className="text-ink font-medium">تكرار النطاق</span>
                    <input
                      type="number"
                      min={1}
                      max={10}
                      value={prefs.blockRepeats}
                      onChange={(e) =>
                        onUpdatePrefs({
                          blockRepeats: Math.max(1, Math.min(10, Number(e.target.value) || 1)),
                        })
                      }
                      className="min-h-[48px] w-full rounded-xl border border-hairline bg-canvas px-3 text-center text-[16px] text-ink tabular-nums"
                    />
                  </label>
                </div>

                {/* Dialect & Echo buffer */}
                <label className="block space-y-1.5">
                  <span className="text-ink font-medium">اللهجة</span>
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
                  <p className="text-[11px] text-ink-muted">
                    ارفع الفاصل نحو 550–700ms عند استخدام سماعات البلوتوث لمنع التقاط صدى صوت الشيخ.
                  </p>
                </div>

                {/* Isolated 5-second Mic Test Tool */}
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

                {/* Accessibility & Audio cues */}
                <div className="space-y-2">
                  <button
                    type="button"
                    role="switch"
                    aria-checked={prefs.highContrastMode}
                    onClick={() => onUpdatePrefs({highContrastMode: !prefs.highContrastMode})}
                    className={`w-full min-h-[48px] px-4 rounded-xl border flex items-center justify-between cursor-pointer ${
                      prefs.highContrastMode
                        ? 'border-[var(--midad-accent)] bg-accent-soft text-accent'
                        : 'border-hairline bg-canvas text-ink-secondary'
                    }`}
                  >
                    <span>وضع الكلمات الكبيرة والتباين العالي</span>
                    <span>{prefs.highContrastMode ? 'مفعّل' : 'متوقف'}</span>
                  </button>

                  <button
                    type="button"
                    role="switch"
                    aria-checked={prefs.cumulative}
                    onClick={() => onUpdatePrefs({cumulative: !prefs.cumulative})}
                    className={`w-full min-h-[48px] px-4 rounded-xl border flex items-center justify-between cursor-pointer ${
                      prefs.cumulative
                        ? 'border-[var(--midad-accent)] bg-accent-soft text-accent'
                        : 'border-hairline bg-canvas text-ink-secondary'
                    }`}
                  >
                    <span>التكرار التراكمي (١ ← ١+٢ ← ١+٢+٣)</span>
                    <span>{prefs.cumulative ? 'مفعّل' : 'متوقف'}</span>
                  </button>

                  <button
                    type="button"
                    role="switch"
                    aria-checked={prefs.chimesEnabled}
                    onClick={() => onUpdatePrefs({chimesEnabled: !prefs.chimesEnabled})}
                    className={`w-full min-h-[48px] px-4 rounded-xl border flex items-center justify-between cursor-pointer ${
                      prefs.chimesEnabled
                        ? 'border-[var(--midad-accent)] bg-accent-soft text-accent'
                        : 'border-hairline bg-canvas text-ink-secondary'
                    }`}
                  >
                    <span>نغمات صوتية هادئة</span>
                    <span>{prefs.chimesEnabled ? 'مفعّل' : 'متوقف'}</span>
                  </button>

                  <button
                    type="button"
                    role="switch"
                    aria-checked={prefs.voiceGuidanceEnabled}
                    onClick={() =>
                      onUpdatePrefs({voiceGuidanceEnabled: !prefs.voiceGuidanceEnabled})
                    }
                    className={`w-full min-h-[48px] px-4 rounded-xl border flex items-center justify-between cursor-pointer ${
                      prefs.voiceGuidanceEnabled
                        ? 'border-[var(--midad-accent)] bg-accent-soft text-accent'
                        : 'border-hairline bg-canvas text-ink-secondary'
                    }`}
                  >
                    <span>الإرشاد الصوتي الناطق</span>
                    <span>{prefs.voiceGuidanceEnabled ? 'مفعّل' : 'متوقف'}</span>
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
