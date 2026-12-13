import { useEffect, useState } from 'react';
import {
  ArrowRight,
  Award,
  BookOpen,
  Calendar,
  CheckCircle2,
  Clock,
  Compass,
  FileEdit,
  FolderKanban,
  HandHeart,
  Lightbulb,
  Rocket,
  Users,
} from 'lucide-react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type {
  AppRoute,
  CampusAnnouncement,
  CampusEvent,
  NotificationItem,
  ProjectItem,
  ProjectTask,
  StudyResource,
} from '../types';
import { authFetch } from '../lib/firebase';
import { useAuth } from '../context/AuthContext';
import { useDemo } from '../context/DemoContext';
import {
  DEMO_ANNOUNCEMENTS,
  DEMO_CERTIFICATES,
  DEMO_EVENTS,
  DEMO_PROFILE_BY_ROLE,
  DEMO_RESOURCES,
  DEMO_SHOWCASE_PROJECTS,
} from '../data/demoSampleData';

interface DashboardData {
  stats: {
    upcomingEventsCount: number;
    totalEventsCount: number;
    activeProjectsCount: number;
    myTeamsCount: number;
    savedResourcesCount: number;
    unreadNotificationsCount: number;
    pendingRequestsCount: number;
    certificatesCount?: number;
    volunteerAssignmentsCount?: number;
  };
  registeredEvents: CampusEvent[];
  recommendedEvents: CampusEvent[];
  activeProjects: ProjectItem[];
  upcomingDeadlines: ProjectTask[];
  recentNotifications: NotificationItem[];
  announcements: CampusAnnouncement[];
  savedResources: StudyResource[];
  recommendedProjects: ProjectItem[];
}

export function DashboardHome({ navigate }: { navigate: (route: AppRoute) => void }) {
  const { profile, setUnreadNotifications } = useAuth();
  const { isDemoMode, demoRole } = useDemo();
  const activeProfile = isDemoMode ? DEMO_PROFILE_BY_ROLE[demoRole] || DEMO_PROFILE_BY_ROLE.student : profile;
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    if (isDemoMode) {
      setData({
        stats: {
          upcomingEventsCount: 1,
          totalEventsCount: DEMO_EVENTS.length,
          activeProjectsCount: 1,
          myTeamsCount: 1,
          savedResourcesCount: 2,
          unreadNotificationsCount: 1,
          pendingRequestsCount: 0,
          certificatesCount: DEMO_CERTIFICATES.length,
          volunteerAssignmentsCount: 1,
        },
        registeredEvents: [DEMO_EVENTS[0]],
        recommendedEvents: DEMO_EVENTS,
        activeProjects: DEMO_SHOWCASE_PROJECTS,
        upcomingDeadlines: [],
        recentNotifications: [
          {
            id: 901,
            userId: 9999,
            type: 'certificate',
            title: 'Sample Certificate Available (DEMO)',
            message: 'Demo sample credential DEMO-CF-2027-SAMPLE01 is ready to inspect.',
            link: '/certificates',
            isRead: false,
            createdAt: new Date().toISOString(),
          },
        ],
        announcements: DEMO_ANNOUNCEMENTS,
        savedResources: DEMO_RESOURCES,
        recommendedProjects: DEMO_SHOWCASE_PROJECTS,
      });
      setLoading(false);
      return;
    }

    authFetch('/api/dashboard')
      .then(async (res) => {
        if (!res.ok) throw new Error('Unable to load dashboard');
        return res.json();
      })
      .then((json: DashboardData) => {
        if (!active) return;
        setData(json);
        setUnreadNotifications(json.stats.unreadNotificationsCount);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Dashboard failed to load');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [isDemoMode, setUnreadNotifications]);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 rounded-2xl aurora-glass animate-pulse" />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 h-72 rounded-2xl aurora-glass animate-pulse" />
          <div className="h-72 rounded-2xl aurora-glass animate-pulse" />
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="rounded-2xl aurora-glass border border-[#FF7867]/40 p-6 text-sm text-[#FFB4A9]">
        {error || 'Dashboard data unavailable.'}
      </div>
    );
  }

  const completionChecks = [
    Boolean(activeProfile?.fullName?.trim()),
    Boolean(activeProfile?.collegeName?.trim()),
    Boolean(activeProfile?.department?.trim()),
    Boolean(activeProfile?.academicYear?.trim()),
    Boolean(activeProfile?.bio?.trim()),
    Boolean(activeProfile?.skills && activeProfile.skills.length > 0),
    Boolean(activeProfile?.interests && activeProfile.interests.length > 0),
  ];
  const profileCompletionPct = Math.round(
    (completionChecks.filter(Boolean).length / completionChecks.length) * 100,
  );

  const statCards = [
    {
      label: 'Registered Events',
      value: data.stats.upcomingEventsCount,
      sub: `${data.stats.totalEventsCount} published events`,
      icon: Calendar,
      accent: 'text-[#B69CFF]',
      route: '/student/registrations' as AppRoute,
    },
    {
      label: 'Volunteer Shifts',
      value: data.stats.volunteerAssignmentsCount ?? 0,
      sub: 'Assigned event duties',
      icon: HandHeart,
      accent: 'text-[#FF7867]',
      route: '/student/volunteering' as AppRoute,
    },
    {
      label: 'Verified Certificates',
      value: data.stats.certificatesCount ?? 0,
      sub: 'PDF + QR credentials',
      icon: Award,
      accent: 'text-[#FFB477]',
      route: '/student/certificates' as AppRoute,
    },
    {
      label: 'Active Projects',
      value: data.stats.activeProjectsCount,
      sub: `${data.stats.unreadNotificationsCount} unread alerts`,
      icon: FolderKanban,
      accent: 'text-emerald-300',
      route: '/student/projects' as AppRoute,
    },
  ];

  const activityChart = [
    { metric: 'Events', count: data.stats.upcomingEventsCount },
    { metric: 'Volunteers', count: data.stats.volunteerAssignmentsCount ?? 0 },
    { metric: 'Certificates', count: data.stats.certificatesCount ?? 0 },
    { metric: 'Projects', count: data.stats.activeProjectsCount },
    { metric: 'Bookmarks', count: data.stats.savedResourcesCount },
  ];

  return (
    <div className="space-y-6">
      {/* Welcome Banner + Profile Completion */}
      <div className="rounded-2xl aurora-glass-elevated p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
        <div className="space-y-1.5">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#FFB477]">Student Workspace</p>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#F8F3FF] tracking-tight">
            Welcome back, {activeProfile?.fullName || 'Innovator'}
          </h1>
          <p className="text-sm text-[#CBBCE3]">
            {activeProfile?.collegeName || 'CampusForge Community'}
            {activeProfile?.department ? ` · ${activeProfile.department}` : ''}
            {activeProfile?.academicYear ? ` (${activeProfile.academicYear})` : ''}
          </p>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center gap-4">
          <div className="min-w-[220px] rounded-xl bg-[#21152F]/70 border border-[#B69CFF]/20 p-3.5">
            <div className="flex items-center justify-between text-xs mb-1.5">
              <span className="font-semibold text-[#F8F3FF] flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-300" />
                Profile Completion
              </span>
              <span className="font-mono font-bold text-[#B69CFF] tabular-nums">{profileCompletionPct}%</span>
            </div>
            <div className="h-2 rounded-full bg-[#302044] overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#B69CFF] via-[#FF7867] to-[#FFB477] transition-all"
                style={{ width: `${profileCompletionPct}%` }}
              />
            </div>
            {profileCompletionPct < 100 && (
              <button
                type="button"
                onClick={() => navigate('/student/profile')}
                className="mt-2 text-[11px] font-semibold text-[#FFB477] hover:underline"
              >
                Complete profile for better TeamUp matches →
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => navigate('/student/proposals')}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#FF7867] to-[#FFB477] text-[#21152F] text-xs font-semibold whitespace-nowrap self-start sm:self-auto"
          >
            <FileEdit className="w-4 h-4" />
            <span>Propose Campus Event</span>
          </button>
        </div>
      </div>

      {/* Dynamic Statistics */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {statCards.map((card) => {
          const Icon = card.icon;
          return (
            <button
              key={card.label}
              type="button"
              onClick={() => navigate(card.route)}
              className="text-left rounded-2xl aurora-glass hover:border-[#B69CFF]/45 p-5 transition-colors"
            >
              <div className="flex items-center justify-between text-[#CBBCE3]">
                <span className="text-xs font-medium">{card.label}</span>
                <Icon className={`w-4 h-4 ${card.accent}`} />
              </div>
              <div className="mt-2 text-2xl sm:text-3xl font-bold font-mono tabular-nums text-[#F8F3FF]">
                {card.value}
              </div>
              <p className="mt-1 text-xs text-[#CBBCE3] truncate">{card.sub}</p>
            </button>
          );
        })}
      </div>

      {/* Quick Actions */}
      <div className="rounded-2xl aurora-glass p-5">
        <h2 className="text-sm font-bold text-[#F8F3FF] mb-3">Quick Actions</h2>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {[
            { label: 'IdeaForge AI', icon: Lightbulb, route: '/student/ideaforge' as AppRoute },
            { label: 'Explore Events', icon: Compass, route: '/student/events' as AppRoute },
            { label: 'Volunteer Portal', icon: HandHeart, route: '/student/volunteer-opportunities' as AppRoute },
            { label: 'My Certificates', icon: Award, route: '/student/certificates' as AppRoute },
            { label: 'Find Teammates', icon: Users, route: '/student/teamup' as AppRoute },
            { label: 'StudyHub PDFs', icon: BookOpen, route: '/student/studyhub' as AppRoute },
          ].map((action) => {
            const Icon = action.icon;
            return (
              <button
                key={action.label}
                type="button"
                onClick={() => navigate(action.route)}
                className="flex items-center gap-2 px-3.5 py-3 rounded-xl bg-[#21152F]/70 hover:bg-[#49264D]/75 border border-[#B69CFF]/20 hover:border-[#B69CFF]/45 text-xs font-semibold text-[#F8F3FF] transition-colors min-h-[44px]"
              >
                <Icon className="w-4 h-4 text-[#FFB477] shrink-0" />
                <span className="truncate">{action.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Main 2-Column Workspace Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          {/* Engagement Chart */}
          <div className="rounded-2xl aurora-glass p-6">
            <h2 className="text-base font-bold text-[#F8F3FF] mb-4">Your Campus Activity Snapshot</h2>
            <div className="h-52 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={activityChart}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(182,156,255,0.14)" />
                  <XAxis dataKey="metric" tick={{ fontSize: 11, fill: '#CBBCE3' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#CBBCE3' }} allowDecimals={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#21152F',
                      border: '1px solid rgba(182,156,255,0.3)',
                      borderRadius: '12px',
                      color: '#F8F3FF',
                      fontSize: '12px',
                    }}
                    itemStyle={{ color: '#F8F3FF' }}
                    cursor={{ fill: 'rgba(182,156,255,0.08)' }}
                  />
                  <Bar dataKey="count" fill="#B69CFF" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="rounded-2xl aurora-glass p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-base font-bold text-[#F8F3FF]">My Projects & Progress</h2>
              <button
                type="button"
                onClick={() => navigate('/student/projects')}
                className="text-xs font-semibold text-[#B69CFF] hover:text-[#F8F3FF] flex items-center gap-1"
              >
                <span>Manage All</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {data.activeProjects.length === 0 ? (
              <div className="py-8 text-center border border-dashed border-[#B69CFF]/25 rounded-xl px-4">
                <p className="text-sm font-medium text-[#F8F3FF]">No projects in your workspace yet.</p>
                <p className="text-xs text-[#CBBCE3] mt-1">
                  Start with IdeaForge AI to generate a complete blueprint or create a manual project.
                </p>
                <div className="mt-4 flex justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => navigate('/student/ideaforge')}
                    className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#FF7867] to-[#FFB477] text-[#21152F] text-xs font-semibold"
                  >
                    Open IdeaForge AI
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate('/student/projects')}
                    className="px-4 py-2 rounded-xl border border-[#B69CFF]/30 text-xs font-semibold text-[#F8F3FF]"
                  >
                    Create Project
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                {data.activeProjects.map((proj) => (
                  <div key={proj.id} className="pb-4 border-b border-[#B69CFF]/15 last:border-b-0 last:pb-0">
                    <div className="flex items-start justify-between gap-4">
                      <div>
                        <div className="text-xs text-[#CBBCE3]">
                          {proj.category} · {proj.status}
                        </div>
                        <h3 className="text-sm font-semibold text-[#F8F3FF] mt-0.5">{proj.title}</h3>
                      </div>
                      <span className="text-xs font-mono tabular-nums font-semibold text-[#FFB477]">
                        {proj.progress ?? 0}%
                      </span>
                    </div>
                    <div className="mt-2.5 h-2 rounded-full bg-[#21152F] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-[#B69CFF] via-[#FF7867] to-[#FFB477] transition-all"
                        style={{ width: `${proj.progress ?? 0}%` }}
                      />
                    </div>
                    <div className="mt-2 flex items-center justify-between text-xs text-[#CBBCE3] font-mono tabular-nums">
                      <span>
                        {proj.completedTaskCount ?? 0}/{proj.taskCount ?? 0} tasks completed
                      </span>
                      <button
                        type="button"
                        onClick={() => navigate('/student/projects')}
                        className="font-sans font-semibold text-[#B69CFF] hover:text-[#F8F3FF]"
                      >
                        Open Board →
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-2xl aurora-glass p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-base font-bold text-[#F8F3FF]">Campus Opportunities</h2>
              <button
                type="button"
                onClick={() => navigate('/student/events')}
                className="text-xs font-semibold text-[#B69CFF] hover:text-[#F8F3FF] flex items-center gap-1"
              >
                <span>Browse Events</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
            {(data.registeredEvents.length > 0 ? data.registeredEvents : data.recommendedEvents).length === 0 ? (
              <p className="text-xs text-[#CBBCE3]">
                No campus events published yet. Verified organizers can publish events from the Organizer Console.
              </p>
            ) : (
              <div className="divide-y divide-[#B69CFF]/15">
                {(data.registeredEvents.length > 0 ? data.registeredEvents : data.recommendedEvents).map((ev) => (
                  <div key={ev.id} className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <div className="text-xs text-[#CBBCE3]">
                        {ev.category} · {ev.format} · <span className="font-mono tabular-nums">{ev.eventDate}</span>
                      </div>
                      <p className="text-sm font-semibold text-[#F8F3FF] truncate mt-0.5">{ev.title}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => navigate('/student/events')}
                      className="px-3 py-1.5 rounded-lg bg-[#21152F]/75 border border-[#B69CFF]/25 hover:border-[#B69CFF]/50 text-xs font-semibold text-[#F8F3FF] whitespace-nowrap shrink-0"
                    >
                      View Event
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right Col */}
        <div className="space-y-6">
          <div className="rounded-2xl aurora-glass p-6">
            <h2 className="text-base font-bold text-[#F8F3FF] mb-3">Upcoming Task Deadlines</h2>
            {data.upcomingDeadlines.length === 0 ? (
              <p className="text-xs text-[#CBBCE3]">
                No upcoming task deadlines. Add due dates inside My Projects to track milestones here.
              </p>
            ) : (
              <div className="space-y-3">
                {data.upcomingDeadlines.map((t) => (
                  <div key={t.id} className="flex items-start gap-2.5 text-xs">
                    <Clock className="w-4 h-4 text-[#FFB477] shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <p className="font-semibold text-[#F8F3FF] truncate">{t.title}</p>
                      <p className="text-[#CBBCE3] font-mono tabular-nums">
                        Due {t.dueDate} · {t.status}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-2xl aurora-glass p-6">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-base font-bold text-[#F8F3FF]">Recent Alerts</h2>
              <button
                type="button"
                onClick={() => navigate('/student/notifications')}
                className="text-xs font-semibold text-[#B69CFF] hover:text-[#F8F3FF]"
              >
                All Alerts
              </button>
            </div>
            {data.recentNotifications.length === 0 ? (
              <p className="text-xs text-[#CBBCE3]">
                Your activity feed updates when you register for events, get volunteer approvals, or receive certificates.
              </p>
            ) : (
              <div className="space-y-3">
                {data.recentNotifications.map((n) => (
                  <div key={n.id} className="pb-3 border-b border-[#B69CFF]/15 last:border-b-0 last:pb-0">
                    <p className="text-xs font-semibold text-[#F8F3FF]">{n.title}</p>
                    <p className="text-xs text-[#CBBCE3] mt-0.5 line-clamp-2">{n.message}</p>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-2xl aurora-glass-elevated p-5">
            <div className="flex items-center gap-2 text-[#FFB477] text-xs font-bold">
              <Rocket className="w-4 h-4 text-[#FF7867]" />
              <span>Campus Notices</span>
            </div>
            {data.announcements.length === 0 ? (
              <p className="mt-2 text-xs text-[#CBBCE3]">No campus notices posted yet.</p>
            ) : (
              <div className="mt-3 space-y-2.5">
                {data.announcements.slice(0, 2).map((a) => (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => navigate('/student/events')}
                    className="block w-full text-left hover:bg-[#21152F]/40 rounded-lg p-1.5 -mx-1.5 transition-colors"
                  >
                    <p className="text-xs font-semibold text-[#F8F3FF] line-clamp-1">{a.title}</p>
                    <p className="text-[11px] text-[#CBBCE3] line-clamp-2 mt-0.5">{a.summary}</p>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
