import {describe, it} from 'node:test';
import assert from 'node:assert/strict';
import {
  VoiceRecitationEngine,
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

function createFakeRecognition() {
  const rec: SpeechRecognitionLike & {started: boolean; aborted: boolean; stopped: boolean} = {
    lang: '',
    continuous: false,
    interimResults: false,
    started: false,
    aborted: false,
    stopped: false,
    onstart: null,
    onresult: null,
    onerror: null,
    onend: null,
    start() {
      this.started = true;
      this.onstart?.();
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
  it('aborts SpeechRecognition BEFORE playing Sheikh audio and waits 350ms after ended before reopening', async () => {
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

    // 1. Open mic first
    engine.startListeningAfterEchoBuffer({delayMs: 350});
    timers.flushDelay(350);
    assert.equal(engine.getSnapshot().isMicOpen, true);
    assert.equal(recs.length, 1);

    // 2. Now play Sheikh audio -> MUST abort mic BEFORE play()!
    const playPromise = engine.playSheikhAyah(['https://example.com/112001.mp3'], 1.0);
    assert.ok(
      events.indexOf('mic_abort') < events.indexOf('sheikh_play'),
      `Expected mic_abort before sheikh_play, got: ${events.join(', ')}`
    );
    assert.equal(engine.getSnapshot().state, 'sheikh_reciting');
    assert.equal(engine.getSnapshot().isMicOpen, false);

    // Finish Sheikh audio
    audioRef!.onended?.();
    const res = await playPromise;
    assert.equal(res.completed, true);

    // 3. Restart listening after default 350ms echo buffer
    engine.startListeningAfterEchoBuffer();
    assert.equal(engine.getSnapshot().state, 'starting_mic');
    assert.equal(engine.getSnapshot().isMicOpen, false);
    assert.equal(recs.length, 1); // Still NOT open during echo buffer!

    // Confirm scheduled delay is 350ms
    const bufferTimer = timers.scheduled.find((t) => !t.cleared && t.ms === 350);
    assert.ok(bufferTimer, 'Expected a 350ms post-audio echo buffer timer');

    // Fire 350ms buffer -> mic reopens cleanly
    timers.flushDelay(350);
    assert.equal(recs.length, 2);
    assert.equal(engine.getSnapshot().state, 'listening');
    assert.equal(engine.getSnapshot().isMicOpen, true);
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

    engine.startListeningAfterEchoBuffer({delayMs: 350});
    engine.pause();
    timers.flushDelay(350);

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

  it('auto-restarts on Chrome idle onend while preserving prior final transcript', () => {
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
    assert.equal(recs.length, 1);

    // Emit final transcript
    recs[0].onresult?.({
      resultIndex: 0,
      results: {
        length: 1,
        0: {isFinal: true, length: 1, 0: {transcript: 'قل هو الله'}},
      },
    });

    // Simulate Chrome idle cutoff
    recs[0].onend?.();
    timers.flushDelay(200);
    assert.equal(recs.length, 2);

    // Subsequent phrase appends cleanly
    recs[1].onresult?.({
      resultIndex: 0,
      results: {
        length: 1,
        0: {isFinal: true, length: 1, 0: {transcript: 'احد'}},
      },
    });

    assert.equal(engine.getSnapshot().combinedTranscript, 'قل هو الله احد');
  });

  it('handles fatal not-allowed permission error by switching to manual fallback', () => {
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
    recs[0].onerror?.({error: 'not-allowed'});

    assert.equal(engine.getSnapshot().state, 'unsupported_or_error');
    assert.equal(engine.getSnapshot().manualFallbackRequired, true);
    assert.equal(engine.getSnapshot().errorCode, 'not-allowed');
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
      silenceTimeoutMs: 2200,
      maxListeningMs: 9000,
    });
    timers.flushDelay(250);

    recs[0].onresult?.({
      resultIndex: 0,
      results: {
        length: 1,
        0: {isFinal: false, length: 1, 0: {transcript: 'قل هو الله'}},
      },
    });

    // Trigger maxListeningMs cap
    timers.flushDelay(9000);
    assert.equal(timedOutTranscript, 'قل هو الله');
    assert.equal(engine.getSnapshot().isMicOpen, false);
  });
});
