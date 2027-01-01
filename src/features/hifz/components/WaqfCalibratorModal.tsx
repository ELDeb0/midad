import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {AnimatePresence, motion} from 'framer-motion';
import {Pause, Play, RotateCcw, Trash2, X} from 'lucide-react';
import {
  clearWaqfAnchors,
  hasForbiddenWaqfMark,
  hasPermissibleWaqfMark,
  loadWaqfAnchors,
  saveWaqfAnchors,
  splitAyahDisplayWords,
} from '../../../services/ayahChunker';
import type {WaqfAnchorPoint} from '../../../db/schema';
import {formatMushafNumber} from '../../../utils';

interface WaqfCalibratorModalProps {
  open: boolean;
  ayahKey: string;
  surahNameAr: string;
  ayahNumber: number;
  textUthmani: string;
  audioUrls: string[];
  useArabicIndic: boolean;
  onClose: () => void;
  onSaved: () => void;
}

/**
 * Theme-matched manual Waqf calibrator sheet.
 * Lets the learner play Al-Husary Al-Mu'allim for a long ayah, tap any permissible Waqf word
 * (or press Space while listening) to record exact `{ endWordIndex, endMs }` stop anchors,
 * preview segments, clear, and save locally to IndexedDB (`waqfAnchors`).
 */
export const WaqfCalibratorModal: React.FC<WaqfCalibratorModalProps> = ({
  open,
  ayahKey,
  surahNameAr,
  ayahNumber,
  textUthmani,
  audioUrls,
  useArabicIndic,
  onClose,
  onSaved,
}) => {
  const words = useMemo(() => splitAyahDisplayWords(textUthmani), [textUthmani]);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [urlIdx, setUrlIdx] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [currentMs, setCurrentMs] = useState(0);
  const [durationMs, setDurationMs] = useState(0);
  const [anchors, setAnchors] = useState<WaqfAnchorPoint[]>([]);
  const [audioError, setAudioError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [previewIdx, setPreviewIdx] = useState<number | null>(null);
  const previewStopRef = useRef<number | null>(null);

  const activeUrl = audioUrls[urlIdx] ?? audioUrls[0] ?? '';

  useEffect(() => {
    if (!open) return;
    let active = true;
    setUrlIdx(0);
    setPlaying(false);
    setCurrentMs(0);
    setAudioError(false);
    setPreviewIdx(null);
    void loadWaqfAnchors(ayahKey).then((rec) => {
      if (!active) return;
      if (rec?.anchors) {
        setAnchors(rec.anchors);
        if (rec.durationMs > 0) setDurationMs(rec.durationMs);
      } else {
        setAnchors([]);
      }
    });
    return () => {
      active = false;
    };
  }, [ayahKey, open]);

  // Stop audio cleanly on close/unmount
  useEffect(() => {
    if (!open && audioRef.current) {
      audioRef.current.pause();
      setPlaying(false);
    }
  }, [open]);

  const stopPreview = useCallback(() => {
    if (previewStopRef.current !== null) {
      window.clearTimeout(previewStopRef.current);
      previewStopRef.current = null;
    }
    setPreviewIdx(null);
  }, []);

  const togglePlay = useCallback(() => {
    const aud = audioRef.current;
    if (!aud) return;
    stopPreview();
    if (playing) {
      aud.pause();
      setPlaying(false);
    } else {
      setAudioError(false);
      aud.play().then(() => setPlaying(true)).catch(() => setAudioError(true));
    }
  }, [playing, stopPreview]);

  const markAnchorAtWord = useCallback(
    (wordIndex: number) => {
      const word = words[wordIndex];
      if (!word || hasForbiddenWaqfMark(word)) return;
      if (wordIndex < 2 || wordIndex > words.length - 4) return;
      const ms = Math.round((audioRef.current?.currentTime ?? 0) * 1000);
      if (ms <= 200) return;

      setAnchors((prev) => {
        const filtered = prev.filter((a) => a.endWordIndex !== wordIndex);
        return [...filtered, {endWordIndex: wordIndex, endMs: ms}].sort(
          (a, b) => a.endWordIndex - b.endWordIndex
        );
      });
    },
    [words]
  );

  // Space bar records next permissible Waqf word OR toggles play when paused
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        if (!playing) {
          togglePlay();
          return;
        }
        const used = new Set(anchors.map((a) => a.endWordIndex));
        const lastUsed = anchors.length > 0 ? anchors[anchors.length - 1].endWordIndex : -1;
        const nextWaqf = words.findIndex(
          (w, idx) =>
            idx >= Math.max(2, lastUsed + 3) &&
            idx <= words.length - 4 &&
            !used.has(idx) &&
            hasPermissibleWaqfMark(w)
        );
        if (nextWaqf >= 0) markAnchorAtWord(nextWaqf);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [anchors, markAnchorAtWord, onClose, open, playing, togglePlay, words]);

  const handlePreview = () => {
    const aud = audioRef.current;
    if (!aud || anchors.length === 0) return;
    stopPreview();
    const startSec = 0;
    const firstEndSec = anchors[0].endMs / 1000;
    aud.currentTime = startSec;
    setPreviewIdx(0);
    aud
      .play()
      .then(() => {
        setPlaying(true);
        const ms = Math.max(300, Math.round((firstEndSec - startSec) * 1000));
        previewStopRef.current = window.setTimeout(() => {
          aud.pause();
          setPlaying(false);
          setPreviewIdx(null);
        }, ms);
      })
      .catch(() => setAudioError(true));
  };

  const handleClear = async () => {
    stopPreview();
    await clearWaqfAnchors(ayahKey);
    setAnchors([]);
    onSaved();
  };

  const handleSave = async () => {
    if (!activeUrl || anchors.length === 0) return;
    setSaving(true);
    try {
      const dur = durationMs || Math.round((audioRef.current?.duration ?? 0) * 1000);
      await saveWaqfAnchors(ayahKey, activeUrl, dur, anchors);
      onSaved();
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const anchorMap = useMemo(() => {
    const m = new Map<number, number>();
    anchors.forEach((a) => m.set(a.endWordIndex, a.endMs));
    return m;
  }, [anchors]);

  return (
    <AnimatePresence>
      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="تحديد مواضع الوقف يدوياً"
          className="fixed inset-0 z-layer-sheet flex items-end md:items-center justify-center p-0 md:p-6"
        >
          <motion.div
            initial={{opacity: 0}}
            animate={{opacity: 1}}
            exit={{opacity: 0}}
            onClick={onClose}
            className="absolute inset-0 bg-black/60"
          />
          <motion.div
            initial={{y: 24, opacity: 0}}
            animate={{y: 0, opacity: 1}}
            exit={{y: 16, opacity: 0}}
            className="relative z-10 w-full md:max-w-2xl max-h-[90dvh] bg-sheet border border-hairline rounded-t-2xl md:rounded-2xl flex flex-col overflow-hidden safe-pb"
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-hairline shrink-0">
              <div>
                <h2 className="text-base font-medium text-ink">تحديد مواضع الوقف يدوياً</h2>
                <p className="text-[11px] text-ink-muted">
                  سورة {surahNameAr} · الآية {formatMushafNumber(ayahNumber, useArabicIndic)}
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="إغلاق"
                className="w-11 h-11 rounded-lg inline-flex items-center justify-center text-ink-muted hover:text-ink cursor-pointer"
              >
                <X size={18} strokeWidth={1.5} />
              </button>
            </div>

            <div className="overflow-y-auto px-5 py-5 space-y-4 text-xs">
              <p className="text-ink-secondary leading-relaxed">
                شغّل تلاوة الحصري ثم اضغط على الكلمة ذات علامة الوقف الجائز (المميّزة بالنحاسي) لحظة سماع وقفه — أو اضغط مفتاح المسافة. مواضع <span className="font-quran text-sm text-ink">ۙ</span> محظور الوقف عندها تلقائياً.
              </p>

              <audio
                ref={audioRef}
                src={activeUrl}
                preload="metadata"
                onTimeUpdate={(e) => setCurrentMs(Math.round(e.currentTarget.currentTime * 1000))}
                onLoadedMetadata={(e) => {
                  if (Number.isFinite(e.currentTarget.duration)) {
                    setDurationMs(Math.round(e.currentTarget.duration * 1000));
                  }
                }}
                onEnded={() => {
                  setPlaying(false);
                  stopPreview();
                }}
                onError={() => {
                  if (urlIdx + 1 < audioUrls.length) {
                    setUrlIdx((i) => i + 1);
                  } else {
                    setAudioError(true);
                    setPlaying(false);
                  }
                }}
              />

              {/* Playback Strip */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-hairline bg-canvas p-3">
                <button
                  type="button"
                  onClick={togglePlay}
                  className="inline-flex min-h-[48px] items-center gap-2 rounded-xl bg-[var(--midad-accent)] text-[var(--midad-on-accent)] px-4 text-xs font-medium cursor-pointer"
                >
                  {playing ? <Pause size={16} strokeWidth={1.6} /> : <Play size={16} strokeWidth={1.6} />}
                  <span>{playing ? 'إيقاف مؤقت' : 'تشغيل الحصري للمعايرة'}</span>
                </button>
                <span dir="ltr" className="bidi-ltr tabular-nums text-ink-muted text-xs">
                  {(currentMs / 1000).toFixed(1)}s / {(durationMs / 1000).toFixed(1)}s
                </span>
              </div>

              {audioError && (
                <p className="text-[#C97B63]">
                  تعذّر تشغيل صوت الشيخ الحصري للمعايرة حالياً. تحقّق من الاتصال بالإنترنت.
                </p>
              )}

              {/* Tappable Ayah Words */}
              <div
                dir="rtl"
                className="rounded-2xl border border-hairline bg-canvas p-4 font-quran text-[22px] sm:text-[25px] leading-[2.4] flex flex-wrap gap-x-2 gap-y-2"
              >
                {words.map((word, idx) => {
                  const forbidden = hasForbiddenWaqfMark(word);
                  const permissible = hasPermissibleWaqfMark(word);
                  const isEdge = idx < 2 || idx > words.length - 4;
                  const savedMs = anchorMap.get(idx);
                  const disabled = forbidden || isEdge;

                  return (
                    <button
                      key={`${idx}-${word}`}
                      type="button"
                      disabled={disabled}
                      title={
                        forbidden
                          ? 'لا يُوقف هنا'
                          : permissible
                            ? 'اضغط لتحديد وقف هنا'
                            : undefined
                      }
                      onClick={() => markAnchorAtWord(idx)}
                      className={`px-2 py-0.5 rounded-lg border transition-colors ${
                        savedMs !== undefined
                          ? 'border-[var(--midad-accent)] bg-accent-soft text-accent cursor-pointer'
                          : forbidden
                            ? 'border-transparent text-ink-muted/60 cursor-not-allowed'
                            : permissible && !isEdge
                              ? 'border-[var(--midad-accent)]/45 bg-[var(--midad-accent)]/5 text-ink hover:bg-accent-soft cursor-pointer'
                              : disabled
                                ? 'border-transparent text-ink-secondary cursor-default'
                                : 'border-transparent text-ink hover:border-hairline cursor-pointer'
                      }`}
                    >
                      <span>{word}</span>
                      {savedMs !== undefined && (
                        <span
                          dir="ltr"
                          className="bidi-ltr font-sans text-[10px] mr-1 text-accent tabular-nums"
                        >
                          {(savedMs / 1000).toFixed(1)}s
                        </span>
                      )}
                      {forbidden && (
                        <span className="block font-sans text-[9px] text-[#C97B63] leading-none">
                          لا يُوقف هنا
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Actions */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
                <button
                  type="button"
                  disabled={anchors.length === 0}
                  onClick={handlePreview}
                  className="min-h-[48px] rounded-xl border border-hairline bg-canvas text-ink inline-flex items-center justify-center gap-1.5 disabled:opacity-40 cursor-pointer"
                >
                  <RotateCcw size={14} strokeWidth={1.5} />
                  <span>{previewIdx !== null ? 'جارٍ التشغيل' : 'تشغيل للمراجعة'}</span>
                </button>
                <button
                  type="button"
                  disabled={anchors.length === 0}
                  onClick={() => void handleClear()}
                  className="min-h-[48px] rounded-xl border border-[#C97B63]/40 bg-[#C97B63]/10 text-[#C97B63] inline-flex items-center justify-center gap-1.5 disabled:opacity-40 cursor-pointer"
                >
                  <Trash2 size={14} strokeWidth={1.5} />
                  <span>مسح الوقفات</span>
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-[48px] rounded-xl border border-hairline bg-canvas text-ink-secondary cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="button"
                  disabled={anchors.length === 0 || saving}
                  onClick={() => void handleSave()}
                  className="min-h-[48px] rounded-xl bg-[var(--midad-accent)] text-[var(--midad-on-accent)] font-medium disabled:opacity-40 cursor-pointer"
                >
                  {saving ? 'جارٍ الحفظ...' : 'حفظ'}
                </button>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
