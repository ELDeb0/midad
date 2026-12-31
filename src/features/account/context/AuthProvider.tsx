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
import {getAuthActionCodeSettings} from '../utils/authActionHelpers';
import {extractErrorInfo, getAuthErrorMessageAr} from '../utils/authErrorMessages';

function logAuthDiagnostic(step: string, error: unknown): void {
  if (typeof console === 'undefined') return;
  const {code, name} = extractErrorInfo(error);
  console.error('[Midad Auth]', {step, code, name});
}

function getArabicAuthRuntime() {
  const runtime = getFirebaseRuntime();
  if (runtime) {
    try {
      runtime.auth.languageCode = 'ar';
    } catch {
      // Ignore read-only environments
    }
  }
  return runtime;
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

export interface VerificationRefreshResult {
  verified: boolean;
  offline?: boolean;
  messageAr: string;
}

interface PendingMergeDecision {
  localSummary: LocalDataSummary;
  cloudCount: number;
}

interface AuthContextValue {
  isConfigured: boolean;
  authReady: boolean;
  user: User | null;
  isEmailVerified: boolean;
  profile: UserProfileData | null;
  syncing: boolean;
  lastSyncedAt: number | null;
  syncMessageAr: string | null;
  pendingMergeDecision: PendingMergeDecision | null;
  verificationCooldownSec: number;
  passwordResetCooldownSec: number;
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
  refreshVerificationStatus: () => Promise<VerificationRefreshResult>;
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
  const [isEmailVerified, setIsEmailVerified] = useState(false);
  const [profile, setProfile] = useState<UserProfileData | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null);
  const [syncMessageAr, setSyncMessageAr] = useState<string | null>(null);
  const [pendingMergeDecision, setPendingMergeDecision] =
    useState<PendingMergeDecision | null>(null);
  const [verificationCooldownSec, setVerificationCooldownSec] = useState(0);
  const [passwordResetCooldownSec, setPasswordResetCooldownSec] = useState(0);
  const verifyCooldownTimerRef = useRef<number | null>(null);
  const resetCooldownTimerRef = useRef<number | null>(null);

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

  const startPasswordResetCooldown = useCallback((seconds = 60) => {
    setPasswordResetCooldownSec(seconds);
    if (resetCooldownTimerRef.current) {
      window.clearInterval(resetCooldownTimerRef.current);
    }
    resetCooldownTimerRef.current = window.setInterval(() => {
      setPasswordResetCooldownSec((prev) => {
        if (prev <= 1) {
          if (resetCooldownTimerRef.current) {
            window.clearInterval(resetCooldownTimerRef.current);
            resetCooldownTimerRef.current = null;
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
  }, []);

  const sendVerificationWithActionUrl = useCallback(async (targetUser: User) => {
    const actionCodeSettings = getAuthActionCodeSettings();
    try {
      await sendEmailVerification(targetUser, actionCodeSettings);
    } catch (error) {
      if (extractErrorInfo(error).code === 'auth/unauthorized-continue-uri') {
        await sendEmailVerification(targetUser);
        return;
      }
      throw error;
    }
  }, []);

  const loadProfile = useCallback(async (currentUser: User) => {
    const runtime = getArabicAuthRuntime();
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
    const runtime = getArabicAuthRuntime();
    if (!runtime) {
      setAuthReady(true);
      return;
    }

    const unsubscribe = onAuthStateChanged(
      runtime.auth,
      (nextUser) => {
        setUser(nextUser);
        setIsEmailVerified(Boolean(nextUser?.emailVerified));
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
      if (resetCooldownTimerRef.current) {
        window.clearInterval(resetCooldownTimerRef.current);
      }
    };
  }, [loadProfile]);

  const applyPersistence = async (rememberDevice: boolean): Promise<void> => {
    const runtime = getArabicAuthRuntime();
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
      const runtime = getArabicAuthRuntime();
      if (!runtime) {
        return {
          ok: false,
          messageAr:
            'خدمة الحسابات السحابية غير متاحة على هذه النسخة حالياً. يمكنك المتابعة في القراءة كزائر دون حساب.',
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
        setIsEmailVerified(Boolean(cred.user.emailVerified));

        try {
          await sendVerificationWithActionUrl(cred.user);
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
            : 'تم إنشاء حسابك وتسجيل الدخول بنجاح. ستُستكمل مزامنة ملفك السحابي تلقائياً عند توفر الاتصال.',
        };
      } catch (error) {
        logAuthDiagnostic('signUp', error);
        const mapped = getAuthErrorMessageAr(error);
        return {ok: false, code: mapped.code, messageAr: mapped.messageAr};
      }
    },
    [sendVerificationWithActionUrl, startVerificationCooldown]
  );

  const signIn: AuthContextValue['signIn'] = useCallback(
    async ({email, password, rememberDevice}) => {
      const runtime = getArabicAuthRuntime();
      if (!runtime) {
        return {
          ok: false,
          messageAr:
            'خدمة الحسابات السحابية غير متاحة على هذه النسخة حالياً. يمكنك المتابعة في القراءة كزائر دون حساب.',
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
        setIsEmailVerified(Boolean(cred.user.emailVerified));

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
      const runtime = getArabicAuthRuntime();
      if (!runtime) return {ok: false};
      const uid = user?.uid;
      try {
        if (clearLocalData) {
          await clearLocalSyncedData(uid);
        }
        await signOut(runtime.auth);
        setUser(null);
        setIsEmailVerified(false);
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

  const sendPasswordReset = useCallback(
    async (email: string): Promise<AuthActionResult> => {
      const runtime = getArabicAuthRuntime();
      if (!runtime) {
        return {
          ok: false,
          messageAr:
            'خدمة الحسابات السحابية غير متاحة على هذه النسخة حالياً.',
        };
      }
      const emailRes = validateEmail(email);
      if (!emailRes.valid) return {ok: false, messageAr: emailRes.errorAr ?? ''};

      if (passwordResetCooldownSec > 0) {
        return {
          ok: false,
          messageAr: `يرجى الانتظار ${passwordResetCooldownSec} ثانية قبل طلب رابط جديد.`,
        };
      }

      const actionCodeSettings = getAuthActionCodeSettings();
      try {
        try {
          await sendPasswordResetEmail(
            runtime.auth,
            emailRes.normalized,
            actionCodeSettings
          );
        } catch (err) {
          if (extractErrorInfo(err).code === 'auth/unauthorized-continue-uri') {
            await sendPasswordResetEmail(runtime.auth, emailRes.normalized);
          } else {
            throw err;
          }
        }
        startPasswordResetCooldown(60);
      } catch (error) {
        const mapped = getAuthErrorMessageAr(error);
        // Prevent account enumeration while surfacing real input/network/rate-limit issues
        if (mapped.code === 'auth/user-not-found') {
          startPasswordResetCooldown(60);
          return {
            ok: true,
            messageAr:
              'إن كان البريد مسجلاً لدينا، ستصلك رسالة إعادة التعيين خلال دقائق.',
          };
        }
        logAuthDiagnostic('sendPasswordReset', error);
        return {ok: false, code: mapped.code, messageAr: mapped.messageAr};
      }

      return {
        ok: true,
        messageAr:
          'أرسلنا رابط إعادة تعيين كلمة المرور إلى بريدك الإلكتروني.',
      };
    },
    [passwordResetCooldownSec, startPasswordResetCooldown]
  );

  const resendVerificationEmail = useCallback(async (): Promise<AuthActionResult> => {
    const runtime = getArabicAuthRuntime();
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
      await sendVerificationWithActionUrl(runtime.auth.currentUser);
      startVerificationCooldown(60);
      return {ok: true, messageAr: 'تم إرسال رابط التفعيل إلى بريدك الإلكتروني.'};
    } catch (error) {
      logAuthDiagnostic('resendVerificationEmail', error);
      const mapped = getAuthErrorMessageAr(error);
      return {ok: false, code: mapped.code, messageAr: mapped.messageAr};
    }
  }, [sendVerificationWithActionUrl, startVerificationCooldown, verificationCooldownSec]);

  const refreshVerificationStatus = useCallback(async (): Promise<VerificationRefreshResult> => {
    const runtime = getArabicAuthRuntime();
    if (!runtime?.auth.currentUser) {
      setIsEmailVerified(false);
      return {verified: false, messageAr: 'يرجى تسجيل الدخول أولاً.'};
    }
    try {
      await runtime.auth.currentUser.reload();
      const verified = Boolean(runtime.auth.currentUser.emailVerified);
      setUser(runtime.auth.currentUser);
      setIsEmailVerified(verified);
      return verified
        ? {
            verified: true,
            messageAr: 'تم تأكيد تفعيل بريدك الإلكتروني بنجاح.',
          }
        : {
            verified: false,
            messageAr:
              'لم يتم تأكيد التفعيل بعد. يرجى فتح الرسالة المرسلة إلى بريدك ثم الضغط على الرابط قبل إعادة المحاولة.',
          };
    } catch (error) {
      logAuthDiagnostic('refreshVerificationStatus', error);
      const verified = Boolean(runtime.auth.currentUser?.emailVerified);
      setIsEmailVerified(verified);
      return {
        verified,
        offline: true,
        messageAr:
          'تعذّر التحقق من حالة التفعيل حالياً. يرجى التأكد من الاتصال بالإنترنت والمحاولة مجدداً.',
      };
    }
  }, []);

  const updateUserDisplayName = useCallback(
    async (nextName: string): Promise<AuthActionResult> => {
      const runtime = getArabicAuthRuntime();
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
      const runtime = getArabicAuthRuntime();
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
        setIsEmailVerified(false);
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
        isEmailVerified,
        profile,
        syncing,
        lastSyncedAt,
        syncMessageAr,
        pendingMergeDecision,
        verificationCooldownSec,
        passwordResetCooldownSec,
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
