import React, {useMemo, useState} from 'react';
import {useLiveQuery} from 'dexie-react-hooks';
import {BookOpen, Trash2} from 'lucide-react';
import {db} from '../../../db/schema';
import {quranRepository} from '../../../services';
import type {HifzConfidence} from '../../../types';
import {formatMushafNumber} from '../../../utils';
import {buildQuietRevisionSummary} from '../utils/hifzLogic';
import {hifzRepository} from '../services/hifzRepository';
import {
  listAllMutashabihatGroups,
  MUTASHABIHAT_COVERAGE_NOTE_AR,
} from '../utils/mutashabihatLookup';

interface HifzRevisionPanelProps {
  useArabicIndic: boolean;
  onOpenPage: (pageNumber: number, ayahKey?: string | null) => void;
  onOpenMutashabihat?: (ayahKey: string) => void;
}

/**
 * Calm Spaced Revision Queue (جديد -> تثبيت -> راسخ):
 * ZERO red failure badges, ZERO toxic streaks, ZERO guilt notifications.
 */
export const HifzRevisionPanel: React.FC<HifzRevisionPanelProps> = ({
  useArabicIndic,
  onOpenPage,
  onOpenMutashabihat,
}) => {
  const [filter, setFilter] = useState<'due' | 'reinforce' | 'all' | 'mutashabihat'>('due');
  const records = useLiveQuery(() => db.hifzSrs.toArray(), []) ?? [];
  const mutGroups = listAllMutashabihatGroups();

  const summary = useMemo(() => buildQuietRevisionSummary(records), [records]);

  const visibleList =
    filter === 'due'
      ? summary.dueNow
      : filter === 'reinforce'
        ? summary.needsAttention
        : records;

  const handleRate = async (ayahKey: string, conf: HifzConfidence) => {
    await hifzRepository.logConfidence([ayahKey], conf);
  };

  return (
    <section aria-label="المراجعة المتباعدة الهادئة" className="space-y-6">
      {/* Gentle calm overview (جديد -> تثبيت -> راسخ) */}
      <dl className="grid grid-cols-3 gap-3">
        <div className="p-4 rounded-lg bg-sheet border border-hairline">
          <dt className="text-xs text-ink-muted">جديد</dt>
          <dd className="text-xl font-medium text-ink mt-1 tabular-nums">
            {formatMushafNumber(summary.newItems.length, useArabicIndic)}
          </dd>
        </div>
        <div className="p-4 rounded-lg bg-sheet border border-hairline">
          <dt className="text-xs text-ink-muted">تثبيت</dt>
          <dd className="text-xl font-medium text-accent mt-1 tabular-nums">
            {formatMushafNumber(summary.reinforcing.length, useArabicIndic)}
          </dd>
        </div>
        <div className="p-4 rounded-lg bg-sheet border border-hairline">
          <dt className="text-xs text-ink-muted">راسخ</dt>
          <dd className="text-xl font-medium text-[#5DA396] mt-1 tabular-nums">
            {formatMushafNumber(summary.solid.length, useArabicIndic)}
          </dd>
        </div>
      </dl>

      {/* Calm view switcher */}
      <div className="flex flex-wrap items-center gap-1.5">
        {(
          [
            ['due', `المقترح اليوم (${formatMushafNumber(summary.dueNow.length, useArabicIndic)})`],
            ['reinforce', `تحتاج تثبيت (${formatMushafNumber(summary.needsAttention.length, useArabicIndic)})`],
            ['all', `كل الآيات (${formatMushafNumber(records.length, useArabicIndic)})`],
            ['mutashabihat', 'المتشابهات'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setFilter(id)}
            className={`px-3 min-h-[34px] text-xs rounded-md border cursor-pointer transition-colors ${
              filter === id
                ? 'border-[var(--midad-accent)] bg-accent-soft text-accent font-medium'
                : 'border-hairline text-ink-muted hover:text-ink'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {filter === 'mutashabihat' ? (
        <div className="space-y-3">
          <p className="text-xs text-ink-muted leading-relaxed">{MUTASHABIHAT_COVERAGE_NOTE_AR}</p>
          <ul className="divide-y divide-[var(--midad-hairline)] bg-sheet border border-hairline rounded-lg overflow-hidden">
            {mutGroups.map((g) => (
              <li key={g.id} className="px-4 py-3.5 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-ink truncate">{g.titleAr}</p>
                  <p className="text-xs text-ink-muted mt-0.5 line-clamp-1">{g.noteAr}</p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (onOpenMutashabihat) {
                      onOpenMutashabihat(g.ayahs[0].ayahKey);
                    } else {
                      onOpenPage(g.ayahs[0].pageNumber, g.ayahs[0].ayahKey);
                    }
                  }}
                  className="px-3 min-h-[34px] text-xs rounded-md border border-hairline text-accent hover:border-[var(--midad-accent)] shrink-0 cursor-pointer"
                >
                  مقارنة
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : visibleList.length === 0 ? (
        <div className="bg-sheet border border-hairline rounded-lg p-6 text-center space-y-3">
          <p className="text-sm text-ink">
            {filter === 'due'
              ? 'أوراد المراجعة هادئة ومكتملة اليوم.'
              : filter === 'reinforce'
                ? 'لا توجد آيات مؤشّر عليها بالتثبيت حالياً.'
                : 'لم تُسجّل آيات للمراجعة بعد.'}
          </p>
          <p className="text-xs text-ink-muted leading-relaxed">
            افتح المصحف واستخدم زر «حفظ» أو انقر على الكلمات المخفية للتسميع لتُضاف تلقائياً إلى قائمتك دون أي ضغط.
          </p>
          <button
            type="button"
            onClick={() => onOpenPage(1)}
            className="inline-flex items-center justify-center gap-2 min-h-[42px] px-4 rounded-md border border-hairline-strong text-xs font-medium text-ink hover:bg-[var(--midad-hover)] cursor-pointer"
          >
            <BookOpen size={14} strokeWidth={1.5} />
            <span>الانتقال إلى المصحف</span>
          </button>
        </div>
      ) : (
        <ul className="divide-y divide-[var(--midad-hairline)] bg-sheet border border-hairline rounded-lg overflow-hidden">
          {visibleList.map((rec) => {
            const surah = quranRepository.getSurahMeta(rec.surahNumber);
            const stageLabel =
              rec.status === 'new'
                ? 'جديد'
                : rec.status === 'mature'
                  ? 'راسخ'
                  : 'تثبيت';
            return (
              <li key={rec.id} className="px-4 py-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => onOpenPage(surah?.pages[0] ?? 1, rec.ayahKey)}
                    className="text-right cursor-pointer min-w-0"
                  >
                    <p className="text-sm font-medium text-ink">
                      {surah ? `سورة ${surah.nameAr}` : rec.ayahKey}{' '}
                      <span dir="ltr" className="bidi-ltr font-mono-tabular text-xs text-accent mr-1">
                        {rec.ayahKey}
                      </span>
                    </p>
                    <p className="text-[11px] text-ink-muted mt-0.5 flex flex-wrap items-center gap-2">
                      <span>{stageLabel}</span>
                      {(rec.needsReinforcement || (rec.peekCount ?? 0) > 0) && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-accent">تحتاج تثبيت</span>
                        </>
                      )}
                      {(rec.peekCount ?? 0) > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>
                            استعانة بالكشف: {formatMushafNumber(rec.peekCount ?? 0, useArabicIndic)}
                          </span>
                        </>
                      )}
                    </p>
                  </button>

                  <button
                    type="button"
                    aria-label="إزالة من قائمة المراجعة"
                    onClick={() => void hifzRepository.removeItem(rec.id)}
                    className="w-8 h-8 inline-flex items-center justify-center rounded text-ink-muted hover:text-ink hover:bg-[var(--midad-hover)] cursor-pointer shrink-0"
                  >
                    <Trash2 size={13} strokeWidth={1.5} />
                  </button>
                </div>

                <div className="flex items-center gap-1.5">
                  {(
                    [
                      ['easy', 'سهل'],
                      ['medium', 'متوسط'],
                      ['hard', 'صعب'],
                    ] as const
                  ).map(([conf, label]) => (
                    <button
                      key={conf}
                      type="button"
                      onClick={() => void handleRate(rec.ayahKey, conf)}
                      className="px-3 min-h-[30px] rounded border border-hairline text-[11px] text-ink-secondary hover:border-[var(--midad-accent)] hover:text-accent transition-colors cursor-pointer"
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
};
