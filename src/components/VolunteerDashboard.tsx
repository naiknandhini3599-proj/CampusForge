import { useCallback, useEffect, useState } from 'react';
import {
  Award,
  Calendar,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  HandHeart,
  MapPin,
  Search,
  Send,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useDemo } from '../context/DemoContext';
import { authFetch } from '../lib/firebase';
import { DEMO_CERTIFICATES, DEMO_VOLUNTEERS } from '../data/demoSampleData';
import type { AppRoute, CertificateItem, VolunteerOpportunity } from '../types';

interface VolunteerApplicationItem {
  id: number;
  opportunityId: number;
  status: string;
  motivation: string;
  preferredTeam?: string;
  experience?: string;
  additionalInfo?: string;
  reviewNotes: string;
  statusHistory?: { status: string; actorId?: number; note?: string; at: string }[];
  eventTitle: string;
  createdAt: string;
  opportunity: VolunteerOpportunity | null;
}

interface VolunteerTaskItem {
  id: number;
  assignmentId: number;
  title: string;
  instructions: string;
  dueAt: string;
  status: 'Assigned' | 'In Progress' | 'Submitted' | 'Verified' | 'Rejected';
  submissionNote: string;
}

interface VolunteerAssignmentItem {
  id: number;
  assignedRole: string;
  shiftTime: string;
  locationArea: string;
  status: string;
  eventTitle: string;
  eventDate: string;
  tasks: VolunteerTaskItem[];
  attendance: {
    id: number;
    hoursLogged: number;
    status: string;
    notes: string;
  } | null;
}

export type VolunteerTab = 'opportunities' | 'applications' | 'assignments' | 'certificates';

export function VolunteerDashboard({
  navigate,
  initialTab = 'opportunities',
}: {
  navigate: (route: AppRoute) => void;
  initialTab?: VolunteerTab;
}) {
  const { toast } = useAuth();
  const { isDemoMode } = useDemo();
  const [tab, setTab] = useState<VolunteerTab>(initialTab);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [opportunities, setOpportunities] = useState<VolunteerOpportunity[]>([]);
  const [applications, setApplications] = useState<VolunteerApplicationItem[]>([]);
  const [assignments, setAssignments] = useState<VolunteerAssignmentItem[]>([]);
  const [totalHours, setTotalHours] = useState(0);
  const [volunteerCerts, setVolunteerCerts] = useState<CertificateItem[]>([]);

  // Apply modal state
  const [applyTarget, setApplyTarget] = useState<VolunteerOpportunity | null>(null);
  const [motivation, setMotivation] = useState('');
  const [skillsSummary, setSkillsSummary] = useState('');
  const [availability, setAvailability] = useState('');
  const [preferredTeam, setPreferredTeam] = useState('');
  const [experience, setExperience] = useState('');
  const [additionalInfo, setAdditionalInfo] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Task submission state
  const [taskNotes, setTaskNotes] = useState<Record<number, string>>({});

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      if (isDemoMode) {
        setOpportunities(DEMO_VOLUNTEERS);
        setApplications([
          {
            id: 9801,
            opportunityId: DEMO_VOLUNTEERS[0].id,
            status: 'approved',
            motivation: 'Excited to support campus registration check-ins.',
            reviewNotes: 'Approved for Morning Shift (DEMO)',
            eventTitle: DEMO_VOLUNTEERS[0].eventTitle || '',
            createdAt: new Date().toISOString(),
            opportunity: DEMO_VOLUNTEERS[0],
          },
        ]);
        setAssignments([
          {
            id: 9811,
            assignedRole: 'Check-In Coordinator',
            shiftTime: '08:30 AM – 01:30 PM',
            locationArea: 'Main Atrium Desk A',
            status: 'active',
            eventTitle: DEMO_VOLUNTEERS[0].eventTitle || '',
            eventDate: DEMO_VOLUNTEERS[0].eventDate || '',
            tasks: [
              {
                id: 9821,
                assignmentId: 9811,
                title: 'Verify morning participant QR tickets',
                instructions: 'Check ticket codes at Entry Gate A and flag missing approvals.',
                dueAt: '2027-02-18 10:30 AM',
                status: 'Assigned',
                submissionNote: '',
              },
            ],
            attendance: { id: 9831, hoursLogged: 5, status: 'verified', notes: 'Completed morning check-in shift' },
          },
        ]);
        setTotalHours(5);
        setVolunteerCerts(DEMO_CERTIFICATES);
        return;
      }

      const [oppRes, dashRes] = await Promise.all([
        fetch('/api/volunteers/opportunities'),
        authFetch('/api/volunteers/my-dashboard'),
      ]);

      if (oppRes.ok) {
        const oppData = await oppRes.json();
        setOpportunities(oppData.opportunities || []);
      }
      if (dashRes.ok) {
        const d = await dashRes.json();
        setApplications(d.applications || []);
        setAssignments(d.assignments || []);
        setTotalHours(d.totalVerifiedHours || 0);
        setVolunteerCerts(d.volunteerCertificates || []);
      }
    } catch {
      toast('Unable to load volunteer portal data.', 'error');
    } finally {
      setLoading(false);
    }
  }, [isDemoMode, toast]);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleApply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!applyTarget) return;
    if (isDemoMode) {
      toast('Demo Mode is read-only. Switch to Live Mode to submit real volunteer applications.', 'info');
      setApplyTarget(null);
      return;
    }
    setSubmitting(true);
    try {
      const res = await authFetch(`/api/volunteers/opportunities/${applyTarget.id}/apply`, {
        method: 'POST',
        body: JSON.stringify({
          motivation,
          skillsSummary,
          availability,
          preferredTeam,
          experience,
          additionalInfo,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast(data.error || 'Failed to apply', 'error');
        return;
      }
      toast('Volunteer application submitted!', 'success');
      setApplyTarget(null);
      setMotivation('');
      setSkillsSummary('');
      setAvailability('');
      setPreferredTeam('');
      setExperience('');
      setAdditionalInfo('');
      await loadData();
      setTab('applications');
    } catch {
      toast('Network error while submitting application.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleWithdrawApplication = async (appId: number) => {
    if (isDemoMode) {
      toast('Demo Mode is read-only.', 'info');
      return;
    }
    try {
      const res = await authFetch(`/api/volunteers/applications/${appId}/withdraw`, {
        method: 'PATCH',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast(data.error || 'Failed to withdraw application', 'error');
        return;
      }
      toast('Volunteer application withdrawn.', 'success');
      await loadData();
    } catch {
      toast('Failed to withdraw application.', 'error');
    }
  };

  const updateTaskStatus = async (taskId: number, status: 'In Progress' | 'Submitted') => {
    if (isDemoMode) {
      setAssignments((prev) =>
        prev.map((a) => ({
          ...a,
          tasks: a.tasks.map((t) =>
            t.id === taskId ? { ...t, status, submissionNote: taskNotes[taskId] || t.submissionNote } : t,
          ),
        })),
      );
      toast(`Demo task marked as ${status}.`, 'success');
      return;
    }
    try {
      const res = await authFetch(`/api/volunteers/tasks/${taskId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status, submissionNote: taskNotes[taskId] || '' }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast(data.error || 'Could not update task', 'error');
        return;
      }
      toast(`Task updated to ${status}.`, 'success');
      await loadData();
    } catch {
      toast('Failed to update task.', 'error');
    }
  };

  const downloadPdf = async (cert: CertificateItem) => {
    if (isDemoMode) {
      toast('PDF downloads are generated server-side for real earned credentials.', 'info');
      return;
    }
    try {
      const res = await authFetch(`/api/certificates/${cert.id}/download`);
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        toast(err.error || 'Failed to download certificate', 'error');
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
      toast('Failed to download PDF certificate.', 'error');
    }
  };

  const appliedOppIds = new Set(applications.map((a) => a.opportunityId));
  const filteredOpps = opportunities.filter((o) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return `${o.title} ${o.roleName} ${o.eventTitle || ''} ${o.collegeName || ''}`.toLowerCase().includes(q);
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#FF7867]">Student Volunteering</p>
          <h1 className="mt-1 text-2xl md:text-3xl font-bold text-[#F8F3FF] tracking-tight">
            Volunteer Operations & Hours
          </h1>
          <p className="mt-1 text-sm text-[#CBBCE3]">
            Discover open campus roles, track assigned event shifts, submit completed tasks, and earn verified volunteer certificates.
          </p>
        </div>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl aurora-glass p-4">
          <p className="text-xs font-medium text-[#CBBCE3]">Open Opportunities</p>
          <p className="mt-2 text-2xl font-bold text-[#F8F3FF] tabular-nums">{opportunities.length}</p>
        </div>
        <div className="rounded-2xl aurora-glass p-4">
          <p className="text-xs font-medium text-[#CBBCE3]">Active Assignments</p>
          <p className="mt-2 text-2xl font-bold text-[#B69CFF] tabular-nums">{assignments.length}</p>
        </div>
        <div className="rounded-2xl aurora-glass p-4">
          <p className="text-xs font-medium text-[#CBBCE3]">Verified Hours</p>
          <p className="mt-2 text-2xl font-bold text-[#FF7867] tabular-nums">{totalHours} hrs</p>
        </div>
        <div className="rounded-2xl aurora-glass p-4">
          <p className="text-xs font-medium text-[#CBBCE3]">Volunteer Certificates</p>
          <p className="mt-2 text-2xl font-bold text-emerald-300 tabular-nums">{volunteerCerts.length}</p>
        </div>
      </div>

      {/* Sub-navigation Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-[#B69CFF]/15 pb-3">
        {(
          [
            ['opportunities', `Open Roles (${opportunities.length})`],
            ['applications', `My Applications (${applications.length})`],
            ['assignments', `Assigned Duties (${assignments.length})`],
            ['certificates', `Volunteer Certificates (${volunteerCerts.length})`],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`px-4 py-2 rounded-xl text-sm font-medium transition-colors whitespace-nowrap min-h-[40px] ${
              tab === key
                ? 'bg-gradient-to-r from-[#FF7867] to-[#FFB477] text-[#21152F] font-semibold'
                : 'aurora-glass text-[#CBBCE3] hover:text-[#F8F3FF]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="grid md:grid-cols-2 gap-4">
          {[1, 2].map((i) => (
            <div key={i} className="h-44 rounded-2xl aurora-glass animate-pulse" />
          ))}
        </div>
      ) : tab === 'opportunities' ? (
        <div className="space-y-4">
          <div className="relative max-w-md">
            <Search className="w-4 h-4 text-[#CBBCE3] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search volunteer roles, events, or colleges..."
              className="w-full h-11 pl-10 pr-4 rounded-xl bg-[#21152F]/75 border border-[#B69CFF]/25 text-sm text-[#F8F3FF] placeholder:text-[#9D8CB8] focus:outline-none focus:border-[#B69CFF]"
            />
          </div>

          {filteredOpps.length === 0 ? (
            <div className="rounded-2xl aurora-glass p-10 text-center">
              <HandHeart className="w-9 h-9 text-[#B69CFF]/60 mx-auto" />
              <h3 className="mt-3 text-base font-semibold text-[#F8F3FF]">No volunteer opportunities posted yet</h3>
              <p className="mt-1 text-sm text-[#CBBCE3] max-w-md mx-auto">
                When verified college organizers open volunteer recruitment for events or clubs, roles will appear here.
              </p>
            </div>
          ) : (
            <div className="grid md:grid-cols-2 gap-4">
              {filteredOpps.map((opp) => {
                const alreadyApplied = appliedOppIds.has(opp.id);
                return (
                  <div key={opp.id} className="rounded-2xl aurora-glass p-5 flex flex-col justify-between gap-4">
                    <div>
                      <div className="text-xs font-medium text-[#CBBCE3]">
                        {opp.collegeName || 'Verified Institution'} · <span className="text-[#FFB477]">{opp.roleName}</span>
                      </div>
                      <h3 className="mt-1 text-lg font-bold text-[#F8F3FF]">{opp.title}</h3>
                      {opp.eventTitle && (
                        <p className="mt-1 text-xs font-semibold text-[#B69CFF]">
                          Event: {opp.eventTitle} {opp.eventDate ? `· ${opp.eventDate}` : ''}
                        </p>
                      )}
                      <p className="mt-2 text-sm text-[#CBBCE3] leading-relaxed">{opp.description}</p>
                      {opp.duties?.length > 0 && (
                        <ul className="mt-3 space-y-1 text-xs text-[#F8F3FF]">
                          {opp.duties.map((d, idx) => (
                            <li key={idx} className="flex items-center gap-2">
                              <CheckCircle2 className="w-3.5 h-3.5 text-[#FF7867] shrink-0" />
                              <span>{d}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                    <div className="pt-3 border-t border-[#B69CFF]/15 flex flex-wrap items-center justify-between gap-3">
                      <div className="text-xs text-[#CBBCE3] tabular-nums">
                        {opp.hoursEstimated} est. hrs · {opp.approvedCount || 0}/{opp.slotsNeeded} filled
                        {opp.deadline ? ` · Apply by ${opp.deadline}` : ''}
                      </div>
                      <button
                        type="button"
                        disabled={alreadyApplied || opp.status !== 'open'}
                        onClick={() => setApplyTarget(opp)}
                        className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#FF7867] to-[#FFB477] hover:brightness-105 disabled:opacity-45 text-[#21152F] text-xs font-semibold transition-all"
                      >
                        {alreadyApplied ? 'Applied' : 'Apply Now'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : tab === 'applications' ? (
        applications.length === 0 ? (
          <div className="rounded-2xl aurora-glass p-10 text-center">
            <p className="text-sm font-medium text-[#F8F3FF]">You have not submitted any volunteer applications yet.</p>
          </div>
        ) : (
          <div className="space-y-3">
            {applications.map((app) => {
              const isFinal = ['selected', 'approved', 'withdrawn', 'rejected'].includes(app.status);
              return (
                <div key={app.id} className="rounded-2xl aurora-glass p-5 flex flex-wrap items-start justify-between gap-4">
                  <div className="space-y-1.5 flex-1 min-w-[240px]">
                    <div className="text-xs text-[#CBBCE3]">
                      {app.opportunity?.roleName || 'Volunteer Role'} · Applied {app.createdAt.slice(0, 10)}
                      {app.preferredTeam ? ` · Team: ${app.preferredTeam}` : ''}
                    </div>
                    <h3 className="text-base font-bold text-[#F8F3FF]">
                      {app.opportunity?.title || app.eventTitle || 'Volunteer Role'}
                    </h3>
                    {app.experience && <p className="text-xs text-[#CBBCE3]">Experience: {app.experience}</p>}
                    {app.reviewNotes && <p className="text-xs text-[#FFB477]">Reviewer Note: {app.reviewNotes}</p>}
                    {app.statusHistory && app.statusHistory.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {app.statusHistory.map((h, i) => (
                          <span key={i} className="px-2 py-0.5 rounded-md bg-[#21152F]/70 border border-[#B69CFF]/15 text-[11px] text-[#CBBCE3] capitalize">
                            {h.status.replace('_', ' ')} ({h.at.slice(0, 10)})
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <span
                      className={`px-3 py-1 rounded-lg text-xs font-semibold capitalize border ${
                        app.status === 'selected' || app.status === 'approved'
                          ? 'bg-emerald-500/15 text-emerald-300 border-emerald-400/35'
                          : app.status === 'rejected' || app.status === 'withdrawn'
                            ? 'bg-[#FF7867]/15 text-[#FF7867] border-[#FF7867]/40'
                            : 'bg-[#FFB477]/15 text-[#FFB477] border-[#FFB477]/35'
                      }`}
                    >
                      {app.status.replace('_', ' ')}
                    </span>
                    {!isFinal && (
                      <button
                        type="button"
                        onClick={() => handleWithdrawApplication(app.id)}
                        className="px-3 py-1 rounded-lg border border-[#FF7867]/35 text-xs font-semibold text-[#FF7867] hover:bg-[#FF7867]/15"
                      >
                        Withdraw
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )
      ) : tab === 'assignments' ? (
        assignments.length === 0 ? (
          <div className="rounded-2xl aurora-glass p-10 text-center">
            <p className="text-sm font-medium text-[#F8F3FF]">
              No active volunteer assignments yet. Once an organizer approves your application, shifts and tasks appear here.
            </p>
          </div>
        ) : (
          <div className="space-y-5">
            {assignments.map((asg) => (
              <div key={asg.id} className="rounded-2xl aurora-glass p-5 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-[#B69CFF]/15">
                  <div>
                    <div className="text-xs font-medium text-[#FF7867]">{asg.eventTitle || 'Campus Event'}</div>
                    <h3 className="mt-1 text-lg font-bold text-[#F8F3FF]">{asg.assignedRole}</h3>
                    <div className="mt-2 flex flex-wrap items-center gap-4 text-xs text-[#CBBCE3]">
                      {asg.eventDate && (
                        <span className="inline-flex items-center gap-1.5">
                          <Calendar className="w-3.5 h-3.5" /> {asg.eventDate}
                        </span>
                      )}
                      {asg.shiftTime && (
                        <span className="inline-flex items-center gap-1.5">
                          <Clock className="w-3.5 h-3.5" /> {asg.shiftTime}
                        </span>
                      )}
                      {asg.locationArea && (
                        <span className="inline-flex items-center gap-1.5">
                          <MapPin className="w-3.5 h-3.5" /> {asg.locationArea}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="text-right">
                    <p className="text-xs text-[#CBBCE3]">Attendance Verification</p>
                    <p className="mt-0.5 text-sm font-bold text-[#B69CFF] tabular-nums">
                      {asg.attendance
                        ? `${asg.attendance.status.toUpperCase()} · ${asg.attendance.hoursLogged} hrs`
                        : 'Pending Organizer Check'}
                    </p>
                  </div>
                </div>

                {asg.tasks.length === 0 ? (
                  <p className="text-xs text-[#CBBCE3]">No specific duties assigned yet for this shift.</p>
                ) : (
                  <div className="space-y-3">
                    {asg.tasks.map((task) => (
                      <div key={task.id} className="rounded-xl bg-[#21152F]/65 border border-[#B69CFF]/15 p-4 space-y-3">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <h4 className="text-sm font-semibold text-[#F8F3FF]">{task.title}</h4>
                            {task.instructions && <p className="mt-1 text-xs text-[#CBBCE3]">{task.instructions}</p>}
                            {task.dueAt && <p className="mt-1 text-xs text-[#FFB477] tabular-nums">Due: {task.dueAt}</p>}
                          </div>
                          <span className="px-2.5 py-1 rounded-lg bg-[#302044] border border-[#B69CFF]/25 text-xs font-semibold text-[#B69CFF]">
                            {task.status}
                          </span>
                        </div>

                        {(task.status === 'Assigned' || task.status === 'In Progress' || task.status === 'Rejected') && (
                          <div className="flex flex-col sm:flex-row gap-2 pt-1">
                            <input
                              type="text"
                              value={taskNotes[task.id] ?? task.submissionNote}
                              onChange={(e) => setTaskNotes((prev) => ({ ...prev, [task.id]: e.target.value }))}
                              placeholder="Add completion notes or shift summary..."
                              className="flex-1 h-9 px-3 rounded-lg bg-[#21152F] border border-[#B69CFF]/25 text-xs text-[#F8F3FF] placeholder:text-[#9D8CB8]"
                            />
                            {task.status === 'Assigned' && (
                              <button
                                type="button"
                                onClick={() => updateTaskStatus(task.id, 'In Progress')}
                                className="px-3 py-1.5 rounded-lg border border-[#B69CFF]/35 text-[#B69CFF] text-xs font-semibold hover:bg-[#B69CFF]/15"
                              >
                                Start Duty
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => updateTaskStatus(task.id, 'Submitted')}
                              className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-gradient-to-r from-[#B69CFF] to-[#FFB477] text-[#21152F] text-xs font-semibold hover:brightness-105"
                            >
                              <Send className="w-3.5 h-3.5" />
                              Submit for Verification
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )
      ) : volunteerCerts.length === 0 ? (
        <div className="rounded-2xl aurora-glass p-10 text-center">
          <Award className="w-9 h-9 text-[#B69CFF]/60 mx-auto" />
          <p className="mt-3 text-sm font-medium text-[#F8F3FF]">
            No volunteer certificates issued yet. Verified volunteer hours or verified duties unlock organizer issuance.
          </p>
        </div>
      ) : (
        <div className="grid md:grid-cols-2 gap-4">
          {volunteerCerts.map((cert) => (
            <div key={cert.id} className="rounded-2xl aurora-glass p-5 space-y-3">
              <div className="text-xs font-mono text-[#B69CFF]">{cert.certificateCode}</div>
              <h3 className="text-base font-bold text-[#F8F3FF]">{cert.eventTitle}</h3>
              <p className="text-xs text-[#CBBCE3]">
                {cert.collegeName} · {cert.roleOrAchievement} · Issued {cert.issueDate}
              </p>
              <div className="flex flex-wrap gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => downloadPdf(cert)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-gradient-to-r from-[#B69CFF] to-[#FFB477] text-[#21152F] text-xs font-semibold"
                >
                  <Download className="w-3.5 h-3.5" /> Download PDF
                </button>
                <button
                  type="button"
                  onClick={() => {
                    window.history.pushState({}, '', `/verify?code=${encodeURIComponent(cert.certificateCode)}`);
                    navigate('/verify');
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#B69CFF]/25 bg-[#21152F]/70 text-xs font-semibold text-[#F8F3FF] hover:border-[#B69CFF]/50"
                >
                  <ExternalLink className="w-3.5 h-3.5" /> Verify
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Volunteer Application Modal */}
      {applyTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#120A1B]/75 backdrop-blur-sm p-4">
          <div className="w-full max-w-lg rounded-2xl aurora-glass-elevated p-6">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-[#FF7867]">{applyTarget.roleName}</p>
                <h3 className="text-lg font-bold text-[#F8F3FF]">{applyTarget.title}</h3>
              </div>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => setApplyTarget(null)}
                className="p-1.5 rounded-lg text-[#CBBCE3] hover:text-[#F8F3FF]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleApply} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[#F8F3FF] mb-1">Why would you like to volunteer?</label>
                <textarea
                  required
                  rows={3}
                  value={motivation}
                  onChange={(e) => setMotivation(e.target.value)}
                  placeholder="Share relevant experience or interest in helping run this event..."
                  className="w-full rounded-xl border border-[#B69CFF]/25 bg-[#21152F]/75 p-3 text-sm text-[#F8F3FF] placeholder:text-[#9D8CB8]"
                />
              </div>
              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#F8F3FF] mb-1">Key Skills</label>
                  <input
                    type="text"
                    value={skillsSummary}
                    onChange={(e) => setSkillsSummary(e.target.value)}
                    placeholder="Coordination, AV support, registration..."
                    className="w-full h-10 rounded-xl border border-[#B69CFF]/25 bg-[#21152F]/75 px-3 text-sm text-[#F8F3FF] placeholder:text-[#9D8CB8]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#F8F3FF] mb-1">Availability</label>
                  <input
                    type="text"
                    required
                    value={availability}
                    onChange={(e) => setAvailability(e.target.value)}
                    placeholder="Full day / Morning shift"
                    className="w-full h-10 rounded-xl border border-[#B69CFF]/25 bg-[#21152F]/75 px-3 text-sm text-[#F8F3FF] placeholder:text-[#9D8CB8]"
                  />
                </div>
              </div>
              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#F8F3FF] mb-1">Preferred Team</label>
                  <input
                    type="text"
                    value={preferredTeam}
                    onChange={(e) => setPreferredTeam(e.target.value)}
                    placeholder="Registration, Stage, Logistics..."
                    className="w-full h-10 rounded-xl border border-[#B69CFF]/25 bg-[#21152F]/75 px-3 text-sm text-[#F8F3FF] placeholder:text-[#9D8CB8]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#F8F3FF] mb-1">Past Volunteering Experience</label>
                  <input
                    type="text"
                    value={experience}
                    onChange={(e) => setExperience(e.target.value)}
                    placeholder="Previous hackathons, clubs, fests..."
                    className="w-full h-10 rounded-xl border border-[#B69CFF]/25 bg-[#21152F]/75 px-3 text-sm text-[#F8F3FF] placeholder:text-[#9D8CB8]"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#F8F3FF] mb-1">Additional Info (Optional)</label>
                <input
                  type="text"
                  value={additionalInfo}
                  onChange={(e) => setAdditionalInfo(e.target.value)}
                  placeholder="Any scheduling constraints or equipment familiarity..."
                  className="w-full h-10 rounded-xl border border-[#B69CFF]/25 bg-[#21152F]/75 px-3 text-sm text-[#F8F3FF] placeholder:text-[#9D8CB8]"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setApplyTarget(null)}
                  className="px-4 py-2 rounded-xl border border-[#B69CFF]/25 text-sm font-medium text-[#CBBCE3] hover:text-[#F8F3FF]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2 rounded-xl bg-gradient-to-r from-[#FF7867] to-[#FFB477] text-[#21152F] text-sm font-semibold"
                >
                  {submitting ? 'Submitting...' : 'Submit Application'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
