import React, {useEffect, useRef, useState} from 'react';
import {Mic, MicOff, Square} from 'lucide-react';
import {
  VoiceRecitationEngine,
  isSpeechRecognitionSupported,
  type SpeechLocale,
  type VoiceEngineSnapshot,
} from '../../../services/voiceRecitationEngine';

interface MicTestPanelProps {
  locale: SpeechLocale;
  onBeforeStart?: () => void;
}

/**
 * Isolated 5-second live transcript test tool inside Hifz Session Settings.
 * Runs its own short-lived VoiceRecitationEngine so it NEVER mutates Hifz progress.
 */
export const MicTestPanel: React.FC<MicTestPanelProps> = ({locale, onBeforeStart}) => {
  const engineRef = useRef<VoiceRecitationEngine | null>(null);
  const [snap, setSnap] = useState<VoiceEngineSnapshot | null>(null);
  const [testing, setTesting] = useState(false);
  const [lastResult, setLastResult] = useState<string | null>(null);
  const supported = isSpeechRecognitionSupported();

  useEffect(() => {
    const engine = new VoiceRecitationEngine({
      onStateChange: (next) => {
        setSnap(next);
        if (!next.isMicTesting && next.combinedTranscript) {
          setLastResult(next.combinedTranscript);
        }
        setTesting(next.isMicTesting);
      },
    });
    engine.configure({locale, chimesEnabled: false, voiceGuidanceEnabled: false});
    engineRef.current = engine;
    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, [locale]);

  const handleToggle = () => {
    const engine = engineRef.current;
    if (!engine) return;
    if (testing) {
      if (engine.getSnapshot().combinedTranscript) {
        setLastResult(engine.getSnapshot().combinedTranscript);
      }
      engine.stopMicTest();
      setTesting(false);
      return;
    }
    onBeforeStart?.();
    setLastResult(null);
    engine.configure({locale, chimesEnabled: false, voiceGuidanceEnabled: false});
    engine.startMicTest(5000);
    setTesting(true);
  };

  const liveText = snap?.combinedTranscript || (testing ? '' : lastResult || '');

  return (
    <div className="rounded-xl border border-hairline bg-canvas p-4 space-y-3">
      <div className="flex items-center justify-between gap-3">
        <div className="space-y-0.5">
          <p className="text-sm font-medium text-ink">اختبار الميكروفون</p>
          <p className="text-[11px] text-ink-muted">
            تجربة مباشرة لمدة ٥ ثوانٍ — لا تؤثر على تقدّمك في الحفظ
          </p>
        </div>
        <button
          type="button"
          disabled={!supported}
          onClick={handleToggle}
          className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border px-3.5 text-xs font-medium shrink-0 cursor-pointer disabled:opacity-45 ${
            testing
              ? 'border-[#C97B63]/65 bg-[#C97B63]/10 text-[#C97B63]'
              : 'border-[var(--midad-accent)] bg-accent-soft text-accent'
          }`}
        >
          {!supported ? (
            <>
              <MicOff size={14} strokeWidth={1.5} />
              <span>غير مدعوم</span>
            </>
          ) : testing ? (
            <>
              <Square size={12} strokeWidth={1.7} />
              <span>إيقاف</span>
            </>
          ) : (
            <>
              <Mic size={14} strokeWidth={1.5} />
              <span>اختبار ٥ ثوانٍ</span>
            </>
          )}
        </button>
      </div>

      {!supported ? (
        <p className="text-[11px] text-ink-muted leading-relaxed">
          المتصفح الحالي لا يدعم التعرّف الصوتي المباشر؛ يمكنك استخدام الوضع اليدوي بكل هدوء.
        </p>
      ) : (testing || liveText || snap?.errorMessageAr) ? (
        <div
          role="status"
          aria-live="polite"
          className="rounded-lg border border-hairline bg-sheet px-3.5 py-2.5 text-xs leading-relaxed min-h-[42px] flex items-center justify-between gap-2"
        >
          <span className={snap?.errorMessageAr ? 'text-[#C97B63]' : liveText ? 'text-ink' : 'text-ink-muted'}>
            {snap?.errorMessageAr
              ? snap.errorMessageAr
              : liveText
                ? liveText
                : 'تحدّث الآن بكلمة أو آية قصيرة...'}
          </span>
          {testing && (
            <span
              aria-hidden="true"
              className={`h-2.5 w-2.5 rounded-full shrink-0 ${
                snap?.isSpeechActive
                  ? 'bg-[var(--midad-accent)] animate-pulse'
                  : 'bg-ink-muted/45 animate-pulse'
              }`}
            />
          )}
        </div>
      ) : null}
    </div>
  );
};
