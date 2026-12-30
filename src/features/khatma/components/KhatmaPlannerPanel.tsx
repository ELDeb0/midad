import React, {useMemo, useState} from 'react';
import {useLiveQuery} from 'dexie-react-hooks';
import {Bell, BookOpen, Calendar, Plus, RotateCcw, Trash2} from 'lucide-react';
import {db} from '../../../db/schema';
import type {KhatmaKind, KhatmaPlanRecord} from '../../../types';
import {computeKhatmaPercent, formatMushafNumber} from '../../../utils';
import {
  DEFAULT_PAGES_PER_MINUTE,
  PAGES_PER_HIZB,
  assessKhatmaPace,
  buildProgressCalendarDays,
  formatEstimatedMinutes,
  getEffectiveDailyTarget,
  getLocalDayKey,
} from '../utils/khatmaMath';
import {khatmaService} from '../services/khatmaService';

interface KhatmaPlannerPanelProps {
  lastReadPage: number;
  useArabicIndic: boolean;
  onOpenPage: (pageNumber: number) => void;
}

type PresetId = '15' | '30' | '60' | 'ramadan' | 'custom';

function formatShortArabicDate(ts: number): string {
  try {
    return new Intl.DateTimeFormat('ar-EG', {day: 'numeric', month: 'long'}).format(new Date(ts));
  } catch {
    return new Date(ts).toLocaleDateString();
  }
}

export const KhatmaPlannerPanel: React.FC<KhatmaPlannerPanelProps> = ({
  lastReadPage,
  useArabicIndic,
  onOpenPage,
}) => {
  const plans = useLiveQuery(() => db.khatmaPlans.orderBy('updatedAt').reverse().toArray(), []) ?? [];
  const activePlan = plans.find((p) => p.isActive) ?? plans[0] ?? null;

  const [wizardOpen, setWizardOpen] = useState(false);
  const [title, setTitle] = useState('ختمة القراءة');
  const [kind, setKind] = useState<KhatmaKind>('reading');
  const [preset, setPreset] = useState<PresetId>('30');
  const [customMode, setCustomMode] = useState<'pages' | 'minutes' | 'hizb'>('pages');
  const [customValue, setCustomValue] = useState(8);
  const [pagesPerMinute, setPagesPerMinute] = useState(DEFAULT_PAGES_PER_MINUTE);
  const [reminderFeedback, setReminderFeedback] = useState<string | null>(null);

  const computedDays = useMemo(() => {
    if (preset === '15') return 15;
    if (preset === '30' || preset === 'ramadan') return 30;
    if (preset === '60') return 60;
    const dailyPages =
      customMode === 'pages'
        ? Math.max(1, customValue)
        : customMode === 'hizb'
          ? Math.max(1, customValue * PAGES_PER_HIZB)
          : Math.max(1, Math.round(customValue * pagesPerMinute));
    return Math.max(1, Math.ceil(604 / dailyPages));
  }, [preset, customMode, customValue, pagesPerMinute]);

  const previewDailyPages = Math.max(1, Math.ceil(604 / computedDays));
  const previewMinutes = formatEstimatedMinutes(previewDailyPages, pagesPerMinute);

  const handleCreatePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    const resolvedKind: KhatmaKind = preset === 'ramadan' ? 'ramadan' : kind;
    await khatmaService.createPlan({
      title:
        title.trim() ||
        (preset === 'ramadan'
          ? 'ختمة رمضان الهادئة'
          : kind === 'tadabbur'
            ? 'ختمة تدبّر'
            : 'ختمة القراءة'),
      kind: resolvedKind,
      targetDays: computedDays,
      pagesPerMinute,
      startingPage: 1,
    });
    setWizardOpen(false);
  };

  const handleToggleReminder = async (plan: KhatmaPlanRecord, nextEnabled: boolean) => {
    const res = await khatmaService.updateReminder(
      plan,
      nextEnabled,
      plan.reminderTime ?? '20:30'
    );
    setReminderFeedback(res.messageAr);
    setTimeout(() => setReminderFeedback(null), 3500);
  };

  const handleTimeChange = async (plan: KhatmaPlanRecord, nextTime: string) => {
    await khatmaService.updateReminder(plan, Boolean(plan.reminderEnabled), nextTime);
  };

  const showWizard = wizardOpen || plans.length === 0;

  return (
    <section aria-label="مخطّط الختمة المرن دون تأنيب" className="space-y-6">
      {/* Simultaneous calm plans switcher */}
      {plans.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="خطط الختمة">
            {plans.map((p) => {
              const selected = activePlan?.id === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => void khatmaService.setActivePlan(p.id)}
                  className={`px-3.5 min-h-[36px] text-xs rounded-md border transition-colors cursor-pointer ${
                    selected
                      ? 'border-[var(--midad-accent)] bg-accent-soft text-accent font-medium'
                      : 'border-hairline bg-sheet text-ink-secondary hover:text-ink'
                  }`}
                >
                  {p.title}
                </button>
              );
            })}
          </div>
          <button
            type="button"
            onClick={() => {
              setTitle(plans.some((p) => p.title.includes('القراءة')) ? 'ختمة تدبّر' : 'ختمة القراءة');
              setKind(plans.some((p) => p.title.includes('القراءة')) ? 'tadabbur' : 'reading');
              setWizardOpen((v) => !v);
            }}
            className="inline-flex items-center gap-1.5 px-3 min-h-[36px] rounded-md border border-hairline text-xs text-accent hover:border-[var(--midad-accent)] hover:bg-accent-soft transition-colors cursor-pointer"
          >
            <Plus size={14} strokeWidth={1.6} />
            <span>خطة جديدة</span>
          </button>
        </div>
      )}

      {/* 10-second setup wizard */}
      {showWizard && (
        <form
          onSubmit={(e) => void handleCreatePlan(e)}
          className="bg-sheet border border-hairline rounded-lg p-5 sm:p-6 space-y-5"
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-medium text-ink">إعداد ختمة هادئة في ثوانٍ</h2>
              <p className="text-xs text-ink-muted mt-0.5">
                اختر الإيقاع الذي يشعرك بالطمأنينة؛ يمكنك التعديل أو إعادة التوزيع في أي وقت دون أي ضغط.
              </p>
            </div>
            {plans.length > 0 && (
              <button
                type="button"
                onClick={() => setWizardOpen(false)}
                className="text-xs text-ink-muted hover:text-ink cursor-pointer"
              >
                إلغاء
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="space-y-1 text-xs text-ink-muted">
              <span>اسم الخطة</span>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="ختمة القراءة"
                className="w-full min-h-[42px] px-3 rounded-md bg-canvas border border-hairline text-sm text-ink focus:border-[var(--midad-accent)] focus:outline-none"
              />
            </label>

            <div className="space-y-1 text-xs text-ink-muted">
              <span>النية</span>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    ['reading', 'قراءة'],
                    ['tadabbur', 'تدبّر'],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setKind(id)}
                    className={`min-h-[42px] rounded-md border text-xs cursor-pointer transition-colors ${
                      kind === id
                        ? 'border-[var(--midad-accent)] bg-accent-soft text-accent font-medium'
                        : 'border-hairline bg-canvas text-ink-secondary'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Duration presets */}
          <div className="space-y-2">
            <span className="block text-xs text-ink-muted">المدة أو الوتيرة اليومية</span>
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  ['15', '15 يوماً'],
                  ['30', '30 يوماً'],
                  ['60', '60 يوماً'],
                  ['ramadan', 'جدول رمضان'],
                  ['custom', 'مخصّص'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setPreset(id)}
                  className={`px-3.5 min-h-[36px] text-xs rounded-md border cursor-pointer transition-colors ${
                    preset === id
                      ? 'border-[var(--midad-accent)] bg-accent-soft text-accent font-medium'
                      : 'border-hairline bg-canvas text-ink-secondary hover:text-ink'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {preset === 'custom' && (
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1 text-xs text-ink-muted">
                <span>وحدة القياس</span>
                <div className="flex gap-1.5">
                  {(
                    [
                      ['pages', 'صفحات'],
                      ['minutes', 'دقائق'],
                      ['hizb', 'أحزاب'],
                    ] as const
                  ).map(([m, label]) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setCustomMode(m)}
                      className={`flex-1 min-h-[38px] rounded-md border text-[11px] cursor-pointer ${
                        customMode === m
                          ? 'border-[var(--midad-accent)] bg-accent-soft text-accent'
                          : 'border-hairline bg-canvas text-ink-secondary'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
              <label className="space-y-1 text-xs text-ink-muted">
                <span>المقدار اليومي</span>
                <input
                  type="number"
                  min={1}
                  max={120}
                  value={customValue}
                  onChange={(e) => setCustomValue(Math.max(1, Number(e.target.value) || 1))}
                  className="w-full min-h-[38px] px-3 rounded-md bg-canvas border border-hairline text-sm text-ink"
                />
              </label>
            </div>
          )}

          {/* Editable reading pace estimate */}
          <div className="p-4 rounded-md bg-canvas border border-hairline flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <label className="space-y-1 text-xs text-ink-muted">
              <span>سرعة قراءتك المعتادة (صفحة / دقيقة)</span>
              <input
                type="number"
                step="0.1"
                min="0.1"
                max="3"
                value={pagesPerMinute}
                onChange={(e) =>
                  setPagesPerMinute(Math.max(0.1, Math.min(3, Number(e.target.value) || 0.5)))
                }
                className="block w-28 min-h-[36px] px-3 rounded bg-sheet border border-hairline text-xs text-ink bidi-ltr font-mono-tabular"
              />
            </label>
            <div className="text-xs text-ink-secondary space-y-0.5 sm:text-left">
              <p>
                الورد اليومي:{' '}
                <strong className="text-accent font-medium">
                  {formatMushafNumber(previewDailyPages, useArabicIndic)} صفحات
                </strong>
              </p>
              <p className="text-ink-muted">
                الوقت التقديري: نحو {formatMushafNumber(previewMinutes, useArabicIndic)} دقيقة يومياً
                · {formatMushafNumber(computedDays, useArabicIndic)} يوماً
              </p>
            </div>
          </div>

          <button
            type="submit"
            className="w-full min-h-[44px] rounded-md border border-[var(--midad-accent)] bg-accent-soft text-accent text-xs font-medium hover:opacity-90 transition-opacity cursor-pointer"
          >
            بدء الخطة بهدوء
          </button>
        </form>
      )}

      {/* ACTIVE PLAN SANCTUARY VIEW */}
      {activePlan && (() => {
        const dailyTarget = getEffectiveDailyTarget(activePlan);
        const pace = activePlan.pagesPerMinute ?? DEFAULT_PAGES_PER_MINUTE;
        const estMinutes = formatEstimatedMinutes(dailyTarget, pace);
        const pct = computeKhatmaPercent(activePlan.completedPages, activePlan.totalPages);
        const assess = assessKhatmaPace(activePlan);
        const calendar = buildProgressCalendarDays(activePlan, 14);
        const todayRead = activePlan.dailyLog?.[getLocalDayKey()] ?? 0;

        // Circular architectural arc geometry
        const radius = 50;
        const circumference = 2 * Math.PI * radius;
        const dashOffset = circumference * (1 - Math.max(0.01, pct / 100));

        return (
          <div className="space-y-5">
            {/* Architectural Circular Arc Overview */}
            <div className="bg-sheet border border-hairline rounded-lg p-6 flex flex-col sm:flex-row items-center gap-6">
              <div className="relative w-32 h-32 shrink-0 flex items-center justify-center">
                <svg width="128" height="128" viewBox="0 0 128 128" className="-rotate-90" aria-hidden="true">
                  <circle
                    cx="64"
                    cy="64"
                    r={radius}
                    fill="none"
                    stroke="var(--midad-hairline-strong)"
                    strokeWidth="2.5"
                  />
                  <circle
                    cx="64"
                    cy="64"
                    r={radius}
                    fill="none"
                    stroke="var(--midad-accent)"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeDasharray={circumference}
                    strokeDashoffset={dashOffset}
                    className="transition-[stroke-dashoffset] duration-500"
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center">
                  <span dir="ltr" className="bidi-ltr font-mono-tabular text-lg font-medium text-ink">
                    {pct.toFixed(1)}%
                  </span>
                  <span className="text-[11px] text-ink-muted">مكتمل</span>
                </div>
              </div>

              <div className="flex-1 w-full space-y-3 text-center sm:text-right">
                <div className="flex items-start justify-between gap-2">
                  <div className="mx-auto sm:mx-0">
                    <h2 className="text-lg font-medium text-ink">{activePlan.title}</h2>
                    <p className="text-xs text-ink-muted mt-0.5">
                      قرأت {formatMushafNumber(activePlan.completedPages, useArabicIndic)} من{' '}
                      {formatMushafNumber(activePlan.totalPages, useArabicIndic)} صفحة
                      {activePlan.targetEndDate
                        ? ` · الموعد المقترح: ${formatShortArabicDate(activePlan.targetEndDate)}`
                        : ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    aria-label="حذف خطة الختمة"
                    onClick={() => void khatmaService.deletePlan(activePlan.id)}
                    className="w-8 h-8 inline-flex items-center justify-center rounded text-ink-muted hover:text-ink hover:bg-[var(--midad-hover)] cursor-pointer shrink-0"
                  >
                    <Trash2 size={14} strokeWidth={1.5} />
                  </button>
                </div>

                <p className="text-xs text-ink-secondary">
                  الورد اليومي:{' '}
                  <span className="text-accent font-medium">
                    {formatMushafNumber(dailyTarget, useArabicIndic)} صفحات
                  </span>{' '}
                  (نحو {formatMushafNumber(estMinutes, useArabicIndic)} دقيقة) · اليوم قرأت:{' '}
                  {formatMushafNumber(todayRead, useArabicIndic)} صفحات
                </p>

                <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 pt-1">
                  {[
                    {delta: 1, label: '+١ صفحة'},
                    {delta: 4, label: '+٤ صفحات'},
                    {delta: PAGES_PER_HIZB, label: '+حزب'},
                  ].map((btn) => (
                    <button
                      key={btn.delta}
                      type="button"
                      onClick={() => void khatmaService.logPages(activePlan, btn.delta)}
                      className="px-3.5 min-h-[36px] rounded-md border border-hairline bg-canvas text-xs text-ink hover:border-[var(--midad-accent)] hover:text-accent transition-colors cursor-pointer"
                    >
                      {btn.label}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => onOpenPage(Math.min(604, Math.max(1, activePlan.currentPage || lastReadPage)))}
                    className="inline-flex items-center gap-1.5 px-3.5 min-h-[36px] rounded-md border border-[var(--midad-accent)] bg-accent-soft text-xs font-medium text-accent hover:opacity-90 cursor-pointer"
                  >
                    <BookOpen size={13} strokeWidth={1.5} />
                    <span>تابع القراءة</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Serene Zero-Guilt Auto-Redistribution Card */}
            {assess.needsGentleOffer && (
              <div
                role="status"
                className="p-5 rounded-lg bg-sheet border border-[var(--midad-accent)]/50 space-y-3"
              >
                <div className="flex items-center gap-2 text-sm font-medium text-ink">
                  <RotateCcw size={15} strokeWidth={1.5} className="text-accent" />
                  <span>إعادة توزيع بهدوء</span>
                </div>
                <p className="text-xs text-ink-secondary leading-relaxed">
                  لا بأس أبداً إن انشغلت بعض الأيام — باب القرآن رحبٌ هادئ. اختر الطريقة الأريح لك للمتابعة دون أي ضغط:
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => void khatmaService.redistributeGently(activePlan)}
                    className="p-3.5 rounded-md border border-[var(--midad-accent)]/60 bg-accent-soft text-right space-y-0.5 hover:opacity-90 cursor-pointer"
                  >
                    <span className="block text-xs font-medium text-accent">
                      وزّع الباقي بهدوء على الأيام المتبقية
                    </span>
                    <span className="block text-[11px] text-ink-secondary">
                      سيصبح الورد اليومي {formatMushafNumber(assess.newDailyPagesIfRedistributed, useArabicIndic)} صفحات فقط
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void khatmaService.extendEndDate(activePlan)}
                    className="p-3.5 rounded-md border border-hairline bg-canvas text-right space-y-0.5 hover:border-[var(--midad-accent)] cursor-pointer"
                  >
                    <span className="block text-xs font-medium text-ink">
                      مدّد تاريخ الختمة بهدوء
                    </span>
                    <span className="block text-[11px] text-ink-muted">
                      يبقى وردك ثابتاً ({formatMushafNumber(dailyTarget, useArabicIndic)} صفحات) حتى{' '}
                      {formatShortArabicDate(assess.extendedEndDateMs)}
                    </span>
                  </button>
                </div>
              </div>
            )}

            {/* Understated Hairline Progress Calendar (muted brass fills, zero red X marks!) */}
            <div className="bg-sheet border border-hairline rounded-lg p-5 space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="inline-flex items-center gap-1.5 text-ink font-medium">
                  <Calendar size={14} strokeWidth={1.5} className="text-accent" />
                  <span>سجل الأسبوعين الماضيين</span>
                </span>
                <span className="text-ink-muted">تدرّج نحاسي هادئ بلا علامات حمراء</span>
              </div>
              <div className="grid grid-cols-7 gap-2">
                {calendar.map((cell) => {
                  const alpha = cell.fillRatio > 0 ? Math.max(0.22, cell.fillRatio * 0.85) : 0;
                  return (
                    <div
                      key={cell.dayKey}
                      title={`${cell.dayKey}: ${cell.pagesRead} صفحات`}
                      className={`h-11 rounded-md border flex flex-col items-center justify-center text-[11px] transition-colors ${
                        cell.isToday ? 'border-[var(--midad-accent)]' : 'border-hairline'
                      }`}
                      style={
                        alpha > 0
                          ? {backgroundColor: `rgba(198, 162, 101, ${alpha.toFixed(2)})`}
                          : undefined
                      }
                    >
                      <span className={cell.fillRatio > 0.55 ? 'text-[#111312] font-medium' : 'text-ink-secondary'}>
                        {formatMushafNumber(cell.labelDay, useArabicIndic)}
                      </span>
                      {cell.pagesRead > 0 && (
                        <span className={`text-[9px] leading-none mt-0.5 ${cell.fillRatio > 0.55 ? 'text-[#111312]/80' : 'text-accent'}`}>
                          {formatMushafNumber(cell.pagesRead, useArabicIndic)}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Optional Polite Daily Reminder (max 1 calm notification) */}
            <div className="bg-sheet border border-hairline rounded-lg p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-0.5">
                <p className="inline-flex items-center gap-1.5 text-xs font-medium text-ink">
                  <Bell size={14} strokeWidth={1.5} className="text-accent" />
                  <span>تذكير يومي واحد لطيف (اختياري)</span>
                </p>
                <p className="text-[11px] text-ink-muted">
                  تذكير واحد هادئ في الوقت الذي تختاره — دون أي رسائل عتاب أو استعجال.
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <input
                  type="time"
                  aria-label="وقت التذكير اليومي"
                  value={activePlan.reminderTime ?? '20:30'}
                  onChange={(e) => void handleTimeChange(activePlan, e.target.value)}
                  className="min-h-[36px] px-2.5 rounded-md bg-canvas border border-hairline text-xs text-ink bidi-ltr font-mono-tabular"
                />
                <button
                  type="button"
                  role="switch"
                  aria-checked={Boolean(activePlan.reminderEnabled)}
                  onClick={() =>
                    void handleToggleReminder(activePlan, !activePlan.reminderEnabled)
                  }
                  className={`px-3 min-h-[36px] rounded-md border text-xs cursor-pointer transition-colors ${
                    activePlan.reminderEnabled
                      ? 'border-[var(--midad-accent)] bg-accent-soft text-accent font-medium'
                      : 'border-hairline text-ink-muted hover:text-ink'
                  }`}
                >
                  {activePlan.reminderEnabled ? 'مفعّل' : 'إيقاف'}
                </button>
              </div>
            </div>
            {reminderFeedback && (
              <p role="status" className="text-xs text-accent px-1">
                {reminderFeedback}
              </p>
            )}
          </div>
        );
      })()}
    </section>
  );
};
