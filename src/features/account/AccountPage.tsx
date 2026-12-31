import React, {useEffect, useMemo, useRef, useState} from 'react';
import {AnimatePresence, motion} from 'framer-motion';
import {
  Check,
  Cloud,
  CloudOff,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  LogOut,
  MailCheck,
  RefreshCw,
  ShieldCheck,
  Trash2,
  User as UserIcon,
} from 'lucide-react';
import {MidadLogo} from '../../components/brand/MidadBrand';
import {SubPageHeader} from '../../components/layout/SubPageHeader';
import {useAuth} from './context/AuthProvider';
import {
  DeleteAccountModal,
  PrivacyPromiseModal,
  SignOutModal,
} from './components/AccountModals';
import {
  evaluatePassword,
  getCooldownSeconds,
  validateDisplayName,
  validateEmail,
  validatePasswordConfirm,
  type GenderOption,
} from './utils/accountValidation';
import {formatMushafNumber} from '../../utils';
import {sanitizeSafeInternalRedirect} from '../../router/midadRouter';

type AuthTab = 'signin' | 'signup' | 'reset';

interface AccountPageProps {
  useArabicIndic: boolean;
  initialTab?: AuthTab;
  redirectTo?: string;
  onBack: () => void;
  onRedirect?: (path: string) => void;
  onOpenForgotPassword?: (prefillEmail?: string) => void;
  onContinueReading?: () => void;
  onSettingsSynced?: () => void;
}

const STRENGTH_COLORS: Record<string, string> = {
  weak: 'bg-red-500/80',
  fair: 'bg-amber-500/85',
  strong: 'bg-[var(--midad-accent)]',
  excellent: 'bg-emerald-500/85',
};

function formatLastSync(ts: number | null, useArabicIndic: boolean): string {
  if (!ts) return 'لم تُزامَن بعد';
  try {
    const dt = new Date(ts);
    const formatted = dt.toLocaleString(useArabicIndic ? 'ar-EG' : 'ar-EG-u-nu-latn', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
    return formatted;
  } catch {
    return 'محدّثة مؤخراً';
  }
}

export const AccountPage: React.FC<AccountPageProps> = ({
  useArabicIndic,
  initialTab,
  redirectTo,
  onBack,
  onRedirect,
  onOpenForgotPassword,
  onContinueReading,
  onSettingsSynced,
}) => {
  const {
    isConfigured,
    authReady,
    user,
    isEmailVerified,
    profile,
    syncing,
    lastSyncedAt,
    syncMessageAr,
    verificationCooldownSec,
    signIn,
    signUp,
    signOutUser,
    sendPasswordReset,
    resendVerificationEmail,
    refreshVerificationStatus,
    updateUserDisplayName,
    deleteUserAccount,
    syncNow,
    clearSyncMessage,
  } = useAuth();

  const resolveTabFromLocation = (): AuthTab => {
    if (initialTab) return initialTab;
    if (typeof window !== 'undefined') {
      const raw = new URLSearchParams(window.location.search).get('tab')?.toLowerCase();
      if (raw === 'signup') return 'signup';
      if (raw === 'reset') return 'reset';
    }
    return 'signin';
  };

  const [tab, setTab] = useState<AuthTab>(resolveTabFromLocation);

  const safeRedirect = useMemo(() => {
    const raw =
      redirectTo ??
      (typeof window !== 'undefined'
        ? new URLSearchParams(window.location.search).get('redirect')
        : undefined);
    return sanitizeSafeInternalRedirect(raw);
  }, [redirectTo]);

  useEffect(() => {
    if (initialTab) {
      setTab(initialTab);
      return;
    }
    if (typeof window === 'undefined') return;
    const raw = new URLSearchParams(window.location.search).get('tab')?.toLowerCase();
    if (raw === 'signup' || raw === 'reset') setTab(raw);
    else if (raw === 'login' || raw === 'signin') setTab('signin');
  }, [initialTab]);
  const [toastAr, setToastAr] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  // Submission & cooldown state
  const [submitting, setSubmitting] = useState(false);
  const failedAttemptsRef = useRef(0);
  const [cooldownSec, setCooldownSec] = useState(0);

  // Sign-In state
  const [signInEmail, setSignInEmail] = useState('');
  const [signInPassword, setSignInPassword] = useState('');
  const [signInShowPwd, setSignInShowPwd] = useState(false);
  const [rememberDevice, setRememberDevice] = useState(true);
  const [signInError, setSignInError] = useState<string | null>(null);

  // Sign-Up state
  const [fullName, setFullName] = useState('');
  const [signUpEmail, setSignUpEmail] = useState('');
  const [signUpPassword, setSignUpPassword] = useState('');
  const [signUpConfirm, setSignUpConfirm] = useState('');
  const [signUpShowPwd, setSignUpShowPwd] = useState(false);
  const [signUpShowConfirm, setSignUpShowConfirm] = useState(false);
  const [gender, setGender] = useState<GenderOption | null>(null);
  const [consentPrivacy, setConsentPrivacy] = useState(false);
  const [signUpErrors, setSignUpErrors] = useState<Record<string, string>>({});
  const [emailExistsNotice, setEmailExistsNotice] = useState(false);

  // Reset state
  const [resetEmail, setResetEmail] = useState('');
  const [resetNotice, setResetNotice] = useState<string | null>(null);
  const [resetError, setResetError] = useState<string | null>(null);

  // Email verification state
  const [checkingVerification, setCheckingVerification] = useState(false);
  const [resendingVerification, setResendingVerification] = useState(false);
  const [verifyInlineStatus, setVerifyInlineStatus] = useState<{
    tone: 'info' | 'warn';
    text: string;
  } | null>(null);

  // Authenticated profile state
  const [editingName, setEditingName] = useState(false);
  const [nextName, setNextName] = useState('');
  const [editNameError, setEditNameError] = useState<string | null>(null);
  const [signOutOpen, setSignOutOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [privacyOpen, setPrivacyOpen] = useState(false);

  const showToast = (msg: string) => {
    setToastAr(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToastAr(null), 4200);
  };

  useEffect(() => {
    if (syncMessageAr) {
      showToast(syncMessageAr);
      clearSyncMessage();
    }
  }, [syncMessageAr, clearSyncMessage]);

  useEffect(() => {
    if (cooldownSec <= 0) return;
    const id = window.setInterval(() => {
      setCooldownSec((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(id);
  }, [cooldownSec]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  const passwordEval = useMemo(
    () => evaluatePassword(signUpPassword, signUpEmail),
    [signUpPassword, signUpEmail]
  );

  const recordFailure = (forceThrottle = false) => {
    const next = forceThrottle
      ? Math.max(5, failedAttemptsRef.current + 1)
      : failedAttemptsRef.current + 1;
    failedAttemptsRef.current = next;
    const secs = getCooldownSeconds(next);
    if (secs > 0) setCooldownSec(secs);
  };

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || cooldownSec > 0) return;
    setSignInError(null);

    if (!isConfigured) {
      setSignInError(
        'خدمة الحسابات السحابية غير متاحة على هذه النسخة حالياً. يمكنك الاستمرار في القراءة كزائر دون حساب.'
      );
      return;
    }

    const emailRes = validateEmail(signInEmail);
    if (!emailRes.valid) {
      setSignInError(emailRes.errorAr ?? 'يرجى إدخال بريد إلكتروني صحيح.');
      return;
    }
    if (!signInPassword) {
      setSignInError('يرجى إدخال كلمة المرور.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await signIn({
        email: emailRes.normalized,
        password: signInPassword,
        rememberDevice,
      });

      if (!res.ok) {
        recordFailure(res.code === 'auth/too-many-requests');
        setSignInError(res.messageAr ?? 'تعذّر تسجيل الدخول.');
        return;
      }
      failedAttemptsRef.current = 0;
      setSignInPassword('');
      onSettingsSynced?.();
      if (safeRedirect && onRedirect) {
        onRedirect(safeRedirect);
        return;
      }
      if (res.messageAr) showToast(res.messageAr);
    } catch {
      setSignInError('حدث تعذّر غير متوقع؛ يرجى المحاولة مرة أخرى.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || cooldownSec > 0) return;
    setEmailExistsNotice(false);

    if (!isConfigured) {
      setSignUpErrors({
        form: 'خدمة الحسابات السحابية غير متاحة على هذه النسخة حالياً. يمكنك الاستمرار في القراءة كزائر دون حساب.',
      });
      return;
    }

    const errors: Record<string, string> = {};
    const nameRes = validateDisplayName(fullName);
    if (!nameRes.valid && nameRes.errorAr) errors.displayName = nameRes.errorAr;

    const emailRes = validateEmail(signUpEmail);
    if (!emailRes.valid && emailRes.errorAr) errors.email = emailRes.errorAr;

    if (!passwordEval.valid && passwordEval.errorAr) {
      errors.password = passwordEval.errorAr;
    }

    const confirmErr = validatePasswordConfirm(signUpPassword, signUpConfirm);
    if (confirmErr) errors.confirmPassword = confirmErr;

    if (!gender) {
      errors.gender = 'يرجى اختيار الجنس للمتابعة.';
    }

    if (!consentPrivacy) {
      errors.consent = 'يرجى الموافقة على حفظ بيانات القراءة للمزامنة فقط.';
    }

    setSignUpErrors(errors);
    if (Object.keys(errors).length > 0 || !gender) return;

    setSubmitting(true);
    try {
      const res = await signUp({
        displayName: nameRes.normalized,
        email: emailRes.normalized,
        password: signUpPassword,
        gender,
        rememberDevice,
      });

      if (!res.ok) {
        recordFailure(res.code === 'auth/too-many-requests');
        if (res.code === 'auth/email-already-in-use') {
          setEmailExistsNotice(true);
        }
        setSignUpErrors({form: res.messageAr ?? 'تعذّر إنشاء الحساب حالياً.'});
        return;
      }

      failedAttemptsRef.current = 0;
      setSignUpPassword('');
      setSignUpConfirm('');
      onSettingsSynced?.();
      if (safeRedirect && onRedirect) {
        onRedirect(safeRedirect);
        return;
      }
      if (res.messageAr) showToast(res.messageAr);
    } catch {
      setSignUpErrors({form: 'حدث تعذّر غير متوقع؛ يرجى المحاولة مرة أخرى.'});
    } finally {
      setSubmitting(false);
    }
  };

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || cooldownSec > 0) return;
    setResetError(null);
    setResetNotice(null);

    if (!isConfigured) {
      setResetError('خدمة الحسابات السحابية غير متاحة على هذه النسخة حالياً.');
      return;
    }

    const emailRes = validateEmail(resetEmail);
    if (!emailRes.valid) {
      setResetError(emailRes.errorAr ?? 'يرجى إدخال بريد إلكتروني صحيح.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await sendPasswordReset(emailRes.normalized);
      if (!res.ok) {
        setResetError(res.messageAr ?? 'تعذّر إرسال رابط الاستعادة.');
        return;
      }
      if (res.messageAr) setResetNotice(res.messageAr);
    } catch {
      setResetError('حدث تعذّر غير متوقع؛ يرجى المحاولة مرة أخرى.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveName = async (e: React.FormEvent) => {
    e.preventDefault();
    setEditNameError(null);
    const check = validateDisplayName(nextName);
    if (!check.valid) {
      setEditNameError(check.errorAr);
      return;
    }
    setSubmitting(true);
    try {
      const res = await updateUserDisplayName(check.normalized);
      if (!res.ok) {
        setEditNameError(res.messageAr ?? 'تعذّر تحديث الاسم.');
        return;
      }
      setEditingName(false);
      if (res.messageAr) showToast(res.messageAr);
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteConfirm = async (currentPassword: string) => {
    setDeleteError(null);
    setSubmitting(true);
    try {
      const res = await deleteUserAccount(currentPassword);
      if (!res.ok) {
        setDeleteError(res.messageAr ?? 'تعذّر حذف الحساب.');
        return;
      }
      setDeleteOpen(false);
      if (res.messageAr) showToast(res.messageAr);
    } finally {
      setSubmitting(false);
    }
  };

  const handleSignOutConfirm = async (clearLocal: boolean) => {
    setSubmitting(true);
    try {
      await signOutUser(clearLocal);
      setSignOutOpen(false);
    } finally {
      setSubmitting(false);
    }
  };

  const handleCheckVerification = async () => {
    if (checkingVerification) return;
    setVerifyInlineStatus(null);
    setCheckingVerification(true);
    try {
      const res = await refreshVerificationStatus();
      if (res.verified) {
        showToast(res.messageAr);
      } else {
        setVerifyInlineStatus({tone: 'warn', text: res.messageAr});
      }
    } finally {
      setCheckingVerification(false);
    }
  };

  const handleResendVerification = async () => {
    if (resendingVerification || verificationCooldownSec > 0) return;
    setVerifyInlineStatus(null);
    setResendingVerification(true);
    try {
      const res = await resendVerificationEmail();
      if (res.ok) {
        const msg = res.messageAr ?? 'تم إرسال رابط التفعيل إلى بريدك الإلكتروني.';
        setVerifyInlineStatus({tone: 'info', text: msg});
        showToast(msg);
      } else {
        setVerifyInlineStatus({
          tone: 'warn',
          text: res.messageAr ?? 'تعذّر إرسال رابط التفعيل حالياً.',
        });
      }
    } finally {
      setResendingVerification(false);
    }
  };

  const isVerified = isEmailVerified;
  const effectiveName = profile?.displayName || user?.displayName || 'قارئ مِداد';
  const effectiveEmail = profile?.email || user?.email || '';
  const effectiveGender = profile?.gender === 'female' ? 'أنثى' : 'ذكر';

  const inputBase =
    'w-full min-h-[48px] text-[16px] rounded-lg bg-canvas border border-hairline-strong px-4 text-ink placeholder:text-ink-muted/60 focus:outline-none focus:border-[var(--midad-accent)] transition-colors';

  return (
    <div className="min-h-[100dvh] max-w-5xl mx-auto px-4 sm:px-6 md:px-10 pb-bottom-stack">
      <SubPageHeader title="الحساب والمزامنة السحابية" onBack={onBack} />

      {/* Top-edge non-blocking subtle toast */}
      <AnimatePresence>
        {toastAr && (
          <motion.div
            role="status"
            aria-live="polite"
            initial={{opacity: 0, y: -12}}
            animate={{opacity: 1, y: 0}}
            exit={{opacity: 0, y: -12}}
            transition={{duration: 0.22}}
            className="fixed top-4 left-1/2 -translate-x-1/2 z-50 w-[min(92vw,460px)] px-4 py-3 rounded-xl bg-sheet border border-[var(--midad-accent)]/60 shadow-[0_14px_36px_rgba(0,0,0,0.38)] flex items-center gap-2.5 text-xs sm:text-sm text-ink"
          >
            <Check size={16} strokeWidth={1.8} className="text-accent shrink-0" />
            <span className="leading-relaxed">{toastAr}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Graceful guest-only notice when cloud accounts are disabled */}
      {!isConfigured && (
        <div className="mt-4 mb-6 p-5 rounded-xl bg-sheet border border-[var(--midad-accent)]/40 flex items-start gap-3.5">
          <CloudOff size={19} strokeWidth={1.5} className="text-accent shrink-0 mt-0.5" />
          <div className="space-y-1.5 text-sm min-w-0">
            <p className="font-medium text-ink">وضع القراءة المحلي (بدون حساب) مفعّل</p>
            <p className="text-xs text-ink-secondary leading-[1.8]">
              تعمل كل ميزات المصحف والتلاوة والتفسير والحفظ والفواصل محلياً على جهازك بالكامل دون
              حاجة إلى تسجيل دخول.
            </p>
          </div>
        </div>
      )}

      {/* Email Verification Sanctuary Card (when signed in & unverified) */}
      {authReady && user && !isVerified ? (
        <motion.section
          key="email-verification-view"
          initial={{opacity: 0, y: 8}}
          animate={{opacity: 1, y: 0}}
          transition={{duration: 0.22}}
          className="max-w-lg mx-auto pt-4 sm:pt-8"
        >
          <div className="bg-sheet border border-hairline rounded-2xl p-6 sm:p-8 space-y-6">
            <div className="flex flex-col items-center text-center space-y-3.5">
              <MidadLogo size={26} variant="lockup" />
              <span className="w-12 h-12 rounded-xl bg-accent-soft/75 border border-[var(--midad-accent)]/35 flex items-center justify-center text-accent">
                <MailCheck size={22} strokeWidth={1.5} />
              </span>
              <div className="space-y-2">
                <h2 className="font-editorial text-2xl font-bold text-ink">
                  تفعيل البريد الإلكتروني
                </h2>
                <p className="text-xs sm:text-sm text-ink-secondary leading-[1.9]">
                  أرسلنا رابط التفعيل إلى بريدك الإلكتروني{' '}
                  {effectiveEmail ? (
                    <span
                      dir="ltr"
                      className="bidi-ltr font-mono-tabular text-ink font-medium inline-block"
                    >
                      {effectiveEmail}
                    </span>
                  ) : null}
                  . افتح الرسالة واضغط على رابط التفعيل لإتمام تأكيد الحساب.
                </p>
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-canvas border border-hairline text-xs text-ink-secondary leading-[1.85]">
              إذا لم تصلك الرسالة خلال دقيقتين، يُرجى مراجعة مجلد{' '}
              <strong className="text-ink font-medium">البريد غير المرغوب فيه</strong>.
            </div>

            {verifyInlineStatus && (
              <div
                role={verifyInlineStatus.tone === 'warn' ? 'alert' : 'status'}
                aria-live="polite"
                className={`p-3.5 rounded-lg border text-xs leading-[1.8] ${
                  verifyInlineStatus.tone === 'info'
                    ? 'border-[var(--midad-accent)]/45 bg-accent-soft/45 text-ink'
                    : 'border-amber-500/45 bg-amber-500/10 text-ink'
                }`}
              >
                {verifyInlineStatus.text}
              </div>
            )}

            <div className="space-y-3">
              <button
                type="button"
                disabled={checkingVerification}
                onClick={() => void handleCheckVerification()}
                className="w-full min-h-[50px] px-4 rounded-lg bg-[var(--midad-accent)] text-[var(--midad-on-accent)] text-sm font-medium inline-flex items-center justify-center gap-2 hover:opacity-90 disabled:opacity-60 transition-opacity cursor-pointer"
              >
                {checkingVerification ? (
                  <Loader2 size={16} strokeWidth={1.8} className="animate-spin" />
                ) : (
                  <ShieldCheck size={16} strokeWidth={1.6} />
                )}
                <span>
                  {checkingVerification
                    ? 'جارٍ التحقق من حالة البريد...'
                    : 'تأكدت من تفعيل البريد'}
                </span>
              </button>

              <button
                type="button"
                disabled={resendingVerification || verificationCooldownSec > 0}
                onClick={() => void handleResendVerification()}
                className="w-full min-h-[48px] px-4 rounded-lg border border-hairline-strong bg-canvas text-sm text-ink inline-flex items-center justify-center gap-2 hover:bg-[var(--midad-hover)] disabled:opacity-55 transition-colors cursor-pointer"
              >
                <RefreshCw
                  size={15}
                  strokeWidth={1.6}
                  className={resendingVerification ? 'animate-spin' : ''}
                />
                <span>
                  {resendingVerification
                    ? 'جارٍ إعادة الإرسال...'
                    : verificationCooldownSec > 0
                      ? `إعادة إرسال رابط التفعيل بعد ${formatMushafNumber(verificationCooldownSec, useArabicIndic)} ثانية`
                      : 'إعادة إرسال رابط التفعيل'}
                </span>
              </button>
            </div>

            <div className="pt-3 border-t border-hairline flex flex-col sm:flex-row items-center justify-between gap-2 text-xs">
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleSignOutConfirm(false)}
                className="min-h-[40px] px-2 text-ink-muted hover:text-ink transition-colors cursor-pointer"
              >
                تسجيل الخروج والعودة لتسجيل الدخول
              </button>
              <button
                type="button"
                onClick={onContinueReading ?? onBack}
                className="min-h-[40px] px-2 text-accent hover:underline transition-colors cursor-pointer"
              >
                متابعة القراءة في المصحف
              </button>
            </div>
          </div>
        </motion.section>
      ) : authReady && user ? (
        <motion.div
          key="signed-in-view"
          initial={{opacity: 0, y: 8}}
          animate={{opacity: 1, y: 0}}
          transition={{duration: 0.24}}
          className="max-w-2xl mx-auto pt-4 space-y-6"
        >

          {/* Profile Identity Card */}
          <section className="p-6 rounded-2xl bg-sheet border border-hairline space-y-5">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-3.5 min-w-0">
                <span className="w-12 h-12 rounded-xl bg-accent-soft/75 border border-[var(--midad-accent)]/35 flex items-center justify-center text-accent shrink-0">
                  <UserIcon size={20} strokeWidth={1.5} />
                </span>
                <div className="min-w-0">
                  <h2 className="font-editorial text-2xl font-bold text-ink truncate">
                    {effectiveName}
                  </h2>
                  <p dir="ltr" className="bidi-ltr text-xs text-ink-muted text-right truncate mt-0.5">
                    {effectiveEmail}
                  </p>
                </div>
              </div>
              <span className="text-xs px-2.5 py-1 rounded-md border border-hairline bg-canvas text-ink-secondary shrink-0">
                {effectiveGender}
              </span>
            </div>

            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-hairline">
              <div className="p-3.5 rounded-lg bg-canvas border border-hairline">
                <dt className="text-xs text-ink-muted">حالة البريد الإلكتروني</dt>
                <dd className="text-sm font-medium text-ink mt-1">
                  {isVerified ? 'مُفعّل ومؤمّن' : 'بانتظار التفعيل'}
                </dd>
              </div>
              <div className="p-3.5 rounded-lg bg-canvas border border-hairline">
                <dt className="text-xs text-ink-muted">آخر مزامنة سحابية</dt>
                <dd className="text-sm font-medium text-ink mt-1">
                  {formatLastSync(lastSyncedAt, useArabicIndic)}
                </dd>
              </div>
            </dl>

            {/* Inline Edit Display Name */}
            {editingName ? (
              <form onSubmit={handleSaveName} className="space-y-2.5 pt-2 border-t border-hairline">
                <label htmlFor="edit-display-name" className="block text-xs text-ink-secondary">
                  الاسم الكامل الجديد
                </label>
                <div className="flex flex-col sm:flex-row gap-2.5">
                  <input
                    id="edit-display-name"
                    type="text"
                    value={nextName}
                    onChange={(e) => setNextName(e.target.value)}
                    className={inputBase}
                    placeholder="الاسم الأول واسم العائلة"
                  />
                  <div className="flex gap-2 shrink-0">
                    <button
                      type="submit"
                      disabled={submitting}
                      className="min-h-[48px] px-5 rounded-lg bg-[var(--midad-accent)] text-[var(--midad-on-accent)] text-sm font-medium disabled:opacity-60 cursor-pointer"
                    >
                      حفظ
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingName(false);
                        setEditNameError(null);
                      }}
                      className="min-h-[48px] px-4 rounded-lg border border-hairline-strong text-sm text-ink-secondary cursor-pointer"
                    >
                      إلغاء
                    </button>
                  </div>
                </div>
                {editNameError && (
                  <p role="alert" className="text-xs text-danger">
                    {editNameError}
                  </p>
                )}
              </form>
            ) : null}

            {/* Primary Actions */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
              <button
                type="button"
                disabled={syncing}
                onClick={async () => {
                  const res = await syncNow();
                  if (res.ok) onSettingsSynced?.();
                }}
                className="min-h-[48px] px-4 rounded-lg bg-[var(--midad-accent)] text-[var(--midad-on-accent)] text-sm font-medium inline-flex items-center justify-center gap-2 hover:opacity-90 disabled:opacity-60 transition-opacity cursor-pointer"
              >
                <RefreshCw
                  size={15}
                  strokeWidth={1.7}
                  className={syncing ? 'animate-spin' : ''}
                />
                <span>{syncing ? 'جارٍ المزامنة...' : 'مزامنة الآن'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setNextName(effectiveName);
                  setEditNameError(null);
                  setEditingName(true);
                }}
                className="min-h-[48px] px-4 rounded-lg border border-hairline-strong bg-canvas text-sm text-ink hover:bg-[var(--midad-hover)] transition-colors cursor-pointer"
              >
                تعديل الاسم
              </button>

              <button
                type="button"
                onClick={async () => {
                  if (!effectiveEmail) return;
                  const res = await sendPasswordReset(effectiveEmail);
                  if (res.messageAr) showToast(res.messageAr);
                }}
                className="min-h-[48px] px-4 rounded-lg border border-hairline-strong bg-canvas text-sm text-ink inline-flex items-center justify-center gap-2 hover:bg-[var(--midad-hover)] transition-colors cursor-pointer"
              >
                <KeyRound size={15} strokeWidth={1.5} className="text-accent" />
                <span>إرسال رابط تغيير كلمة المرور</span>
              </button>

              <button
                type="button"
                onClick={() => setSignOutOpen(true)}
                className="min-h-[48px] px-4 rounded-lg border border-hairline-strong bg-canvas text-sm text-ink inline-flex items-center justify-center gap-2 hover:bg-[var(--midad-hover)] transition-colors cursor-pointer"
              >
                <LogOut size={15} strokeWidth={1.5} />
                <span>تسجيل الخروج</span>
              </button>
            </div>
          </section>

          {/* Calm Danger Zone */}
          <section className="p-5 rounded-xl bg-sheet border border-hairline flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <h3 className="text-sm font-medium text-ink">الخصوصية وحذف الحساب</h3>
              <p className="text-xs text-ink-muted leading-relaxed">
                يمكنك حذف حسابك وجميع بياناتك السحابية نهائياً في أي وقت.
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setPrivacyOpen(true)}
                className="px-3.5 min-h-[42px] text-xs text-ink-secondary hover:text-accent transition-colors cursor-pointer"
              >
                ميثاق الخصوصية
              </button>
              <button
                type="button"
                onClick={() => {
                  setDeleteError(null);
                  setDeleteOpen(true);
                }}
                className="px-4 min-h-[42px] rounded-lg border border-red-500/40 text-xs font-medium text-red-400 hover:bg-red-500/10 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Trash2 size={14} strokeWidth={1.5} />
                <span>حذف الحساب نهائياً</span>
              </button>
            </div>
          </section>
        </motion.div>
      ) : (
        /* Signed-Out Optional Auth Sanctuary (Desktop 2-col, Mobile 1-col) */
        <div className="pt-4 lg:pt-8 max-w-4xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-start">
          {/* Right / Start Column: Auth Form on Elevated Sheet */}
          <section className="lg:col-span-7 bg-sheet border border-hairline rounded-2xl p-5 sm:p-7 space-y-6">
            {/* Mobile compact brand mark */}
            <div className="flex lg:hidden justify-center pb-1">
              <MidadLogo size={26} variant="lockup" />
            </div>

            {/* Underline Tab Switcher (Signin | Signup) with brass layoutId indicator */}
            {tab !== 'reset' && (
              <div
                role="tablist"
                aria-label="خيارات الحساب"
                className="grid grid-cols-2 border-b border-hairline"
              >
                {(
                  [
                    ['signin', 'تسجيل الدخول'],
                    ['signup', 'إنشاء حساب'],
                  ] as const
                ).map(([id, label]) => {
                  const active = tab === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => {
                        setTab(id);
                        setSignInError(null);
                        setSignUpErrors({});
                        setEmailExistsNotice(false);
                      }}
                      className={`relative min-h-[48px] text-sm font-medium transition-colors cursor-pointer ${
                        active ? 'text-accent' : 'text-ink-muted hover:text-ink'
                      }`}
                    >
                      {label}
                      {active && (
                        <motion.span
                          layoutId="midad-account-tab-indicator"
                          transition={{type: 'spring', stiffness: 420, damping: 36}}
                          className="absolute inset-x-4 bottom-0 h-[2px] rounded-full bg-[var(--midad-accent)]"
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            )}

            {cooldownSec > 0 && (
              <div
                role="alert"
                className="p-3.5 rounded-lg border border-amber-500/40 bg-amber-500/10 text-xs text-ink-secondary"
              >
                يرجى الانتظار{' '}
                <strong className="text-ink font-medium">
                  {formatMushafNumber(cooldownSec, useArabicIndic)} ثانية
                </strong>{' '}
                قبل المحاولة مرة أخرى لحماية حسابك.
              </div>
            )}

            <AnimatePresence mode="wait">
              {tab === 'signin' && (
                <motion.form
                  key="tab-signin"
                  initial={{opacity: 0, y: 6}}
                  animate={{opacity: 1, y: 0}}
                  exit={{opacity: 0, y: -6}}
                  transition={{duration: 0.18}}
                  onSubmit={handleSignIn}
                  noValidate
                  className="space-y-4"
                >
                  <div className="space-y-1.5">
                    <label
                      htmlFor="signin-email"
                      className="block text-xs font-medium text-ink-secondary"
                    >
                      البريد الإلكتروني
                    </label>
                    <input
                      id="signin-email"
                      type="email"
                      dir="ltr"
                      autoComplete="email"
                      value={signInEmail}
                      onChange={(e) => setSignInEmail(e.target.value)}
                      placeholder="name@example.com"
                      className={`${inputBase} text-left`}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="signin-password"
                      className="block text-xs font-medium text-ink-secondary"
                    >
                      كلمة المرور
                    </label>
                    <div className="relative">
                      <input
                        id="signin-password"
                        type={signInShowPwd ? 'text' : 'password'}
                        dir="ltr"
                        autoComplete="current-password"
                        value={signInPassword}
                        onChange={(e) => setSignInPassword(e.target.value)}
                        placeholder="••••••••"
                        className={`${inputBase} text-left pl-4 pr-12`}
                      />
                      <button
                        type="button"
                        aria-label={signInShowPwd ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                        onClick={() => setSignInShowPwd((prev) => !prev)}
                        className="absolute inset-y-0 right-0 w-12 flex items-center justify-center text-ink-muted hover:text-ink cursor-pointer"
                      >
                        {signInShowPwd ? (
                          <EyeOff size={18} strokeWidth={1.5} />
                        ) : (
                          <Eye size={18} strokeWidth={1.5} />
                        )}
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                    <label className="inline-flex items-center gap-2.5 text-xs text-ink-secondary cursor-pointer min-h-[40px]">
                      <input
                        type="checkbox"
                        checked={rememberDevice}
                        onChange={(e) => setRememberDevice(e.target.checked)}
                        className="w-4 h-4 accent-[var(--midad-accent)] rounded cursor-pointer"
                      />
                      <span>البقاء مسجلاً على هذا الجهاز</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        if (onOpenForgotPassword) {
                          onOpenForgotPassword(signInEmail.trim());
                          return;
                        }
                        setResetEmail(signInEmail);
                        setResetNotice(null);
                        setResetError(null);
                        setTab('reset');
                      }}
                      className="text-xs text-accent hover:underline cursor-pointer min-h-[40px]"
                    >
                      نسيت كلمة المرور؟
                    </button>
                  </div>

                  {signInError && (
                    <div
                      role="alert"
                      className="p-3 rounded-lg border border-red-500/35 bg-red-500/10 text-xs text-danger leading-relaxed"
                    >
                      <p>{signInError}</p>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={submitting || cooldownSec > 0}
                    className="w-full min-h-[50px] rounded-lg bg-[var(--midad-accent)] text-[var(--midad-on-accent)] text-sm font-medium hover:opacity-90 disabled:opacity-55 transition-opacity cursor-pointer"
                  >
                    {submitting ? 'جارٍ تسجيل الدخول...' : 'تسجيل الدخول'}
                  </button>
                </motion.form>
              )}

              {tab === 'signup' && (
                <motion.form
                  key="tab-signup"
                  initial={{opacity: 0, y: 6}}
                  animate={{opacity: 1, y: 0}}
                  exit={{opacity: 0, y: -6}}
                  transition={{duration: 0.18}}
                  onSubmit={handleSignUp}
                  noValidate
                  className="space-y-4"
                >
                  <div className="space-y-1.5">
                    <label
                      htmlFor="signup-name"
                      className="block text-xs font-medium text-ink-secondary"
                    >
                      الاسم الكامل
                    </label>
                    <input
                      id="signup-name"
                      type="text"
                      autoComplete="name"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="مثال: عمر سعيد"
                      className={inputBase}
                    />
                    {signUpErrors.displayName && (
                      <p role="alert" className="text-xs text-danger leading-relaxed">
                        {signUpErrors.displayName}
                      </p>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="signup-email"
                      className="block text-xs font-medium text-ink-secondary"
                    >
                      البريد الإلكتروني
                    </label>
                    <input
                      id="signup-email"
                      type="email"
                      dir="ltr"
                      autoComplete="email"
                      value={signUpEmail}
                      onChange={(e) => setSignUpEmail(e.target.value)}
                      placeholder="name@example.com"
                      className={`${inputBase} text-left`}
                    />
                    {signUpErrors.email && (
                      <p role="alert" className="text-xs text-danger leading-relaxed">
                        {signUpErrors.email}
                      </p>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="signup-password"
                      className="block text-xs font-medium text-ink-secondary"
                    >
                      كلمة المرور
                    </label>
                    <div className="relative">
                      <input
                        id="signup-password"
                        type={signUpShowPwd ? 'text' : 'password'}
                        dir="ltr"
                        autoComplete="new-password"
                        value={signUpPassword}
                        onChange={(e) => setSignUpPassword(e.target.value)}
                        placeholder="••••••••••"
                        className={`${inputBase} text-left pl-4 pr-12`}
                      />
                      <button
                        type="button"
                        aria-label={signUpShowPwd ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                        onClick={() => setSignUpShowPwd((prev) => !prev)}
                        className="absolute inset-y-0 right-0 w-12 flex items-center justify-center text-ink-muted hover:text-ink cursor-pointer"
                      >
                        {signUpShowPwd ? (
                          <EyeOff size={18} strokeWidth={1.5} />
                        ) : (
                          <Eye size={18} strokeWidth={1.5} />
                        )}
                      </button>
                    </div>

                    {/* Hairline Strength Meter */}
                    <div className="pt-1 space-y-2">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-ink-muted">قوة كلمة المرور</span>
                        <span className="font-medium text-ink-secondary">
                          {signUpPassword ? passwordEval.labelAr : '—'}
                        </span>
                      </div>
                      <div className="grid grid-cols-4 gap-1.5" aria-hidden="true">
                        {[1, 2, 3, 4].map((step) => (
                          <span
                            key={step}
                            className={`h-[3px] rounded-full transition-colors ${
                              passwordEval.score >= step
                                ? STRENGTH_COLORS[passwordEval.level]
                                : 'bg-[var(--midad-hairline-strong)]'
                            }`}
                          />
                        ))}
                      </div>

                      {/* Live 4-item Checklist */}
                      <ul className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-0.5 text-[11px]">
                        {[
                          {ok: passwordEval.rules.minLength, text: '٨ أحرف على الأقل (يفضّل ١٠+)'},
                          {
                            ok: passwordEval.rules.hasUpperAndLower,
                            text: 'حرف كبير (A-Z) وصغير (a-z)',
                          },
                          {ok: passwordEval.rules.hasDigit, text: 'رقم واحد على الأقل (0-9)'},
                          {ok: passwordEval.rules.hasSpecial, text: 'رمز خاص مثل ! @ # $ %'},
                        ].map((item) => (
                          <li
                            key={item.text}
                            className={`flex items-center gap-1.5 ${
                              item.ok ? 'text-accent' : 'text-ink-muted'
                            }`}
                          >
                            <Check
                              size={12}
                              strokeWidth={2}
                              className={item.ok ? 'opacity-100' : 'opacity-30'}
                            />
                            <span>{item.text}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    {signUpErrors.password && (
                      <p role="alert" className="text-xs text-danger leading-relaxed">
                        {signUpErrors.password}
                      </p>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="signup-confirm"
                      className="block text-xs font-medium text-ink-secondary"
                    >
                      تأكيد كلمة المرور
                    </label>
                    <div className="relative">
                      <input
                        id="signup-confirm"
                        type={signUpShowConfirm ? 'text' : 'password'}
                        dir="ltr"
                        autoComplete="new-password"
                        value={signUpConfirm}
                        onChange={(e) => setSignUpConfirm(e.target.value)}
                        placeholder="••••••••••"
                        className={`${inputBase} text-left pl-4 pr-12`}
                      />
                      <button
                        type="button"
                        aria-label={signUpShowConfirm ? 'إخفاء التأكيد' : 'إظهار التأكيد'}
                        onClick={() => setSignUpShowConfirm((prev) => !prev)}
                        className="absolute inset-y-0 right-0 w-12 flex items-center justify-center text-ink-muted hover:text-ink cursor-pointer"
                      >
                        {signUpShowConfirm ? (
                          <EyeOff size={18} strokeWidth={1.5} />
                        ) : (
                          <Eye size={18} strokeWidth={1.5} />
                        )}
                      </button>
                    </div>
                    {signUpErrors.confirmPassword && (
                      <p role="alert" className="text-xs text-danger leading-relaxed">
                        {signUpErrors.confirmPassword}
                      </p>
                    )}
                  </div>

                  {/* Gender Segmented Control */}
                  <div className="space-y-1.5">
                    <span className="block text-xs font-medium text-ink-secondary">الجنس</span>
                    <div
                      role="radiogroup"
                      aria-label="اختيار الجنس"
                      className="grid grid-cols-2 gap-2 p-1 rounded-lg bg-canvas border border-hairline-strong"
                    >
                      {(
                        [
                          ['male', 'ذكر'],
                          ['female', 'أنثى'],
                        ] as const
                      ).map(([val, label]) => {
                        const active = gender === val;
                        return (
                          <button
                            key={val}
                            type="button"
                            role="radio"
                            aria-checked={active}
                            onClick={() => setGender(val)}
                            className={`min-h-[44px] rounded-md text-sm font-medium transition-colors cursor-pointer ${
                              active
                                ? 'bg-accent-soft text-accent border border-[var(--midad-accent)]/60'
                                : 'text-ink-secondary hover:text-ink border border-transparent'
                            }`}
                          >
                            {label}
                          </button>
                        );
                      })}
                    </div>
                    {signUpErrors.gender && (
                      <p role="alert" className="text-xs text-danger leading-relaxed">
                        {signUpErrors.gender}
                      </p>
                    )}
                  </div>

                  {/* Required Privacy Consent */}
                  <div className="space-y-1.5 pt-1">
                    <label className="flex items-start gap-2.5 text-xs text-ink-secondary leading-[1.8] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={consentPrivacy}
                        onChange={(e) => setConsentPrivacy(e.target.checked)}
                        className="w-4 h-4 mt-1 accent-[var(--midad-accent)] rounded shrink-0 cursor-pointer"
                      />
                      <span>
                        أوافق على حفظ بيانات القراءة (الفواصل، الملاحظات، الختمة، والإعدادات) في
                        حسابي للمزامنة فقط، بدون إعلانات أو مشاركة بياناتي.{' '}
                        <button
                          type="button"
                          onClick={() => setPrivacyOpen(true)}
                          className="text-accent hover:underline cursor-pointer"
                        >
                          اقرأ ميثاق الخصوصية
                        </button>
                      </span>
                    </label>
                    {signUpErrors.consent && (
                      <p role="alert" className="text-xs text-danger leading-relaxed">
                        {signUpErrors.consent}
                      </p>
                    )}
                  </div>

                  {signUpErrors.form && (
                    <div role="alert" className="p-3.5 rounded-lg border border-red-500/35 bg-red-500/10 space-y-2 text-xs text-ink-secondary leading-relaxed">
                      <p className="text-danger">{signUpErrors.form}</p>
                      {emailExistsNotice && (
                        <div className="flex flex-wrap gap-3">
                          <button
                            type="button"
                            onClick={() => {
                              setSignInEmail(signUpEmail.trim().toLowerCase());
                              setTab('signin');
                            }}
                            className="text-accent font-medium hover:underline cursor-pointer"
                          >
                            الانتقال لتسجيل الدخول بهذا البريد
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              if (onOpenForgotPassword) {
                                onOpenForgotPassword(signUpEmail.trim().toLowerCase());
                                return;
                              }
                              setResetEmail(signUpEmail.trim().toLowerCase());
                              setTab('reset');
                            }}
                            className="text-ink hover:underline cursor-pointer"
                          >
                            استعادة كلمة المرور
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={submitting || cooldownSec > 0}
                    className="w-full min-h-[50px] rounded-lg bg-[var(--midad-accent)] text-[var(--midad-on-accent)] text-sm font-medium hover:opacity-90 disabled:opacity-55 transition-opacity cursor-pointer"
                  >
                    {submitting ? 'جارٍ إنشاء الحساب...' : 'إنشاء حساب اختياري'}
                  </button>
                </motion.form>
              )}

              {tab === 'reset' && (
                <motion.form
                  key="tab-reset"
                  initial={{opacity: 0, y: 6}}
                  animate={{opacity: 1, y: 0}}
                  exit={{opacity: 0, y: -6}}
                  transition={{duration: 0.18}}
                  onSubmit={handleReset}
                  noValidate
                  className="space-y-4"
                >
                  <div className="space-y-1">
                    <h2 className="font-editorial text-xl font-bold text-ink">
                      استعادة كلمة المرور
                    </h2>
                    <p className="text-xs text-ink-secondary leading-[1.8]">
                      أدخل بريدك الإلكتروني وسنرسل لك رابطاً آمناً لإعادة تعيين كلمة المرور.
                    </p>
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="reset-email"
                      className="block text-xs font-medium text-ink-secondary"
                    >
                      البريد الإلكتروني
                    </label>
                    <input
                      id="reset-email"
                      type="email"
                      dir="ltr"
                      autoComplete="email"
                      value={resetEmail}
                      onChange={(e) => setResetEmail(e.target.value)}
                      placeholder="name@example.com"
                      className={`${inputBase} text-left`}
                    />
                  </div>

                  {resetError && (
                    <div
                      role="alert"
                      className="p-3 rounded-lg border border-red-500/35 bg-red-500/10 text-xs text-danger leading-relaxed"
                    >
                      <p>{resetError}</p>
                    </div>
                  )}

                  {resetNotice && (
                    <p
                      role="status"
                      aria-live="polite"
                      className="p-3.5 rounded-lg border border-[var(--midad-accent)]/45 bg-accent-soft/50 text-xs text-ink leading-[1.8]"
                    >
                      {resetNotice}
                    </p>
                  )}

                  <div className="space-y-2.5 pt-1">
                    <button
                      type="submit"
                      disabled={submitting || cooldownSec > 0}
                      className="w-full min-h-[50px] rounded-lg bg-[var(--midad-accent)] text-[var(--midad-on-accent)] text-sm font-medium hover:opacity-90 disabled:opacity-55 transition-opacity cursor-pointer"
                    >
                      {submitting ? 'جارٍ الإرسال...' : 'إرسال رابط الاستعادة'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setTab('signin')}
                      className="w-full min-h-[44px] text-xs text-ink-muted hover:text-ink transition-colors cursor-pointer"
                    >
                      العودة إلى تسجيل الدخول
                    </button>
                  </div>
                </motion.form>
              )}
            </AnimatePresence>
          </section>

          {/* Left / End Column: Calm Editorial Reassurance Panel (Desktop) */}
          <aside className="lg:col-span-5 relative p-8 sm:p-9 rounded-2xl border border-hairline bg-canvas text-right">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-3 rounded-xl border border-[var(--midad-accent)]/20"
            />
            <div className="relative space-y-5">
              <div className="hidden lg:block">
                <MidadLogo size={28} variant="lockup" />
              </div>

              <div className="space-y-2">
                <h2 className="font-editorial text-xl font-bold text-ink leading-snug">
                  حساب اختياري لحفظ سكينتك عبر الأجهزة
                </h2>
                <p className="text-xs sm:text-sm text-ink-secondary leading-[1.9]">
                  تستطيع القراءة والاستماع واستخدام جميع أدوات مِداد دائماً دون إنشاء حساب. وإن
                  أردت حفظ فواصلك وملاحظاتك ومزامنتها بين هاتفك وحاسوبك، فهذا المكان مهيّأ لك
                  بخصوصية تامة.
                </p>
              </div>

              <ul className="space-y-3.5 pt-2 border-t border-hairline text-xs text-ink-secondary">
                <li className="flex items-start gap-3">
                  <ShieldCheck size={16} strokeWidth={1.5} className="text-accent shrink-0 mt-0.5" />
                  <span className="leading-relaxed">
                    خصوصية تامة — صفر إعلانات وصفر تتبع أو بيع بيانات.
                  </span>
                </li>
                <li className="flex items-start gap-3">
                  <Cloud size={16} strokeWidth={1.5} className="text-accent shrink-0 mt-0.5" />
                  <span className="leading-relaxed">
                    مزامنة هادئة للفواصل والتأمّلات والختمة والحفظ وإعدادات القراءة فقط.
                  </span>
                </li>
                <li className="flex items-start gap-3">
                  <Lock size={16} strokeWidth={1.5} className="text-accent shrink-0 mt-0.5" />
                  <span className="leading-relaxed">
                    يعمل المصحف كاملاً دون حساب ودون اتصال بالإنترنت.
                  </span>
                </li>
              </ul>

              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => setPrivacyOpen(true)}
                  className="text-xs text-accent hover:underline cursor-pointer"
                >
                  الاطلاع على ميثاق الخصوصية
                </button>
              </div>
            </div>
          </aside>
        </div>
      )}

      {/* Custom Theme-Matched Modals */}
      <SignOutModal
        open={signOutOpen}
        busy={submitting}
        onConfirm={(clearLocal) => void handleSignOutConfirm(clearLocal)}
        onClose={() => setSignOutOpen(false)}
      />
      <DeleteAccountModal
        open={deleteOpen}
        busy={submitting}
        errorAr={deleteError}
        onConfirm={(pwd) => void handleDeleteConfirm(pwd)}
        onClose={() => setDeleteOpen(false)}
      />
      <PrivacyPromiseModal open={privacyOpen} onClose={() => setPrivacyOpen(false)} />
    </div>
  );
};
