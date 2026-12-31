import {
  addDoc,
  collection,
  doc,
  getDoc,
  serverTimestamp,
  type Firestore,
} from 'firebase/firestore';
import type {User} from 'firebase/auth';
import {getFirebaseRuntime} from '../../../config/firebase';
import {handleFirestoreError, OperationType} from '../../../services/firestoreErrorHandler';
import {
  FEEDBACK_CONTEXT_MAX,
  deriveFeedbackSenderIdentity,
  isValidFeedbackType,
  sanitizeContextRef,
  validateFeedbackMessage,
  validateFeedbackSubject,
  type FeedbackSenderGender,
  type FeedbackType,
} from '../utils/feedbackValidation';

export const MIDAD_APP_VERSION = '1.0.0';

export interface SubmitFeedbackInput {
  type: FeedbackType;
  subject: string;
  message: string;
  contextRef: string;
}

export interface SubmitFeedbackResult {
  docId: string;
  referenceCode: string;
}

export interface AuthoritativeAccountSnapshot {
  userId: string;
  senderName: string;
  contactEmail: string;
  senderGender: FeedbackSenderGender;
  emailVerified: boolean;
  needsProfileName: boolean;
}

export class FeedbackSubmissionError extends Error {
  readonly kind: 'auth' | 'offline' | 'validation' | 'permission' | 'unknown';

  constructor(
    kind: 'auth' | 'offline' | 'validation' | 'permission' | 'unknown',
    message: string
  ) {
    super(message);
    this.name = 'FeedbackSubmissionError';
    this.kind = kind;
  }
}

function isNetworkOrOfflineError(err: unknown): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return true;
  }
  const code =
    err && typeof err === 'object' && 'code' in err
      ? String((err as {code?: unknown}).code ?? '')
      : '';
  const msg = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();
  return (
    code === 'unavailable' ||
    code === 'failed-precondition' ||
    msg.includes('client is offline') ||
    msg.includes('network') ||
    msg.includes('unavailable')
  );
}

/**
 * Loads the signed-in user's authoritative identity from Firebase Auth ID token claims
 * (`email`, `email_verified`) and their `users/{uid}` profile document, with a clean
 * fallback to `user.displayName` / email prefix and `'unspecified'` gender if missing.
 */
export async function loadAuthoritativeFeedbackAccount(
  user: User,
  db: Firestore | null
): Promise<AuthoritativeAccountSnapshot> {
  let tokenEmail = user.email ?? '';
  let emailVerified = Boolean(user.emailVerified);

  try {
    const tokenResult = await user.getIdTokenResult();
    if (typeof tokenResult.claims.email === 'string') {
      tokenEmail = tokenResult.claims.email;
    }
    emailVerified = tokenResult.claims.email_verified === true;
  } catch {
    // Graceful fallback to cached User object claims when ID token fetch fails offline
  }

  let firestoreDisplayName = '';
  let rawGender: unknown = undefined;

  if (db) {
    try {
      const snap = await getDoc(doc(db, 'users', user.uid));
      if (snap.exists()) {
        const data = snap.data() as {displayName?: unknown; gender?: unknown};
        if (typeof data.displayName === 'string') {
          firestoreDisplayName = data.displayName;
        }
        rawGender = data.gender;
      }
    } catch {
      // Missing profile doc or offline cache miss -> graceful fallback to Auth displayName + 'unspecified'
    }
  }

  const identity = deriveFeedbackSenderIdentity({
    firestoreDisplayName,
    authDisplayName: user.displayName,
    tokenEmail,
    rawGender,
  });

  return {
    userId: user.uid,
    senderName: identity.senderName,
    contactEmail: identity.contactEmail,
    senderGender: identity.senderGender,
    emailVerified,
    needsProfileName: identity.needsProfileName,
  };
}

/**
 * Persists a strictly authenticated, 12-key feedback submission into the
 * top-level Firestore `feedback` drop-box collection using the active named database.
 */
export async function submitFeedbackToFirestore(
  input: SubmitFeedbackInput
): Promise<SubmitFeedbackResult> {
  if (!isValidFeedbackType(input.type)) {
    throw new FeedbackSubmissionError('validation', 'نوع الرسالة غير صالح.');
  }

  const subjectCheck = validateFeedbackSubject(input.subject);
  if (!subjectCheck.valid) {
    throw new FeedbackSubmissionError(
      'validation',
      subjectCheck.errorAr ?? 'يرجى التحقق من العنوان المختصر.'
    );
  }

  const messageCheck = validateFeedbackMessage(input.message);
  if (!messageCheck.valid) {
    throw new FeedbackSubmissionError(
      'validation',
      messageCheck.errorAr ?? 'يرجى التحقق من تفاصيل الرسالة.'
    );
  }

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new FeedbackSubmissionError(
      'offline',
      'أنت غير متصل بالإنترنت — تم حفظ مسودتك على جهازك لإرسالها عند عودة الاتصال'
    );
  }

  const runtime = getFirebaseRuntime();
  if (!runtime) {
    throw new FeedbackSubmissionError(
      'offline',
      'تعذّر الوصول إلى خدمة الحفظ السحابية حالياً — تم حفظ مسودتك على جهازك لإرسالها عند عودة الاتصال'
    );
  }

  const currentUser = runtime.auth.currentUser;
  if (!currentUser) {
    throw new FeedbackSubmissionError(
      'auth',
      'يرجى تسجيل الدخول بحسابك أولاً لإرسال رسالة إلى صندوق الشكاوى والاقتراحات.'
    );
  }

  const accountSnapshot = await loadAuthoritativeFeedbackAccount(currentUser, runtime.db);
  if (accountSnapshot.needsProfileName || !accountSnapshot.contactEmail) {
    throw new FeedbackSubmissionError(
      'validation',
      'يرجى استكمال اسمك وبريدك الإلكتروني في صفحة حسابك قبل إرسال الرسالة.'
    );
  }

  const safeContextRef = sanitizeContextRef(input.contextRef).slice(0, FEEDBACK_CONTEXT_MAX);

  // Exact 12-key contract enforced verbatim in firestore.rules
  const payload = {
    type: input.type,
    subject: subjectCheck.normalized,
    message: messageCheck.normalized,
    userId: accountSnapshot.userId,
    senderName: accountSnapshot.senderName,
    contactEmail: accountSnapshot.contactEmail,
    senderGender: accountSnapshot.senderGender,
    emailVerified: accountSnapshot.emailVerified,
    contextRef: safeContextRef,
    appVersion: MIDAD_APP_VERSION.slice(0, 20),
    status: 'new' as const,
    createdAt: serverTimestamp(),
  };

  try {
    const docRef = await addDoc(collection(runtime.db, 'feedback'), payload);
    return {
      docId: docRef.id,
      referenceCode: docRef.id.slice(0, 8).toUpperCase(),
    };
  } catch (err) {
    if (isNetworkOrOfflineError(err)) {
      throw new FeedbackSubmissionError(
        'offline',
        'أنت غير متصل بالإنترنت — تم حفظ مسودتك على جهازك لإرسالها عند عودة الاتصال'
      );
    }

    const code =
      err && typeof err === 'object' && 'code' in err
        ? String((err as {code?: unknown}).code ?? '')
        : '';
    if (code === 'unauthenticated') {
      throw new FeedbackSubmissionError(
        'auth',
        'انتهت جلسة تسجيل الدخول؛ يرجى إعادة تسجيل الدخول ثم إرسال الرسالة.'
      );
    }
    if (code === 'permission-denied') {
      try {
        handleFirestoreError(err, OperationType.CREATE, 'feedback', runtime.auth);
      } catch {
        throw new FeedbackSubmissionError(
          'permission',
          'تعذّر إرسال الرسالة حالياً بسبب قيود التحقق. يرجى مراجعة بيانات حسابك والحقول والمحاولة مجدداً.'
        );
      }
    }

    throw new FeedbackSubmissionError(
      'unknown',
      'حدث عارض مؤقت أثناء الإرسال. تم حفظ مسودتك ويمكنك المحاولة مجدداً بعد لحظات.'
    );
  }
}
