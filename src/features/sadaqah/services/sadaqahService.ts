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
  startAfter,
  where,
  writeBatch,
  type Firestore,
  type QueryDocumentSnapshot,
  type Timestamp,
} from 'firebase/firestore';
import type {User} from 'firebase/auth';
import {getFirebaseRuntime} from '../../../config/firebase';
import {handleFirestoreError, OperationType} from '../../../services/firestoreErrorHandler';
import type {DeceasedGender} from '../../../data/deceasedDuas';
import {
  SADAQAH_REVIEW_NOTE_MAX,
  sanitizeSadaqahSingleLine,
  validateDeceasedName,
  validatePhotoDataUrl,
  validateShortDua,
} from '../utils/sadaqahValidation';

export type SadaqahSubmissionStatus = 'pending' | 'approved' | 'rejected';

export interface SadaqahPublicMemorial {
  id: string;
  deceasedName: string;
  deceasedGender: DeceasedGender;
  shortDua: string;
  photoDataUrl: string;
  photoUrl: string;
  approvedAtMs: number;
}

export interface SadaqahSubmissionRecord {
  id: string;
  submittedByUid: string;
  submittedByName: string;
  submittedByEmail: string;
  deceasedName: string;
  deceasedGender: DeceasedGender;
  shortDua: string;
  photoDataUrl: string;
  photoUrl: string;
  consentConfirmed: boolean;
  status: SadaqahSubmissionStatus;
  reviewNote: string;
  createdAtMs: number;
  reviewedAtMs: number | null;
}

export interface SubmitterIdentitySnapshot {
  uid: string;
  displayName: string;
  email: string;
  isAdmin: boolean;
}

export class SadaqahServiceError extends Error {
  readonly kind: 'auth' | 'offline' | 'validation' | 'permission' | 'unknown';

  constructor(
    kind: 'auth' | 'offline' | 'validation' | 'permission' | 'unknown',
    messageAr: string
  ) {
    super(messageAr);
    this.name = 'SadaqahServiceError';
    this.kind = kind;
  }
}

function toMillis(val: unknown): number {
  if (!val) return 0;
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'object' && 'toMillis' in val && typeof (val as Timestamp).toMillis === 'function') {
    return (val as Timestamp).toMillis();
  }
  return 0;
}

function isOfflineError(err: unknown): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
  const code = err && typeof err === 'object' && 'code' in err ? String((err as {code?: unknown}).code) : '';
  const msg = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();
  return (
    code === 'unavailable' ||
    msg.includes('client is offline') ||
    msg.includes('network') ||
    msg.includes('unavailable')
  );
}

/**
 * Loads live Auth token claims (`email`, `admin`) and optional `users/{uid}` displayName.
 */
export async function loadSubmitterIdentitySnapshot(
  user: User,
  db: Firestore | null
): Promise<SubmitterIdentitySnapshot> {
  let tokenEmail = user.email ?? '';
  let isAdmin = false;

  try {
    const tokenResult = await user.getIdTokenResult();
    if (typeof tokenResult.claims.email === 'string') {
      tokenEmail = tokenResult.claims.email;
    }
    isAdmin = tokenResult.claims.admin === true;
  } catch {
    // Graceful fallback when token refresh fails offline
  }

  let firestoreName = '';
  if (db) {
    try {
      const snap = await getDoc(doc(db, 'users', user.uid));
      if (snap.exists()) {
        const data = snap.data() as {displayName?: unknown};
        if (typeof data.displayName === 'string') {
          firestoreName = data.displayName;
        }
      }
    } catch {
      // Missing doc / offline -> fallback below
    }
  }

  const emailLocal = tokenEmail.includes('@') ? tokenEmail.split('@')[0] ?? '' : '';
  const chosen = sanitizeSadaqahSingleLine(firestoreName || user.displayName || emailLocal).slice(0, 80);

  return {
    uid: user.uid,
    displayName: chosen.length >= 2 ? chosen : 'مستخدم مِداد',
    email: tokenEmail.trim().slice(0, 120),
    isAdmin,
  };
}

const PUBLIC_POOL_CACHE_KEY = 'midad:sadaqah:public-pool:v1';
const PUBLIC_POOL_CACHE_TTL_MS = 5 * 60 * 1000;
let memoryPublicPoolCache: {items: SadaqahPublicMemorial[]; savedAt: number} | null = null;

function mapPublicMemorialDoc(d: QueryDocumentSnapshot): SadaqahPublicMemorial {
  const data = d.data() as Record<string, unknown>;
  return {
    id: d.id,
    deceasedName: typeof data.deceasedName === 'string' ? data.deceasedName : '',
    deceasedGender: data.deceasedGender === 'female' ? 'female' : 'male',
    shortDua: typeof data.shortDua === 'string' ? data.shortDua : '',
    photoDataUrl: typeof data.photoDataUrl === 'string' ? data.photoDataUrl : '',
    photoUrl: typeof data.photoUrl === 'string' ? data.photoUrl : '',
    approvedAtMs: toMillis(data.approvedAt),
  };
}

function readCachedPublicPool(): {items: SadaqahPublicMemorial[]; savedAt: number} | null {
  if (memoryPublicPoolCache) return memoryPublicPoolCache;
  try {
    const raw = sessionStorage.getItem(PUBLIC_POOL_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as {items?: unknown; savedAt?: unknown};
    if (Array.isArray(parsed.items) && typeof parsed.savedAt === 'number') {
      const result = {
        items: parsed.items as SadaqahPublicMemorial[],
        savedAt: parsed.savedAt,
      };
      memoryPublicPoolCache = result;
      return result;
    }
  } catch {
    // Ignore restricted sessionStorage contexts
  }
  return null;
}

function writeCachedPublicPool(items: SadaqahPublicMemorial[]): void {
  const payload = {items, savedAt: Date.now()};
  memoryPublicPoolCache = payload;
  try {
    sessionStorage.setItem(PUBLIC_POOL_CACHE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore quota errors (e.g., if many base64 portraits exceed sessionStorage limit)
  }
}

export function invalidatePublicPoolCache(): void {
  memoryPublicPoolCache = null;
  try {
    sessionStorage.removeItem(PUBLIC_POOL_CACHE_KEY);
  } catch {
    // Ignore restricted sessionStorage contexts
  }
}

/**
 * Fetches a bounded, unbiased pool of public `sadaqah_public` memorials
 * (ZERO submitter PII, NO `orderBy('approvedAt', 'desc')` recency bias).
 * Callers shuffle once per visit via `fairShuffle` so every memorial has
 * an equal chance to be seen and prayed for.
 *
 * Scalability note: If published memorials grow well beyond ~100 documents,
 * consider adding a numeric `randomKey: Math.random()` field on approval and
 * querying a random window (`where('randomKey', '>=', pivot), limit(24)`)
 * with wrap-around fallback to keep read costs bounded.
 */
export async function fetchPublicMemorialPool(options?: {
  forceRefresh?: boolean;
  maxPoolSize?: number;
}): Promise<{items: SadaqahPublicMemorial[]; fromCache: boolean; offlineFallback: boolean}> {
  const cached = readCachedPublicPool();
  const isCacheFresh = Boolean(
    cached && Date.now() - cached.savedAt < PUBLIC_POOL_CACHE_TTL_MS
  );
  if (cached && isCacheFresh && !options?.forceRefresh) {
    return {items: cached.items, fromCache: true, offlineFallback: false};
  }

  const runtime = getFirebaseRuntime();
  if (!runtime) {
    return {items: cached?.items ?? [], fromCache: Boolean(cached), offlineFallback: false};
  }

  const poolLimit = Math.min(100, Math.max(12, options?.maxPoolSize ?? 100));

  try {
    const snap = await getDocs(query(collection(runtime.db, 'sadaqah_public'), limit(poolLimit)));
    const items = snap.docs.map(mapPublicMemorialDoc);
    writeCachedPublicPool(items);
    return {items, fromCache: false, offlineFallback: false};
  } catch (err) {
    if (cached && cached.items.length > 0) {
      return {items: cached.items, fromCache: true, offlineFallback: true};
    }
    if (isOfflineError(err)) {
      throw new SadaqahServiceError(
        'offline',
        'تعذّر تحميل البطاقات المنشورة بدون اتصال. يمكنك قراءة أدعية الميت في أي وقت دون إنترنت.'
      );
    }
    throw new SadaqahServiceError(
      'unknown',
      'تعذّر تحميل البطاقات المنشورة حالياً. يرجى المحاولة بعد قليل.'
    );
  }
}

/**
 * Queries ONLY the public `sadaqah_public` collection (zero submitter PII),
 * bounded with `limit(pageSize)` and cursor pagination.
 */
export async function fetchApprovedMemorials(options?: {
  pageSize?: number;
  cursor?: QueryDocumentSnapshot | null;
}): Promise<{
  items: SadaqahPublicMemorial[];
  lastDoc: QueryDocumentSnapshot | null;
  hasMore: boolean;
}> {
  const runtime = getFirebaseRuntime();
  if (!runtime) {
    return {items: [], lastDoc: null, hasMore: false};
  }

  const pageSize = Math.min(24, Math.max(1, options?.pageSize ?? 12));
  const constraints = options?.cursor
    ? [orderBy('approvedAt', 'desc'), startAfter(options.cursor), limit(pageSize + 1)]
    : [orderBy('approvedAt', 'desc'), limit(pageSize + 1)];

  try {
    const snap = await getDocs(query(collection(runtime.db, 'sadaqah_public'), ...constraints));
    const docs = snap.docs;
    const hasMore = docs.length > pageSize;
    const pageDocs = hasMore ? docs.slice(0, pageSize) : docs;

    const items = pageDocs.map(mapPublicMemorialDoc);

    return {
      items,
      lastDoc: pageDocs.length > 0 ? pageDocs[pageDocs.length - 1] : null,
      hasMore,
    };
  } catch (err) {
    if (isOfflineError(err)) {
      throw new SadaqahServiceError(
        'offline',
        'تعذّر تحميل البطاقات المنشورة بدون اتصال. يمكنك قراءة أدعية الميت في أي وقت دون إنترنت.'
      );
    }
    throw new SadaqahServiceError(
      'unknown',
      'تعذّر تحميل البطاقات المنشورة حالياً. يرجى المحاولة بعد قليل.'
    );
  }
}

/**
 * Creates a strictly pending moderated submission inside private `sadaqah_submissions`.
 * Enforces exact 13-key contract matching `firestore.rules`.
 */
export async function submitSadaqahEntry(input: {
  deceasedName: string;
  deceasedGender: DeceasedGender;
  shortDua: string;
  photoDataUrl: string;
  consentConfirmed: boolean;
}): Promise<{docId: string}> {
  const nameCheck = validateDeceasedName(input.deceasedName);
  if (!nameCheck.valid) {
    throw new SadaqahServiceError(
      'validation',
      nameCheck.errorAr ?? 'يرجى التحقق من اسم المتوفى.'
    );
  }

  if (input.deceasedGender !== 'male' && input.deceasedGender !== 'female') {
    throw new SadaqahServiceError('validation', 'يرجى اختيار صيغة الدعاء المناسبة.');
  }

  const duaCheck = validateShortDua(input.shortDua);
  if (!duaCheck.valid) {
    throw new SadaqahServiceError(
      'validation',
      duaCheck.errorAr ?? 'يرجى مراجعة عبارة الدعاء المختصرة.'
    );
  }

  if (!validatePhotoDataUrl(input.photoDataUrl)) {
    throw new SadaqahServiceError(
      'validation',
      'يرجى رفع صورة صالحة ومحترمة للمتوفى قبل الإرسال.'
    );
  }

  if (!input.consentConfirmed) {
    throw new SadaqahServiceError(
      'validation',
      'يرجى تأكيد الإقرار بإذن الأسرة قبل إرسال الطلب.'
    );
  }

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new SadaqahServiceError(
      'offline',
      'أنت غير متصل بالإنترنت — تم حفظ بياناتك النصية كمسودة لإرسالها عند عودة الاتصال.'
    );
  }

  const runtime = getFirebaseRuntime();
  if (!runtime) {
    throw new SadaqahServiceError(
      'offline',
      'تعذّر الوصول إلى خدمة الحفظ السحابية حالياً.'
    );
  }

  const currentUser = runtime.auth.currentUser;
  if (!currentUser) {
    throw new SadaqahServiceError(
      'auth',
      'يرجى تسجيل الدخول بحسابك أولاً لإضافة حالة صدقة جارية.'
    );
  }

  const identity = await loadSubmitterIdentitySnapshot(currentUser, runtime.db);
  if (!identity.email) {
    throw new SadaqahServiceError(
      'validation',
      'يجب أن يرتبط الحساب ببريد إلكتروني صالح لإرسال الطلب.'
    );
  }

  const payload = {
    submittedByUid: identity.uid,
    submittedByName: identity.displayName,
    submittedByEmail: identity.email,
    deceasedName: nameCheck.normalized,
    deceasedGender: input.deceasedGender,
    shortDua: duaCheck.normalized,
    photoDataUrl: input.photoDataUrl,
    photoUrl: '',
    consentConfirmed: true,
    status: 'pending' as const,
    reviewNote: '',
    createdAt: serverTimestamp(),
    reviewedAt: null,
  };

  try {
    const ref = await addDoc(collection(runtime.db, 'sadaqah_submissions'), payload);
    return {docId: ref.id};
  } catch (err) {
    if (isOfflineError(err)) {
      throw new SadaqahServiceError(
        'offline',
        'أنت غير متصل بالإنترنت — يرجى المحاولة عند عودة الاتصال.'
      );
    }
    const code = err && typeof err === 'object' && 'code' in err ? String((err as {code?: unknown}).code) : '';
    if (code === 'permission-denied') {
      try {
        handleFirestoreError(err, OperationType.CREATE, 'sadaqah_submissions', runtime.auth);
      } catch {
        throw new SadaqahServiceError(
          'permission',
          'تعذّر قبول الطلب بسبب قيود التحقق والأمان. يرجى مراجعة الحقول والصورة والمحاولة مجدداً.'
        );
      }
    }
    throw new SadaqahServiceError(
      'unknown',
      'حدث عارض مؤقت أثناء الإرسال. يرجى المحاولة مجدداً بعد لحظات.'
    );
  }
}

function mapSubmissionDoc(d: QueryDocumentSnapshot): SadaqahSubmissionRecord {
  const data = d.data() as Record<string, unknown>;
  const rawStatus = data.status;
  const status: SadaqahSubmissionStatus =
    rawStatus === 'approved' || rawStatus === 'rejected' ? rawStatus : 'pending';
  return {
    id: d.id,
    submittedByUid: typeof data.submittedByUid === 'string' ? data.submittedByUid : '',
    submittedByName: typeof data.submittedByName === 'string' ? data.submittedByName : '',
    submittedByEmail: typeof data.submittedByEmail === 'string' ? data.submittedByEmail : '',
    deceasedName: typeof data.deceasedName === 'string' ? data.deceasedName : '',
    deceasedGender: data.deceasedGender === 'female' ? 'female' : 'male',
    shortDua: typeof data.shortDua === 'string' ? data.shortDua : '',
    photoDataUrl: typeof data.photoDataUrl === 'string' ? data.photoDataUrl : '',
    photoUrl: typeof data.photoUrl === 'string' ? data.photoUrl : '',
    consentConfirmed: data.consentConfirmed === true,
    status,
    reviewNote: typeof data.reviewNote === 'string' ? data.reviewNote : '',
    createdAtMs: toMillis(data.createdAt),
    reviewedAtMs: data.reviewedAt ? toMillis(data.reviewedAt) : null,
  };
}

/**
 * Queries ONLY the signed-in user's own submissions (`where('submittedByUid', '==', uid)`).
 * Sorted client-side to avoid requiring composite Firestore indexes.
 */
export async function fetchMySadaqahSubmissions(
  uid: string
): Promise<SadaqahSubmissionRecord[]> {
  const runtime = getFirebaseRuntime();
  if (!runtime || !uid) return [];

  const q = query(
    collection(runtime.db, 'sadaqah_submissions'),
    where('submittedByUid', '==', uid),
    limit(30)
  );
  const snap = await getDocs(q);
  return snap.docs
    .map(mapSubmissionDoc)
    .sort((a, b) => b.createdAtMs - a.createdAtMs);
}

/**
 * Deletes the signed-in user's own submission (or any submission if caller is admin).
 */
export async function deleteSadaqahSubmission(docId: string): Promise<void> {
  const runtime = getFirebaseRuntime();
  if (!runtime || !runtime.auth.currentUser) {
    throw new SadaqahServiceError('auth', 'يرجى تسجيل الدخول أولاً.');
  }
  await deleteDoc(doc(runtime.db, 'sadaqah_submissions', docId));
}

/**
 * Guarded UI capability check matching `firestore.rules` `isAdmin()`.
 * Real enforcement lives strictly inside `firestore.rules`; this only controls
 * whether the review navigation entry is shown (never logs permission errors).
 */
export async function isSadaqahAdmin(user: User | null): Promise<boolean> {
  if (!user) return false;

  try {
    const tokenResult = await user.getIdTokenResult();
    if (tokenResult.claims.admin === true) {
      return true;
    }
  } catch {
    // Continue to env/probe checks cleanly
  }

  const configuredUid = String(import.meta.env.VITE_ADMIN_UID ?? '').trim();
  if (configuredUid && user.uid === configuredUid) {
    return true;
  }

  // Fallback guarded probe: asks Firestore directly whether this signed-in user
  // can query `sadaqah_submissions` beyond their own documents.
  const runtime = getFirebaseRuntime();
  if (!runtime) return false;
  try {
    await getDocs(
      query(
        collection(runtime.db, 'sadaqah_submissions'),
        where('status', '==', 'pending'),
        limit(1)
      )
    );
    return true;
  } catch {
    // Expected `permission-denied` for non-admin accounts — stay completely silent.
    return false;
  }
}

/**
 * Admin-only: returns exact live count of pending Sadaqah Jariyah submissions.
 */
export async function fetchPendingSadaqahCount(): Promise<number> {
  const runtime = getFirebaseRuntime();
  if (!runtime || !runtime.auth.currentUser) return 0;
  const q = query(
    collection(runtime.db, 'sadaqah_submissions'),
    where('status', '==', 'pending')
  );
  try {
    const agg = await getCountFromServer(q);
    return agg.data().count;
  } catch {
    try {
      const snap = await getDocs(query(q, limit(50)));
      return snap.size;
    } catch {
      return 0;
    }
  }
}

/**
 * Admin-only: fetches submissions filtered by status, sorted client-side
 * to avoid requiring composite Firestore indexes.
 */
export async function fetchSadaqahSubmissionsByStatus(
  status: SadaqahSubmissionStatus
): Promise<SadaqahSubmissionRecord[]> {
  const runtime = getFirebaseRuntime();
  if (!runtime || !runtime.auth.currentUser) return [];
  const q = query(
    collection(runtime.db, 'sadaqah_submissions'),
    where('status', '==', status),
    limit(50)
  );
  const snap = await getDocs(q);
  const items = snap.docs.map(mapSubmissionDoc);
  return items.sort((a, b) =>
    status === 'pending'
      ? a.createdAtMs - b.createdAtMs
      : (b.reviewedAtMs ?? b.createdAtMs) - (a.reviewedAtMs ?? a.createdAtMs)
  );
}

/**
 * Admin-only: fetches pending moderation queue.
 */
export async function fetchPendingSadaqahSubmissions(): Promise<SadaqahSubmissionRecord[]> {
  return fetchSadaqahSubmissionsByStatus('pending');
}

/**
 * Admin-only: atomically approves a submission and publishes its sanitized public card
 * (ZERO submitter PII copied into `sadaqah_public`).
 */
export async function approveSadaqahSubmission(
  submission: SadaqahSubmissionRecord,
  reviewNote = ''
): Promise<void> {
  const runtime = getFirebaseRuntime();
  if (!runtime || !runtime.auth.currentUser) {
    throw new SadaqahServiceError('auth', 'غير مصرح بهذا الإجراء.');
  }
  const safeNote = sanitizeSadaqahSingleLine(reviewNote).slice(0, SADAQAH_REVIEW_NOTE_MAX);
  const batch = writeBatch(runtime.db);
  batch.set(doc(runtime.db, 'sadaqah_public', submission.id), {
    deceasedName: submission.deceasedName,
    deceasedGender: submission.deceasedGender,
    shortDua: submission.shortDua,
    photoDataUrl: submission.photoDataUrl,
    photoUrl: submission.photoUrl,
    approvedAt: serverTimestamp(),
  });
  batch.update(doc(runtime.db, 'sadaqah_submissions', submission.id), {
    status: 'approved',
    reviewNote: safeNote,
    reviewedAt: serverTimestamp(),
  });
  await batch.commit();
  invalidatePublicPoolCache();
}

/**
 * Admin-only: rejects a pending submission with an optional calm note.
 */
export async function rejectSadaqahSubmission(
  docId: string,
  reviewNote = ''
): Promise<void> {
  const runtime = getFirebaseRuntime();
  if (!runtime || !runtime.auth.currentUser) {
    throw new SadaqahServiceError('auth', 'غير مصرح بهذا الإجراء.');
  }
  const safeNote = sanitizeSadaqahSingleLine(reviewNote).slice(0, SADAQAH_REVIEW_NOTE_MAX);
  const batch = writeBatch(runtime.db);
  batch.update(doc(runtime.db, 'sadaqah_submissions', docId), {
    status: 'rejected',
    reviewNote: safeNote,
    reviewedAt: serverTimestamp(),
  });
  await batch.commit();
}

/**
 * Admin-only: atomically unpublishes a card from `sadaqah_public` AND removes its
 * submission record cleanly in one batch.
 */
export async function unpublishSadaqahSubmission(docId: string): Promise<void> {
  const runtime = getFirebaseRuntime();
  if (!runtime || !runtime.auth.currentUser) {
    throw new SadaqahServiceError('auth', 'غير مصرح بهذا الإجراء.');
  }
  const batch = writeBatch(runtime.db);
  batch.delete(doc(runtime.db, 'sadaqah_public', docId));
  batch.delete(doc(runtime.db, 'sadaqah_submissions', docId));
  await batch.commit();
  invalidatePublicPoolCache();
}
