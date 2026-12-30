import React, {useState} from 'react';
import {Check, Plus, X} from 'lucide-react';
import {useLiveQuery} from 'dexie-react-hooks';
import {db} from '../../../db/schema';
import {quranRepository} from '../../../services';
import type {BookmarkRecord, SilkRibbonDefinition} from '../../../types';

const CUSTOM_COLORS: readonly {hex: string; nameAr: string}[] = [
  {hex: '#C6A265', nameAr: 'نحاسي'},
  {hex: '#3D7A6E', nameAr: 'فيروزي داكن'},
  {hex: '#A85A4A', nameAr: 'طيني'},
  {hex: '#54688A', nameAr: 'نيلي'},
  {hex: '#6E7A58', nameAr: 'زيتوني'},
  {hex: '#84657C', nameAr: 'برقوقي هادئ'},
];

interface RibbonPopoverProps {
  ayahKey: string;
  surahNumber: number;
  ayahNumber: number;
  pageNumber: number;
  onClose: () => void;
  onFeedback?: (msg: string) => void;
}

/**
 * Refined popover to assign/toggle multiple named, color-coded silk ribbons
 * or create a new custom silk ribbon locally in IndexedDB.
 */
export const RibbonPopover: React.FC<RibbonPopoverProps> = ({
  ayahKey,
  surahNumber,
  ayahNumber,
  pageNumber,
  onClose,
  onFeedback,
}) => {
  const [creating, setCreating] = useState(false);
  const [newLabel, setNewLabel] = useState('');
  const [newColor, setNewColor] = useState(CUSTOM_COLORS[4].hex);

  const ribbons = useLiveQuery(() => db.silkRibbons.orderBy('order').toArray(), []) ?? [];
  const ayahBookmarks =
    useLiveQuery(() => db.bookmarks.where('ayahKey').equals(ayahKey).toArray(), [ayahKey]) ?? [];

  const findExistingForRibbon = (ribbonId: string): BookmarkRecord | undefined =>
    ayahBookmarks.find(
      (b) => b.ribbonId === ribbonId || b.id === `bm:${ribbonId}:${ayahKey}`
    );

  const toggleRibbon = async (ribbon: SilkRibbonDefinition) => {
    const existing = findExistingForRibbon(ribbon.id);
    if (existing) {
      await db.bookmarks.delete(existing.id);
      onFeedback?.(`أُزيل فاصل «${ribbon.labelAr}»`);
      return;
    }
    const surah = quranRepository.getSurahMeta(surahNumber);
    const now = Date.now();
    const record: BookmarkRecord = {
      id: `bm:${ribbon.id}:${ayahKey}`,
      ayahKey,
      surahNumber,
      ayahNumber,
      pageNumber,
      label: surah ? `سورة ${surah.nameAr} — آية ${ayahNumber}` : ayahKey,
      tone:
        ribbon.id === 'ribbon-daily'
          ? 'brass'
          : ribbon.id === 'ribbon-hifz'
            ? 'teal'
            : ribbon.id === 'ribbon-review'
              ? 'terracotta'
              : 'indigo',
      ribbonId: ribbon.id,
      colorHex: ribbon.colorHex,
      createdAt: now,
      updatedAt: now,
    };
    await db.bookmarks.put(record);
    onFeedback?.(`أُضيف فاصل «${ribbon.labelAr}»`);
  };

  const handleCreateRibbon = async (e: React.FormEvent) => {
    e.preventDefault();
    const label = newLabel.trim();
    if (!label) return;
    const now = Date.now();
    const newRibbon: SilkRibbonDefinition = {
      id: `ribbon-custom-${now}`,
      labelAr: label,
      colorHex: newColor,
      isPreset: false,
      order: ribbons.length + 1,
      createdAt: now,
    };
    await db.silkRibbons.put(newRibbon);
    await toggleRibbon(newRibbon);
    setNewLabel('');
    setCreating(false);
  };

  return (
    <div
      role="dialog"
      aria-label="اختيار فاصل حريري"
      onClick={(e) => e.stopPropagation()}
      className="w-64 rounded-lg bg-sheet border border-hairline-strong shadow-xl p-3 space-y-2.5"
    >
      <div className="flex items-center justify-between px-1">
        <span className="text-xs font-medium text-ink">فواصل الحرير</span>
        <button
          type="button"
          onClick={onClose}
          aria-label="إغلاق قائمة الفواصل"
          className="w-7 h-7 flex items-center justify-center rounded text-ink-muted hover:text-ink cursor-pointer"
        >
          <X size={13} strokeWidth={1.5} />
        </button>
      </div>

      <ul className="space-y-1 max-h-52 overflow-y-auto">
        {ribbons.map((ribbon) => {
          const active = Boolean(findExistingForRibbon(ribbon.id));
          return (
            <li key={ribbon.id}>
              <button
                type="button"
                onClick={() => void toggleRibbon(ribbon)}
                aria-pressed={active}
                className={`w-full flex items-center justify-between gap-2.5 px-2.5 min-h-[40px] rounded-md text-xs transition-colors cursor-pointer ${
                  active
                    ? 'bg-accent-soft text-ink font-medium'
                    : 'text-ink-secondary hover:bg-[var(--midad-hover)]'
                }`}
              >
                <span className="inline-flex items-center gap-2.5 truncate">
                  <span
                    aria-hidden="true"
                    className="w-2.5 h-3.5 rounded-[2px] shrink-0"
                    style={{backgroundColor: ribbon.colorHex}}
                  />
                  <span className="truncate">{ribbon.labelAr}</span>
                </span>
                {active && <Check size={13} strokeWidth={1.7} className="text-accent shrink-0" />}
              </button>
            </li>
          );
        })}
      </ul>

      {!creating ? (
        <button
          type="button"
          onClick={() => setCreating(true)}
          className="w-full inline-flex items-center justify-center gap-1.5 min-h-[36px] text-xs text-ink-muted hover:text-ink border-t border-hairline pt-2 cursor-pointer"
        >
          <Plus size={13} strokeWidth={1.5} />
          <span>فاصل مخصّص جديد</span>
        </button>
      ) : (
        <form onSubmit={(e) => void handleCreateRibbon(e)} className="border-t border-hairline pt-2.5 space-y-2">
          <input
            type="text"
            value={newLabel}
            onChange={(e) => setNewLabel(e.target.value)}
            placeholder="اسم الفاصل..."
            maxLength={24}
            autoFocus
            className="w-full min-h-[36px] px-2.5 text-xs rounded-md bg-canvas border border-hairline text-ink placeholder:text-ink-muted"
          />
          <div className="flex items-center gap-1.5">
            {CUSTOM_COLORS.map((c) => (
              <button
                key={c.hex}
                type="button"
                aria-label={c.nameAr}
                onClick={() => setNewColor(c.hex)}
                className={`w-5 h-5 rounded-full cursor-pointer transition-transform ${
                  newColor === c.hex ? 'ring-2 ring-[var(--midad-ink)] scale-110' : 'opacity-75 hover:opacity-100'
                }`}
                style={{backgroundColor: c.hex}}
              />
            ))}
          </div>
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setCreating(false)}
              className="text-[11px] text-ink-muted hover:text-ink px-2 py-1 cursor-pointer"
            >
              إلغاء
            </button>
            <button
              type="submit"
              disabled={!newLabel.trim()}
              className="text-[11px] font-medium text-accent bg-accent-soft px-3 py-1.5 rounded cursor-pointer disabled:opacity-40"
            >
              حفظ وتفعيل
            </button>
          </div>
        </form>
      )}
    </div>
  );
};
