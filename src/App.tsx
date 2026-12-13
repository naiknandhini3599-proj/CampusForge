import { useCallback, useEffect, useState } from 'react';
import { ArrowRight, ShieldAlert } from 'lucide-react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { DemoProvider, useDemo } from './context/DemoContext';
import type { AppRoute, UserProfile, UserRole } from './types';
import { auth } from './lib/firebase';
import {
  ALL_VALID_ROUTES,
  ROLE_WORKSPACE_META,
  canRoleAccessRoute,
  getDefaultRouteForRole,
  getRequiredRoleForRoute,
  normalizeLegacyRoute,
} from './lib/roleRouting';
import { LandingPage } from './components/LandingPage';
import { AuthView, type AuthMode } from './components/AuthView';
import { AppShell } from './components/AppShell';
import { DashboardHome } from './components/DashboardHome';
import { CampusConnect } from './components/CampusConnect';
import { VolunteerDashboard } from './components/VolunteerDashboard';
import { CertificatesWallet } from './components/CertificatesWallet';
import { CertificateVerifyView } from './components/CertificateVerifyView';
import { IdeaForgeAI } from './components/IdeaForgeAI';
import { TeamUp } from './components/TeamUp';
import { ProjectShowcase } from './components/ProjectShowcase';
import { StudyHub } from './components/StudyHub';
import { MyProjects } from './components/MyProjects';
import { NotificationsView } from './components/NotificationsView';
import { ProfileSettingsView } from './components/ProfileSettingsView';
import { OrganizerDashboard, type OrganizerSection } from './components/OrganizerDashboard';
import { ClubCoordinatorDashboard, type ClubSection } from './components/ClubCoordinatorDashboard';
import { CollegeAdminDashboard, type CollegeAdminSection } from './components/CollegeAdminDashboard';
import { AdminDashboard, type PlatformAdminSection } from './components/AdminDashboard';
import { FacultyDashboard } from './components/FacultyDashboard';
import { RoleRequestCenter } from './components/RoleRequestCenter';
import { ClubMemberDashboard, type ClubMemberSection } from './components/ClubMemberDashboard';
import { VolunteerWorkspaceDashboard, type VolunteerWorkspaceSection } from './components/VolunteerWorkspaceDashboard';
import { VolunteerLeaderDashboard, type VolunteerLeaderSection } from './components/VolunteerLeaderDashboard';
import { StudentActivitiesView } from './components/StudentActivitiesView';
import { CampusForgeMark } from './components/CampusForgeLogo';
import { AuroraBackground } from './components/AuroraBackground';

function isPublicRoute(path: AppRoute): boolean {
  return path === '/' || path === '/auth' || path === '/verify';
}

function getInitialRoute(): AppRoute {
  const path = window.location.pathname as AppRoute;
  const params = new URLSearchParams(window.location.search);
  if (params.get('mode') === 'resetPassword') return '/auth';
  return ALL_VALID_ROUTES.includes(path) ? path : '/';
}

const ORGANIZER_ROUTE_SECTIONS: Partial<Record<AppRoute, OrganizerSection>> = {
  '/organizer/dashboard': 'dashboard',
  '/organizer/events/create': 'create',
  '/organizer/events': 'events',
  '/organizer/drafts': 'drafts',
  '/organizer/pending-approvals': 'pending-approvals',
  '/organizer/registrations': 'registrations',
  '/organizer/participants': 'participants',
  '/organizer/attendance': 'attendance',
  '/organizer/volunteers': 'volunteers',
  '/organizer/team-allocation': 'team-allocation',
  '/organizer/certificates': 'certificates',
  '/organizer/announcements': 'announcements',
  '/organizer/analytics': 'analytics',
  '/organizer/reports': 'reports',
};

const CLUB_ROUTE_SECTIONS: Partial<Record<AppRoute, ClubSection>> = {
  '/club/dashboard': 'dashboard',
  '/club/my-clubs': 'my-clubs',
  '/club/profile': 'profile',
  '/club/members': 'members',
  '/club/requests': 'requests',
  '/club/events/create': 'create',
  '/club/events': 'events',
  '/club/activities': 'activities',
  '/club/attendance': 'attendance',
  '/club/announcements': 'announcements',
  '/club/volunteers': 'volunteers',
  '/club/records': 'records',
  '/club/reports': 'reports',
};

const FACULTY_ROUTE_SECTIONS: Partial<
  Record<
    AppRoute,
    | 'dashboard'
    | 'classes'
    | 'students'
    | 'clubs'
    | 'volunteers'
    | 'approvals'
    | 'supervision'
    | 'reviews'
    | 'mentorship'
    | 'announcements'
    | 'events'
    | 'attendance'
    | 'reports'
    | 'performance'
    | 'notifications'
    | 'profile'
    | 'settings'
  >
> = {
  '/faculty/dashboard': 'dashboard',
  '/faculty/classes': 'classes',
  '/faculty/students': 'students',
  '/faculty/clubs': 'clubs',
  '/faculty/volunteers': 'volunteers',
  '/faculty/approvals': 'approvals',
  '/faculty/supervision': 'supervision',
  '/faculty/reviews': 'reviews',
  '/faculty/mentorship': 'mentorship',
  '/faculty/announcements': 'announcements',
  '/faculty/events': 'events',
  '/faculty/attendance': 'attendance',
  '/faculty/reports': 'reports',
  '/faculty/performance': 'performance',
  '/faculty/notifications': 'notifications',
  '/faculty/profile': 'profile',
  '/faculty/settings': 'settings',
};

const CLUB_MEMBER_ROUTE_SECTIONS: Partial<Record<AppRoute, ClubMemberSection>> = {
  '/club-member/dashboard': 'dashboard',
  '/club-member/my-clubs': 'my-clubs',
  '/club-member/activities': 'activities',
  '/club-member/announcements': 'announcements',
  '/club-member/events': 'events',
  '/club-member/certificates': 'certificates',
};

const VOLUNTEER_ROUTE_SECTIONS: Partial<Record<AppRoute, VolunteerWorkspaceSection>> = {
  '/volunteer/dashboard': 'dashboard',
  '/volunteer/assigned-events': 'assigned-events',
  '/volunteer/teams': 'teams',
  '/volunteer/tasks': 'tasks',
  '/volunteer/schedules': 'schedules',
  '/volunteer/attendance': 'attendance',
  '/volunteer/availability': 'availability',
  '/volunteer/club-volunteering': 'club-volunteering',
  '/volunteer/applications': 'applications',
  '/volunteer/certificates': 'certificates',
  '/volunteer/announcements': 'announcements',
  '/volunteer/help': 'help',
};

const VOLUNTEER_LEADER_ROUTE_SECTIONS: Partial<Record<AppRoute, VolunteerLeaderSection>> = {
  '/volunteer-leader/dashboard': 'dashboard',
  '/volunteer-leader/team': 'team',
  '/volunteer-leader/members': 'members',
  '/volunteer-leader/tasks': 'tasks',
  '/volunteer-leader/schedules': 'schedules',
  '/volunteer-leader/checklists': 'checklists',
  '/volunteer-leader/attendance': 'attendance',
  '/volunteer-leader/issues': 'issues',
  '/volunteer-leader/reports': 'reports',
  '/volunteer-leader/announcements': 'announcements',
  '/volunteer-leader/help': 'help',
};

const COLLEGE_ADMIN_ROUTE_SECTIONS: Partial<Record<AppRoute, CollegeAdminSection>> = {
  '/college-admin/dashboard': 'dashboard',
  '/college-admin/profile': 'profile',
  '/college-admin/verification': 'verification',
  '/college-admin/students': 'students',
  '/college-admin/faculty': 'faculty',
  '/college-admin/role-requests': 'role-requests',
  '/college-admin/organizers': 'organizers',
  '/college-admin/applications': 'applications',
  '/college-admin/permissions': 'permissions',
  '/college-admin/coordinators': 'coordinators',
  '/college-admin/clubs': 'clubs',
  '/college-admin/events': 'events',
  '/college-admin/approvals': 'approvals',
  '/college-admin/policies': 'policies',
  '/college-admin/announcements': 'announcements',
  '/college-admin/reports': 'reports',
  '/college-admin/analytics': 'analytics',
  '/college-admin/audit': 'audit',
};

const PLATFORM_ADMIN_ROUTE_SECTIONS: Partial<Record<AppRoute, PlatformAdminSection>> = {
  '/platform-admin/dashboard': 'dashboard',
  '/platform-admin/colleges': 'colleges',
  '/platform-admin/verifications': 'verifications',
  '/platform-admin/users': 'users',
  '/platform-admin/roles': 'roles',
  '/platform-admin/organizer-approvals': 'organizer-approvals',
  '/platform-admin/clubs': 'clubs',
  '/platform-admin/events': 'events',
  '/platform-admin/moderation': 'moderation',
  '/platform-admin/reports': 'reports',
  '/platform-admin/certificates': 'certificates',
  '/platform-admin/announcements': 'announcements',
  '/platform-admin/analytics': 'analytics',
  '/platform-admin/audit-logs': 'audit-logs',
  '/platform-admin/system-health': 'system-health',
};

function CampusForgeRouter() {
  const { firebaseUser, profile, authorizedRoles, loading, authFlowBusy, switchWorkspaceRole } = useAuth();
  const { isDemoMode, demoRole } = useDemo();
  const [route, setRoute] = useState<AppRoute>(getInitialRoute);
  const [authMode, setAuthMode] = useState<AuthMode>('login');
  const [intendedRoute, setIntendedRoute] = useState<AppRoute | null>(() => {
    const initial = getInitialRoute();
    return !isPublicRoute(initial) ? initial : null;
  });

  const activeRole: UserRole = isDemoMode ? demoRole : profile?.role || 'student';
  const effectiveAuthorizedRoles: UserRole[] = isDemoMode ? [demoRole] : authorizedRoles;

  const navigate = useCallback(
    (next: AppRoute, options?: { replace?: boolean }) => {
      const target = isPublicRoute(next) ? next : normalizeLegacyRoute(next, activeRole);
      if (target === '/' || target === '/auth') {
        setIntendedRoute(null);
      }
      setRoute(target);
      if (window.location.pathname !== target) {
        if (options?.replace) {
          window.history.replaceState({}, '', target);
        } else {
          window.history.pushState({}, '', target);
        }
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [activeRole],
  );

  // Guard browser Back / bfcache so logging out never reveals protected routes
  useEffect(() => {
    const onPop = () => {
      const next = getInitialRoute();
      if (!auth.currentUser && !isDemoMode && !isPublicRoute(next)) {
        setIntendedRoute(next);
        setRoute('/auth');
        window.history.replaceState({}, '', '/auth');
        return;
      }
      setRoute(next);
    };
    const onPageShow = (e: PageTransitionEvent) => {
      if (e.persisted && !auth.currentUser && !isDemoMode && !isPublicRoute(window.location.pathname as AppRoute)) {
        setRoute('/auth');
        window.history.replaceState({}, '', '/auth');
      }
    };
    window.addEventListener('popstate', onPop);
    window.addEventListener('pageshow', onPageShow);
    return () => {
      window.removeEventListener('popstate', onPop);
      window.removeEventListener('pageshow', onPageShow);
    };
  }, [isDemoMode]);

  const resolvedRoute = isPublicRoute(route) ? route : normalizeLegacyRoute(route, activeRole);

  // Record intended protected route when unauthenticated so post-login redirect returns only if authorized
  useEffect(() => {
    if (!loading && !firebaseUser && !isDemoMode && !isPublicRoute(route)) {
      setIntendedRoute(route);
    }
  }, [loading, firebaseUser, isDemoMode, route]);

  useEffect(() => {
    if ((firebaseUser || isDemoMode) && resolvedRoute !== route && !isPublicRoute(route)) {
      setRoute(resolvedRoute);
      if (window.location.pathname !== resolvedRoute) {
        window.history.replaceState({}, '', resolvedRoute);
      }
    }
  }, [firebaseUser, isDemoMode, resolvedRoute, route]);

  const handleAuthenticatedRedirect = useCallback(
    (defaultRoleRoute?: AppRoute, syncedProfile?: UserProfile | null) => {
      const targetRole = syncedProfile?.role || activeRole;
      const targetAuthRoles = syncedProfile?.authorizedRoles || effectiveAuthorizedRoles;
      const fallback = defaultRoleRoute || getDefaultRouteForRole(targetRole);
      if (intendedRoute && !isPublicRoute(intendedRoute)) {
        const normalizedIntended = normalizeLegacyRoute(intendedRoute, targetRole);
        const canAccess = canRoleAccessRoute(targetRole, targetAuthRoles, normalizedIntended);
        setIntendedRoute(null);
        if (canAccess) {
          navigate(normalizedIntended, { replace: true });
          return;
        }
      }
      setIntendedRoute(null);
      navigate(fallback, { replace: true });
    },
    [activeRole, effectiveAuthorizedRoles, intendedRoute, navigate],
  );

  if ((loading || (firebaseUser && !profile && !authFlowBusy)) && !isDemoMode) {
    return (
      <div className="min-h-screen relative flex items-center justify-center">
        <AuroraBackground />
        <div className="text-center space-y-3 aurora-glass px-8 py-6 rounded-2xl">
          <CampusForgeMark size="lg" className="mx-auto" />
          <p className="text-xs font-medium text-[#CBBCE3]">Restoring your CampusForge session...</p>
        </div>
      </div>
    );
  }

  // Public landing route
  if (resolvedRoute === '/') {
    return (
      <div className="relative min-h-screen">
        <AuroraBackground />
        <LandingPage
          navigate={navigate}
          onOpenAuth={(mode) => {
            setAuthMode(mode);
            navigate('/auth');
          }}
        />
      </div>
    );
  }

  // Public certificate verification portal (no login required)
  if (resolvedRoute === '/verify') {
    return (
      <div className="relative min-h-screen">
        <AuroraBackground />
        <CertificateVerifyView navigate={navigate} />
      </div>
    );
  }

  // Auth route, active login/signup flow, or unauthenticated protected route guard
  if (resolvedRoute === '/auth' || (!firebaseUser && !isDemoMode) || (authFlowBusy && !isDemoMode)) {
    return (
      <div className="relative min-h-screen">
        <AuroraBackground />
        <AuthView
          initialMode={authMode}
          onBackToLanding={() => navigate('/', { replace: true })}
          onAuthenticated={handleAuthenticatedRedirect}
        />
      </div>
    );
  }

  // Enforce onboarding if newly registered user has not completed profile setup
  if (!isDemoMode && profile && !profile.profileCompleted && !resolvedRoute.endsWith('/profile')) {
    return (
      <div className="relative min-h-screen">
        <AuroraBackground />
        <AuthView
          initialMode="onboarding"
          onBackToLanding={() => navigate('/', { replace: true })}
          onAuthenticated={handleAuthenticatedRedirect}
        />
      </div>
    );
  }

  const hasRouteAccess = canRoleAccessRoute(activeRole, effectiveAuthorizedRoles, resolvedRoute);
  const requiredRoleForRoute = getRequiredRoleForRoute(resolvedRoute);
  const canSwitchToRequiredRole =
    !isDemoMode &&
    Boolean(requiredRoleForRoute) &&
    requiredRoleForRoute !== activeRole &&
    effectiveAuthorizedRoles.includes(requiredRoleForRoute as UserRole);

  const clubMemberSection = CLUB_MEMBER_ROUTE_SECTIONS[resolvedRoute];
  const volunteerSection = VOLUNTEER_ROUTE_SECTIONS[resolvedRoute];
  const volunteerLeaderSection = VOLUNTEER_LEADER_ROUTE_SECTIONS[resolvedRoute];
  const facultySection = FACULTY_ROUTE_SECTIONS[resolvedRoute];
  const organizerSection = ORGANIZER_ROUTE_SECTIONS[resolvedRoute];
  const clubSection = CLUB_ROUTE_SECTIONS[resolvedRoute];
  const collegeAdminSection = COLLEGE_ADMIN_ROUTE_SECTIONS[resolvedRoute];
  const platformAdminSection = PLATFORM_ADMIN_ROUTE_SECTIONS[resolvedRoute];

  const isNotificationsRoute =
    resolvedRoute === '/student/notifications' ||
    resolvedRoute === '/club-member/notifications' ||
    resolvedRoute === '/volunteer/notifications' ||
    resolvedRoute === '/volunteer-leader/notifications' ||
    resolvedRoute === '/organizer/notifications' ||
    resolvedRoute === '/club/notifications' ||
    resolvedRoute === '/college-admin/notifications' ||
    resolvedRoute === '/platform-admin/notifications';

  const isProfileOrSettingsRoute =
    resolvedRoute === '/student/profile' ||
    resolvedRoute === '/student/settings' ||
    resolvedRoute === '/club-member/profile' ||
    resolvedRoute === '/club-member/settings' ||
    resolvedRoute === '/volunteer/profile' ||
    resolvedRoute === '/volunteer/settings' ||
    resolvedRoute === '/volunteer-leader/profile' ||
    resolvedRoute === '/volunteer-leader/settings' ||
    resolvedRoute === '/organizer/profile' ||
    resolvedRoute === '/organizer/settings' ||
    resolvedRoute === '/club/user-profile' ||
    resolvedRoute === '/club/settings' ||
    resolvedRoute === '/college-admin/settings' ||
    resolvedRoute === '/platform-admin/settings';

  const fallbackHome = getDefaultRouteForRole(activeRole);
  const activeRoleLabel = ROLE_WORKSPACE_META[activeRole]?.label || 'Authorized';

  return (
    <div className="relative min-h-screen">
      <AuroraBackground />
      <AppShell currentRoute={resolvedRoute} navigate={navigate}>
        {!hasRouteAccess ? (
          <div className="max-w-xl mx-auto my-12 aurora-glass rounded-3xl p-8 text-center space-y-5 border border-[#FF7867]/35">
            <div className="w-14 h-14 rounded-2xl bg-[#FF7867]/15 border border-[#FF7867]/30 text-[#FF7867] flex items-center justify-center mx-auto">
              <ShieldAlert className="w-7 h-7" />
            </div>
            <div className="space-y-2">
              <h2 className="text-xl font-bold text-[#F8F3FF]">Workspace Access Restricted</h2>
              <p className="text-sm text-[#CBBCE3] leading-relaxed">
                This route is outside your active <span className="text-[#F8F3FF] font-semibold">{activeRoleLabel}</span> workspace or requires an assigned role you do not currently hold.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-3">
              {canSwitchToRequiredRole && requiredRoleForRoute && (
                <button
                  type="button"
                  onClick={async () => {
                    const ok = await switchWorkspaceRole(requiredRoleForRoute);
                    if (ok) navigate(resolvedRoute, { replace: true });
                  }}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl border border-[#B69CFF]/40 bg-[#302044] text-[#F8F3FF] text-sm font-semibold hover:bg-[#49264D] transition"
                >
                  Switch to {ROLE_WORKSPACE_META[requiredRoleForRoute].label} Workspace
                </button>
              )}
              <button
                type="button"
                onClick={() => navigate(fallbackHome, { replace: true })}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#B69CFF] via-[#FF7867] to-[#FFB477] text-[#21152F] text-sm font-semibold shadow-lg hover:opacity-95 transition"
              >
                Return to {activeRoleLabel} Dashboard
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        ) : (
          <>
            {resolvedRoute === '/student/dashboard' && <DashboardHome navigate={navigate} />}
            {resolvedRoute === '/student/events' && <CampusConnect initialTab="events" />}
            {resolvedRoute === '/student/registrations' && <CampusConnect initialTab="registered" />}
            {resolvedRoute === '/student/competitions' && <CampusConnect initialTab="competitions" />}
            {resolvedRoute === '/student/clubs' && <CampusConnect initialTab="clubs" />}
            {resolvedRoute === '/student/join-club' && <CampusConnect initialTab="join-club" />}
            {resolvedRoute === '/student/proposals' && <CampusConnect initialTab="proposals" />}
            {resolvedRoute === '/student/saved' && <CampusConnect initialTab="saved" />}
            {resolvedRoute === '/student/activities' && <StudentActivitiesView navigate={navigate} />}
            {resolvedRoute === '/student/volunteer-opportunities' && (
              <VolunteerDashboard navigate={navigate} initialTab="opportunities" />
            )}
            {resolvedRoute === '/student/volunteer-applications' && (
              <VolunteerDashboard navigate={navigate} initialTab="applications" />
            )}
            {resolvedRoute === '/student/volunteering' && (
              <VolunteerDashboard navigate={navigate} initialTab="assignments" />
            )}
            {resolvedRoute === '/student/ideaforge' && <IdeaForgeAI navigate={navigate} />}
            {resolvedRoute === '/student/projects' && <MyProjects navigate={navigate} />}
            {resolvedRoute === '/student/teamup' && <TeamUp />}
            {resolvedRoute === '/student/showcase' && <ProjectShowcase />}
            {resolvedRoute === '/student/studyhub' && <StudyHub />}
            {resolvedRoute === '/student/certificates' && <CertificatesWallet navigate={navigate} />}
            {resolvedRoute === '/student/role-requests' && <RoleRequestCenter />}

            {isNotificationsRoute && <NotificationsView navigate={navigate} />}
            {isProfileOrSettingsRoute && (
              <ProfileSettingsView
                initialTab={resolvedRoute.endsWith('/settings') ? 'settings' : 'profile'}
                navigate={navigate}
              />
            )}

            {clubMemberSection && <ClubMemberDashboard section={clubMemberSection} navigate={navigate} />}
            {volunteerSection && <VolunteerWorkspaceDashboard section={volunteerSection} navigate={navigate} />}
            {volunteerLeaderSection && <VolunteerLeaderDashboard section={volunteerLeaderSection} navigate={navigate} />}
            {facultySection && <FacultyDashboard section={facultySection} navigate={navigate} />}
            {organizerSection && <OrganizerDashboard section={organizerSection} navigate={navigate} />}
            {clubSection && <ClubCoordinatorDashboard section={clubSection} navigate={navigate} />}
            {collegeAdminSection && <CollegeAdminDashboard section={collegeAdminSection} navigate={navigate} />}
            {platformAdminSection && <AdminDashboard section={platformAdminSection} navigate={navigate} />}
          </>
        )}
      </AppShell>
    </div>
  );
}

export default function App() {
  return (
    <DemoProvider>
      <AuthProvider>
        <CampusForgeRouter />
      </AuthProvider>
    </DemoProvider>
  );
}
