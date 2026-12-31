import React, {useCallback, useEffect, useState} from 'react';
import {AlertCircle, Check, Loader2, ShieldAlert, X} from 'lucide-react';
import {SubPageHeader} from '../../components/layout/SubPageHeader';
import {useAuth} from '../account';
import {getHonorificAr} from '../../data/deceasedDuas';
import {
  approveSadaqahSubmission,
  fetchPendingSadaqahSubmissions,
  rejectSadaqahSubmission,
  type SadaqahSubmissionRecord,
} from './services/sadaqahService';
import {SADAQAH_REVIEW_NOTE_MAX} from './utils/sadaqahValidation';

interface SadaqahReviewPageProps {
  onBack: () => void;
  onGoHome: () => void;
  onToast?: (msg: string) => void;
}

/**
 * Admin-only moderation queue gated strictly by Firebase ID token custom claim `admin == true`.
 * Zero client passwords, zero links leaked inside navigation chrome.
 */
export const SadaqahReviewPage: React.FC<SadaqahReviewPageProps> = ({
  onBack,
  onGoHome,
  onToast,
}) => {
  const {authReady, user} = useAuth();
  const [checkingAdmin, setCheckingAdmin] = useState(true);
  const [isAdmin, setIsAdmin] = useState(false);
  const [pending, setPending] = useState<SadaqahSubmissionRecord[]>([]);
  const [loadingList, setLoadingList] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadQueue = useCallback(async () => {
    setLoadingList(true);
    setErrorMsg(null);
    try {
      const list = await fetchPendingSadaqahSubmissions();
      setPending(list);
    } catch {
      setErrorMsg('تعذّر تحميل الطلبات المعلّقة حالياً.');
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
    void user
      .getIdTokenResult()
      .then((res) => {
        if (cancelled) return;
        const ok = res.claims.admin === true;
        setIsAdmin(ok);
        setCheckingAdmin(false);
        if (ok) void loadQueue();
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
  }, [authReady, user, loadQueue]);

  const handleApprove = async (item: SadaqahSubmissionRecord) => {
    if (busyId) return;
    setBusyId(item.id);
    setErrorMsg(null);
    try {
      await approveSadaqahSubmission(item, notes[item.id] ?? '');
      setPending((prev) => prev.filter((p) => p.id !== item.id));
      onToast?.(`تمت الموافقة ونشر بطاقة «${item.deceasedName}»`);
    } catch {
      setErrorMsg('تعذّر الموافقة على الطلب؛ تحقق من صلاحيات الحساب.');
    } finally {
      setBusyId(null);
    }
  };

  const handleReject = async (item: SadaqahSubmissionRecord) => {
    if (busyId) return;
    setBusyId(item.id);
    setErrorMsg(null);
    try {
      await rejectSadaqahSubmission(item.id, notes[item.id] ?? '');
      setPending((prev) => prev.filter((p) => p.id !== item.id));
      onToast?.(`تم رفض طلب «${item.deceasedName}»`);
    } catch {
      setErrorMsg('تعذّر تحديث حالة الطلب.');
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
              هذه الصفحة مخصّصة لإدارة المراجعة فقط بصلاحية موثّقة من الخادم.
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
        subtitle="الطلبات المعلّقة للمراجعة قبل نشر البطاقة العامة بدون بيانات المرسِل."
        onBack={onBack}
      />

      {errorMsg && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-xl border border-[#E07A5F]/45 bg-[#E07A5F]/10 px-4 py-3 text-sm text-[#E07A5F]"
        >
          <AlertCircle size={16} strokeWidth={1.5} />
          <span>{errorMsg}</span>
        </div>
      )}

      {loadingList ? (
        <div className="h-44 rounded-2xl border border-hairline bg-sheet animate-pulse" />
      ) : pending.length === 0 ? (
        <div className="rounded-2xl border border-hairline bg-sheet p-10 text-center space-y-2">
          <p className="font-editorial text-2xl font-bold text-ink">لا توجد طلبات قيد المراجعة</p>
          <p className="text-sm text-ink-muted">جميع الطلبات الحالية تمت مراجعتها.</p>
        </div>
      ) : (
        <ul className="space-y-4">
          {pending.map((item) => {
            const isBusy = busyId === item.id;
            return (
              <li
                key={item.id}
                className="rounded-2xl border border-hairline bg-sheet p-5 space-y-4"
              >
                <div className="flex flex-col sm:flex-row gap-4">
                  <img
                    src={item.photoUrl || item.photoDataUrl}
                    alt={item.deceasedName}
                    className="h-28 w-24 rounded-t-[40px] rounded-b-xl border border-[var(--midad-accent)]/35 object-cover object-top shrink-0"
                  />
                  <div className="min-w-0 flex-1 space-y-2">
                    <div>
                      <h3 className="font-editorial text-xl font-bold text-ink">
                        {item.deceasedName}
                      </h3>
                      <p className="text-xs font-medium text-accent">
                        {getHonorificAr(item.deceasedGender)}
                      </p>
                    </div>
                    {item.shortDua && (
                      <p className="text-sm text-ink-secondary leading-relaxed">{item.shortDua}</p>
                    )}
                    <div className="rounded-lg border border-hairline bg-canvas/60 px-3 py-2 text-xs text-ink-muted space-y-0.5">
                      <p>المرسل: {item.submittedByName}</p>
                      <p dir="ltr" className="bidi-ltr text-right font-mono-tabular">
                        {item.submittedByEmail}
                      </p>
                    </div>
                  </div>
                </div>

                <input
                  type="text"
                  maxLength={SADAQAH_REVIEW_NOTE_MAX}
                  value={notes[item.id] ?? ''}
                  onChange={(e) =>
                    setNotes((prev) => ({...prev, [item.id]: e.target.value}))
                  }
                  placeholder="ملاحظة اختيارية للمرسِل (مثلاً سبب الرفض)..."
                  className="w-full min-h-[48px] rounded-xl border border-hairline-strong bg-canvas px-4 text-base text-ink placeholder:text-ink-muted/65 focus:border-[var(--midad-accent)] focus:outline-none"
                />

                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void handleApprove(item)}
                    className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-[var(--midad-accent)] px-6 text-sm font-medium text-[var(--midad-on-accent)] disabled:opacity-55 cursor-pointer"
                  >
                    {isBusy ? (
                      <Loader2 size={15} strokeWidth={1.6} className="animate-spin" />
                    ) : (
                      <Check size={15} strokeWidth={1.6} />
                    )}
                    <span>موافقة ونشر</span>
                  </button>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void handleReject(item)}
                    className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-[#E07A5F]/45 bg-[#E07A5F]/10 px-6 text-sm font-medium text-[#E07A5F] disabled:opacity-55 cursor-pointer"
                  >
                    <X size={15} strokeWidth={1.6} />
                    <span>رفض</span>
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
};
export default SadaqahReviewPage;
