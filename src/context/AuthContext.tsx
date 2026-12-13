import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  auth,
  authFetch,
  logOut,
  mapFirebaseAuthError,
  reloadFirebaseUser,
  resendEmailVerification,
} from '../lib/firebase';
import type { OrganizerPermissionsInfo, UserProfile, UserRole, UserSettings } from '../types';
import { AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';

interface ToastItem {
  id: string;
  type: 'success' | 'error' | 'info';
  message: string;
}

interface ConfirmOptions {
  title: string;
  message: string;
  confirmLabel?: string;
  destructive?: boolean;
}

interface AuthContextValue {
  firebaseUser: User | null;
  profile: UserProfile | null;
  settings: UserSettings | null;
  authorizedRoles: UserRole[];
  assignedClubIds: number[];
  organizerPermissions: OrganizerPermissionsInfo | null;
  loading: boolean;
  authFlowBusy: boolean;
  setAuthFlowBusy: (busy: boolean) => void;
  unreadNotifications: number;
  setUnreadNotifications: React.Dispatch<React.SetStateAction<number>>;
  refreshProfile: (options?: { throwOnError?: boolean }) => Promise<UserProfile | null>;
  switchWorkspaceRole: (role: UserRole) => Promise<boolean>;
  resendVerificationEmail: () => Promise<boolean>;
  refreshEmailVerificationStatus: () => Promise<boolean>;
  signOutUser: () => Promise<void>;
  toast: (message: string, type?: 'success' | 'error' | 'info') => void;
  confirm: (options: ConfirmOptions) => Promise<boolean>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [settings, setSettings] = useState<UserSettings | null>(null);
  const [authorizedRoles, setAuthorizedRoles] = useState<UserRole[]>(['student']);
  const [assignedClubIds, setAssignedClubIds] = useState<number[]>([]);
  const [organizerPermissions, setOrganizerPermissions] = useState<OrganizerPermissionsInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [authFlowBusy, setAuthFlowBusyState] = useState(false);
  const authFlowBusyRef = React.useRef(false);
  const setAuthFlowBusy = useCallback((v: boolean) => {
    authFlowBusyRef.current = v;
    setAuthFlowBusyState(v);
  }, []);
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [confirmState, setConfirmState] = useState<{
    options: ConfirmOptions;
    resolve: (v: boolean) => void;
  } | null>(null);

  const toast = useCallback((message: string, type: 'success' | 'error' | 'info' = 'info') => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev, { id, type, message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4200);
  }, []);

  const confirm = useCallback((options: ConfirmOptions) => {
    return new Promise<boolean>((resolve) => {
      setConfirmState({ options, resolve });
    });
  }, []);

  const clearProtectedState = useCallback(() => {
    setProfile(null);
    setSettings(null);
    setAuthorizedRoles(['student']);
    setAssignedClubIds([]);
    setOrganizerPermissions(null);
    setUnreadNotifications(0);
  }, []);

  const refreshProfile = useCallback(
    async (options?: { throwOnError?: boolean }): Promise<UserProfile | null> => {
      if (!auth.currentUser) {
        clearProtectedState();
        return null;
      }
      try {
        const res = await authFetch('/api/me');
        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          const msg = errData.error || `Failed to load user profile (HTTP ${res.status})`;
          if (options?.throwOnError) {
            throw new Error(msg);
          }
          toast(msg, 'error');
          return null;
        }
        const data = await res.json();
        const rawProfile = data.profile || {};
        const resolvedRoles: UserRole[] =
          rawProfile.authorizedRoles || data.authorizedRoles || [rawProfile.role || 'student'];
        const resolvedClubIds: number[] = rawProfile.assignedClubIds || data.assignedClubIds || [];
        const resolvedPerms: OrganizerPermissionsInfo | null =
          rawProfile.organizerPermissions ?? data.organizerPermissions ?? null;

        const loadedProfile: UserProfile = {
          ...rawProfile,
          authorizedRoles: resolvedRoles,
          assignedClubIds: resolvedClubIds,
          organizerPermissions: resolvedPerms,
        };
        setProfile(loadedProfile);
        setSettings(data.settings);
        setAuthorizedRoles(resolvedRoles);
        setAssignedClubIds(resolvedClubIds);
        setOrganizerPermissions(resolvedPerms);

        const notifRes = await authFetch('/api/notifications');
        if (notifRes.ok) {
          const ndata = await notifRes.json();
          setUnreadNotifications(ndata.unreadCount ?? 0);
        }
        return loadedProfile;
      } catch (err) {
        console.error('Failed to sync profile:', err);
        if (options?.throwOnError) {
          throw err;
        }
        return null;
      }
    },
    [clearProtectedState, toast],
  );

  const switchWorkspaceRole = useCallback(
    async (role: UserRole): Promise<boolean> => {
      try {
        const res = await authFetch('/api/auth/switch-role', {
          method: 'POST',
          body: JSON.stringify({ role }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          toast(data.error || 'Cannot switch to unauthorized role.', 'error');
          return false;
        }
        await refreshProfile();
        return true;
      } catch {
        toast('Failed to switch workspace role.', 'error');
        return false;
      }
    },
    [refreshProfile, toast],
  );

  const handleResendVerificationEmail = useCallback(async (): Promise<boolean> => {
    try {
      await resendEmailVerification();
      toast('Verification email sent. Check your inbox and spam folder.', 'success');
      return true;
    } catch (err) {
      const parsed = mapFirebaseAuthError(err);
      toast(parsed.message, 'error');
      return false;
    }
  }, [toast]);

  const refreshEmailVerificationStatus = useCallback(async (): Promise<boolean> => {
    try {
      const verified = await reloadFirebaseUser();
      if (auth.currentUser) {
        setFirebaseUser(auth.currentUser);
      }
      await refreshProfile();
      if (verified) {
        toast('Email address verified!', 'success');
      } else {
        toast('Email is not verified yet. Please click the link sent to your inbox.', 'info');
      }
      return verified;
    } catch (err) {
      const parsed = mapFirebaseAuthError(err);
      toast(parsed.message, 'error');
      return false;
    }
  }, [refreshProfile, toast]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (user) {
        if (!authFlowBusyRef.current) {
          await refreshProfile();
        }
      } else {
        clearProtectedState();
      }
      setLoading(false);
    });
    return () => unsub();
  }, [refreshProfile, clearProtectedState]);

  const signOutUser = useCallback(async () => {
    await logOut();
    setFirebaseUser(null);
    clearProtectedState();
    toast('Signed out of CampusForge.', 'info');
  }, [clearProtectedState, toast]);

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        profile,
        settings,
        authorizedRoles,
        assignedClubIds,
        organizerPermissions,
        loading,
        authFlowBusy,
        setAuthFlowBusy,
        unreadNotifications,
        setUnreadNotifications,
        refreshProfile,
        switchWorkspaceRole,
        resendVerificationEmail: handleResendVerificationEmail,
        refreshEmailVerificationStatus,
        signOutUser,
        toast,
        confirm,
      }}
    >
      {children}

      {/* Accessible Toast Stack */}
      <div
        aria-live="polite"
        className="fixed bottom-20 md:bottom-6 right-4 md:right-6 z-50 flex flex-col gap-2 max-w-sm w-full pointer-events-none px-2 md:px-0"
      >
        {toasts.map((t) => (
          <div
            key={t.id}
            className="pointer-events-auto flex items-start gap-3 rounded-xl bg-[#302044]/95 backdrop-blur-xl border border-[#B69CFF]/25 px-4 py-3 shadow-2xl text-sm text-[#F8F3FF]"
          >
            {t.type === 'success' && <CheckCircle2 className="w-4 h-4 text-[#6EE7B7] shrink-0 mt-0.5" />}
            {t.type === 'error' && <AlertTriangle className="w-4 h-4 text-[#FF7867] shrink-0 mt-0.5" />}
            {t.type === 'info' && <Info className="w-4 h-4 text-[#B69CFF] shrink-0 mt-0.5" />}
            <span className="flex-1 leading-snug">{t.message}</span>
            <button
              type="button"
              aria-label="Dismiss notification"
              onClick={() => setToasts((prev) => prev.filter((item) => item.id !== t.id))}
              className="text-[#CBBCE3] hover:text-[#F8F3FF] p-1"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        ))}
      </div>

      {/* Global Confirmation Dialog */}
      {confirmState && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#120A1C]/75 backdrop-blur-md p-4"
        >
          <div className="w-full max-w-md rounded-2xl aurora-glass-elevated p-6 shadow-2xl">
            <h3 className="text-lg font-semibold text-[#F8F3FF]">{confirmState.options.title}</h3>
            <p className="mt-2 text-sm text-[#CBBCE3] leading-relaxed">{confirmState.options.message}</p>
            <div className="mt-6 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => {
                  confirmState.resolve(false);
                  setConfirmState(null);
                }}
                className="px-4 py-2.5 text-sm font-medium rounded-xl border border-[#B69CFF]/25 text-[#F8F3FF] hover:bg-[#302044]/80 transition-colors whitespace-nowrap"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  confirmState.resolve(true);
                  setConfirmState(null);
                }}
                className={`px-4 py-2.5 text-sm font-semibold rounded-xl transition-colors whitespace-nowrap ${
                  confirmState.options.destructive
                    ? 'bg-[#FF7867] hover:bg-[#FF6350] text-[#21152F]'
                    : 'bg-[#B69CFF] hover:bg-[#C6B2FF] text-[#21152F]'
                }`}
              >
                {confirmState.options.confirmLabel || 'Confirm'}
              </button>
            </div>
          </div>
        </div>
      )}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
