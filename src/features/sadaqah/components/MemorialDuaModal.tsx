import React, {useEffect} from 'react';
import {BookOpen, Copy, Link2, Share2, X} from 'lucide-react';
import {
  getHonorificAr,
  getPersonalizedDeceasedDuas,
} from '../../../data/deceasedDuas';
import {clipboardBridge, shareBridge} from '../../../platform/nativeBridge';
import type {SadaqahPublicMemorial} from '../services/sadaqahService';

interface MemorialDuaModalProps {
  memorial: SadaqahPublicMemorial | null;
  onClose: () => void;
  onReadQuranPage: () => void;
  onToast?: (msg: string) => void;
}

/**
 * Serene, theme-matched dialog displaying 3 tailored authentic duas
 * inserting the deceased's name with proper gender pronouns.
 */
export const MemorialDuaModal: React.FC<MemorialDuaModalProps> = ({
  memorial,
  onClose,
  onReadQuranPage,
  onToast,
}) => {
  useEffect(() => {
    if (!memorial) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [memorial, onClose]);

  if (!memorial) return null;

  const honorific = getHonorificAr(memorial.deceasedGender);
  const duas = getPersonalizedDeceasedDuas(memorial.deceasedName, memorial.deceasedGender);
  const pronoun = memorial.deceasedGender === 'female' ? 'عنها' : 'عنه';
  const origin =
    typeof window !== 'undefined' && window.location.origin
      ? window.location.origin
      : 'https://midad-five-iota.vercel.app';
  const memorialShareUrl = `${origin}/sadaqah/${encodeURIComponent(memorial.id)}`;

  const handleCopy = async (text: string) => {
    const full = `${text}\n\n— صدقة جارية ودعاء لـ ${memorial.deceasedName} (${honorific})`;
    await clipboardBridge.copyText(full);
    onToast?.('نُسخ الدعاء بحمد الله');
  };

  const handleShare = async (text: string) => {
    const title = `دعاء لـ ${memorial.deceasedName}`;
    const full = `${text}\n\n— صدقة جارية ودعاء لـ ${memorial.deceasedName} (${honorific}) | مِداد`;
    const outcome = await shareBridge.share({title, text: full, url: memorialShareUrl});
    if (outcome === 'copied') {
      onToast?.('نُسخ الدعاء للمشاركة');
    } else if (outcome === 'unsupported') {
      await clipboardBridge.copyText(`${full}\n${memorialShareUrl}`);
      onToast?.('نُسخ الدعاء للمشاركة');
    }
  };

  const handleShareCaseLink = async () => {
    const title = `ادعُ لـ ${memorial.deceasedName} ${honorific} | مِداد`;
    const text = memorial.shortDua
      ? `${memorial.shortDua} — صدقة جارية على مِداد`
      : `ادعُ لـ ${memorial.deceasedName} ${honorific} — صدقة جارية على مِداد`;
    const outcome = await shareBridge.share({title, text, url: memorialShareUrl});
    if (outcome === 'copied') {
      onToast?.('تم نسخ رابط الدعاء');
    } else if (outcome === 'unsupported') {
      await clipboardBridge.copyText(memorialShareUrl);
      onToast?.('تم نسخ رابط الدعاء');
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="memorial-dua-modal-title"
      className="fixed inset-0 z-layer-modal flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-[2px] p-0 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        dir="rtl"
        className="w-full max-w-xl max-h-[88dvh] flex flex-col rounded-t-3xl sm:rounded-2xl border border-hairline bg-sheet shadow-[0_24px_60px_rgba(0,0,0,0.45)] overflow-hidden"
      >
        <div className="flex items-start justify-between gap-4 border-b border-hairline px-5 sm:px-6 py-4 shrink-0">
          <div className="min-w-0 space-y-0.5">
            <p className="text-xs text-accent font-medium">{honorific}</p>
            <h2
              id="memorial-dua-modal-title"
              className="font-editorial text-xl sm:text-2xl font-bold text-ink leading-snug break-words"
            >
              دعاء لـ {memorial.deceasedName}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق نافذة الدعاء"
            className="flex h-11 w-11 items-center justify-center rounded-full border border-hairline bg-canvas text-ink-secondary hover:text-ink transition-colors shrink-0 cursor-pointer"
          >
            <X size={18} strokeWidth={1.5} />
          </button>
        </div>

        <div className="overflow-y-auto px-5 sm:px-6 py-5 space-y-4">
          {memorial.shortDua && (
            <p className="rounded-xl border border-hairline bg-canvas/60 px-4 py-3 text-xs sm:text-sm text-ink-secondary leading-relaxed">
              {memorial.shortDua}
            </p>
          )}

          {duas.map((dua) => (
            <article
              key={dua.id}
              className="rounded-xl border border-hairline bg-canvas/70 p-4 sm:p-5 space-y-3"
            >
              <div className="flex items-baseline justify-between gap-2">
                <h3 className="text-xs font-medium text-accent">{dua.titleAr}</h3>
                <span className="text-[11px] text-ink-muted shrink-0">{dua.sourceAr}</span>
              </div>
              <p className="font-editorial text-lg sm:text-[19px] leading-[2.15] text-ink">
                {dua.textAr}
              </p>
              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => void handleCopy(dua.textAr)}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-hairline bg-sheet px-3.5 text-xs font-medium text-ink-secondary hover:text-ink hover:border-hairline-strong transition-colors cursor-pointer"
                >
                  <Copy size={14} strokeWidth={1.45} />
                  <span>نسخ</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleShare(dua.textAr)}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-hairline bg-sheet px-3.5 text-xs font-medium text-ink-secondary hover:text-ink hover:border-hairline-strong transition-colors cursor-pointer"
                >
                  <Share2 size={14} strokeWidth={1.45} />
                  <span>مشاركة</span>
                </button>
              </div>
            </article>
          ))}
        </div>

        <div className="border-t border-hairline px-5 sm:px-6 py-4 bg-canvas/40 flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center justify-between gap-2.5 shrink-0">
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <button
              type="button"
              onClick={() => {
                onClose();
                onReadQuranPage();
              }}
              className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-[var(--midad-accent)]/45 bg-accent-soft/60 px-4 text-sm font-medium text-accent hover:bg-accent-soft transition-colors cursor-pointer"
            >
              <BookOpen size={16} strokeWidth={1.45} />
              <span>اقرأ صفحة صدقة جارية {pronoun}</span>
            </button>
            <button
              type="button"
              onClick={() => void handleShareCaseLink()}
              className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-hairline bg-sheet px-4 text-sm font-medium text-ink-secondary hover:text-ink hover:border-hairline-strong transition-colors cursor-pointer"
            >
              <Link2 size={16} strokeWidth={1.45} />
              <span>مشاركة رابط الحالة</span>
            </button>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex min-h-[48px] items-center justify-center rounded-xl border border-hairline bg-sheet px-5 text-sm text-ink-secondary hover:text-ink transition-colors cursor-pointer"
          >
            إغلاق
          </button>
        </div>
      </div>
    </div>
  );
};
