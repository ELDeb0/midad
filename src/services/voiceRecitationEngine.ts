/**
 * Shared Voice Recitation & Acoustic-Isolation State Machine.
 * Used by BOTH:
 *  - Mode 1: التلقين الصوتي (Voice-Guided Echo Mode)
 *  - Mode 2: التسميع على صفحة خالية (Blank-Page Voice Reveal Mode)
 *
 * Critical guarantees:
 * 1) Strict mutual exclusion: SpeechRecognition is ALWAYS aborted/stopped BEFORE
 *    any Sheikh audio or synthesized spoken cue begins.
 * 2) Configurable post-audio echo buffer (default 400ms, range 250–700ms for Bluetooth)
 *    after Sheikh audio ends before restarting the microphone.
 * 3) Dual monotonic guards (sessionToken + attemptToken) invalidate every stale
 *    callback, watchdog, or timer on pause, ayah switch, retry, unmount, or visibilitychange.
 * 4) Android Chrome duplicate-transcript fix: strictly reads from event.resultIndex,
 *    tracks committed finals separately from live interim text, and collapses overlapping
 *    suffix/prefix phrases across restarts.
 * 5) NEVER calls getUserMedia simultaneously with SpeechRecognition.
 */

export type VoiceEngineState =
  | 'idle'
  | 'starting_mic'
  | 'sheikh_reciting'
  | 'listening'
  | 'evaluating'
  | 'feedback_correct'
  | 'feedback_retry'
  | 'paused'
  | 'range_complete'
  | 'unsupported_or_error';

export type SpeechLocale = 'ar-SA' | 'ar-EG';
export type EffectiveSpeechLocale = SpeechLocale | 'ar';

export type VoiceCueKind = 'mic_ready' | 'correct' | 'retry';

export interface RecognitionAlternativeLike {
  transcript: string;
  confidence?: number;
}

export interface RecognitionResultLike {
  readonly isFinal: boolean;
  readonly length: number;
  [index: number]: RecognitionAlternativeLike;
}

export interface RecognitionEventLike {
  readonly resultIndex: number;
  readonly results: {
    readonly length: number;
    [index: number]: RecognitionResultLike;
  };
}

export interface RecognitionErrorEventLike {
  readonly error: string;
  readonly message?: string;
}

export interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives?: number;
  onstart: (() => void) | null;
  onaudiostart?: (() => void) | null;
  onsoundstart?: (() => void) | null;
  onspeechstart?: (() => void) | null;
  onspeechend?: (() => void) | null;
  onresult: ((event: RecognitionEventLike) => void) | null;
  onerror: ((event: RecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

export interface AudioHandleLike {
  src: string;
  playbackRate: number;
  duration: number;
  onended: (() => void) | null;
  onerror: (() => void) | null;
  play(): Promise<void>;
  pause(): void;
  load?(): void;
}

export interface VoiceEngineSnapshot {
  state: VoiceEngineState;
  locale: SpeechLocale;
  activeLocale: EffectiveSpeechLocale;
  echoBufferMs: number;
  chimesEnabled: boolean;
  voiceGuidanceEnabled: boolean;
  interimTranscript: string;
  finalTranscript: string;
  combinedTranscript: string;
  errorCode: string | null;
  errorMessageAr: string | null;
  manualFallbackRequired: boolean;
  isMicOpen: boolean;
  isAudioActive: boolean;
  isSpeechActive: boolean;
  isMicTesting: boolean;
  lastDurationMs: number;
  announcementAr: string;
}

export interface VoiceEngineCallbacks {
  onStateChange?: (snapshot: VoiceEngineSnapshot) => void;
  onTranscript?: (combined: string, finalText: string, interimText: string) => void;
  onListeningTimeout?: (combinedTranscript: string) => void;
  onSheikhEnded?: (durationMs: number) => void;
}

export interface VoiceEngineAdapters {
  recognitionFactory?: () => SpeechRecognitionLike | null;
  audioFactory?: () => AudioHandleLike | null;
  playCue?: (kind: VoiceCueKind) => void;
  speakGuidance?: (text: string, locale: SpeechLocale) => Promise<void>;
  cancelGuidance?: () => void;
  setTimeoutFn?: (fn: () => void, ms: number) => number;
  clearTimeoutFn?: (id: number) => void;
}

export const DEFAULT_ECHO_BUFFER_MS = 400;
export const MIN_ECHO_BUFFER_MS = 250;
export const MAX_ECHO_BUFFER_MS = 700;
export const ONSTART_WATCHDOG_MS = 4000;
export const MAX_AUTO_RESTARTS = 3;

export function clampEchoBufferMs(ms: number): number {
  if (!Number.isFinite(ms)) return DEFAULT_ECHO_BUFFER_MS;
  return Math.max(MIN_ECHO_BUFFER_MS, Math.min(MAX_ECHO_BUFFER_MS, Math.round(ms)));
}

/**
 * Collapses duplicate or overlapping suffix/prefix phrases commonly emitted by
 * Android Chrome Web Speech API across continuous interim/final updates and restarts.
 */
export function mergeOverlappingTranscript(existing: string, incoming: string): string {
  const prevClean = existing.replace(/\s+/g, ' ').trim();
  const nextClean = incoming.replace(/\s+/g, ' ').trim();
  if (!prevClean) return nextClean;
  if (!nextClean) return prevClean;
  if (prevClean === nextClean) return prevClean;

  const prevWords = prevClean.split(' ');
  const nextWords = nextClean.split(' ');

  // Android Chrome sometimes re-emits the entire previous phrase with new tail words
  if (nextClean.startsWith(prevClean)) {
    return nextClean;
  }
  // Ignore stale shorter replay already contained at the tail of existing
  if (prevClean.endsWith(nextClean)) {
    return prevClean;
  }

  // Find longest suffix of prevWords matching prefix of nextWords (up to 12 words)
  const maxOverlap = Math.min(prevWords.length, nextWords.length, 12);
  let overlap = 0;
  for (let k = maxOverlap; k >= 1; k -= 1) {
    let allEqual = true;
    for (let i = 0; i < k; i += 1) {
      if (prevWords[prevWords.length - k + i] !== nextWords[i]) {
        allEqual = false;
        break;
      }
    }
    if (allEqual) {
      overlap = k;
      break;
    }
  }

  const tail = nextWords.slice(overlap);
  if (tail.length === 0) return prevClean;
  return [...prevWords, ...tail].join(' ');
}

export function getLocaleFallbackChain(preferred: SpeechLocale): EffectiveSpeechLocale[] {
  if (preferred === 'ar-EG') return ['ar-EG', 'ar-SA', 'ar'];
  return ['ar-SA', 'ar-EG', 'ar'];
}

export function isSpeechRecognitionSupported(): boolean {
  if (typeof window === 'undefined') return false;
  const w = window as unknown as Record<string, unknown>;
  return typeof w.SpeechRecognition === 'function' || typeof w.webkitSpeechRecognition === 'function';
}

function defaultRecognitionFactory(): SpeechRecognitionLike | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionLike;
    webkitSpeechRecognition?: new () => SpeechRecognitionLike;
  };
  const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
  if (!Ctor) return null;
  try {
    return new Ctor();
  } catch {
    return null;
  }
}

function defaultAudioFactory(): AudioHandleLike | null {
  if (typeof window === 'undefined' || typeof Audio === 'undefined') return null;
  const audio = new Audio();
  audio.preload = 'auto';
  return audio as unknown as AudioHandleLike;
}

let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (sharedAudioCtx) {
    if (sharedAudioCtx.state === 'suspended') {
      void sharedAudioCtx.resume().catch(() => {});
    }
    return sharedAudioCtx;
  }
  const w = window as unknown as {
    AudioContext?: typeof AudioContext;
    webkitAudioContext?: typeof AudioContext;
  };
  const Ctx = w.AudioContext || w.webkitAudioContext;
  if (!Ctx) return null;
  try {
    sharedAudioCtx = new Ctx();
    return sharedAudioCtx;
  } catch {
    return null;
  }
}

/**
 * Dignified, whisper-gentle Web Audio API cues (zero external MP3 lag, soft sine harmonics).
 */
export function playGentleVoiceCue(kind: VoiceCueKind): void {
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    const now = ctx.currentTime;
    const playTone = (freq: number, startOffset: number, duration: number, peakGain: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + startOffset);
      gain.gain.setValueAtTime(0.0001, now + startOffset);
      gain.gain.linearRampToValueAtTime(peakGain, now + startOffset + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + startOffset + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + startOffset);
      osc.stop(now + startOffset + duration + 0.02);
    };

    if (kind === 'mic_ready') {
      playTone(523.25, 0, 0.22, 0.055);
    } else if (kind === 'correct') {
      playTone(440, 0, 0.2, 0.055);
      playTone(554.37, 0.14, 0.3, 0.06);
    } else {
      playTone(329.63, 0, 0.28, 0.048);
    }
  } catch {
    // Never fail loudly when Web Audio is restricted
  }
}

function defaultSpeakGuidance(text: string, locale: SpeechLocale): Promise<void> {
  return new Promise((resolve) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window) || !text.trim()) {
      resolve();
      return;
    }
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = locale;
      utter.rate = 0.96;
      utter.volume = 0.85;
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        window.clearTimeout(fallbackTimer);
        resolve();
      };
      const fallbackTimer = window.setTimeout(done, 4200);
      utter.onend = done;
      utter.onerror = done;
      window.speechSynthesis.speak(utter);
    } catch {
      resolve();
    }
  });
}

function defaultCancelGuidance(): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    // Ignore
  }
}

function mapRecognitionErrorAr(code: string): {message: string; fatal: boolean} {
  switch (code) {
    case 'not-allowed':
    case 'service-not-allowed':
      return {
        message: 'لم يُسمح بالوصول إلى الميكروفون. افتح إذن الميكروفون من إعدادات المتصفح أو انتقل للوضع اليدوي.',
        fatal: true,
      };
    case 'audio-capture':
      return {
        message: 'تعذّر التقاط الصوت — قد يكون الميكروفون مشغولاً بمكالمة أو تطبيق آخر. أعد المحاولة أو استخدم الوضع اليدوي.',
        fatal: true,
      };
    case 'network':
      return {
        message: 'انقطع اتصال خدمة التعرّف الصوتي مؤقتاً. تحقّق من الإنترنت أو انتقل للوضع اليدوي.',
        fatal: true,
      };
    case 'language-not-supported':
      return {
        message: 'اللهجة المختارة غير مدعومة على هذا الجهاز. جارٍ التحويل تلقائياً للعربية المتاحة.',
        fatal: false,
      };
    case 'no-speech':
      return {
        message: 'لم يُلتقط صوت واضح بعد — اقترب من الميكروفون وحاول مجدداً بهدوء.',
        fatal: false,
      };
    case 'aborted':
      return {message: '', fatal: false};
    default:
      return {
        message: 'تعذّر إكمال التعرّف الصوتي في هذا المتصفح. الوضع اليدوي متاح دائماً.',
        fatal: true,
      };
  }
}

export class VoiceRecitationEngine {
  private readonly recognitionFactory: () => SpeechRecognitionLike | null;
  private readonly audioFactory: () => AudioHandleLike | null;
  private readonly playCueFn: (kind: VoiceCueKind) => void;
  private readonly speakGuidanceFn: (text: string, locale: SpeechLocale) => Promise<void>;
  private readonly cancelGuidanceFn: () => void;
  private readonly setTimeoutFn: (fn: () => void, ms: number) => number;
  private readonly clearTimeoutFn: (id: number) => void;
  private readonly callbacks: VoiceEngineCallbacks;

  private recognition: SpeechRecognitionLike | null = null;
  private audio: AudioHandleLike | null = null;
  private sessionToken = 0;
  private attemptToken = 0;
  private timers: Set<number> = new Set();
  private restartCount = 0;
  private watchdogRetried = false;
  private localeFallbackIdx = 0;
  private wantsListening = false;
  private accumulatedFinal = '';
  private committedFinals = new Map<number, string>();
  private silenceTimerId: number | null = null;
  private maxListenTimerId: number | null = null;
  private onstartWatchdogId: number | null = null;

  private snapshot: VoiceEngineSnapshot;

  constructor(callbacks: VoiceEngineCallbacks = {}, adapters: VoiceEngineAdapters = {}) {
    this.callbacks = callbacks;
    this.recognitionFactory = adapters.recognitionFactory ?? defaultRecognitionFactory;
    this.audioFactory = adapters.audioFactory ?? defaultAudioFactory;
    this.playCueFn = adapters.playCue ?? playGentleVoiceCue;
    this.speakGuidanceFn = adapters.speakGuidance ?? defaultSpeakGuidance;
    this.cancelGuidanceFn = adapters.cancelGuidance ?? defaultCancelGuidance;
    this.setTimeoutFn =
      adapters.setTimeoutFn ?? ((fn, ms) => window.setTimeout(fn, ms) as unknown as number);
    this.clearTimeoutFn =
      adapters.clearTimeoutFn ?? ((id) => window.clearTimeout(id));

    this.snapshot = {
      state: 'idle',
      locale: 'ar-SA',
      activeLocale: 'ar-SA',
      echoBufferMs: DEFAULT_ECHO_BUFFER_MS,
      chimesEnabled: true,
      voiceGuidanceEnabled: false,
      interimTranscript: '',
      finalTranscript: '',
      combinedTranscript: '',
      errorCode: null,
      errorMessageAr: null,
      manualFallbackRequired: !isSpeechRecognitionSupported(),
      isMicOpen: false,
      isAudioActive: false,
      isSpeechActive: false,
      isMicTesting: false,
      lastDurationMs: 0,
      announcementAr: '',
    };
  }

  getSnapshot(): VoiceEngineSnapshot {
    return this.snapshot;
  }

  getSessionToken(): number {
    return this.sessionToken;
  }

  configure(opts: Partial<Pick<VoiceEngineSnapshot, 'locale' | 'echoBufferMs' | 'chimesEnabled' | 'voiceGuidanceEnabled'>>): void {
    const localeChanged = opts.locale && opts.locale !== this.snapshot.locale;
    if (localeChanged) {
      this.localeFallbackIdx = 0;
    }
    this.patch({
      ...(opts.locale ? {locale: opts.locale, activeLocale: opts.locale} : {}),
      ...(opts.echoBufferMs !== undefined ? {echoBufferMs: clampEchoBufferMs(opts.echoBufferMs)} : {}),
      ...(opts.chimesEnabled !== undefined ? {chimesEnabled: opts.chimesEnabled} : {}),
      ...(opts.voiceGuidanceEnabled !== undefined ? {voiceGuidanceEnabled: opts.voiceGuidanceEnabled} : {}),
    });
  }

  setState(state: VoiceEngineState, announcementAr?: string): void {
    this.patch({
      state,
      ...(announcementAr !== undefined ? {announcementAr} : {}),
    });
  }

  resetTranscript(): void {
    this.accumulatedFinal = '';
    this.committedFinals.clear();
    this.patch({interimTranscript: '', finalTranscript: '', combinedTranscript: ''});
  }

  /**
   * Increments both tokens and immediately kills mic, audio, speech synthesis, and timers.
   */
  private bumpAndClear(): number {
    this.sessionToken += 1;
    this.attemptToken += 1;
    this.wantsListening = false;
    this.clearAllTimers();
    this.stopMicImmediate();
    this.stopAudioImmediate();
    this.cancelGuidanceFn();
    return this.sessionToken;
  }

  private clearAttemptTimers(): void {
    if (this.onstartWatchdogId !== null) {
      this.clearTimeoutFn(this.onstartWatchdogId);
      this.onstartWatchdogId = null;
    }
    if (this.silenceTimerId !== null) {
      this.clearTimeoutFn(this.silenceTimerId);
      this.silenceTimerId = null;
    }
    if (this.maxListenTimerId !== null) {
      this.clearTimeoutFn(this.maxListenTimerId);
      this.maxListenTimerId = null;
    }
  }

  private clearAllTimers(): void {
    this.clearAttemptTimers();
    for (const id of this.timers) {
      this.clearTimeoutFn(id);
    }
    this.timers.clear();
  }

  private schedule(ms: number, fn: (token: number) => void, expectedToken: number): number {
    const id = this.setTimeoutFn(() => {
      this.timers.delete(id);
      if (this.sessionToken !== expectedToken) return;
      fn(expectedToken);
    }, ms);
    this.timers.add(id);
    return id;
  }

  /**
   * Strict acoustic-echo guard: ALWAYS abort/stop recognition synchronously.
   */
  stopMicImmediate(): void {
    this.wantsListening = false;
    this.attemptToken += 1;
    this.clearAttemptTimers();
    const rec = this.recognition;
    this.recognition = null;
    if (rec) {
      rec.onstart = null;
      rec.onaudiostart = null;
      rec.onsoundstart = null;
      rec.onspeechstart = null;
      rec.onspeechend = null;
      rec.onresult = null;
      rec.onerror = null;
      rec.onend = null;
      try {
        rec.abort();
      } catch {
        try {
          rec.stop();
        } catch {
          // Ignore already stopped
        }
      }
    }
    if (this.snapshot.isMicOpen || this.snapshot.isAudioActive || this.snapshot.isSpeechActive || this.snapshot.isMicTesting) {
      this.patch({
        isMicOpen: false,
        isAudioActive: false,
        isSpeechActive: false,
        isMicTesting: false,
      });
    }
  }

  stopAudioImmediate(): void {
    const aud = this.audio;
    if (aud) {
      aud.onended = null;
      aud.onerror = null;
      try {
        aud.pause();
      } catch {
        // Ignore
      }
    }
  }

  /**
   * Plays a Sheikh audio track with fallback mirror URLs.
   * GUARANTEES microphone & speech synthesis are aborted BEFORE audio begins!
   */
  async playSheikhAyah(
    urls: string[],
    playbackRate = 1.0,
    announcementAr = 'استمع إلى تلاوة الشيخ'
  ): Promise<{completed: boolean; durationMs: number; token: number}> {
    const token = this.bumpAndClear();
    const validUrls = urls.filter((u) => Boolean(u && u.trim()));

    this.patch({
      state: 'sheikh_reciting',
      isMicOpen: false,
      isAudioActive: false,
      isSpeechActive: false,
      isMicTesting: false,
      errorCode: null,
      errorMessageAr: null,
      announcementAr,
    });

    if (validUrls.length === 0) {
      return {completed: false, durationMs: 0, token};
    }

    for (const url of validUrls) {
      if (this.sessionToken !== token) {
        return {completed: false, durationMs: 0, token};
      }
      const res = await this.playSingleUrl(url, playbackRate, token);
      if (this.sessionToken !== token) {
        return {completed: false, durationMs: 0, token};
      }
      if (res.completed) {
        this.patch({lastDurationMs: res.durationMs});
        this.callbacks.onSheikhEnded?.(res.durationMs);
        return {completed: true, durationMs: res.durationMs, token};
      }
    }

    return {completed: false, durationMs: 0, token};
  }

  private playSingleUrl(
    url: string,
    playbackRate: number,
    token: number
  ): Promise<{completed: boolean; durationMs: number}> {
    return new Promise((resolve) => {
      if (!this.audio) {
        this.audio = this.audioFactory();
      }
      const aud = this.audio;
      if (!aud) {
        resolve({completed: false, durationMs: 0});
        return;
      }

      let settled = false;
      const finish = (completed: boolean) => {
        if (settled) return;
        settled = true;
        aud.onended = null;
        aud.onerror = null;
        const durationMs =
          Number.isFinite(aud.duration) && aud.duration > 0
            ? Math.round((aud.duration * 1000) / Math.max(0.5, playbackRate))
            : 4500;
        resolve({completed, durationMs});
      };

      aud.onended = () => {
        if (this.sessionToken !== token) return finish(false);
        finish(true);
      };
      aud.onerror = () => finish(false);

      try {
        aud.src = url;
        aud.playbackRate = playbackRate;
        aud.load?.();
        const playPromise = aud.play();
        if (playPromise && typeof playPromise.catch === 'function') {
          playPromise.catch(() => finish(false));
        }
      } catch {
        finish(false);
      }
    });
  }

  /**
   * Plays an optional gentle cue and/or spoken Arabic guidance while keeping the mic closed.
   */
  async emitFeedback(
    kind: VoiceCueKind,
    spokenTextAr: string | undefined,
    nextState: VoiceEngineState,
    announcementAr: string
  ): Promise<number> {
    const token = this.bumpAndClear();
    this.patch({state: nextState, isMicOpen: false, announcementAr});

    if (this.snapshot.chimesEnabled) {
      this.playCueFn(kind);
    }

    if (this.snapshot.voiceGuidanceEnabled && spokenTextAr) {
      await this.speakGuidanceFn(spokenTextAr, this.snapshot.locale);
    }

    return token;
  }

  /**
   * Waits for the post-audio acoustic echo buffer (default 400ms, 250–700ms)
   * and then starts SpeechRecognition. Ensures speaker reverb never self-triggers.
   */
  startListeningAfterEchoBuffer(opts: {
    delayMs?: number;
    silenceTimeoutMs?: number;
    maxListeningMs?: number;
    playReadyChime?: boolean;
    announcementAr?: string;
    resetTranscript?: boolean;
  } = {}): number {
    const token = this.bumpAndClear();
    const delayMs = clampEchoBufferMs(opts.delayMs ?? this.snapshot.echoBufferMs);
    if (opts.resetTranscript !== false) {
      this.accumulatedFinal = '';
      this.committedFinals.clear();
      this.patch({interimTranscript: '', finalTranscript: '', combinedTranscript: ''});
    }

    this.patch({
      state: 'starting_mic',
      isMicOpen: false,
      isAudioActive: false,
      isSpeechActive: false,
      isMicTesting: false,
      errorCode: null,
      errorMessageAr: null,
      announcementAr: opts.announcementAr ?? 'استعد للترديد، سيُفتح الميكروفون الآن',
    });

    this.schedule(
      delayMs,
      () => {
        if (opts.playReadyChime !== false && this.snapshot.chimesEnabled) {
          this.playCueFn('mic_ready');
        }
        this.beginRecognitionSession(token, opts.silenceTimeoutMs, opts.maxListeningMs, false);
      },
      token
    );

    return token;
  }

  /**
   * Isolated 5-second live transcript test tool inside Session Settings.
   * Never mutates Hifz progress or plays feedback chimes.
   */
  startMicTest(durationMs = 5000): number {
    const token = this.bumpAndClear();
    this.accumulatedFinal = '';
    this.committedFinals.clear();
    this.patch({
      state: 'starting_mic',
      isMicOpen: false,
      isAudioActive: false,
      isSpeechActive: false,
      isMicTesting: true,
      interimTranscript: '',
      finalTranscript: '',
      combinedTranscript: '',
      errorCode: null,
      errorMessageAr: null,
      announcementAr: 'اختبار الميكروفون جارٍ لمدة خمس ثوانٍ',
    });

    this.beginRecognitionSession(token, undefined, durationMs, true);
    return token;
  }

  stopMicTest(): void {
    if (!this.snapshot.isMicTesting) return;
    this.stopMicImmediate();
    this.patch({state: 'idle', isMicTesting: false});
  }

  private beginRecognitionSession(
    token: number,
    silenceTimeoutMs: number | undefined,
    maxListeningMs: number | undefined,
    isMicTest: boolean
  ): void {
    if (this.sessionToken !== token) return;

    const rec = this.recognitionFactory();
    if (!rec) {
      this.patch({
        state: 'unsupported_or_error',
        manualFallbackRequired: true,
        isMicOpen: false,
        isMicTesting: false,
        errorCode: 'unsupported',
        errorMessageAr:
          'المتصفح الحالي لا يدعم التعرّف الصوتي العربي المباشر. يمكنك المتابعة بالوضع اليدوي بدون ميكروفون.',
        announcementAr: 'التعرّف الصوتي غير مدعوم، تم تفعيل الوضع اليدوي',
      });
      return;
    }

    this.restartCount = 0;
    this.watchdogRetried = false;
    this.wantsListening = true;
    const chain = getLocaleFallbackChain(this.snapshot.locale);
    this.localeFallbackIdx = 0;
    this.launchRecognitionInstance(rec, token, silenceTimeoutMs, maxListeningMs, chain[0], isMicTest);
  }

  private launchRecognitionInstance(
    rec: SpeechRecognitionLike,
    token: number,
    silenceTimeoutMs: number | undefined,
    maxListeningMs: number | undefined,
    activeLocale: EffectiveSpeechLocale,
    isMicTest: boolean
  ): void {
    this.attemptToken += 1;
    const attempt = this.attemptToken;
    this.committedFinals.clear();
    this.recognition = rec;
    rec.lang = activeLocale;
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 1;

    const isStale = () => this.sessionToken !== token || this.attemptToken !== attempt;

    const detachInstance = (inst: SpeechRecognitionLike) => {
      inst.onstart = null;
      inst.onaudiostart = null;
      inst.onsoundstart = null;
      inst.onspeechstart = null;
      inst.onspeechend = null;
      inst.onresult = null;
      inst.onerror = null;
      inst.onend = null;
    };

    const fireListeningTimeout = () => {
      if (isStale() || !this.wantsListening) return;
      const transcript = this.snapshot.combinedTranscript;
      this.stopMicImmediate();
      if (isMicTest) {
        this.patch({state: 'idle', isMicOpen: false, isMicTesting: false});
        return;
      }
      this.patch({state: 'evaluating', isMicOpen: false});
      this.callbacks.onListeningTimeout?.(transcript);
    };

    const armSilenceTimer = () => {
      if (!silenceTimeoutMs || silenceTimeoutMs <= 0) return;
      if (this.silenceTimerId !== null) {
        this.clearTimeoutFn(this.silenceTimerId);
      }
      this.silenceTimerId = this.setTimeoutFn(() => {
        this.silenceTimerId = null;
        fireListeningTimeout();
      }, silenceTimeoutMs);
    };

    const armMaxListenTimer = () => {
      if (!maxListeningMs || maxListeningMs <= 0 || this.maxListenTimerId !== null) return;
      this.maxListenTimerId = this.setTimeoutFn(() => {
        this.maxListenTimerId = null;
        fireListeningTimeout();
      }, maxListeningMs);
    };

    const retryInstanceWithGuard = (nextLocale: EffectiveSpeechLocale) => {
      if (this.sessionToken !== token || !this.wantsListening) return;
      if (this.recognition === rec) {
        detachInstance(rec);
        try {
          rec.abort();
        } catch {
          // Ignore InvalidStateError or already stopped
        }
        this.recognition = null;
      }
      this.schedule(
        180,
        () => {
          if (this.sessionToken !== token || !this.wantsListening) return;
          const nextRec = this.recognitionFactory();
          if (!nextRec) return;
          this.launchRecognitionInstance(
            nextRec,
            token,
            silenceTimeoutMs,
            maxListeningMs,
            nextLocale,
            isMicTest
          );
        },
        token
      );
    };

    // 4-second onstart watchdog: abort & retry once if Chrome hangs without firing onstart
    if (this.onstartWatchdogId !== null) {
      this.clearTimeoutFn(this.onstartWatchdogId);
    }
    this.onstartWatchdogId = this.setTimeoutFn(() => {
      this.onstartWatchdogId = null;
      if (isStale() || !this.wantsListening) return;
      if (!this.watchdogRetried) {
        this.watchdogRetried = true;
        retryInstanceWithGuard(activeLocale);
      } else {
        this.wantsListening = false;
        this.stopMicImmediate();
        this.patch({
          state: 'unsupported_or_error',
          manualFallbackRequired: true,
          isMicOpen: false,
          isMicTesting: false,
          errorCode: 'start-timeout',
          errorMessageAr: 'استغرق فتح الميكروفون وقتاً أطول من المعتاد. تحقّق من الإذن أو استخدم الوضع اليدوي.',
          announcementAr: 'تعذّر بدء الميكروفون، تم تفعيل الوضع اليدوي',
        });
      }
    }, ONSTART_WATCHDOG_MS);

    rec.onstart = () => {
      if (isStale()) return;
      if (this.onstartWatchdogId !== null) {
        this.clearTimeoutFn(this.onstartWatchdogId);
        this.onstartWatchdogId = null;
      }
      this.patch({
        state: 'listening',
        activeLocale,
        isMicOpen: true,
        isMicTesting: isMicTest,
        manualFallbackRequired: false,
        errorCode: null,
        errorMessageAr: null,
        announcementAr: isMicTest ? 'الميكروفون يعمل — تحدّث الآن' : 'دورك الآن — ردّد الآية',
      });
      armSilenceTimer();
      armMaxListenTimer();
    };

    rec.onaudiostart = () => {
      if (isStale()) return;
      this.patch({isAudioActive: true});
    };

    rec.onsoundstart = () => {
      if (isStale()) return;
      this.patch({isAudioActive: true});
    };

    rec.onspeechstart = () => {
      if (isStale()) return;
      this.patch({isAudioActive: true, isSpeechActive: true});
    };

    rec.onspeechend = () => {
      if (isStale()) return;
      this.patch({isSpeechActive: false});
    };

    rec.onresult = (event) => {
      if (isStale() || !this.wantsListening) return;

      const startIdx = Math.max(0, Number.isFinite(event.resultIndex) ? event.resultIndex : 0);
      let interim = '';

      // Android Chrome duplicate transcript fix:
      // process newly finalized segments strictly from event.resultIndex onward
      for (let i = startIdx; i < event.results.length; i += 1) {
        const res = event.results[i];
        if (!res) continue;
        const text = (res[0]?.transcript ?? '').replace(/\s+/g, ' ').trim();
        if (!text) continue;
        if (res.isFinal) {
          this.committedFinals.set(i, text);
        } else {
          interim = mergeOverlappingTranscript(interim, text);
        }
      }

      // Build ordered session final string collapsing any overlapping chunks
      const orderedKeys = Array.from(this.committedFinals.keys()).sort((a, b) => a - b);
      let sessionFinal = '';
      for (const k of orderedKeys) {
        const seg = this.committedFinals.get(k);
        if (seg) {
          sessionFinal = mergeOverlappingTranscript(sessionFinal, seg);
        }
      }

      const cleanFinal = mergeOverlappingTranscript(this.accumulatedFinal, sessionFinal);
      const cleanInterim = interim.replace(/\s+/g, ' ').trim();
      const combined = mergeOverlappingTranscript(cleanFinal, cleanInterim);

      this.patch({
        finalTranscript: cleanFinal,
        interimTranscript: cleanInterim,
        combinedTranscript: combined,
      });
      if (!isMicTest) {
        this.callbacks.onTranscript?.(combined, cleanFinal, cleanInterim);
      }
      armSilenceTimer();
    };

    rec.onerror = (event) => {
      if (isStale()) return;
      if (event.error === 'aborted') return;

      if (event.error === 'language-not-supported') {
        const chain = getLocaleFallbackChain(this.snapshot.locale);
        const nextIdx = this.localeFallbackIdx + 1;
        if (nextIdx < chain.length) {
          this.localeFallbackIdx = nextIdx;
          retryInstanceWithGuard(chain[nextIdx]);
          return;
        }
      }

      const mapped = mapRecognitionErrorAr(event.error);
      if (event.error === 'no-speech') {
        this.patch({
          errorCode: 'no-speech',
          errorMessageAr: mapped.message,
        });
        return;
      }

      if (mapped.fatal) {
        this.wantsListening = false;
        this.stopMicImmediate();
        this.patch({
          state: 'unsupported_or_error',
          manualFallbackRequired: true,
          isMicOpen: false,
          isMicTesting: false,
          errorCode: event.error,
          errorMessageAr: mapped.message,
          announcementAr: mapped.message,
        });
      }
    };

    rec.onend = () => {
      if (isStale()) return;
      if (this.onstartWatchdogId !== null) {
        this.clearTimeoutFn(this.onstartWatchdogId);
        this.onstartWatchdogId = null;
      }
      if (!this.wantsListening) return;

      // Preserve prior final text cleanly across Chrome's automatic idle cutoff
      this.accumulatedFinal = this.snapshot.finalTranscript;
      this.committedFinals.clear();

      if (this.restartCount >= MAX_AUTO_RESTARTS) {
        this.wantsListening = false;
        this.patch({isMicOpen: false, isAudioActive: false, isSpeechActive: false, isMicTesting: false});
        if (isMicTest) {
          this.patch({state: 'idle'});
          return;
        }
        const transcript = this.snapshot.combinedTranscript;
        this.patch({state: 'evaluating'});
        this.callbacks.onListeningTimeout?.(transcript);
        return;
      }

      this.restartCount += 1;
      const backoffMs = 200 * this.restartCount;
      this.schedule(
        backoffMs,
        () => {
          if (!this.wantsListening || this.sessionToken !== token) return;
          const nextRec = this.recognitionFactory();
          if (!nextRec) return;
          this.launchRecognitionInstance(
            nextRec,
            token,
            silenceTimeoutMs,
            maxListeningMs,
            activeLocale,
            isMicTest
          );
        },
        token
      );
    };

    try {
      rec.start();
    } catch (err) {
      const errName = (err as {name?: string} | null)?.name ?? '';
      // Gracefully recover once from InvalidStateError (stale instance still releasing mic)
      if (errName === 'InvalidStateError' && !this.watchdogRetried) {
        this.watchdogRetried = true;
        retryInstanceWithGuard(activeLocale);
        return;
      }
      this.wantsListening = false;
      this.clearAttemptTimers();
      this.patch({
        state: 'unsupported_or_error',
        manualFallbackRequired: true,
        isMicOpen: false,
        isMicTesting: false,
        errorCode: 'start-failed',
        errorMessageAr: 'تعذّر فتح الميكروفون. يمكنك المتابعة بالوضع اليدوي بدون ميكروفون.',
        announcementAr: 'تعذّر فتح الميكروفون',
      });
    }
  }

  /**
   * Manually concludes the current listening turn and returns the captured transcript.
   */
  finishListeningTurn(): string {
    const transcript = this.snapshot.combinedTranscript;
    this.stopMicImmediate();
    this.patch({state: 'evaluating', isMicOpen: false});
    return transcript;
  }

  pause(): void {
    this.bumpAndClear();
    this.patch({
      state: 'paused',
      isMicOpen: false,
      isAudioActive: false,
      isSpeechActive: false,
      isMicTesting: false,
      announcementAr: 'تم الإيقاف المؤقت',
    });
  }

  markRangeComplete(announcementAr = 'أحسنت، اكتمل النطاق بحمد الله'): void {
    this.bumpAndClear();
    if (this.snapshot.chimesEnabled) {
      this.playCueFn('correct');
    }
    this.patch({
      state: 'range_complete',
      isMicOpen: false,
      isAudioActive: false,
      isSpeechActive: false,
      isMicTesting: false,
      announcementAr,
    });
  }

  stopAndReset(): void {
    this.bumpAndClear();
    this.accumulatedFinal = '';
    this.committedFinals.clear();
    this.patch({
      state: 'idle',
      isMicOpen: false,
      isAudioActive: false,
      isSpeechActive: false,
      isMicTesting: false,
      interimTranscript: '',
      finalTranscript: '',
      combinedTranscript: '',
      errorCode: null,
      errorMessageAr: null,
      announcementAr: '',
    });
  }

  dispose(): void {
    this.bumpAndClear();
    this.audio = null;
  }

  private patch(partial: Partial<VoiceEngineSnapshot>): void {
    this.snapshot = {...this.snapshot, ...partial};
    this.callbacks.onStateChange?.(this.snapshot);
  }
}
