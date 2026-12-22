import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  signOut,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  sendPasswordResetEmail,
  sendEmailVerification,
  updateProfile,
} from 'firebase/auth';
import { getFirestore, doc, getDocFromServer } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
export const firebaseProjectId = firebaseConfig.projectId;
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleAuthProvider = new GoogleAuthProvider();
googleAuthProvider.setCustomParameters({ prompt: 'select_account' });

export const signInWithGoogle = () => signInWithPopup(auth, googleAuthProvider);
export const signInWithGoogleRedirect = () => signInWithRedirect(auth, googleAuthProvider);
export const completeGoogleRedirect = () => getRedirectResult(auth);
export const logOut = () => signOut(auth);

export function getAuthorizedDomainsConsoleUrl(): string {
  return `https://console.firebase.google.com/project/${firebaseConfig.projectId}/authentication/settings`;
}

export async function registerWithEmail(email: string, password: string, displayName: string) {
  const cred = await createUserWithEmailAndPassword(auth, email, password);
  if (displayName) {
    await updateProfile(cred.user, { displayName });
  }
  await sendEmailVerification(cred.user);
  return cred;
}

export const loginWithEmail = (email: string, password: string) =>
  signInWithEmailAndPassword(auth, email, password);

export const resetPasswordEmail = (email: string) => sendPasswordResetEmail(auth, email);

export const resendVerificationEmail = async () => {
  if (auth.currentUser) {
    await sendEmailVerification(auth.currentUser);
  }
};

export const reloadCurrentUser = async () => {
  if (!auth.currentUser) return null;
  await auth.currentUser.reload();
  return auth.currentUser;
};

export interface ParsedAuthError {
  message: string;
  isCancelled?: boolean;
  code?: string;
  needsDomainAuth?: boolean;
  hostname?: string;
  suggestRedirect?: boolean;
}

export function formatAuthError(err: unknown): ParsedAuthError {
  const raw = err instanceof Error ? err.message : String(err || '');
  const code = (err as { code?: string } | null)?.code || '';
  const hostname = typeof window !== 'undefined' ? window.location.hostname : '';

  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request' || raw.includes('popup-closed-by-user')) {
    return { message: '', isCancelled: true, code };
  }
  if (code === 'auth/unauthorized-domain' || raw.includes('unauthorized-domain')) {
    return {
      code: 'auth/unauthorized-domain',
      needsDomainAuth: true,
      hostname,
      message: hostname
        ? `Google Sign-In is blocked because "${hostname}" is not yet authorized in Firebase Authentication. Add this domain to Authorized Domains in Firebase Console, wait a few seconds, and try again.`
        : 'Google Sign-In is blocked because this domain is not yet listed in Firebase Authentication Authorized Domains.',
    };
  }
  if (
    code === 'auth/popup-blocked' ||
    raw.includes('popup-blocked') ||
    code === 'auth/operation-not-supported-in-this-environment' ||
    raw.includes('operation-not-supported-in-this-environment')
  ) {
    return {
      code,
      suggestRedirect: true,
      message: 'Your browser blocked the Google sign-in popup. You can allow popups or use Redirect Sign-In below.',
    };
  }
  if (code === 'auth/web-storage-unsupported' || raw.includes('web-storage-unsupported')) {
    return {
      code,
      message: 'Browser storage or cookies are blocked. Enable cookies/storage (or exit private mode) and try again.',
    };
  }
  if (code === 'auth/account-exists-with-different-credential' || raw.includes('account-exists-with-different-credential')) {
    return {
      code,
      message: 'An account already exists with this email using a different sign-in method. Try signing in with your original method.',
    };
  }
  if (
    code === 'auth/api-key-not-valid' ||
    code === 'auth/invalid-api-key' ||
    raw.includes('api-key-not-valid') ||
    raw.includes('requests-from-referer')
  ) {
    return {
      code,
      needsDomainAuth: true,
      hostname,
      message:
        'This domain is blocked by the project API key or auth configuration. Verify your domain is allowed in Firebase Authentication Authorized Domains and Google Cloud API key HTTP referrers.',
    };
  }
  if (code === 'auth/user-disabled' || raw.includes('user-disabled')) {
    return {
      code,
      message: 'This account has been disabled. Contact the workspace administrator for assistance.',
    };
  }
  if (code === 'auth/operation-not-allowed' || raw.includes('operation-not-allowed')) {
    return {
      code,
      message:
        'Email/Password sign-in is not enabled yet for this project. Use "Continue with Google" above for instant one-click access.',
    };
  }
  if (
    code === 'auth/invalid-credential' ||
    code === 'auth/wrong-password' ||
    code === 'auth/user-not-found' ||
    raw.includes('invalid-credential')
  ) {
    return { code, message: 'Incorrect email or password. Double-check your credentials or reset your password.' };
  }
  if (code === 'auth/email-already-in-use' || raw.includes('email-already-in-use')) {
    return { code, message: 'An account with this email already exists. Switch to Sign In or continue with Google.' };
  }
  if (code === 'auth/weak-password' || raw.includes('weak-password')) {
    return { code, message: 'Please choose a stronger password (at least 6 characters).' };
  }
  if (code === 'auth/too-many-requests' || raw.includes('too-many-requests')) {
    return { code, message: 'Too many attempts. Please wait a moment or sign in with Google.' };
  }
  if (code === 'auth/network-request-failed' || raw.includes('network-request-failed')) {
    return { code, message: 'Network connection interrupted. Check your internet connection and retry.' };
  }
  if (code === 'auth/invalid-email' || raw.includes('invalid-email')) {
    return { code, message: 'Please enter a valid email address.' };
  }
  if (code === 'auth/internal-error' || code === 'auth/configuration-not-found') {
    return {
      code,
      needsDomainAuth: Boolean(hostname && !hostname.includes('run.app') && hostname !== 'localhost'),
      hostname,
      message: 'Google Sign-In could not complete. Please refresh the page and try again.',
    };
  }
  return {
    code,
    message:
      raw.replace(/^Firebase:\s*/i, '').replace(/\s*\(auth\/[^)]+\)\.?/g, '').trim() ||
      'Authentication failed. Please try again.',
  };
}

export async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
testConnection();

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

export function getFriendlyFirestoreErrorMessage(
  error: unknown,
  fallback = 'Something went wrong while completing your request. Please try again.',
): string {
  const raw = error instanceof Error ? error.message : String(error || '');
  const trimmed = raw.trim();
  if (!trimmed) return fallback;

  let inner = trimmed;
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    try {
      const parsed = JSON.parse(trimmed) as { error?: unknown };
      if (typeof parsed.error === 'string' && parsed.error.trim()) {
        inner = parsed.error.trim();
      } else {
        return fallback;
      }
    } catch {
      return fallback;
    }
  }

  const lower = inner.toLowerCase();
  if (lower.includes('missing or insufficient permissions') || lower.includes('permission-denied')) {
    return 'You do not have permission to complete this action. Please make sure you are signed in with a verified account and try again.';
  }
  if (lower.includes('already submitted')) {
    return inner;
  }
  if (lower.includes('network') || lower.includes('unavailable') || lower.includes('offline')) {
    return 'Unable to reach the server right now. Check your internet connection and try again.';
  }
  if (lower.includes('firebase') || lower.includes('firestore') || lower.startsWith('{')) {
    return fallback;
  }
  return inner;
}

