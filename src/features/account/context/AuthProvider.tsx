import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import {
  EmailAuthProvider,
  browserLocalPersistence,
  browserSessionPersistence,
  createUserWithEmailAndPassword,
  deleteUser,
  inMemoryPersistence,
  onAuthStateChanged,
  reauthenticateWithCredential,
  sendEmailVerification,
  sendPasswordResetEmail,
  setPersistence,
  signInWithEmailAndPassword,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import {
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  getFirebaseRuntime,
  isFirebaseConfigured,
  missingFirebaseConfigKeys,
} from '../../../config/firebase';
import {
  clearLocalSyncedData,
  deleteUserCloudData,
  getCloudDataCount,
  getLastSyncTimestamp,
  getLocalGuestDataSummary,
  syncUserData,
  type LocalDataSummary,
  type SyncMergeMode,
} from '../../../services/cloudSyncService';
import {
  validateDisplayName,
  validateEmail,
  type GenderOption,
} from '../utils/accountValidation';
import {extractErrorInfo, getAuthErrorMessageAr} from '../utils/authErrorMessages';

function logAuthDiagnostic(step: string, error: unknown): void {
  if (typeof console === 'undefined') return;
  const {code, name} = extractErrorInfo(error);
  console.error('[Midad Auth]', {step, code, name});
}

export interface UserProfileData {
  displayName: string;
  email: string;
  gender: GenderOption;
  schemaVersion: number;
}

export interface AuthActionResult {
  ok: boolean;
  code?: string;
  messageAr?: string;
}

interface PendingMergeDecision {
  localSummary: LocalDataSummary;
  cloudCount: number;
}

interface AuthContextValue {
  isConfigured: boolean;
  authReady: boolean;
  user: User | null;
  profile: UserProfileData | null;
  syncing: boolean;
  lastSyncedAt: number | null;
  syncMessageAr: string | null;
  pendingMergeDecision: PendingMergeDecision | null;
  verificationCooldownSec: number;
  signUp: (input: {
    displayName: string;
    email: string;
    password: string;
    gender: GenderOption;
    rememberDevice: boolean;
  }) => Promise<AuthActionResult>;
  signIn: (input: {
    email: string;
    password: string;
    rememberDevice: boolean;
  }) => Promise<AuthActionResult>;
  signOutUser: (clearLocalData: boolean) => Promise<AuthActionResult>;
  sendPasswordReset: (email: string) => Promise<AuthActionResult>;
  resendVerificationEmail: () => Promise<AuthActionResult>;
  refreshVerificationStatus: () => Promise<void>;
  updateUserDisplayName: (nextName: string) => Promise<AuthActionResult>;
  deleteUserAccount: (currentPassword: string) => Promise<AuthActionResult>;
  resolveMergeDecision: (mode: SyncMergeMode) => Promise<AuthActionResult>;
  dismissMergeDecision: () => void;
  syncNow: () => Promise<AuthActionResult>;
  clearSyncMessage: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{children: React.ReactNode}> = ({children}) => {
  const [authReady, setAuthReady] = useState(!isFirebaseConfigured);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfileData | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null);
  const [syncMessageAr, setSyncMessageAr] = useState<string | null>(null);
  const [pendingMergeDecision, setPendingMergeDecision] =
    useState<PendingMergeDecision | null>(null);
  const [verificationCooldownSec, setVerificationCooldownSec] = useState(0);
  const verifyCooldownTimerRef = useRef<number | null>(null);

  const startVerificationCooldown = useCallback((seconds = 60) => {
    setVerificationCooldownSec(seconds);
    if (verifyCooldownTimerRef.current) {
      window.clearInterval(verifyCooldownTimerRef.current);
    }
    verifyCooldownTimerRef.current = window.setInterval(() => {
      setVerificationCooldownSec((prev) => {
        if (prev <= 1) {
          if (verifyCooldownTimerRef.current) {
            window.clearInterval(verifyCooldownTimerRef.current);
            verifyCooldownTimerRef.current = null;
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
  }, []);

  const loadProfile = useCallback(async (currentUser: User) => {
    const runtime = getFirebaseRuntime();
    if (!runtime) return;
    try {
      const snap = await getDoc(doc(runtime.db, 'users', currentUser.uid));
      if (snap.exists()) {
        const data = snap.data() as Partial<UserProfileData>;
        setProfile({
          displayName:
            typeof data.displayName === 'string'
              ? data.displayName
              : currentUser.displayName ?? '',
          email:
            typeof data.email === 'string'
              ? data.email
              : currentUser.email ?? '',
          gender: data.gender === 'female' ? 'female' : 'male',
          schemaVersion:
            typeof data.schemaVersion === 'number' ? data.schemaVersion : 1,
        });
      } else {
        setProfile({
          displayName: currentUser.displayName ?? '',
          email: currentUser.email ?? '',
          gender: 'male',
          schemaVersion: 1,
        });
      }
    } catch (error) {
      logAuthDiagnostic('loadProfile', error);
      // Fall back gracefully to Auth profile metadata when offline or rules deny read
      setProfile({
        displayName: currentUser.displayName ?? '',
        email: currentUser.email ?? '',
        gender: 'male',
        schemaVersion: 1,
      });
    }
  }, []);

  useEffect(() => {
    const runtime = getFirebaseRuntime();
    if (!runtime) {
      setAuthReady(true);
      return;
    }

    const unsubscribe = onAuthStateChanged(
      runtime.auth,
      (nextUser) => {
        setUser(nextUser);
        setAuthReady(true);
        if (nextUser) {
          setLastSyncedAt(getLastSyncTimestamp(nextUser.uid));
          void loadProfile(nextUser);
        } else {
          setProfile(null);
          setLastSyncedAt(null);
          setPendingMergeDecision(null);
        }
      },
      (error) => {
        logAuthDiagnostic('onAuthStateChanged', error);
        setAuthReady(true);
      }
    );

    return () => {
      unsubscribe();
      if (verifyCooldownTimerRef.current) {
        window.clearInterval(verifyCooldownTimerRef.current);
      }
    };
  }, [loadProfile]);

  const applyPersistence = async (rememberDevice: boolean): Promise<void> => {
    const runtime = getFirebaseRuntime();
    if (!runtime) return;

    const chain = rememberDevice
      ? [browserLocalPersistence, browserSessionPersistence, inMemoryPersistence]
      : [browserSessionPersistence, inMemoryPersistence];

    for (const persistence of chain) {
      try {
        await setPersistence(runtime.auth, persistence);
        return;
      } catch (error) {
        logAuthDiagnostic('setPersistence', error);
      }
    }
  };

  const signUp: AuthContextValue['signUp'] = useCallback(
    async ({displayName, email, password, gender, rememberDevice}) => {
      const runtime = getFirebaseRuntime();
      if (!runtime) {
        return {
          ok: false,
          code: 'auth/firebase-not-configured',
          messageAr: `تعذّر إنشاء الحساب لأن إعدادات Firebase غير مضافة في متغيرات البيئة على هذه النسخة (${missingFirebaseConfigKeys.join('، ')}).`,
        };
      }

      const nameRes = validateDisplayName(displayName);
      if (!nameRes.valid) return {ok: false, messageAr: nameRes.errorAr ?? ''};
      const emailRes = validateEmail(email);
      if (!emailRes.valid) return {ok: false, messageAr: emailRes.errorAr ?? ''};

      try {
        await applyPersistence(rememberDevice);
        const cred = await createUserWithEmailAndPassword(
          runtime.auth,
          emailRes.normalized,
          password
        );

        // Auth account creation succeeded — keep user signed in even if downstream steps fail
        let profileWriteOk = true;
        try {
          await updateProfile(cred.user, {displayName: nameRes.normalized});
        } catch (error) {
          logAuthDiagnostic('signUp.updateProfile', error);
        }

        try {
          await setDoc(doc(runtime.db, 'users', cred.user.uid), {
            displayName: nameRes.normalized,
            email: emailRes.normalized,
            gender,
            schemaVersion: 1,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } catch (error) {
          profileWriteOk = false;
          logAuthDiagnostic('signUp.setDocProfile', error);
        }

        setProfile({
          displayName: nameRes.normalized,
          email: emailRes.normalized,
          gender,
          schemaVersion: 1,
        });

        try {
          await sendEmailVerification(cred.user);
          startVerificationCooldown(60);
        } catch (error) {
          logAuthDiagnostic('signUp.sendEmailVerification', error);
        }

        // Sync any existing guest data quietly upward into the new account (non-fatal)
        try {
          setSyncing(true);
          const res = await syncUserData(cred.user.uid, 'merge');
          if (res.syncedAt) setLastSyncedAt(res.syncedAt);
          setSyncMessageAr(res.messageAr);
        } catch (error) {
          logAuthDiagnostic('signUp.syncUserData', error);
        } finally {
          setSyncing(false);
        }

        return {
          ok: true,
          messageAr: profileWriteOk
            ? 'تم إنشاء حسابك بنجاح، وأُرسل رابط تفعيل إلى بريدك الإلكتروني.'
            : 'تم إنشاء حسابك وتسجيل الدخول بنجاح. ستُستكمل مزامنة ملفك السحابي تلقائياً عند توفر الاتصال والصلاحيات.',
        };
      } catch (error) {
        logAuthDiagnostic('signUp', error);
        const mapped = getAuthErrorMessageAr(error);
        return {ok: false, code: mapped.code, messageAr: mapped.messageAr};
      }
    },
    [startVerificationCooldown]
  );

  const signIn: AuthContextValue['signIn'] = useCallback(
    async ({email, password, rememberDevice}) => {
      const runtime = getFirebaseRuntime();
      if (!runtime) {
        return {
          ok: false,
          code: 'auth/firebase-not-configured',
          messageAr: `تعذّر تسجيل الدخول لأن إعدادات Firebase غير مضافة في متغيرات البيئة على هذه النسخة (${missingFirebaseConfigKeys.join('، ')}).`,
        };
      }

      const emailRes = validateEmail(email);
      if (!emailRes.valid) return {ok: false, messageAr: emailRes.errorAr ?? ''};

      try {
        await applyPersistence(rememberDevice);
        const cred = await signInWithEmailAndPassword(
          runtime.auth,
          emailRes.normalized,
          password
        );

        // Auth succeeded — profile read & sync are strictly non-fatal
        try {
          await loadProfile(cred.user);
        } catch (error) {
          logAuthDiagnostic('signIn.loadProfile', error);
        }

        try {
          const [localSummary, cloudCount] = await Promise.all([
            getLocalGuestDataSummary(),
            getCloudDataCount(cred.user.uid),
          ]);

          if (localSummary.total > 0) {
            setPendingMergeDecision({localSummary, cloudCount});
            return {ok: true, messageAr: 'تم تسجيل الدخول بنجاح.'};
          }
        } catch (error) {
          logAuthDiagnostic('signIn.checkMerge', error);
        }

        try {
          setSyncing(true);
          const res = await syncUserData(cred.user.uid, 'merge');
          if (res.syncedAt) setLastSyncedAt(res.syncedAt);
          setSyncMessageAr(res.messageAr);
        } catch (error) {
          logAuthDiagnostic('signIn.syncUserData', error);
        } finally {
          setSyncing(false);
        }

        return {ok: true, messageAr: 'تم تسجيل الدخول ومزامنة بياناتك بهدوء.'};
      } catch (error) {
        logAuthDiagnostic('signIn', error);
        const mapped = getAuthErrorMessageAr(error);
        return {ok: false, code: mapped.code, messageAr: mapped.messageAr};
      }
    },
    [loadProfile]
  );

  const resolveMergeDecision = useCallback(
    async (mode: SyncMergeMode): Promise<AuthActionResult> => {
      if (!user) return {ok: false, messageAr: 'لا يوجد حساب نشط حالياً.'};
      setPendingMergeDecision(null);
      setSyncing(true);
      const res = await syncUserData(user.uid, mode);
      setSyncing(false);
      if (res.syncedAt) setLastSyncedAt(res.syncedAt);
      setSyncMessageAr(res.messageAr);
      return {ok: res.ok, messageAr: res.messageAr};
    },
    [user]
  );

  const signOutUser = useCallback(
    async (clearLocalData: boolean): Promise<AuthActionResult> => {
      const runtime = getFirebaseRuntime();
      if (!runtime) return {ok: false};
      const uid = user?.uid;
      try {
        if (clearLocalData) {
          await clearLocalSyncedData(uid);
        }
        await signOut(runtime.auth);
        setUser(null);
        setProfile(null);
        setLastSyncedAt(null);
        setPendingMergeDecision(null);
        setSyncMessageAr(
          clearLocalData
            ? 'تم تسجيل الخروج ومسح بيانات الحساب المحلية من هذا الجهاز.'
            : 'تم تسجيل الخروج مع بقاء بيانات القراءة محفوظة محلياً.'
        );
        return {ok: true};
      } catch (error) {
        const mapped = getAuthErrorMessageAr(error);
        return {ok: false, code: mapped.code, messageAr: mapped.messageAr};
      }
    },
    [user]
  );

  const sendPasswordReset = useCallback(async (email: string): Promise<AuthActionResult> => {
    const runtime = getFirebaseRuntime();
    if (!runtime) {
      return {
        ok: false,
        code: 'auth/firebase-not-configured',
        messageAr: `خدمة الحسابات السحابية غير مهيأة على هذه النسخة (${missingFirebaseConfigKeys.join('، ')}).`,
      };
    }
    const emailRes = validateEmail(email);
    if (!emailRes.valid) return {ok: false, messageAr: emailRes.errorAr ?? ''};

    try {
      await sendPasswordResetEmail(runtime.auth, emailRes.normalized);
    } catch (error) {
      const mapped = getAuthErrorMessageAr(error);
      // Only swallow user-not-found to prevent account enumeration; surface real config/network errors
      if (
        mapped.code === 'auth/operation-not-allowed' ||
        mapped.code === 'auth/unauthorized-domain' ||
        mapped.code === 'auth/api-key-not-valid' ||
        mapped.code === 'auth/invalid-api-key' ||
        mapped.code === 'auth/network-request-failed' ||
        mapped.code === 'auth/too-many-requests'
      ) {
        logAuthDiagnostic('sendPasswordReset', error);
        return {ok: false, code: mapped.code, messageAr: mapped.messageAr};
      }
    }
    return {
      ok: true,
      messageAr:
        'إن كان البريد مسجلاً لدينا، ستصلك رسالة إعادة التعيين خلال دقائق.',
    };
  }, []);

  const resendVerificationEmail = useCallback(async (): Promise<AuthActionResult> => {
    const runtime = getFirebaseRuntime();
    if (!runtime || !runtime.auth.currentUser) {
      return {ok: false, messageAr: 'يرجى تسجيل الدخول أولاً.'};
    }
    if (verificationCooldownSec > 0) {
      return {
        ok: false,
        messageAr: `يرجى الانتظار ${verificationCooldownSec} ثانية قبل إعادة الإرسال.`,
      };
    }
    try {
      await sendEmailVerification(runtime.auth.currentUser);
      startVerificationCooldown(60);
      return {ok: true, messageAr: 'تم إرسال رابط التفعيل إلى بريدك الإلكتروني.'};
    } catch (error) {
      const mapped = getAuthErrorMessageAr(error);
      return {ok: false, code: mapped.code, messageAr: mapped.messageAr};
    }
  }, [startVerificationCooldown, verificationCooldownSec]);

  const refreshVerificationStatus = useCallback(async () => {
    const runtime = getFirebaseRuntime();
    if (!runtime?.auth.currentUser) return;
    try {
      await runtime.auth.currentUser.reload();
      setUser(runtime.auth.currentUser);
    } catch {
      // Ignore offline refresh failure
    }
  }, []);

  const updateUserDisplayName = useCallback(
    async (nextName: string): Promise<AuthActionResult> => {
      const runtime = getFirebaseRuntime();
      if (!runtime?.auth.currentUser) {
        return {ok: false, messageAr: 'يرجى تسجيل الدخول أولاً.'};
      }
      const nameRes = validateDisplayName(nextName);
      if (!nameRes.valid) return {ok: false, messageAr: nameRes.errorAr ?? ''};

      const currentUser = runtime.auth.currentUser;
      try {
        await updateProfile(currentUser, {displayName: nameRes.normalized});
        await updateDoc(doc(runtime.db, 'users', currentUser.uid), {
          displayName: nameRes.normalized,
          updatedAt: serverTimestamp(),
        });
        setProfile((prev) =>
          prev
            ? {...prev, displayName: nameRes.normalized}
            : {
                displayName: nameRes.normalized,
                email: currentUser.email ?? '',
                gender: 'male',
                schemaVersion: 1,
              }
        );
        return {ok: true, messageAr: 'تم تحديث الاسم بنجاح.'};
      } catch (error) {
        const mapped = getAuthErrorMessageAr(error);
        return {ok: false, code: mapped.code, messageAr: mapped.messageAr};
      }
    },
    []
  );

  const deleteUserAccount = useCallback(
    async (currentPassword: string): Promise<AuthActionResult> => {
      const runtime = getFirebaseRuntime();
      if (!runtime?.auth.currentUser) {
        return {ok: false, messageAr: 'لا يوجد حساب نشط لحذفه.'};
      }
      const currentUser = runtime.auth.currentUser;
      if (!currentUser.email || !currentPassword) {
        return {
          ok: false,
          messageAr: 'يرجى إدخال كلمة المرور الحالية لتأكيد حذف الحساب.',
        };
      }

      try {
        // 1. Reauthenticate BEFORE destructive deletion
        const credential = EmailAuthProvider.credential(
          currentUser.email,
          currentPassword
        );
        await reauthenticateWithCredential(currentUser, credential);

        // 2. Delete Firestore subcollections + profile doc FIRST while auth token is valid
        await deleteUserCloudData(currentUser.uid);

        // 3. Delete Auth account itself
        await deleteUser(currentUser);

        // 4. Clear sensitive local session metadata (leave reading data choice clean)
        setUser(null);
        setProfile(null);
        setLastSyncedAt(null);
        setPendingMergeDecision(null);
        setSyncMessageAr('تم حذف حسابك وبياناته السحابية نهائياً.');
        return {ok: true, messageAr: 'تم حذف حسابك وبياناته السحابية نهائياً.'};
      } catch (error) {
        const mapped = getAuthErrorMessageAr(error);
        return {ok: false, code: mapped.code, messageAr: mapped.messageAr};
      }
    },
    []
  );

  const syncNow = useCallback(async (): Promise<AuthActionResult> => {
    if (!user) return {ok: false, messageAr: 'سجّل الدخول أولاً لتفعيل المزامنة السحابية.'};
    setSyncing(true);
    const res = await syncUserData(user.uid, 'merge');
    setSyncing(false);
    if (res.syncedAt) setLastSyncedAt(res.syncedAt);
    setSyncMessageAr(res.messageAr);
    return {ok: res.ok, messageAr: res.messageAr};
  }, [user]);

  return (
    <AuthContext.Provider
      value={{
        isConfigured: isFirebaseConfigured,
        authReady,
        user,
        profile,
        syncing,
        lastSyncedAt,
        syncMessageAr,
        pendingMergeDecision,
        verificationCooldownSec,
        signUp,
        signIn,
        signOutUser,
        sendPasswordReset,
        resendVerificationEmail,
        refreshVerificationStatus,
        updateUserDisplayName,
        deleteUserAccount,
        resolveMergeDecision,
        dismissMergeDecision: () => setPendingMergeDecision(null),
        syncNow,
        clearSyncMessage: () => setSyncMessageAr(null),
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside <AuthProvider>');
  }
  return ctx;
}
