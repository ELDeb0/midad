import React, {useState} from 'react';
import {ChevronDown, ChevronUp, RotateCcw} from 'lucide-react';
import type {
  AsbabAlNuzulRecord,
  IrabEntryRecord,
  TafsirEntryRecord,
} from '../../../../types';

interface AyahSciencesTabProps {
  ayahKey: string;
  asbab: AsbabAlNuzulRecord[];
  irab: IrabEntryRecord[];
  translation: TafsirEntryRecord | null;
  translationFontScale: number;
  loadingTranslation: boolean;
  translationError?: string | null;
  onFetchTranslation: () => void;
}

/**
 * Collapsible scholarly sciences tab ("علوم الآية"):
 * Asbab al-Nuzul, I'rab, and strictly LTR-isolated attributed Translation.
 */
export const AyahSciencesTab: React.FC<AyahSciencesTabProps> = ({
  ayahKey,
  asbab,
  irab,
  translation,
  translationFontScale,
  loadingTranslation,
  translationError = null,
  onFetchTranslation,
}) => {
  const [openSections, setOpenSections] = useState<Record<string, boolean>>({
    asbab: true,
    irab: true,
    translation: true,
  });

  const toggle = (key: string) =>
    setOpenSections((prev) => ({...prev, [key]: !prev[key]}));

  return (
    <div className="divide-y divide-[var(--midad-hairline)] border border-hairline rounded-lg bg-canvas px-4">
      {/* Asbab al-Nuzul */}
      <ScienceSection
        title="أسباب النزول"
        isOpen={Boolean(openSections.asbab)}
        onToggle={() => toggle('asbab')}
      >
        {asbab.length > 0 ? (
          <div className="space-y-3">
            {asbab.map((item) => (
              <div key={item.id} className="space-y-1.5">
                <p className="text-sm text-ink-secondary leading-[1.95]">{item.summaryAr}</p>
                <p className="text-[11px] text-ink-muted">{item.attribution}</p>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-xs text-ink-muted leading-relaxed">
            لا يوجد سجل أسباب نزول محفوظ محلياً للآية ({ayahKey}) حالياً.
          </p>
        )}
      </ScienceSection>

      {/* I'rab */}
      <ScienceSection
        title="الإعراب الميسّر"
        isOpen={Boolean(openSections.irab)}
        onToggle={() => toggle('irab')}
      >
        {irab.length > 0 ? (
          <div className="space-y-3">
            {irab.map((item) => (
              <div key={item.id} className="space-y-1.5">
                <p className="text-sm text-ink-secondary leading-[1.95]">{item.analysisAr}</p>
                <p className="text-[11px] text-ink-muted">{item.attribution}</p>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-xs text-ink-muted leading-relaxed">
            لا يتوفر إعراب مخزّن محلياً للآية ({ayahKey}) بعد.
          </p>
        )}
      </ScienceSection>

      {/* Translation (strict LTR isolation) */}
      <ScienceSection
        title="الترجمة الإنجليزية المعتمدة"
        isOpen={Boolean(openSections.translation)}
        onToggle={() => toggle('translation')}
      >
        {loadingTranslation ? (
          <p className="text-xs text-ink-muted">جارٍ تحميل الترجمة...</p>
        ) : translation && translation.text.trim() ? (
          <div className="space-y-2">
            <p
              dir="ltr"
              className="bidi-ltr font-translation text-left text-ink-secondary leading-relaxed"
              style={{fontSize: `${0.94 * translationFontScale}rem`}}
            >
              {translation.text}
            </p>
            <p dir="ltr" className="bidi-ltr text-left text-[11px] text-ink-muted">
              {translation.attribution} · {ayahKey}
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
            <p className="text-xs text-ink-muted leading-relaxed">
              {translationError ?? 'تعذّر تحميل الترجمة حالياً.'}
            </p>
            <button
              type="button"
              onClick={onFetchTranslation}
              className="inline-flex items-center gap-1.5 px-3 min-h-[40px] text-xs rounded-md border border-hairline-strong text-ink hover:border-[var(--midad-accent)] hover:text-accent cursor-pointer transition-colors"
            >
              <RotateCcw size={13} strokeWidth={1.45} />
              <span>إعادة المحاولة</span>
            </button>
          </div>
        )}
      </ScienceSection>
    </div>
  );
};

interface ScienceSectionProps {
  title: string;
  isOpen: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}

const ScienceSection: React.FC<ScienceSectionProps> = ({
  title,
  isOpen,
  onToggle,
  children,
}) => (
  <section className="py-3.5">
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={isOpen}
      className="w-full flex items-center justify-between gap-3 min-h-[36px] text-sm font-medium text-ink hover:text-accent transition-colors cursor-pointer"
    >
      <span>{title}</span>
      {isOpen ? (
        <ChevronUp size={15} strokeWidth={1.4} className="text-ink-muted" />
      ) : (
        <ChevronDown size={15} strokeWidth={1.4} className="text-ink-muted" />
      )}
    </button>
    {isOpen && <div className="pt-3">{children}</div>}
  </section>
);
