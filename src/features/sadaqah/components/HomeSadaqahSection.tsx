import React, {useEffect, useState} from 'react';
import {ChevronLeft, HeartHandshake} from 'lucide-react';
import {fairShuffle} from '../../../utils/fairShuffle';
import {
  fetchPublicMemorialPool,
  type SadaqahPublicMemorial,
} from '../services/sadaqahService';
import {MemorialCard} from './MemorialCard';
import {MemorialDuaModal} from './MemorialDuaModal';

interface HomeSadaqahSectionProps {
  onOpenWall: () => void;
  onOpenSubmit: () => void;
  onOpenDuas: () => void;
  onReadQuranPage: () => void;
  onToast?: (msg: string) => void;
}

/**
 * Calm, dignified Sadaqah Jariyah sanctuary preview mounted on Home (`/`).
 * Uses unbiased Fisher-Yates shuffling once per Home visit so every approved
 * memorial gets an equal opportunity to be seen and prayed for.
 */
export const HomeSadaqahSection: React.FC<HomeSadaqahSectionProps> = ({
  onOpenWall,
  onOpenSubmit,
  onOpenDuas,
  onReadQuranPage,
  onToast,
}) => {
  const [sample, setSample] = useState<SadaqahPublicMemorial[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedMemorial, setSelectedMemorial] = useState<SadaqahPublicMemorial | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    void fetchPublicMemorialPool()
      .then((res) => {
        if (!active) return;
        const shuffled = fairShuffle(res.items);
        setSample(shuffled.slice(0, 4));
      })
      .catch(() => {
        if (!active) return;
        // Graceful quiet fallback offline or before memorials exist — never show error banners on Home
        setSample([]);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <section
      aria-labelledby="home-sadaqah-heading"
      className="rounded-2xl border border-hairline bg-sheet/55 p-4 sm:p-5 space-y-4"
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <HeartHandshake size={16} strokeWidth={1.45} className="text-accent shrink-0" />
          <h2
            id="home-sadaqah-heading"
            className="text-sm font-medium text-ink truncate"
          >
            صدقة جارية <span className="text-ink-muted font-normal mx-1">•</span> ادعُ لهم بالرحمة
          </h2>
        </div>

        <button
          type="button"
          onClick={onOpenWall}
          className="inline-flex min-h-[36px] items-center gap-1 rounded-lg px-2 text-xs text-accent hover:bg-accent-soft/60 transition-colors cursor-pointer shrink-0"
        >
          <span>عرض الكل</span>
          <ChevronLeft size={14} strokeWidth={1.5} aria-hidden="true" />
        </button>
      </div>

      {loading ? (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3" aria-busy="true">
          {[0, 1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-48 rounded-2xl border border-hairline bg-sheet animate-pulse"
            />
          ))}
        </div>
      ) : sample.length > 0 ? (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {sample.map((item) => (
            <MemorialCard
              key={item.id}
              compact
              deceasedName={item.deceasedName}
              deceasedGender={item.deceasedGender}
              photoSrc={item.photoUrl || item.photoDataUrl}
              onPray={() => setSelectedMemorial(item)}
            />
          ))}
        </div>
      ) : (
        <div className="rounded-xl border border-hairline bg-canvas/55 px-4 py-5 text-center space-y-2">
          <p className="text-xs sm:text-sm text-ink-secondary leading-relaxed">
            اللهم اغفر للمؤمنين والمؤمنات والمسلمين والمسلمات، الأحياء منهم والأموات.
          </p>
          <p className="text-[11px] text-ink-muted">
            يمكنك قراءة الأدعية المأثورة للميت أو إضافة شخص من عائلتك بعد المراجعة.
          </p>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-hairline text-xs text-ink-muted">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onOpenSubmit}
            className="min-h-[36px] text-ink-secondary hover:text-accent transition-colors cursor-pointer"
          >
            إضافة متوفى
          </button>
          <span aria-hidden="true" className="opacity-45">·</span>
          <button
            type="button"
            onClick={onOpenDuas}
            className="min-h-[36px] text-ink-secondary hover:text-accent transition-colors cursor-pointer"
          >
            أدعية الميت
          </button>
        </div>
        {sample.length > 0 && (
          <span className="text-[11px] text-ink-muted/85">
            ترتيب عشوائي عادل في كل زيارة
          </span>
        )}
      </div>

      <MemorialDuaModal
        memorial={selectedMemorial}
        onClose={() => setSelectedMemorial(null)}
        onReadQuranPage={onReadQuranPage}
        onToast={onToast}
      />
    </section>
  );
};
