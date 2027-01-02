import React from 'react';
import {ShieldCheck} from 'lucide-react';
import {RUQYAH_ETIQUETTE_ITEMS} from '../../../data/ruqyahData';
import {toArabicIndicDigits} from '../../../utils/bidi';

export const RuqyahEtiquetteTab: React.FC = () => {
  return (
    <section aria-label="آداب الرقية وضوابطها" className="space-y-4">
      <div className="rounded-2xl border border-hairline bg-sheet px-5 py-4 space-y-1.5">
        <div className="flex items-center gap-2 text-accent">
          <ShieldCheck className="h-4 w-4 shrink-0" strokeWidth={1.5} aria-hidden="true" />
          <h2 className="text-[14px] font-medium">منهج السكينة والاعتدال في الرقية</h2>
        </div>
        <p className="text-[12px] leading-relaxed text-ink-muted">
          الرقية الشرعية عبادةٌ والتجاءٌ إلى الله بالقرآن والسنة الصحيحة، تُؤدى بطمأنينةٍ وصدق يقين بعيداً عن الأوهام والتكلّف.
        </p>
      </div>

      <ol className="space-y-3">
        {RUQYAH_ETIQUETTE_ITEMS.map((item, idx) => (
          <li
            key={item.id}
            className={`rounded-2xl border p-5 space-y-2 ${
              item.emphasis
                ? 'border-[var(--midad-accent)]/45 bg-accent-soft/35'
                : 'border-hairline bg-sheet'
            }`}
          >
            <div className="flex items-start gap-3">
              <span
                className={`mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-[11px] font-mono-tabular ${
                  item.emphasis
                    ? 'border-[var(--midad-accent)]/60 bg-canvas text-accent'
                    : 'border-hairline-strong bg-canvas/70 text-accent'
                }`}
              >
                {toArabicIndicDigits(idx + 1)}
              </span>
              <div className="min-w-0 space-y-1.5">
                <h3 className="text-[15px] font-medium text-ink leading-snug">
                  {item.titleAr}
                </h3>
                <p className="text-[13px] leading-[1.85] text-ink-secondary">
                  {item.bodyAr}
                </p>
              </div>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
};
