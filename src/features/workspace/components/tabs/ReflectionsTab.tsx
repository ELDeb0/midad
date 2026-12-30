import React, {useState} from 'react';
import {Check, PenLine, Plus, Trash2} from 'lucide-react';
import {useLiveQuery} from 'dexie-react-hooks';
import {db} from '../../../../db/schema';
import type {AyahRecord, NoteRecord} from '../../../../types';

const SUGGESTED_TAGS = ['#خشوع', '#دعاء', '#حفظ', '#توحيد', '#أخلاق'] as const;

interface ReflectionsTabProps {
  ayah: AyahRecord;
}

/**
 * Personal Tadabbur reflection journal bound to the selected ayah.
 * Stored strictly locally in Dexie IndexedDB with timestamps & optional searchable tags.
 */
export const ReflectionsTab: React.FC<ReflectionsTabProps> = ({ayah}) => {
  const [draft, setDraft] = useState('');
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [customTag, setCustomTag] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const notes =
    useLiveQuery(
      () => db.notes.where('ayahKey').equals(ayah.ayahKey).reverse().sortBy('updatedAt'),
      [ayah.ayahKey]
    ) ?? [];

  const toggleTag = (tag: string) => {
    const clean = tag.startsWith('#') ? tag : `#${tag}`;
    setSelectedTags((prev) =>
      prev.includes(clean) ? prev.filter((t) => t !== clean) : [...prev, clean]
    );
  };

  const handleAddCustomTag = () => {
    const trimmed = customTag.trim().replace(/^#+/, '');
    if (!trimmed) return;
    const tag = `#${trimmed}`;
    if (!selectedTags.includes(tag)) {
      setSelectedTags((prev) => [...prev, tag]);
    }
    setCustomTag('');
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const body = draft.trim();
    if (!body) return;
    setSaving(true);
    const now = Date.now();

    if (editingId) {
      const existing = notes.find((n) => n.id === editingId);
      if (existing) {
        await db.notes.put({
          ...existing,
          body,
          tags: selectedTags,
          updatedAt: now,
        });
      }
      setEditingId(null);
    } else {
      const record: NoteRecord = {
        id: `note:${ayah.ayahKey}:${now}`,
        ayahKey: ayah.ayahKey,
        surahNumber: ayah.surahNumber,
        ayahNumber: ayah.ayahNumber,
        pageNumber: ayah.pageNumber,
        body,
        tags: selectedTags,
        createdAt: now,
        updatedAt: now,
      };
      await db.notes.put(record);
    }

    setDraft('');
    setSelectedTags([]);
    setSaving(false);
  };

  const startEdit = (note: NoteRecord) => {
    setEditingId(note.id);
    setDraft(note.body);
    setSelectedTags(note.tags ?? []);
  };

  return (
    <div className="space-y-5">
      <form onSubmit={(e) => void handleSave(e)} className="space-y-3">
        <label htmlFor="tadabbur-body" className="block text-xs text-ink-muted">
          {editingId ? 'تعديل الخاطرة المحفوظة' : 'دوّن خاطرة أو فائدة من هذه الآية (تُحفظ محلياً فقط):'}
        </label>
        <textarea
          id="tadabbur-body"
          rows={4}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="ما الذي استوقفك في هذه الآية اليوم؟"
          className="w-full rounded-lg border border-hairline bg-canvas px-3.5 py-3 text-sm text-ink placeholder:text-ink-muted leading-[1.8] resize-none"
        />

        {/* Optional searchable tags */}
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {SUGGESTED_TAGS.map((tag) => {
              const active = selectedTags.includes(tag);
              return (
                <button
                  key={tag}
                  type="button"
                  onClick={() => toggleTag(tag)}
                  aria-pressed={active}
                  className={`px-2.5 min-h-[30px] text-[11px] rounded-md border transition-colors cursor-pointer ${
                    active
                      ? 'border-[var(--midad-accent)] bg-accent-soft text-accent'
                      : 'border-hairline bg-canvas text-ink-muted hover:text-ink'
                  }`}
                >
                  {tag}
                </button>
              );
            })}
          </div>
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={customTag}
              onChange={(e) => setCustomTag(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleAddCustomTag();
                }
              }}
              placeholder="وسم إضافي..."
              maxLength={18}
              className="flex-1 min-h-[34px] px-2.5 text-xs rounded-md bg-canvas border border-hairline text-ink placeholder:text-ink-muted"
            />
            <button
              type="button"
              onClick={handleAddCustomTag}
              aria-label="إضافة وسم"
              className="min-h-[34px] px-2.5 rounded-md border border-hairline text-ink-muted hover:text-ink cursor-pointer"
            >
              <Plus size={14} strokeWidth={1.4} />
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2 pt-1">
          <button
            type="submit"
            disabled={saving || !draft.trim()}
            className="inline-flex items-center gap-1.5 px-4 min-h-[40px] rounded-md bg-[var(--midad-accent)] text-[var(--midad-on-accent)] text-xs font-medium hover:opacity-90 disabled:opacity-40 cursor-pointer transition-opacity"
          >
            <Check size={14} strokeWidth={1.6} />
            <span>{editingId ? 'حفظ التعديل' : 'حفظ التأمّل'}</span>
          </button>
          {editingId && (
            <button
              type="button"
              onClick={() => {
                setEditingId(null);
                setDraft('');
                setSelectedTags([]);
              }}
              className="px-3 min-h-[40px] text-xs text-ink-muted hover:text-ink cursor-pointer"
            >
              إلغاء
            </button>
          )}
        </div>
      </form>

      {/* Saved notes list */}
      {notes.length > 0 && (
        <ul className="divide-y divide-[var(--midad-hairline)] border-t border-hairline pt-2">
          {notes.map((n) => (
            <li key={n.id} className="py-3.5 space-y-2">
              <p className="text-sm text-ink-secondary leading-[1.9] whitespace-pre-wrap">
                {n.body}
              </p>
              <div className="flex items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2 text-[11px] text-ink-muted">
                  <span dir="ltr" className="bidi-ltr font-mono-tabular">
                    {new Date(n.updatedAt).toLocaleDateString('ar-EG', {
                      year: 'numeric',
                      month: 'short',
                      day: 'numeric',
                    })}
                  </span>
                  {n.tags?.map((t) => (
                    <span key={t} className="text-accent">
                      {t}
                    </span>
                  ))}
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => startEdit(n)}
                    aria-label="تعديل التأمّل"
                    className="w-7 h-7 flex items-center justify-center rounded text-ink-muted hover:text-ink cursor-pointer"
                  >
                    <PenLine size={13} strokeWidth={1.4} />
                  </button>
                  <button
                    type="button"
                    onClick={() => void db.notes.delete(n.id)}
                    aria-label="حذف التأمّل"
                    className="w-7 h-7 flex items-center justify-center rounded text-ink-muted hover:text-ink cursor-pointer"
                  >
                    <Trash2 size={13} strokeWidth={1.4} />
                  </button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};
