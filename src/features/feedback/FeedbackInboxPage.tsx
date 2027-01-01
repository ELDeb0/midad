import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {
  AlertCircle,
  Archive,
  Check,
  CheckCircle2,
  ChevronDown,
  Copy,
  ExternalLink,
  Loader2,
  Mail,
  RefreshCw,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import {SubPageHeader} from '../../components/layout/SubPageHeader';
import {useAuth} from '../account';
import {isSadaqahAdmin} from '../sadaqah/services/sadaqahService';
import {toArabicIndicDigits} from '../../utils/bidi';
import {parseRoute, type ParsedRoute} from '../../router/midadRouter';
import {
  deleteFeedbackDoc,
  fetchFeedbackInbox,
  updateFeedbackStatusAndNote,
  type FeedbackAdminRecord,
  type FeedbackStatus,
} from './services/feedbackService';
import type {FeedbackType} from './utils/feedbackValidation';

interface FeedbackInboxPageProps {
  onBack: () => void;
  onGoHome: () => void;
  onNavigate: (route: ParsedRoute) => void;
  onToast?: (msg: string) => void;
}

const STATUS_FILTERS: ReadonlyArray<{id: 'all' | FeedbackStatus; label: string}> = [
  {id: 'new', label: 'الجديدة'},
  {id: 'in_progress', label: 'قيد المتابعة'},
  {id: 'resolved', label: 'تم الحل'},
  {id: 'all', label: 'الكل'},
];

const TYPE_FILTERS: ReadonlyArray<{id: 'all' | FeedbackType; label: string}> = [
  {id: 'all', label: 'الكل'},
  {id: 'complaint', label: 'شكوى'},
  {id: 'suggestion', label: 'اقتراح'},
  {id: 'bug', label: 'خطأ تقني'},
  {id: 'content_correction', label: 'تصحيح نص أو تفسير'},
];

const TYPE_LABEL_AR: Record<FeedbackType, string> = {
  complaint: 'شكوى',
  suggestion: 'اقتراح',
  bug: 'خطأ تقني',
  content_correction: 'تصحيح نص أو تفسير',
};

const STATUS_LABEL_AR: Record<FeedbackStatus, string> = {
  new: 'جديدة',
  in_progress: 'قيد المتابعة',
  resolved: 'تم الحل',
  archived: 'مؤرشفة',
};

const GENDER_LABEL_AR: Record<FeedbackAdminRecord['senderGender'], string> = {
  male: 'ذكر',
  female: 'أنثى',
  unspecified: 'غير محدّد',
};

function formatDateTimeAr(ms: number): string {
  if (!ms) return '—';
  try {
    return new Intl.DateTimeFormat('ar-EG', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(ms));
  } catch {
    return '—';
  }
}

/**
 * Admin-only Complaints & Suggestions Inbox (`/feedback/inbox`).
 * Uses the exact same `isAdmin()` / owner UID authorization as Sadaqah Review (`firestore.rules`).
 * Renders all user strings strictly as plain text (zero HTML injection).
 */
export const FeedbackInboxPage: React.FC<FeedbackInboxPageProps> = ({
  onBack,
  onGoHome,
  onNavigate,
  onToast,
}) => {
  const {authReady, user} = useAuth();
  const [checkingAdmin, setCheckingAdmin] = useState(true);
  const [isAdmin, setIsAdmin] = useState(false);

  const [allItems, setAllItems] = useState<FeedbackAdminRecord[]>([]);
  const [loadingList, setLoadingList] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<'all' | FeedbackStatus>('new');
  const [typeFilter, setTypeFilter] = useState<'all' | FeedbackType>('all');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [expandedNotes, setExpandedNotes] = useState<Record<string, boolean>>({});
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  const [deleteTarget, setDeleteTarget] = useState<FeedbackAdminRecord | null>(null);

  const loadInbox = useCallback(async () => {
    setLoadingList(true);
    setErrorMsg(null);
    try {
      const list = await fetchFeedbackInbox();
      setAllItems(list);
      setNoteDrafts((prev) => {
        const next = {...prev};
        for (const item of list) {
          if (next[item.id] === undefined) {
            next[item.id] = item.adminNote;
          }
        }
        return next;
      });
    } catch {
      setErrorMsg('تعذّر تحميل الرسائل الواردة حالياً — تحقّق من الاتصال وصلاحيات الحساب.');
    } finally {
      setLoadingList(false);
    }
  }, []);

  useEffect(() => {
    if (!authReady) return;
    if (!user) {
      setIsAdmin(false);
      setCheckingAdmin(false);
      return;
    }

    let cancelled = false;
    setCheckingAdmin(true);
    void isSadaqahAdmin(user)
      .then((ok) => {
        if (cancelled) return;
        setIsAdmin(ok);
        setCheckingAdmin(false);
        if (ok) void loadInbox();
      })
      .catch(() => {
        if (!cancelled) {
          setIsAdmin(false);
          setCheckingAdmin(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [authReady, user, loadInbox]);

  useEffect(() => {
    if (!deleteTarget) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busyId) setDeleteTarget(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [deleteTarget, busyId]);

  const filteredItems = useMemo(() => {
    return allItems.filter((item) => {
      if (statusFilter !== 'all' && item.status !== statusFilter) return false;
      if (typeFilter !== 'all' && item.type !== typeFilter) return false;
      return true;
    });
  }, [allItems, statusFilter, typeFilter]);

  const handleUpdateStatus = async (item: FeedbackAdminRecord, nextStatus: FeedbackStatus) => {
    if (busyId) return;
    setBusyId(item.id);
    setErrorMsg(null);
    const note = noteDrafts[item.id] ?? item.adminNote;
    try {
      await updateFeedbackStatusAndNote(item.id, {status: nextStatus, adminNote: note});
      setAllItems((prev) =>
        prev.map((row) =>
          row.id === item.id ? {...row, status: nextStatus, adminNote: note.trim()} : row
        )
      );
      onToast?.(`تم تحديث الحالة إلى: ${STATUS_LABEL_AR[nextStatus]}`);
    } catch {
      setErrorMsg('تعذّر تحديث حالة الرسالة؛ يرجى المحاولة مجدداً.');
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveNote = async (item: FeedbackAdminRecord) => {
    if (busyId) return;
    setBusyId(item.id);
    setErrorMsg(null);
    const note = (noteDrafts[item.id] ?? '').trim().slice(0, 500);
    try {
      await updateFeedbackStatusAndNote(item.id, {status: item.status, adminNote: note});
      setAllItems((prev) =>
        prev.map((row) => (row.id === item.id ? {...row, adminNote: note} : row))
      );
      onToast?.('تم حفظ ملاحظة الإدارة');
    } catch {
      setErrorMsg('تعذّر حفظ الملاحظة؛ يرجى المحاولة مجدداً.');
    } finally {
      setBusyId(null);
    }
  };

  const handleCopyEmail = async (email: string) => {
    if (!email) return;
    try {
      await navigator.clipboard.writeText(email);
      onToast?.('تم نسخ البريد الإلكتروني');
    } catch {
      onToast?.('تعذّر نسخ البريد الإلكتروني');
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || busyId) return;
    const target = deleteTarget;
    setBusyId(target.id);
    setErrorMsg(null);
    try {
      await deleteFeedbackDoc(target.id);
      setAllItems((prev) => prev.filter((row) => row.id !== target.id));
      setDeleteTarget(null);
      onToast?.('تم حذف الرسالة نهائياً');
    } catch {
      setErrorMsg('تعذّر حذف الرسالة؛ يرجى المحاولة مجدداً.');
    } finally {
      setBusyId(null);
    }
  };

  const handleOpenContextRef = (refPath: string) => {
    if (!refPath || !refPath.startsWith('/') || refPath.startsWith('//')) return;
    const qIdx = refPath.indexOf('?');
    const path = qIdx >= 0 ? refPath.slice(0, qIdx) : refPath;
    const search = qIdx >= 0 ? refPath.slice(qIdx) : '';
    onNavigate(parseRoute(path, search));
  };

  if (!authReady || checkingAdmin) {
    return (
      <div dir="rtl" className="max-w-3xl mx-auto px-4 sm:px-6 pb-bottom-stack space-y-6">
        <SubPageHeader title="الشكاوى والاقتراحات الواردة" onBack={onBack} />
        <div className="h-52 rounded-2xl border border-hairline bg-sheet animate-pulse" />
      </div>
    );
  }

  if (!user || !isAdmin) {
    return (
      <div dir="rtl" className="max-w-xl mx-auto px-4 sm:px-6 pb-bottom-stack space-y-6">
        <SubPageHeader title="الصفحة غير متاحة" onBack={onBack} />
        <section className="rounded-2xl border border-hairline bg-sheet p-8 text-center space-y-5">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-hairline-strong bg-canvas text-ink-muted">
            <ShieldAlert size={22} strokeWidth={1.45} />
          </div>
          <div className="space-y-2">
            <h2 className="font-editorial text-2xl font-bold text-ink">
              غير مصرح بالوصول إلى هذه الصفحة
            </h2>
            <p className="text-sm text-ink-secondary leading-relaxed">
              هذا الصندوق مخصّص لإدارة مِداد فقط بصلاحية موثّقة من قاعدة البيانات.
            </p>
          </div>
          <button
            type="button"
            onClick={onGoHome}
            className="inline-flex min-h-[48px] items-center justify-center rounded-xl bg-[var(--midad-accent)] px-7 text-sm font-medium text-[var(--midad-on-accent)] cursor-pointer"
          >
            العودة إلى الرئيسية
          </button>
        </section>
      </div>
    );
  }

  return (
    <div dir="rtl" className="max-w-4xl mx-auto px-4 sm:px-6 md:px-10 pb-bottom-stack space-y-6">
      <SubPageHeader
        title="الشكاوى والاقتراحات الواردة"
        subtitle="مراجعة رسائل المستخدمين الموثّقة ومتابعة حلّها — لا تظهر هذه البيانات إلا لإدارة مِداد."
        onBack={onBack}
      />

      {/* Unified 1-tap Admin Switcher */}
      <nav
        aria-label="أقسام إدارة مِداد"
        className="grid grid-cols-2 gap-1.5 rounded-xl border border-hairline bg-sheet p-1.5 sm:inline-flex"
      >
        <button
          type="button"
          onClick={() => onNavigate({view: 'sadaqahReview'})}
          className="min-h-[48px] px-4 rounded-lg text-xs sm:text-sm font-medium border border-transparent text-ink-secondary hover:text-ink transition-colors cursor-pointer"
        >
          طلبات الصدقة
        </button>
        <button
          type="button"
          aria-current="page"
          className="min-h-[48px] px-4 rounded-lg text-xs sm:text-sm font-medium border border-[var(--midad-accent)] bg-accent-soft text-accent cursor-default"
        >
          الشكاوى والاقتراحات
        </button>
      </nav>

      {/* Status filter pills + Refresh */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="تصفية الرسائل حسب الحالة"
          className="grid grid-cols-4 gap-1.5 rounded-xl border border-hairline bg-sheet p-1.5 sm:inline-flex"
        >
          {STATUS_FILTERS.map((tab) => {
            const selected = statusFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => setStatusFilter(tab.id)}
                className={`min-h-[48px] px-3 sm:px-4 rounded-lg text-xs sm:text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  selected
                    ? 'border border-[var(--midad-accent)] bg-accent-soft text-accent'
                    : 'border border-transparent text-ink-secondary hover:text-ink'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          disabled={loadingList}
          onClick={() => void loadInbox()}
          className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-hairline-strong bg-sheet px-5 text-xs sm:text-sm font-medium text-ink-secondary hover:text-ink cursor-pointer disabled:opacity-60 shrink-0"
        >
          <RefreshCw
            size={15}
            strokeWidth={1.5}
            className={loadingList ? 'animate-spin' : undefined}
          />
          <span>تحديث القائمة</span>
        </button>
      </div>

      {/* Type Filter Chips */}
      <div className="flex flex-wrap gap-2" aria-label="تصفية حسب النوع">
        {TYPE_FILTERS.map((tf) => {
          const active = typeFilter === tf.id;
          return (
            <button
              key={tf.id}
              type="button"
              aria-pressed={active}
              onClick={() => setTypeFilter(tf.id)}
              className={`min-h-[44px] px-3.5 rounded-xl border text-xs font-medium transition-colors cursor-pointer ${
                active
                  ? 'border-[var(--midad-accent)] bg-accent-soft text-accent'
                  : 'border-hairline bg-sheet text-ink-secondary hover:text-ink'
              }`}
            >
              {tf.label}
            </button>
          );
        })}
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-xl border border-[#E07A5F]/45 bg-[#E07A5F]/10 px-4 py-3 text-sm text-[#E07A5F]"
        >
          <AlertCircle size={16} strokeWidth={1.5} className="shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {loadingList ? (
        <div className="space-y-4">
          <div className="h-44 rounded-2xl border border-hairline bg-sheet animate-pulse" />
          <div className="h-44 rounded-2xl border border-hairline bg-sheet animate-pulse" />
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="rounded-2xl border border-hairline bg-sheet p-10 text-center space-y-2">
          <p className="font-editorial text-2xl font-bold text-ink">لا توجد رسائل مطابقة</p>
          <p className="text-sm text-ink-muted">
            جرّب تغيير حالة التصفية أو النوع بالأعلى، أو حدّث القائمة لاحقاً.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          <p className="text-xs text-ink-muted px-1">
            العدد المعروض: {toArabicIndicDigits(filteredItems.length)}
          </p>
          <ul className="space-y-4">
            {filteredItems.map((item) => {
              const isBusy = busyId === item.id;
              const noteOpen = Boolean(expandedNotes[item.id] || item.adminNote);
              const draft = noteDrafts[item.id] ?? item.adminNote;
              const mailtoHref = `mailto:${encodeURIComponent(item.contactEmail)}?subject=${encodeURIComponent(`رد مِداد: ${item.subject}`)}`;

              return (
                <li
                  key={item.id}
                  className="rounded-2xl border border-hairline bg-sheet p-4 sm:p-6 space-y-4"
                >
                  {/* Top Header */}
                  <div className="flex flex-wrap items-start justify-between gap-2.5">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-[11px]">
                        <span className="rounded-md border border-[var(--midad-accent)]/40 bg-accent-soft px-2 py-0.5 text-accent font-medium">
                          {TYPE_LABEL_AR[item.type]}
                        </span>
                        <span className="rounded-md border border-hairline bg-canvas px-2 py-0.5 text-ink-secondary">
                          {STATUS_LABEL_AR[item.status]}
                        </span>
                        <span className="text-ink-muted">
                          {formatDateTimeAr(item.createdAtMs)}
                        </span>
                      </div>
                      <h3 className="text-base sm:text-lg font-medium text-ink break-words">
                        {item.subject}
                      </h3>
                    </div>
                  </div>

                  {/* Plain-text message body */}
                  <p className="text-sm text-ink-secondary leading-relaxed whitespace-pre-wrap break-words rounded-xl border border-hairline bg-canvas/70 px-4 py-3.5">
                    {item.message}
                  </p>

                  {/* Sender Info Strip */}
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-ink-muted border-b border-hairline pb-3">
                    <span>
                      المُرسِل: <strong className="font-medium text-ink">{item.senderName}</strong>
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span>البريد:</span>
                      <span dir="ltr" className="bidi-ltr font-mono-tabular text-ink">
                        {item.contactEmail}
                      </span>
                    </span>
                    <span>الجنس: {GENDER_LABEL_AR[item.senderGender]}</span>
                    <span className="inline-flex items-center gap-1 text-accent">
                      <CheckCircle2 size={13} strokeWidth={1.5} />
                      <span>{item.emailVerified ? 'بريد موثّق' : 'بريد غير موثّق'}</span>
                    </span>
                    <span dir="ltr" className="bidi-ltr tabular-nums">
                      v{item.appVersion}
                    </span>
                    {item.contextRef && (
                      <button
                        type="button"
                        onClick={() => handleOpenContextRef(item.contextRef)}
                        className="inline-flex items-center gap-1 text-accent hover:underline cursor-pointer"
                      >
                        <ExternalLink size={12} strokeWidth={1.5} />
                        <span dir="ltr" className="bidi-ltr">
                          {item.contextRef}
                        </span>
                      </button>
                    )}
                  </div>

                  {/* Actions Row */}
                  <div className="flex flex-wrap items-center gap-2">
                    {item.status !== 'in_progress' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleUpdateStatus(item, 'in_progress')}
                        className="min-h-[44px] px-3.5 rounded-xl border border-[var(--midad-accent)]/50 bg-accent-soft text-xs font-medium text-accent cursor-pointer disabled:opacity-50"
                      >
                        قيد المتابعة
                      </button>
                    )}
                    {item.status !== 'resolved' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleUpdateStatus(item, 'resolved')}
                        className="inline-flex min-h-[44px] items-center gap-1.5 px-3.5 rounded-xl border border-[#5DA396]/50 bg-[#5DA396]/10 text-xs font-medium text-[#5DA396] cursor-pointer disabled:opacity-50"
                      >
                        <Check size={14} strokeWidth={1.6} />
                        <span>تم الحل</span>
                      </button>
                    )}
                    {item.status !== 'archived' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleUpdateStatus(item, 'archived')}
                        className="inline-flex min-h-[44px] items-center gap-1.5 px-3.5 rounded-xl border border-hairline-strong bg-canvas text-xs text-ink-secondary hover:text-ink cursor-pointer disabled:opacity-50"
                      >
                        <Archive size={14} strokeWidth={1.5} />
                        <span>أرشفة</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => void handleCopyEmail(item.contactEmail)}
                      className="inline-flex min-h-[44px] items-center gap-1.5 px-3.5 rounded-xl border border-hairline bg-canvas text-xs text-ink-secondary hover:text-ink cursor-pointer"
                    >
                      <Copy size={13} strokeWidth={1.5} />
                      <span>نسخ الإيميل</span>
                    </button>

                    <a
                      href={mailtoHref}
                      className="inline-flex min-h-[44px] items-center gap-1.5 px-3.5 rounded-xl border border-hairline bg-canvas text-xs text-ink-secondary hover:text-ink"
                    >
                      <Mail size={13} strokeWidth={1.5} />
                      <span>رد عبر البريد</span>
                    </a>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => setDeleteTarget(item)}
                      className="inline-flex min-h-[44px] items-center gap-1.5 px-3.5 rounded-xl border border-[#E07A5F]/45 bg-[#E07A5F]/10 text-xs text-[#E07A5F] hover:bg-[#E07A5F]/15 cursor-pointer disabled:opacity-50 mr-auto"
                    >
                      <Trash2 size={13} strokeWidth={1.5} />
                      <span>حذف</span>
                    </button>
                  </div>

                  {/* Collapsible Internal Admin Note */}
                  <div className="pt-1">
                    <button
                      type="button"
                      aria-expanded={noteOpen}
                      onClick={() =>
                        setExpandedNotes((prev) => ({...prev, [item.id]: !noteOpen}))
                      }
                      className="inline-flex min-h-[40px] items-center gap-1.5 text-xs text-ink-muted hover:text-accent cursor-pointer"
                    >
                      <span>ملاحظة الإدارة</span>
                      <ChevronDown
                        size={14}
                        strokeWidth={1.5}
                        className={`transition-transform ${noteOpen ? 'rotate-180' : ''}`}
                      />
                    </button>
                    {noteOpen && (
                      <div className="mt-2 space-y-2">
                        <textarea
                          rows={2}
                          maxLength={500}
                          value={draft}
                          onChange={(e) =>
                            setNoteDrafts((prev) => ({...prev, [item.id]: e.target.value}))
                          }
                          placeholder="ملاحظة داخلية خاصة بالإدارة..."
                          className="w-full rounded-xl border border-hairline-strong bg-canvas px-3.5 py-2.5 text-base text-ink placeholder:text-ink-muted/60 focus:border-[var(--midad-accent)] focus:outline-none"
                        />
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleSaveNote(item)}
                          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[var(--midad-accent)]/55 bg-accent-soft px-4 text-xs font-medium text-accent cursor-pointer disabled:opacity-50"
                        >
                          {isBusy && <Loader2 size={13} className="animate-spin" />}
                          <span>حفظ الملاحظة</span>
                        </button>
                      </div>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {/* Custom Theme-Matched Delete Confirmation Modal */}
      {deleteTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="تأكيد حذف الرسالة"
          className="fixed inset-0 z-layer-sheet flex items-end sm:items-center justify-center p-0 sm:p-6"
        >
          <div
            onClick={() => {
              if (!busyId) setDeleteTarget(null);
            }}
            className="absolute inset-0 bg-black/55"
          />
          <div className="relative z-10 w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl border border-hairline bg-sheet p-5 sm:p-6 space-y-5 safe-pb">
            <div className="space-y-2">
              <h2 className="font-editorial text-xl font-bold text-ink">حذف الرسالة نهائياً</h2>
              <p className="text-sm text-ink-secondary leading-relaxed">
                هل أنت متأكد من حذف رسالة «{deleteTarget.subject}» نهائياً؟ لا يمكن التراجع عن هذا الإجراء.
              </p>
            </div>
            <div className="flex flex-col-reverse sm:flex-row gap-2.5">
              <button
                type="button"
                disabled={Boolean(busyId)}
                onClick={() => setDeleteTarget(null)}
                className="flex-1 min-h-[48px] rounded-xl border border-hairline-strong bg-canvas px-5 text-sm font-medium text-ink-secondary cursor-pointer"
              >
                تراجع
              </button>
              <button
                type="button"
                disabled={Boolean(busyId)}
                onClick={() => void handleConfirmDelete()}
                className="flex-1 inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-[#E07A5F]/50 bg-[#E07A5F]/15 px-5 text-sm font-medium text-[#E07A5F] disabled:opacity-55 cursor-pointer"
              >
                {busyId === deleteTarget.id ? (
                  <Loader2 size={15} strokeWidth={1.6} className="animate-spin" />
                ) : (
                  <Trash2 size={15} strokeWidth={1.5} />
                )}
                <span>تأكيد الحذف</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default FeedbackInboxPage;
