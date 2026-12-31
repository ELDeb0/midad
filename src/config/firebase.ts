import {initializeApp, getApp, getApps, type FirebaseApp} from 'firebase/app';
import {getAuth, type Auth} from 'firebase/auth';
import {
  initializeAppCheck,
  ReCaptchaV3Provider,
  type AppCheck,
} from 'firebase/app-check';
import {
  doc,
  getDocFromServer,
  getFirestore,
  type Firestore,
} from 'firebase/firestore';

declare const __MIDAD_FIREBASE_FALLBACK__:
  | Partial<{
      apiKey: string;
      authDomain: string;
      projectId: string;
      storageBucket: string;
      messagingSenderId: string;
      appId: string;
      firestoreDatabaseId: string;
      recaptchaSiteKey: string;
    }>
  | undefined;

interface FirebaseEnvConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket: string;
  messagingSenderId: string;
  appId: string;
  databaseId: string;
  appCheckSiteKey: string;
}

const DEFAULT_WEB_FIREBASE_CONFIG = {
  apiKey: 'AIzaSyA1uPl5TrTz_z2oEvplTm2L8fWDl6mioDY',
  authDomain: 'intrepid-channel-q4flp.firebaseapp.com',
  projectId: 'intrepid-channel-q4flp',
  storageBucket: 'intrepid-channel-q4flp.firebasestorage.app',
  messagingSenderId: '674134892202',
  appId: '1:674134892202:web:66da59e16ec85b94a57ad3',
  firestoreDatabaseId: 'ai-studio-midad-90029bbd-ae1f-4ff3-b090-c838055fba86',
  recaptchaSiteKey: '',
} as const;

function cleanValue(val: unknown): string {
  return String(val ?? '')
    .trim()
    .replace(/^['"]+|['"]+$/g, '')
    .trim();
}

function pickString(
  envVal: unknown,
  fallbackVal: unknown,
  defaultVal = ''
): string {
  const fromEnv = cleanValue(envVal);
  if (fromEnv) return fromEnv;
  const fromFallback = cleanValue(fallbackVal);
  if (fromFallback) return fromFallback;
  return cleanValue(defaultVal);
}

function readFirebaseConfig(): FirebaseEnvConfig {
  const env = import.meta.env ?? {};
  const fallback =
    typeof __MIDAD_FIREBASE_FALLBACK__ !== 'undefined' &&
    __MIDAD_FIREBASE_FALLBACK__
      ? __MIDAD_FIREBASE_FALLBACK__
      : {};

  return {
    apiKey: pickString(
      env.VITE_FIREBASE_API_KEY,
      fallback.apiKey,
      DEFAULT_WEB_FIREBASE_CONFIG.apiKey
    ),
    authDomain: pickString(
      env.VITE_FIREBASE_AUTH_DOMAIN,
      fallback.authDomain,
      DEFAULT_WEB_FIREBASE_CONFIG.authDomain
    ),
    projectId: pickString(
      env.VITE_FIREBASE_PROJECT_ID,
      fallback.projectId,
      DEFAULT_WEB_FIREBASE_CONFIG.projectId
    ),
    storageBucket: pickString(
      env.VITE_FIREBASE_STORAGE_BUCKET,
      fallback.storageBucket,
      DEFAULT_WEB_FIREBASE_CONFIG.storageBucket
    ),
    messagingSenderId: pickString(
      env.VITE_FIREBASE_MESSAGING_SENDER_ID,
      fallback.messagingSenderId,
      DEFAULT_WEB_FIREBASE_CONFIG.messagingSenderId
    ),
    appId: pickString(
      env.VITE_FIREBASE_APP_ID,
      fallback.appId,
      DEFAULT_WEB_FIREBASE_CONFIG.appId
    ),
    databaseId: pickString(
      env.VITE_FIREBASE_DATABASE_ID || env.VITE_FIREBASE_FIRESTORE_DATABASE_ID,
      fallback.firestoreDatabaseId,
      DEFAULT_WEB_FIREBASE_CONFIG.firestoreDatabaseId
    ),
    appCheckSiteKey: pickString(
      env.VITE_FIREBASE_APPCHECK_SITE_KEY,
      fallback.recaptchaSiteKey,
      DEFAULT_WEB_FIREBASE_CONFIG.recaptchaSiteKey
    ),
  };
}

export interface FirebaseRuntime {
  app: FirebaseApp;
  auth: Auth;
  db: Firestore;
  appCheck: AppCheck | null;
  databaseId: string;
}

const config = readFirebaseConfig();

export const missingFirebaseConfigKeys: string[] = [
  !config.apiKey ? 'VITE_FIREBASE_API_KEY' : '',
  !config.authDomain ? 'VITE_FIREBASE_AUTH_DOMAIN' : '',
  !config.projectId ? 'VITE_FIREBASE_PROJECT_ID' : '',
  !config.appId ? 'VITE_FIREBASE_APP_ID' : '',
].filter(Boolean);

export const isFirebaseConfigured = missingFirebaseConfigKeys.length === 0;

let cachedRuntime: FirebaseRuntime | null = null;
let connectionCheckStarted = false;
let missingConfigWarned = false;

/**
 * Lazily initializes the single Firebase Web SDK instance from Vite env overrides
 * with firebase-applet-config.json as fallback so deployed/shared builds always connect.
 * Gracefully returns null when unconfigured so Guest / Local-Only mode works 100%.
 */
export function getFirebaseRuntime(): FirebaseRuntime | null {
  if (!isFirebaseConfigured) {
    if (!missingConfigWarned && typeof console !== 'undefined') {
      missingConfigWarned = true;
      console.warn('[Midad Firebase] Missing config keys; running in Guest-only mode:', missingFirebaseConfigKeys);
    }
    return null;
  }
  if (cachedRuntime) return cachedRuntime;

  const app =
    getApps().length > 0
      ? getApp()
      : initializeApp({
          apiKey: config.apiKey,
          authDomain: config.authDomain,
          projectId: config.projectId,
          storageBucket: config.storageBucket || undefined,
          messagingSenderId: config.messagingSenderId || undefined,
          appId: config.appId,
        });

  let appCheck: AppCheck | null = null;
  if (typeof window !== 'undefined' && config.appCheckSiteKey) {
    try {
      appCheck = initializeAppCheck(app, {
        provider: new ReCaptchaV3Provider(config.appCheckSiteKey),
        isTokenAutoRefreshEnabled: true,
      });
    } catch {
      appCheck = null;
    }
  }

  const auth = getAuth(app);
  const db = config.databaseId
    ? getFirestore(app, config.databaseId)
    : getFirestore(app);

  cachedRuntime = {
    app,
    auth,
    db,
    appCheck,
    databaseId: config.databaseId || '(default)',
  };

  if (typeof window !== 'undefined' && !connectionCheckStarted) {
    connectionCheckStarted = true;
    void testFirestoreConnection(db);
  }

  return cachedRuntime;
}

/**
 * Lightweight, non-blocking server reachability probe on boot.
 * Never crashes or blocks guest reading when offline.
 */
export async function testFirestoreConnection(db: Firestore): Promise<boolean> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (message.includes('the client is offline')) {
      return false;
    }
    // Permission-denied still confirms Firestore is reachable and enforcing rules.
    return true;
  }
}
