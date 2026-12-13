import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  GraduationCap,
  Loader2,
  Mail,
  ShieldCheck,
} from 'lucide-react';
import {
  FIREBASE_ENV_INCOMPLETE,
  FIREBASE_PROJECT_ID,
  auth,
  authFetch,
  completePasswordReset,
  mapFirebaseAuthError,
  registerWithEmail,
  requestPasswordReset,
  signInWithEmail,
  signInWithGoogle,
} from '../lib/firebase';
import { useAuth } from '../context/AuthContext';
import { useDemo } from '../context/DemoContext';
import type { AppRoute, CollegeItem, UserProfile } from '../types';
import { getDefaultRouteForRole } from '../lib/roleRouting';
import { CampusForgeLogo } from './CampusForgeLogo';

export type AuthMode = 'login' | 'signup' | 'forgot' | 'reset' | 'onboarding';

interface AuthViewProps {
  initialMode: AuthMode;
  onBackToLanding: () => void;
  onAuthenticated: (nextRoute?: AppRoute, syncedProfile?: UserProfile | null) => void;
}

const INPUT_CLS =
  'w-full px-3.5 py-2.5 rounded-xl border border-[#B69CFF]/25 bg-[#21152F]/75 text-sm text-[#F8F3FF] placeholder:text-[#9D8CB8] focus:outline-none focus:border-[#B69CFF]';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function AuthView({ initialMode, onBackToLanding, onAuthenticated }: AuthViewProps) {
  const { profile, firebaseUser, refreshProfile, setAuthFlowBusy, toast } = useAuth();
  const { setIsDemoMode } = useDemo();
  const submitLockRef = useRef(false);

  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [verifiedColleges, setVerifiedColleges] = useState<CollegeItem[]>([]);
  const [selectedCollegeId, setSelectedCollegeId] = useState<number>(0);

  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [rememberSession, setRememberSession] = useState(true);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [providerDisabledNotice, setProviderDisabledNotice] = useState(false);
  const [infoMsg, setInfoMsg] = useState('');

  // Form fields
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [collegeName, setCollegeName] = useState('');
  const [department, setDepartment] = useState('');
  const [course, setCourse] = useState('');
  const [studentIdNumber, setStudentIdNumber] = useState('');
  const [academicYear, setAcademicYear] = useState('2nd Year');
  const [skillsText, setSkillsText] = useState('');
  const [interestsText, setInterestsText] = useState('');
  const [oobCode, setOobCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');

  useEffect(() => {
    setMode(initialMode);
    setErrorMsg('');
    setInfoMsg('');
    setProviderDisabledNotice(false);
  }, [initialMode]);

  useEffect(() => {
    fetch('/api/colleges')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.colleges) setVerifiedColleges(d.colleges);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const urlMode = params.get('mode');
    const code = params.get('oobCode');
    if (urlMode === 'resetPassword' && code) {
      setOobCode(code);
      setMode('reset');
    }
  }, []);

  useEffect(() => {
    if (busy || submitLockRef.current) return;
    if (firebaseUser && profile && !profile.profileCompleted && mode !== 'onboarding') {
      setFullName(profile.fullName || '');
      setCollegeName(profile.collegeName || '');
      setDepartment(profile.department || '');
      setCourse(profile.course || '');
      setStudentIdNumber(profile.studentIdNumber || '');
      setAcademicYear(profile.academicYear || '2nd Year');
      setSkillsText(profile.skills.join(', '));
      setInterestsText(profile.interests.join(', '));
      setMode('onboarding');
    } else if (firebaseUser && profile?.profileCompleted && mode !== 'onboarding' && mode !== 'reset') {
      onAuthenticated(getDefaultRouteForRole(profile.role), profile);
    }
  }, [firebaseUser, profile, mode, busy, onAuthenticated]);

  const parseTags = (raw: string) =>
    raw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 12);

  const validateEmail = (value: string) => EMAIL_REGEX.test(value.trim());

  const handleGoogleSignIn = async () => {
    if (submitLockRef.current) return;
    submitLockRef.current = true;
    setErrorMsg('');
    setInfoMsg('');
    setProviderDisabledNotice(false);
    setBusy(true);
    setAuthFlowBusy(true);
    try {
      await signInWithGoogle(rememberSession);
      const synced = await refreshProfile({ throwOnError: true });
      if (!synced) throw new Error('Unable to sync your CampusForge profile.');
      toast('Signed in with Google.', 'success');
      if (!synced.profileCompleted) {
        setFullName(synced.fullName || '');
        setCollegeName(synced.collegeName || '');
        setDepartment(synced.department || '');
        setAcademicYear(synced.academicYear || '2nd Year');
        setMode('onboarding');
      } else {
        onAuthenticated(getDefaultRouteForRole(synced.role), synced);
      }
    } catch (err: unknown) {
      const parsed = mapFirebaseAuthError(err);
      setErrorMsg(parsed.message);
    } finally {
      submitLockRef.current = false;
      setAuthFlowBusy(false);
      setBusy(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitLockRef.current) return;
    setErrorMsg('');
    setInfoMsg('');
    setProviderDisabledNotice(false);

    const cleanEmail = email.trim();
    if (!validateEmail(cleanEmail)) {
      setErrorMsg('Please enter a valid email address.');
      return;
    }
    if (!password) {
      setErrorMsg('Please enter your password.');
      return;
    }

    submitLockRef.current = true;
    setBusy(true);
    setAuthFlowBusy(true);
    try {
      await signInWithEmail(cleanEmail, password, rememberSession);
      const synced = await refreshProfile({ throwOnError: true });
      if (!synced) throw new Error('Unable to verify your CampusForge profile.');
      toast('Welcome back to CampusForge!', 'success');
      if (!synced.profileCompleted) {
        setFullName(synced.fullName || '');
        setCollegeName(synced.collegeName || '');
        setDepartment(synced.department || '');
        setAcademicYear(synced.academicYear || '2nd Year');
        setMode('onboarding');
      } else {
        onAuthenticated(getDefaultRouteForRole(synced.role), synced);
      }
    } catch (err: unknown) {
      const parsed = mapFirebaseAuthError(err);
      setErrorMsg(parsed.message);
      if (parsed.isProviderDisabled) setProviderDisabledNotice(true);
    } finally {
      submitLockRef.current = false;
      setAuthFlowBusy(false);
      setBusy(false);
    }
  };

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitLockRef.current) return;
    setErrorMsg('');
    setInfoMsg('');
    setProviderDisabledNotice(false);

    const cleanName = fullName.trim();
    const cleanEmail = email.trim();
    const cleanDept = department.trim();
    const chosenCollege = verifiedColleges.find((c) => c.id === selectedCollegeId);
    const resolvedCollegeName = chosenCollege?.name || collegeName.trim();

    if (cleanName.length < 2) {
      setErrorMsg('Please enter your full name (at least 2 characters).');
      return;
    }
    if (!validateEmail(cleanEmail)) {
      setErrorMsg('Please enter a valid email address.');
      return;
    }
    if (password.length < 6) {
      setErrorMsg('Password must be at least 6 characters long.');
      return;
    }
    if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) {
      setErrorMsg('Password must include at least one letter and one number.');
      return;
    }
    if (password !== confirmPassword) {
      setErrorMsg('Password and Confirm Password do not match.');
      return;
    }
    if (!resolvedCollegeName) {
      setErrorMsg('Please select or enter your college name.');
      return;
    }
    if (!cleanDept) {
      setErrorMsg('Please enter your course or department.');
      return;
    }
    if (!studentIdNumber.trim()) {
      setErrorMsg('Please enter your Student ID / enrollment number.');
      return;
    }
    if (!academicYear.trim()) {
      setErrorMsg('Please select your academic year.');
      return;
    }

    submitLockRef.current = true;
    setBusy(true);
    setAuthFlowBusy(true);
    try {
      let verificationSent = false;
      const alreadySignedInSameEmail =
        Boolean(auth.currentUser?.email) &&
        auth.currentUser!.email!.toLowerCase() === cleanEmail.toLowerCase();

      if (!alreadySignedInSameEmail) {
        const regRes = await registerWithEmail(cleanEmail, password, cleanName, rememberSession);
        verificationSent = regRes.verificationSent;
      }

      const profileRes = await authFetch('/api/me/profile', {
        method: 'PUT',
        body: JSON.stringify({
          fullName: cleanName,
          collegeId: selectedCollegeId > 0 ? selectedCollegeId : undefined,
          collegeName: resolvedCollegeName,
          department: cleanDept,
          course: course.trim() || cleanDept,
          studentIdNumber: studentIdNumber.trim(),
          academicYear: academicYear.trim(),
          skills: parseTags(skillsText),
          interests: parseTags(interestsText),
          profileCompleted: true,
        }),
      });
      if (!profileRes.ok) {
        const errData = await profileRes.json().catch(() => ({}));
        throw new Error(
          errData.error || 'Account created, but saving your student profile failed. Click Create Account to retry.',
        );
      }

      const synced = await refreshProfile({ throwOnError: true });
      if (!synced) {
        throw new Error('Profile saved, but failed to retrieve assigned role from server.');
      }
      toast(
        verificationSent
          ? `Account created! Verification email sent to ${cleanEmail}.`
          : 'Account created and signed in. Verification email was not sent automatically—click Resend Email in the verification banner.',
        verificationSent ? 'success' : 'info',
      );
      onAuthenticated(getDefaultRouteForRole(synced.role), synced);
    } catch (err: unknown) {
      const parsed = mapFirebaseAuthError(err);
      setErrorMsg(parsed.message);
      if (parsed.isProviderDisabled) setProviderDisabledNotice(true);
    } finally {
      submitLockRef.current = false;
      setAuthFlowBusy(false);
      setBusy(false);
    }
  };

  const handleOnboardingSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitLockRef.current) return;
    setErrorMsg('');
    const chosenCollege = verifiedColleges.find((c) => c.id === selectedCollegeId);
    const resolvedCollegeName = chosenCollege?.name || collegeName.trim();

    if (!fullName.trim() || !resolvedCollegeName || !department.trim() || !studentIdNumber.trim()) {
      setErrorMsg('Please enter your Full Name, College Name, Department, and Student ID / Enrollment Number to continue.');
      return;
    }
    submitLockRef.current = true;
    setBusy(true);
    setAuthFlowBusy(true);
    try {
      const res = await authFetch('/api/me/profile', {
        method: 'PUT',
        body: JSON.stringify({
          fullName: fullName.trim(),
          collegeId: selectedCollegeId > 0 ? selectedCollegeId : undefined,
          collegeName: resolvedCollegeName,
          department: department.trim(),
          course: course.trim() || department.trim(),
          studentIdNumber: studentIdNumber.trim(),
          academicYear: academicYear.trim(),
          skills: parseTags(skillsText),
          interests: parseTags(interestsText),
          profileCompleted: true,
        }),
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || 'Failed to save profile');
      }
      const synced = await refreshProfile({ throwOnError: true });
      if (!synced) throw new Error('Unable to load assigned role after onboarding.');
      toast('Student onboarding complete!', 'success');
      onAuthenticated(getDefaultRouteForRole(synced.role), synced);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save profile.');
    } finally {
      submitLockRef.current = false;
      setAuthFlowBusy(false);
      setBusy(false);
    }
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setInfoMsg('');
    setProviderDisabledNotice(false);
    const cleanEmail = email.trim();
    if (!validateEmail(cleanEmail)) {
      setErrorMsg('Enter a valid account email address.');
      return;
    }
    setBusy(true);
    try {
      await requestPasswordReset(cleanEmail);
      setInfoMsg(
        `If an account exists for ${cleanEmail}, a password reset link has been sent to your inbox.`,
      );
    } catch (err) {
      const parsed = mapFirebaseAuthError(err);
      setErrorMsg(parsed.message);
      if (parsed.isProviderDisabled) setProviderDisabledNotice(true);
    } finally {
      setBusy(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setInfoMsg('');
    if (!oobCode.trim()) {
      setErrorMsg('Password reset code is missing or invalid.');
      return;
    }
    if (newPassword.length < 6 || !/[A-Za-z]/.test(newPassword) || !/\d/.test(newPassword)) {
      setErrorMsg('New password must be at least 6 characters and contain both letters and numbers.');
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setErrorMsg('New password and Confirm Password do not match.');
      return;
    }
    setBusy(true);
    try {
      await completePasswordReset(oobCode.trim(), newPassword);
      setNewPassword('');
      setConfirmNewPassword('');
      setInfoMsg('Password updated successfully. Sign in with your new password.');
      toast('Password updated. You can sign in now.', 'success');
      setMode('login');
      if (window.location.search) {
        window.history.replaceState({}, '', '/auth');
      }
    } catch (err) {
      const parsed = mapFirebaseAuthError(err);
      setErrorMsg(parsed.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-transparent flex flex-col justify-center py-10 px-4 sm:px-6 text-[#F8F3FF]">
      <div className="max-w-lg w-full mx-auto">
        <div className="flex items-center justify-between mb-6">
          <button
            type="button"
            onClick={onBackToLanding}
            className="inline-flex items-center gap-2 text-sm font-medium text-[#CBBCE3] hover:text-[#F8F3FF] transition-colors min-h-[44px]"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to CampusForge</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setIsDemoMode(true);
              onAuthenticated('/student/dashboard');
            }}
            className="text-xs font-semibold text-[#FFB477] bg-[#49264D]/65 border border-[#FFB477]/35 px-3 py-2 rounded-xl hover:bg-[#49264D] transition-colors min-h-[40px]"
          >
            Explore Demo Mode
          </button>
        </div>

        <div className="rounded-2xl aurora-glass-elevated p-6 sm:p-8">
          <div className="mb-6">
            <div className="mb-3">
              <CampusForgeLogo variant="full" size="sm" showTagline />
            </div>
            <h1 className="text-2xl font-bold text-[#F8F3FF] mt-1">
              {mode === 'login' && 'Sign in to your campus workspace'}
              {mode === 'signup' && 'Student Registration'}
              {mode === 'forgot' && 'Reset your password'}
              {mode === 'reset' && 'Choose a new password'}
              {mode === 'onboarding' && 'Complete your student profile'}
            </h1>
            <p className="text-sm text-[#CBBCE3] mt-1">
              {mode === 'signup'
                ? 'Create your verified Student account. Organizer, Coordinator, and Admin roles are granted separately through institutional approval.'
                : mode === 'onboarding'
                  ? 'Confirm your college, course, and academic year to enter your Student Hub.'
                  : 'Access verified events, clubs, IdeaForge AI, volunteering, and QR certificates.'}
            </p>
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="mb-4 rounded-xl bg-[#FF7867]/15 border border-[#FF7867]/40 px-4 py-3 text-xs sm:text-sm text-[#FFB4A9] flex items-start gap-2.5"
            >
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#FF7867]" />
              <span>{errorMsg}</span>
            </div>
          )}

          {FIREBASE_ENV_INCOMPLETE && (
            <div className="mb-4 rounded-xl bg-[#49264D]/80 border border-[#FFB477]/45 px-4 py-3 text-xs text-[#FFB477] space-y-1.5">
              <p className="font-semibold flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 shrink-0" />
                Incomplete Firebase Environment Configuration
              </p>
              <p className="text-[#F8F3FF]/90 leading-relaxed">
                Partial <code className="text-[#FFB477]">VITE_FIREBASE_*</code> variables were detected without a valid API Key and App ID. Complete <code className="text-[#FFB477]">VITE_FIREBASE_API_KEY</code> and <code className="text-[#FFB477]">VITE_FIREBASE_APP_ID</code> for project <code className="text-[#FFB477]">{FIREBASE_PROJECT_ID || 'your Firebase project'}</code>.
              </p>
            </div>
          )}

          {providerDisabledNotice && (
            <div className="mb-4 rounded-xl bg-[#49264D]/80 border border-[#FFB477]/45 px-4 py-3 text-xs text-[#FFB477] space-y-1.5">
              <p className="font-semibold flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 shrink-0" />
                Firebase Console Configuration Required
              </p>
              <p className="text-[#F8F3FF]/90 leading-relaxed">
                Open Firebase Console &rarr; project <code className="text-[#FFB477]">{FIREBASE_PROJECT_ID}</code> &rarr;{' '}
                <strong>Authentication &rarr; Sign-in method &rarr; Email/Password</strong> and toggle{' '}
                <strong>Enable</strong> ON.
              </p>
            </div>
          )}

          {infoMsg && (
            <div
              role="status"
              className="mb-4 rounded-xl bg-emerald-500/15 border border-emerald-400/35 px-4 py-3 text-xs sm:text-sm text-emerald-300 flex items-start gap-2.5"
            >
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{infoMsg}</span>
            </div>
          )}

          {mode === 'login' && (
            <form onSubmit={handleLogin} noValidate className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[#F8F3FF] mb-1.5">Email Address</label>
                <div className="relative">
                  <input
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="student@university.edu"
                    className={`${INPUT_CLS} pl-10`}
                  />
                  <Mail className="w-4 h-4 text-[#9D8CB8] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-semibold text-[#F8F3FF]">Password</label>
                  <button
                    type="button"
                    onClick={() => {
                      setErrorMsg('');
                      setInfoMsg('');
                      setProviderDisabledNotice(false);
                      setMode('forgot');
                    }}
                    className="text-xs font-medium text-[#B69CFF] hover:text-[#F8F3FF] hover:underline"
                  >
                    Forgot Password?
                  </button>
                </div>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    className={`${INPUT_CLS} pr-10`}
                  />
                  <button
                    type="button"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[#CBBCE3] hover:text-[#F8F3FF]"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <label className="flex items-center gap-2.5 text-xs text-[#CBBCE3] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={rememberSession}
                  onChange={(e) => setRememberSession(e.target.checked)}
                  className="w-4 h-4 rounded accent-[#B69CFF]"
                />
                <span>Keep me signed in on this browser</span>
              </label>

              <button
                type="submit"
                disabled={busy}
                className="w-full py-3 rounded-xl bg-gradient-to-r from-[#FF7867] to-[#FFB477] hover:brightness-105 text-[#21152F] text-sm font-semibold transition-all flex items-center justify-center gap-2 min-h-[44px] disabled:opacity-60"
              >
                {busy && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>Sign In</span>
              </button>
            </form>
          )}

          {(mode === 'signup' || mode === 'onboarding') && (
            <form onSubmit={mode === 'signup' ? handleSignup : handleOnboardingSubmit} noValidate className="space-y-4">
              {mode === 'signup' && (
                <div className="rounded-xl bg-[#B69CFF]/10 border border-[#B69CFF]/25 px-3.5 py-2.5 flex items-center gap-2.5 text-xs text-[#CBBCE3]">
                  <GraduationCap className="w-4 h-4 text-[#B69CFF] shrink-0" />
                  <span>
                    New accounts register with the <strong className="text-[#F8F3FF]">Student</strong> role. Institutional organizer or club coordinator permissions can be requested after login.
                  </span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#F8F3FF] mb-1.5">Full Name</label>
                  <input
                    type="text"
                    required
                    autoComplete="name"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Alex Rivera"
                    className={INPUT_CLS}
                  />
                </div>
                {mode === 'signup' ? (
                  <div>
                    <label className="block text-xs font-semibold text-[#F8F3FF] mb-1.5">Email Address</label>
                    <input
                      type="email"
                      required
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="name@college.edu"
                      className={INPUT_CLS}
                    />
                  </div>
                ) : (
                  <div>
                    <label className="block text-xs font-semibold text-[#F8F3FF] mb-1.5">Course / Department</label>
                    <input
                      type="text"
                      required
                      value={department}
                      onChange={(e) => setDepartment(e.target.value)}
                      placeholder="Computer Engineering"
                      className={INPUT_CLS}
                    />
                  </div>
                )}
              </div>

              {mode === 'signup' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-[#F8F3FF] mb-1.5">Password</label>
                    <div className="relative">
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        autoComplete="new-password"
                        minLength={6}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Min 6 chars (letters + numbers)"
                        className={`${INPUT_CLS} pr-10`}
                      />
                      <button
                        type="button"
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        onClick={() => setShowPassword((v) => !v)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-[#CBBCE3] hover:text-[#F8F3FF]"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#F8F3FF] mb-1.5">Confirm Password</label>
                    <div className="relative">
                      <input
                        type={showConfirmPassword ? 'text' : 'password'}
                        required
                        autoComplete="new-password"
                        minLength={6}
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="Re-enter password"
                        className={`${INPUT_CLS} pr-10`}
                      />
                      <button
                        type="button"
                        aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                        onClick={() => setShowConfirmPassword((v) => !v)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-[#CBBCE3] hover:text-[#F8F3FF]"
                      >
                        {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {verifiedColleges.length > 0 && (
                <div>
                  <label className="block text-xs font-semibold text-[#F8F3FF] mb-1.5">
                    Select Verified College
                  </label>
                  <select
                    value={selectedCollegeId}
                    onChange={(e) => {
                      const id = Number(e.target.value);
                      setSelectedCollegeId(id);
                      const col = verifiedColleges.find((c) => c.id === id);
                      if (col) setCollegeName(col.name);
                    }}
                    className={INPUT_CLS}
                  >
                    <option value={0}>My college is not listed yet (enter manually below)</option>
                    {verifiedColleges.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} {c.city ? `(${c.city})` : ''}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#F8F3FF] mb-1.5">College Name</label>
                  <input
                    type="text"
                    required
                    value={collegeName}
                    onChange={(e) => {
                      setCollegeName(e.target.value);
                      setSelectedCollegeId(0);
                    }}
                    placeholder="Institute of Technology"
                    className={INPUT_CLS}
                  />
                </div>
                {mode === 'signup' ? (
                  <div>
                    <label className="block text-xs font-semibold text-[#F8F3FF] mb-1.5">Department</label>
                    <input
                      type="text"
                      required
                      value={department}
                      onChange={(e) => setDepartment(e.target.value)}
                      placeholder="Computer Engineering"
                      className={INPUT_CLS}
                    />
                  </div>
                ) : (
                  <div>
                    <label className="block text-xs font-semibold text-[#F8F3FF] mb-1.5">Academic Year</label>
                    <select
                      value={academicYear}
                      onChange={(e) => setAcademicYear(e.target.value)}
                      className={INPUT_CLS}
                    >
                      <option>1st Year</option>
                      <option>2nd Year</option>
                      <option>3rd Year</option>
                      <option>4th Year</option>
                      <option>Postgraduate</option>
                    </select>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#F8F3FF] mb-1.5">Course / Degree</label>
                  <input
                    type="text"
                    required
                    value={course}
                    onChange={(e) => setCourse(e.target.value)}
                    placeholder="B.Tech Computer Science"
                    className={INPUT_CLS}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#F8F3FF] mb-1.5">Student ID / Enrollment Number</label>
                  <input
                    type="text"
                    required
                    value={studentIdNumber}
                    onChange={(e) => setStudentIdNumber(e.target.value)}
                    placeholder="e.g., CS2026-042"
                    className={INPUT_CLS}
                  />
                </div>
              </div>

              {mode === 'signup' && (
                <div>
                  <label className="block text-xs font-semibold text-[#F8F3FF] mb-1.5">Academic Year</label>
                  <select
                    value={academicYear}
                    onChange={(e) => setAcademicYear(e.target.value)}
                    className={INPUT_CLS}
                  >
                    <option>1st Year</option>
                    <option>2nd Year</option>
                    <option>3rd Year</option>
                    <option>4th Year</option>
                    <option>Postgraduate</option>
                  </select>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#F8F3FF] mb-1.5">
                    Skills (optional, comma separated)
                  </label>
                  <input
                    type="text"
                    value={skillsText}
                    onChange={(e) => setSkillsText(e.target.value)}
                    placeholder="React, Python, Design"
                    className={INPUT_CLS}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#F8F3FF] mb-1.5">
                    Interests (optional, comma separated)
                  </label>
                  <input
                    type="text"
                    value={interestsText}
                    onChange={(e) => setInterestsText(e.target.value)}
                    placeholder="AI, Robotics, CivicTech"
                    className={INPUT_CLS}
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={busy}
                className="w-full py-3 rounded-xl bg-gradient-to-r from-[#FF7867] to-[#FFB477] hover:brightness-105 text-[#21152F] text-sm font-semibold transition-all flex items-center justify-center gap-2 min-h-[44px] disabled:opacity-60"
              >
                {busy && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>{mode === 'signup' ? (busy ? 'Creating Account...' : 'Create Account') : busy ? 'Saving...' : 'Save & Enter Student Hub'}</span>
              </button>
            </form>
          )}

          {mode === 'forgot' && (
            <form onSubmit={handleForgotPassword} noValidate className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[#F8F3FF] mb-1.5">Registered Email</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="student@university.edu"
                  className={INPUT_CLS}
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="w-full py-3 rounded-xl bg-gradient-to-r from-[#B69CFF] to-[#FFB477] text-[#21152F] text-sm font-semibold min-h-[44px] flex items-center justify-center gap-2 disabled:opacity-60"
              >
                {busy && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>{busy ? 'Sending...' : 'Send Password Reset Email'}</span>
              </button>
            </form>
          )}

          {mode === 'reset' && (
            <form onSubmit={handleResetPassword} noValidate className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[#F8F3FF] mb-1.5">Reset Code</label>
                <input
                  type="text"
                  required
                  value={oobCode}
                  onChange={(e) => setOobCode(e.target.value)}
                  placeholder="Reset code from email link"
                  className={INPUT_CLS}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#F8F3FF] mb-1.5">New Password</label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Min 6 chars (letters + numbers)"
                    className={`${INPUT_CLS} pr-10`}
                  />
                  <button
                    type="button"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[#CBBCE3] hover:text-[#F8F3FF]"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#F8F3FF] mb-1.5">Confirm New Password</label>
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={6}
                  value={confirmNewPassword}
                  onChange={(e) => setConfirmNewPassword(e.target.value)}
                  placeholder="Re-enter new password"
                  className={INPUT_CLS}
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="w-full py-3 rounded-xl bg-gradient-to-r from-[#B69CFF] to-[#FFB477] text-[#21152F] text-sm font-semibold min-h-[44px] flex items-center justify-center gap-2 disabled:opacity-60"
              >
                {busy && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>Update Password</span>
              </button>
            </form>
          )}

          {(mode === 'login' || mode === 'signup') && (
            <>
              <div className="relative my-5 flex items-center">
                <div className="flex-1 border-t border-[#B69CFF]/15" />
                <span className="px-3 text-xs text-[#9D8CB8]">or continue with</span>
                <div className="flex-1 border-t border-[#B69CFF]/15" />
              </div>

              <button
                type="button"
                disabled={busy}
                onClick={handleGoogleSignIn}
                className="w-full flex items-center justify-center gap-3 px-4 py-3 rounded-xl border border-[#B69CFF]/25 bg-[#21152F]/75 hover:bg-[#302044] hover:border-[#B69CFF]/45 text-sm font-semibold text-[#F8F3FF] transition-all min-h-[44px] disabled:opacity-60"
              >
                <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                  />
                </svg>
                <span>Continue with Google</span>
              </button>
            </>
          )}

          {mode !== 'onboarding' && (
            <div className="mt-6 pt-5 border-t border-[#B69CFF]/15 text-center text-xs text-[#CBBCE3]">
              {mode === 'login' ? (
                <span>
                  New to CampusForge?{' '}
                  <button
                    type="button"
                    onClick={() => {
                      setErrorMsg('');
                      setInfoMsg('');
                      setProviderDisabledNotice(false);
                      setMode('signup');
                    }}
                    className="font-semibold text-[#B69CFF] hover:text-[#F8F3FF] hover:underline"
                  >
                    Register as a Student
                  </button>
                </span>
              ) : (
                <span>
                  Already have an account?{' '}
                  <button
                    type="button"
                    onClick={() => {
                      setErrorMsg('');
                      setInfoMsg('');
                      setProviderDisabledNotice(false);
                      setMode('login');
                    }}
                    className="font-semibold text-[#B69CFF] hover:text-[#F8F3FF] hover:underline"
                  >
                    Sign in
                  </button>
                </span>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
