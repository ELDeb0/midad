import React from 'react';
import {
  ChevronLeft,
  Compass,
  HardDrive,
  Headphones,
  HelpCircle,
  Image,
  PenLine,
  Repeat,
  ShieldCheck,
  Type,
} from 'lucide-react';
import type {ParsedRoute} from '../../router/midadRouter';

interface MoreHubViewProps {
  onNavigate: (route: ParsedRoute) => void;
}

interface MoreRow {
  id: string;
  title: string;
  description: string;
  Icon: React.FC<{size?: number; strokeWidth?: number; className?: string}>;
  route: ParsedRoute;
}

const GROUPS: readonly {
  heading: string;
  rows: readonly MoreRow[];
}[] = [
  {
    heading: 'العبادة والحفظ',
    rows: [
      {
        id: 'khatma',
        title: 'الختمة المرنة',
        description: 'خطة قراءة يومية هادئة تُعيد توزيع الصفحات بلطف دون ضغط.',
        Icon: Compass,
        route: {view: 'khatma'},
      },
      {
        id: 'hifz',
        title: 'مختبر الحفظ والمتشابهات',
        description: 'مراجعة متباعدة وتكرار وترديد ومقارنة الآيات المتشابهة.',
        Icon: Repeat,
        route: {view: 'hifz'},
      },
      {
        id: 'notes',
        title: 'تأمّلاتي وملاحظاتي',
        description: 'كل خواطرك المرتبطة بالآيات والوسوم محفوظة محلياً.',
        Icon: PenLine,
        route: {view: 'notes'},
      },
    ],
  },
  {
    heading: 'الصوتيات والمظهر',
    rows: [
      {
        id: 'reciters',
        title: 'الشيوخ والتحميلات',
        description: 'اختيار القارئ المعتمد وتنزيل السور والأجزاء للاستماع أوفلاين.',
        Icon: Headphones,
        route: {view: 'reciters'},
      },
      {
        id: 'appearance',
        title: 'الخطوط والمظهر',
        description: 'ثيمات الحبر والورق، أحجام الخطوط، ووضع القراءة المريحة لكبار السن.',
        Icon: Type,
        route: {view: 'settings', settingsSection: 'appearance'},
      },
      {
        id: 'share',
        title: 'كارت مشاركة آية',
        description: 'تصميم بطاقة قرآنية هادئة عالية الدقة للمشاركة أو الحفظ.',
        Icon: Image,
        route: {view: 'share'},
      },
    ],
  },
  {
    heading: 'التطبيق',
    rows: [
      {
        id: 'storage',
        title: 'حالة الأوفلاين والنسخ الاحتياطي',
        description: 'معاينة المساحة المستخدمة، تنظيف الملفات المؤقتة، وتصدير أو استيراد نسخة احتياطية.',
        Icon: HardDrive,
        route: {view: 'settings', settingsSection: 'storage'},
      },
      {
        id: 'sources',
        title: 'المصادر والخصوصية والمطور',
        description: 'مصادر النص القرآني، فحص البصمة الرقمية، ميثاق الخصوصية والتعريف.',
        Icon: ShieldCheck,
        route: {view: 'settings', settingsSection: 'sources'},
      },
      {
        id: 'guide',
        title: 'كيف أستخدم مِداد؟',
        description: 'دليل سريع وهادئ في أسطر معدودة للاستفادة القصوى من المصحف.',
        Icon: HelpCircle,
        route: {view: 'settings', settingsSection: 'guide'},
      },
    ],
  },
];

/**
 * Clean grouped iOS/editorial settings-style list for "المزيد"
 * (strictly a single-column readable list with 1-line explanations — NEVER an icon grid).
 */
export const MoreHubView: React.FC<MoreHubViewProps> = ({onNavigate}) => {
  return (
    <div className="max-w-2xl mx-auto px-4 sm:px-6 md:px-10 pt-8 md:pt-12 pb-bottom-stack space-y-9">
      <header className="space-y-1.5">
        <h1 className="font-editorial text-3xl md:text-4xl font-bold text-ink">
          المزيد
        </h1>
        <p className="text-sm text-ink-muted">
          كل أدوات العبادة والصوتيات والمظهر والإعدادات في قائمة واضحة وهادئة.
        </p>
      </header>

      {GROUPS.map((group) => (
        <section key={group.heading} aria-label={group.heading} className="space-y-2.5">
          <h2 className="text-xs font-medium text-ink-muted px-1 tracking-wide">
            {group.heading}
          </h2>
          <ul className="divide-y divide-[var(--midad-hairline)] bg-sheet border border-hairline rounded-xl overflow-hidden">
            {group.rows.map(({id, title, description, Icon, route}) => (
              <li key={id}>
                <button
                  type="button"
                  onClick={() => onNavigate(route)}
                  className="w-full px-4 py-4 min-h-[68px] flex items-center justify-between gap-4 text-right hover:bg-[var(--midad-hover)] transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <span className="w-9 h-9 rounded-lg bg-accent-soft/60 flex items-center justify-center text-accent shrink-0">
                      <Icon size={17} strokeWidth={1.5} />
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-ink leading-snug">{title}</p>
                      <p className="text-xs text-ink-muted mt-0.5 leading-relaxed line-clamp-2">
                        {description}
                      </p>
                    </div>
                  </div>
                  <ChevronLeft
                    size={16}
                    strokeWidth={1.5}
                    aria-hidden="true"
                    className="text-ink-muted shrink-0"
                  />
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
};
