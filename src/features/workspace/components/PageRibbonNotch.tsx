import React, {useState} from 'react';
import {Trash2, X} from 'lucide-react';
import {useLiveQuery} from 'dexie-react-hooks';
import {db} from '../../../db/schema';
import type {BookmarkRecord} from '../../../types';
import {formatMushafNumber} from '../../../utils';

interface PageRibbonNotchProps {
  pageNumber: number;
  useArabicIndic: boolean;
  onJumpToAyah: (ayahKey: string) => void;
}

/**
 * Tiny, refined silk ribbon notch pinned softly to the top edge of any bookmarked
 * Mushaf page. Tapping reveals all active ribbons on that page for effortless jumping.
 */
export const PageRibbonNotch: React.FC<PageRibbonNotchProps> = ({
  pageNumber,
  useArabicIndic,
  onJumpToAyah,
}) => {
  const [open, setOpen] = useState(false);

  const ribbons = useLiveQuery(() => db.silkRibbons.toArray(), []) ?? [];
  const pageBookmarks =
    useLiveQuery(
      () => db.bookmarks.where('pageNumber').equals(pageNumber).toArray(),
      [pageNumber]
    ) ?? [];

  if (pageBookmarks.length === 0) return null;

  const ribbonById = new Map(ribbons.map((r) => [r.id, r]));
  const getColor = (bm: BookmarkRecord) =>
    bm.colorHex ?? ribbonById.get(bm.ribbonId ?? '')?.colorHex ?? '#C6A265';
  const getName = (bm: BookmarkRecord) =>
    ribbonById.get(bm.ribbonId ?? '')?.labelAr ?? 'فاصل محفوظ';

  return (
    <div className="absolute top-0 left-7 z-20" onClick={(e) => e.stopPropagation()}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label={`عرض ${pageBookmarks.length} فواصل على هذه الصفحة`}
        className="flex items-start gap-1 px-1 cursor-pointer group"
        title="الفواصل الحريرية على هذه الصفحة"
      >
        {pageBookmarks.slice(0, 4).map((bm) => (
          <svg
            key={bm.id}
            width="13"
            height="24"
            viewBox="0 0 13 24"
            fill="none"
            className="transition-transform group-hover:translate-y-0.5 drop-shadow-sm"
            aria-hidden="true"
          >
            <path d="M0 0H13V23L6.5 18L0 23V0Z" fill={getColor(bm)} fillOpacity="0.9" />
          </svg>
        ))}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="فواصل هذه الصفحة"
          className="absolute top-7 left-0 w-60 rounded-lg bg-sheet border border-hairline-strong shadow-xl p-3 space-y-2"
        >
          <div className="flex items-center justify-between px-1">
            <span className="text-[11px] font-medium text-ink">
              فواصل الصفحة {formatMushafNumber(pageNumber, useArabicIndic)}
            </span>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="إغلاق"
              className="w-6 h-6 flex items-center justify-center rounded text-ink-muted hover:text-ink cursor-pointer"
            >
              <X size={12} strokeWidth={1.5} />
            </button>
          </div>
          <ul className="divide-y divide-[var(--midad-hairline)]">
            {pageBookmarks.map((bm) => (
              <li key={bm.id} className="py-1.5 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onJumpToAyah(bm.ayahKey);
                    setOpen(false);
                  }}
                  className="flex items-center gap-2 text-right min-w-0 flex-1 py-1 hover:opacity-80 cursor-pointer"
                >
                  <span
                    className="w-2 h-3 rounded-[2px] shrink-0"
                    style={{backgroundColor: getColor(bm)}}
                    aria-hidden="true"
                  />
                  <span className="min-w-0">
                    <span className="block text-xs text-ink truncate">{getName(bm)}</span>
                    <span dir="ltr" className="bidi-ltr font-mono-tabular text-[11px] text-ink-muted">
                      {bm.ayahKey}
                    </span>
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => void db.bookmarks.delete(bm.id)}
                  aria-label="إزالة الفاصل"
                  className="w-7 h-7 flex items-center justify-center rounded text-ink-muted hover:text-ink cursor-pointer shrink-0"
                >
                  <Trash2 size={12} strokeWidth={1.4} />
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
};
