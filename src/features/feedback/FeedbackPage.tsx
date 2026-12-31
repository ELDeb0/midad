import React, {useEffect, useMemo, useRef, useState} from 'react';
import {
  AlertCircle,
  Check,
  Lock,
  MailCheck,
  MessageSquare,
  Send,
  ShieldCheck,
  User as UserIcon,
  WifiOff,
} from 'lucide-react';
import {MidadLogo} from '../../components/brand/MidadBrand';
import {SubPageHeader} from '../../components/layout/SubPageHeader';
import {getFirebaseRuntime} from '../../config/firebase';
import {useAuth} from '../account';
import {useNetworkStatus} from '../../hooks/useNetworkStatus';
import {formatMushafNumber} from '../../utils';
import {
  FeedbackSubmissionError,
  loadAuthoritativeFeedbackAccount,
  submitFeedbackToFirestore,
  type AuthoritativeAccountSnapshot,
} from './services/feedbackService';
import {
  FEEDBACK_MESSAGE_MAX,
  FEEDBACK_SUBJECT_MAX,
  FEEDBACK_TYPE_OPTIONS,
  checkFillTimeGuard,
  clearFeedbackDraft,
  deriveFeedbackSenderIdentity,
  evaluateRateLimit,
  loadFeedbackDraft,
  readFeedbackRateTimestamps,
  recordFeedbackSubmissionTimestamp,
  sanitizeContextRef,
  saveFeedbackDraft,
  validateFeedbackMessage,
  validateFeedbackSubject,
  type FeedbackType,
} from './utils/feedbackValidation';

export interface FeedbackContextInfo {
  path: string;
  labelAr: string;
}

interface FeedbackPageProps {
  contextInfo: FeedbackContextInfo | null;
  useArabicIndic: boolean;
  onBack: () => void;
  onGoHome: () => void;
  onNavigateToAccount: (tab: 'signin' | 'signup', redirect?: string) => void;
}

export const FeedbackPage: React.FC<FeedbackPageProps> = ({
  contextInfo,
  useArabicIndic,
  onBack,
  onGoHome,
  onNavigateToAccount,
}) => {
  const {authReady, user, profile, isEmailVerified} = useAuth();
  const {isOnline} = useNetworkStatus();

  const initialDraft = useMemo(() => loadFeedbackDraft(), []);
  const mountedAtRef = useRef<number>(Date.now());
  const draftRestoredRef = useRef<boolean>(
    Boolean(
      initialDraft &&
        (initialDraft.subject.trim() || initialDraft.message.trim())
    )
  );

  const [type, setType] = useState<FeedbackType>(
    initialDraft?.type ?? 'suggestion'
  );
  const [subject, setSubject] = useState<string>(initialDraft?.subject ?? '');
  const [message, setMessage] = useState<string>(initialDraft?.message ?? '');
  const [includeContext, setIncludeContext] = useState<boolean>(
    initialDraft?.includeContext ?? Boolean(contextInfo)
  );
  // Anti-spam honeypot field — intentionally hidden from screen readers and keyboard navigation
  const [honeypot, setHoneypot] = useState<string>('');

  const [submitting, setSubmitting] = useState<boolean>(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [offlineNotice, setOfflineNotice] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<{
    subject?: string;
    message?: string;
  }>({});
  const [submittedRefCode, setSubmittedRefCode] = useState<string | null>(null);
  const [authoritativeAccount, setAuthoritativeAccount] =
    useState<AuthoritativeAccountSnapshot | null>(null);

  // Optimistic account snapshot derived from AuthContext while Firestore/ID token claim lookup resolves
  const fallbackIdentity = useMemo(() => {
    if (!user) return null;
    const derived = deriveFeedbackSenderIdentity({
      firestoreDisplayName: profile?.displayName,
      authDisplayName: user.displayName,
      tokenEmail: user.email,
      rawGender: profile ? profile.gender : undefined,
    });
    return {
      userId: user.uid,
      senderName: derived.senderName,
      contactEmail: derived.contactEmail,
      senderGender: derived.senderGender,
      emailVerified: Boolean(isEmailVerified),
      needsProfileName: derived.needsProfileName,
    } satisfies AuthoritativeAccountSnapshot;
  }, [user, profile, isEmailVerified]);

  const accountPreview = authoritativeAccount ?? fallbackIdentity;

  // Reset fill-time baseline cleanly when signed-in user arrives and resolve authoritative claims + profile doc
  useEffect(() => {
    if (!user) {
      setAuthoritativeAccount(null);
      return;
    }

    mountedAtRef.current = Date.now();
    let cancelled = false;
    const runtime = getFirebaseRuntime();

    void loadAuthoritativeFeedbackAccount(user, runtime?.db ?? null).then(
      (snapshot) => {
        if (!cancelled) {
          setAuthoritativeAccount(snapshot);
        }
      }
    );

    return () => {
      cancelled = true;
    };
  }, [user, profile?.displayName, profile?.gender, isEmailVerified]);

  // Clear offline banner automatically once connection returns
  useEffect(() => {
    if (isOnline && offlineNotice) {
      setOfflineNotice(null);
    }
  }, [isOnline, offlineNotice]);

  // Persist in-progress draft locally on unmount / field changes when non-empty (signed-in only)
  useEffect(() => {
    if (!user || submittedRefCode) return;
    if (!subject.trim() && !message.trim()) return;
    const timer = window.setTimeout(() => {
      saveFeedbackDraft({
        type,
        subject,
        message,
        includeContext,
      });
    }, 350);
    return () => window.clearTimeout(timer);
  }, [user, type, subject, message, includeContext, submittedRefCode]);

  const safeContextPath = useMemo(
    () => (contextInfo ? sanitizeContextRef(contextInfo.path) : ''),
    [contextInfo]
  );

  const handleResetForNewMessage = () => {
    mountedAtRef.current = Date.now();
    draftRestoredRef.current = false;
    setSubject('');
    setMessage('');
    setHoneypot('');
    setFieldErrors({});
    setFormError(null);
    setOfflineNotice(null);
    setSubmittedRefCode(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || !user) return;

    setFormError(null);
    setOfflineNotice(null);
    setFieldErrors({});

    // 1. Honeypot trap: bots populating hidden input get silent fake confirmation with zero DB write
    if (honeypot.trim().length > 0) {
      clearFeedbackDraft();
      setSubmittedRefCode('MD-0000');
      return;
    }

    // 2. Minimum fill-time guard (< 2500ms after mount)
    const fillGuard = checkFillTimeGuard(mountedAtRef.current);
    if (!fillGuard.ok) {
      setFormError('يرجى التمهّل لحظة قبل إرسال الرسالة، ثم أعد المحاولة.');
      return;
    }

    // 3. Client-side rate limit (60s cooldown & 5 submissions/hour cap)
    const rate = evaluateRateLimit(readFeedbackRateTimestamps());
    if (!rate.allowed) {
      if (rate.hourlyExceeded) {
        const mins = formatMushafNumber(rate.remainingHourWaitMin, useArabicIndic);
        setFormError(
          `تم بلوغ الحد الأقصى للإرسال خلال الساعة (٥ رسائل). يرجى المحاولة بعد نحو ${mins} دقيقة.`
        );
      } else {
        const secs = formatMushafNumber(rate.remainingCooldownSec, useArabicIndic);
        setFormError(
          `حفاظاً على جودة الصندوق، يرجى الانتظار ${secs} ثانية قبل إرسال رسالة جديدة.`
        );
      }
      return;
    }

    // 4. Strict field validation & sanitization
    const subjectRes = validateFeedbackSubject(subject);
    const messageRes = validateFeedbackMessage(message);

    const nextErrors: {
      subject?: string;
      message?: string;
    } = {};

    if (!subjectRes.valid && subjectRes.errorAr) nextErrors.subject = subjectRes.errorAr;
    if (!messageRes.valid && messageRes.errorAr) nextErrors.message = messageRes.errorAr;

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      return;
    }

    if (accountPreview?.needsProfileName || !accountPreview?.contactEmail) {
      setFormError('يرجى استكمال اسمك في صفحة حسابك قبل إرسال الرسالة.');
      return;
    }

    // 5. Offline check before network call — preserve draft cleanly
    if (!isOnline) {
      saveFeedbackDraft({
        type,
        subject: subjectRes.normalized,
        message: messageRes.normalized,
        includeContext,
      });
      setOfflineNotice(
        'أنت غير متصل بالإنترنت — تم حفظ مسودتك على جهازك لإرسالها عند عودة الاتصال'
      );
      return;
    }

    setSubmitting(true);
    try {
      const result = await submitFeedbackToFirestore({
        type,
        subject: subjectRes.normalized,
        message: messageRes.normalized,
        contextRef: includeContext && safeContextPath ? safeContextPath : '',
      });

      recordFeedbackSubmissionTimestamp();
      clearFeedbackDraft();
      draftRestoredRef.current = false;
      setSubmittedRefCode(result.referenceCode);
    } catch (err) {
      saveFeedbackDraft({
        type,
        subject: subjectRes.normalized,
        message: messageRes.normalized,
        includeContext,
      });

      if (err instanceof FeedbackSubmissionError && err.kind === 'offline') {
        setOfflineNotice(err.message);
      } else if (err instanceof FeedbackSubmissionError) {
        setFormError(err.message);
      } else {
        setFormError(
          'حدث عارض مؤقت أثناء الإرسال. تم حفظ مسودتك ويمكنك المحاولة مجدداً بعد لحظات.'
        );
      }
    } finally {
      setSubmitting(false);
    }
  };

  // 1. Auth hydration skeleton: prevents login-gate flash on refresh for already-signed-in users
  if (!authReady) {
    return (
      <div
        dir="rtl"
        className="max-w-2xl mx-auto px-4 sm:px-6 md:px-10 pb-bottom-stack space-y-6"
      >
        <SubPageHeader title="صندوق الشكاوى والاقتراحات" onBack={onBack} />
        <div
          role="status"
          aria-busy="true"
          aria-label="جارٍ التحقق من حالة الحساب"
          className="rounded-2xl border border-hairline bg-sheet p-7 space-y-5"
        >
          <div className="h-7 w-48 rounded-md bg-canvas/70 border border-hairline animate-pulse" />
          <div className="h-4 w-full max-w-md rounded-md bg-canvas/70 border border-hairline animate-pulse" />
          <div className="h-24 w-full rounded-xl bg-canvas/70 border border-hairline animate-pulse" />
          <div className="h-36 w-full rounded-xl bg-canvas/70 border border-hairline animate-pulse" />
        </div>
      </div>
    );
  }

  // 2. Strict Unauthenticated Gate: form is completely excluded from DOM when signed out
  if (!user) {
    return (
      <div
        dir="rtl"
        className="max-w-2xl mx-auto px-4 sm:px-6 md:px-10 pb-bottom-stack space-y-6"
      >
        <SubPageHeader title="صندوق الشكاوى والاقتراحات" onBack={onBack} />

        <section
          aria-labelledby="feedback-auth-gate-title"
          className="rounded-2xl border border-hairline bg-sheet p-7 sm:p-10 text-center space-y-6"
        >
          <div className="flex flex-col items-center gap-4">
            <MidadLogo size={26} variant="lockup" />
            <div className="flex h-12 w-12 items-center justify-center rounded-full border border-[var(--midad-accent)]/45 bg-accent-soft text-accent">
              <ShieldCheck size={22} strokeWidth={1.45} />
            </div>
          </div>

          <div className="space-y-3 max-w-md mx-auto">
            <h2
              id="feedback-auth-gate-title"
              className="font-editorial text-2xl sm:text-[26px] font-bold text-ink leading-snug"
            >
              تسجيل الدخول مطلوب لإرسال رسالة
            </h2>
            <p className="text-sm text-ink-secondary leading-relaxed">
              لحماية الصندوق من الرسائل العشوائية وللتمكن من الرد عليك عند الحاجة، يُرجى تسجيل الدخول أو إنشاء حساب أولاً. تصفّح المصحف وباقي أدوات مِداد يظل متاحاً للجميع بدون حساب.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3 pt-1">
            <button
              type="button"
              onClick={() => onNavigateToAccount('signin', '/feedback')}
              className="inline-flex items-center justify-center min-h-[48px] px-7 rounded-xl bg-[var(--midad-accent)] text-[var(--midad-on-accent)] text-sm font-medium hover:opacity-90 transition-opacity cursor-pointer"
            >
              تسجيل الدخول
            </button>
            <button
              type="button"
              onClick={() => onNavigateToAccount('signup', '/feedback')}
              className="inline-flex items-center justify-center min-h-[48px] px-6 rounded-xl border border-hairline-strong bg-canvas text-sm font-medium text-ink hover:bg-[var(--midad-hover)] transition-colors cursor-pointer"
            >
              إنشاء حساب جديد
            </button>
          </div>

          <div className="pt-1">
            <button
              type="button"
              onClick={onGoHome}
              className="inline-flex items-center justify-center min-h-[44px] px-4 text-xs sm:text-sm text-ink-muted hover:text-ink transition-colors cursor-pointer"
            >
              العودة إلى الرئيسية
            </button>
          </div>
        </section>
      </div>
    );
  }

  // 3. Confirmation View
  if (submittedRefCode) {
    return (
      <div
        dir="rtl"
        className="max-w-2xl mx-auto px-4 sm:px-6 md:px-10 pb-bottom-stack space-y-6"
      >
        <SubPageHeader title="صندوق الشكاوى والاقتراحات" onBack={onBack} />

        <section
          role="status"
          aria-live="polite"
          className="rounded-2xl border border-hairline bg-sheet p-7 sm:p-10 text-center space-y-6"
        >
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full border border-[var(--midad-accent)]/55 bg-accent-soft text-accent animate-[scaleIn_260ms_cubic-bezier(0.16,1,0.3,1)]">
            <Check size={24} strokeWidth={1.6} />
          </div>

          <div className="space-y-2">
            <h2 className="font-editorial text-2xl sm:text-3xl font-bold text-ink">
              وصلت رسالتك بعون الله
            </h2>
            <p className="text-sm text-ink-secondary leading-relaxed max-w-md mx-auto">
              نشكرك على وقتك وحرصك على تطوير «مِداد». تُراجع كل ملاحظة بعناية وهدوء من قِبل فريق التطبيق.
            </p>
          </div>

          <div className="inline-flex items-center gap-2 border-y border-hairline py-2 px-4 text-xs text-ink-muted">
            <span>المرجع المختصر:</span>
            <span dir="ltr" className="bidi-ltr font-mono-tabular text-ink font-medium">
              #{submittedRefCode}
            </span>
          </div>

          <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={handleResetForNewMessage}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 min-h-[48px] px-6 rounded-xl border border-hairline-strong bg-canvas text-sm font-medium text-ink hover:bg-[var(--midad-hover)] transition-colors cursor-pointer"
            >
              <MessageSquare size={15} strokeWidth={1.5} />
              <span>إرسال رسالة أخرى</span>
            </button>
            <button
              type="button"
              onClick={onGoHome}
              className="w-full sm:w-auto inline-flex items-center justify-center min-h-[48px] px-7 rounded-xl bg-[var(--midad-accent)] text-[var(--midad-on-accent)] text-sm font-medium hover:opacity-90 transition-opacity cursor-pointer"
            >
              العودة للرئيسية
            </button>
          </div>
        </section>
      </div>
    );
  }

  const genderLabelAr =
    accountPreview?.senderGender === 'male'
      ? 'ذكر'
      : accountPreview?.senderGender === 'female'
        ? 'أنثى'
        : null;

  // 4. Signed-in Feedback Form + Authoritative Account Preview Strip
  return (
    <div
      dir="rtl"
      className="max-w-2xl mx-auto px-4 sm:px-6 md:px-10 pb-bottom-stack space-y-6"
    >
      <SubPageHeader
        title="صندوق الشكاوى والاقتراحات"
        subtitle="مساحة هادئة ومباشرة لإرسال ملاحظاتك أو الإبلاغ عن خطأ في النص أو الأداء."
        onBack={onBack}
      />

      {(!isOnline || offlineNotice) && (
        <div
          role="status"
          aria-live="polite"
          className="flex items-start gap-3 rounded-xl border border-[var(--midad-accent)]/45 bg-accent-soft/55 px-4 py-3.5 text-sm text-ink"
        >
          <WifiOff size={18} strokeWidth={1.5} className="text-accent shrink-0 mt-0.5" />
          <p className="leading-relaxed">
            {offlineNotice ??
              'أنت غير متصل بالإنترنت — ستُحفظ مسودتك على جهازك تلقائياً لإرسالها عند عودة الاتصال.'}
          </p>
        </div>
      )}

      {isOnline && draftRestoredRef.current && !offlineNotice && (
        <div
          role="status"
          className="flex items-center justify-between gap-3 rounded-xl border border-hairline bg-sheet px-4 py-3 text-xs text-ink-secondary"
        >
          <span>تم استرجاع مسودتك المحفوظة محلياً لتكمل إرسالها بسهولة.</span>
          <button
            type="button"
            onClick={() => {
              clearFeedbackDraft();
              draftRestoredRef.current = false;
              setSubject('');
              setMessage('');
            }}
            className="text-accent hover:underline shrink-0 min-h-[44px] px-2 cursor-pointer"
          >
            مسح المسودة
          </button>
        </div>
      )}

      <form
        onSubmit={(e) => void handleSubmit(e)}
        noValidate
        className="rounded-2xl border border-hairline bg-sheet p-5 sm:p-7 space-y-6"
      >
        {/* Honeypot anti-bot field — visually & accessibly excluded */}
        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            width: '1px',
            height: '1px',
            padding: 0,
            margin: '-1px',
            overflow: 'hidden',
            clip: 'rect(0, 0, 0, 0)',
            whiteSpace: 'nowrap',
            border: 0,
            pointerEvents: 'none',
          }}
        >
          <label htmlFor="feedback-website-field">Website</label>
          <input
            id="feedback-website-field"
            name="website"
            type="text"
            tabIndex={-1}
            autoComplete="off"
            value={honeypot}
            onChange={(e) => setHoneypot(e.target.value)}
          />
        </div>

        {/* Authoritative Read-Only Account Preview Strip */}
        {accountPreview && (
          <section
            aria-label="بيانات حسابك المرفقة تلقائياً مع الرسالة"
            className="rounded-xl border border-hairline bg-canvas/65 p-4 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-medium text-ink-secondary">
                <UserIcon size={14} strokeWidth={1.45} className="text-accent shrink-0" />
                <span>بيانات حسابك المرفقة تلقائياً مع الرسالة</span>
              </div>
              <button
                type="button"
                onClick={() => onNavigateToAccount('signin')}
                className="text-xs font-medium text-accent hover:underline min-h-[36px] px-1.5 cursor-pointer"
              >
                تعديل البيانات
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-hairline pt-3">
              <div className="min-w-0 space-y-1">
                <p className="text-sm font-medium text-ink truncate">
                  {accountPreview.senderName || 'الاسم غير مكتمل'}
                </p>
                <p
                  dir="ltr"
                  className="bidi-ltr text-right text-xs text-ink-muted font-mono-tabular truncate"
                >
                  {accountPreview.contactEmail}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {genderLabelAr && (
                  <span className="inline-flex items-center rounded-md border border-hairline bg-sheet px-2.5 py-1 text-[11px] font-medium text-ink-secondary">
                    {genderLabelAr}
                  </span>
                )}
                <span
                  className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-[11px] font-medium ${
                    accountPreview.emailVerified
                      ? 'border-[var(--midad-accent)]/45 bg-accent-soft/65 text-accent'
                      : 'border-hairline bg-sheet text-ink-muted'
                  }`}
                >
                  <MailCheck size={12} strokeWidth={1.45} className="shrink-0" />
                  <span>
                    {accountPreview.emailVerified ? 'بريد مُفعّل' : 'بريد غير مُفعّل'}
                  </span>
                </span>
              </div>
            </div>

            {accountPreview.needsProfileName && (
              <p className="text-xs text-[#E07A5F] leading-relaxed">
                يرجى إضافة اسمك في صفحة حسابك قبل إرسال الرسالة ليُرفق بها تلقائياً.
              </p>
            )}
          </section>
        )}

        {/* Message Type Segmented Control */}
        <fieldset className="space-y-2.5">
          <legend className="text-sm font-medium text-ink">نوع الرسالة</legend>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {FEEDBACK_TYPE_OPTIONS.map((opt) => {
              const active = type === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setType(opt.id)}
                  className={`min-h-[48px] px-3 py-2 rounded-lg border text-xs sm:text-[13px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'border-[var(--midad-accent)] bg-accent-soft text-accent'
                      : 'border-hairline bg-canvas/70 text-ink-secondary hover:border-hairline-strong hover:text-ink'
                  }`}
                >
                  {opt.labelAr}
                </button>
              );
            })}
          </div>
        </fieldset>

        {/* Short Subject */}
        <div className="space-y-2">
          <div className="flex items-baseline justify-between gap-2">
            <label htmlFor="feedback-subject" className="text-sm font-medium text-ink">
              عنوان مختصر <span className="text-accent">*</span>
            </label>
            <span className="text-xs font-mono-tabular text-ink-muted">
              {formatMushafNumber(subject.trim().length, useArabicIndic)} /{' '}
              {formatMushafNumber(FEEDBACK_SUBJECT_MAX, useArabicIndic)}
            </span>
          </div>
          <input
            id="feedback-subject"
            type="text"
            required
            maxLength={FEEDBACK_SUBJECT_MAX}
            value={subject}
            onChange={(e) => {
              setSubject(e.target.value);
              if (fieldErrors.subject) {
                setFieldErrors((prev) => ({...prev, subject: undefined}));
              }
            }}
            placeholder="مثال: اقتراح لتحسين عرض التفسير أو تنبيه على خطأ تقني"
            aria-invalid={Boolean(fieldErrors.subject)}
            aria-describedby={fieldErrors.subject ? 'feedback-subject-err' : undefined}
            className="w-full min-h-[48px] rounded-xl border border-hairline-strong bg-canvas px-4 py-2.5 text-base text-ink placeholder:text-ink-muted/65 focus:outline-none focus:border-[var(--midad-accent)]"
          />
          {fieldErrors.subject && (
            <p
              id="feedback-subject-err"
              role="alert"
              className="text-xs text-[#E07A5F] flex items-center gap-1.5"
            >
              <AlertCircle size={13} strokeWidth={1.6} className="shrink-0" />
              <span>{fieldErrors.subject}</span>
            </p>
          )}
        </div>

        {/* Message Details */}
        <div className="space-y-2">
          <div className="flex items-baseline justify-between gap-2">
            <label htmlFor="feedback-message" className="text-sm font-medium text-ink">
              تفاصيل الرسالة <span className="text-accent">*</span>
            </label>
            <span className="text-xs font-mono-tabular text-ink-muted">
              {formatMushafNumber(message.trim().length, useArabicIndic)} /{' '}
              {formatMushafNumber(FEEDBACK_MESSAGE_MAX, useArabicIndic)}
            </span>
          </div>
          <textarea
            id="feedback-message"
            required
            rows={5}
            maxLength={FEEDBACK_MESSAGE_MAX}
            value={message}
            onChange={(e) => {
              setMessage(e.target.value);
              if (fieldErrors.message) {
                setFieldErrors((prev) => ({...prev, message: undefined}));
              }
            }}
            placeholder="اكتب ملاحظتك أو المشكلة التي واجهتها بوضوح، وسنطّلع عليها باهتمام..."
            aria-invalid={Boolean(fieldErrors.message)}
            aria-describedby={fieldErrors.message ? 'feedback-message-err' : undefined}
            className="w-full min-h-[148px] rounded-xl border border-hairline-strong bg-canvas px-4 py-3 text-base leading-relaxed text-ink placeholder:text-ink-muted/65 focus:outline-none focus:border-[var(--midad-accent)] resize-y"
          />
          {fieldErrors.message && (
            <p
              id="feedback-message-err"
              role="alert"
              className="text-xs text-[#E07A5F] flex items-center gap-1.5"
            >
              <AlertCircle size={13} strokeWidth={1.6} className="shrink-0" />
              <span>{fieldErrors.message}</span>
            </p>
          )}
        </div>

        {/* Optional Transparent Opt-in Context Checkbox (only shown when navigated from a specific page/reciter) */}
        {contextInfo && safeContextPath && (
          <label className="flex items-start gap-3 rounded-xl border border-hairline bg-canvas/60 px-4 py-3.5 min-h-[48px] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={includeContext}
              onChange={(e) => setIncludeContext(e.target.checked)}
              className="mt-1 h-4 w-4 accent-[var(--midad-accent)] cursor-pointer shrink-0"
            />
            <span className="text-sm text-ink-secondary leading-relaxed">
              إرفاق سياق الصفحة الحالية (
              <span className="font-medium text-ink">{contextInfo.labelAr}</span>)
            </span>
          </label>
        )}

        {/* Global Form Error Banner */}
        {formError && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-xl border border-[#E07A5F]/45 bg-[#E07A5F]/10 px-4 py-3 text-xs sm:text-sm text-[#E07A5F] leading-relaxed"
          >
            <AlertCircle size={16} strokeWidth={1.6} className="shrink-0 mt-0.5" />
            <span>{formError}</span>
          </div>
        )}

        {/* Privacy Note + Submit Button */}
        <div className="pt-2 border-t border-hairline space-y-4">
          <p className="flex items-start gap-2 text-xs text-ink-muted leading-relaxed">
            <Lock size={14} strokeWidth={1.5} className="text-accent shrink-0 mt-0.5" />
            <span>
              تُحفظ رسالتك وبيانات حسابك الأساسية بشكل خاص لإدارة مِداد فقط ولا تظهر لأي مستخدم آخر.
            </span>
          </p>

          <button
            type="submit"
            disabled={submitting || Boolean(accountPreview?.needsProfileName)}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 min-h-[48px] px-7 rounded-xl bg-[var(--midad-accent)] text-[var(--midad-on-accent)] text-sm font-medium hover:opacity-90 disabled:opacity-55 disabled:cursor-not-allowed transition-opacity cursor-pointer"
          >
            <Send size={15} strokeWidth={1.5} />
            <span>{submitting ? 'جارٍ إرسال الرسالة...' : 'إرسال الرسالة'}</span>
          </button>
        </div>
      </form>
    </div>
  );
};
