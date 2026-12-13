import React, { useCallback, useEffect, useState } from 'react';
import { Building2, CheckCircle2, LogOut, MailWarning, RefreshCw, Save, ShieldCheck, Upload, UserCheck } from 'lucide-react';
import type { AppRoute, CollegeItem } from '../types';
import { authFetch, changeUserPassword, mapFirebaseAuthError } from '../lib/firebase';
import { useAuth } from '../context/AuthContext';
import { useDemo } from '../context/DemoContext';
import { DEMO_PROFILE_BY_ROLE } from '../data/demoSampleData';

export function ProfileSettingsView({
  navigate,
  initialTab: _initialTab,
}: {
  navigate: (route: AppRoute, options?: { replace?: boolean }) => void;
  initialTab?: 'profile' | 'settings';
}) {
  const {
    profile,
    settings,
    firebaseUser,
    refreshProfile,
    resendVerificationEmail,
    refreshEmailVerificationStatus,
    signOutUser,
    toast,
    confirm,
  } = useAuth();
  const { isDemoMode, demoRole, setIsDemoMode } = useDemo();

  const activeProfile = isDemoMode ? DEMO_PROFILE_BY_ROLE[demoRole] || DEMO_PROFILE_BY_ROLE.student : profile;

  const [fullName, setFullName] = useState('');
  const [collegeName, setCollegeName] = useState('');
  const [department, setDepartment] = useState('');
  const [course, setCourse] = useState('');
  const [studentIdNumber, setStudentIdNumber] = useState('');
  const [academicYear, setAcademicYear] = useState('');
  const [bio, setBio] = useState('');
  const [skillsText, setSkillsText] = useState('');
  const [interestsText, setInterestsText] = useState('');
  const [avatarUrl, setAvatarUrl] = useState('');
  const [portfolioUrl, setPortfolioUrl] = useState('');
  const [githubUrl, setGithubUrl] = useState('');
  const [linkedinUrl, setLinkedinUrl] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);

  // Settings
  const [emailNotifications, setEmailNotifications] = useState(true);
  const [eventReminders, setEventReminders] = useState(true);
  const [teamInviteAlerts, setTeamInviteAlerts] = useState(true);
  const [profileVisibility, setProfileVisibility] = useState<'campus' | 'connections' | 'private'>('campus');
  const [showCollegePublicly, setShowCollegePublicly] = useState(true);
  const [savingSettings, setSavingSettings] = useState(false);

  // Password change
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [changingPwd, setChangingPwd] = useState(false);

  // Role applications & college verification requests
  const [collegesList, setCollegesList] = useState<CollegeItem[]>([]);
  const [myApps, setMyApps] = useState<
    { id: number; collegeId: number; membershipRole: string; status: string; department: string }[]
  >([]);
  const [myCollegeReqs, setMyCollegeReqs] = useState<
    { id: number; collegeId: number; status: string; reviewNotes: string }[]
  >([]);
  const [roleReqForm, setRoleReqForm] = useState({
    collegeId: 0,
    requestedRole: 'college_organizer' as 'college_organizer' | 'club_coordinator',
    department: '',
    verificationNote: '',
  });
  const [collegeRegForm, setCollegeRegForm] = useState({
    name: '',
    shortCode: '',
    domain: '',
    city: '',
    website: '',
    notes: '',
  });
  const [submittingRoleReq, setSubmittingRoleReq] = useState(false);
  const [submittingCollegeReg, setSubmittingCollegeReg] = useState(false);
  const [verifyingEmailBusy, setVerifyingEmailBusy] = useState(false);

  const loadRoleApplications = useCallback(async () => {
    if (isDemoMode) return;
    try {
      const [colRes, statusRes] = await Promise.all([fetch('/api/colleges'), authFetch('/api/colleges/my/status')]);
      if (colRes.ok) {
        const d = await colRes.json();
        setCollegesList(d.colleges || []);
      }
      if (statusRes.ok) {
        const s = await statusRes.json();
        setMyApps(s.memberships || []);
        setMyCollegeReqs(s.verificationRequests || s.verifications || []);
      }
    } catch {
      // Non-fatal
    }
  }, [authFetch, isDemoMode]);

  useEffect(() => {
    void loadRoleApplications();
  }, [loadRoleApplications]);

  useEffect(() => {
    if (activeProfile) {
      setFullName(activeProfile.fullName || '');
      setCollegeName(activeProfile.collegeName || '');
      setDepartment(activeProfile.department || '');
      setCourse(activeProfile.course || '');
      setStudentIdNumber(activeProfile.studentIdNumber || '');
      setAcademicYear(activeProfile.academicYear || '');
      setBio(activeProfile.bio || '');
      setSkillsText((activeProfile.skills || []).join(', '));
      setInterestsText((activeProfile.interests || []).join(', '));
      setAvatarUrl(activeProfile.avatarUrl || '');
      setPortfolioUrl(activeProfile.portfolioUrl || '');
      setGithubUrl(activeProfile.githubUrl || '');
      setLinkedinUrl(activeProfile.linkedinUrl || '');
    }
    if (settings) {
      setEmailNotifications(settings.emailNotifications);
      setEventReminders(settings.eventReminders);
      setTeamInviteAlerts(settings.teamInviteAlerts);
      setProfileVisibility(settings.profileVisibility);
      setShowCollegePublicly(settings.showCollegePublicly);
    }
  }, [activeProfile, settings]);

  const handleAvatarUpload = async (file: File) => {
    if (isDemoMode) {
      toast('Demo Mode: Sign in to upload a profile photo.', 'info');
      return;
    }
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await authFetch('/api/uploads', { method: 'POST', body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Upload failed');
      setAvatarUrl(data.url);
      toast('Profile photo uploaded. Click Save Profile to apply.', 'info');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Photo upload failed', 'error');
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isDemoMode) {
      toast('Demo Mode: Sign in with a real account to persist profile edits.', 'info');
      return;
    }
    setSavingProfile(true);
    try {
      const res = await authFetch('/api/me/profile', {
        method: 'PUT',
        body: JSON.stringify({
          fullName: fullName.trim(),
          collegeName: collegeName.trim(),
          department: department.trim(),
          course: course.trim(),
          studentIdNumber: studentIdNumber.trim(),
          academicYear: academicYear.trim(),
          bio: bio.trim(),
          skills: skillsText
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
          interests: interestsText
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
          avatarUrl,
          portfolioUrl: portfolioUrl.trim(),
          githubUrl: githubUrl.trim(),
          linkedinUrl: linkedinUrl.trim(),
          profileCompleted: true,
        }),
      });
      if (!res.ok) throw new Error('Failed to save profile');
      await refreshProfile();
      toast('Profile updated successfully!', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Save failed', 'error');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isDemoMode) {
      toast('Demo Mode: Sign in to persist notification preferences.', 'info');
      return;
    }
    setSavingSettings(true);
    try {
      const res = await authFetch('/api/me/settings', {
        method: 'PUT',
        body: JSON.stringify({
          emailNotifications,
          eventReminders,
          teamInviteAlerts,
          profileVisibility,
          showCollegePublicly,
        }),
      });
      if (!res.ok) throw new Error('Failed to save settings');
      await refreshProfile();
      toast('Preferences saved!', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Save failed', 'error');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isDemoMode) return;
    if (newPassword.length < 6) {
      toast('New password must be at least 6 characters.', 'error');
      return;
    }
    setChangingPwd(true);
    try {
      await changeUserPassword(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      toast('Password updated successfully!', 'success');
    } catch (err) {
      toast(mapFirebaseAuthError(err).message, 'error');
    } finally {
      setChangingPwd(false);
    }
  };

  const handleSubmitRoleRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isDemoMode) {
      toast('Demo Mode: Sign in to submit an organizer application.', 'info');
      return;
    }
    if (!roleReqForm.collegeId) {
      toast('Select a verified college first.', 'error');
      return;
    }
    setSubmittingRoleReq(true);
    try {
      const res = await authFetch(`/api/colleges/${roleReqForm.collegeId}/request-membership`, {
        method: 'POST',
        body: JSON.stringify({
          requestedRole: roleReqForm.requestedRole,
          department: roleReqForm.department.trim() || department.trim(),
          verificationNote: roleReqForm.verificationNote.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Failed to submit application');
      toast('Application submitted for College Admin review.', 'success');
      setRoleReqForm((p) => ({ ...p, verificationNote: '' }));
      await loadRoleApplications();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Unable to submit request', 'error');
    } finally {
      setSubmittingRoleReq(false);
    }
  };

  const handleRegisterCollege = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isDemoMode) {
      toast('Demo Mode: Sign in to submit a college verification request.', 'info');
      return;
    }
    if (collegeRegForm.name.trim().length < 3) {
      toast('College name must be at least 3 characters.', 'error');
      return;
    }
    setSubmittingCollegeReg(true);
    try {
      const res = await authFetch('/api/colleges/register', {
        method: 'POST',
        body: JSON.stringify(collegeRegForm),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Failed to register college');
      toast('College submitted for Platform Admin verification.', 'success');
      setCollegeRegForm({ name: '', shortCode: '', domain: '', city: '', website: '', notes: '' });
      await loadRoleApplications();
      await refreshProfile();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Unable to submit college', 'error');
    } finally {
      setSubmittingCollegeReg(false);
    }
  };

  const handleLogout = async () => {
    if (isDemoMode) {
      setIsDemoMode(false);
      navigate('/', { replace: true });
      return;
    }
    const ok = await confirm({
      title: 'Sign out of CampusForge?',
      message: 'You will be returned to the home page.',
      confirmLabel: 'Logout',
    });
    if (ok) {
      await signOutUser();
      navigate('/', { replace: true });
    }
  };

  const isPasswordProvider = !isDemoMode && firebaseUser?.providerData.some((p) => p.providerId === 'password');

  const inputClass =
    'w-full px-3.5 py-2.5 rounded-xl border border-[#B69CFF]/25 bg-[#21152F]/75 text-sm text-[#F8F3FF] placeholder:text-[#9D8CB8] focus:outline-none focus:border-[#B69CFF]';

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#FFB477]">Account & Preferences</p>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#F8F3FF] mt-1">
            My Profile & Settings
          </h1>
          <p className="text-sm text-[#CBBCE3] mt-1">
            Update your student profile, portfolio links, privacy visibility, and notification preferences.
          </p>
        </div>

        <button
          type="button"
          onClick={handleLogout}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-[#FF7867]/40 bg-[#FF7867]/10 text-[#FF7867] hover:bg-[#FF7867]/20 text-xs font-semibold self-start sm:self-auto min-h-[42px]"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>{isDemoMode ? 'Exit Demo Mode' : 'Logout'}</span>
        </button>
      </div>

      {/* Edit Profile Form */}
      <form onSubmit={handleSaveProfile} className="rounded-2xl aurora-glass p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center gap-4 pb-5 border-b border-[#B69CFF]/15">
          {avatarUrl ? (
            <img
              src={avatarUrl}
              alt={fullName}
              referrerPolicy="no-referrer"
              className="w-16 h-16 rounded-2xl object-cover border border-[#B69CFF]/30"
            />
          ) : (
            <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-[#B69CFF]/30 to-[#49264D] border border-[#B69CFF]/35 text-[#F8F3FF] font-bold text-xl flex items-center justify-center">
              {(fullName || 'C').slice(0, 1).toUpperCase()}
            </div>
          )}
          <div>
            <h2 className="text-base font-bold text-[#F8F3FF]">{fullName || 'Student Profile'}</h2>
            <p className="text-xs text-[#CBBCE3]">
              {activeProfile?.email} · Role:{' '}
              <span className="capitalize font-semibold text-[#FFB477]">
                {(activeProfile?.role || 'student').replace(/_/g, ' ')}
              </span>
            </p>
            <label className="mt-2 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#B69CFF]/25 bg-[#21152F]/70 hover:bg-[#302044] text-xs font-semibold text-[#F8F3FF] cursor-pointer">
              <Upload className="w-3.5 h-3.5 text-[#B69CFF]" />
              <span>Upload Profile Photo</span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleAvatarUpload(f);
                }}
              />
            </label>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-[#F8F3FF] mb-1">Full Name</label>
            <input
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className={inputClass}
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#F8F3FF] mb-1">College / University</label>
            <input
              type="text"
              value={collegeName}
              onChange={(e) => setCollegeName(e.target.value)}
              className={inputClass}
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#F8F3FF] mb-1">Department</label>
            <input
              type="text"
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
              className={inputClass}
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#F8F3FF] mb-1">Course / Program</label>
            <input
              type="text"
              value={course}
              onChange={(e) => setCourse(e.target.value)}
              placeholder="e.g., B.Tech Computer Science"
              className={inputClass}
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#F8F3FF] mb-1">Academic Year</label>
            <input
              type="text"
              value={academicYear}
              onChange={(e) => setAcademicYear(e.target.value)}
              className={inputClass}
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#F8F3FF] mb-1">Student / Institutional ID</label>
            <input
              type="text"
              value={studentIdNumber}
              onChange={(e) => setStudentIdNumber(e.target.value)}
              placeholder="Optional campus ID"
              className={inputClass}
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-[#F8F3FF] mb-1">Bio / Short Introduction</label>
          <textarea
            rows={3}
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            placeholder="Share what you're learning, building, or looking to collaborate on..."
            className={inputClass}
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-[#F8F3FF] mb-1">Skills (comma separated)</label>
            <input
              type="text"
              value={skillsText}
              onChange={(e) => setSkillsText(e.target.value)}
              className={inputClass}
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#F8F3FF] mb-1">Interests (comma separated)</label>
            <input
              type="text"
              value={interestsText}
              onChange={(e) => setInterestsText(e.target.value)}
              className={inputClass}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-semibold text-[#F8F3FF] mb-1">Portfolio Link</label>
            <input
              type="url"
              value={portfolioUrl}
              onChange={(e) => setPortfolioUrl(e.target.value)}
              placeholder="https://..."
              className={inputClass}
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#F8F3FF] mb-1">GitHub Link</label>
            <input
              type="url"
              value={githubUrl}
              onChange={(e) => setGithubUrl(e.target.value)}
              placeholder="https://github.com/..."
              className={inputClass}
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#F8F3FF] mb-1">LinkedIn Link</label>
            <input
              type="url"
              value={linkedinUrl}
              onChange={(e) => setLinkedinUrl(e.target.value)}
              placeholder="https://linkedin.com/in/..."
              className={inputClass}
            />
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={savingProfile}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#B69CFF] to-[#FFB477] hover:brightness-105 text-[#21152F] text-xs sm:text-sm font-semibold min-h-[42px] disabled:opacity-60"
          >
            <Save className="w-4 h-4" />
            <span>{savingProfile ? 'Saving...' : 'Save Profile'}</span>
          </button>
        </div>
      </form>

      {/* Settings & Privacy */}
      <form onSubmit={handleSaveSettings} className="rounded-2xl aurora-glass p-6 space-y-4">
        <h2 className="text-base font-bold text-[#F8F3FF]">Notification & Privacy Settings</h2>

        <div className="space-y-3 text-sm">
          <label className="flex items-center justify-between gap-4">
            <span className="text-[#CBBCE3]">Event registration & deadline reminders</span>
            <input
              type="checkbox"
              checked={eventReminders}
              onChange={(e) => setEventReminders(e.target.checked)}
              className="w-4 h-4 accent-[#B69CFF]"
            />
          </label>
          <label className="flex items-center justify-between gap-4">
            <span className="text-[#CBBCE3]">Team invitation & collaboration alerts</span>
            <input
              type="checkbox"
              checked={teamInviteAlerts}
              onChange={(e) => setTeamInviteAlerts(e.target.checked)}
              className="w-4 h-4 accent-[#B69CFF]"
            />
          </label>
          <label className="flex items-center justify-between gap-4">
            <span className="text-[#CBBCE3]">Email digest notifications</span>
            <input
              type="checkbox"
              checked={emailNotifications}
              onChange={(e) => setEmailNotifications(e.target.checked)}
              className="w-4 h-4 accent-[#B69CFF]"
            />
          </label>
          <label className="flex items-center justify-between gap-4">
            <span className="text-[#CBBCE3]">Show college name in TeamUp directory</span>
            <input
              type="checkbox"
              checked={showCollegePublicly}
              onChange={(e) => setShowCollegePublicly(e.target.checked)}
              className="w-4 h-4 accent-[#B69CFF]"
            />
          </label>
        </div>

        <div>
          <label className="block text-xs font-semibold text-[#F8F3FF] mb-1">Profile Visibility</label>
          <select
            value={profileVisibility}
            onChange={(e) => setProfileVisibility(e.target.value as 'campus' | 'connections' | 'private')}
            className="w-full sm:w-64 px-3.5 py-2.5 rounded-xl border border-[#B69CFF]/25 bg-[#21152F]/75 text-sm text-[#F8F3FF] focus:outline-none focus:border-[#B69CFF]"
          >
            <option value="campus">Visible to Campus Students</option>
            <option value="connections">Visible to Team Connections</option>
            <option value="private">Hidden from TeamUp Directory</option>
          </select>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={savingSettings}
            className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#FF7867] to-[#FFB477] hover:brightness-105 text-[#21152F] text-xs sm:text-sm font-semibold min-h-[42px] disabled:opacity-60"
          >
            {savingSettings ? 'Saving...' : 'Save Preferences'}
          </button>
        </div>
      </form>

      {/* Password Change */}
      {isPasswordProvider && (
        <form onSubmit={handleChangePassword} className="rounded-2xl aurora-glass p-6 space-y-4">
          <h2 className="text-base font-bold text-[#F8F3FF]">Change Password</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-[#F8F3FF] mb-1">Current Password</label>
              <input
                type="password"
                required
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#F8F3FF] mb-1">New Password</label>
              <input
                type="password"
                required
                minLength={6}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className={inputClass}
              />
            </div>
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={changingPwd}
              className="px-5 py-2.5 rounded-xl border border-[#B69CFF]/25 bg-[#21152F]/70 hover:bg-[#302044] text-xs font-semibold text-[#F8F3FF] min-h-[42px] disabled:opacity-60"
            >
              {changingPwd ? 'Updating...' : 'Update Password'}
            </button>
          </div>
        </form>
      )}

      {/* Email Verification & Security Status */}
      {!isDemoMode && firebaseUser && (
        <div className="rounded-2xl aurora-glass p-6 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-base font-bold text-[#F8F3FF] flex items-center gap-2">
              {firebaseUser.emailVerified ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-400" />
              ) : (
                <MailWarning className="w-4 h-4 text-[#FFB477]" />
              )}
              <span>Email Verification Status</span>
            </h2>
            <p className="text-xs text-[#CBBCE3]">
              {firebaseUser.emailVerified
                ? `${firebaseUser.email} is verified and trusted.`
                : `${firebaseUser.email} is pending verification. Check your inbox or resend the verification email.`}
            </p>
          </div>
          {!firebaseUser.emailVerified && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={verifyingEmailBusy}
                onClick={async () => {
                  setVerifyingEmailBusy(true);
                  await resendVerificationEmail();
                  setVerifyingEmailBusy(false);
                }}
                className="px-3.5 py-2 rounded-xl border border-[#FFB477]/40 bg-[#49264D]/70 text-xs font-semibold text-[#FFB477] hover:bg-[#49264D] disabled:opacity-60"
              >
                Resend Email
              </button>
              <button
                type="button"
                disabled={verifyingEmailBusy}
                onClick={async () => {
                  setVerifyingEmailBusy(true);
                  await refreshEmailVerificationStatus();
                  setVerifyingEmailBusy(false);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#FFB477] text-[#21152F] text-xs font-semibold hover:brightness-105 disabled:opacity-60"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${verifyingEmailBusy ? 'animate-spin' : ''}`} />
                <span>Refresh Status</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* Role Applications & Institutional Onboarding */}
      {!isDemoMode && (
        <div className="rounded-2xl aurora-glass p-6 space-y-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-[#FFB477]">Verified Role Governance</p>
              <h2 className="text-base font-bold text-[#F8F3FF] mt-0.5 flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#B69CFF]" />
                <span>Role Applications &amp; College Verification</span>
              </h2>
              <p className="text-xs text-[#CBBCE3] mt-1">
                Faculty, Event Organizer, Club Coordinator, and College Admin roles are never self-assigned—submit an application for official approval.
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate('/student/role-requests')}
              className="px-3.5 py-2 rounded-xl border border-[#B69CFF]/30 bg-[#302044] text-xs font-semibold text-[#F8F3FF] hover:border-[#B69CFF]/60"
            >
              Open Role Request Center
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <form onSubmit={handleSubmitRoleRequest} className="space-y-3 rounded-xl border border-[#B69CFF]/20 bg-[#21152F]/55 p-4">
              <h3 className="text-sm font-bold text-[#F8F3FF] flex items-center gap-2">
                <UserCheck className="w-4 h-4 text-[#B69CFF]" />
                <span>Apply as Organizer or Coordinator</span>
              </h3>
              <select
                required
                value={roleReqForm.collegeId}
                onChange={(e) => setRoleReqForm((p) => ({ ...p, collegeId: Number(e.target.value) }))}
                className={inputClass}
              >
                <option value={0}>Select verified college...</option>
                {collegesList.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              <select
                value={roleReqForm.requestedRole}
                onChange={(e) =>
                  setRoleReqForm((p) => ({
                    ...p,
                    requestedRole: e.target.value as 'college_organizer' | 'club_coordinator',
                  }))
                }
                className={inputClass}
              >
                <option value="college_organizer">Event Organizer</option>
                <option value="club_coordinator">Club Coordinator</option>
              </select>
              <input
                type="text"
                value={roleReqForm.department}
                onChange={(e) => setRoleReqForm((p) => ({ ...p, department: e.target.value }))}
                placeholder="Department / Committee (e.g. IEEE Student Chapter)"
                className={inputClass}
              />
              <textarea
                rows={2}
                value={roleReqForm.verificationNote}
                onChange={(e) => setRoleReqForm((p) => ({ ...p, verificationNote: e.target.value }))}
                placeholder="Verification details for College Admin review..."
                className={inputClass}
              />
              <button
                type="submit"
                disabled={submittingRoleReq}
                className="w-full py-2.5 rounded-xl bg-gradient-to-r from-[#B69CFF] to-[#FFB477] text-[#21152F] text-xs font-semibold hover:brightness-105 disabled:opacity-60"
              >
                {submittingRoleReq ? 'Submitting...' : 'Submit Role Application'}
              </button>
            </form>

            <form onSubmit={handleRegisterCollege} className="space-y-3 rounded-xl border border-[#B69CFF]/20 bg-[#21152F]/55 p-4">
              <h3 className="text-sm font-bold text-[#F8F3FF] flex items-center gap-2">
                <Building2 className="w-4 h-4 text-[#FF7867]" />
                <span>Register New College for Verification</span>
              </h3>
              <input
                type="text"
                required
                value={collegeRegForm.name}
                onChange={(e) => setCollegeRegForm((p) => ({ ...p, name: e.target.value }))}
                placeholder="Official College / University Name"
                className={inputClass}
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={collegeRegForm.shortCode}
                  onChange={(e) => setCollegeRegForm((p) => ({ ...p, shortCode: e.target.value }))}
                  placeholder="Code (e.g. MITB)"
                  className={inputClass}
                />
                <input
                  type="text"
                  value={collegeRegForm.domain}
                  onChange={(e) => setCollegeRegForm((p) => ({ ...p, domain: e.target.value }))}
                  placeholder="Domain (mit.edu)"
                  className={inputClass}
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={collegeRegForm.city}
                  onChange={(e) => setCollegeRegForm((p) => ({ ...p, city: e.target.value }))}
                  placeholder="City"
                  className={inputClass}
                />
                <input
                  type="url"
                  value={collegeRegForm.website}
                  onChange={(e) => setCollegeRegForm((p) => ({ ...p, website: e.target.value }))}
                  placeholder="https://college.edu"
                  className={inputClass}
                />
              </div>
              <button
                type="submit"
                disabled={submittingCollegeReg}
                className="w-full py-2.5 rounded-xl border border-[#FF7867]/40 bg-[#FF7867]/15 text-[#FF7867] hover:bg-[#FF7867]/25 text-xs font-semibold disabled:opacity-60"
              >
                {submittingCollegeReg ? 'Submitting...' : 'Submit College for Platform Review'}
              </button>
            </form>
          </div>

          {(myApps.length > 0 || myCollegeReqs.length > 0) && (
            <div className="pt-3 border-t border-[#B69CFF]/15 space-y-2 text-xs">
              <p className="font-semibold text-[#F8F3FF]">Your Submitted Affiliation &amp; Onboarding Requests</p>
              {myApps.map((m) => (
                <div key={m.id} className="flex items-center justify-between py-1.5 text-[#CBBCE3]">
                  <span>
                    Role Request: <strong className="text-[#F8F3FF]">{m.membershipRole.replace('_', ' ')}</strong>{' '}
                    {m.department ? `(${m.department})` : ''}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-[#B69CFF]/15 text-[#B69CFF] font-semibold capitalize">
                    {m.status}
                  </span>
                </div>
              ))}
              {myCollegeReqs.map((v) => (
                <div key={v.id} className="flex items-center justify-between py-1.5 text-[#CBBCE3]">
                  <span>
                    College Verification #{v.collegeId} {v.reviewNotes ? `· ${v.reviewNotes}` : ''}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-[#FFB477]/15 text-[#FFB477] font-semibold capitalize">
                    {v.status.replace('_', ' ')}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
