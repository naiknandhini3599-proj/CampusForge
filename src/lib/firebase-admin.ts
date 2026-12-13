import 'dotenv/config';
import { initializeApp, getApps, getApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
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

const envApiKey = cleanEnvValue(process.env['VITE_FIREBASE_API_KEY']);
const envClientProjectId = cleanEnvValue(process.env['VITE_FIREBASE_PROJECT_ID']);
const envAppId = cleanEnvValue(process.env['VITE_FIREBASE_APP_ID']);
const envServerProjectId = cleanEnvValue(process.env['FIREBASE_PROJECT_ID']);

// Only switch server token verification away from firebase-applet-config.json when complete client Web App credentials exist,
// preventing client/server Firebase project audience ("aud") mismatches.
export const HAS_COMPLETE_FIREBASE_ENV = Boolean(envApiKey && (envClientProjectId || envServerProjectId) && envAppId);
const resolvedEnvProjectId = HAS_COMPLETE_FIREBASE_ENV ? envServerProjectId || envClientProjectId : '';

export const ADMIN_FIREBASE_PROJECT_ID = resolvedEnvProjectId || firebaseConfig.projectId;
export const ADMIN_FIREBASE_CONFIG_SOURCE = resolvedEnvProjectId ? 'env' : 'firebase-applet-config.json';

const adminApp = getApps().length
  ? getApp()
  : initializeApp({
      projectId: ADMIN_FIREBASE_PROJECT_ID,
    });

export const adminAuth = getAuth(adminApp);
