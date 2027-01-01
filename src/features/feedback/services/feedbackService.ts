import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getCountFromServer,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  where,
  type Firestore,
  type Timestamp,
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

// ============================================================
// Admin Inbox Operations (enforced strictly by firestore.rules)
// ============================================================

export type FeedbackStatus = 'new' | 'in_progress' | 'resolved' | 'archived';

export interface FeedbackAdminRecord {
  id: string;
  type: FeedbackType;
  subject: string;
  message: string;
  userId: string;
  senderName: string;
  contactEmail: string;
  senderGender: FeedbackSenderGender;
  emailVerified: boolean;
  contextRef: string;
  appVersion: string;
  status: FeedbackStatus;
  adminNote: string;
  createdAtMs: number;
  updatedAtMs: number;
}

const VALID_FEEDBACK_STATUSES: ReadonlySet<string> = new Set([
  'new',
  'in_progress',
  'resolved',
  'archived',
]);

function toMillis(val: unknown): number {
  if (!val) return 0;
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'object' && 'toMillis' in val && typeof (val as Timestamp).toMillis === 'function') {
    try {
      return (val as Timestamp).toMillis();
    } catch {
      return 0;
    }
  }
  return 0;
}

/**
 * Fetches live unread (`status == 'new'`) feedback count for the admin badge in MoreHubView.
 * Returns 0 quietly on missing config or permission/offline error.
 */
export async function fetchFeedbackUnreadCount(): Promise<number> {
  const runtime = getFirebaseRuntime();
  if (!runtime || !runtime.auth.currentUser) return 0;
  try {
    const q = query(collection(runtime.db, 'feedback'), where('status', '==', 'new'));
    const snap = await getCountFromServer(q);
    return snap.data().count ?? 0;
  } catch {
    return 0;
  }
}

/**
 * Fetches latest feedback entries (up to 100) using a simple single-field orderBy
 * so ZERO composite Firestore indexes are required.
 */
export async function fetchFeedbackInbox(): Promise<FeedbackAdminRecord[]> {
  const runtime = getFirebaseRuntime();
  if (!runtime) {
    throw new Error('Firebase runtime unavailable');
  }

  const q = query(
    collection(runtime.db, 'feedback'),
    orderBy('createdAt', 'desc'),
    limit(100)
  );
  const snap = await getDocs(q);
  const out: FeedbackAdminRecord[] = [];
  snap.forEach((docSnap) => {
    const data = docSnap.data() as Record<string, unknown>;
    const rawStatus = typeof data.status === 'string' ? data.status : 'new';
    const rawType = typeof data.type === 'string' ? data.type : 'suggestion';
    const rawGender = typeof data.senderGender === 'string' ? data.senderGender : 'unspecified';

    out.push({
      id: docSnap.id,
      type: isValidFeedbackType(rawType) ? rawType : 'suggestion',
      subject: typeof data.subject === 'string' ? data.subject : '',
      message: typeof data.message === 'string' ? data.message : '',
      userId: typeof data.userId === 'string' ? data.userId : '',
      senderName: typeof data.senderName === 'string' ? data.senderName : 'مستخدم',
      contactEmail: typeof data.contactEmail === 'string' ? data.contactEmail : '',
      senderGender:
        rawGender === 'male' || rawGender === 'female' ? rawGender : 'unspecified',
      emailVerified: data.emailVerified === true,
      contextRef: typeof data.contextRef === 'string' ? data.contextRef : '',
      appVersion: typeof data.appVersion === 'string' ? data.appVersion : '1.0.0',
      status: VALID_FEEDBACK_STATUSES.has(rawStatus) ? (rawStatus as FeedbackStatus) : 'new',
      adminNote: typeof data.adminNote === 'string' ? data.adminNote : '',
      createdAtMs: toMillis(data.createdAt),
      updatedAtMs: toMillis(data.updatedAt),
    });
  });

  return out;
}

/**
 * Updates strictly `status`, `adminNote` (max 500 chars), and `updatedAt: serverTimestamp()`
 * matching the hardened `firestore.rules` contract verbatim.
 */
export async function updateFeedbackStatusAndNote(
  docId: string,
  patch: {status: FeedbackStatus; adminNote: string}
): Promise<void> {
  const runtime = getFirebaseRuntime();
  if (!runtime) throw new Error('Firebase runtime unavailable');
  const safeNote = patch.adminNote.trim().slice(0, 500);
  await updateDoc(doc(runtime.db, 'feedback', docId), {
    status: patch.status,
    adminNote: safeNote,
    updatedAt: serverTimestamp(),
  });
}

export async function deleteFeedbackDoc(docId: string): Promise<void> {
  const runtime = getFirebaseRuntime();
  if (!runtime) throw new Error('Firebase runtime unavailable');
  await deleteDoc(doc(runtime.db, 'feedback', docId));
}

