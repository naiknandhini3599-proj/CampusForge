import React, { useState } from 'react';
import { ArrowLeftRight, Bell, LogOut, MailWarning, Menu, RefreshCw, ShieldCheck, X } from 'lucide-react';
import type { AppRoute, UserRole } from '../types';
import { useAuth } from '../context/AuthContext';
import { useDemo } from '../context/DemoContext';
import { DEMO_PROFILE_BY_ROLE } from '../data/demoSampleData';
import { getDefaultRouteForRole, ROLE_WORKSPACE_META } from '../lib/roleRouting';
import { CampusForgeLogo, CampusForgeMark } from './CampusForgeLogo';

interface AppShellProps {
  currentRoute: AppRoute;
  navigate: (route: AppRoute, options?: { replace?: boolean }) => void;
  children: React.ReactNode;
}

export function AppShell({ currentRoute, navigate, children }: AppShellProps) {
  const {
    firebaseUser,
    profile,
    authorizedRoles,
    unreadNotifications,
    signOutUser,
    switchWorkspaceRole,
    resendVerificationEmail,
    refreshEmailVerificationStatus,
    confirm,
  } = useAuth();
  const { isDemoMode, demoRole, setIsDemoMode, setDemoRole } = useDemo();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [switchingRole, setSwitchingRole] = useState(false);
  const [verifyingBusy, setVerifyingBusy] = useState(false);

  const effectiveProfile = isDemoMode ? DEMO_PROFILE_BY_ROLE[demoRole] || DEMO_PROFILE_BY_ROLE.student : profile;
  const activeRole: UserRole = effectiveProfile?.role || 'student';
  const roleMeta = ROLE_WORKSPACE_META[activeRole] || ROLE_WORKSPACE_META.student;
  const isUnverifiedPasswordUser =
    !isDemoMode &&
    Boolean(firebaseUser) &&
    !firebaseUser?.emailVerified &&
    Boolean(firebaseUser?.providerData.some((p) => p.providerId === 'password'));

  const availableSwitchRoles: UserRole[] = isDemoMode
    ? [
        'student',
        'club_member',
        'volunteer',
        'volunteer_leader',
        'club_coordinator',
        'faculty',
        'college_organizer',
        'college_admin',
        'platform_admin',
      ]
    : authorizedRoles;

  const showRoleSwitcher = isDemoMode || availableSwitchRoles.length > 1;

  const handleNavigate = (route: AppRoute) => {
    navigate(route);
    setMobileMenuOpen(false);
  };

  const handleSwitchRole = async (nextRole: UserRole) => {
    if (nextRole === activeRole) return;
    if (isDemoMode) {
      setDemoRole(nextRole);
      navigate(getDefaultRouteForRole(nextRole));
      setMobileMenuOpen(false);
      return;
    }
    setSwitchingRole(true);
    const ok = await switchWorkspaceRole(nextRole);
    setSwitchingRole(false);
    if (ok) {
      navigate(getDefaultRouteForRole(nextRole));
      setMobileMenuOpen(false);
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
      message: 'You can sign back in anytime to access your workspace, saved data, and notifications.',
      confirmLabel: 'Logout',
    });
    if (ok) {
      await signOutUser();
      navigate('/', { replace: true });
    }
  };

  const firstName = effectiveProfile?.fullName?.split(' ')[0] || 'Innovator';
  const QuickActionIcon = roleMeta.quickAction.icon;

  return (
    <div className="min-h-screen bg-transparent text-[#F8F3FF] flex">
      {/* Dedicated Role-Scoped Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 bg-[#21152F]/85 backdrop-blur-xl border-r border-[#B69CFF]/15 z-30">
        <div className="h-16 px-5 flex items-center justify-between border-b border-[#B69CFF]/15">
          <button
            type="button"
            onClick={() => handleNavigate('/')}
            className="flex items-center gap-2.5 text-left focus-visible:outline-2 focus-visible:outline-[#B69CFF] rounded-lg min-w-0"
          >
            <CampusForgeMark size="sm" />
            <span className="min-w-0">
              <span className="block font-bold text-base tracking-tight text-[#F8F3FF] leading-none">
                Campus<span className="bg-gradient-to-r from-[#B69CFF] via-[#FF7867] to-[#FFB477] bg-clip-text text-transparent">Forge</span>
              </span>
              <span className="block text-[10px] font-semibold uppercase tracking-wider text-[#FFB477] mt-1 truncate">
                {roleMeta.label}
              </span>
            </span>
          </button>
        </div>

        {/* Multi-Role Workspace Switcher (shown only when user has 2+ authorized DB roles) */}
        {showRoleSwitcher && (
          <div className="px-3 pt-3 pb-2 border-b border-[#B69CFF]/15">
            <label className="flex items-center gap-1.5 px-1 text-[10px] font-semibold uppercase tracking-wider text-[#9D8CB8] mb-1.5">
              <ArrowLeftRight className="w-3 h-3 text-[#B69CFF]" />
              <span>Workspace Role</span>
            </label>
            <select
              aria-label="Switch authorized workspace role"
              disabled={switchingRole}
              value={activeRole}
              onChange={(e) => handleSwitchRole(e.target.value as UserRole)}
              className="w-full h-9 px-2.5 rounded-xl border border-[#B69CFF]/25 bg-[#302044]/85 text-xs font-semibold text-[#F8F3FF] focus:outline-none focus:border-[#B69CFF]"
            >
              {availableSwitchRoles.map((r) => (
                <option key={r} value={r}>
                  {ROLE_WORKSPACE_META[r].label} Workspace
                </option>
              ))}
            </select>
          </div>
        )}

        <nav aria-label={`${roleMeta.label} navigation`} className="flex-1 px-3 py-3.5 space-y-1 overflow-y-auto">
          {roleMeta.navItems.map((item) => {
            const Icon = item.icon;
            const active = currentRoute === item.route;
            const isNotif = item.route === roleMeta.notificationsRoute;
            return (
              <button
                key={item.route}
                type="button"
                onClick={() => handleNavigate(item.route)}
                className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#B69CFF]/20 text-[#F8F3FF] border border-[#B69CFF]/35'
                    : 'text-[#CBBCE3] hover:bg-[#302044]/75 hover:text-[#F8F3FF]'
                }`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-[#B69CFF]' : 'text-[#9D8CB8]'}`} />
                  <span className="truncate">{item.label}</span>
                </span>
                {isNotif && unreadNotifications > 0 && !isDemoMode && (
                  <span className="text-xs font-mono tabular-nums font-semibold text-[#FF7867]">
                    {unreadNotifications}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-[#B69CFF]/15 space-y-1">
          <button
            type="button"
            onClick={() => handleNavigate('/verify')}
            className="w-full flex items-center gap-3 px-3.5 py-2 rounded-xl text-xs font-medium text-[#CBBCE3] hover:bg-[#302044]/75 hover:text-[#F8F3FF] transition-colors whitespace-nowrap"
          >
            <ShieldCheck className="w-4 h-4 text-[#9D8CB8]" />
            <span>Public Certificate Verify</span>
          </button>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full flex items-center gap-3 px-3.5 py-2 rounded-xl text-xs font-medium text-[#CBBCE3] hover:bg-[#FF7867]/15 hover:text-[#FF7867] transition-colors whitespace-nowrap"
          >
            <LogOut className="w-4 h-4" />
            <span>{isDemoMode ? 'Exit Demo Mode' : 'Logout'}</span>
          </button>
        </div>
      </aside>

      {/* Main Content Column */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        {isDemoMode && (
          <div className="bg-[#49264D]/85 backdrop-blur-md border-b border-[#FFB477]/30 px-4 sm:px-6 lg:px-8 py-2 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2 text-[#FFB477] font-semibold">
              <span className="px-2 py-0.5 rounded bg-[#FFB477] text-[#21152F] font-bold tracking-wider">DEMO</span>
              <span>Isolated Demo Mode active — viewing {roleMeta.label} sample workspace.</span>
            </div>
            <div className="flex items-center gap-2">
              <select
                aria-label="Preview demo persona role"
                value={demoRole}
                onChange={(e) => handleSwitchRole(e.target.value as UserRole)}
                className="h-8 px-2.5 rounded-lg border border-[#FFB477]/40 bg-[#21152F] text-xs font-semibold text-[#F8F3FF]"
              >
                <option value="student">Persona: Student</option>
                <option value="club_member">Persona: Club Member</option>
                <option value="volunteer">Persona: Volunteer</option>
                <option value="volunteer_leader">Persona: Volunteer Leader</option>
                <option value="club_coordinator">Persona: Club Coordinator</option>
                <option value="faculty">Persona: Faculty Advisor</option>
                <option value="college_organizer">Persona: Event Organizer</option>
                <option value="college_admin">Persona: College Admin</option>
                <option value="platform_admin">Persona: Platform Super Admin</option>
              </select>
              <button
                type="button"
                onClick={() => {
                  setIsDemoMode(false);
                  if (!profile) navigate('/');
                }}
                className="px-3 py-1 rounded-lg bg-[#FF7867] text-[#21152F] font-semibold"
              >
                Exit Demo
              </button>
            </div>
          </div>
        )}

        {/* Header */}
        <header className="sticky top-0 z-20 bg-[#21152F]/80 backdrop-blur-xl border-b border-[#B69CFF]/15 px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              aria-label="Open navigation menu"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 rounded-xl border border-[#B69CFF]/25 bg-[#302044]/75 text-[#F8F3FF] min-w-[44px] min-h-[44px] flex items-center justify-center"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <p className="text-sm sm:text-base font-semibold text-[#F8F3FF] truncate">
                Welcome back, {firstName}
              </p>
              <p className="hidden sm:block text-xs text-[#CBBCE3] truncate">
                {effectiveProfile?.collegeName || 'CampusForge Multi-College Network'} · {roleMeta.workspaceSubtitle}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {showRoleSwitcher && (
              <select
                aria-label="Switch authorized role"
                disabled={switchingRole}
                value={activeRole}
                onChange={(e) => handleSwitchRole(e.target.value as UserRole)}
                className="lg:hidden h-10 px-2.5 rounded-xl border border-[#B69CFF]/25 bg-[#302044]/85 text-xs font-semibold text-[#F8F3FF]"
              >
                {availableSwitchRoles.map((r) => (
                  <option key={r} value={r}>
                    {ROLE_WORKSPACE_META[r].label}
                  </option>
                ))}
              </select>
            )}
            <button
              type="button"
              onClick={() => handleNavigate(roleMeta.quickAction.route)}
              className="hidden sm:inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-gradient-to-r from-[#FF7867] to-[#FFB477] hover:brightness-105 text-[#21152F] text-xs font-semibold transition-all whitespace-nowrap min-h-[40px]"
            >
              <QuickActionIcon className="w-3.5 h-3.5" />
              <span>{roleMeta.quickAction.label}</span>
            </button>
            <button
              type="button"
              aria-label="Notifications"
              onClick={() => handleNavigate(roleMeta.notificationsRoute)}
              className="relative p-2.5 rounded-xl bg-[#302044]/75 border border-[#B69CFF]/25 hover:border-[#B69CFF]/50 text-[#F8F3FF] transition-colors min-w-[44px] min-h-[44px] flex items-center justify-center"
            >
              <Bell className="w-4 h-4" />
              {unreadNotifications > 0 && !isDemoMode && (
                <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#FF7867] text-[#21152F] text-[10px] font-mono font-bold flex items-center justify-center tabular-nums">
                  {unreadNotifications > 9 ? '9+' : unreadNotifications}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => handleNavigate(roleMeta.profileRoute)}
              className="flex items-center gap-2 pl-1.5 pr-3 py-1.5 rounded-xl bg-[#302044]/75 border border-[#B69CFF]/25 hover:border-[#B69CFF]/50 transition-colors min-h-[44px]"
            >
              {effectiveProfile?.avatarUrl ? (
                <img
                  src={effectiveProfile.avatarUrl}
                  alt={effectiveProfile.fullName}
                  referrerPolicy="no-referrer"
                  className="w-7 h-7 rounded-lg object-cover"
                />
              ) : (
                <span className="w-7 h-7 rounded-lg bg-[#B69CFF]/20 border border-[#B69CFF]/30 text-[#B69CFF] text-xs font-bold flex items-center justify-center">
                  {firstName.slice(0, 1).toUpperCase()}
                </span>
              )}
              <span className="hidden md:inline text-xs font-medium text-[#F8F3FF] max-w-[120px] truncate">
                {effectiveProfile?.fullName || roleMeta.label}
              </span>
            </button>
          </div>
        </header>

        {/* Email verification reminder for unverified Email/Password users */}
        {isUnverifiedPasswordUser && (
          <div className="bg-[#49264D]/75 border-b border-[#FFB477]/30 px-4 sm:px-6 lg:px-8 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2 text-[#FFB477]">
              <MailWarning className="w-4 h-4 shrink-0" />
              <span>
                Verify your email address (<strong className="text-[#F8F3FF]">{firebaseUser?.email}</strong>) to secure your account and receive official alerts.
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={verifyingBusy}
                onClick={async () => {
                  setVerifyingBusy(true);
                  await resendVerificationEmail();
                  setVerifyingBusy(false);
                }}
                className="px-3 py-1.5 rounded-lg border border-[#FFB477]/40 bg-[#21152F]/70 text-[#FFB477] font-semibold hover:bg-[#302044] disabled:opacity-60"
              >
                Resend Verification Email
              </button>
              <button
                type="button"
                disabled={verifyingBusy}
                onClick={async () => {
                  setVerifyingBusy(true);
                  await refreshEmailVerificationStatus();
                  setVerifyingBusy(false);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#FFB477] text-[#21152F] font-semibold hover:brightness-105 disabled:opacity-60"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${verifyingBusy ? 'animate-spin' : ''}`} />
                <span>I&apos;ve Verified</span>
              </button>
            </div>
          </div>
        )}

        {/* Main Viewport */}
        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6 pb-24 lg:pb-10 max-w-[1280px] w-full mx-auto">
          {children}
        </main>
      </div>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-[#120A1B]/70 backdrop-blur-xs" onClick={() => setMobileMenuOpen(false)} />
          <div className="relative w-72 max-w-[85vw] bg-[#21152F]/95 backdrop-blur-xl h-full flex flex-col border-r border-[#B69CFF]/20 z-10">
            <div className="h-16 px-5 flex items-center justify-between border-b border-[#B69CFF]/15">
              <div className="flex items-center gap-2.5">
                <CampusForgeLogo variant="mark" size="sm" />
                <div>
                  <span className="font-bold text-base text-[#F8F3FF] block leading-none">CampusForge</span>
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-[#FFB477] mt-1 block">
                    {roleMeta.label}
                  </span>
                </div>
              </div>
              <button
                type="button"
                aria-label="Close navigation menu"
                onClick={() => setMobileMenuOpen(false)}
                className="p-2 rounded-lg text-[#CBBCE3] hover:text-[#F8F3FF] min-w-[44px] min-h-[44px] flex items-center justify-center"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {showRoleSwitcher && (
              <div className="p-3 border-b border-[#B69CFF]/15">
                <select
                  aria-label="Switch authorized role mobile"
                  disabled={switchingRole}
                  value={activeRole}
                  onChange={(e) => handleSwitchRole(e.target.value as UserRole)}
                  className="w-full h-10 px-3 rounded-xl border border-[#B69CFF]/25 bg-[#302044] text-xs font-semibold text-[#F8F3FF]"
                >
                  {availableSwitchRoles.map((r) => (
                    <option key={r} value={r}>
                      {ROLE_WORKSPACE_META[r].label} Workspace
                    </option>
                  ))}
                </select>
              </div>
            )}
            <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
              {roleMeta.navItems.map((item) => {
                const Icon = item.icon;
                const active = currentRoute === item.route;
                const isNotif = item.route === roleMeta.notificationsRoute;
                return (
                  <button
                    key={item.route}
                    type="button"
                    onClick={() => handleNavigate(item.route)}
                    className={`w-full flex items-center justify-between px-3.5 py-3 rounded-xl text-sm font-medium ${
                      active
                        ? 'bg-[#B69CFF]/20 text-[#F8F3FF] border border-[#B69CFF]/35'
                        : 'text-[#CBBCE3] hover:bg-[#302044]/75'
                    }`}
                  >
                    <span className="flex items-center gap-3">
                      <Icon className="w-4 h-4" />
                      <span>{item.label}</span>
                    </span>
                    {isNotif && unreadNotifications > 0 && !isDemoMode && (
                      <span className="text-xs font-mono tabular-nums text-[#FF7867]">{unreadNotifications}</span>
                    )}
                  </button>
                );
              })}
            </nav>
            <div className="p-3 border-t border-[#B69CFF]/15">
              <button
                type="button"
                onClick={handleLogout}
                className="w-full flex items-center gap-3 px-3.5 py-3 rounded-xl text-sm font-medium text-[#FF7867] hover:bg-[#FF7867]/15"
              >
                <LogOut className="w-4 h-4" />
                <span>{isDemoMode ? 'Exit Demo Mode' : 'Logout'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Role-Specific Mobile Bottom Navigation */}
      <nav
        aria-label={`${roleMeta.label} quick navigation`}
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-[#21152F]/90 backdrop-blur-xl border-t border-[#B69CFF]/20 grid grid-cols-5 h-16"
      >
        {roleMeta.mobileTabs.map((tab) => {
          const Icon = tab.icon;
          const active = currentRoute === tab.route;
          return (
            <button
              key={tab.route}
              type="button"
              onClick={() => handleNavigate(tab.route)}
              className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium min-h-[44px] ${
                active ? 'text-[#FFB477] font-semibold' : 'text-[#CBBCE3]'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span className="truncate max-w-[64px]">{tab.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
