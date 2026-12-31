import React, {useState} from 'react';
import {Copy, Share2} from 'lucide-react';
import {
  DECEASED_DUAS,
  DECEASED_DUA_SECTIONS,
  getDeceasedDuaText,
  type DeceasedDuaSectionId,
  type DeceasedGender,
} from '../../../data/deceasedDuas';
import {clipboardBridge, shareBridge} from '../../../platform/nativeBridge';

interface DeceasedDuasSectionProps {
  onToast?: (msg: string) => void;
}

/**
 * 100% offline authentic Duas for the deceased with gender pronoun switching,
 * crisp diacritics, verified sources, and clean Unicode copy/share.
 */
export const DeceasedDuasSection: React.FC<DeceasedDuasSectionProps> = ({
  onToast,
}) => {
  const [gender, setGender] = useState<DeceasedGender>('male');
  const [activeSection, setActiveSection] = useState<DeceasedDuaSectionId | 'all'>('all');

  const visibleSections =
    activeSection === 'all'
      ? DECEASED_DUA_SECTIONS
      : DECEASED_DUA_SECTIONS.filter((s) => s.id === activeSection);

  const handleCopy = async (title: string, text: string, source: string) => {
    await clipboardBridge.copyText(`${title}\n\n${text}\n\n— ${source} | مِداد`);
    onToast?.('نُسخ الدعاء بحمد الله');
  };

  const handleShare = async (title: string, text: string, source: string) => {
    const payload = `${title}\n\n${text}\n\n— ${source} | مِداد`;
    const outcome = await shareBridge.share({title, text: payload});
    if (outcome === 'copied') {
      onToast?.('نُسخ الدعاء للمشاركة');
    } else if (outcome === 'unsupported') {
      await clipboardBridge.copyText(payload);
      onToast?.('نُسخ الدعاء للمشاركة');
    }
  };

  return (
    <div className="space-y-6">
      {/* Gender Pronoun Toggle + Calm Section Filter */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-hairline bg-sheet p-4">
        <div className="space-y-0.5">
          <p className="text-xs font-medium text-ink">صيغة الضمائر في الأدعية</p>
          <p className="text-[11px] text-ink-muted">
            تبديل تلقائي بين «له / ارحمه» و«لها / ارحمها» في الأدعية المناسبة.
          </p>
        </div>

        <div
          role="radiogroup"
          aria-label="اختيار صيغة الضمير في الدعاء"
          className="grid grid-cols-2 gap-1.5 rounded-xl border border-hairline bg-canvas p-1 shrink-0 sm:w-56"
        >
          {(
            [
              ['male', 'للمذكر'],
              ['female', 'للمؤنث'],
            ] as const
          ).map(([val, label]) => {
            const active = gender === val;
            return (
              <button
                key={val}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => setGender(val)}
                className={`min-h-[44px] rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                  active
                    ? 'border border-[var(--midad-accent)]/55 bg-accent-soft text-accent'
                    : 'border border-transparent text-ink-secondary hover:text-ink'
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Horizontal Scrollable Section Filter */}
      <div
        role="tablist"
        aria-label="أقسام أدعية الميت"
        className="flex items-center gap-2 overflow-x-auto sm:flex-wrap sm:overflow-visible no-scrollbar pb-1"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeSection === 'all'}
          onClick={() => setActiveSection('all')}
          className={`min-h-[44px] shrink-0 rounded-full border px-4 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
            activeSection === 'all'
              ? 'border-[var(--midad-accent)]/55 bg-accent-soft text-accent'
              : 'border-hairline bg-sheet text-ink-secondary hover:text-ink'
          }`}
        >
          الكل
        </button>
        {DECEASED_DUA_SECTIONS.map((sec) => {
          const active = activeSection === sec.id;
          return (
            <button
              key={sec.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveSection(sec.id)}
              className={`min-h-[44px] shrink-0 rounded-full border px-4 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                active
                  ? 'border-[var(--midad-accent)]/55 bg-accent-soft text-accent'
                  : 'border-hairline bg-sheet text-ink-secondary hover:text-ink'
              }`}
            >
              {sec.titleAr}
            </button>
          );
        })}
      </div>

      {/* Authentic Duas Grouped by Section */}
      <div className="space-y-8">
        {visibleSections.map((section) => {
          const items = DECEASED_DUAS.filter((d) => d.section === section.id);
          return (
            <section
              key={section.id}
              aria-labelledby={`dua-sec-${section.id}`}
              className="space-y-3.5"
            >
              <header className="space-y-0.5 px-1">
                <h2
                  id={`dua-sec-${section.id}`}
                  className="font-editorial text-xl sm:text-2xl font-bold text-ink"
                >
                  {section.titleAr}
                </h2>
                <p className="text-xs text-ink-muted leading-relaxed">{section.subtitleAr}</p>
              </header>

              <div className="space-y-3">
                {items.map((item) => {
                  const text = getDeceasedDuaText(item, gender);
                  return (
                    <article
                      key={item.id}
                      className={`rounded-2xl border p-5 sm:p-6 space-y-4 ${
                        item.isReminder
                          ? 'border-[var(--midad-accent)]/35 bg-accent-soft/25'
                          : 'border-hairline bg-sheet'
                      }`}
                    >
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <h3 className="text-xs sm:text-[13px] font-medium text-accent">
                          {item.titleAr}
                        </h3>
                        <span className="text-[11px] text-ink-muted">{item.sourceAr}</span>
                      </div>

                      <p className="font-editorial text-[20px] sm:text-[22px] leading-[2.25] text-ink">
                        {text}
                      </p>

                      {item.noteAr && (
                        <p className="text-xs text-ink-secondary leading-relaxed border-t border-hairline pt-3">
                          {item.noteAr}
                        </p>
                      )}

                      <div className="flex items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => void handleCopy(item.titleAr, text, item.sourceAr)}
                          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-hairline bg-canvas px-3.5 text-xs font-medium text-ink-secondary hover:text-ink hover:border-hairline-strong transition-colors cursor-pointer"
                        >
                          <Copy size={14} strokeWidth={1.45} />
                          <span>نسخ</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleShare(item.titleAr, text, item.sourceAr)}
                          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-hairline bg-canvas px-3.5 text-xs font-medium text-ink-secondary hover:text-ink hover:border-hairline-strong transition-colors cursor-pointer"
                        >
                          <Share2 size={14} strokeWidth={1.45} />
                          <span>مشاركة</span>
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
};
