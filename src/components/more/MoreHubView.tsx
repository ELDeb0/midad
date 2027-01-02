import React, {useEffect, useState} from 'react';
import {
  ChevronLeft,
  ClipboardCheck,
  Compass,
  Download,
  HardDrive,
  Headphones,
  HeartHandshake,
  HelpCircle,
  Image,
  List,
  MessageSquare,
  Monitor,
  PenLine,
  Repeat,
  ShieldCheck,
  Type,
  User as UserIcon,
} from 'lucide-react';
import {useAuth} from '../../features/account';
import {fetchFeedbackUnreadCount} from '../../features/feedback/services/feedbackService';
import {
  fetchPendingSadaqahCount,
  isSadaqahAdmin,
} from '../../features/sadaqah/services/sadaqahService';
import type {ParsedRoute} from '../../router/midadRouter';
import {toArabicIndicDigits} from '../../utils/bidi';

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
    heading: 'القرآن والعبادة',
    rows: [
      {
        id: 'index',
        title: 'الفهرس والبحث',
        description: 'السور والأجزاء وصفحات المصحف والبحث السريع في الآيات.',
        Icon: List,
        route: {view: 'index'},
      },
      {
        id: 'khatma',
        title: 'الختمة والورد اليومي',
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
      {
        id: 'ruqyah',
        title: 'الرقية الشرعية وآيات السكينة',
        description: 'الرقية المأثورة من القرآن والسنة وآيات السكينة وآداب الرقية بهدوء.',
        Icon: ShieldCheck,
        route: {view: 'ruqyah'},
      },
      {
        id: 'display',
        title: 'وضع الشاشة الثابتة — للبيت والمسجد',
        description: 'شاشة هادئة دائمة العرض للساعة والمواقيت وعدّاد الإقامة والآيات المفسّرة دون اتصال.',
        Icon: Monitor,
        route: {view: 'display'},
      },
      {
        id: 'sadaqah',
        title: 'الصدقة الجارية ودعاء الميت',
        description: 'أدعية مأثورة للمتوفى وبطاقات الدعاء بالرحمة المراجَعة.',
        Icon: HeartHandshake,
        route: {view: 'sadaqah'},
      },
    ],
  },
  {
    heading: 'الصوتيات والمظهر',
    rows: [
      {
        id: 'reciters',
        title: 'الشيوخ والتلاوات',
        description: 'اختيار القارئ المعتمد (بمن فيهم عبد الرحمن مسعد) ومعاينة الأصوات.',
        Icon: Headphones,
        route: {view: 'reciters'},
      },
      {
        id: 'downloads',
        title: 'مركز التحميلات والأوفلاين',
        description: 'إدارة حزم المصحف والتفسير والصوتيات ومواقيت الصلاة على جهازك.',
        Icon: Download,
        route: {view: 'downloads'},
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
        title: 'النسخ الاحتياطي وإدارة البيانات',
        description: 'تصدير أو استيراد نسخة احتياطية كاملة وإدارة مساحة التطبيق.',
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
      {
        id: 'feedback',
        title: 'صندوق الشكاوى والاقتراحات',
        description:
          'أرسل شكواك أو اقتراحك مباشرة لإدارة مِداد — يتطلب تسجيل الدخول لإرسال رسالة ومتابعتها.',
        Icon: MessageSquare,
        route: {view: 'feedback'},
      },
    ],
  },
];

function formatPendingBadgeAr(count: number): string {
  if (count <= 0) return 'لا طلبات معلّقة';
  if (count === 1) return 'طلب واحد بانتظار المراجعة';
  if (count === 2) return 'طلبان بانتظار المراجعة';
  if (count <= 10) return `${toArabicIndicDigits(count)} طلبات بانتظار المراجعة`;
  return `${toArabicIndicDigits(count)} طلباً بانتظار المراجعة`;
}

function formatUnreadFeedbackBadgeAr(count: number): string {
  if (count <= 0) return 'لا رسائل جديدة';
  if (count === 1) return 'رسالة جديدة واحدة';
  if (count === 2) return 'رسالتان جديدتان';
  if (count <= 10) return `${toArabicIndicDigits(count)} رسائل جديدة`;
  return `${toArabicIndicDigits(count)} رسالة جديدة`;
}

/**
 * Clean grouped iOS/editorial settings-style list for "المزيد"
 * (strictly a single-column readable list with 1-line explanations — NEVER an icon grid).
 */
export const MoreHubView: React.FC<MoreHubViewProps> = ({onNavigate}) => {
  const {user, profile, authReady} = useAuth();
  const [canReviewAdmin, setCanReviewAdmin] = useState(false);
  const [pendingCount, setPendingCount] = useState<number>(0);
  const [unreadFeedbackCount, setUnreadFeedbackCount] = useState<number>(0);

  useEffect(() => {
    if (!authReady || !user) {
      setCanReviewAdmin(false);
      setPendingCount(0);
      setUnreadFeedbackCount(0);
      return;
    }

    let cancelled = false;
    void isSadaqahAdmin(user).then((ok) => {
      if (cancelled) return;
      setCanReviewAdmin(ok);
      if (ok) {
        void Promise.all([
          fetchPendingSadaqahCount(),
          fetchFeedbackUnreadCount(),
        ]).then(([sadaqahCnt, feedbackCnt]) => {
          if (cancelled) return;
          setPendingCount(sadaqahCnt);
          setUnreadFeedbackCount(feedbackCnt);
        });
      }
    });

    return () => {
      cancelled = true;
    };
  }, [authReady, user]);

  const accountRow: MoreRow = {
    id: 'account',
    title: 'الحساب والمزامنة السحابية',
    description: user
      ? `${profile?.displayName || user.displayName || 'حسابك مفعّل'} • مزامنة اختيارية خاصة`
      : 'تسجيل الدخول أو إنشاء حساب اختياري لمزامنة فواصلك وملاحظاتك عبر الأجهزة.',
    Icon: UserIcon,
    route: {view: 'account'},
  };

  const adminRows: readonly MoreRow[] = [
    {
      id: 'sadaqah-review',
      title: 'مراجعة طلبات الصدقة الجارية',
      description: 'معاينة البطاقات الجديدة والموافقة عليها أو رفضها بضغطة واحدة.',
      Icon: ClipboardCheck,
      route: {view: 'sadaqahReview'},
    },
    {
      id: 'feedback-inbox',
      title: 'الشكاوى والاقتراحات الواردة',
      description: 'قراءة رسائل المستخدمين الموثّقة ومتابعة حالتها وإضافة ملاحظات داخلية.',
      Icon: MessageSquare,
      route: {view: 'feedbackInbox'},
    },
  ];

  const allGroups = canReviewAdmin
    ? [
        ...GROUPS,
        {
          heading: 'إدارة مِداد',
          rows: adminRows,
        },
      ]
    : GROUPS;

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

      {allGroups.map((group) => {
        const rows =
          group.heading === 'التطبيق' ? [accountRow, ...group.rows] : group.rows;
        return (
          <section key={group.heading} aria-label={group.heading} className="space-y-2.5">
            <h2 className="text-xs font-medium text-ink-muted px-1 tracking-wide">
              {group.heading}
            </h2>
            <ul className="divide-y divide-[var(--midad-hairline)] bg-sheet border border-hairline rounded-xl overflow-hidden">
              {rows.map(({id, title, description, Icon, route}) => (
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
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-sm font-medium text-ink leading-snug">{title}</p>
                          {id === 'sadaqah-review' && (
                            <span className="inline-flex items-center rounded-md border border-[var(--midad-accent)]/40 bg-accent-soft px-2 py-0.5 text-[11px] font-medium text-accent">
                              {formatPendingBadgeAr(pendingCount)}
                            </span>
                          )}
                          {id === 'feedback-inbox' && (
                            <span className="inline-flex items-center rounded-md border border-[var(--midad-accent)]/40 bg-accent-soft px-2 py-0.5 text-[11px] font-medium text-accent">
                              {formatUnreadFeedbackBadgeAr(unreadFeedbackCount)}
                            </span>
                          )}
                        </div>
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
        );
      })}
    </div>
  );
};
