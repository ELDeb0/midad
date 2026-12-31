import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  AlertCircle,
  Check,
  ChevronDown,
  ChevronUp,
  ImagePlus,
  Loader2,
  Lock,
  ShieldCheck,
  Trash2,
  Upload,
  User as UserIcon,
} from 'lucide-react';
import {MidadLogo} from '../../components/brand/MidadBrand';
import {SubPageHeader} from '../../components/layout/SubPageHeader';
import {getFirebaseRuntime} from '../../config/firebase';
import {useAuth} from '../account';
import {useNetworkStatus} from '../../hooks/useNetworkStatus';
import {formatMushafNumber} from '../../utils';
import type {DeceasedGender} from '../../data/deceasedDuas';
import {
  SadaqahImageError,
  processMemorialPhoto,
  type ProcessedMemorialImage,
} from '../../services/sadaqahImage';
import {MemorialCard} from './components/MemorialCard';
import {
  SadaqahServiceError,
  deleteSadaqahSubmission,
  fetchMySadaqahSubmissions,
  loadSubmitterIdentitySnapshot,
  submitSadaqahEntry,
  type SadaqahSubmissionRecord,
  type SadaqahSubmissionStatus,
  type SubmitterIdentitySnapshot,
} from './services/sadaqahService';
import {
  SADAQAH_NAME_MAX,
  SADAQAH_SHORT_DUA_MAX,
  checkSadaqahFillTimeGuard,
  clearSadaqahDraft,
  evaluateSadaqahRateLimit,
  loadSadaqahDraft,
  readSadaqahRateTimestamps,
  recordSadaqahSubmissionTimestamp,
  saveSadaqahDraft,
  validateDeceasedName,
  validateShortDua,
} from './utils/sadaqahValidation';

export interface SadaqahSubmitPageProps {
  useArabicIndic: boolean;
  onBack: () => void;
  onBackToWall: () => void;
  onNavigateToAccount: (tab: 'signin' | 'signup', redirect?: string) => void;
  onToast?: (msg: string) => void;
}

const STATUS_META: Record<
  SadaqahSubmissionStatus,
  {labelAr: string; className: string}
> = {
  pending: {
    labelAr: 'قيد المراجعة',
    className: 'border-hairline-strong bg-canvas text-ink-secondary',
  },
  approved: {
    labelAr: 'تمت الموافقة ومنشور',
    className: 'border-[var(--midad-accent)]/45 bg-accent-soft/65 text-accent',
  },
  rejected: {
    labelAr: 'لم يُقبل',
    className: 'border-[#E07A5F]/40 bg-[#E07A5F]/10 text-[#E07A5F]',
  },
};

export const SadaqahSubmitPage: React.FC<SadaqahSubmitPageProps> = ({
  useArabicIndic,
  onBack,
  onBackToWall,
  onNavigateToAccount,
  onToast,
}) => {
  const {authReady, user, profile} = useAuth();
  const {isOnline} = useNetworkStatus();

  const initialDraft = useMemo(() => loadSadaqahDraft(), []);
  const mountedAtRef = useRef<number>(Date.now());
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const submissionsRef = useRef<HTMLElement | null>(null);

  const [deceasedName, setDeceasedName] = useState(initialDraft?.deceasedName ?? '');
  const [deceasedGender, setDeceasedGender] = useState<DeceasedGender>(
    initialDraft?.deceasedGender ?? 'male'
  );
  const [shortDua, setShortDua] = useState(initialDraft?.shortDua ?? '');
  const [consentConfirmed, setConsentConfirmed] = useState(
    initialDraft?.consentConfirmed ?? false
  );
  const [honeypot, setHoneypot] = useState('');

  // Photo processing state
  const [rawFile, setRawFile] = useState<File | null>(null);
  const [verticalFocus, setVerticalFocus] = useState<number>(0.25);
  const [processedPhoto, setProcessedPhoto] = useState<ProcessedMemorialImage | null>(null);
  const [processingPhoto, setProcessingPhoto] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);

  // Mobile preview disclosure
  const [mobilePreviewOpen, setMobilePreviewOpen] = useState(false);

  // Submission state
  const [submitting, setSubmitting] = useState(false);
  const [submittedDone, setSubmittedDone] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<{
    deceasedName?: string;
    shortDua?: string;
    photo?: string;
    consent?: string;
  }>({});

  // Identity snapshot & owner's private status list
  const [submitter, setSubmitter] = useState<SubmitterIdentitySnapshot | null>(null);
  const [mySubmissions, setMySubmissions] = useState<SadaqahSubmissionRecord[]>([]);
  const [loadingMine, setLoadingMine] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<SadaqahSubmissionRecord | null>(null);
  const [deleting, setDeleting] = useState(false);

  const refreshMySubmissions = useCallback(async (uid: string) => {
    setLoadingMine(true);
    try {
      const list = await fetchMySadaqahSubmissions(uid);
      setMySubmissions(list);
    } catch {
      // Quiet fallback — keep prior state
    } finally {
      setLoadingMine(false);
    }
  }, []);

  useEffect(() => {
    if (!user) {
      setSubmitter(null);
      setMySubmissions([]);
      return;
    }
    mountedAtRef.current = Date.now();
    let cancelled = false;
    const runtime = getFirebaseRuntime();
    void loadSubmitterIdentitySnapshot(user, runtime?.db ?? null).then((snap) => {
      if (!cancelled) setSubmitter(snap);
    });
    void refreshMySubmissions(user.uid);
    return () => {
      cancelled = true;
    };
  }, [user, profile?.displayName, refreshMySubmissions]);

  // Persist text draft locally (never stores photos or submitter PII)
  useEffect(() => {
    if (!user || submittedDone) return;
    if (!deceasedName.trim() && !shortDua.trim()) return;
    const timer = window.setTimeout(() => {
      saveSadaqahDraft({
        deceasedName,
        deceasedGender,
        shortDua,
        consentConfirmed,
      });
    }, 350);
    return () => window.clearTimeout(timer);
  }, [user, deceasedName, deceasedGender, shortDua, consentConfirmed, submittedDone]);

  // Re-encode cleanly whenever file or vertical crop focus changes (EXIF stripped!)
  const encodeFile = useCallback(async (file: File, focus: number) => {
    setProcessingPhoto(true);
    setPhotoError(null);
    setFieldErrors((prev) => ({...prev, photo: undefined}));
    try {
      const result = await processMemorialPhoto(file, focus);
      setProcessedPhoto(result);
    } catch (err) {
      setProcessedPhoto(null);
      setPhotoError(
        err instanceof SadaqahImageError
          ? err.message
          : 'تعذّر معالجة الصورة المختارة. يرجى اختيار صورة JPG أو PNG أو WebP.'
      );
    } finally {
      setProcessingPhoto(false);
    }
  }, []);

  const handleFileChosen = (file: File | null | undefined) => {
    if (!file) return;
    setRawFile(file);
    void encodeFile(file, verticalFocus);
  };

  useEffect(() => {
    if (!rawFile) return;
    const timer = window.setTimeout(() => {
      void encodeFile(rawFile, verticalFocus);
    }, 160);
    return () => window.clearTimeout(timer);
  }, [rawFile, verticalFocus, encodeFile]);

  const handleResetForm = () => {
    mountedAtRef.current = Date.now();
    setDeceasedName('');
    setDeceasedGender('male');
    setShortDua('');
    setConsentConfirmed(false);
    setRawFile(null);
    setProcessedPhoto(null);
    setVerticalFocus(0.25);
    setPhotoError(null);
    setFormError(null);
    setFieldErrors({});
    setHoneypot('');
    setSubmittedDone(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || !user) return;

    setFormError(null);
    setFieldErrors({});

    // Honeypot silent drop
    if (honeypot.trim().length > 0) {
      clearSadaqahDraft();
      setSubmittedDone(true);
      return;
    }

    // Fill-time guard (>= 2.5s)
    const fill = checkSadaqahFillTimeGuard(mountedAtRef.current);
    if (!fill.ok) {
      setFormError('يرجى التمهّل لحظة ومراجعة المعاينة قبل الإرسال.');
      return;
    }

    // Client-side per-account rate limit (60s cooldown + 3/24h)
    const rate = evaluateSadaqahRateLimit(readSadaqahRateTimestamps(user.uid));
    if (!rate.allowed) {
      if (rate.dailyExceeded) {
        setFormError(
          `تم بلوغ الحد اليومي للإرسال (٣ طلبات خلال ٢٤ ساعة). يرجى المحاولة بعد نحو ${formatMushafNumber(rate.remainingWaitHours, useArabicIndic)} ساعة.`
        );
      } else {
        setFormError(
          `يرجى الانتظار ${formatMushafNumber(rate.remainingCooldownSec, useArabicIndic)} ثانية قبل إرسال طلب جديد.`
        );
      }
      return;
    }

    const nameRes = validateDeceasedName(deceasedName);
    const duaRes = validateShortDua(shortDua);
    const nextErrs: typeof fieldErrors = {};
    if (!nameRes.valid && nameRes.errorAr) nextErrs.deceasedName = nameRes.errorAr;
    if (!duaRes.valid && duaRes.errorAr) nextErrs.shortDua = duaRes.errorAr;
    if (!processedPhoto?.dataUrl) {
      nextErrs.photo = 'يرجى رفع صورة محترمة ولائقة للمتوفى.';
    }
    if (!consentConfirmed) {
      nextErrs.consent = 'يرجى تأكيد الإقرار بإذن الأسرة قبل إرسال الطلب.';
    }
    if (Object.keys(nextErrs).length > 0) {
      setFieldErrors(nextErrs);
      return;
    }

    if (!isOnline) {
      saveSadaqahDraft({
        deceasedName: nameRes.normalized,
        deceasedGender,
        shortDua: duaRes.normalized,
        consentConfirmed,
      });
      setFormError(
        'أنت غير متصل بالإنترنت — حُفظت بياناتك النصية محلياً لإرسالها عند عودة الاتصال.'
      );
      return;
    }

    setSubmitting(true);
    try {
      await submitSadaqahEntry({
        deceasedName: nameRes.normalized,
        deceasedGender,
        shortDua: duaRes.normalized,
        photoDataUrl: processedPhoto!.dataUrl,
        consentConfirmed,
      });
      recordSadaqahSubmissionTimestamp(user.uid);
      clearSadaqahDraft();
      setSubmittedDone(true);
      await refreshMySubmissions(user.uid);
      onToast?.('تم استلام طلبك للمراجعة بنجاح');
    } catch (err) {
      setFormError(
        err instanceof SadaqahServiceError
          ? err.message
          : 'حدث عارض مؤقت أثناء الإرسال. يرجى المحاولة بعد لحظات.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || !user || deleting) return;
    setDeleting(true);
    try {
      await deleteSadaqahSubmission(deleteTarget.id);
      setMySubmissions((prev) => prev.filter((item) => item.id !== deleteTarget.id));
      setDeleteTarget(null);
      onToast?.('حُذف الطلب بنجاح');
    } catch {
      onToast?.('تعذّر حذف الطلب حالياً؛ يرجى المحاولة لاحقاً');
    } finally {
      setDeleting(false);
    }
  };

  // 1. Auth hydration skeleton
  if (!authReady) {
    return (
      <div
        dir="rtl"
        className="max-w-5xl mx-auto px-4 sm:px-6 md:px-10 pb-bottom-stack space-y-6"
      >
        <SubPageHeader title="إضافة شخص متوفى" onBack={onBack} />
        <div
          role="status"
          aria-busy="true"
          className="h-72 rounded-2xl border border-hairline bg-sheet animate-pulse"
        />
      </div>
    );
  }

  // 2. Mandatory Auth Gate (when signed out)
  if (!user) {
    return (
      <div
        dir="rtl"
        className="max-w-2xl mx-auto px-4 sm:px-6 md:px-10 pb-bottom-stack space-y-6"
      >
        <SubPageHeader title="إضافة شخص متوفى" onBack={onBack} />
        <section
          aria-labelledby="sadaqah-auth-gate-title"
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
              id="sadaqah-auth-gate-title"
              className="font-editorial text-2xl sm:text-[26px] font-bold text-ink leading-snug"
            >
              تسجيل الدخول مطلوب لإضافة حالة صدقة جارية
            </h2>
            <p className="text-sm text-ink-secondary leading-relaxed">
              حرصاً على خصوصية الأسر وموثوقية الطلبات ومراجعتها قبل النشر، يُرجى تسجيل الدخول أو إنشاء حساب أولاً. تصفّح الأدعية والبطاقات المنشورة يظل متاحاً للجميع بدون حساب.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => onNavigateToAccount('signin', '/sadaqah/submit')}
              className="inline-flex min-h-[48px] items-center justify-center rounded-xl bg-[var(--midad-accent)] px-7 text-sm font-medium text-[var(--midad-on-accent)] hover:opacity-90 transition-opacity cursor-pointer"
            >
              تسجيل الدخول
            </button>
            <button
              type="button"
              onClick={() => onNavigateToAccount('signup', '/sadaqah/submit')}
              className="inline-flex min-h-[48px] items-center justify-center rounded-xl border border-hairline-strong bg-canvas px-6 text-sm font-medium text-ink hover:bg-[var(--midad-hover)] transition-colors cursor-pointer"
            >
              إنشاء حساب جديد
            </button>
          </div>

          <div>
            <button
              type="button"
              onClick={onBackToWall}
              className="inline-flex min-h-[44px] items-center justify-center px-4 text-xs sm:text-sm text-ink-muted hover:text-ink transition-colors cursor-pointer"
            >
              العودة إلى الصدقة الجارية
            </button>
          </div>
        </section>
      </div>
    );
  }

  const effectiveSubmitterName =
    submitter?.displayName || profile?.displayName || user.displayName || 'مستخدم مِداد';
  const effectiveSubmitterEmail = submitter?.email || user.email || '';

  const previewNode = (
    <MemorialCard
      deceasedName={deceasedName}
      deceasedGender={deceasedGender}
      shortDua={shortDua}
      photoSrc={processedPhoto?.dataUrl}
      objectPositionY={verticalFocus}
      isPreview
    />
  );

  return (
    <div
      dir="rtl"
      className="mx-auto w-full max-w-5xl px-4 sm:px-6 md:px-10 pb-bottom-stack space-y-8"
    >
      <SubPageHeader
        title="إضافة شخص متوفى"
        subtitle="تُراجع كل حالة بعناية لحفظ الخصوصية وكرامة المتوفى قبل ظهورها للعامة."
        onBack={onBack}
      />

      {submittedDone ? (
        <section
          role="status"
          aria-live="polite"
          className="max-w-2xl mx-auto rounded-2xl border border-hairline bg-sheet p-7 sm:p-10 text-center space-y-6"
        >
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full border border-[var(--midad-accent)]/55 bg-accent-soft text-accent">
            <Check size={24} strokeWidth={1.6} />
          </div>
          <div className="space-y-2">
            <h2 className="font-editorial text-2xl sm:text-3xl font-bold text-ink">
              تم استلام طلبك بنجاح — سيُراجع قبل النشر بإذن الله
            </h2>
            <p className="text-sm text-ink-secondary leading-relaxed max-w-md mx-auto">
              جزاكم الله خيراً ورحم فقيدكم رحمة واسعة. يمكنك متابعة حالة طلبك أدناه في قسم «طلباتي المرسلة».
            </p>
          </div>
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={onBackToWall}
              className="inline-flex min-h-[48px] items-center justify-center rounded-xl bg-[var(--midad-accent)] px-7 text-sm font-medium text-[var(--midad-on-accent)] hover:opacity-90 transition-opacity cursor-pointer"
            >
              العودة للصدقة الجارية
            </button>
            <button
              type="button"
              onClick={() => {
                handleResetForm();
                submissionsRef.current?.scrollIntoView({behavior: 'smooth'});
              }}
              className="inline-flex min-h-[48px] items-center justify-center rounded-xl border border-hairline-strong bg-canvas px-6 text-sm font-medium text-ink hover:bg-[var(--midad-hover)] transition-colors cursor-pointer"
            >
              عرض طلباتي
            </button>
          </div>
        </section>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Mobile Collapsible Preview Toggle */}
          <div className="lg:hidden rounded-2xl border border-hairline bg-sheet overflow-hidden">
            <button
              type="button"
              aria-expanded={mobilePreviewOpen}
              onClick={() => setMobilePreviewOpen((v) => !v)}
              className="flex min-h-[52px] w-full items-center justify-between px-4 text-sm font-medium text-ink cursor-pointer"
            >
              <span>معاينة البطاقة كما ستظهر بعد الموافقة</span>
              {mobilePreviewOpen ? (
                <ChevronUp size={17} strokeWidth={1.5} className="text-accent" />
              ) : (
                <ChevronDown size={17} strokeWidth={1.5} className="text-accent" />
              )}
            </button>
            {mobilePreviewOpen && (
              <div className="border-t border-hairline p-4 bg-canvas/50">{previewNode}</div>
            )}
          </div>

          {/* Form Column (RTL Start) */}
          <form
            onSubmit={(e) => void handleSubmit(e)}
            noValidate
            className="lg:col-span-7 rounded-2xl border border-hairline bg-sheet p-5 sm:p-7 space-y-6"
          >
            {/* Hidden Honeypot */}
            <div
              aria-hidden="true"
              style={{
                position: 'absolute',
                width: '1px',
                height: '1px',
                overflow: 'hidden',
                clip: 'rect(0, 0, 0, 0)',
                pointerEvents: 'none',
              }}
            >
              <label htmlFor="sadaqah-website-hp">Website</label>
              <input
                id="sadaqah-website-hp"
                type="text"
                tabIndex={-1}
                autoComplete="off"
                value={honeypot}
                onChange={(e) => setHoneypot(e.target.value)}
              />
            </div>

            {/* Read-only Private Submitter Identity Strip */}
            <section
              aria-label="بيانات مرسل الطلب"
              className="rounded-xl border border-hairline bg-canvas/65 p-4 space-y-2"
            >
              <div className="flex items-center gap-2 text-xs font-medium text-ink-secondary">
                <UserIcon size={14} strokeWidth={1.45} className="text-accent shrink-0" />
                <span>بيانات المرسل (خاصة للإدارة فقط — لا تظهر للعامة)</span>
              </div>
              <div className="border-t border-hairline pt-2.5 space-y-0.5">
                <p className="text-sm font-medium text-ink truncate">{effectiveSubmitterName}</p>
                <p
                  dir="ltr"
                  className="bidi-ltr text-right text-xs text-ink-muted font-mono-tabular truncate"
                >
                  {effectiveSubmitterEmail}
                </p>
              </div>
            </section>

            {/* Full Deceased Name */}
            <div className="space-y-2">
              <div className="flex items-baseline justify-between gap-2">
                <label htmlFor="sadaqah-deceased-name" className="text-sm font-medium text-ink">
                  اسم المتوفى كاملاً <span className="text-accent">*</span>
                </label>
                <span className="text-xs font-mono-tabular text-ink-muted">
                  {formatMushafNumber(deceasedName.trim().length, useArabicIndic)} /{' '}
                  {formatMushafNumber(SADAQAH_NAME_MAX, useArabicIndic)}
                </span>
              </div>
              <input
                id="sadaqah-deceased-name"
                type="text"
                required
                maxLength={SADAQAH_NAME_MAX}
                value={deceasedName}
                onChange={(e) => {
                  setDeceasedName(e.target.value);
                  if (fieldErrors.deceasedName) {
                    setFieldErrors((p) => ({...p, deceasedName: undefined}));
                  }
                }}
                placeholder="مثال: محمد عبد الله السيد"
                aria-invalid={Boolean(fieldErrors.deceasedName)}
                className="w-full min-h-[48px] rounded-xl border border-hairline-strong bg-canvas px-4 text-base text-ink placeholder:text-ink-muted/65 focus:border-[var(--midad-accent)] focus:outline-none"
              />
              {fieldErrors.deceasedName && (
                <p role="alert" className="flex items-center gap-1.5 text-xs text-[#E07A5F]">
                  <AlertCircle size={13} strokeWidth={1.6} className="shrink-0" />
                  <span>{fieldErrors.deceasedName}</span>
                </p>
              )}
            </div>

            {/* Gender Prayer Form */}
            <fieldset className="space-y-2">
              <legend className="text-sm font-medium text-ink">
                صيغة الدعاء <span className="text-accent">*</span>
              </legend>
              <div
                role="radiogroup"
                aria-label="اختيار صيغة الدعاء"
                className="grid grid-cols-2 gap-2"
              >
                {(
                  [
                    ['male', 'رحمه الله (ذكر)'],
                    ['female', 'رحمها الله (أنثى)'],
                  ] as const
                ).map(([val, label]) => {
                  const active = deceasedGender === val;
                  return (
                    <button
                      key={val}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => setDeceasedGender(val)}
                      className={`min-h-[48px] rounded-xl border px-3 text-sm font-medium transition-colors cursor-pointer ${
                        active
                          ? 'border-[var(--midad-accent)] bg-accent-soft text-accent'
                          : 'border-hairline bg-canvas/70 text-ink-secondary hover:border-hairline-strong hover:text-ink'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </fieldset>

            {/* Photo Upload + Privacy EXIF Re-encoding + Vertical Crop Focus */}
            <div className="space-y-3">
              <label htmlFor="sadaqah-photo-input" className="block text-sm font-medium text-ink">
                صورة المتوفى <span className="text-accent">*</span>
              </label>

              <input
                ref={fileInputRef}
                id="sadaqah-photo-input"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="sr-only"
                onChange={(e) => handleFileChosen(e.target.files?.[0])}
              />

              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragActive(true);
                }}
                onDragLeave={() => setDragActive(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragActive(false);
                  handleFileChosen(e.dataTransfer.files?.[0]);
                }}
                className={`rounded-2xl border border-dashed p-5 transition-colors ${
                  dragActive
                    ? 'border-[var(--midad-accent)] bg-accent-soft/35'
                    : 'border-hairline-strong bg-canvas/55'
                }`}
              >
                {processedPhoto ? (
                  <div className="flex flex-col sm:flex-row items-center gap-4">
                    <img
                      src={processedPhoto.dataUrl}
                      alt="معاينة الصورة المضغوطة"
                      className="h-24 w-24 rounded-xl border border-hairline object-cover shrink-0"
                    />
                    <div className="flex-1 w-full space-y-2.5 text-center sm:text-right">
                      <p className="text-xs text-ink-secondary leading-relaxed">
                        تمت معالجة الصورة وحذف بيانات الكاميرا والموقع (
                        <span className="font-mono-tabular text-accent">
                          {formatMushafNumber(Math.round(processedPhoto.byteSize / 1024), useArabicIndic)} KB
                        </span>
                        )
                      </p>

                      {/* Vertical Crop Focus Slider */}
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[11px] text-ink-muted">
                          <span>أعلى</span>
                          <span>ضبط تمركز الوجه</span>
                          <span>أسفل</span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={1}
                          step={0.05}
                          value={verticalFocus}
                          onChange={(e) => setVerticalFocus(Number(e.target.value))}
                          aria-label="ضبط موضع قص الصورة رأسياً"
                          className="midad-slider w-full"
                        />
                      </div>

                      <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          className="min-h-[44px] rounded-lg border border-hairline-strong bg-sheet px-3.5 text-xs font-medium text-ink hover:bg-[var(--midad-hover)] cursor-pointer"
                        >
                          تغيير الصورة
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setRawFile(null);
                            setProcessedPhoto(null);
                            setPhotoError(null);
                            if (fileInputRef.current) fileInputRef.current.value = '';
                          }}
                          className="min-h-[44px] rounded-lg border border-hairline bg-sheet px-3.5 text-xs text-ink-muted hover:text-[#E07A5F] cursor-pointer"
                        >
                          إزالة
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={processingPhoto}
                    onClick={() => fileInputRef.current?.click()}
                    className="w-full min-h-[120px] flex flex-col items-center justify-center gap-2.5 text-center cursor-pointer"
                  >
                    <span className="flex h-11 w-11 items-center justify-center rounded-full border border-[var(--midad-accent)]/40 bg-accent-soft/60 text-accent">
                      {processingPhoto ? (
                        <Loader2 size={18} strokeWidth={1.5} className="animate-spin" />
                      ) : (
                        <ImagePlus size={18} strokeWidth={1.45} />
                      )}
                    </span>
                    <span className="text-sm font-medium text-ink inline-flex items-center gap-1.5">
                      <Upload size={14} strokeWidth={1.45} />
                      <span>
                        {processingPhoto
                          ? 'جارٍ ضغط الصورة وتجريد بياناتها...'
                          : 'اضغط لاختيار صورة أو اسحبها هنا'}
                      </span>
                    </span>
                    <span className="text-xs text-ink-muted">
                      JPG أو PNG أو WebP فقط · تُضغط محلياً وتُحذف بيانات EXIF/GPS تلقائياً
                    </span>
                  </button>
                )}
              </div>

              {(photoError || fieldErrors.photo) && (
                <p role="alert" className="flex items-center gap-1.5 text-xs text-[#E07A5F]">
                  <AlertCircle size={13} strokeWidth={1.6} className="shrink-0" />
                  <span>{photoError || fieldErrors.photo}</span>
                </p>
              )}
            </div>

            {/* Optional Short Passing Date or Dua */}
            <div className="space-y-2">
              <div className="flex items-baseline justify-between gap-2">
                <label htmlFor="sadaqah-short-dua" className="text-sm font-medium text-ink">
                  تاريخ الوفاة أو عبارة دعاء مختصرة{' '}
                  <span className="text-xs font-normal text-ink-muted">(اختياري)</span>
                </label>
                <span className="text-xs font-mono-tabular text-ink-muted">
                  {formatMushafNumber(shortDua.trim().length, useArabicIndic)} /{' '}
                  {formatMushafNumber(SADAQAH_SHORT_DUA_MAX, useArabicIndic)}
                </span>
              </div>
              <input
                id="sadaqah-short-dua"
                type="text"
                maxLength={SADAQAH_SHORT_DUA_MAX}
                value={shortDua}
                onChange={(e) => {
                  setShortDua(e.target.value);
                  if (fieldErrors.shortDua) {
                    setFieldErrors((p) => ({...p, shortDua: undefined}));
                  }
                }}
                placeholder="مثال: توفي في رمضان ١٤٤٦ — نسألكم الدعاء"
                aria-invalid={Boolean(fieldErrors.shortDua)}
                className="w-full min-h-[48px] rounded-xl border border-hairline-strong bg-canvas px-4 text-base text-ink placeholder:text-ink-muted/65 focus:border-[var(--midad-accent)] focus:outline-none"
              />
              {fieldErrors.shortDua && (
                <p role="alert" className="flex items-center gap-1.5 text-xs text-[#E07A5F]">
                  <AlertCircle size={13} strokeWidth={1.6} className="shrink-0" />
                  <span>{fieldErrors.shortDua}</span>
                </p>
              )}
            </div>

            {/* Mandatory Family Consent Checkbox */}
            <div className="space-y-1.5">
              <label className="flex items-start gap-3 rounded-xl border border-hairline bg-canvas/60 px-4 py-3.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={consentConfirmed}
                  onChange={(e) => {
                    setConsentConfirmed(e.target.checked);
                    if (fieldErrors.consent) {
                      setFieldErrors((p) => ({...p, consent: undefined}));
                    }
                  }}
                  className="mt-1 h-4 w-4 accent-[var(--midad-accent)] shrink-0 cursor-pointer"
                />
                <span className="text-xs sm:text-[13px] text-ink-secondary leading-[1.85]">
                  أقرّ بأنني من أسرة المتوفى أو أملك إذنهم بنشر اسمه وصورته للدعاء له، وأن الصورة محترمة ولائقة، وأتفهم أنها ستُراجع قبل ظهورها للجميع.
                </span>
              </label>
              {fieldErrors.consent && (
                <p role="alert" className="flex items-center gap-1.5 text-xs text-[#E07A5F]">
                  <AlertCircle size={13} strokeWidth={1.6} className="shrink-0" />
                  <span>{fieldErrors.consent}</span>
                </p>
              )}
            </div>

            {formError && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-xl border border-[#E07A5F]/45 bg-[#E07A5F]/10 px-4 py-3 text-xs sm:text-sm text-[#E07A5F] leading-relaxed"
              >
                <AlertCircle size={16} strokeWidth={1.5} className="shrink-0 mt-0.5" />
                <span>{formError}</span>
              </div>
            )}

            <div className="pt-2 border-t border-hairline space-y-4">
              <p className="flex items-start gap-2 text-xs text-ink-muted leading-relaxed">
                <Lock size={14} strokeWidth={1.45} className="text-accent shrink-0 mt-0.5" />
                <span>
                  لا يظهر بريدك الإلكتروني أو اسمك كمُرسِل على البطاقة العامة مطلقاً.
                </span>
              </p>

              <button
                type="submit"
                disabled={submitting || processingPhoto}
                className="w-full sm:w-auto inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-[var(--midad-accent)] px-7 text-sm font-medium text-[var(--midad-on-accent)] hover:opacity-90 disabled:opacity-55 disabled:cursor-not-allowed transition-opacity cursor-pointer"
              >
                {submitting && <Loader2 size={15} strokeWidth={1.6} className="animate-spin" />}
                <span>{submitting ? 'جارٍ الإرسال للمراجعة...' : 'إرسال للمراجعة والموافقة'}</span>
              </button>
            </div>
          </form>

          {/* Live Preview Column (RTL End, Desktop Sticky) */}
          <aside
            aria-label="معاينة البطاقة كما ستظهر بعد الموافقة"
            className="hidden lg:block lg:col-span-5 lg:sticky lg:top-16 space-y-3"
          >
            <h2 className="text-xs font-medium text-ink-secondary px-1">
              معاينة البطاقة كما ستظهر بعد الموافقة
            </h2>
            {previewNode}
          </aside>
        </div>
      )}

      {/* Owner's Private Submissions Strip */}
      <section
        ref={submissionsRef}
        aria-labelledby="my-sadaqah-submissions-title"
        className="space-y-3 pt-2"
      >
        <h2
          id="my-sadaqah-submissions-title"
          className="font-editorial text-xl font-bold text-ink"
        >
          طلباتي المرسلة
        </h2>

        {loadingMine ? (
          <div className="h-24 rounded-2xl border border-hairline bg-sheet animate-pulse" />
        ) : mySubmissions.length === 0 ? (
          <p className="rounded-xl border border-hairline bg-sheet px-4 py-5 text-xs sm:text-sm text-ink-muted">
            لم تُرسل أي حالات بعد. ستظهر هنا حالة كل طلب تضيفه فور إرساله.
          </p>
        ) : (
          <ul className="space-y-3">
            {mySubmissions.map((item) => {
              const meta = STATUS_META[item.status];
              return (
                <li
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-hairline bg-sheet p-4"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    {(item.photoUrl || item.photoDataUrl) && (
                      <img
                        src={item.photoUrl || item.photoDataUrl}
                        alt={item.deceasedName}
                        className="h-12 w-12 rounded-xl border border-hairline object-cover object-top shrink-0"
                      />
                    )}
                    <div className="min-w-0 space-y-1">
                      <p className="text-sm font-medium text-ink truncate">
                        {item.deceasedName}
                      </p>
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-medium ${meta.className}`}
                        >
                          {meta.labelAr}
                        </span>
                        {item.reviewNote && (
                          <span className="text-[11px] text-ink-muted truncate max-w-xs">
                            {item.reviewNote}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setDeleteTarget(item)}
                    aria-label={`حذف طلب ${item.deceasedName}`}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-hairline bg-canvas px-3 text-xs text-ink-muted hover:border-[#E07A5F]/45 hover:text-[#E07A5F] transition-colors cursor-pointer shrink-0"
                  >
                    <Trash2 size={14} strokeWidth={1.45} />
                    <span>حذف</span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Theme-Matched Delete Confirmation Modal (ZERO window.confirm) */}
      {deleteTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="sadaqah-delete-title"
          className="fixed inset-0 z-layer-modal flex items-center justify-center bg-black/60 p-4 backdrop-blur-[2px]"
          onClick={(e) => {
            if (e.target === e.currentTarget && !deleting) setDeleteTarget(null);
          }}
        >
          <div
            dir="rtl"
            className="w-full max-w-md rounded-2xl border border-hairline bg-sheet p-6 space-y-5 shadow-[0_20px_50px_rgba(0,0,0,0.45)]"
          >
            <div className="space-y-2">
              <h3
                id="sadaqah-delete-title"
                className="font-editorial text-xl font-bold text-ink"
              >
                تأكيد حذف الطلب
              </h3>
              <p className="text-sm text-ink-secondary leading-relaxed">
                هل أنت متأكد من حذف طلب «{deleteTarget.deceasedName}»؟ لا يمكن التراجع عن هذا الإجراء.
              </p>
            </div>
            <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2.5">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
                className="min-h-[48px] rounded-xl border border-hairline bg-canvas px-5 text-sm text-ink-secondary hover:text-ink cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void handleConfirmDelete()}
                className="min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl border border-[#E07A5F]/50 bg-[#E07A5F]/15 px-5 text-sm font-medium text-[#E07A5F] hover:bg-[#E07A5F]/25 disabled:opacity-55 cursor-pointer"
              >
                {deleting && <Loader2 size={14} strokeWidth={1.6} className="animate-spin" />}
                <span>{deleting ? 'جارٍ الحذف...' : 'تأكيد الحذف'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
export default SadaqahSubmitPage;
