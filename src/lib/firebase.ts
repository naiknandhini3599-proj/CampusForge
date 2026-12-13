import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  confirmPasswordReset,
  sendEmailVerification,
  updatePassword,
  updateProfile,
  signOut,
  reload,
  setPersistence,
  browserLocalPersistence,
  browserSessionPersistence,
  EmailAuthProvider,
  reauthenticateWithCredential,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

function cleanEnvValue(value?: string): string {
  const trimmed = (value || '').trim();
  if (
    !trimmed ||
    trimmed === 'your-api-key' ||
    trimmed === 'your-app-id' ||
    trimmed.startsWith('MY_')
  ) {
    return '';
  }
  return trimmed;
}

const envApiKey = cleanEnvValue(import.meta.env.VITE_FIREBASE_API_KEY);
const envAuthDomain = cleanEnvValue(import.meta.env.VITE_FIREBASE_AUTH_DOMAIN);
const envProjectId = cleanEnvValue(import.meta.env.VITE_FIREBASE_PROJECT_ID);
const envStorageBucket = cleanEnvValue(import.meta.env.VITE_FIREBASE_STORAGE_BUCKET);
const envMessagingSenderId = cleanEnvValue(import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID);
const envAppId = cleanEnvValue(import.meta.env.VITE_FIREBASE_APP_ID);

const hasAnyEnv = Boolean(envApiKey || envProjectId || envAppId);
const hasCompleteEnvConfig = Boolean(envApiKey && envProjectId && envAppId);

const activeFirebaseConfig = hasCompleteEnvConfig
  ? {
      apiKey: envApiKey,
      authDomain: envAuthDomain || `${envProjectId}.firebaseapp.com`,
      projectId: envProjectId,
      storageBucket: envStorageBucket || `${envProjectId}.firebasestorage.app`,
      messagingSenderId: envMessagingSenderId,
      appId: envAppId,
    }
  : firebaseConfig;

export const FIREBASE_PROJECT_ID = activeFirebaseConfig.projectId;
export const FIREBASE_CONFIG_SOURCE = hasCompleteEnvConfig ? 'env' : 'firebase-applet-config.json';
export const FIREBASE_ENV_INCOMPLETE = hasAnyEnv && !hasCompleteEnvConfig;

const app = getApps().length ? getApp() : initializeApp(activeFirebaseConfig);
export const auth = getAuth(app);
export const googleAuthProvider = new GoogleAuthProvider();
googleAuthProvider.setCustomParameters({ prompt: 'select_account' });

export interface ParsedFirebaseAuthError {
  code: string;
  message: string;
  isProviderDisabled: boolean;
}

export function mapFirebaseAuthError(err: unknown): ParsedFirebaseAuthError {
  const code = (err as { code?: string })?.code || '';
  switch (code) {
    case 'auth/configuration-not-found':
      return {
        code,
        isProviderDisabled: true,
        message: `Firebase Authentication is not initialized yet for project ${FIREBASE_PROJECT_ID}. Open Firebase Console > Build > Authentication > Get started, then enable Email/Password and Google.`,
      };
    case 'auth/operation-not-allowed':
    case 'auth/admin-restricted-operation':
      return {
        code,
        isProviderDisabled: true,
        message:
          'Email/Password Sign-In is currently disabled in Firebase Console for this project. Enable Authentication > Sign-in method > Email/Password in Firebase Console to activate email accounts.',
      };
    case 'auth/email-already-in-use':
      return {
        code,
        isProviderDisabled: false,
        message: 'An account with this email address already exists. Please sign in or reset your password.',
      };
    case 'auth/invalid-email':
      return {
        code,
        isProviderDisabled: false,
        message: 'Please enter a valid email address.',
      };
    case 'auth/weak-password':
      return {
        code,
        isProviderDisabled: false,
        message: 'Password is too weak. Use at least 6 characters with letters and numbers.',
      };
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return {
        code,
        isProviderDisabled: false,
        message: 'Invalid email or password. Please check your credentials and try again.',
      };
    case 'auth/user-disabled':
      return {
        code,
        isProviderDisabled: false,
        message: 'This account has been disabled. Contact a Platform Admin for assistance.',
      };
    case 'auth/too-many-requests':
      return {
        code,
        isProviderDisabled: false,
        message: 'Too many attempts detected. Please wait a moment before trying again.',
      };
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return {
        code,
        isProviderDisabled: false,
        message: 'Google sign-in popup was closed before completing. You can try again anytime.',
      };
    case 'auth/popup-blocked':
      return {
        code,
        isProviderDisabled: false,
        message: 'Browser blocked the sign-in popup. Please allow popups for this site and try again.',
      };
    case 'auth/account-exists-with-different-credential':
      return {
        code,
        isProviderDisabled: false,
        message: 'An account already exists with this email using a different sign-in method.',
      };
    case 'auth/expired-action-code':
    case 'auth/invalid-action-code':
      return {
        code,
        isProviderDisabled: false,
        message: 'This password reset link or code is invalid or expired. Request a new reset email.',
      };
    case 'auth/requires-recent-login':
      return {
        code,
        isProviderDisabled: false,
        message: 'For security, please sign out and sign in again before updating your password.',
      };
    case 'auth/network-request-failed':
      return {
        code,
        isProviderDisabled: false,
        message: 'Network error while contacting Firebase Authentication. Check your connection and retry.',
      };
    default:
      return {
        code,
        isProviderDisabled: false,
        message: err instanceof Error ? err.message : 'Authentication failed. Please try again.',
      };
  }
}

export async function configureAuthPersistence(rememberMe: boolean): Promise<void> {
  await setPersistence(auth, rememberMe ? browserLocalPersistence : browserSessionPersistence);
}

export const signInWithGoogle = async (rememberMe = true) => {
  await configureAuthPersistence(rememberMe);
  return signInWithPopup(auth, googleAuthProvider);
};

export const signInWithEmail = async (email: string, password: string, rememberMe = true) => {
  await configureAuthPersistence(rememberMe);
  return signInWithEmailAndPassword(auth, email, password);
};

export const registerWithEmail = async (
  email: string,
  password: string,
  displayName: string,
  rememberMe = true,
) => {
  await configureAuthPersistence(rememberMe);
  const credential = await createUserWithEmailAndPassword(auth, email, password);
  if (displayName.trim()) {
    await updateProfile(credential.user, { displayName: displayName.trim() });
  }
  let verificationSent = false;
  let verificationError: string | undefined;
  try {
    await sendEmailVerification(credential.user);
    verificationSent = true;
  } catch (err) {
    verificationError = mapFirebaseAuthError(err).message;
  }
  return { credential, verificationSent, verificationError };
};

export const resendEmailVerification = async (): Promise<void> => {
  const user = auth.currentUser;
  if (!user) throw new Error('No signed-in user found.');
  await sendEmailVerification(user);
};

export const reloadFirebaseUser = async (): Promise<boolean> => {
  const user = auth.currentUser;
  if (!user) return false;
  await reload(user);
  await user.getIdToken(true);
  return Boolean(auth.currentUser?.emailVerified);
};

export const requestPasswordReset = (email: string) => sendPasswordResetEmail(auth, email);

export const completePasswordReset = (oobCode: string, newPassword: string) =>
  confirmPasswordReset(auth, oobCode, newPassword);

export const changeUserPassword = async (currentPassword: string, newPassword: string) => {
  const user = auth.currentUser;
  if (!user || !user.email) {
    throw new Error('No email-authenticated user is signed in.');
  }
  const credential = EmailAuthProvider.credential(user.email, currentPassword);
  await reauthenticateWithCredential(user, credential);
  await updatePassword(user, newPassword);
};

export const logOut = () => signOut(auth);

export async function authFetch(input: string, init: RequestInit = {}): Promise<Response> {
  await auth.authStateReady();
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Authentication required. Please sign in to continue.');
  }
  const token = await user.getIdToken();
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${token}`);
  if (typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  return fetch(input, { ...init, headers });
}

export async function optionalAuthFetch(input: string, init: RequestInit = {}): Promise<Response> {
  await auth.authStateReady();
  const user = auth.currentUser;
  const headers = new Headers(init.headers);
  if (user) {
    const token = await user.getIdToken();
    headers.set('Authorization', `Bearer ${token}`);
  }
  if (typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  return fetch(input, { ...init, headers });
}
