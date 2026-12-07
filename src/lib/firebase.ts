import { FirebaseApp, getApp, getApps, initializeApp } from 'firebase/app';
import { Auth, getAuth, GoogleAuthProvider } from 'firebase/auth';
import { doc, Firestore, getDocFromServer, getFirestore } from 'firebase/firestore';
import rawFirebaseConfig from '../../firebase-applet-config.json';

export const BOOTSTRAP_ADMIN_EMAIL = 'abdul70912@gmail.com';

const env = typeof import.meta !== 'undefined' && import.meta.env ? import.meta.env : ({} as Record<string, string | undefined>);

const resolvedConfig = {
  apiKey: env.VITE_FIREBASE_API_KEY || rawFirebaseConfig?.apiKey || '',
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN || rawFirebaseConfig?.authDomain || '',
  projectId: env.VITE_FIREBASE_PROJECT_ID || rawFirebaseConfig?.projectId || '',
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET || rawFirebaseConfig?.storageBucket || '',
  messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID || rawFirebaseConfig?.messagingSenderId || '',
  appId: env.VITE_FIREBASE_APP_ID || rawFirebaseConfig?.appId || '',
  firestoreDatabaseId: env.VITE_FIREBASE_DATABASE_ID || rawFirebaseConfig?.firestoreDatabaseId || '',
};

export let firebaseInitError: string | null = null;
let app: FirebaseApp;
let db: Firestore;
let auth: Auth;

try {
  if (!resolvedConfig.apiKey || !resolvedConfig.projectId || !resolvedConfig.appId) {
    throw new Error('Firebase configuration is incomplete. Check firebase-applet-config.json or VITE_FIREBASE_* environment variables.');
  }
  app = getApps().length ? getApp() : initializeApp(resolvedConfig);
  db = resolvedConfig.firestoreDatabaseId
    ? getFirestore(app, resolvedConfig.firestoreDatabaseId)
    : getFirestore(app);
  auth = getAuth(app);
} catch (err) {
  firebaseInitError = err instanceof Error ? err.message : 'Unable to initialize Firebase.';
  console.error('Firebase initialization warning:', firebaseInitError);
  app = getApps().length ? getApp() : initializeApp({ apiKey: 'unconfigured', projectId: 'unconfigured', appId: 'unconfigured' });
  db = getFirestore(app);
  auth = getAuth(app);
}

export { db, auth };
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
      return false;
    }
    return true;
  }
}

export function makePairId(a: string, b: string): string {
  return a < b ? `${a}_${b}` : `${b}_${a}`;
}
