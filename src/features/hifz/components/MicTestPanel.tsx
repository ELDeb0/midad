import React, {useEffect, useMemo, useRef, useState} from 'react';
import {Check, Mic, MicOff, Square, AlertCircle} from 'lucide-react';
import {tokenizeQuranText} from '../../../services/arabicMatcher';
import {
  VoiceRecitationEngine,
  diagnoseVoiceEnvironment,
  isSpeechRecognitionSupported,
  type SpeechLocale,
  type VoiceEngineSnapshot,
  type VoiceEnvDiagnostics,
} from '../../../services/voiceRecitationEngine';

interface MicTestPanelProps {
  locale: SpeechLocale;
  onBeforeStart?: () => void;
}

const PERMISSION_LABELS_AR: Record<VoiceEnvDiagnostics['micPermission'], string> = {
  granted: 'مسموح',
  denied: 'مرفوض',
  prompt: 'سيُطلب عند التشغيل',
  unknown: 'غير محدّد',
};

/**
 * Isolated 5-second live transcript & environment diagnostic tool inside Hifz Session Settings.
 * Checks SpeechRecognition support, microphone permission, HTTPS secure context, and iframe nesting.
 */
export const MicTestPanel: React.FC<MicTestPanelProps> = ({locale, onBeforeStart}) => {
  const engineRef = useRef<VoiceRecitationEngine | null>(null);
  const [snap, setSnap] = useState<VoiceEngineSnapshot | null>(null);
  const [testing, setTesting] = useState(false);
  const [lastResult, setLastResult] = useState<string | null>(null);
  const [diag, setDiag] = useState<VoiceEnvDiagnostics | null>(null);
  const supported = isSpeechRecognitionSupported();

  useEffect(() => {
    let active = true;
    void diagnoseVoiceEnvironment().then((res) => {
      if (active) setDiag(res);
    });
    return () => {
      active = false;
    };
  }, []);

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
    void diagnoseVoiceEnvironment().then((res) => setDiag(res));
  };

  const liveText = snap?.combinedTranscript || (testing ? '' : lastResult || '');
  const normalizedComparison = useMemo(
    () => (liveText ? tokenizeQuranText(liveText).join(' ') : ''),
    [liveText]
  );

  const micStateLabel = (() => {
    if (!testing && !snap?.errorMessageAr && !liveText) return null;
    if (snap?.errorMessageAr) {
      return `تعذّر الوصول للميكروفون (${snap.errorCode ?? 'خطأ'})`;
    }
    if (liveText) return 'التقط كلاماً';
    if (snap?.isSpeechActive) return 'سمع صوتاً';
    if (snap?.isMicOpen) return 'يستمع الآن — تكلّم بوضوح';
    if (testing) return 'جاري تشغيل الميكروفون...';
    return null;
  })();

  return (
    <div className="rounded-xl border border-hairline bg-canvas p-4 space-y-3">
      <div className="flex items-center justify-between gap-3">
        <div className="space-y-0.5">
          <p className="text-sm font-medium text-ink">اختبار الميكروفون وتشخيص البيئة</p>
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

      {/* 1-tap Environment Diagnostics Grid */}
      {diag && (
        <div className="grid grid-cols-2 gap-1.5 text-[11px]">
          <DiagRow
            label="متصفح يدعم التعرّف الصوتي؟"
            ok={diag.speechSupported}
            value={diag.speechSupported ? 'نعم' : 'لا'}
          />
          <DiagRow
            label="إذن الميكروفون"
            ok={diag.micPermission === 'granted'}
            warn={diag.micPermission === 'prompt' || diag.micPermission === 'unknown'}
            value={PERMISSION_LABELS_AR[diag.micPermission]}
          />
          <DiagRow
            label="اتصال آمن HTTPS"
            ok={diag.isSecureContext}
            value={diag.isSecureContext ? 'آمن' : 'غير آمن'}
          />
          <DiagRow
            label="داخل iframe؟"
            ok={!diag.inIframe}
            warn={diag.inIframe}
            value={diag.inIframe ? 'نعم (قد يُحجب)' : 'لا'}
          />
        </div>
      )}

      {diag?.inIframe && (
        <p className="text-[11px] text-[#C97B63] leading-relaxed">
          التطبيق يعمل حالياً داخل إطار مضمّن؛ قد يمنع المتصفح الميكروفون داخل الإطارات. افتح التطبيق في نافذة مستقلة أو استخدم الوضع اليدوي.
        </p>
      )}

      {!supported ? (
        <p className="text-[11px] text-ink-muted leading-relaxed">
          المتصفح الحالي لا يدعم التعرّف الصوتي المباشر؛ يمكنك استخدام الوضع اليدوي بكل هدوء.
        </p>
      ) : (testing || liveText || snap?.errorMessageAr) ? (
        <div
          role="status"
          aria-live="polite"
          className="rounded-lg border border-hairline bg-sheet px-3.5 py-2.5 text-xs leading-relaxed space-y-1.5"
        >
          <div className="flex items-center justify-between gap-2">
            <span className={snap?.errorMessageAr ? 'text-[#C97B63]' : 'text-ink-muted text-[11px]'}>
              {micStateLabel}
            </span>
            {testing && (
              <span
                aria-hidden="true"
                className={`h-2.5 w-2.5 rounded-full shrink-0 ${
                  liveText || snap?.isSpeechActive
                    ? 'bg-[var(--midad-accent)] animate-pulse'
                    : 'bg-ink-muted/45 animate-pulse'
                }`}
              />
            )}
          </div>
          {snap?.errorMessageAr ? (
            <p className="text-[#C97B63]">{snap.errorMessageAr}</p>
          ) : (
            <>
              <p className={liveText ? 'text-ink font-medium' : 'text-ink-muted'}>
                <span className="text-ink-muted font-normal">سمعت الآن: </span>
                {liveText || '—'}
              </p>
              {normalizedComparison && (
                <p className="text-[11px] text-ink-secondary">
                  <span className="text-ink-muted">بعد التوحيد: </span>
                  {normalizedComparison}
                </p>
              )}
            </>
          )}
        </div>
      ) : null}
    </div>
  );
};

const DiagRow: React.FC<{label: string; value: string; ok: boolean; warn?: boolean}> = ({
  label,
  value,
  ok,
  warn = false,
}) => (
  <div className="rounded-lg border border-hairline bg-sheet px-2.5 py-1.5 flex items-center justify-between gap-1.5">
    <span className="text-ink-muted truncate">{label}</span>
    <span
      className={`inline-flex items-center gap-1 font-medium shrink-0 ${
        ok ? 'text-[#5DA396]' : warn ? 'text-accent' : 'text-[#C97B63]'
      }`}
    >
      {ok ? (
        <Check size={12} strokeWidth={1.7} />
      ) : (
        <AlertCircle size={12} strokeWidth={1.6} />
      )}
      <span>{value}</span>
    </span>
  </div>
);
