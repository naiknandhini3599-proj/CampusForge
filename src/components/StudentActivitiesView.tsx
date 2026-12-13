import { useCallback, useEffect, useState } from 'react';
import { Activity, Award, Calendar, CheckCircle2, Clock, HandHeart, Users } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useDemo } from '../context/DemoContext';
import { authFetch } from '../lib/firebase';
import type { AppRoute, CertificateItem, ClubActivityItem, VolunteerApplicationItem } from '../types';

interface StudentActivitiesData {
  summary: {
    eventsRegistered: number;
    eventsAttended: number;
    activeClubsCount: number;
    clubSessionsAttended: number;
    volunteerHours: number;
    certificatesEarned: number;
  };
  eventParticipation: {
    id: number;
    eventId: number;
    eventTitle: string;
    eventDate: string;
    category: string;
    registrationStatus: string;
    ticketCode: string;
    attendanceStatus: string;
  }[];
  clubParticipation: {
    id: number;
    clubId: number;
    clubName: string;
    clubCategory: string;
    status: string;
    role: string;
    activities: (ClubActivityItem & { attendanceStatus?: string })[];
  }[];
  volunteerParticipation: {
    applications: VolunteerApplicationItem[];
    assignments: {
      id: number;
      assignedRole: string;
      eventTitle: string;
      attendanceStatus: string;
      hoursLogged: number;
    }[];
  };
  certificates: CertificateItem[];
}

export function StudentActivitiesView({ navigate }: { navigate: (route: AppRoute) => void }) {
  const { toast } = useAuth();
  const { isDemoMode } = useDemo();
  const [data, setData] = useState<StudentActivitiesData | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<'events' | 'clubs' | 'volunteering' | 'certificates'>('events');

  const loadActivities = useCallback(async () => {
    setLoading(true);
    try {
      if (isDemoMode) {
        setData({
          summary: {
            eventsRegistered: 0,
            eventsAttended: 0,
            activeClubsCount: 0,
            clubSessionsAttended: 0,
            volunteerHours: 0,
            certificatesEarned: 0,
          },
          eventParticipation: [],
          clubParticipation: [],
          volunteerParticipation: { applications: [], assignments: [] },
          certificates: [],
        });
        return;
      }
      const res = await authFetch('/api/student/activities');
      if (res.ok) {
        setData(await res.json());
      } else {
        toast('Failed to load your participation history.', 'error');
      }
    } catch {
      toast('Network error loading participation history.', 'error');
    } finally {
      setLoading(false);
    }
  }, [isDemoMode, toast]);

  useEffect(() => {
    loadActivities();
  }, [loadActivities]);

  if (loading || !data) {
    return (
      <div className="space-y-4">
        <div className="h-32 rounded-2xl aurora-glass animate-pulse" />
        <div className="h-64 rounded-2xl aurora-glass animate-pulse" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#B69CFF]">Unified Participation Record</p>
          <h1 className="mt-1 text-2xl md:text-3xl font-bold text-[#F8F3FF] tracking-tight">My Activities</h1>
          <p className="mt-1 text-sm text-[#CBBCE3]">
            Complete verified record of your campus events, club sessions, volunteer service, and issued certificates.
          </p>
        </div>
        <button
          type="button"
          onClick={() => navigate('/student/certificates')}
          className="px-4 py-2.5 rounded-xl aurora-glass border border-[#B69CFF]/25 text-xs font-semibold text-[#F8F3FF]"
        >
          Open Certificates Wallet
        </button>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="aurora-glass rounded-2xl p-4">
          <p className="text-[11px] text-[#CBBCE3]">Registered</p>
          <p className="mt-1 text-2xl font-bold text-[#F8F3FF] tabular-nums">{data.summary.eventsRegistered}</p>
        </div>
        <div className="aurora-glass rounded-2xl p-4">
          <p className="text-[11px] text-[#CBBCE3]">Events Attended</p>
          <p className="mt-1 text-2xl font-bold text-emerald-300 tabular-nums">{data.summary.eventsAttended}</p>
        </div>
        <div className="aurora-glass rounded-2xl p-4">
          <p className="text-[11px] text-[#CBBCE3]">Active Clubs</p>
          <p className="mt-1 text-2xl font-bold text-[#B69CFF] tabular-nums">{data.summary.activeClubsCount}</p>
        </div>
        <div className="aurora-glass rounded-2xl p-4">
          <p className="text-[11px] text-[#CBBCE3]">Club Sessions</p>
          <p className="mt-1 text-2xl font-bold text-[#FFB477] tabular-nums">{data.summary.clubSessionsAttended}</p>
        </div>
        <div className="aurora-glass rounded-2xl p-4">
          <p className="text-[11px] text-[#CBBCE3]">Volunteer Hours</p>
          <p className="mt-1 text-2xl font-bold text-[#FF7867] tabular-nums">{data.summary.volunteerHours}h</p>
        </div>
        <div className="aurora-glass rounded-2xl p-4">
          <p className="text-[11px] text-[#CBBCE3]">Certificates</p>
          <p className="mt-1 text-2xl font-bold text-emerald-300 tabular-nums">{data.summary.certificatesEarned}</p>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {(
          [
            { id: 'events', label: `Events (${data.eventParticipation.length})`, icon: Calendar },
            { id: 'clubs', label: `Clubs (${data.clubParticipation.length})`, icon: Users },
            { id: 'volunteering', label: `Volunteering (${data.volunteerParticipation.assignments.length})`, icon: HandHeart },
            { id: 'certificates', label: `Certificates (${data.certificates.length})`, icon: Award },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold transition ${
                tab === item.id
                  ? 'bg-gradient-to-r from-[#B69CFF] via-[#FF7867] to-[#FFB477] text-[#21152F]'
                  : 'aurora-glass text-[#CBBCE3] hover:text-[#F8F3FF]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {item.label}
            </button>
          );
        })}
      </div>

      {tab === 'events' && (
        <div className="space-y-3">
          {data.eventParticipation.length === 0 ? (
            <div className="aurora-glass rounded-2xl p-10 text-center text-sm text-[#CBBCE3]">
              No event registrations yet. Explore campus events to register.
            </div>
          ) : (
            data.eventParticipation.map((ev) => (
              <div key={ev.id} className="aurora-glass rounded-2xl p-5 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold text-[#B69CFF]">{ev.category}</p>
                  <p className="text-base font-bold text-[#F8F3FF]">{ev.eventTitle}</p>
                  <p className="text-xs text-[#CBBCE3]">
                    {ev.eventDate} · Ticket: <span className="font-mono">{ev.ticketCode}</span>
                  </p>
                </div>
                <span
                  className={`px-3 py-1 rounded-lg text-xs font-semibold capitalize ${
                    ev.attendanceStatus === 'present'
                      ? 'bg-emerald-500/20 text-emerald-300'
                      : 'bg-[#21152F]/80 text-[#FFB477]'
                  }`}
                >
                  Attendance: {ev.attendanceStatus}
                </span>
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'clubs' && (
        <div className="space-y-4">
          {data.clubParticipation.length === 0 ? (
            <div className="aurora-glass rounded-2xl p-10 text-center text-sm text-[#CBBCE3]">
              No club memberships or activity records yet.
            </div>
          ) : (
            data.clubParticipation.map((club) => (
              <div key={club.id} className="aurora-glass rounded-2xl p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-base font-bold text-[#F8F3FF]">{club.clubName}</p>
                    <p className="text-xs text-[#CBBCE3]">
                      {club.clubCategory} · Role: {club.role}
                    </p>
                  </div>
                  <span className="px-2.5 py-1 rounded-lg bg-[#21152F]/80 text-xs font-semibold text-emerald-300 capitalize">
                    {club.status}
                  </span>
                </div>
                {club.activities.length > 0 && (
                  <div className="space-y-2 pt-2 border-t border-[#B69CFF]/15">
                    {club.activities.map((act) => (
                      <div key={act.id} className="flex items-center justify-between text-xs text-[#CBBCE3]">
                        <span>
                          {act.title} ({act.activityDate})
                        </span>
                        <span className="text-[#FFB477] capitalize">{act.attendanceStatus || 'unmarked'}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'volunteering' && (
        <div className="space-y-3">
          {data.volunteerParticipation.assignments.length === 0 &&
          data.volunteerParticipation.applications.length === 0 ? (
            <div className="aurora-glass rounded-2xl p-10 text-center text-sm text-[#CBBCE3]">
              No volunteer applications or assignments recorded yet.
            </div>
          ) : (
            <>
              {data.volunteerParticipation.assignments.map((asg) => (
                <div key={asg.id} className="aurora-glass rounded-2xl p-5 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-base font-bold text-[#F8F3FF]">{asg.assignedRole}</p>
                    <p className="text-xs text-[#CBBCE3]">{asg.eventTitle}</p>
                  </div>
                  <div className="text-right text-xs">
                    <p className="text-emerald-300 font-semibold capitalize">{asg.attendanceStatus}</p>
                    <p className="text-[#FFB477] inline-flex items-center gap-1">
                      <Clock className="w-3 h-3" /> {asg.hoursLogged}h
                    </p>
                  </div>
                </div>
              ))}
              {data.volunteerParticipation.applications.map((app) => (
                <div key={app.id} className="aurora-glass rounded-2xl p-4 flex items-center justify-between text-xs">
                  <span className="text-[#F8F3FF]">Application #{app.id}</span>
                  <span className="text-[#B69CFF] capitalize">{app.status.replace('_', ' ')}</span>
                </div>
              ))}
            </>
          )}
        </div>
      )}

      {tab === 'certificates' && (
        <div className="grid md:grid-cols-2 gap-4">
          {data.certificates.length === 0 ? (
            <div className="md:col-span-2 aurora-glass rounded-2xl p-10 text-center text-sm text-[#CBBCE3]">
              No certificates issued yet.
            </div>
          ) : (
            data.certificates.map((cert) => (
              <div key={cert.id} className="aurora-glass rounded-2xl p-5 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-mono text-[#B69CFF]">{cert.certificateCode}</span>
                  <span className="text-emerald-300 inline-flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5" /> {cert.status}
                  </span>
                </div>
                <p className="text-base font-bold text-[#F8F3FF]">{cert.eventTitle}</p>
                <p className="text-xs text-[#CBBCE3]">
                  {cert.certificateType.replace('_', ' ')} · {cert.roleOrAchievement}
                </p>
                <p className="text-[11px] text-[#CBBCE3] inline-flex items-center gap-1">
                  <Activity className="w-3 h-3" /> Issued {cert.issueDate}
                </p>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
