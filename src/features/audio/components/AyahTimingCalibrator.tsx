import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  Check,
  Download,
  Pause,
  Play,
  RotateCcw,
  Trash2,
  Undo2,
  Upload,
  X,
} from 'lucide-react';
import {SURAH_CATALOG} from '../../../data/surahCatalog';
import {audioEngine, audioRepository, quranRepository} from '../../../services';
import {
  ayahTimingService,
  buildTimingSegmentsFromMarks,
  validateTimingJson,
} from '../../../services/ayahTimingService';
import type {AyahRecord, AyahTimingRecord, ReciterProfile} from '../../../types';
import {toArabicIndicDigits} from '../../../utils/bidi';

interface AyahTimingCalibratorProps {
  open: boolean;
  reciter: ReciterProfile;
  initialSurahNumber?: number;
  onClose: () => void;
  onSaved?: (record: AyahTimingRecord) => void;
  onToast?: (msg: string) => void;
}

function formatSec(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

/**
 * Quiet, optional calibration utility ("معايرة تزامن الآيات") for Surah-only reciters
 * such as Sheikh Abdulrahman Mossad where no public official ayah-timing JSON exists.
 * Plays the real Surah MP3 and records exact startMs/endMs marks when the user taps
 * or presses Space at the beginning of each ayah. Saved permanently in IndexedDB.
 */
export const AyahTimingCalibrator: React.FC<AyahTimingCalibratorProps> = ({
  open,
  reciter,
  initialSurahNumber,
  onClose,
  onSaved,
  onToast,
}) => {
  const availableSurahs = useMemo(() => {
    const list =
      reciter.surahList && reciter.surahList.length > 0
        ? [...reciter.surahList].sort((a, b) => a - b)
        : Array.from({length: 114}, (_, i) => i + 1);
    return list
      .map((num) => SURAH_CATALOG.find((s) => s.number === num))
      .filter((s): s is NonNullable<typeof s> => Boolean(s));
  }, [reciter.surahList]);

  const [surahNumber, setSurahNumber] = useState<number>(() => {
    if (
      initialSurahNumber &&
      availableSurahs.some((s) => s.number === initialSurahNumber)
    ) {
      return initialSurahNumber;
    }
    return availableSurahs[0]?.number ?? 1;
  });

  const [ayahs, setAyahs] = useState<AyahRecord[]>([]);
  const [existingTiming, setExistingTiming] = useState<AyahTimingRecord | null>(null);
  const [marksMs, setMarksMs] = useState<number[]>([]);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTimeSec, setCurrentTimeSec] = useState(0);
  const [durationSec, setDurationSec] = useState(0);
  const [errorAr, setErrorAr] = useState<string | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const track = useMemo(
    () =>
      audioRepository.resolveAyahTrack(
        surahNumber,
        1,
        reciter.id,
        reciter.defaultBitrate
      ),
    [reciter.defaultBitrate, reciter.id, surahNumber]
  );

  useEffect(() => {
    if (!open) {
      audioRef.current?.pause();
      setIsPlaying(false);
      return;
    }
    let active = true;
    setErrorAr(null);
    setMarksMs([]);
    setCurrentTimeSec(0);
    setDurationSec(0);
    void Promise.all([
      quranRepository.getSurahAyahs(surahNumber),
      ayahTimingService.getSurahTiming(reciter.id, surahNumber),
    ]).then(([ayahList, saved]) => {
      if (!active) return;
      setAyahs(ayahList);
      setExistingTiming(saved);
    });
    return () => {
      active = false;
    };
  }, [open, reciter.id, surahNumber]);

  const handleMarkNext = useCallback(() => {
    const el = audioRef.current;
    if (!el || ayahs.length === 0) return;
    if (marksMs.length >= ayahs.length) return;
    const ms = marksMs.length === 0 ? 0 : Math.round(el.currentTime * 1000);
    setMarksMs((prev) => {
      const last = prev[prev.length - 1] ?? -1;
      const safeMs = prev.length === 0 ? 0 : Math.max(last + 250, ms);
      return [...prev, safeMs];
    });
    if (el.paused) {
      void el.play().catch(() => {});
    }
  }, [ayahs.length, marksMs.length]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' && e.target === document.body) {
        e.preventDefault();
        handleMarkNext();
      } else if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleMarkNext, onClose, open]);

  const handleTogglePlay = async () => {
    const el = audioRef.current;
    if (!el) return;
    if (el.paused) {
      try {
        await el.play();
      } catch {
        setErrorAr('تعذّر تشغيل ملف السورة. تأكد من الاتصال بالإنترنت.');
      }
    } else {
      el.pause();
    }
  };

  const handleSave = async () => {
    if (marksMs.length === 0 || ayahs.length === 0) return;
    const ayahNumbers = ayahs.slice(0, marksMs.length).map((a) => a.ayahNumber);
    const totalMs = Math.max(
      (durationSec || currentTimeSec || 60) * 1000,
      (marksMs[marksMs.length - 1] ?? 0) + 1500
    );
    const segments = buildTimingSegmentsFromMarks(ayahNumbers, marksMs, totalMs);
    const saved = await ayahTimingService.saveSurahTiming({
      reciterId: reciter.id,
      surahNumber,
      segments,
      source: 'calibrated',
    });
    setExistingTiming(saved);
    void audioEngine.refreshActiveTiming(reciter.id, surahNumber);
    onSaved?.(saved);
    onToast?.('حُفظ تزامن السورة محلياً — أصبحت متزامنة بالآية');
  };

  const handleExport = () => {
    if (!existingTiming) return;
    const json = ayahTimingService.exportTimingJson(existingTiming);
    const blob = new Blob([json], {type: 'application/json'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `midad-timings-${reciter.id}-s${String(surahNumber).padStart(3, '0')}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 4000);
    onToast?.('تم تصدير ملف التوقيتات JSON');
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErrorAr(null);
    try {
      const parsed = JSON.parse(await file.text()) as unknown;
      const result = validateTimingJson(parsed, reciter.id, surahNumber);
      if (!result.ok) {
        setErrorAr(result.errorAr);
        return;
      }
      const saved = await ayahTimingService.saveSurahTiming({
        reciterId: reciter.id,
        surahNumber,
        segments: result.segments,
        source: 'imported',
      });
      setExistingTiming(saved);
      void audioEngine.refreshActiveTiming(reciter.id, surahNumber);
      onSaved?.(saved);
      onToast?.('تم استيراد تزامن الآيات وحفظه محلياً');
    } catch {
      setErrorAr('تعذّر قراءة ملف JSON. تأكد من سلامة تنسيقه.');
    }
  };

  const handleClear = async () => {
    await ayahTimingService.deleteSurahTiming(reciter.id, surahNumber);
    setExistingTiming(null);
    setMarksMs([]);
    void audioEngine.refreshActiveTiming(reciter.id, surahNumber);
    onToast?.('تم حذف التوقيتات المحلية لهذه السورة');
  };

  if (!open) return null;

  const activeAyahIdx = Math.min(ayahs.length - 1, marksMs.length);
  const currentAyah = ayahs[activeAyahIdx];
  const allMarked = ayahs.length > 0 && marksMs.length >= ayahs.length;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="معايرة تزامن الآيات"
      className="fixed inset-0 z-layer-modal flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-[2px] p-0 sm:p-4"
    >
      <div className="w-full max-w-xl max-h-[92dvh] flex flex-col rounded-t-3xl sm:rounded-3xl bg-sheet border border-hairline overflow-hidden">
        <audio
          ref={audioRef}
          src={track.url}
          preload="metadata"
          onPlay={() => setIsPlaying(true)}
          onPause={() => setIsPlaying(false)}
          onEnded={() => setIsPlaying(false)}
          onTimeUpdate={(e) => setCurrentTimeSec(e.currentTarget.currentTime)}
          onLoadedMetadata={(e) => setDurationSec(e.currentTarget.duration || 0)}
        />

        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-hairline shrink-0">
          <div className="min-w-0">
            <h2 className="text-[16px] font-medium text-ink truncate">
              معايرة تزامن الآيات
            </h2>
            <p className="text-[12px] text-ink-muted truncate">
              {reciter.nameAr} · حفظ محلي اختياري
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="w-10 h-10 flex items-center justify-center rounded-full border border-hairline text-ink-secondary hover:text-ink cursor-pointer shrink-0"
          >
            <X size={16} strokeWidth={1.5} />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-5 space-y-5 touch-pan-y overscroll-contain">
          {/* Surah selector + honest sync status */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <select
              value={surahNumber}
              onChange={(e) => setSurahNumber(Number(e.target.value))}
              aria-label="اختر السورة"
              className="min-h-[46px] flex-1 min-w-[180px] rounded-xl border border-hairline bg-canvas px-3 text-[14px] text-ink cursor-pointer"
            >
              {availableSurahs.map((s) => (
                <option key={s.number} value={s.number}>
                  سورة {s.nameAr} ({toArabicIndicDigits(s.ayahCount)} آية)
                </option>
              ))}
            </select>

            <span
              className={`px-3 py-1.5 rounded-full border text-[11px] font-medium ${
                existingTiming
                  ? 'border-[var(--midad-accent)]/50 bg-accent-soft text-accent'
                  : 'border-hairline bg-canvas text-ink-muted'
              }`}
            >
              {existingTiming ? 'متزامن بالآية (محلي)' : 'متاح للمعايرة / سورة كاملة'}
            </span>
          </div>

          <p className="text-[12px] leading-relaxed text-ink-secondary bg-canvas border border-hairline rounded-xl p-3.5">
            لا يتوفر لهذا القارئ ملف توقيتات رسمي منشور حالياً. شغّل التلاوة واضغط الزر أدناه (أو زر{' '}
            <kbd className="font-mono-tabular px-1.5 py-0.5 rounded border border-hairline-strong bg-sheet text-ink text-[11px]">
              Space
            </kbd>
            ) مع بداية كل آية، ثم احفظها لتتحول السورة إلى تزامن كامل بالآية.
          </p>

          {/* Audio transport */}
          <div className="flex items-center gap-3 rounded-xl border border-hairline bg-canvas px-4 py-3">
            <button
              type="button"
              onClick={() => void handleTogglePlay()}
              aria-label={isPlaying ? 'إيقاف مؤقت' : 'تشغيل السورة'}
              className="w-11 h-11 rounded-full bg-[var(--midad-accent)] text-[var(--midad-on-accent)] flex items-center justify-center shrink-0 cursor-pointer"
            >
              {isPlaying ? <Pause size={18} strokeWidth={1.7} /> : <Play size={18} strokeWidth={1.7} />}
            </button>

            <div className="flex-1 min-w-0 space-y-1">
              <input
                type="range"
                min={0}
                max={Math.max(1, durationSec)}
                step={0.1}
                value={Math.min(currentTimeSec, durationSec || currentTimeSec)}
                onChange={(e) => {
                  const next = Number(e.target.value);
                  if (audioRef.current) audioRef.current.currentTime = next;
                  setCurrentTimeSec(next);
                }}
                aria-label="شريط تقدم التلاوة"
                className="midad-slider w-full cursor-pointer"
              />
              <div className="flex items-center justify-between text-[11px] font-mono-tabular text-ink-muted bidi-ltr">
                <span>{formatSec(currentTimeSec)}</span>
                <span>{formatSec(durationSec)}</span>
              </div>
            </div>
          </div>

          {/* Current Ayah Prompt */}
          {currentAyah && (
            <div className="rounded-2xl border border-hairline bg-canvas p-5 text-center space-y-2.5">
              <div className="flex items-center justify-between text-[11px] text-ink-muted">
                <span>
                  الآية القادمة للوسم:{' '}
                  <strong className="text-accent font-mono-tabular">
                    {marksMs.length + 1} / {ayahs.length}
                  </strong>
                </span>
                <span className="font-mono-tabular bidi-ltr">
                  {marksMs.length} مسجّلة
                </span>
              </div>
              <p className="font-quran text-[22px] leading-[2.2] text-ink">
                {currentAyah.textUthmani}
              </p>
            </div>
          )}

          {/* Giant Tap Button */}
          <button
            type="button"
            disabled={allMarked || ayahs.length === 0}
            onClick={handleMarkNext}
            className="w-full min-h-[60px] rounded-2xl bg-[var(--midad-accent)] text-[var(--midad-on-accent)] text-[15px] font-medium hover:opacity-90 disabled:opacity-45 transition-opacity cursor-pointer"
          >
            {allMarked
              ? 'اكتملت علامات جميع الآيات — اضغط حفظ بالأسفل'
              : marksMs.length === 0
              ? 'ابدأ وسم بداية الآية الأولى'
              : `تمّ الانتقال للآية ${toArabicIndicDigits(marksMs.length + 1)}`}
          </button>

          {/* Undo / Reset / Save */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={marksMs.length === 0}
              onClick={() => setMarksMs((prev) => prev.slice(0, -1))}
              className="min-h-[44px] px-3.5 rounded-xl border border-hairline bg-canvas text-xs text-ink-secondary hover:text-ink disabled:opacity-40 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Undo2 size={14} strokeWidth={1.5} />
              <span>تراجع</span>
            </button>
            <button
              type="button"
              disabled={marksMs.length === 0}
              onClick={() => setMarksMs([])}
              className="min-h-[44px] px-3.5 rounded-xl border border-hairline bg-canvas text-xs text-ink-secondary hover:text-ink disabled:opacity-40 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw size={14} strokeWidth={1.5} />
              <span>إعادة</span>
            </button>
            <button
              type="button"
              disabled={marksMs.length === 0}
              onClick={() => void handleSave()}
              className="flex-1 min-h-[44px] px-4 rounded-xl border border-[var(--midad-accent)] bg-accent-soft text-xs font-medium text-accent disabled:opacity-40 inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Check size={14} strokeWidth={1.7} />
              <span>حفظ التزامن محلياً</span>
            </button>
          </div>

          {errorAr && (
            <p role="alert" className="text-xs text-danger">
              {errorAr}
            </p>
          )}

          {/* JSON Import / Export / Clear */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-hairline">
            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept="application/json,.json"
                onChange={(e) => void handleImportFile(e)}
                className="sr-only"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="min-h-[40px] px-3 rounded-lg border border-hairline text-[11px] text-ink-secondary hover:text-ink inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Upload size={13} strokeWidth={1.5} />
                <span>استيراد JSON</span>
              </button>
              <button
                type="button"
                disabled={!existingTiming}
                onClick={handleExport}
                className="min-h-[40px] px-3 rounded-lg border border-hairline text-[11px] text-ink-secondary hover:text-ink disabled:opacity-40 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Download size={13} strokeWidth={1.5} />
                <span>تصدير JSON</span>
              </button>
            </div>
            {existingTiming && (
              <button
                type="button"
                onClick={() => void handleClear()}
                className="min-h-[40px] px-3 rounded-lg border border-hairline text-[11px] text-danger hover:bg-red-500/10 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Trash2 size={13} strokeWidth={1.5} />
                <span>حذف التزامن</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
