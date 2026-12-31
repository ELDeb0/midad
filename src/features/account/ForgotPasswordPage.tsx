import React, {useState} from 'react';
import {AnimatePresence, motion} from 'framer-motion';
import {ArrowRight, Check, Loader2, MailCheck, RefreshCw} from 'lucide-react';
import {MidadLogo} from '../../components/brand/MidadBrand';
import {SubPageHeader} from '../../components/layout/SubPageHeader';
import {formatMushafNumber} from '../../utils';
import {useAuth} from './context/AuthProvider';
import {validateEmail} from './utils/accountValidation';

interface ForgotPasswordPageProps {
  useArabicIndic: boolean;
  initialEmail?: string;
  onBackToSignIn: () => void;
}

export const ForgotPasswordPage: React.FC<ForgotPasswordPageProps> = ({
  useArabicIndic,
  initialEmail = '',
  onBackToSignIn,
}) => {
  const {sendPasswordReset, passwordResetCooldownSec} = useAuth();
  const [email, setEmail] = useState(initialEmail);
  const [submittedEmail, setSubmittedEmail] = useState<string | null>(null);
  const [errorAr, setErrorAr] = useState<string | null>(null);
  const [resendMessageAr, setResendMessageAr] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const inputBase =
    'w-full min-h-[48px] text-[16px] rounded-lg bg-canvas border border-hairline-strong px-4 text-ink placeholder:text-ink-muted/60 focus:outline-none focus:border-[var(--midad-accent)] transition-colors';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setErrorAr(null);
    setResendMessageAr(null);

    const check = validateEmail(email);
    if (!check.valid) {
      setErrorAr(check.errorAr ?? 'يرجى إدخال بريد إلكتروني صحيح.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await sendPasswordReset(check.normalized);
      if (!res.ok) {
        setErrorAr(
          res.messageAr ??
            'تعذّر إرسال رابط الاستعادة حالياً. يرجى المحاولة مرة أخرى.'
        );
        return;
      }
      setSubmittedEmail(check.normalized);
    } finally {
      setSubmitting(false);
    }
  };

  const handleResend = async () => {
    if (!submittedEmail || submitting || passwordResetCooldownSec > 0) return;
    setErrorAr(null);
    setResendMessageAr(null);
    setSubmitting(true);
    try {
      const res = await sendPasswordReset(submittedEmail);
      if (!res.ok) {
        setErrorAr(
          res.messageAr ??
            'تعذّر إعادة إرسال الرابط حالياً. يرجى المحاولة بعد لحظات.'
        );
        return;
      }
      setResendMessageAr(
        res.messageAr ?? 'تم إرسال رابط استعادة جديد إلى بريدك الإلكتروني.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-[100dvh] max-w-5xl mx-auto px-4 sm:px-6 md:px-10 pb-bottom-stack">
      <SubPageHeader title="استعادة كلمة المرور" onBack={onBackToSignIn} />

      <div className="max-w-lg mx-auto pt-4 sm:pt-8">
        <AnimatePresence mode="wait">
          {!submittedEmail ? (
            <motion.section
              key="forgot-form"
              initial={{opacity: 0, y: 8}}
              animate={{opacity: 1, y: 0}}
              exit={{opacity: 0, y: -6}}
              transition={{duration: 0.2}}
              className="bg-sheet border border-hairline rounded-2xl p-6 sm:p-8 space-y-6"
            >
              <div className="flex flex-col items-center text-center space-y-3">
                <MidadLogo size={26} variant="lockup" />
                <div className="space-y-1.5 pt-1">
                  <h2 className="font-editorial text-2xl font-bold text-ink">
                    استعادة كلمة المرور
                  </h2>
                  <p className="text-xs sm:text-sm text-ink-secondary leading-[1.9] max-w-md">
                    أدخل البريد الإلكتروني المرتبط بحسابك، وسنرسل لك رابطاً آمناً
                    لتعيين كلمة مرور جديدة.
                  </p>
                </div>
              </div>

              <form onSubmit={handleSubmit} noValidate className="space-y-4">
                <div className="space-y-1.5">
                  <label
                    htmlFor="forgot-password-email"
                    className="block text-xs font-medium text-ink-secondary"
                  >
                    البريد الإلكتروني
                  </label>
                  <input
                    id="forgot-password-email"
                    type="email"
                    dir="ltr"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      if (errorAr) setErrorAr(null);
                    }}
                    placeholder="name@example.com"
                    className={`${inputBase} text-left`}
                  />
                </div>

                {errorAr && (
                  <p
                    role="alert"
                    className="p-3 rounded-lg border border-red-500/35 bg-red-500/10 text-xs text-danger leading-relaxed"
                  >
                    {errorAr}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={submitting || passwordResetCooldownSec > 0}
                  className="w-full min-h-[50px] rounded-lg bg-[var(--midad-accent)] text-[var(--midad-on-accent)] text-sm font-medium inline-flex items-center justify-center gap-2 hover:opacity-90 disabled:opacity-55 transition-opacity cursor-pointer"
                >
                  {submitting && (
                    <Loader2 size={16} strokeWidth={1.8} className="animate-spin" />
                  )}
                  <span>
                    {submitting
                      ? 'جارٍ الإرسال...'
                      : passwordResetCooldownSec > 0
                        ? `إعادة المحاولة بعد ${formatMushafNumber(passwordResetCooldownSec, useArabicIndic)} ثانية`
                        : 'إرسال رابط الاستعادة'}
                  </span>
                </button>
              </form>

              <div className="pt-2 border-t border-hairline flex justify-center">
                <button
                  type="button"
                  onClick={onBackToSignIn}
                  className="min-h-[44px] px-4 inline-flex items-center gap-2 text-xs text-ink-secondary hover:text-accent transition-colors cursor-pointer"
                >
                  <ArrowRight size={14} strokeWidth={1.6} />
                  <span>العودة إلى تسجيل الدخول</span>
                </button>
              </div>
            </motion.section>
          ) : (
            <motion.section
              key="forgot-sent"
              initial={{opacity: 0, y: 8}}
              animate={{opacity: 1, y: 0}}
              exit={{opacity: 0, y: -6}}
              transition={{duration: 0.2}}
              className="bg-sheet border border-hairline rounded-2xl p-6 sm:p-8 space-y-6"
            >
              <div className="flex flex-col items-center text-center space-y-3.5">
                <MidadLogo size={26} variant="lockup" />
                <span className="w-12 h-12 rounded-xl bg-accent-soft/75 border border-[var(--midad-accent)]/35 flex items-center justify-center text-accent">
                  <MailCheck size={22} strokeWidth={1.5} />
                </span>
                <div className="space-y-2">
                  <h2 className="font-editorial text-2xl font-bold text-ink">
                    أُرسل رابط الاستعادة
                  </h2>
                  <p className="text-xs sm:text-sm text-ink-secondary leading-[1.9]">
                    إذا كان البريد الإلكتروني{' '}
                    <span
                      dir="ltr"
                      className="bidi-ltr font-mono-tabular text-ink font-medium inline-block"
                    >
                      {submittedEmail}
                    </span>{' '}
                    مسجّلاً لدينا، فستصل رسالة إعادة تعيين كلمة المرور خلال لحظات.
                  </p>
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-canvas border border-hairline text-xs text-ink-secondary leading-[1.85]">
                إذا لم تجد الرسالة في صندوق الوارد خلال دقيقتين، يُرجى التحقق من مجلد{' '}
                <strong className="text-ink font-medium">البريد غير المرغوب فيه</strong>.
              </div>

              {resendMessageAr && (
                <div
                  role="status"
                  aria-live="polite"
                  className="p-3 rounded-lg border border-[var(--midad-accent)]/45 bg-accent-soft/45 text-xs text-ink flex items-center gap-2 leading-relaxed"
                >
                  <Check size={15} strokeWidth={1.8} className="text-accent shrink-0" />
                  <span>{resendMessageAr}</span>
                </div>
              )}

              {errorAr && (
                <p
                  role="alert"
                  className="p-3 rounded-lg border border-red-500/35 bg-red-500/10 text-xs text-danger leading-relaxed"
                >
                  {errorAr}
                </p>
              )}

              <div className="space-y-3">
                <button
                  type="button"
                  disabled={submitting || passwordResetCooldownSec > 0}
                  onClick={() => void handleResend()}
                  className="w-full min-h-[48px] px-4 rounded-lg border border-hairline-strong bg-canvas text-sm text-ink inline-flex items-center justify-center gap-2 hover:bg-[var(--midad-hover)] disabled:opacity-55 transition-colors cursor-pointer"
                >
                  <RefreshCw
                    size={15}
                    strokeWidth={1.6}
                    className={submitting ? 'animate-spin' : ''}
                  />
                  <span>
                    {submitting
                      ? 'جارٍ إعادة الإرسال...'
                      : passwordResetCooldownSec > 0
                        ? `إعادة إرسال الرابط بعد ${formatMushafNumber(passwordResetCooldownSec, useArabicIndic)} ثانية`
                        : 'إعادة إرسال رابط الاستعادة'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={onBackToSignIn}
                  className="w-full min-h-[50px] rounded-lg bg-[var(--midad-accent)] text-[var(--midad-on-accent)] text-sm font-medium hover:opacity-90 transition-opacity cursor-pointer"
                >
                  العودة إلى تسجيل الدخول
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setSubmittedEmail(null);
                    setResendMessageAr(null);
                    setErrorAr(null);
                  }}
                  className="w-full min-h-[44px] text-xs text-ink-muted hover:text-ink transition-colors cursor-pointer"
                >
                  استخدام بريد إلكتروني آخر
                </button>
              </div>
            </motion.section>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
};
