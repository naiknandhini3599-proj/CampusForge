import type { ComponentType } from 'react';
import {
  Activity,
  Award,
  BarChart3,
  Bell,
  Bookmark,
  BookOpen,
  Building2,
  Calendar,
  CalendarPlus,
  CheckSquare,
  ClipboardCheck,
  Clock,
  Compass,
  FileCheck2,
  FileEdit,
  FileSpreadsheet,
  Flag,
  FolderKanban,
  GraduationCap,
  HandHeart,
  History,
  KeyRound,
  LayoutDashboard,
  Lightbulb,
  Megaphone,
  QrCode,
  Rocket,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Ticket,
  Trophy,
  User,
  UserCheck,
  Users,
} from 'lucide-react';
import type { AppRoute, UserRole } from '../types';

export interface NavMenuItem {
  route: AppRoute;
  label: string;
  icon: ComponentType<{ className?: string }>;
}

export interface RoleWorkspaceMeta {
  role: UserRole;
  label: string;
  workspaceSubtitle: string;
  defaultRoute: AppRoute;
  profileRoute: AppRoute;
  settingsRoute: AppRoute;
  notificationsRoute: AppRoute;
  quickAction: { label: string; route: AppRoute; icon: ComponentType<{ className?: string }> };
  navItems: NavMenuItem[];
  mobileTabs: NavMenuItem[];
}

export const ALL_VALID_ROUTES: AppRoute[] = [
  '/',
  '/auth',
  '/verify',
  '/dashboard',
  '/campus',
  '/volunteers',
  '/certificates',
  '/ideaforge',
  '/teamup',
  '/showcase',
  '/studyhub',
  '/projects',
  '/notifications',
  '/profile',
  '/organizer',
  '/college-admin',
  '/admin',
  '/student/dashboard',
  '/student/events',
  '/student/registrations',
  '/student/competitions',
  '/student/volunteer-opportunities',
  '/student/volunteering',
  '/student/clubs',
  '/student/proposals',
  '/student/ideaforge',
  '/student/projects',
  '/student/teamup',
  '/student/showcase',
  '/student/studyhub',
  '/student/certificates',
  '/student/saved',
  '/student/role-requests',
  '/student/notifications',
  '/student/profile',
  '/student/settings',
  '/faculty/dashboard',
  '/faculty/classes',
  '/faculty/students',
  '/faculty/supervision',
  '/faculty/reviews',
  '/faculty/announcements',
  '/faculty/mentorship',
  '/faculty/events',
  '/faculty/performance',
  '/faculty/notifications',
  '/faculty/profile',
  '/faculty/settings',
  '/organizer/dashboard',
  '/organizer/events/create',
  '/organizer/events',
  '/organizer/drafts',
  '/organizer/pending-approvals',
  '/organizer/registrations',
  '/organizer/participants',
  '/organizer/attendance',
  '/organizer/volunteers',
  '/organizer/certificates',
  '/organizer/announcements',
  '/organizer/analytics',
  '/organizer/reports',
  '/organizer/profile',
  '/organizer/settings',
  '/organizer/notifications',
  '/club/dashboard',
  '/club/my-clubs',
  '/club/profile',
  '/club/members',
  '/club/requests',
  '/club/events/create',
  '/club/events',
  '/club/announcements',
  '/club/volunteers',
  '/club/records',
  '/club/reports',
  '/club/notifications',
  '/club/user-profile',
  '/club/settings',
  '/college-admin/dashboard',
  '/college-admin/profile',
  '/college-admin/verification',
  '/college-admin/students',
  '/college-admin/faculty',
  '/college-admin/role-requests',
  '/college-admin/organizers',
  '/college-admin/applications',
  '/college-admin/permissions',
  '/college-admin/coordinators',
  '/college-admin/clubs',
  '/college-admin/events',
  '/college-admin/approvals',
  '/college-admin/announcements',
  '/college-admin/reports',
  '/college-admin/analytics',
  '/college-admin/audit',
  '/college-admin/notifications',
  '/college-admin/settings',
  '/platform-admin/dashboard',
  '/platform-admin/colleges',
  '/platform-admin/verifications',
  '/platform-admin/users',
  '/platform-admin/roles',
  '/platform-admin/organizer-approvals',
  '/platform-admin/clubs',
  '/platform-admin/events',
  '/platform-admin/moderation',
  '/platform-admin/reports',
  '/platform-admin/certificates',
  '/platform-admin/announcements',
  '/platform-admin/analytics',
  '/platform-admin/audit-logs',
  '/platform-admin/system-health',
  '/platform-admin/notifications',
  '/platform-admin/settings',
];

export const ROLE_WORKSPACE_META: Record<UserRole, RoleWorkspaceMeta> = {
  student: {
    role: 'student',
    label: 'Student',
    workspaceSubtitle: 'Student Discovery & Innovation Hub',
    defaultRoute: '/student/dashboard',
    profileRoute: '/student/profile',
    settingsRoute: '/student/settings',
    notificationsRoute: '/student/notifications',
    quickAction: { label: 'IdeaForge AI', route: '/student/ideaforge', icon: Lightbulb },
    navItems: [
      { route: '/student/dashboard', label: 'Dashboard', icon: LayoutDashboard },
      { route: '/student/events', label: 'Explore Events', icon: Compass },
      { route: '/student/registrations', label: 'My Registrations', icon: Ticket },
      { route: '/student/competitions', label: 'Competitions', icon: Trophy },
      { route: '/student/volunteer-opportunities', label: 'Volunteer Opportunities', icon: HandHeart },
      { route: '/student/volunteering', label: 'My Volunteering', icon: CheckSquare },
      { route: '/student/clubs', label: 'Clubs & Communities', icon: Users },
      { route: '/student/proposals', label: 'Event Proposals', icon: FileEdit },
      { route: '/student/ideaforge', label: 'IdeaForge AI', icon: Lightbulb },
      { route: '/student/projects', label: 'My Projects', icon: FolderKanban },
      { route: '/student/teamup', label: 'TeamUp', icon: UserCheck },
      { route: '/student/showcase', label: 'Project Showcase', icon: Rocket },
      { route: '/student/studyhub', label: 'StudyHub', icon: BookOpen },
      { route: '/student/certificates', label: 'My Certificates', icon: Award },
      { route: '/student/saved', label: 'Saved Items', icon: Bookmark },
      { route: '/student/role-requests', label: 'Role Applications', icon: KeyRound },
      { route: '/student/notifications', label: 'Notifications', icon: Bell },
      { route: '/student/profile', label: 'My Profile', icon: User },
      { route: '/student/settings', label: 'Settings', icon: Settings },
    ],
    mobileTabs: [
      { route: '/student/dashboard', label: 'Home', icon: LayoutDashboard },
      { route: '/student/events', label: 'Events', icon: Compass },
      { route: '/student/volunteering', label: 'Volunteer', icon: HandHeart },
      { route: '/student/ideaforge', label: 'IdeaForge', icon: Lightbulb },
      { route: '/student/certificates', label: 'Certs', icon: Award },
    ],
  },
  faculty: {
    role: 'faculty',
    label: 'Faculty',
    workspaceSubtitle: 'Academic Mentorship & Project Supervision',
    defaultRoute: '/faculty/dashboard',
    profileRoute: '/faculty/profile',
    settingsRoute: '/faculty/settings',
    notificationsRoute: '/faculty/notifications',
    quickAction: { label: 'Review Projects', route: '/faculty/supervision', icon: FolderKanban },
    navItems: [
      { route: '/faculty/dashboard', label: 'Faculty Dashboard', icon: LayoutDashboard },
      { route: '/faculty/classes', label: 'My Classes & Batches', icon: GraduationCap },
      { route: '/faculty/students', label: 'Student Directory', icon: Users },
      { route: '/faculty/supervision', label: 'Project Supervision', icon: FolderKanban },
      { route: '/faculty/reviews', label: 'Student Reviews', icon: ClipboardCheck },
      { route: '/faculty/mentorship', label: 'Mentorship Requests', icon: HandHeart },
      { route: '/faculty/announcements', label: 'Academic Notices', icon: Megaphone },
      { route: '/faculty/events', label: 'Assigned Events', icon: Calendar },
      { route: '/faculty/performance', label: 'Student Performance', icon: BarChart3 },
      { route: '/faculty/notifications', label: 'Notifications', icon: Bell },
      { route: '/faculty/profile', label: 'Faculty Profile', icon: User },
      { route: '/faculty/settings', label: 'Settings', icon: Settings },
    ],
    mobileTabs: [
      { route: '/faculty/dashboard', label: 'Home', icon: LayoutDashboard },
      { route: '/faculty/supervision', label: 'Projects', icon: FolderKanban },
      { route: '/faculty/mentorship', label: 'Mentor', icon: HandHeart },
      { route: '/faculty/classes', label: 'Classes', icon: GraduationCap },
      { route: '/faculty/performance', label: 'Analytics', icon: BarChart3 },
    ],
  },
  college_organizer: {
    role: 'college_organizer',
    label: 'Event Organizer',
    workspaceSubtitle: 'Verified Event Operations Console',
    defaultRoute: '/organizer/dashboard',
    profileRoute: '/organizer/profile',
    settingsRoute: '/organizer/settings',
    notificationsRoute: '/organizer/notifications',
    quickAction: { label: 'Create Event', route: '/organizer/events/create', icon: CalendarPlus },
    navItems: [
      { route: '/organizer/dashboard', label: 'Organizer Dashboard', icon: LayoutDashboard },
      { route: '/organizer/events/create', label: 'Create Event', icon: CalendarPlus },
      { route: '/organizer/events', label: 'My Events', icon: Calendar },
      { route: '/organizer/drafts', label: 'Draft Events', icon: FileEdit },
      { route: '/organizer/pending-approvals', label: 'Pending Approvals', icon: Clock },
      { route: '/organizer/registrations', label: 'Registrations', icon: Ticket },
      { route: '/organizer/participants', label: 'Participants', icon: Users },
      { route: '/organizer/attendance', label: 'Attendance & Check-In', icon: QrCode },
      { route: '/organizer/volunteers', label: 'Volunteer Management', icon: HandHeart },
      { route: '/organizer/certificates', label: 'Certificates', icon: Award },
      { route: '/organizer/announcements', label: 'Announcements', icon: Megaphone },
      { route: '/organizer/analytics', label: 'Event Analytics', icon: BarChart3 },
      { route: '/organizer/reports', label: 'Reports', icon: FileSpreadsheet },
      { route: '/organizer/profile', label: 'Organizer Profile', icon: User },
      { route: '/organizer/settings', label: 'Settings', icon: Settings },
    ],
    mobileTabs: [
      { route: '/organizer/dashboard', label: 'Console', icon: LayoutDashboard },
      { route: '/organizer/events/create', label: 'Create', icon: CalendarPlus },
      { route: '/organizer/attendance', label: 'Check-In', icon: QrCode },
      { route: '/organizer/volunteers', label: 'Team', icon: HandHeart },
      { route: '/organizer/certificates', label: 'Certs', icon: Award },
    ],
  },
  club_coordinator: {
    role: 'club_coordinator',
    label: 'Club Coordinator',
    workspaceSubtitle: 'Club & Society Operations Console',
    defaultRoute: '/club/dashboard',
    profileRoute: '/club/user-profile',
    settingsRoute: '/club/settings',
    notificationsRoute: '/club/notifications',
    quickAction: { label: 'Create Club Event', route: '/club/events/create', icon: CalendarPlus },
    navItems: [
      { route: '/club/dashboard', label: 'Club Dashboard', icon: LayoutDashboard },
      { route: '/club/my-clubs', label: 'My Clubs', icon: Users },
      { route: '/club/profile', label: 'Club Profile', icon: Building2 },
      { route: '/club/members', label: 'Club Members', icon: UserCheck },
      { route: '/club/requests', label: 'Membership Requests', icon: ClipboardCheck },
      { route: '/club/events/create', label: 'Create Club Event', icon: CalendarPlus },
      { route: '/club/events', label: 'Club Events', icon: Calendar },
      { route: '/club/announcements', label: 'Club Announcements', icon: Megaphone },
      { route: '/club/volunteers', label: 'Club Volunteers', icon: HandHeart },
      { route: '/club/records', label: 'Participation Records', icon: FileCheck2 },
      { route: '/club/reports', label: 'Club Reports', icon: FileSpreadsheet },
      { route: '/club/notifications', label: 'Notifications', icon: Bell },
      { route: '/club/user-profile', label: 'My Profile', icon: User },
      { route: '/club/settings', label: 'Settings', icon: Settings },
    ],
    mobileTabs: [
      { route: '/club/dashboard', label: 'Club', icon: LayoutDashboard },
      { route: '/club/requests', label: 'Requests', icon: ClipboardCheck },
      { route: '/club/events/create', label: 'New Event', icon: CalendarPlus },
      { route: '/club/volunteers', label: 'Volunteers', icon: HandHeart },
      { route: '/club/records', label: 'Records', icon: FileCheck2 },
    ],
  },
  college_admin: {
    role: 'college_admin',
    label: 'College Admin',
    workspaceSubtitle: 'Institutional Governance & Approvals',
    defaultRoute: '/college-admin/dashboard',
    profileRoute: '/college-admin/profile',
    settingsRoute: '/college-admin/settings',
    notificationsRoute: '/college-admin/notifications',
    quickAction: { label: 'Approval Queue', route: '/college-admin/approvals', icon: CheckSquare },
    navItems: [
      { route: '/college-admin/dashboard', label: 'College Dashboard', icon: LayoutDashboard },
      { route: '/college-admin/profile', label: 'College Profile', icon: Building2 },
      { route: '/college-admin/verification', label: 'Verification Status', icon: ShieldCheck },
      { route: '/college-admin/students', label: 'Students', icon: Users },
      { route: '/college-admin/faculty', label: 'Faculty', icon: GraduationCap },
      { route: '/college-admin/role-requests', label: 'Role Requests', icon: KeyRound },
      { route: '/college-admin/organizers', label: 'Verified Organizers', icon: UserCheck },
      { route: '/college-admin/applications', label: 'Organizer Applications', icon: ClipboardCheck },
      { route: '/college-admin/permissions', label: 'Permissions Management', icon: KeyRound },
      { route: '/college-admin/coordinators', label: 'Club Coordinators', icon: Users },
      { route: '/college-admin/clubs', label: 'Clubs Directory', icon: Compass },
      { route: '/college-admin/events', label: 'College Events', icon: Calendar },
      { route: '/college-admin/approvals', label: 'Event Approval Queue', icon: CheckSquare },
      { route: '/college-admin/announcements', label: 'College Announcements', icon: Megaphone },
      { route: '/college-admin/reports', label: 'Reports & Exports', icon: FileSpreadsheet },
      { route: '/college-admin/analytics', label: 'College Analytics', icon: BarChart3 },
      { route: '/college-admin/audit', label: 'Activity & Audit Log', icon: History },
      { route: '/college-admin/settings', label: 'Settings', icon: Settings },
    ],
    mobileTabs: [
      { route: '/college-admin/dashboard', label: 'College', icon: LayoutDashboard },
      { route: '/college-admin/approvals', label: 'Approvals', icon: CheckSquare },
      { route: '/college-admin/applications', label: 'Apps', icon: ClipboardCheck },
      { route: '/college-admin/permissions', label: 'Access', icon: KeyRound },
      { route: '/college-admin/analytics', label: 'Metrics', icon: BarChart3 },
    ],
  },
  platform_admin: {
    role: 'platform_admin',
    label: 'Platform Admin',
    workspaceSubtitle: 'Global Platform Governance & Trust',
    defaultRoute: '/platform-admin/dashboard',
    profileRoute: '/platform-admin/settings',
    settingsRoute: '/platform-admin/settings',
    notificationsRoute: '/platform-admin/notifications',
    quickAction: { label: 'Verify Colleges', route: '/platform-admin/verifications', icon: ShieldCheck },
    navItems: [
      { route: '/platform-admin/dashboard', label: 'Platform Dashboard', icon: LayoutDashboard },
      { route: '/platform-admin/colleges', label: 'Colleges', icon: Building2 },
      { route: '/platform-admin/verifications', label: 'College Verifications', icon: ShieldCheck },
      { route: '/platform-admin/users', label: 'Users', icon: Users },
      { route: '/platform-admin/roles', label: 'Roles & Permissions', icon: KeyRound },
      { route: '/platform-admin/organizer-approvals', label: 'Organizer Approvals', icon: UserCheck },
      { route: '/platform-admin/clubs', label: 'Clubs', icon: Compass },
      { route: '/platform-admin/events', label: 'Events', icon: Calendar },
      { route: '/platform-admin/moderation', label: 'Content Moderation', icon: ShieldAlert },
      { route: '/platform-admin/reports', label: 'Reports', icon: Flag },
      { route: '/platform-admin/certificates', label: 'Certificates Registry', icon: Award },
      { route: '/platform-admin/announcements', label: 'Global Announcements', icon: Megaphone },
      { route: '/platform-admin/analytics', label: 'Platform Analytics', icon: BarChart3 },
      { route: '/platform-admin/audit-logs', label: 'Audit Logs', icon: History },
      { route: '/platform-admin/system-health', label: 'System Health', icon: Activity },
      { route: '/platform-admin/settings', label: 'Platform Settings', icon: Settings },
    ],
    mobileTabs: [
      { route: '/platform-admin/dashboard', label: 'Admin', icon: LayoutDashboard },
      { route: '/platform-admin/verifications', label: 'Verify', icon: ShieldCheck },
      { route: '/platform-admin/users', label: 'Users', icon: Users },
      { route: '/platform-admin/moderation', label: 'Moderation', icon: ShieldAlert },
      { route: '/platform-admin/system-health', label: 'Health', icon: Activity },
    ],
  },
};

export function getDefaultRouteForRole(role: UserRole): AppRoute {
  return ROLE_WORKSPACE_META[role]?.defaultRoute || '/student/dashboard';
}

export function normalizeLegacyRoute(route: AppRoute, activeRole: UserRole): AppRoute {
  if (route === '/dashboard') return getDefaultRouteForRole(activeRole);
  if (route === '/campus') return '/student/events';
  if (route === '/volunteers') return '/student/volunteer-opportunities';
  if (route === '/certificates') return '/student/certificates';
  if (route === '/ideaforge') return '/student/ideaforge';
  if (route === '/teamup') return '/student/teamup';
  if (route === '/showcase') return '/student/showcase';
  if (route === '/studyhub') return '/student/studyhub';
  if (route === '/projects') return '/student/projects';
  if (route === '/notifications') return ROLE_WORKSPACE_META[activeRole].notificationsRoute;
  if (route === '/profile') return ROLE_WORKSPACE_META[activeRole].profileRoute;
  if (route === '/organizer') return '/organizer/dashboard';
  if (route === '/college-admin') return '/college-admin/dashboard';
  if (route === '/admin') return '/platform-admin/dashboard';
  return route;
}

export function getRequiredRoleForRoute(route: AppRoute): UserRole | null {
  if (route.startsWith('/student/')) return 'student';
  if (route.startsWith('/faculty/')) return 'faculty';
  if (route.startsWith('/organizer/')) return 'college_organizer';
  if (route.startsWith('/club/')) return 'club_coordinator';
  if (route.startsWith('/college-admin/')) return 'college_admin';
  if (route.startsWith('/platform-admin/')) return 'platform_admin';
  return null;
}

export function canRoleAccessRoute(activeRole: UserRole, _authorizedRoles: UserRole[], route: AppRoute): boolean {
  if (route === '/' || route === '/auth' || route === '/verify') return true;
  if (route.startsWith('/student/')) {
    return activeRole === 'student';
  }
  if (route.startsWith('/faculty/')) {
    return activeRole === 'faculty';
  }
  if (route.startsWith('/organizer/')) {
    return activeRole === 'college_organizer';
  }
  if (route.startsWith('/club/')) {
    return activeRole === 'club_coordinator';
  }
  if (route.startsWith('/college-admin/')) {
    return activeRole === 'college_admin';
  }
  if (route.startsWith('/platform-admin/')) {
    return activeRole === 'platform_admin';
  }
  return false;
}
