import React, {useCallback, useEffect, useState} from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Loader2,
  RefreshCw,
  ShieldAlert,
  Trash2,
  X,
} from 'lucide-react';
import {SubPageHeader} from '../../components/layout/SubPageHeader';
import {useAuth} from '../account';
import {toArabicIndicDigits} from '../../utils/bidi';
import {MemorialCard} from './components/MemorialCard';
import {
  approveSadaqahSubmission,
  fetchSadaqahSubmissionsByStatus,
  isSadaqahAdmin,
  rejectSadaqahSubmission,
  unpublishSadaqahSubmission,
  type SadaqahSubmissionRecord,
  type SadaqahSubmissionStatus,
} from './services/sadaqahService';
import {SADAQAH_REVIEW_NOTE_MAX} from './utils/sadaqahValidation';

import type {ParsedRoute} from '../../router/midadRouter';

interface SadaqahReviewPageProps {
  onBack: () => void;
  onGoHome: () => void;
  onNavigate?: (route: ParsedRoute) => void;
  onToast?: (msg: string) => void;
}

const STATUS_TABS: ReadonlyArray<{id: SadaqahSubmissionStatus; label: string}> = [
  {id: 'pending', label: 'قيد المراجعة'},
  {id: 'approved', label: 'تمت الموافقة'},
  {id: 'rejected', label: 'مرفوضة'},
];

const QUICK_REJECT_REASONS: ReadonlyArray<string> = [
  'صورة غير واضحة',
  'اسم غير مكتمل',
  'محتوى غير مناسب',
];

function formatSubmittedDate(ms: number): string {
  if (!ms) return 'غير محدد';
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
 * Effortless 1-tap owner moderation console gated strictly by `firestore.rules`
 * (`admin == true` custom claim OR configured owner UID). Zero client passwords,
 * zero submitter PII copied into `sadaqah_public`.
 */
export const SadaqahReviewPage: React.FC<SadaqahReviewPageProps> = ({
  onBack,
  onGoHome,
  onNavigate,
  onToast,
}) => {
  const {authReady, user} = useAuth();
  const [checkingAdmin, setCheckingAdmin] = useState(true);
  const [isAdmin, setIsAdmin] = useState(false);

  const [activeTab, setActiveTab] = useState<SadaqahSubmissionStatus>('pending');
  const [items, setItems] = useState<SadaqahSubmissionRecord[]>([]);
  const [loadingList, setLoadingList] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Reject modal state
  const [rejectTarget, setRejectTarget] = useState<SadaqahSubmissionRecord | null>(null);
  const [rejectNote, setRejectNote] = useState('');

  // Unpublish / delete confirmation modal state
  const [unpublishTarget, setUnpublishTarget] = useState<SadaqahSubmissionRecord | null>(null);

  const loadByStatus = useCallback(async (status: SadaqahSubmissionStatus) => {
    setLoadingList(true);
    setErrorMsg(null);
    try {
      const list = await fetchSadaqahSubmissionsByStatus(status);
      setItems(list);
    } catch {
      setErrorMsg('تعذّر تحميل الطلبات حالياً — تحقق من الاتصال وصلاحيات الحساب.');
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
        if (ok) void loadByStatus('pending');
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
  }, [authReady, user, loadByStatus]);

  useEffect(() => {
    if (!rejectTarget && !unpublishTarget) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busyId) {
        setRejectTarget(null);
        setRejectNote('');
        setUnpublishTarget(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [rejectTarget, unpublishTarget, busyId]);

  const handleSelectTab = (status: SadaqahSubmissionStatus) => {
    setActiveTab(status);
    void loadByStatus(status);
  };

  const handleApprove = async (item: SadaqahSubmissionRecord) => {
    if (busyId) return;
    setBusyId(item.id);
    setErrorMsg(null);
    try {
      await approveSadaqahSubmission(item, '');
      setItems((prev) => prev.filter((p) => p.id !== item.id));
      onToast?.('تم نشر البطاقة في الصدقة الجارية');
    } catch {
      setErrorMsg('تعذّر الموافقة على الطلب؛ تحقق من صلاحيات الحساب والاتصال.');
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmReject = async () => {
    if (!rejectTarget || busyId) return;
    const target = rejectTarget;
    setBusyId(target.id);
    setErrorMsg(null);
    try {
      await rejectSadaqahSubmission(target.id, rejectNote);
      setItems((prev) => prev.filter((p) => p.id !== target.id));
      setRejectTarget(null);
      setRejectNote('');
      onToast?.('تم رفض الطلب وإشعار صاحب الطلب بالحالة');
    } catch {
      setErrorMsg('تعذّر رفض الطلب؛ يرجى المحاولة مجدداً.');
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmUnpublish = async () => {
    if (!unpublishTarget || busyId) return;
    const target = unpublishTarget;
    setBusyId(target.id);
    setErrorMsg(null);
    try {
      await unpublishSadaqahSubmission(target.id);
      setItems((prev) => prev.filter((p) => p.id !== target.id));
      setUnpublishTarget(null);
      onToast?.('تم إيقاف نشر البطاقة وحذفها');
    } catch {
      setErrorMsg('تعذّر إيقاف نشر البطاقة؛ يرجى المحاولة مجدداً.');
    } finally {
      setBusyId(null);
    }
  };

  if (!authReady || checkingAdmin) {
    return (
      <div dir="rtl" className="max-w-3xl mx-auto px-4 sm:px-6 pb-bottom-stack space-y-6">
        <SubPageHeader title="مراجعة طلبات الصدقة الجارية" onBack={onBack} />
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
              هذه الصفحة مخصّصة لإدارة المراجعة فقط بصلاحية موثّقة من قاعدة البيانات.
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
        title="مراجعة طلبات الصدقة الجارية"
        subtitle="معاينة البطاقة كما ستظهر للعامة قبل النشر — لا تُنسخ بيانات المُرسِل إلى القائمة العامة مطلقاً."
        onBack={onBack}
      />

      {/* Unified 1-tap Admin Switcher */}
      {onNavigate && (
        <nav
          aria-label="أقسام إدارة مِداد"
          className="grid grid-cols-2 gap-1.5 rounded-xl border border-hairline bg-sheet p-1.5 sm:inline-flex"
        >
          <button
            type="button"
            aria-current="page"
            className="min-h-[48px] px-4 rounded-lg text-xs sm:text-sm font-medium border border-[var(--midad-accent)] bg-accent-soft text-accent cursor-default"
          >
            طلبات الصدقة
          </button>
          <button
            type="button"
            onClick={() => onNavigate({view: 'feedbackInbox'})}
            className="min-h-[48px] px-4 rounded-lg text-xs sm:text-sm font-medium border border-transparent text-ink-secondary hover:text-ink transition-colors cursor-pointer"
          >
            الشكاوى والاقتراحات
          </button>
        </nav>
      )}

      {/* Top segmented status filter + refresh button */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="تصفية الطلبات حسب الحالة"
          className="grid grid-cols-3 gap-1.5 rounded-xl border border-hairline bg-sheet p-1.5 sm:inline-flex"
        >
          {STATUS_TABS.map((tab) => {
            const selected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => handleSelectTab(tab.id)}
                className={`min-h-[48px] px-4 rounded-lg text-xs sm:text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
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
          onClick={() => void loadByStatus(activeTab)}
          className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-hairline-strong bg-sheet px-5 text-xs sm:text-sm font-medium text-ink-secondary hover:text-ink hover:border-[var(--midad-accent)]/50 transition-colors disabled:opacity-60 cursor-pointer shrink-0"
        >
          <RefreshCw
            size={15}
            strokeWidth={1.5}
            className={loadingList ? 'animate-spin' : undefined}
          />
          <span>تحديث القائمة</span>
        </button>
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
          <div className="h-64 rounded-2xl border border-hairline bg-sheet animate-pulse" />
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-2xl border border-hairline bg-sheet p-10 text-center space-y-2">
          <p className="font-editorial text-2xl font-bold text-ink">
            {activeTab === 'pending'
              ? 'لا توجد طلبات قيد المراجعة'
              : activeTab === 'approved'
                ? 'لا توجد بطاقات موافَق عليها حالياً'
                : 'لا توجد طلبات مرفوضة'}
          </p>
          <p className="text-sm text-ink-muted">
            {activeTab === 'pending'
              ? 'جميع الطلبات الحالية تمت مراجعتها بهدوء.'
              : 'استخدم التبويبات بالأعلى للانتقال بين الحالات.'}
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          <p className="text-xs text-ink-muted px-1">
            العدد المعروض: {toArabicIndicDigits(items.length)}
          </p>
          <ul className="space-y-5">
            {items.map((item) => {
              const isBusy = busyId === item.id;
              return (
                <li
                  key={item.id}
                  className="rounded-2xl border border-hairline bg-sheet p-4 sm:p-6 space-y-5"
                >
                  <div className="grid grid-cols-1 md:grid-cols-[minmax(0,280px)_1fr] gap-5 items-start">
                    {/* Exact live MemorialCard preview */}
                    <MemorialCard
                      deceasedName={item.deceasedName}
                      deceasedGender={item.deceasedGender}
                      shortDua={item.shortDua}
                      photoSrc={item.photoUrl || item.photoDataUrl}
                      isPreview={activeTab === 'pending'}
                    />

                    {/* Private review metadata & 1-tap actions */}
                    <div className="flex flex-col justify-between gap-5 min-w-0 h-full">
                      <div className="rounded-xl border border-hairline bg-canvas/70 p-4 space-y-2.5 text-xs sm:text-sm">
                        <p className="text-[11px] font-medium text-ink-muted">
                          بيانات خاصة للمراجعة فقط (لا تُنشر للعامة)
                        </p>
                        <div className="space-y-1.5 text-ink-secondary">
                          <p>
                            <span className="text-ink-muted">مُرسل الطلب: </span>
                            <span className="font-medium text-ink">{item.submittedByName}</span>
                          </p>
                          <p className="flex flex-wrap items-center gap-1.5">
                            <span className="text-ink-muted">البريد: </span>
                            <span dir="ltr" className="bidi-ltr font-mono-tabular text-ink">
                              {item.submittedByEmail}
                            </span>
                          </p>
                          <p>
                            <span className="text-ink-muted">تاريخ الإرسال: </span>
                            <span className="text-ink">
                              {formatSubmittedDate(item.createdAtMs)}
                            </span>
                          </p>
                          <p className="inline-flex items-center gap-1.5 text-accent pt-0.5">
                            <CheckCircle2 size={14} strokeWidth={1.5} className="shrink-0" />
                            <span>
                              {item.consentConfirmed
                                ? 'تم تأكيد الإقرار بإذن الأسرة'
                                : 'بانتظار التحقق من الإقرار'}
                            </span>
                          </p>
                          {item.reviewNote && (
                            <p className="pt-2 border-t border-hairline text-xs text-ink-muted">
                              <span className="font-medium text-ink-secondary">ملاحظة المراجعة: </span>
                              {item.reviewNote}
                            </p>
                          )}
                        </div>
                      </div>

                      {activeTab === 'pending' && (
                        <div className="flex flex-col sm:flex-row gap-2.5">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleApprove(item)}
                            className="flex-1 inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-[var(--midad-accent)] px-6 text-sm font-medium text-[var(--midad-on-accent)] disabled:opacity-55 cursor-pointer"
                          >
                            {isBusy ? (
                              <Loader2 size={16} strokeWidth={1.6} className="animate-spin" />
                            ) : (
                              <Check size={16} strokeWidth={1.6} />
                            )}
                            <span>موافقة ونشر</span>
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => {
                              setRejectTarget(item);
                              setRejectNote('');
                            }}
                            className="sm:w-40 inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-[#E07A5F]/45 bg-[#E07A5F]/10 px-6 text-sm font-medium text-[#E07A5F] hover:bg-[#E07A5F]/15 transition-colors disabled:opacity-55 cursor-pointer"
                          >
                            <X size={16} strokeWidth={1.6} />
                            <span>رفض</span>
                          </button>
                        </div>
                      )}

                      {activeTab === 'approved' && (
                        <div className="flex flex-wrap gap-2.5">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => setUnpublishTarget(item)}
                            className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-[#E07A5F]/45 bg-[#E07A5F]/10 px-6 text-sm font-medium text-[#E07A5F] hover:bg-[#E07A5F]/15 transition-colors disabled:opacity-55 cursor-pointer"
                          >
                            <Trash2 size={15} strokeWidth={1.5} />
                            <span>إيقاف النشر / حذف</span>
                          </button>
                        </div>
                      )}

                      {activeTab === 'rejected' && (
                        <div className="flex flex-wrap gap-2.5">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleApprove(item)}
                            className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-[var(--midad-accent)]/50 bg-accent-soft px-5 text-sm font-medium text-accent hover:opacity-90 transition-opacity disabled:opacity-55 cursor-pointer"
                          >
                            <Check size={15} strokeWidth={1.6} />
                            <span>إعادة قبول ونشر</span>
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {/* Reject Reason Modal */}
      {rejectTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="تأكيد رفض الطلب"
          className="fixed inset-0 z-layer-sheet flex items-end sm:items-center justify-center p-0 sm:p-6"
        >
          <div
            onClick={() => {
              if (!busyId) {
                setRejectTarget(null);
                setRejectNote('');
              }
            }}
            className="absolute inset-0 bg-black/55"
          />
          <div className="relative z-10 w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl border border-hairline bg-sheet p-5 sm:p-6 space-y-5 safe-pb">
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1">
                <h2 className="font-editorial text-xl font-bold text-ink">رفض الطلب</h2>
                <p className="text-xs text-ink-muted leading-relaxed">
                  يمكنك اختيار سبب مختصر أو كتابة ملاحظة هادئة تظهر لصاحب الطلب عند «{rejectTarget.deceasedName}».
                </p>
              </div>
              <button
                type="button"
                aria-label="إغلاق"
                disabled={Boolean(busyId)}
                onClick={() => {
                  setRejectTarget(null);
                  setRejectNote('');
                }}
                className="w-11 h-11 rounded-lg inline-flex items-center justify-center text-ink-muted hover:text-ink cursor-pointer shrink-0"
              >
                <X size={18} strokeWidth={1.5} />
              </button>
            </div>

            <div className="flex flex-wrap gap-2">
              {QUICK_REJECT_REASONS.map((reason) => {
                const active = rejectNote.trim() === reason;
                return (
                  <button
                    key={reason}
                    type="button"
                    onClick={() => setRejectNote(reason)}
                    className={`min-h-[44px] px-3.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                      active
                        ? 'border-[var(--midad-accent)] bg-accent-soft text-accent'
                        : 'border-hairline-strong bg-canvas text-ink-secondary hover:text-ink'
                    }`}
                  >
                    {reason}
                  </button>
                );
              })}
            </div>

            <input
              type="text"
              maxLength={SADAQAH_REVIEW_NOTE_MAX}
              value={rejectNote}
              onChange={(e) => setRejectNote(e.target.value)}
              placeholder="ملاحظة اختيارية لصاحب الطلب..."
              className="w-full min-h-[48px] rounded-xl border border-hairline-strong bg-canvas px-4 text-base text-ink placeholder:text-ink-muted/65 focus:border-[var(--midad-accent)] focus:outline-none"
            />

            <div className="flex flex-col-reverse sm:flex-row gap-2.5">
              <button
                type="button"
                disabled={Boolean(busyId)}
                onClick={() => {
                  setRejectTarget(null);
                  setRejectNote('');
                }}
                className="flex-1 min-h-[48px] rounded-xl border border-hairline-strong bg-canvas px-5 text-sm font-medium text-ink-secondary cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                disabled={Boolean(busyId)}
                onClick={() => void handleConfirmReject()}
                className="flex-1 inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-[#E07A5F]/50 bg-[#E07A5F]/15 px-5 text-sm font-medium text-[#E07A5F] disabled:opacity-55 cursor-pointer"
              >
                {busyId === rejectTarget.id ? (
                  <Loader2 size={15} strokeWidth={1.6} className="animate-spin" />
                ) : (
                  <X size={15} strokeWidth={1.6} />
                )}
                <span>تأكيد الرفض</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Unpublish / Delete Confirmation Modal */}
      {unpublishTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="تأكيد إيقاف نشر البطاقة"
          className="fixed inset-0 z-layer-sheet flex items-end sm:items-center justify-center p-0 sm:p-6"
        >
          <div
            onClick={() => {
              if (!busyId) setUnpublishTarget(null);
            }}
            className="absolute inset-0 bg-black/55"
          />
          <div className="relative z-10 w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl border border-hairline bg-sheet p-5 sm:p-6 space-y-5 safe-pb">
            <div className="space-y-2">
              <h2 className="font-editorial text-xl font-bold text-ink">
                إيقاف النشر وحذف البطاقة
              </h2>
              <p className="text-sm text-ink-secondary leading-relaxed">
                سيتم سحب بطاقة «{unpublishTarget.deceasedName}» من قسم الصدقة الجارية العام وحذف سجل الطلب نهائياً في عملية واحدة.
              </p>
            </div>
            <div className="flex flex-col-reverse sm:flex-row gap-2.5">
              <button
                type="button"
                disabled={Boolean(busyId)}
                onClick={() => setUnpublishTarget(null)}
                className="flex-1 min-h-[48px] rounded-xl border border-hairline-strong bg-canvas px-5 text-sm font-medium text-ink-secondary cursor-pointer"
              >
                تراجع
              </button>
              <button
                type="button"
                disabled={Boolean(busyId)}
                onClick={() => void handleConfirmUnpublish()}
                className="flex-1 inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-[#E07A5F]/50 bg-[#E07A5F]/15 px-5 text-sm font-medium text-[#E07A5F] disabled:opacity-55 cursor-pointer"
              >
                {busyId === unpublishTarget.id ? (
                  <Loader2 size={15} strokeWidth={1.6} className="animate-spin" />
                ) : (
                  <Trash2 size={15} strokeWidth={1.5} />
                )}
                <span>تأكيد الإيقاف والحذف</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
export default SadaqahReviewPage;
