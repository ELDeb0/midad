import React from 'react';
import {UserPlus} from 'lucide-react';
import {useAuth} from '../../features/account';

interface AccountHeaderCtaProps {
  onOpenAccount: (tab?: 'signin' | 'signup') => void;
  compactMobile?: boolean;
}

/**
 * Calm, optional account CTA for the persistent top header bar.
 * - Signed out: crisp hairline-bordered "إنشاء حساب" button (tight padding on <= 380px).
 * - Signed in: Burnished Brass initial badge + first name on >= 420px.
 */
export const AccountHeaderCta: React.FC<AccountHeaderCtaProps> = ({
  onOpenAccount,
  compactMobile = false,
}) => {
  const {user, profile, authReady} = useAuth();

  if (authReady && user) {
    const rawName = (profile?.displayName || user.displayName || user.email || 'م').trim();
    const firstName = rawName.split(/\s+/)[0] || rawName;
    const initial = firstName.charAt(0).toUpperCase();

    return (
      <button
        type="button"
        onClick={() => onOpenAccount('signin')}
        aria-label={`حسابي: ${rawName}`}
        className="inline-flex items-center gap-2 min-h-[36px] px-1.5 min-[420px]:px-2.5 rounded-full border border-hairline bg-sheet hover:border-[var(--midad-accent)]/60 transition-colors cursor-pointer shrink-0"
      >
        <span className="w-6 h-6 rounded-full bg-[var(--midad-accent)] text-[var(--midad-on-accent)] text-[12px] font-bold inline-flex items-center justify-center shrink-0">
          {initial}
        </span>
        <span className="hidden min-[420px]:inline text-[12px] font-medium text-ink max-w-[110px] truncate">
          {firstName}
        </span>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={() => onOpenAccount('signup')}
      className={`inline-flex items-center justify-center gap-1.5 min-h-[36px] rounded-full border border-[var(--midad-accent)]/45 bg-accent-soft/35 text-accent font-medium whitespace-nowrap shrink-0 hover:bg-accent-soft transition-colors cursor-pointer ${
        compactMobile ? 'px-2.5 text-[12px]' : 'px-3.5 text-[12px]'
      }`}
    >
      <UserPlus size={13} strokeWidth={1.6} className="shrink-0" />
      <span>إنشاء حساب</span>
    </button>
  );
};
