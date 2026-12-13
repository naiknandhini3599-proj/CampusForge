import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Award,
  Calendar,
  CheckCircle2,
  CheckSquare,
  ClipboardCheck,
  ClipboardList,
  Clock,
  Download,
  ExternalLink,
  HandHeart,
  HelpCircle,
  MapPin,
  Megaphone,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useDemo } from '../context/DemoContext';
import { authFetch } from '../lib/firebase';
import type {
  AppRoute,
  CampusAnnouncement,
  CertificateItem,
  VolunteerApplicationItem,
} from '../types';

export type VolunteerWorkspaceSection =
  | 'dashboard'
  | 'assigned-events'
  | 'teams'
  | 'tasks'
  | 'schedules'
  | 'attendance'
  | 'availability'
  | 'club-volunteering'
  | 'applications'
  | 'certificates'
  | 'announcements'
  | 'help';

interface VolunteerTaskRecord {
  id: number;
  assignmentId: number;
  eventId?: number | null;
  title: string;
  instructions: string;
  dueAt: string;
  status: string;
  submissionNote?: string;
}

interface VolunteerAssignmentRecord {
  id: number;
  opportunityId?: number | null;
  eventId?: number | null;
  teamId?: number | null;
  assignedRole: string;
  shiftTime: string;
  locationArea: string;
  status: string;
  eventTitle?: string;
  eventDate?: string;
  teamName?: string;
  tasks: VolunteerTaskRecord[];
  attendance?: {
    id: number;
    hoursLogged: number;
    status: string;
    notes: string;
    verifiedAt?: string;
  } | null;
}

interface DutyScheduleRecord {
  id: number;
  teamId: number;
  title: string;
  shiftDate: string;
  startTime: string;
  endTime: string;
  locationArea: string;
  notes: string;
}

interface VolunteerTeamMembership {
  id: number;
  teamId: number;
  roleInTeam: string;
  status: string;
  team: {
    id: number;
    name: string;
    description: string;
    locationArea: string;
    clubId?: number | null;
    eventId?: number | null;
  } | null;
}

interface VolunteerMyDashboardData {
  applications: (VolunteerApplicationItem & {
    opportunity?: { id: number; title: string; roleName: string; clubId?: number | null } | null;
  })[];
  assignments: VolunteerAssignmentRecord[];
  teams: VolunteerTeamMembership[];
  dutySchedules: DutyScheduleRecord[];
  tasks: VolunteerTaskRecord[];
  totalVerifiedHours: number;
  volunteerCertificates: CertificateItem[];
  announcements: CampusAnnouncement[];
}

export function VolunteerWorkspaceDashboard({
  section,
  navigate,
}: {
  section: VolunteerWorkspaceSection;
  navigate: (route: AppRoute) => void;
}) {
  const { profile, toast, confirm, switchWorkspaceRole } = useAuth();
  const { isDemoMode } = useDemo();
  const [data, setData] = useState<VolunteerMyDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [submissionNotes, setSubmissionNotes] = useState<Record<number, string>>({});
  const [busyTaskId, setBusyTaskId] = useState<number | null>(null);
  const [withdrawingId, setWithdrawingId] = useState<number | null>(null);
  const [downloadingId, setDownloadingId] = useState<number | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      if (isDemoMode) {
        setData({
          applications: [],
          assignments: [],
          teams: [],
          dutySchedules: [],
          tasks: [],
          totalVerifiedHours: 0,
          volunteerCertificates: [],
          announcements: [],
        });
        return;
      }
      const res = await authFetch('/api/volunteers/my-dashboard');
      if (res.ok) {
        setData(await res.json());
      } else {
        const err = await res.json().catch(() => ({}));
        toast(err.error || 'Failed to load Volunteer Workspace.', 'error');
      }
    } catch {
      toast('Network error loading Volunteer Workspace.', 'error');
    } finally {
      setLoading(false);
    }
  }, [isDemoMode, toast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleTaskTransition = async (task: VolunteerTaskRecord, nextStatus: 'In Progress' | 'Submitted') => {
    if (isDemoMode) {
      toast('Demo mode cannot modify live task records.', 'info');
      return;
    }
    setBusyTaskId(task.id);
    try {
      const res = await authFetch(`/api/volunteers/tasks/${task.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: nextStatus,
          submissionNote: submissionNotes[task.id] || task.submissionNote || '',
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast(json.error || 'Failed to update task.', 'error');
        return;
      }
      toast(
        nextStatus === 'In Progress'
          ? 'Duty marked In Progress.'
          : 'Task submitted for Volunteer Leader / Organizer verification.',
        'success',
      );
      await loadData();
    } catch {
      toast('Network error updating task.', 'error');
    } finally {
      setBusyTaskId(null);
    }
  };

  const handleWithdrawApp = async (appId: number) => {
    if (isDemoMode) {
      toast('Demo mode cannot withdraw live applications.', 'info');
      return;
    }
    const ok = await confirm({
      title: 'Withdraw Volunteer Application?',
      message: 'You can withdraw pending/shortlisted applications before final selection.',
      confirmLabel: 'Withdraw',
      destructive: true,
    });
    if (!ok) return;

    setWithdrawingId(appId);
    try {
      const res = await authFetch(`/api/volunteers/applications/${appId}/withdraw`, { method: 'PATCH' });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast(json.error || 'Could not withdraw application.', 'error');
        return;
      }
      toast('Volunteer application withdrawn.', 'success');
      await loadData();
    } catch {
      toast('Network error withdrawing application.', 'error');
    } finally {
      setWithdrawingId(null);
    }
  };

  const handleDownloadCertificate = async (cert: CertificateItem) => {
    if (isDemoMode) {
      toast('Sample certificate downloads are disabled in Demo Mode.', 'info');
      return;
    }
    setDownloadingId(cert.id);
    try {
      const res = await authFetch(`/api/certificates/${cert.id}/download`);
      if (!res.ok) {
        toast('Failed to download certificate PDF.', 'error');
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${cert.certificateCode}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch {
      toast('Network error downloading certificate.', 'error');
    } finally {
      setDownloadingId(null);
    }
  };

  if (loading || !data) {
    return (
      <div className="space-y-4">
        <div className="h-32 rounded-2xl aurora-glass animate-pulse" />
        <div className="grid md:grid-cols-2 gap-4">
          <div className="h-44 rounded-2xl aurora-glass animate-pulse" />
          <div className="h-44 rounded-2xl aurora-glass animate-pulse" />
        </div>
      </div>
    );
  }

  const clubTeams = data.teams.filter((t) => Boolean(t.team?.clubId));
  const clubApps = data.applications.filter((a) => Boolean(a.clubId || a.opportunity?.clubId));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#FFB477]">
            Volunteer Operations Workspace
          </p>
          <h1 className="mt-1 text-2xl md:text-3xl font-bold text-[#F8F3FF] tracking-tight">
            {section === 'dashboard' && 'Volunteer Duty Dashboard'}
            {section === 'assigned-events' && 'Assigned Events & Shifts'}
            {section === 'teams' && 'My Volunteer Teams'}
            {section === 'tasks' && 'My Assigned Tasks'}
            {section === 'schedules' && 'Duty Schedules'}
            {section === 'attendance' && 'Verified Attendance & Hours'}
            {section === 'availability' && 'Availability & Status'}
            {section === 'club-volunteering' && 'Club Volunteering'}
            {section === 'applications' && 'My Volunteer Applications'}
            {section === 'certificates' && 'Volunteer Certificates'}
            {section === 'announcements' && 'Team Briefings & Notices'}
            {section === 'help' && 'Volunteer Guidelines'}
          </h1>
          <p className="mt-1 text-sm text-[#CBBCE3]">
            Manage your assigned duties, squad shifts, verified service hours, and volunteer credentials.
          </p>
        </div>
        <button
          type="button"
          onClick={async () => {
            if (!isDemoMode) await switchWorkspaceRole('student');
            navigate('/student/volunteer-opportunities');
          }}
          className="px-4 py-2.5 rounded-xl aurora-glass border border-[#B69CFF]/25 text-xs font-semibold text-[#F8F3FF] hover:border-[#B69CFF]/50"
        >
          Browse Volunteer Roles
        </button>
      </div>

      {section === 'dashboard' && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="aurora-glass rounded-2xl p-5 border border-[#B69CFF]/20">
              <p className="text-xs text-[#CBBCE3]">Active Assignments</p>
              <p className="mt-2 text-3xl font-bold text-[#F8F3FF] tabular-nums">{data.assignments.length}</p>
            </div>
            <div className="aurora-glass rounded-2xl p-5 border border-[#B69CFF]/20">
              <p className="text-xs text-[#CBBCE3]">Assigned Tasks</p>
              <p className="mt-2 text-3xl font-bold text-[#B69CFF] tabular-nums">{data.tasks.length}</p>
            </div>
            <div className="aurora-glass rounded-2xl p-5 border border-[#B69CFF]/20">
              <p className="text-xs text-[#CBBCE3]">Verified Service Hours</p>
              <p className="mt-2 text-3xl font-bold text-emerald-300 tabular-nums">{data.totalVerifiedHours}h</p>
            </div>
            <div className="aurora-glass rounded-2xl p-5 border border-[#B69CFF]/20">
              <p className="text-xs text-[#CBBCE3]">Volunteer Certificates</p>
              <p className="mt-2 text-3xl font-bold text-[#FFB477] tabular-nums">{data.volunteerCertificates.length}</p>
            </div>
          </div>

          <div className="grid lg:grid-cols-2 gap-6">
            <div className="aurora-glass rounded-2xl p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-[#F8F3FF]">Upcoming Duty Schedules</h2>
                <button
                  type="button"
                  onClick={() => navigate('/volunteer/schedules')}
                  className="text-xs font-semibold text-[#B69CFF]"
                >
                  Full Schedule
                </button>
              </div>
              {data.dutySchedules.length === 0 ? (
                <p className="text-sm text-[#CBBCE3]">No shifts scheduled by your Volunteer Leader yet.</p>
              ) : (
                <div className="space-y-3">
                  {data.dutySchedules.slice(0, 4).map((sch) => (
                    <div key={sch.id} className="p-4 rounded-xl bg-[#21152F]/60 border border-[#B69CFF]/15 space-y-1">
                      <p className="text-sm font-bold text-[#F8F3FF]">{sch.title}</p>
                      <p className="text-xs text-[#CBBCE3]">
                        {sch.shiftDate} · {sch.startTime} - {sch.endTime} · {sch.locationArea || 'Campus'}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="aurora-glass rounded-2xl p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-[#F8F3FF]">Current Duties</h2>
                <button
                  type="button"
                  onClick={() => navigate('/volunteer/tasks')}
                  className="text-xs font-semibold text-[#B69CFF]"
                >
                  Open Tasks
                </button>
              </div>
              {data.tasks.length === 0 ? (
                <p className="text-sm text-[#CBBCE3]">No tasks assigned yet.</p>
              ) : (
                <div className="space-y-3">
                  {data.tasks.slice(0, 4).map((t) => (
                    <div key={t.id} className="p-4 rounded-xl bg-[#21152F]/60 border border-[#B69CFF]/15 flex items-center justify-between gap-3">
                      <div>
                        <p className="text-sm font-bold text-[#F8F3FF]">{t.title}</p>
                        <p className="text-xs text-[#CBBCE3]">{t.dueAt ? `Due ${t.dueAt}` : 'Active shift duty'}</p>
                      </div>
                      <span className="px-2.5 py-1 rounded-lg bg-[#302044] text-xs font-semibold text-[#FFB477]">
                        {t.status}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </>
      )}

      {section === 'assigned-events' && (
        <div className="grid md:grid-cols-2 gap-5">
          {data.assignments.length === 0 ? (
            <div className="md:col-span-2 aurora-glass rounded-2xl p-12 text-center space-y-2">
              <Calendar className="w-10 h-10 text-[#B69CFF]/60 mx-auto" />
              <h3 className="text-base font-bold text-[#F8F3FF]">No Event Assignments Yet</h3>
              <p className="text-sm text-[#CBBCE3]">Once selected as a volunteer, your assigned events and squads appear here.</p>
            </div>
          ) : (
            data.assignments.map((asg) => (
              <div key={asg.id} className="aurora-glass rounded-2xl p-6 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#FFB477]">{asg.assignedRole}</span>
                  <span className="px-2.5 py-0.5 rounded-lg bg-emerald-500/15 text-emerald-300 text-xs font-semibold capitalize">
                    {asg.status}
                  </span>
                </div>
                <h3 className="text-lg font-bold text-[#F8F3FF]">{asg.eventTitle || 'Campus Operations'}</h3>
                <div className="text-xs text-[#CBBCE3] space-y-1">
                  {asg.teamName && <p>Team: {asg.teamName}</p>}
                  {asg.eventDate && <p>Date: {asg.eventDate}</p>}
                  {asg.shiftTime && <p>Shift: {asg.shiftTime}</p>}
                  {asg.locationArea && <p>Zone: {asg.locationArea}</p>}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {section === 'teams' && (
        <div className="grid md:grid-cols-2 gap-5">
          {data.teams.length === 0 ? (
            <div className="md:col-span-2 aurora-glass rounded-2xl p-12 text-center space-y-2">
              <Users className="w-10 h-10 text-[#B69CFF]/60 mx-auto" />
              <h3 className="text-base font-bold text-[#F8F3FF]">Not Placed in a Squad Yet</h3>
              <p className="text-sm text-[#CBBCE3]">Organizers and Faculty place selected volunteers into operational teams.</p>
            </div>
          ) : (
            data.teams.map((tm) => (
              <div key={tm.id} className="aurora-glass rounded-2xl p-6 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#B69CFF]">{tm.roleInTeam}</span>
                  <span className="text-xs text-emerald-300 capitalize">{tm.status}</span>
                </div>
                <h3 className="text-lg font-bold text-[#F8F3FF]">{tm.team?.name || `Team #${tm.teamId}`}</h3>
                <p className="text-xs text-[#CBBCE3]">{tm.team?.description || 'Operational volunteer team'}</p>
                {tm.team?.locationArea && (
                  <p className="text-xs text-[#FFB477] inline-flex items-center gap-1 pt-1">
                    <MapPin className="w-3.5 h-3.5" /> {tm.team.locationArea}
                  </p>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {section === 'tasks' && (
        <div className="space-y-4">
          {data.tasks.length === 0 ? (
            <div className="aurora-glass rounded-2xl p-12 text-center space-y-2">
              <CheckSquare className="w-10 h-10 text-[#B69CFF]/60 mx-auto" />
              <h3 className="text-base font-bold text-[#F8F3FF]">No Tasks Assigned</h3>
              <p className="text-sm text-[#CBBCE3]">Tasks delegated by your Volunteer Leader or Event Organizer appear here.</p>
            </div>
          ) : (
            data.tasks.map((task) => (
              <div key={task.id} className="aurora-glass rounded-2xl p-6 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h3 className="text-base font-bold text-[#F8F3FF]">{task.title}</h3>
                    {task.instructions && <p className="mt-1 text-xs text-[#CBBCE3]">{task.instructions}</p>}
                  </div>
                  <span className="px-3 py-1 rounded-lg bg-[#21152F]/80 text-xs font-semibold text-[#FFB477]">
                    {task.status}
                  </span>
                </div>

                {['Assigned', 'In Progress'].includes(task.status) && (
                  <div className="space-y-3 pt-3 border-t border-[#B69CFF]/15">
                    <input
                      type="text"
                      value={submissionNotes[task.id] ?? task.submissionNote ?? ''}
                      onChange={(e) => setSubmissionNotes((prev) => ({ ...prev, [task.id]: e.target.value }))}
                      placeholder="Optional completion note or handoff summary..."
                      className="w-full rounded-xl bg-[#21152F]/80 border border-[#B69CFF]/25 px-3.5 py-2 text-xs text-[#F8F3FF] placeholder-[#CBBCE3]/50"
                    />
                    <div className="flex flex-wrap gap-2">
                      {task.status === 'Assigned' && (
                        <button
                          type="button"
                          disabled={busyTaskId === task.id}
                          onClick={() => handleTaskTransition(task, 'In Progress')}
                          className="px-3.5 py-2 rounded-xl border border-[#B69CFF]/30 text-xs font-semibold text-[#B69CFF] hover:bg-[#B69CFF]/10"
                        >
                          Start Duty
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={busyTaskId === task.id}
                        onClick={() => handleTaskTransition(task, 'Submitted')}
                        className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#B69CFF] to-[#FFB477] text-[#21152F] text-xs font-bold"
                      >
                        Submit for Verification
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {section === 'schedules' && (
        <div className="grid md:grid-cols-2 gap-4">
          {data.dutySchedules.length === 0 ? (
            <div className="md:col-span-2 aurora-glass rounded-2xl p-12 text-center space-y-2">
              <Clock className="w-10 h-10 text-[#B69CFF]/60 mx-auto" />
              <h3 className="text-base font-bold text-[#F8F3FF]">No Shifts Published</h3>
              <p className="text-sm text-[#CBBCE3]">Duty schedules assigned by your Volunteer Leader appear here.</p>
            </div>
          ) : (
            data.dutySchedules.map((sch) => (
              <div key={sch.id} className="aurora-glass rounded-2xl p-5 space-y-2">
                <h3 className="text-base font-bold text-[#F8F3FF]">{sch.title}</h3>
                <p className="text-xs text-[#FFB477]">
                  {sch.shiftDate} · {sch.startTime} – {sch.endTime}
                </p>
                <p className="text-xs text-[#CBBCE3]">Zone: {sch.locationArea || 'Main Venue'}</p>
                {sch.notes && <p className="text-xs text-[#CBBCE3] pt-1">{sch.notes}</p>}
              </div>
            ))
          )}
        </div>
      )}

      {section === 'attendance' && (
        <div className="space-y-4">
          <div className="aurora-glass rounded-2xl p-5 border border-[#B69CFF]/25 flex items-start gap-3">
            <ShieldCheck className="w-5 h-5 text-[#B69CFF] shrink-0 mt-0.5" />
            <div className="text-xs text-[#CBBCE3] leading-relaxed">
              <span className="font-semibold text-[#F8F3FF]">Verified Integrity Policy:</span> Volunteer attendance and service hours are strictly verified by your assigned Volunteer Leader, Event Organizer, or College Admin. Volunteers cannot self-verify hours.
            </div>
          </div>
          {data.assignments.length === 0 ? (
            <div className="aurora-glass rounded-2xl p-12 text-center text-sm text-[#CBBCE3]">
              No volunteer assignments recorded yet.
            </div>
          ) : (
            <div className="grid md:grid-cols-2 gap-4">
              {data.assignments.map((asg) => (
                <div key={asg.id} className="aurora-glass rounded-2xl p-5 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-bold text-[#F8F3FF]">{asg.eventTitle || asg.assignedRole}</span>
                    <span
                      className={`px-2.5 py-1 rounded-lg text-xs font-semibold capitalize ${
                        ['present', 'verified'].includes(asg.attendance?.status || '')
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : 'bg-[#21152F]/80 text-[#CBBCE3]'
                      }`}
                    >
                      {asg.attendance?.status || 'Pending Verification'}
                    </span>
                  </div>
                  <p className="text-xs text-[#FFB477] font-semibold">
                    Logged Hours: {asg.attendance?.hoursLogged ?? 0}h
                  </p>
                  {asg.attendance?.notes && <p className="text-xs text-[#CBBCE3]">{asg.attendance.notes}</p>}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {section === 'availability' && (
        <div className="aurora-glass rounded-2xl p-6 space-y-4 max-w-2xl">
          <div className="flex items-center gap-2 text-[#B69CFF]">
            <Activity className="w-5 h-5" />
            <h2 className="text-lg font-bold text-[#F8F3FF]">Volunteer Readiness & Availability</h2>
          </div>
          <p className="text-sm text-[#CBBCE3]">
            Your latest availability and skill notes submitted with your applications are visible to Event Organizers, Club Coordinators, and Volunteer Leaders.
          </p>
          <div className="space-y-2 text-xs">
            <p className="text-[#F8F3FF]">
              <span className="text-[#CBBCE3]">Account Status:</span> {profile?.accountStatus || 'active'}
            </p>
            <p className="text-[#F8F3FF]">
              <span className="text-[#CBBCE3]">Department & Year:</span> {profile?.department || 'Not specified'} ·{' '}
              {profile?.academicYear || ''}
            </p>
            <p className="text-[#F8F3FF]">
              <span className="text-[#CBBCE3]">Skills:</span>{' '}
              {profile?.skills?.length ? profile.skills.join(', ') : 'Update skills in Profile'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigate('/volunteer/profile')}
            className="px-4 py-2 rounded-xl bg-[#302044] border border-[#B69CFF]/30 text-xs font-semibold text-[#F8F3FF] hover:bg-[#49264D]"
          >
            Update Skills in Profile
          </button>
        </div>
      )}

      {section === 'club-volunteering' && (
        <div className="space-y-4">
          {clubTeams.length === 0 && clubApps.length === 0 ? (
            <div className="aurora-glass rounded-2xl p-12 text-center space-y-2">
              <HandHeart className="w-10 h-10 text-[#B69CFF]/60 mx-auto" />
              <h3 className="text-base font-bold text-[#F8F3FF]">No Club Volunteering Records Yet</h3>
              <p className="text-sm text-[#CBBCE3]">
                Volunteer opportunities hosted by campus clubs appear here once you apply or join a club squad.
              </p>
            </div>
          ) : (
            <div className="grid md:grid-cols-2 gap-4">
              {clubTeams.map((tm) => (
                <div key={tm.id} className="aurora-glass rounded-2xl p-5 space-y-2">
                  <span className="text-xs font-semibold text-[#FFB477]">Club Volunteer Squad</span>
                  <h3 className="text-base font-bold text-[#F8F3FF]">{tm.team?.name}</h3>
                  <p className="text-xs text-[#CBBCE3]">Role: {tm.roleInTeam}</p>
                </div>
              ))}
              {clubApps.map((app) => (
                <div key={app.id} className="aurora-glass rounded-2xl p-5 space-y-2">
                  <span className="text-xs font-semibold text-[#B69CFF] capitalize">{app.status.replace('_', ' ')}</span>
                  <h3 className="text-base font-bold text-[#F8F3FF]">
                    {app.opportunity?.title || app.opportunityTitle || 'Club Volunteer Drive'}
                  </h3>
                  <p className="text-xs text-[#CBBCE3]">{app.availability}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {section === 'applications' && (
        <div className="space-y-4">
          {data.applications.length === 0 ? (
            <div className="aurora-glass rounded-2xl p-12 text-center space-y-2">
              <ClipboardList className="w-10 h-10 text-[#B69CFF]/60 mx-auto" />
              <h3 className="text-base font-bold text-[#F8F3FF]">No Volunteer Applications</h3>
              <p className="text-sm text-[#CBBCE3]">Apply to open roles to see your review timeline here.</p>
            </div>
          ) : (
            data.applications.map((app) => (
              <div key={app.id} className="aurora-glass rounded-2xl p-6 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-base font-bold text-[#F8F3FF]">
                      {app.opportunity?.roleName || app.roleName || 'Volunteer Role'}
                    </h3>
                    <p className="text-xs text-[#CBBCE3]">{app.opportunity?.title || app.eventTitle}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="px-3 py-1 rounded-lg bg-[#21152F]/80 text-xs font-semibold text-[#FFB477] capitalize">
                      {app.status.replace('_', ' ')}
                    </span>
                    {!['selected', 'approved', 'withdrawn', 'rejected'].includes(app.status) && (
                      <button
                        type="button"
                        disabled={withdrawingId === app.id}
                        onClick={() => handleWithdrawApp(app.id)}
                        className="px-3 py-1 rounded-lg border border-[#FF7867]/35 text-xs font-semibold text-[#FF7867] hover:bg-[#FF7867]/15"
                      >
                        {withdrawingId === app.id ? 'Withdrawing...' : 'Withdraw'}
                      </button>
                    )}
                  </div>
                </div>
                {app.reviewNotes && (
                  <p className="text-xs text-[#CBBCE3] bg-[#21152F]/50 rounded-xl p-3">
                    Reviewer note: {app.reviewNotes}
                  </p>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {section === 'certificates' && (
        <div className="grid md:grid-cols-2 gap-5">
          {data.volunteerCertificates.length === 0 ? (
            <div className="md:col-span-2 aurora-glass rounded-2xl p-12 text-center space-y-2">
              <Award className="w-10 h-10 text-[#B69CFF]/60 mx-auto" />
              <h3 className="text-base font-bold text-[#F8F3FF]">No Volunteer Certificates Issued Yet</h3>
              <p className="text-sm text-[#CBBCE3]">
                Verified volunteer attendance unlocks official Volunteer & Leadership PDF certificates.
              </p>
            </div>
          ) : (
            data.volunteerCertificates.map((cert) => (
              <div key={cert.id} className="aurora-glass rounded-2xl p-6 space-y-4">
                <div>
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs text-[#B69CFF]">{cert.certificateCode}</span>
                    <span className="text-xs font-semibold text-emerald-300">{cert.status}</span>
                  </div>
                  <h3 className="mt-2 text-lg font-bold text-[#F8F3FF]">{cert.eventTitle}</h3>
                  <p className="text-xs text-[#CBBCE3]">{cert.roleOrAchievement}</p>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={downloadingId === cert.id}
                    onClick={() => handleDownloadCertificate(cert)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-[#B69CFF] to-[#FFB477] text-[#21152F] text-xs font-bold"
                  >
                    <Download className="w-3.5 h-3.5" /> Download PDF
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      window.history.pushState({}, '', `/verify?code=${encodeURIComponent(cert.certificateCode)}`);
                      navigate('/verify');
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#B69CFF]/25 text-xs font-semibold text-[#B69CFF]"
                  >
                    <ExternalLink className="w-3.5 h-3.5" /> Verify
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {section === 'announcements' && (
        <div className="space-y-4">
          {data.announcements.length === 0 ? (
            <div className="aurora-glass rounded-2xl p-12 text-center space-y-2">
              <Megaphone className="w-10 h-10 text-[#B69CFF]/60 mx-auto" />
              <h3 className="text-base font-bold text-[#F8F3FF]">No Team Announcements</h3>
              <p className="text-sm text-[#CBBCE3]">Operational updates for your campus appear here.</p>
            </div>
          ) : (
            data.announcements.map((ann) => (
              <div key={ann.id} className="aurora-glass rounded-2xl p-6 space-y-2">
                <div className="flex items-center justify-between text-xs text-[#CBBCE3]">
                  <span className="font-semibold text-[#FFB477]">{ann.category}</span>
                  <span>{new Date(ann.createdAt).toLocaleDateString()}</span>
                </div>
                <h3 className="text-base font-bold text-[#F8F3FF]">{ann.title}</h3>
                <p className="text-sm text-[#CBBCE3]">{ann.content || ann.summary}</p>
              </div>
            ))
          )}
        </div>
      )}

      {section === 'help' && (
        <div className="aurora-glass rounded-2xl p-6 space-y-4 max-w-3xl">
          <div className="flex items-center gap-2 text-[#FFB477]">
            <HelpCircle className="w-5 h-5" />
            <h2 className="text-lg font-bold text-[#F8F3FF]">CampusForge Volunteer Protocol</h2>
          </div>
          <ul className="space-y-3 text-sm text-[#CBBCE3] list-disc pl-5">
            <li>Report to your assigned venue zone 15 minutes before the shift start time.</li>
            <li>Move assigned tasks from Assigned &rarr; In Progress &rarr; Submitted with a brief completion note.</li>
            <li>Your Volunteer Leader or Event Organizer verifies your attendance and logged hours on-site.</li>
            <li>Verified service hours automatically qualify you for QR-verifiable PDF certificates.</li>
          </ul>
          <div className="flex items-center gap-2 text-xs text-emerald-300 pt-2">
            <CheckCircle2 className="w-4 h-4" /> Single-Account Architecture: switch seamlessly between Student and Volunteer workspaces anytime.
          </div>
        </div>
      )}
    </div>
  );
}
