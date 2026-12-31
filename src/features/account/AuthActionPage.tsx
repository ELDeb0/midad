import React, {useEffect, useMemo, useRef, useState} from 'react';
import {AnimatePresence, motion} from 'framer-motion';
import {
  applyActionCode,
  confirmPasswordReset,
  verifyPasswordResetCode,
} from 'firebase/auth';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import {MidadLogo} from '../../components/brand/MidadBrand';
import {SubPageHeader} from '../../components/layout/SubPageHeader';
import {getFirebaseRuntime} from '../../config/firebase';
import {formatMushafNumber} from '../../utils';
import {useAuth} from './context/AuthProvider';
import {
  evaluatePassword,
  validatePasswordConfirm,
} from './utils/accountValidation';
import {parseAuthActionParams} from './utils/authActionHelpers';
import {extractErrorInfo, getAuthErrorMessageAr} from './utils/authErrorMessages';

interface AuthActionPageProps {
  useArabicIndic: boolean;
  onContinueToApp: () => void;
  onGoToSignIn: () => void;
  onOpenForgotPassword: () => void;
}

type ActionPhase =
  | {status: 'loading'; labelAr: string}
  | {status: 'verifySuccess'}
  | {status: 'resetReady'; email: string}
  | {status: 'resetSuccess'}
  | {status: 'error'; titleAr: string; messageAr: string};

const STRENGTH_COLORS: Record<string, string> = {
  weak: 'bg-red-500/80',
  fair: 'bg-amber-500/85',
  strong: 'bg-[var(--midad-accent)]',
  excellent: 'bg-emerald-500/85',
};

// Module-level promise cache ensures React StrictMode double-effects never invoke
// single-use action codes (`applyActionCode` / `verifyPasswordResetCode`) twice.
const actionPromiseCache = new Map<string, Promise<ActionPhase>>();

function resolveInitialAuthAction(
  mode: string,
  oobCode: string
): Promise<ActionPhase> {
  const cacheKey = `${mode}:${oobCode}`;
  const existing = actionPromiseCache.get(cacheKey);
  if (existing) return existing;

  const task = (async (): Promise<ActionPhase> => {
    if (!oobCode || (mode !== 'verifyEmail' && mode !== 'resetPassword')) {
      return {
        status: 'error',
        titleAr: 'الرابط غير صالح أو غير مكتمل',
        messageAr:
          'تعذّر التحقق من هذا الرابط لأن بياناته ناقصة أو غير صالحة. يمكنك طلب رابط جديد والمحاولة مجدداً.',
      };
    }

    const runtime = getFirebaseRuntime();
    if (!runtime) {
      return {
        status: 'error',
        titleAr: 'الخدمة غير متاحة حالياً',
        messageAr:
          'تعذّر إتمام هذا الإجراء على هذه النسخة. يمكنك متابعة القراءة في المصحف كالمعتاد.',
      };
    }

    try {
      runtime.auth.languageCode = 'ar';
    } catch {
      // Ignore read-only environments
    }

    if (mode === 'verifyEmail') {
      try {
        await applyActionCode(runtime.auth, oobCode);
        return {status: 'verifySuccess'};
      } catch (error) {
        const mapped = getAuthErrorMessageAr(error);
        const {code, name} = extractErrorInfo(error);
        console.error('[Midad Auth]', {step: 'authAction.verifyEmail', code, name});
        return {
          status: 'error',
          titleAr: 'تعذّر تفعيل البريد الإلكتروني',
          messageAr: mapped.messageAr,
        };
      }
    }

    try {
      const email = await verifyPasswordResetCode(runtime.auth, oobCode);
      return {status: 'resetReady', email};
    } catch (error) {
      const mapped = getAuthErrorMessageAr(error);
      const {code, name} = extractErrorInfo(error);
      console.error('[Midad Auth]', {
        step: 'authAction.verifyPasswordResetCode',
        code,
        name,
      });
      return {
        status: 'error',
        titleAr: 'انتهت صلاحية رابط الاستعادة أو استُخدم مسبقاً',
        messageAr: mapped.messageAr,
      };
    }
  })();

  actionPromiseCache.set(cacheKey, task);
  return task;
}

export const AuthActionPage: React.FC<AuthActionPageProps> = ({
  useArabicIndic,
  onContinueToApp,
  onGoToSignIn,
  onOpenForgotPassword,
}) => {
  const {
    user,
    verificationCooldownSec,
    resendVerificationEmail,
    refreshVerificationStatus,
  } = useAuth();

  const parsed = useMemo(() => {
    if (typeof window === 'undefined') {
      return parseAuthActionParams('');
    }
    return parseAuthActionParams(window.location.search);
  }, []);

  const [phase, setPhase] = useState<ActionPhase>(() => ({
    status: 'loading',
    labelAr:
      parsed.mode === 'verifyEmail'
        ? 'جارٍ تفعيل بريدك الإلكتروني...'
        : 'جارٍ التحقق من صلاحية الرابط...',
  }));

  // Reset Password form state
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPwd, setShowNewPwd] = useState(false);
  const [showConfirmPwd, setShowConfirmPwd] = useState(false);
  const [formErrorAr, setFormErrorAr] = useState<string | null>(null);
  const [submittingReset, setSubmittingReset] = useState(false);

  // Resend verification from invalid-link state (when already signed in)
  const [resendingVerify, setResendingVerify] = useState(false);
  const [resendVerifyNoticeAr, setResendVerifyNoticeAr] = useState<string | null>(
    null
  );
  const syncedAfterVerifyRef = useRef(false);

  useEffect(() => {
    let active = true;
    setPhase({
      status: 'loading',
      labelAr:
        parsed.mode === 'verifyEmail'
          ? 'جارٍ تفعيل بريدك الإلكتروني...'
          : 'جارٍ التحقق من صلاحية الرابط...',
    });

    void resolveInitialAuthAction(parsed.rawMode, parsed.oobCode).then(
      (outcome) => {
        if (!active) return;
        setPhase(outcome);
        if (
          outcome.status === 'verifySuccess' &&
          !syncedAfterVerifyRef.current
        ) {
          syncedAfterVerifyRef.current = true;
          void refreshVerificationStatus();
        }
      }
    );

    return () => {
      active = false;
    };
  }, [parsed.mode, parsed.rawMode, parsed.oobCode, refreshVerificationStatus]);

  const verifiedEmail = phase.status === 'resetReady' ? phase.email : '';
  const passwordEval = useMemo(
    () => evaluatePassword(newPassword, verifiedEmail),
    [newPassword, verifiedEmail]
  );

  const inputBase =
    'w-full min-h-[48px] text-[16px] rounded-lg bg-canvas border border-hairline-strong px-4 text-ink placeholder:text-ink-muted/60 focus:outline-none focus:border-[var(--midad-accent)] transition-colors';

  const handleConfirmReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingReset || phase.status !== 'resetReady') return;
    setFormErrorAr(null);

    if (!passwordEval.valid) {
      setFormErrorAr(
        passwordEval.errorAr ?? 'يرجى اختيار كلمة مرور تستوفي شروط الأمان.'
      );
      return;
    }
    const confirmErr = validatePasswordConfirm(newPassword, confirmPassword);
    if (confirmErr) {
      setFormErrorAr(confirmErr);
      return;
    }

    const runtime = getFirebaseRuntime();
    if (!runtime) {
      setFormErrorAr('الخدمة غير متاحة حالياً. يرجى المحاولة لاحقاً.');
      return;
    }

    setSubmittingReset(true);
    try {
      await confirmPasswordReset(runtime.auth, parsed.oobCode, newPassword);
      setNewPassword('');
      setConfirmPassword('');
      setPhase({status: 'resetSuccess'});
    } catch (error) {
      const mapped = getAuthErrorMessageAr(error);
      const {code, name} = extractErrorInfo(error);
      console.error('[Midad Auth]', {
        step: 'authAction.confirmPasswordReset',
        code,
        name,
      });
      if (
        mapped.code === 'auth/expired-action-code' ||
        mapped.code === 'auth/invalid-action-code'
      ) {
        setPhase({
          status: 'error',
          titleAr: 'انتهت صلاحية رابط الاستعادة أو استُخدم مسبقاً',
          messageAr: mapped.messageAr,
        });
      } else {
        setFormErrorAr(mapped.messageAr);
      }
    } finally {
      setSubmittingReset(false);
    }
  };

  const handleResendFromExpired = async () => {
    if (resendingVerify || verificationCooldownSec > 0) return;
    setResendVerifyNoticeAr(null);
    setResendingVerify(true);
    try {
      const res = await resendVerificationEmail();
      if (res.messageAr) {
        setResendVerifyNoticeAr(res.messageAr);
      }
    } finally {
      setResendingVerify(false);
    }
  };

  return (
    <div className="min-h-[100dvh] max-w-5xl mx-auto px-4 sm:px-6 md:px-10 pb-bottom-stack">
      <SubPageHeader title="تأكيد إجراء الحساب" onBack={onGoToSignIn} />

      <div className="max-w-lg mx-auto pt-4 sm:pt-8">
        <AnimatePresence mode="wait">
          {phase.status === 'loading' && (
            <motion.section
              key="action-loading"
              initial={{opacity: 0, y: 8}}
              animate={{opacity: 1, y: 0}}
              exit={{opacity: 0, y: -6}}
              transition={{duration: 0.2}}
              aria-busy="true"
              className="bg-sheet border border-hairline rounded-2xl p-8 sm:p-10 flex flex-col items-center text-center space-y-5"
            >
              <MidadLogo size={26} variant="lockup" />
              <div className="w-12 h-12 rounded-xl bg-accent-soft/75 border border-[var(--midad-accent)]/35 flex items-center justify-center text-accent">
                <Loader2 size={22} strokeWidth={1.6} className="animate-spin" />
              </div>
              <div className="space-y-1.5">
                <h2 className="font-editorial text-xl font-bold text-ink">
                  {phase.labelAr}
                </h2>
                <p className="text-xs text-ink-muted leading-relaxed">
                  لحظات قليلة فقط لإتمام التحقق بهدوء.
                </p>
              </div>
            </motion.section>
          )}

          {phase.status === 'verifySuccess' && (
            <motion.section
              key="action-verify-success"
              initial={{opacity: 0, y: 8}}
              animate={{opacity: 1, y: 0}}
              exit={{opacity: 0, y: -6}}
              transition={{duration: 0.2}}
              className="bg-sheet border border-hairline rounded-2xl p-6 sm:p-8 space-y-6"
            >
              <div className="flex flex-col items-center text-center space-y-3.5">
                <MidadLogo size={26} variant="lockup" />
                <span className="w-12 h-12 rounded-xl bg-accent-soft/75 border border-[var(--midad-accent)]/40 flex items-center justify-center text-accent">
                  <CheckCircle2 size={24} strokeWidth={1.5} />
                </span>
                <div className="space-y-2">
                  <h2 className="font-editorial text-2xl font-bold text-ink">
                    تم تفعيل بريدك الإلكتروني بنجاح
                  </h2>
                  <p className="text-xs sm:text-sm text-ink-secondary leading-[1.9]">
                    أصبح حسابك في مِداد مؤكّداً وجاهزاً لمزامنة فواصلك وملاحظاتك
                    وختمتك بأمان عبر أجهزتك.
                  </p>
                </div>
              </div>

              <div className="space-y-3 pt-1">
                <button
                  type="button"
                  onClick={onContinueToApp}
                  className="w-full min-h-[50px] rounded-lg bg-[var(--midad-accent)] text-[var(--midad-on-accent)] text-sm font-medium hover:opacity-90 transition-opacity cursor-pointer"
                >
                  المتابعة إلى مِداد
                </button>
                <button
                  type="button"
                  onClick={onGoToSignIn}
                  className="w-full min-h-[48px] rounded-lg border border-hairline-strong bg-canvas text-sm text-ink hover:bg-[var(--midad-hover)] transition-colors cursor-pointer"
                >
                  {user ? 'الانتقال إلى صفحة الحساب' : 'تسجيل الدخول إلى حسابك'}
                </button>
              </div>
            </motion.section>
          )}

          {phase.status === 'resetReady' && (
            <motion.section
              key="action-reset-form"
              initial={{opacity: 0, y: 8}}
              animate={{opacity: 1, y: 0}}
              exit={{opacity: 0, y: -6}}
              transition={{duration: 0.2}}
              className="bg-sheet border border-hairline rounded-2xl p-6 sm:p-8 space-y-6"
            >
              <div className="flex flex-col items-center text-center space-y-3">
                <MidadLogo size={26} variant="lockup" />
                <div className="space-y-1.5">
                  <h2 className="font-editorial text-2xl font-bold text-ink">
                    تعيين كلمة مرور جديدة
                  </h2>
                  <p className="text-xs sm:text-sm text-ink-secondary leading-[1.85]">
                    اختر كلمة مرور قوية لحسابك{' '}
                    {verifiedEmail ? (
                      <span
                        dir="ltr"
                        className="bidi-ltr font-mono-tabular text-ink font-medium inline-block"
                      >
                        {verifiedEmail}
                      </span>
                    ) : null}
                    .
                  </p>
                </div>
              </div>

              <form
                onSubmit={handleConfirmReset}
                noValidate
                className="space-y-4"
              >
                <div className="space-y-1.5">
                  <label
                    htmlFor="action-new-password"
                    className="block text-xs font-medium text-ink-secondary"
                  >
                    كلمة المرور الجديدة
                  </label>
                  <div className="relative">
                    <input
                      id="action-new-password"
                      type={showNewPwd ? 'text' : 'password'}
                      dir="ltr"
                      autoComplete="new-password"
                      value={newPassword}
                      onChange={(e) => {
                        setNewPassword(e.target.value);
                        if (formErrorAr) setFormErrorAr(null);
                      }}
                      placeholder="••••••••••"
                      className={`${inputBase} text-left pl-4 pr-12`}
                    />
                    <button
                      type="button"
                      aria-label={
                        showNewPwd ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'
                      }
                      onClick={() => setShowNewPwd((prev) => !prev)}
                      className="absolute inset-y-0 right-0 w-12 flex items-center justify-center text-ink-muted hover:text-ink cursor-pointer"
                    >
                      {showNewPwd ? (
                        <EyeOff size={18} strokeWidth={1.5} />
                      ) : (
                        <Eye size={18} strokeWidth={1.5} />
                      )}
                    </button>
                  </div>

                  {/* Hairline Strength Meter + Rules Checklist */}
                  <div className="pt-1 space-y-2">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-ink-muted">قوة كلمة المرور</span>
                      <span className="font-medium text-ink-secondary">
                        {newPassword ? passwordEval.labelAr : '—'}
                      </span>
                    </div>
                    <div
                      className="grid grid-cols-4 gap-1.5"
                      aria-hidden="true"
                    >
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

                    <ul className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-0.5 text-[11px]">
                      {[
                        {
                          ok: passwordEval.rules.minLength,
                          text: '٨ أحرف على الأقل (يفضّل ١٠+)',
                        },
                        {
                          ok: passwordEval.rules.hasUpperAndLower,
                          text: 'حرف كبير (A-Z) وصغير (a-z)',
                        },
                        {
                          ok: passwordEval.rules.hasDigit,
                          text: 'رقم واحد على الأقل (0-9)',
                        },
                        {
                          ok: passwordEval.rules.hasSpecial,
                          text: 'رمز خاص مثل ! @ # $ %',
                        },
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
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="action-confirm-password"
                    className="block text-xs font-medium text-ink-secondary"
                  >
                    تأكيد كلمة المرور الجديدة
                  </label>
                  <div className="relative">
                    <input
                      id="action-confirm-password"
                      type={showConfirmPwd ? 'text' : 'password'}
                      dir="ltr"
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={(e) => {
                        setConfirmPassword(e.target.value);
                        if (formErrorAr) setFormErrorAr(null);
                      }}
                      placeholder="••••••••••"
                      className={`${inputBase} text-left pl-4 pr-12`}
                    />
                    <button
                      type="button"
                      aria-label={
                        showConfirmPwd ? 'إخفاء التأكيد' : 'إظهار التأكيد'
                      }
                      onClick={() => setShowConfirmPwd((prev) => !prev)}
                      className="absolute inset-y-0 right-0 w-12 flex items-center justify-center text-ink-muted hover:text-ink cursor-pointer"
                    >
                      {showConfirmPwd ? (
                        <EyeOff size={18} strokeWidth={1.5} />
                      ) : (
                        <Eye size={18} strokeWidth={1.5} />
                      )}
                    </button>
                  </div>
                </div>

                {formErrorAr && (
                  <p
                    role="alert"
                    className="p-3 rounded-lg border border-red-500/35 bg-red-500/10 text-xs text-danger leading-relaxed"
                  >
                    {formErrorAr}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={submittingReset}
                  className="w-full min-h-[50px] rounded-lg bg-[var(--midad-accent)] text-[var(--midad-on-accent)] text-sm font-medium inline-flex items-center justify-center gap-2 hover:opacity-90 disabled:opacity-55 transition-opacity cursor-pointer"
                >
                  {submittingReset && (
                    <Loader2 size={16} strokeWidth={1.8} className="animate-spin" />
                  )}
                  <span>
                    {submittingReset
                      ? 'جارٍ حفظ كلمة المرور...'
                      : 'حفظ كلمة المرور الجديدة'}
                  </span>
                </button>
              </form>
            </motion.section>
          )}

          {phase.status === 'resetSuccess' && (
            <motion.section
              key="action-reset-success"
              initial={{opacity: 0, y: 8}}
              animate={{opacity: 1, y: 0}}
              exit={{opacity: 0, y: -6}}
              transition={{duration: 0.2}}
              className="bg-sheet border border-hairline rounded-2xl p-6 sm:p-8 space-y-6"
            >
              <div className="flex flex-col items-center text-center space-y-3.5">
                <MidadLogo size={26} variant="lockup" />
                <span className="w-12 h-12 rounded-xl bg-accent-soft/75 border border-[var(--midad-accent)]/40 flex items-center justify-center text-accent">
                  <CheckCircle2 size={24} strokeWidth={1.5} />
                </span>
                <div className="space-y-2">
                  <h2 className="font-editorial text-2xl font-bold text-ink">
                    تم تحديث كلمة المرور بنجاح
                  </h2>
                  <p className="text-xs sm:text-sm text-ink-secondary leading-[1.9]">
                    يمكنك الآن تسجيل الدخول إلى حسابك في مِداد باستخدام كلمة
                    المرور الجديدة.
                  </p>
                </div>
              </div>

              <div className="space-y-3 pt-1">
                <button
                  type="button"
                  onClick={onGoToSignIn}
                  className="w-full min-h-[50px] rounded-lg bg-[var(--midad-accent)] text-[var(--midad-on-accent)] text-sm font-medium hover:opacity-90 transition-opacity cursor-pointer"
                >
                  تسجيل الدخول
                </button>
                <button
                  type="button"
                  onClick={onContinueToApp}
                  className="w-full min-h-[46px] text-xs text-ink-muted hover:text-ink transition-colors cursor-pointer"
                >
                  العودة إلى الرئيسية
                </button>
              </div>
            </motion.section>
          )}

          {phase.status === 'error' && (
            <motion.section
              key="action-error"
              initial={{opacity: 0, y: 8}}
              animate={{opacity: 1, y: 0}}
              exit={{opacity: 0, y: -6}}
              transition={{duration: 0.2}}
              className="bg-sheet border border-hairline rounded-2xl p-6 sm:p-8 space-y-6"
            >
              <div className="flex flex-col items-center text-center space-y-3.5">
                <MidadLogo size={26} variant="lockup" />
                <span className="w-12 h-12 rounded-xl bg-amber-500/10 border border-amber-500/35 flex items-center justify-center text-amber-400">
                  <AlertCircle size={22} strokeWidth={1.5} />
                </span>
                <div className="space-y-2">
                  <h2 className="font-editorial text-2xl font-bold text-ink">
                    {phase.titleAr}
                  </h2>
                  <p className="text-xs sm:text-sm text-ink-secondary leading-[1.9]">
                    {phase.messageAr}
                  </p>
                </div>
              </div>

              {resendVerifyNoticeAr && (
                <div
                  role="status"
                  aria-live="polite"
                  className="p-3 rounded-lg border border-[var(--midad-accent)]/45 bg-accent-soft/45 text-xs text-ink leading-relaxed text-center"
                >
                  {resendVerifyNoticeAr}
                </div>
              )}

              <div className="space-y-3 pt-1">
                {parsed.mode === 'verifyEmail' && user && !user.emailVerified && (
                  <button
                    type="button"
                    disabled={resendingVerify || verificationCooldownSec > 0}
                    onClick={() => void handleResendFromExpired()}
                    className="w-full min-h-[50px] px-4 rounded-lg bg-[var(--midad-accent)] text-[var(--midad-on-accent)] text-sm font-medium inline-flex items-center justify-center gap-2 hover:opacity-90 disabled:opacity-55 transition-opacity cursor-pointer"
                  >
                    <RefreshCw
                      size={15}
                      strokeWidth={1.7}
                      className={resendingVerify ? 'animate-spin' : ''}
                    />
                    <span>
                      {resendingVerify
                        ? 'جارٍ إرسال رابط جديد...'
                        : verificationCooldownSec > 0
                          ? `إعادة إرسال رابط التفعيل بعد ${formatMushafNumber(verificationCooldownSec, useArabicIndic)} ثانية`
                          : 'إرسال رابط تفعيل جديد'}
                    </span>
                  </button>
                )}

                {parsed.mode === 'resetPassword' && (
                  <button
                    type="button"
                    onClick={onOpenForgotPassword}
                    className="w-full min-h-[50px] rounded-lg bg-[var(--midad-accent)] text-[var(--midad-on-accent)] text-sm font-medium hover:opacity-90 transition-opacity cursor-pointer"
                  >
                    طلب رابط استعادة جديد
                  </button>
                )}

                <button
                  type="button"
                  onClick={onGoToSignIn}
                  className="w-full min-h-[48px] rounded-lg border border-hairline-strong bg-canvas text-sm text-ink hover:bg-[var(--midad-hover)] transition-colors cursor-pointer"
                >
                  {user ? 'الانتقال إلى صفحة الحساب' : 'العودة إلى تسجيل الدخول'}
                </button>

                <button
                  type="button"
                  onClick={onContinueToApp}
                  className="w-full min-h-[44px] text-xs text-ink-muted hover:text-ink transition-colors cursor-pointer"
                >
                  المتابعة إلى مِداد
                </button>
              </div>
            </motion.section>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
};
