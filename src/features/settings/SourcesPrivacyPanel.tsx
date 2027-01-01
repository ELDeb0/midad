import React, {useState} from 'react';
import {CheckCircle2, Lock, MessageSquare, ShieldCheck} from 'lucide-react';
import {SURAH_CATALOG} from '../../data/surahCatalog';
import {quranRepository, tafsirRepository} from '../../services';
import type {IntegrityReport, QuranEdition} from '../../types';
import {formatMushafNumber} from '../../utils';
import {RubElHizbIcon} from '../../components/icons/MidadGeometry';

interface SourcesPrivacyPanelProps {
  editions: QuranEdition[];
  activeEditionId: string;
  useArabicIndic: boolean;
  onOpenFeedback?: () => void;
}

const TOTAL_EXPECTED_SURAHS = 114;
const TOTAL_EXPECTED_AYAHS = 6236;
const TOTAL_EXPECTED_PAGES = 604;

export const SourcesPrivacyPanel: React.FC<SourcesPrivacyPanelProps> = ({
  editions,
  activeEditionId,
  useArabicIndic,
  onOpenFeedback,
}) => {
  const [integrity, setIntegrity] = useState<IntegrityReport | null>(null);
  const [catalogCheck, setCatalogCheck] = useState<{
    surahs: number;
    ayahs: number;
    pages: number;
    ok: boolean;
  } | null>(null);
  const [verifying, setVerifying] = useState(false);

  const tafsirSources = tafsirRepository.listSources();

  const handleRunIntegrityAudit = async () => {
    setVerifying(true);
    const totalAyahsCatalog = SURAH_CATALOG.reduce((sum, s) => sum + s.ayahCount, 0);
    setCatalogCheck({
      surahs: SURAH_CATALOG.length,
      ayahs: totalAyahsCatalog,
      pages: TOTAL_EXPECTED_PAGES,
      ok:
        SURAH_CATALOG.length === TOTAL_EXPECTED_SURAHS &&
        totalAyahsCatalog === TOTAL_EXPECTED_AYAHS,
    });
    const report = await quranRepository.verifyLocalIntegrity(activeEditionId);
    setIntegrity(report);
    setVerifying(false);
  };

  return (
    <section aria-labelledby="sources-privacy-heading" className="space-y-7">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="sources-privacy-heading" className="text-base font-medium text-ink">
            المصادر والموثوقية والخصوصية
          </h2>
          <p className="text-xs text-ink-muted mt-0.5">
            شفافية كاملة حول مصادر النص القرآني والتفاسير وسلامة البيانات المحفوظة محلياً.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void handleRunIntegrityAudit()}
          disabled={verifying}
          className="inline-flex items-center gap-2 px-4 min-h-[46px] text-xs font-medium rounded-md border border-[var(--midad-accent)] bg-accent-soft text-accent hover:opacity-90 disabled:opacity-50 transition-opacity cursor-pointer"
        >
          <ShieldCheck size={15} strokeWidth={1.6} />
          <span>{verifying ? 'جارٍ الفحص...' : 'فحص سلامة النص وبنيته'}</span>
        </button>
      </div>

      {/* Explicit Structural + SHA-256 Integrity Check Result */}
      {(catalogCheck || integrity) && (
        <div
          role="status"
          aria-live="polite"
          className="p-4 rounded-lg bg-sheet border border-hairline space-y-2 text-xs"
        >
          {catalogCheck && (
            <p className="flex items-center gap-2 font-medium text-ink">
              <CheckCircle2
                size={15}
                strokeWidth={1.6}
                className={catalogCheck.ok ? 'text-[#5DA396]' : 'text-accent'}
              />
              <span>
                فحص البنية المرجعية:{' '}
                {formatMushafNumber(catalogCheck.surahs, useArabicIndic)} سورة ·{' '}
                {formatMushafNumber(catalogCheck.ayahs, useArabicIndic)} آية ·{' '}
                {formatMushafNumber(catalogCheck.pages, useArabicIndic)} صفحة{' '}
                {catalogCheck.ok ? '(مطابقة تماماً للمصحف المدني)' : '(تحتاج مراجعة)'}
              </span>
            </p>
          )}
          {integrity && (
            <>
              <p className="text-ink-secondary leading-relaxed">
                {integrity.status === 'verified'
                  ? `تحقق البصمة الرقمية: ${formatMushafNumber(integrity.validCount, useArabicIndic)} من ${formatMushafNumber(integrity.totalAyahsChecked, useArabicIndic)} آية مخزّنة محلياً مطابقة تماماً لبصمتها المرجعية.`
                  : integrity.status === 'mismatch'
                    ? `رُصد اختلاف في ${integrity.mismatchedKeys.length} آية — يُنصح بإعادة تحميل الصفحة.`
                    : 'لا توجد آيات محلية إضافية للتحقق منها بعد.'}
              </p>
              {integrity.pagesCount !== undefined && integrity.expectedPagesCount !== undefined && (
                <p className="text-ink-muted">
                  التخزين المحلي الحالي:{' '}
                  {formatMushafNumber(integrity.surahsCount ?? 0, useArabicIndic)} سورة ·{' '}
                  {formatMushafNumber(integrity.pagesCount, useArabicIndic)} من{' '}
                  {formatMushafNumber(integrity.expectedPagesCount, useArabicIndic)} صفحة ·{' '}
                  {formatMushafNumber(integrity.totalAyahsChecked, useArabicIndic)} من{' '}
                  {formatMushafNumber(integrity.expectedTotalAyahs ?? TOTAL_EXPECTED_AYAHS, useArabicIndic)} آية.
                </p>
              )}
              {integrity.incompleteSurahs && integrity.incompleteSurahs.length > 0 && (
                <p className="text-accent">
                  سور مخزّنة جزئياً (سيُستكمل تحميلها تلقائياً عند فتحها متصلاً):{' '}
                  {integrity.incompleteSurahs
                    .slice(0, 6)
                    .map((s) => `${s.surah} (${s.cached}/${s.expected})`)
                    .join('، ')}
                  {integrity.incompleteSurahs.length > 6 ? '...' : ''}
                </p>
              )}
              {integrity.digestSha256 && (
                <p className="text-[11px] text-ink-muted space-y-0.5">
                  <span className="block">البصمة الرقمية المرجعية:</span>
                  <span
                    dir="ltr"
                    className="bidi-ltr font-mono-tabular break-all block text-left opacity-80"
                  >
                    {integrity.digestSha256}
                  </span>
                </p>
              )}
            </>
          )}
        </div>
      )}

      {/* Privacy Promise */}
      <div className="p-5 rounded-lg bg-sheet border border-hairline space-y-2.5">
        <p className="inline-flex items-center gap-2 text-sm font-medium text-ink">
          <Lock size={15} strokeWidth={1.5} className="text-accent" />
          <span>ميثاق الخصوصية</span>
        </p>
        <ul className="space-y-1.5 text-xs text-ink-secondary leading-relaxed list-disc list-inside">
          <li>خلوّ تام من الإعلانات أو أدوات التتبع والتحليلات التجارية.</li>
          <li>لا تُباع بياناتك ولا تُغادر جهازك أبداً؛ كل الفواصل والتأمّلات محفوظة محلياً.</li>
          <li>
            الأذونات المستخدمة: <strong className="text-ink font-medium">لا شيء افتراضياً</strong> (إشعار التذكير اختياري وبموافقتك فقط).
          </li>
        </ul>
      </div>

      {/* Documented Quran Editions */}
      <div className="space-y-2">
        <h3 className="text-sm font-medium text-ink">مصادر النص القرآني والروايات</h3>
        <ul className="divide-y divide-[var(--midad-hairline)] bg-sheet border border-hairline rounded-lg px-4">
          {[...editions]
            .sort((a, b) => Number(b.isDefault) - Number(a.isDefault))
            .map((ed) => (
              <li key={ed.id} className="py-3 flex items-baseline justify-between gap-4 text-xs">
                <div>
                  <span className="text-ink font-medium">{ed.nameAr}</span>
                  <span className="block text-ink-muted mt-0.5">{ed.source.labelAr}</span>
                </div>
                <span className={`shrink-0 ${ed.isDefault ? 'text-accent font-medium' : 'text-ink-muted'}`}>
                  {ed.isDefault ? 'مفعّلة محلياً' : 'مُهيّأة'}
                </span>
              </li>
            ))}
        </ul>
      </div>

      {/* Documented Tafsir & Translation Sources */}
      <div className="space-y-2">
        <h3 className="text-sm font-medium text-ink">مصادر التفسير والترجمة</h3>
        <ul className="divide-y divide-[var(--midad-hairline)] bg-sheet border border-hairline rounded-lg px-4">
          {tafsirSources.map((src) => (
            <li
              key={src.id}
              className="py-3 text-xs flex flex-col sm:flex-row sm:items-baseline justify-between gap-1"
            >
              <span className="text-ink font-medium">{src.nameAr}</span>
              <span className="text-ink-muted">{src.authorAr}</span>
            </li>
          ))}
        </ul>
      </div>

      {/* Quiet, Refined Developer Attribution Card */}
      <footer className="p-6 rounded-lg bg-sheet border border-hairline text-center space-y-2.5">
        <RubElHizbIcon size={18} className="mx-auto text-ornament opacity-85" />
        <p className="font-editorial text-lg text-ink">
          مِداد — مساحة هادئة لتدبر كتاب الله
        </p>
        <p className="text-xs text-ink-secondary pt-1">
          التصميم والتطوير:{' '}
          <span className="font-medium text-ink">عمر سامح السعيد</span>{' '}
          <span dir="ltr" className="bidi-ltr text-ink-muted">
            (omar sameh)
          </span>
        </p>
        <p className="text-xs">
          <a
            href="https://www.instagram.com/omar_samehh._/"
            target="_blank"
            rel="noopener noreferrer"
            className="bidi-ltr inline-block font-mono-tabular text-accent hover:underline"
          >
            https://www.instagram.com/omar_samehh._/
          </a>
        </p>
        {onOpenFeedback && (
          <div className="pt-3 border-t border-hairline flex justify-center">
            <button
              type="button"
              onClick={onOpenFeedback}
              className="inline-flex items-center gap-2 min-h-[44px] px-4 rounded-lg border border-hairline-strong bg-canvas text-xs font-medium text-ink hover:border-[var(--midad-accent)] hover:text-accent transition-colors cursor-pointer"
            >
              <MessageSquare size={14} strokeWidth={1.5} />
              <span>صندوق الشكاوى والاقتراحات</span>
            </button>
          </div>
        )}
      </footer>
    </section>
  );
};
