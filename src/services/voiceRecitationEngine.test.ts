import {describe, it} from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_ECHO_BUFFER_MS,
  MAX_AUTO_RESTARTS,
  ONSTART_WATCHDOG_MS,
  VoiceRecitationEngine,
  clampEchoBufferMs,
  getLocaleFallbackChain,
  mergeOverlappingTranscript,
  type AudioHandleLike,
  type SpeechRecognitionLike,
} from './voiceRecitationEngine';

function createFakeTimers() {
  let nextId = 1;
  const scheduled: Array<{id: number; fn: () => void; ms: number; cleared: boolean}> = [];
  return {
    scheduled,
    setTimeoutFn: (fn: () => void, ms: number) => {
      const id = nextId++;
      scheduled.push({id, fn, ms, cleared: false});
      return id;
    },
    clearTimeoutFn: (id: number) => {
      const item = scheduled.find((s) => s.id === id);
      if (item) item.cleared = true;
    },
    flushDelay: (ms?: number) => {
      const copy = [...scheduled];
      for (const item of copy) {
        if (!item.cleared && (ms === undefined || item.ms === ms)) {
          item.cleared = true;
          item.fn();
        }
      }
    },
  };
}

function createFakeRecognition(opts?: {autoFireOnStart?: boolean}) {
  const autoStart = opts?.autoFireOnStart ?? true;
  const rec: SpeechRecognitionLike & {started: boolean; aborted: boolean; stopped: boolean} = {
    lang: '',
    continuous: false,
    interimResults: false,
    started: false,
    aborted: false,
    stopped: false,
    onstart: null,
    onaudiostart: null,
    onsoundstart: null,
    onspeechstart: null,
    onspeechend: null,
    onresult: null,
    onerror: null,
    onend: null,
    start() {
      this.started = true;
      if (autoStart) this.onstart?.();
    },
    stop() {
      this.stopped = true;
    },
    abort() {
      this.aborted = true;
    },
  };
  return rec;
}

describe('VoiceRecitationEngine acoustic isolation & resilience', () => {
  it('defaults echo buffer to 400ms and clamps Bluetooth range 250–700ms', () => {
    assert.equal(DEFAULT_ECHO_BUFFER_MS, 400);
    assert.equal(clampEchoBufferMs(100), 250);
    assert.equal(clampEchoBufferMs(650), 650);
    assert.equal(clampEchoBufferMs(900), 700);
  });

  it('aborts SpeechRecognition BEFORE playing Sheikh audio and waits 400ms default after ended', async () => {
    const events: string[] = [];
    const timers = createFakeTimers();
    const recs: Array<ReturnType<typeof createFakeRecognition>> = [];

    let audioRef: AudioHandleLike | null = null;
    const engine = new VoiceRecitationEngine(
      {},
      {
        recognitionFactory: () => {
          const r = createFakeRecognition();
          const origStart = r.start.bind(r);
          const origAbort = r.abort.bind(r);
          r.start = () => {
            events.push('mic_start');
            origStart();
          };
          r.abort = () => {
            events.push('mic_abort');
            origAbort();
          };
          recs.push(r);
          return r;
        },
        audioFactory: () => {
          audioRef = {
            src: '',
            playbackRate: 1,
            duration: 3.2,
            onended: null,
            onerror: null,
            play: async () => {
              events.push('sheikh_play');
            },
            pause: () => {
              events.push('sheikh_pause');
            },
          };
          return audioRef;
        },
        playCue: (kind) => events.push(`cue:${kind}`),
        setTimeoutFn: timers.setTimeoutFn,
        clearTimeoutFn: timers.clearTimeoutFn,
      }
    );

    engine.startListeningAfterEchoBuffer();
    timers.flushDelay(400);
    assert.equal(engine.getSnapshot().isMicOpen, true);
    assert.equal(recs.length, 1);

    const playPromise = engine.playSheikhAyah(['https://example.com/112001.mp3'], 1.0);
    assert.ok(
      events.indexOf('mic_abort') < events.indexOf('sheikh_play'),
      `Expected mic_abort before sheikh_play, got: ${events.join(', ')}`
    );
    assert.equal(engine.getSnapshot().state, 'sheikh_reciting');
    assert.equal(engine.getSnapshot().isMicOpen, false);

    audioRef!.onended?.();
    const res = await playPromise;
    assert.equal(res.completed, true);

    engine.startListeningAfterEchoBuffer();
    assert.equal(engine.getSnapshot().state, 'starting_mic');
    assert.equal(recs.length, 1);

    const bufferTimer = timers.scheduled.find((t) => !t.cleared && t.ms === 400);
    assert.ok(bufferTimer, 'Expected a 400ms post-audio echo buffer timer');

    timers.flushDelay(400);
    assert.equal(recs.length, 2);
    assert.equal(engine.getSnapshot().state, 'listening');
    assert.equal(engine.getSnapshot().isMicOpen, true);
  });

  it('collapses Android Chrome duplicate/overlapping final transcripts cleanly', () => {
    assert.equal(mergeOverlappingTranscript('قل هو الله', 'قل هو الله احد'), 'قل هو الله احد');
    assert.equal(mergeOverlappingTranscript('الحمد لله رب', 'رب العالمين'), 'الحمد لله رب العالمين');
    assert.equal(mergeOverlappingTranscript('قل هو الله', 'قل هو الله'), 'قل هو الله');
    assert.equal(mergeOverlappingTranscript('الحمد لله رب العالمين', 'العالمين'), 'الحمد لله رب العالمين');

    const timers = createFakeTimers();
    const recs: Array<ReturnType<typeof createFakeRecognition>> = [];
    const engine = new VoiceRecitationEngine(
      {},
      {
        recognitionFactory: () => {
          const r = createFakeRecognition();
          recs.push(r);
          return r;
        },
        playCue: () => {},
        setTimeoutFn: timers.setTimeoutFn,
        clearTimeoutFn: timers.clearTimeoutFn,
      }
    );

    engine.startListeningAfterEchoBuffer({delayMs: 250});
    timers.flushDelay(250);

    // Event 1: result 0 final
    recs[0].onresult?.({
      resultIndex: 0,
      results: {
        length: 1,
        0: {isFinal: true, length: 1, 0: {transcript: 'قل هو الله'}},
      },
    });
    // Event 2: Android Chrome re-emits index 0 plus overlapping phrase at index 1
    recs[0].onresult?.({
      resultIndex: 1,
      results: {
        length: 2,
        0: {isFinal: true, length: 1, 0: {transcript: 'قل هو الله'}},
        1: {isFinal: true, length: 1, 0: {transcript: 'قل هو الله احد'}},
      },
    });

    assert.equal(engine.getSnapshot().finalTranscript, 'قل هو الله احد');
    assert.equal(engine.getSnapshot().combinedTranscript, 'قل هو الله احد');
  });

  it('tracks 4s onstart watchdog and retries once before manual fallback', () => {
    const timers = createFakeTimers();
    const recs: Array<ReturnType<typeof createFakeRecognition>> = [];
    const engine = new VoiceRecitationEngine(
      {},
      {
        recognitionFactory: () => {
          const r = createFakeRecognition({autoFireOnStart: false});
          recs.push(r);
          return r;
        },
        playCue: () => {},
        setTimeoutFn: timers.setTimeoutFn,
        clearTimeoutFn: timers.clearTimeoutFn,
      }
    );

    engine.startListeningAfterEchoBuffer({delayMs: 250});
    timers.flushDelay(250);
    assert.equal(recs.length, 1);

    // First 4s watchdog fires -> aborts & schedules single retry
    timers.flushDelay(ONSTART_WATCHDOG_MS);
    assert.equal(recs[0].aborted, true);
    timers.flushDelay(180);
    assert.equal(recs.length, 2);

    // Second 4s watchdog fires -> enters manual fallback calmly
    timers.flushDelay(ONSTART_WATCHDOG_MS);
    assert.equal(engine.getSnapshot().manualFallbackRequired, true);
    assert.equal(engine.getSnapshot().errorCode, 'start-timeout');
  });

  it('bounds Chrome idle onend auto-restarts to MAX_AUTO_RESTARTS (3)', () => {
    assert.equal(MAX_AUTO_RESTARTS, 3);
    const timers = createFakeTimers();
    const recs: Array<ReturnType<typeof createFakeRecognition>> = [];
    let timedOut = false;

    const engine = new VoiceRecitationEngine(
      {
        onListeningTimeout: () => {
          timedOut = true;
        },
      },
      {
        recognitionFactory: () => {
          const r = createFakeRecognition();
          recs.push(r);
          return r;
        },
        playCue: () => {},
        setTimeoutFn: timers.setTimeoutFn,
        clearTimeoutFn: timers.clearTimeoutFn,
      }
    );

    engine.startListeningAfterEchoBuffer({delayMs: 250});
    timers.flushDelay(250);
    recs[0].onend?.();
    timers.flushDelay(200);
    recs[1].onend?.();
    timers.flushDelay(400);
    recs[2].onend?.();
    timers.flushDelay(600);
    assert.equal(recs.length, 4); // initial + 3 restarts
    recs[3].onend?.();
    assert.equal(timedOut, true);
    assert.equal(engine.getSnapshot().isMicOpen, false);
  });

  it('auto-falls back on language-not-supported: ar-SA -> ar-EG -> ar', () => {
    assert.deepEqual(getLocaleFallbackChain('ar-SA'), ['ar-SA', 'ar-EG', 'ar']);
    const timers = createFakeTimers();
    const recs: Array<ReturnType<typeof createFakeRecognition>> = [];

    const engine = new VoiceRecitationEngine(
      {},
      {
        recognitionFactory: () => {
          const r = createFakeRecognition();
          recs.push(r);
          return r;
        },
        playCue: () => {},
        setTimeoutFn: timers.setTimeoutFn,
        clearTimeoutFn: timers.clearTimeoutFn,
      }
    );

    engine.startListeningAfterEchoBuffer({delayMs: 250});
    timers.flushDelay(250);
    assert.equal(recs[0].lang, 'ar-SA');

    recs[0].onerror?.({error: 'language-not-supported'});
    timers.flushDelay(180);
    assert.equal(recs[1].lang, 'ar-EG');

    recs[1].onerror?.({error: 'language-not-supported'});
    timers.flushDelay(180);
    assert.equal(recs[2].lang, 'ar');
  });

  it('ignores aborted error and handles fatal not-allowed permission error', () => {
    const timers = createFakeTimers();
    const recs: Array<ReturnType<typeof createFakeRecognition>> = [];

    const engine = new VoiceRecitationEngine(
      {},
      {
        recognitionFactory: () => {
          const r = createFakeRecognition();
          recs.push(r);
          return r;
        },
        playCue: () => {},
        setTimeoutFn: timers.setTimeoutFn,
        clearTimeoutFn: timers.clearTimeoutFn,
      }
    );

    engine.startListeningAfterEchoBuffer({delayMs: 250});
    timers.flushDelay(250);

    recs[0].onerror?.({error: 'aborted'});
    assert.equal(engine.getSnapshot().state, 'listening');
    assert.equal(engine.getSnapshot().manualFallbackRequired, false);

    recs[0].onerror?.({error: 'not-allowed'});
    assert.equal(engine.getSnapshot().state, 'unsupported_or_error');
    assert.equal(engine.getSnapshot().manualFallbackRequired, true);
    assert.equal(engine.getSnapshot().errorCode, 'not-allowed');
  });

  it('cancels stale echo buffer timers immediately when paused', () => {
    const timers = createFakeTimers();
    let micCreated = 0;

    const engine = new VoiceRecitationEngine(
      {},
      {
        recognitionFactory: () => {
          micCreated += 1;
          return createFakeRecognition();
        },
        playCue: () => {},
        setTimeoutFn: timers.setTimeoutFn,
        clearTimeoutFn: timers.clearTimeoutFn,
      }
    );

    engine.startListeningAfterEchoBuffer({delayMs: 400});
    engine.pause();
    timers.flushDelay(400);

    assert.equal(micCreated, 0);
    assert.equal(engine.getSnapshot().state, 'paused');
  });

  it('activates manual fallback gracefully when SpeechRecognition is unsupported', () => {
    const timers = createFakeTimers();
    const engine = new VoiceRecitationEngine(
      {},
      {
        recognitionFactory: () => null,
        playCue: () => {},
        setTimeoutFn: timers.setTimeoutFn,
        clearTimeoutFn: timers.clearTimeoutFn,
      }
    );

    engine.startListeningAfterEchoBuffer({delayMs: 250});
    timers.flushDelay(250);

    const snap = engine.getSnapshot();
    assert.equal(snap.state, 'unsupported_or_error');
    assert.equal(snap.manualFallbackRequired, true);
    assert.equal(snap.isMicOpen, false);
  });

  it('triggers onListeningTimeout at maxListeningMs cap even if silence timer keeps resetting', () => {
    const timers = createFakeTimers();
    const recs: Array<ReturnType<typeof createFakeRecognition>> = [];
    let timedOutTranscript: string | null = null;

    const engine = new VoiceRecitationEngine(
      {
        onListeningTimeout: (t) => {
          timedOutTranscript = t;
        },
      },
      {
        recognitionFactory: () => {
          const r = createFakeRecognition();
          recs.push(r);
          return r;
        },
        playCue: () => {},
        setTimeoutFn: timers.setTimeoutFn,
        clearTimeoutFn: timers.clearTimeoutFn,
      }
    );

    engine.startListeningAfterEchoBuffer({
      delayMs: 250,
      silenceTimeoutMs: 2500,
      maxListeningMs: 10000,
    });
    timers.flushDelay(250);

    recs[0].onresult?.({
      resultIndex: 0,
      results: {
        length: 1,
        0: {isFinal: false, length: 1, 0: {transcript: 'قل هو الله'}},
      },
    });

    timers.flushDelay(10000);
    assert.equal(timedOutTranscript, 'قل هو الله');
    assert.equal(engine.getSnapshot().isMicOpen, false);
  });

  it('sets maxAlternatives = 5 and collects all returned alternatives safely', () => {
    const timers = createFakeTimers();
    const recs: Array<ReturnType<typeof createFakeRecognition>> = [];
    let receivedAlts: string[] = [];

    const engine = new VoiceRecitationEngine(
      {
        onTranscript: (_combined, _final, _interim, alts) => {
          if (alts) receivedAlts = alts;
        },
      },
      {
        recognitionFactory: () => {
          const r = createFakeRecognition();
          recs.push(r);
          return r;
        },
        playCue: () => {},
        setTimeoutFn: timers.setTimeoutFn,
        clearTimeoutFn: timers.clearTimeoutFn,
      }
    );

    engine.startListeningAfterEchoBuffer({delayMs: 250});
    timers.flushDelay(250);
    assert.equal(recs[0].maxAlternatives, 5);

    recs[0].onresult?.({
      resultIndex: 0,
      results: {
        length: 1,
        0: {
          isFinal: true,
          length: 4,
          0: {transcript: ''},
          1: {transcript: 'الرحمن الرحم'},
          2: {transcript: 'الرحمان الرحيم'},
          3: {transcript: 'الرحمن الرحيم'},
        },
      },
    });

    assert.equal(engine.getSnapshot().finalTranscript, 'الرحمن الرحم');
    assert.ok(receivedAlts.includes('الرحمان الرحيم'));
    assert.ok(receivedAlts.includes('الرحمن الرحيم'));
  });
});
