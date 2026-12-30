import React, {useState} from 'react';
import {AnimatePresence, motion} from 'framer-motion';
import {Eye, EyeOff, Lock, ShieldCheck, Trash2, X} from 'lucide-react';
import type {LocalDataSummary, SyncMergeMode} from '../../../services/cloudSyncService';
import {formatMushafNumber} from '../../../utils';

interface ModalShellProps {
  open: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}

const ModalShell: React.FC<ModalShellProps> = ({open, title, onClose, children}) => {
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-label={title}
          initial={{opacity: 0}}
          animate={{opacity: 1}}
          exit={{opacity: 0}}
          transition={{duration: 0.18}}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-[2px]"
          onClick={onClose}
        >
          <motion.div
            initial={{opacity: 0, y: 12, scale: 0.98}}
            animate={{opacity: 1, y: 0, scale: 1}}
            exit={{opacity: 0, y: 8, scale: 0.98}}
            transition={{duration: 0.2, ease: [0.22, 1, 0.36, 1]}}
            className="w-full max-w-md rounded-2xl bg-sheet border border-hairline-strong p-6 space-y-5 shadow-[0_24px_60px_rgba(0,0,0,0.45)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4">
              <h2 className="font-editorial text-xl font-bold text-ink leading-snug">
                {title}
              </h2>
              <button
                type="button"
                aria-label="إغلاق النافذة"
                onClick={onClose}
                className="w-9 h-9 rounded-lg flex items-center justify-center text-ink-muted hover:text-ink hover:bg-[var(--midad-hover)] transition-colors cursor-pointer shrink-0"
              >
                <X size={18} strokeWidth={1.6} />
              </button>
            </div>
            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

export const MergeDataModal: React.FC<{
  open: boolean;
  localSummary: LocalDataSummary;
  cloudCount: number;
  useArabicIndic: boolean;
  busy: boolean;
  onChoose: (mode: SyncMergeMode) => void;
  onClose: () => void;
}> = ({open, localSummary, cloudCount, useArabicIndic, busy, onChoose, onClose}) => {
  return (
    <ModalShell open={open} title="لديك بيانات قراءة محلية" onClose={onClose}>
      <div className="space-y-4">
        <p className="text-sm text-ink-secondary leading-[1.85]">
          وجدنا على هذا الجهاز{' '}
          <strong className="text-ink font-medium">
            {formatMushafNumber(localSummary.bookmarks, useArabicIndic)} فواصل
          </strong>
          ،{' '}
          <strong className="text-ink font-medium">
            {formatMushafNumber(localSummary.notes, useArabicIndic)} تأمّلات
          </strong>
          ،{' '}
          <strong className="text-ink font-medium">
            {formatMushafNumber(localSummary.khatma, useArabicIndic)} ختمات
          </strong>
          ، و{' '}
          <strong className="text-ink font-medium">
            {formatMushafNumber(localSummary.hifz, useArabicIndic)} عناصر حفظ
          </strong>
          {cloudCount > 0
            ? ` (ومقابل ${formatMushafNumber(cloudCount, useArabicIndic)} سجل في حسابك السحابي).`
            : '.'}
        </p>

        <div className="space-y-2.5 pt-1">
          <button
            type="button"
            disabled={busy}
            onClick={() => onChoose('merge')}
            className="w-full min-h-[50px] px-4 rounded-lg bg-[var(--midad-accent)] text-[var(--midad-on-accent)] text-sm font-medium hover:opacity-90 disabled:opacity-60 transition-opacity cursor-pointer"
          >
            دمج بياناتي الحالية مع الحساب
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => onChoose('cloud-only')}
            className="w-full min-h-[48px] px-4 rounded-lg border border-hairline-strong bg-canvas text-sm text-ink hover:bg-[var(--midad-hover)] disabled:opacity-60 transition-colors cursor-pointer"
          >
            استخدام بيانات الحساب فقط
          </button>
        </div>
        <p className="text-xs text-ink-muted leading-relaxed">
          الدمج آمن تماماً: يحتفظ بكل سجل ويُبقي النسخة الأحدث تلقائياً دون فقدان أي فاصل أو خاطرة.
        </p>
      </div>
    </ModalShell>
  );
};

export const SignOutModal: React.FC<{
  open: boolean;
  busy: boolean;
  onConfirm: (clearLocalData: boolean) => void;
  onClose: () => void;
}> = ({open, busy, onConfirm, onClose}) => {
  return (
    <ModalShell open={open} title="تأكيد تسجيل الخروج" onClose={onClose}>
      <div className="space-y-4">
        <p className="text-sm text-ink-secondary leading-[1.85]">
          كيف تفضّل التعامل مع الفواصل والملاحظات المحفوظة على هذا الجهاز عند تسجيل الخروج؟
        </p>
        <div className="space-y-2.5 pt-1">
          <button
            type="button"
            disabled={busy}
            onClick={() => onConfirm(false)}
            className="w-full min-h-[50px] px-4 rounded-lg bg-[var(--midad-accent)] text-[var(--midad-on-accent)] text-sm font-medium hover:opacity-90 disabled:opacity-60 transition-opacity cursor-pointer"
          >
            إبقاء بيانات القراءة على هذا الجهاز
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => onConfirm(true)}
            className="w-full min-h-[48px] px-4 rounded-lg border border-hairline-strong bg-canvas text-sm text-ink hover:bg-[var(--midad-hover)] disabled:opacity-60 transition-colors cursor-pointer"
          >
            مسح بيانات الحساب من هذا الجهاز
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="w-full min-h-[44px] text-xs text-ink-muted hover:text-ink transition-colors cursor-pointer"
          >
            إلغاء والبقاء مسجلاً
          </button>
        </div>
      </div>
    </ModalShell>
  );
};

export const DeleteAccountModal: React.FC<{
  open: boolean;
  busy: boolean;
  errorAr: string | null;
  onConfirm: (currentPassword: string) => void;
  onClose: () => void;
}> = ({open, busy, errorAr, onConfirm, onClose}) => {
  const [password, setPassword] = useState('');
  const [showPwd, setShowPwd] = useState(false);

  const handleClose = () => {
    setPassword('');
    setShowPwd(false);
    onClose();
  };

  return (
    <ModalShell open={open} title="حذف الحساب نهائياً" onClose={handleClose}>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          onConfirm(password);
        }}
      >
        <div className="p-3.5 rounded-lg border border-red-500/35 bg-red-500/10 text-xs text-ink-secondary leading-[1.8]">
          سيُحذف حسابك وجميع بياناتك السحابية (الفواصل، الملاحظات، الختمة، الحفظ، والإعدادات)
          نهائياً ولا يمكن التراجع عن هذا الإجراء.
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="delete-confirm-password"
            className="block text-xs font-medium text-ink-secondary"
          >
            أدخل كلمة المرور الحالية لتأكيد هويتك
          </label>
          <div className="relative">
            <input
              id="delete-confirm-password"
              type={showPwd ? 'text' : 'password'}
              dir="ltr"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full min-h-[48px] text-[16px] text-left rounded-lg bg-canvas border border-hairline-strong pl-4 pr-12 text-ink placeholder:text-ink-muted/60 focus:outline-none focus:border-[var(--midad-accent)]"
              placeholder="••••••••"
            />
            <button
              type="button"
              aria-label={showPwd ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
              onClick={() => setShowPwd((prev) => !prev)}
              className="absolute inset-y-0 right-0 w-12 flex items-center justify-center text-ink-muted hover:text-ink cursor-pointer"
            >
              {showPwd ? <EyeOff size={18} strokeWidth={1.5} /> : <Eye size={18} strokeWidth={1.5} />}
            </button>
          </div>
        </div>

        {errorAr && (
          <p role="alert" className="text-xs text-danger leading-relaxed">
            {errorAr}
          </p>
        )}

        <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
          <button
            type="submit"
            disabled={busy || !password}
            className="flex-1 min-h-[48px] inline-flex items-center justify-center gap-2 rounded-lg border border-red-500/60 bg-red-600/85 text-white text-sm font-medium hover:bg-red-600 disabled:opacity-55 transition-colors cursor-pointer"
          >
            <Trash2 size={15} strokeWidth={1.6} />
            <span>{busy ? 'جارٍ الحذف...' : 'حذف الحساب نهائياً'}</span>
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={handleClose}
            className="min-h-[48px] px-5 rounded-lg border border-hairline-strong bg-canvas text-sm text-ink hover:bg-[var(--midad-hover)] transition-colors cursor-pointer"
          >
            إلغاء
          </button>
        </div>
      </form>
    </ModalShell>
  );
};

export const PrivacyPromiseModal: React.FC<{
  open: boolean;
  onClose: () => void;
}> = ({open, onClose}) => {
  return (
    <ModalShell open={open} title="ميثاق الخصوصية في مِداد" onClose={onClose}>
      <div className="space-y-4 text-sm text-ink-secondary leading-[1.9]">
        <div className="flex items-start gap-3">
          <ShieldCheck size={18} strokeWidth={1.5} className="text-accent shrink-0 mt-1" />
          <p>
            إنشاء الحساب اختياري تماماً. يمكنك استخدام المصحف والتلاوات والتفسير والختمة والحفظ
            بنسبة ١٠٠٪ كزائر دون تسجيل أي بيانات.
          </p>
        </div>
        <div className="flex items-start gap-3">
          <Lock size={18} strokeWidth={1.5} className="text-accent shrink-0 mt-1" />
          <p>
            عند تفعيل الحساب، تُحفظ بيانات قراءتك فقط (الفواصل، الملاحظات، الختمة، الحفظ، وإعدادات
            القراءة) لأجل المزامنة بين أجهزتك — بلا إعلانات، بلا تحليلات تتبع، وبلا مشاركة مع أي طرف
            ثالث.
          </p>
        </div>
        <p className="text-xs text-ink-muted border-t border-hairline pt-3">
          يمكنك في أي وقت تصدير بياناتك أو حذف حسابك وكافة بياناته السحابية نهائياً من صفحة حسابك.
        </p>
        <button
          type="button"
          onClick={onClose}
          className="w-full min-h-[46px] rounded-lg bg-[var(--midad-accent)] text-[var(--midad-on-accent)] text-sm font-medium hover:opacity-90 transition-opacity cursor-pointer"
        >
          حسناً، فهمت
        </button>
      </div>
    </ModalShell>
  );
};
