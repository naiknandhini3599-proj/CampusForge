import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  CheckSquare,
  ClipboardCheck,
  ClipboardList,
  Clock,
  FileSpreadsheet,
  Flag,
  HelpCircle,
  Megaphone,
  Plus,
  ShieldAlert,
  UserCheck,
  Users,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useDemo } from '../context/DemoContext';
import { authFetch } from '../lib/firebase';
import type { AppRoute, CampusAnnouncement } from '../types';

export type VolunteerLeaderSection =
  | 'dashboard'
  | 'team'
  | 'members'
  | 'tasks'
  | 'schedules'
  | 'checklists'
  | 'attendance'
  | 'issues'
  | 'reports'
  | 'announcements'
  | 'help';

interface LeaderTeam {
  id: number;
  name: string;
  description: string;
  locationArea: string;
  maxMembers: number;
  eventTitle?: string;
  memberCount?: number;
}

interface LeaderMember {
  id: number;
  teamId: number;
  userId: number;
  roleInTeam: string;
  fullName: string;
  email: string;
  department: string;
  assignmentId: number | null;
  attendanceStatus: string;
  hoursLogged: number;
  isSelf: boolean;
}

interface LeaderTask {
  id: number;
  assignmentId: number;
  userId: number;
  assigneeName: string;
  title: string;
  instructions: string;
  dueAt: string;
  status: string;
}

interface LeaderSchedule {
  id: number;
  teamId: number;
  title: string;
  shiftDate: string;
  startTime: string;
  endTime: string;
  locationArea: string;
  assigneeName: string;
  notes: string;
}

interface LeaderChecklist {
  id: number;
  teamId: number;
  title: string;
  description: string;
  isCompleted: boolean;
}

interface LeaderIssue {
  id: number;
  teamId: number;
  title: string;
  severity: 'low' | 'medium' | 'high' | 'critical';
  description: string;
  status: 'open' | 'in_review' | 'resolved';
  reporterName: string;
  resolutionNotes?: string;
}

interface LeaderOverview {
  teams: LeaderTeam[];
  members: LeaderMember[];
  tasks: LeaderTask[];
  schedules: LeaderSchedule[];
  checklists: LeaderChecklist[];
  issues: LeaderIssue[];
  announcements: CampusAnnouncement[];
}

export function VolunteerLeaderDashboard({
  section,
  navigate,
}: {
  section: VolunteerLeaderSection;
  navigate: (route: AppRoute) => void;
}) {
  const { toast } = useAuth();
  const { isDemoMode } = useDemo();
  const [data, setData] = useState<LeaderOverview | null>(null);
  const [loading, setLoading] = useState(true);

  const [taskForm, setTaskForm] = useState({ teamId: '', userId: '', title: '', instructions: '', dueAt: '' });
  const [scheduleForm, setScheduleForm] = useState({
    teamId: '',
    title: '',
    shiftDate: '',
    startTime: '',
    endTime: '',
    locationArea: '',
    assignedUserId: '',
    notes: '',
  });
  const [checklistForm, setChecklistForm] = useState({ teamId: '', title: '', description: '' });
  const [issueForm, setIssueForm] = useState({ teamId: '', title: '', severity: 'medium', description: '' });
  const [hoursByUser, setHoursByUser] = useState<Record<number, string>>({});
  const [verifyingKey, setVerifyingKey] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      if (isDemoMode) {
        setData({
          teams: [],
          members: [],
          tasks: [],
          schedules: [],
          checklists: [],
          issues: [],
          announcements: [],
        });
        return;
      }
      const res = await authFetch('/api/volunteer-leader/overview');
      if (res.ok) {
        const json: LeaderOverview = await res.json();
        setData(json);
        if (json.teams.length > 0) {
          const defaultTeam = String(json.teams[0].id);
          setTaskForm((prev) => ({ ...prev, teamId: prev.teamId || defaultTeam }));
          setScheduleForm((prev) => ({ ...prev, teamId: prev.teamId || defaultTeam }));
          setChecklistForm((prev) => ({ ...prev, teamId: prev.teamId || defaultTeam }));
          setIssueForm((prev) => ({ ...prev, teamId: prev.teamId || defaultTeam }));
        }
      } else {
        const err = await res.json().catch(() => ({}));
        toast(err.error || 'Failed to load Volunteer Leader workspace.', 'error');
      }
    } catch {
      toast('Network error loading Volunteer Leader workspace.', 'error');
    } finally {
      setLoading(false);
    }
  }, [isDemoMode, toast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleAssignTask = async (e: FormEvent) => {
    e.preventDefault();
    if (isDemoMode) return;
    const member = data?.members.find((m) => String(m.userId) === taskForm.userId && String(m.teamId) === taskForm.teamId);
    const res = await authFetch('/api/volunteer-leader/tasks', {
      method: 'POST',
      body: JSON.stringify({
        teamId: Number(taskForm.teamId),
        userId: Number(taskForm.userId),
        assignmentId: member?.assignmentId || undefined,
        title: taskForm.title,
        instructions: taskForm.instructions,
        dueAt: taskForm.dueAt,
      }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      toast(json.error || 'Failed to assign task.', 'error');
      return;
    }
    toast('Team task delegated.', 'success');
    setTaskForm((prev) => ({ ...prev, title: '', instructions: '', dueAt: '' }));
    await loadData();
  };

  const handleCreateSchedule = async (e: FormEvent) => {
    e.preventDefault();
    if (isDemoMode) return;
    const res = await authFetch('/api/volunteer-leader/schedules', {
      method: 'POST',
      body: JSON.stringify({
        teamId: Number(scheduleForm.teamId),
        title: scheduleForm.title,
        shiftDate: scheduleForm.shiftDate,
        startTime: scheduleForm.startTime,
        endTime: scheduleForm.endTime,
        locationArea: scheduleForm.locationArea,
        assignedUserId: scheduleForm.assignedUserId ? Number(scheduleForm.assignedUserId) : undefined,
        notes: scheduleForm.notes,
      }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      toast(json.error || 'Failed to create duty shift.', 'error');
      return;
    }
    toast('Shift schedule created.', 'success');
    setScheduleForm((prev) => ({ ...prev, title: '', shiftDate: '', startTime: '', endTime: '', notes: '' }));
    await loadData();
  };

  const handleAddChecklist = async (e: FormEvent) => {
    e.preventDefault();
    if (isDemoMode) return;
    const res = await authFetch('/api/volunteer-leader/checklists', {
      method: 'POST',
      body: JSON.stringify({
        teamId: Number(checklistForm.teamId),
        title: checklistForm.title,
        description: checklistForm.description,
      }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      toast(json.error || 'Failed to add checklist item.', 'error');
      return;
    }
    toast('Checklist item added.', 'success');
    setChecklistForm((prev) => ({ ...prev, title: '', description: '' }));
    await loadData();
  };

  const handleToggleChecklist = async (item: LeaderChecklist) => {
    if (isDemoMode) return;
    const res = await authFetch(`/api/volunteer-leader/checklists/${item.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ isCompleted: !item.isCompleted }),
    });
    if (res.ok) {
      await loadData();
    } else {
      toast('Failed to update checklist item.', 'error');
    }
  };

  const handleCreateIssue = async (e: FormEvent) => {
    e.preventDefault();
    if (isDemoMode) return;
    const res = await authFetch('/api/volunteer-leader/issues', {
      method: 'POST',
      body: JSON.stringify({
        teamId: Number(issueForm.teamId),
        title: issueForm.title,
        severity: issueForm.severity,
        description: issueForm.description,
      }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      toast(json.error || 'Failed to submit issue report.', 'error');
      return;
    }
    toast('Issue escalation logged.', 'success');
    setIssueForm((prev) => ({ ...prev, title: '', description: '' }));
    await loadData();
  };

  const handleIssueStatus = async (issueId: number, status: 'in_review' | 'resolved') => {
    if (isDemoMode) return;
    const res = await authFetch(`/api/volunteer-leader/issues/${issueId}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    if (res.ok) {
      toast(`Issue marked ${status.replace('_', ' ')}.`, 'success');
      await loadData();
    }
  };

  const handleMarkAttendance = async (member: LeaderMember, status: 'verified' | 'present' | 'absent') => {
    if (isDemoMode) return;
    if (member.isSelf) {
      toast('Volunteer Leaders cannot verify their own attendance or shift hours.', 'error');
      return;
    }
    const key = `${member.teamId}-${member.userId}`;
    setVerifyingKey(key);
    try {
      const hours = Number(hoursByUser[member.userId] ?? member.hoursLogged ?? 4) || 4;
      const res = await authFetch('/api/volunteer-leader/attendance', {
        method: 'POST',
        body: JSON.stringify({
          teamId: member.teamId,
          userId: member.userId,
          assignmentId: member.assignmentId || undefined,
          status,
          hoursLogged: status === 'absent' ? 0 : hours,
          reason: `Verified in Volunteer Leader Console`,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast(json.error || 'Failed to verify team attendance.', 'error');
        return;
      }
      toast(`${member.fullName} marked ${status}.`, 'success');
      await loadData();
    } catch {
      toast('Network error verifying attendance.', 'error');
    } finally {
      setVerifyingKey(null);
    }
  };

  if (loading || !data) {
    return (
      <div className="space-y-4">
        <div className="h-32 rounded-2xl aurora-glass animate-pulse" />
        <div className="grid md:grid-cols-2 gap-4">
          <div className="h-48 rounded-2xl aurora-glass animate-pulse" />
          <div className="h-48 rounded-2xl aurora-glass animate-pulse" />
        </div>
      </div>
    );
  }

  const verifiedCount = data.members.filter((m) => ['verified', 'present'].includes(m.attendanceStatus)).length;
  const completedChecklists = data.checklists.filter((c) => c.isCompleted).length;
  const openIssues = data.issues.filter((i) => i.status !== 'resolved').length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#FF7867]">
            Volunteer Leader Console
          </p>
          <h1 className="mt-1 text-2xl md:text-3xl font-bold text-[#F8F3FF] tracking-tight">
            {section === 'dashboard' && 'Squad Operations Overview'}
            {section === 'team' && 'Assigned Volunteer Teams'}
            {section === 'members' && 'Team Roster & Roles'}
            {section === 'tasks' && 'Task Delegation'}
            {section === 'schedules' && 'Shift Schedules'}
            {section === 'checklists' && 'Operation Checklists'}
            {section === 'attendance' && 'Team Attendance Verification'}
            {section === 'issues' && 'Issue Escalations'}
            {section === 'reports' && 'Shift & Team Summary'}
            {section === 'announcements' && 'Team Briefings'}
            {section === 'help' && 'Leadership Protocol'}
          </h1>
          <p className="mt-1 text-sm text-[#CBBCE3]">
            Coordinate squad duties, shift rosters, operational checklists, and verified member attendance.
          </p>
        </div>
        <button
          type="button"
          onClick={() => navigate('/volunteer-leader/attendance')}
          className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#B69CFF] via-[#FF7867] to-[#FFB477] text-[#21152F] text-xs font-bold shadow-lg"
        >
          Verify Squad Attendance
        </button>
      </div>

      {section === 'dashboard' && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="aurora-glass rounded-2xl p-5 border border-[#B69CFF]/20">
              <p className="text-xs text-[#CBBCE3]">Assigned Squads</p>
              <p className="mt-2 text-3xl font-bold text-[#F8F3FF] tabular-nums">{data.teams.length}</p>
            </div>
            <div className="aurora-glass rounded-2xl p-5 border border-[#B69CFF]/20">
              <p className="text-xs text-[#CBBCE3]">Squad Members</p>
              <p className="mt-2 text-3xl font-bold text-[#B69CFF] tabular-nums">{data.members.length}</p>
            </div>
            <div className="aurora-glass rounded-2xl p-5 border border-[#B69CFF]/20">
              <p className="text-xs text-[#CBBCE3]">Checklists Done</p>
              <p className="mt-2 text-3xl font-bold text-emerald-300 tabular-nums">
                {completedChecklists}/{data.checklists.length}
              </p>
            </div>
            <div className="aurora-glass rounded-2xl p-5 border border-[#B69CFF]/20">
              <p className="text-xs text-[#CBBCE3]">Open Escalations</p>
              <p className="mt-2 text-3xl font-bold text-[#FF7867] tabular-nums">{openIssues}</p>
            </div>
          </div>

          <div className="grid lg:grid-cols-2 gap-6">
            <div className="aurora-glass rounded-2xl p-6 space-y-3">
              <h2 className="text-base font-bold text-[#F8F3FF]">My Led Squads</h2>
              {data.teams.length === 0 ? (
                <p className="text-sm text-[#CBBCE3]">You are not currently assigned to lead any volunteer teams.</p>
              ) : (
                data.teams.map((t) => (
                  <div key={t.id} className="p-4 rounded-xl bg-[#21152F]/60 border border-[#B69CFF]/15 space-y-1">
                    <div className="flex items-center justify-between">
                      <p className="text-sm font-bold text-[#F8F3FF]">{t.name}</p>
                      <span className="text-xs text-[#FFB477]">{t.memberCount || 0} members</span>
                    </div>
                    <p className="text-xs text-[#CBBCE3]">
                      {t.eventTitle || 'Campus Operations'} · {t.locationArea || 'Main Campus'}
                    </p>
                  </div>
                ))
              )}
            </div>

            <div className="aurora-glass rounded-2xl p-6 space-y-3">
              <h2 className="text-base font-bold text-[#F8F3FF]">Active Tasks & Checklists</h2>
              <p className="text-xs text-[#CBBCE3]">
                {data.tasks.length} delegated tasks · {verifiedCount} verified members on roster.
              </p>
              <div className="space-y-2">
                {data.checklists.slice(0, 4).map((c) => (
                  <div key={c.id} className="flex items-center justify-between p-3 rounded-xl bg-[#21152F]/60 text-xs">
                    <span className={c.isCompleted ? 'line-through text-[#CBBCE3]' : 'text-[#F8F3FF]'}>{c.title}</span>
                    <span className={c.isCompleted ? 'text-emerald-300' : 'text-[#FFB477]'}>
                      {c.isCompleted ? 'Done' : 'Pending'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </>
      )}

      {section === 'team' && (
        <div className="grid md:grid-cols-2 gap-5">
          {data.teams.length === 0 ? (
            <div className="md:col-span-2 aurora-glass rounded-2xl p-12 text-center space-y-2">
              <Users className="w-10 h-10 text-[#B69CFF]/60 mx-auto" />
              <h3 className="text-base font-bold text-[#F8F3FF]">No Teams Assigned</h3>
              <p className="text-sm text-[#CBBCE3]">Organizers, Faculty, or College Admins assign Volunteer Teams to you.</p>
            </div>
          ) : (
            data.teams.map((t) => (
              <div key={t.id} className="aurora-glass rounded-2xl p-6 space-y-2">
                <span className="text-xs font-semibold text-[#FFB477]">{t.eventTitle || 'Campus Event Squad'}</span>
                <h3 className="text-lg font-bold text-[#F8F3FF]">{t.name}</h3>
                <p className="text-xs text-[#CBBCE3]">{t.description || 'Operational team'}</p>
                <div className="pt-2 text-xs text-[#CBBCE3] flex justify-between">
                  <span>Zone: {t.locationArea || 'Campus'}</span>
                  <span>
                    {t.memberCount || 0} / {t.maxMembers} Capacity
                  </span>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {section === 'members' && (
        <div className="aurora-glass rounded-2xl p-6 space-y-4">
          <h2 className="text-base font-bold text-[#F8F3FF]">Team Roster ({data.members.length})</h2>
          {data.members.length === 0 ? (
            <p className="text-sm text-[#CBBCE3]">No members added to your assigned teams yet.</p>
          ) : (
            <div className="grid md:grid-cols-2 gap-3">
              {data.members.map((m) => (
                <div key={`${m.teamId}-${m.userId}`} className="p-4 rounded-xl bg-[#21152F]/60 border border-[#B69CFF]/15 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-bold text-[#F8F3FF]">
                      {m.fullName} {m.isSelf && <span className="text-xs text-[#B69CFF]">(You)</span>}
                    </p>
                    <p className="text-xs text-[#CBBCE3]">
                      {m.roleInTeam} · {m.department || 'Campus'}
                    </p>
                  </div>
                  <span className="px-2.5 py-1 rounded-lg bg-[#302044] text-xs font-semibold text-[#FFB477] capitalize">
                    {m.attendanceStatus}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {section === 'tasks' && (
        <div className="grid lg:grid-cols-3 gap-6">
          <form onSubmit={handleAssignTask} className="aurora-glass rounded-2xl p-6 space-y-4 h-fit">
            <h2 className="text-base font-bold text-[#F8F3FF] flex items-center gap-2">
              <CheckSquare className="w-4 h-4 text-[#B69CFF]" /> Delegate Team Task
            </h2>
            <select
              value={taskForm.teamId}
              onChange={(e) => setTaskForm((p) => ({ ...p, teamId: e.target.value, userId: '' }))}
              required
              className="w-full rounded-xl bg-[#21152F]/80 border border-[#B69CFF]/25 px-3 py-2 text-xs text-[#F8F3FF]"
            >
              <option value="">Select Team</option>
              {data.teams.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
            <select
              value={taskForm.userId}
              onChange={(e) => setTaskForm((p) => ({ ...p, userId: e.target.value }))}
              required
              className="w-full rounded-xl bg-[#21152F]/80 border border-[#B69CFF]/25 px-3 py-2 text-xs text-[#F8F3FF]"
            >
              <option value="">Select Member</option>
              {data.members
                .filter((m) => !taskForm.teamId || String(m.teamId) === taskForm.teamId)
                .map((m) => (
                  <option key={`${m.teamId}-${m.userId}`} value={m.userId}>
                    {m.fullName} ({m.roleInTeam})
                  </option>
                ))}
            </select>
            <input
              type="text"
              required
              value={taskForm.title}
              onChange={(e) => setTaskForm((p) => ({ ...p, title: e.target.value }))}
              placeholder="Task title (e.g. Gate A QR Check-In)"
              className="w-full rounded-xl bg-[#21152F]/80 border border-[#B69CFF]/25 px-3 py-2 text-xs text-[#F8F3FF]"
            />
            <textarea
              rows={3}
              value={taskForm.instructions}
              onChange={(e) => setTaskForm((p) => ({ ...p, instructions: e.target.value }))}
              placeholder="Instructions & handoff notes"
              className="w-full rounded-xl bg-[#21152F]/80 border border-[#B69CFF]/25 px-3 py-2 text-xs text-[#F8F3FF]"
            />
            <input
              type="text"
              value={taskForm.dueAt}
              onChange={(e) => setTaskForm((p) => ({ ...p, dueAt: e.target.value }))}
              placeholder="Due time (e.g. Today 4:00 PM)"
              className="w-full rounded-xl bg-[#21152F]/80 border border-[#B69CFF]/25 px-3 py-2 text-xs text-[#F8F3FF]"
            />
            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-gradient-to-r from-[#B69CFF] to-[#FFB477] text-[#21152F] text-xs font-bold"
            >
              Assign Task
            </button>
          </form>

          <div className="lg:col-span-2 space-y-3">
            {data.tasks.length === 0 ? (
              <div className="aurora-glass rounded-2xl p-10 text-center text-sm text-[#CBBCE3]">
                No tasks delegated for your squad yet.
              </div>
            ) : (
              data.tasks.map((t) => (
                <div key={t.id} className="aurora-glass rounded-2xl p-5 flex items-center justify-between gap-4">
                  <div>
                    <p className="text-sm font-bold text-[#F8F3FF]">{t.title}</p>
                    <p className="text-xs text-[#CBBCE3]">
                      Assigned to {t.assigneeName} {t.dueAt ? `· Due ${t.dueAt}` : ''}
                    </p>
                    {t.instructions && <p className="mt-1 text-xs text-[#CBBCE3]">{t.instructions}</p>}
                  </div>
                  <span className="px-2.5 py-1 rounded-lg bg-[#21152F]/80 text-xs font-semibold text-[#FFB477]">
                    {t.status}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {section === 'schedules' && (
        <div className="grid lg:grid-cols-3 gap-6">
          <form onSubmit={handleCreateSchedule} className="aurora-glass rounded-2xl p-6 space-y-3 h-fit">
            <h2 className="text-base font-bold text-[#F8F3FF] flex items-center gap-2">
              <Clock className="w-4 h-4 text-[#FFB477]" /> Add Duty Shift
            </h2>
            <select
              value={scheduleForm.teamId}
              onChange={(e) => setScheduleForm((p) => ({ ...p, teamId: e.target.value }))}
              required
              className="w-full rounded-xl bg-[#21152F]/80 border border-[#B69CFF]/25 px-3 py-2 text-xs text-[#F8F3FF]"
            >
              <option value="">Select Team</option>
              {data.teams.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
            <input
              type="text"
              required
              value={scheduleForm.title}
              onChange={(e) => setScheduleForm((p) => ({ ...p, title: e.target.value }))}
              placeholder="Shift title (e.g. Morning Registration Desk)"
              className="w-full rounded-xl bg-[#21152F]/80 border border-[#B69CFF]/25 px-3 py-2 text-xs text-[#F8F3FF]"
            />
            <input
              type="date"
              value={scheduleForm.shiftDate}
              onChange={(e) => setScheduleForm((p) => ({ ...p, shiftDate: e.target.value }))}
              className="w-full rounded-xl bg-[#21152F]/80 border border-[#B69CFF]/25 px-3 py-2 text-xs text-[#F8F3FF]"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                value={scheduleForm.startTime}
                onChange={(e) => setScheduleForm((p) => ({ ...p, startTime: e.target.value }))}
                placeholder="09:00 AM"
                className="rounded-xl bg-[#21152F]/80 border border-[#B69CFF]/25 px-3 py-2 text-xs text-[#F8F3FF]"
              />
              <input
                type="text"
                value={scheduleForm.endTime}
                onChange={(e) => setScheduleForm((p) => ({ ...p, endTime: e.target.value }))}
                placeholder="01:00 PM"
                className="rounded-xl bg-[#21152F]/80 border border-[#B69CFF]/25 px-3 py-2 text-xs text-[#F8F3FF]"
              />
            </div>
            <input
              type="text"
              value={scheduleForm.locationArea}
              onChange={(e) => setScheduleForm((p) => ({ ...p, locationArea: e.target.value }))}
              placeholder="Zone / Hall"
              className="w-full rounded-xl bg-[#21152F]/80 border border-[#B69CFF]/25 px-3 py-2 text-xs text-[#F8F3FF]"
            />
            <select
              value={scheduleForm.assignedUserId}
              onChange={(e) => setScheduleForm((p) => ({ ...p, assignedUserId: e.target.value }))}
              className="w-full rounded-xl bg-[#21152F]/80 border border-[#B69CFF]/25 px-3 py-2 text-xs text-[#F8F3FF]"
            >
              <option value="">All Team Members</option>
              {data.members.map((m) => (
                <option key={`${m.teamId}-${m.userId}`} value={m.userId}>
                  {m.fullName}
                </option>
              ))}
            </select>
            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-gradient-to-r from-[#FF7867] to-[#FFB477] text-[#21152F] text-xs font-bold"
            >
              Publish Shift
            </button>
          </form>

          <div className="lg:col-span-2 grid md:grid-cols-2 gap-4 h-fit">
            {data.schedules.map((s) => (
              <div key={s.id} className="aurora-glass rounded-2xl p-5 space-y-1.5">
                <p className="text-sm font-bold text-[#F8F3FF]">{s.title}</p>
                <p className="text-xs text-[#FFB477]">
                  {s.shiftDate} · {s.startTime} – {s.endTime}
                </p>
                <p className="text-xs text-[#CBBCE3]">
                  {s.assigneeName} · {s.locationArea || 'Campus'}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {section === 'checklists' && (
        <div className="grid lg:grid-cols-3 gap-6">
          <form onSubmit={handleAddChecklist} className="aurora-glass rounded-2xl p-6 space-y-3 h-fit">
            <h2 className="text-base font-bold text-[#F8F3FF] flex items-center gap-2">
              <ClipboardList className="w-4 h-4 text-[#B69CFF]" /> Add Checklist Item
            </h2>
            <select
              value={checklistForm.teamId}
              onChange={(e) => setChecklistForm((p) => ({ ...p, teamId: e.target.value }))}
              required
              className="w-full rounded-xl bg-[#21152F]/80 border border-[#B69CFF]/25 px-3 py-2 text-xs text-[#F8F3FF]"
            >
              <option value="">Select Team</option>
              {data.teams.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
            <input
              type="text"
              required
              value={checklistForm.title}
              onChange={(e) => setChecklistForm((p) => ({ ...p, title: e.target.value }))}
              placeholder="Checklist item (e.g. Test QR scanner tablets)"
              className="w-full rounded-xl bg-[#21152F]/80 border border-[#B69CFF]/25 px-3 py-2 text-xs text-[#F8F3FF]"
            />
            <textarea
              rows={2}
              value={checklistForm.description}
              onChange={(e) => setChecklistForm((p) => ({ ...p, description: e.target.value }))}
              placeholder="Notes"
              className="w-full rounded-xl bg-[#21152F]/80 border border-[#B69CFF]/25 px-3 py-2 text-xs text-[#F8F3FF]"
            />
            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-[#B69CFF] text-[#21152F] text-xs font-bold inline-flex items-center justify-center gap-1"
            >
              <Plus className="w-4 h-4" /> Add Item
            </button>
          </form>

          <div className="lg:col-span-2 space-y-3">
            {data.checklists.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => handleToggleChecklist(item)}
                className="w-full text-left aurora-glass rounded-2xl p-4 flex items-center justify-between gap-3 hover:border-[#B69CFF]/40 transition"
              >
                <div>
                  <p className={`text-sm font-bold ${item.isCompleted ? 'line-through text-[#CBBCE3]' : 'text-[#F8F3FF]'}`}>
                    {item.title}
                  </p>
                  {item.description && <p className="text-xs text-[#CBBCE3]">{item.description}</p>}
                </div>
                <span
                  className={`px-3 py-1 rounded-lg text-xs font-semibold ${
                    item.isCompleted ? 'bg-emerald-500/20 text-emerald-300' : 'bg-[#21152F]/80 text-[#FFB477]'
                  }`}
                >
                  {item.isCompleted ? 'Completed' : 'Mark Done'}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {section === 'attendance' && (
        <div className="space-y-4">
          <div className="aurora-glass rounded-2xl p-5 border border-[#FF7867]/30 flex items-start gap-3">
            <ShieldAlert className="w-5 h-5 text-[#FF7867] shrink-0 mt-0.5" />
            <p className="text-xs text-[#CBBCE3] leading-relaxed">
              <span className="font-semibold text-[#F8F3FF]">Anti-Self-Verification Enforced:</span> You may verify attendance and service hours for your squad members. Self-verification on your own account is blocked and must be verified by an Organizer, Coordinator, or College Admin.
            </p>
          </div>

          <div className="space-y-3">
            {data.members.length === 0 ? (
              <div className="aurora-glass rounded-2xl p-10 text-center text-sm text-[#CBBCE3]">
                No team members to verify yet.
              </div>
            ) : (
              data.members.map((m) => {
                const key = `${m.teamId}-${m.userId}`;
                return (
                  <div
                    key={key}
                    className="aurora-glass rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4"
                  >
                    <div>
                      <p className="text-sm font-bold text-[#F8F3FF]">
                        {m.fullName} {m.isSelf && <span className="text-xs text-[#FF7867]">(You — Self-Verification Locked)</span>}
                      </p>
                      <p className="text-xs text-[#CBBCE3]">
                        {m.roleInTeam} · Status:{' '}
                        <span className="text-[#FFB477] font-semibold capitalize">{m.attendanceStatus}</span> ·{' '}
                        {m.hoursLogged}h logged
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="number"
                        min={0}
                        max={24}
                        disabled={m.isSelf}
                        value={hoursByUser[m.userId] ?? String(m.hoursLogged || 4)}
                        onChange={(e) => setHoursByUser((p) => ({ ...p, [m.userId]: e.target.value }))}
                        className="w-20 rounded-xl bg-[#21152F]/80 border border-[#B69CFF]/25 px-2.5 py-1.5 text-xs text-[#F8F3FF] disabled:opacity-40"
                        aria-label={`Hours for ${m.fullName}`}
                      />
                      <button
                        type="button"
                        disabled={m.isSelf || verifyingKey === key}
                        onClick={() => handleMarkAttendance(m, 'verified')}
                        className="px-3.5 py-2 rounded-xl bg-emerald-400 text-[#21152F] text-xs font-bold disabled:opacity-40"
                      >
                        Verify Hours
                      </button>
                      <button
                        type="button"
                        disabled={m.isSelf || verifyingKey === key}
                        onClick={() => handleMarkAttendance(m, 'absent')}
                        className="px-3 py-2 rounded-xl border border-[#FF7867]/35 text-xs font-semibold text-[#FF7867] disabled:opacity-40"
                      >
                        Absent
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {section === 'issues' && (
        <div className="grid lg:grid-cols-3 gap-6">
          <form onSubmit={handleCreateIssue} className="aurora-glass rounded-2xl p-6 space-y-3 h-fit">
            <h2 className="text-base font-bold text-[#F8F3FF] flex items-center gap-2">
              <Flag className="w-4 h-4 text-[#FF7867]" /> Escalate Field Issue
            </h2>
            <select
              value={issueForm.teamId}
              onChange={(e) => setIssueForm((p) => ({ ...p, teamId: e.target.value }))}
              required
              className="w-full rounded-xl bg-[#21152F]/80 border border-[#B69CFF]/25 px-3 py-2 text-xs text-[#F8F3FF]"
            >
              <option value="">Select Team</option>
              {data.teams.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
            <input
              type="text"
              required
              value={issueForm.title}
              onChange={(e) => setIssueForm((p) => ({ ...p, title: e.target.value }))}
              placeholder="Issue summary"
              className="w-full rounded-xl bg-[#21152F]/80 border border-[#B69CFF]/25 px-3 py-2 text-xs text-[#F8F3FF]"
            />
            <select
              value={issueForm.severity}
              onChange={(e) => setIssueForm((p) => ({ ...p, severity: e.target.value }))}
              className="w-full rounded-xl bg-[#21152F]/80 border border-[#B69CFF]/25 px-3 py-2 text-xs text-[#F8F3FF]"
            >
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
              <option value="critical">Critical</option>
            </select>
            <textarea
              rows={3}
              required
              value={issueForm.description}
              onChange={(e) => setIssueForm((p) => ({ ...p, description: e.target.value }))}
              placeholder="Details for organizer / coordinator"
              className="w-full rounded-xl bg-[#21152F]/80 border border-[#B69CFF]/25 px-3 py-2 text-xs text-[#F8F3FF]"
            />
            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-[#FF7867] text-[#21152F] text-xs font-bold"
            >
              Submit Escalation
            </button>
          </form>

          <div className="lg:col-span-2 space-y-3">
            {data.issues.map((iss) => (
              <div key={iss.id} className="aurora-glass rounded-2xl p-5 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="text-xs font-semibold uppercase text-[#FF7867]">{iss.severity}</span>
                    <h3 className="text-base font-bold text-[#F8F3FF]">{iss.title}</h3>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="px-2.5 py-1 rounded-lg bg-[#21152F]/80 text-xs font-semibold text-[#FFB477] capitalize">
                      {iss.status.replace('_', ' ')}
                    </span>
                    {iss.status !== 'resolved' && (
                      <button
                        type="button"
                        onClick={() => handleIssueStatus(iss.id, 'resolved')}
                        className="px-3 py-1 rounded-lg bg-emerald-400 text-[#21152F] text-xs font-bold"
                      >
                        Resolve
                      </button>
                    )}
                  </div>
                </div>
                <p className="text-xs text-[#CBBCE3]">{iss.description}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {section === 'reports' && (
        <div className="aurora-glass rounded-2xl p-6 space-y-4">
          <div className="flex items-center gap-2 text-[#B69CFF]">
            <FileSpreadsheet className="w-5 h-5" />
            <h2 className="text-lg font-bold text-[#F8F3FF]">Squad Operational Summary</h2>
          </div>
          <div className="grid sm:grid-cols-3 gap-4 text-sm">
            <div className="p-4 rounded-xl bg-[#21152F]/60">
              <p className="text-xs text-[#CBBCE3]">Verified Attendance</p>
              <p className="mt-1 text-2xl font-bold text-emerald-300">
                {verifiedCount} / {data.members.length}
              </p>
            </div>
            <div className="p-4 rounded-xl bg-[#21152F]/60">
              <p className="text-xs text-[#CBBCE3]">Tasks Completed / Verified</p>
              <p className="mt-1 text-2xl font-bold text-[#B69CFF]">
                {data.tasks.filter((t) => ['Submitted', 'Verified'].includes(t.status)).length} / {data.tasks.length}
              </p>
            </div>
            <div className="p-4 rounded-xl bg-[#21152F]/60">
              <p className="text-xs text-[#CBBCE3]">Checklists Completed</p>
              <p className="mt-1 text-2xl font-bold text-[#FFB477]">
                {completedChecklists} / {data.checklists.length}
              </p>
            </div>
          </div>
        </div>
      )}

      {section === 'announcements' && (
        <div className="space-y-4">
          {data.announcements.map((ann) => (
            <div key={ann.id} className="aurora-glass rounded-2xl p-6 space-y-2">
              <div className="flex items-center justify-between text-xs text-[#CBBCE3]">
                <span className="font-semibold text-[#B69CFF] flex items-center gap-1">
                  <Megaphone className="w-3.5 h-3.5" /> {ann.category}
                </span>
                <span>{new Date(ann.createdAt).toLocaleDateString()}</span>
              </div>
              <h3 className="text-base font-bold text-[#F8F3FF]">{ann.title}</h3>
              <p className="text-sm text-[#CBBCE3]">{ann.content || ann.summary}</p>
            </div>
          ))}
        </div>
      )}

      {section === 'help' && (
        <div className="aurora-glass rounded-2xl p-6 space-y-4 max-w-3xl">
          <div className="flex items-center gap-2 text-[#B69CFF]">
            <HelpCircle className="w-5 h-5" />
            <h2 className="text-lg font-bold text-[#F8F3FF]">Volunteer Leader Governance</h2>
          </div>
          <ul className="space-y-2 text-sm text-[#CBBCE3] list-disc pl-5">
            <li>Delegate concrete tasks and venue shift timings to members within your assigned squads.</li>
            <li>Verify squad member attendance and hours truthfully; every change is written to the attendance audit log.</li>
            <li>Self-verification is blocked by policy — an Event Organizer, Coordinator, or College Admin verifies your own hours.</li>
            <li>Escalate equipment, safety, or crowding issues immediately via Issue Escalations.</li>
          </ul>
          <div className="flex items-center gap-2 text-xs text-emerald-300">
            <CheckCircle2 className="w-4 h-4" />
            <UserCheck className="w-4 h-4" />
            <ClipboardCheck className="w-4 h-4" />
            All leadership actions are scoped exclusively to your assigned volunteer teams.
          </div>
        </div>
      )}
    </div>
  );
}
