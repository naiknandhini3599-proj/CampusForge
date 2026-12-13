import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Award,
  BarChart3,
  Building2,
  CheckCircle2,
  Database,
  FileSpreadsheet,
  FileText,
  KeyRound,
  Mail,
  Megaphone,
  Plus,
  RefreshCw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  UserCheck,
  Users,
} from 'lucide-react';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { authFetch } from '../lib/firebase';
import { useAuth } from '../context/AuthContext';
import { useDemo } from '../context/DemoContext';
import { DEMO_CERTIFICATES, DEMO_CLUBS, DEMO_COLLEGES, DEMO_EVENTS } from '../data/demoSampleData';
import type { AppRoute, CampusAnnouncement, CampusClub, CampusEvent, CertificateItem, CollegeItem, UserRole } from '../types';

export type PlatformAdminSection =
  | 'dashboard'
  | 'colleges'
  | 'verifications'
  | 'users'
  | 'roles'
  | 'organizer-approvals'
  | 'clubs'
  | 'events'
  | 'moderation'
  | 'reports'
  | 'certificates'
  | 'announcements'
  | 'analytics'
  | 'audit-logs'
  | 'system-health';

interface VerificationReq {
  id: number;
  collegeId: number;
  collegeName: string;
  collegeCity: string;
  requesterName: string;
  requesterEmail: string;
  officialDomain: string;
  documentFileId: number | null;
  documentName: string;
  notes: string;
  status: string;
  reviewNotes: string;
  createdAt: string;
}

interface AdminUser {
  id: number;
  fullName: string;
  email: string;
  role: UserRole;
  authorizedRoles?: UserRole[];
  accountStatus: string;
  collegeId: number | null;
  collegeName: string;
  department: string;
}

interface OrganizerApprovalRow {
  id: number;
  collegeId: number;
  userId: number;
  membershipRole: string;
  status: string;
  department: string;
  verificationNote: string;
  userName: string;
  userEmail: string;
  collegeName: string;
}

interface SmtpSummary {
  provider?: string;
  transportMode?: 'https_api' | 'smtp_optional' | 'in_app_only';
  configured: boolean;
  verified: boolean;
  status: 'verified' | 'not_configured' | 'failed' | 'optional' | 'pending';
  hostStatus?: string;
  port?: number;
  secureMode?: string;
  fromConfigured?: boolean;
  lastCheckedAt?: string | null;
  message?: string;
}

interface AdminOverview {
  stats: {
    usersCount: number;
    collegesCount: number;
    verifiedCollegesCount: number;
    pendingCollegesCount: number;
    eventsCount: number;
    registrationsCount: number;
    clubsCount: number;
    projectsCount: number;
    showcaseCount: number;
    resourcesCount: number;
    openReportsCount: number;
    certificatesIssuedCount: number;
    volunteersCount: number;
    pendingOrganizerRequestsCount?: number;
  };
  emailConfig: SmtpSummary;
  systemHealth?: {
    databaseConnected: boolean;
    smtpStatus: string;
    smtpConfigured: boolean;
    smtpVerified: boolean;
    uptimeSeconds: number;
  };
  categoryBreakdown: { name: string; events: number; registrations: number }[];
  colleges: CollegeItem[];
  verificationRequests: VerificationReq[];
  organizerApprovals?: OrganizerApprovalRow[];
  roleRequests?: {
    id: number;
    collegeId: number;
    userId: number;
    requestedRole: string;
    department: string;
    designation: string;
    verificationNote: string;
    status: string;
    applicantName: string;
    applicantEmail: string;
    collegeName: string;
  }[];
  users: AdminUser[];
  events: CampusEvent[];
  clubs: (CampusClub & { coordinatorName?: string })[];
  announcements: CampusAnnouncement[];
  certificates: CertificateItem[];
  reports: { id: number; targetType: string; targetId: number; reason: string; status: string; reporterName: string }[];
  auditLogs: { id: number; actorEmail: string; actorRole: string; action: string; entityType: string; createdAt: string }[];
}

const ALL_ROLES: UserRole[] = [
  'student',
  'club_member',
  'volunteer',
  'volunteer_leader',
  'club_coordinator',
  'faculty',
  'college_organizer',
  'college_admin',
  'platform_admin',
];

const INPUT_CLS =
  'h-10 px-3 rounded-xl border border-[#B69CFF]/25 bg-[#21152F]/75 text-sm text-[#F8F3FF] placeholder:text-[#9D8CB8] focus:outline-none focus:border-[#B69CFF]';

export function AdminDashboard({
  section = 'dashboard',
  navigate,
}: {
  section?: PlatformAdminSection;
  navigate: (route: AppRoute) => void;
}) {
  const { profile, toast, confirm } = useAuth();
  const { isDemoMode, demoRole } = useDemo();

  const [data, setData] = useState<AdminOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [reviewNotesMap, setReviewNotesMap] = useState<Record<number, string>>({});
  const [verifyingSmtp, setVerifyingSmtp] = useState(false);
  const [sendingTestEmail, setSendingTestEmail] = useState(false);
  const [testRecipient, setTestRecipient] = useState('');
  const [userSearch, setUserSearch] = useState('');
  const [provisionForm, setProvisionForm] = useState({ email: '', collegeId: 0 });

  const [globalAnn, setGlobalAnn] = useState({
    title: '',
    category: 'Important Updates',
    summary: '',
    content: '',
    isPinned: true,
  });

  const isAuthorized = isDemoMode ? demoRole === 'platform_admin' : profile?.role === 'platform_admin';

  const loadAdmin = useCallback(async () => {
    setLoading(true);
    try {
      if (isDemoMode) {
        setData({
          stats: {
            usersCount: 4,
            collegesCount: DEMO_COLLEGES.length,
            verifiedCollegesCount: DEMO_COLLEGES.length,
            pendingCollegesCount: 0,
            eventsCount: DEMO_EVENTS.length,
            registrationsCount: 125,
            clubsCount: DEMO_CLUBS.length,
            projectsCount: 1,
            showcaseCount: 1,
            resourcesCount: 1,
            openReportsCount: 0,
            certificatesIssuedCount: DEMO_CERTIFICATES.length,
            volunteersCount: 1,
            pendingOrganizerRequestsCount: 0,
          },
          emailConfig: {
            provider: 'Firebase Auth + In-App Only',
            transportMode: 'in_app_only',
            configured: false,
            verified: false,
            status: 'not_configured',
            port: 443,
            secureMode: 'None',
            message: 'Demo Mode preview — Firebase Auth handles verification/reset emails over HTTPS; optional HTTPS email diagnostics run on the server.',
          },
          systemHealth: {
            databaseConnected: true,
            smtpStatus: 'not_configured',
            smtpConfigured: false,
            smtpVerified: false,
            uptimeSeconds: 3600,
          },
          categoryBreakdown: [
            { name: 'Hackathon', events: 1, registrations: 84 },
            { name: 'Workshop', events: 1, registrations: 41 },
          ],
          colleges: DEMO_COLLEGES,
          verificationRequests: [],
          organizerApprovals: [],
          roleRequests: [],
          users: [],
          events: DEMO_EVENTS,
          clubs: DEMO_CLUBS,
          announcements: [],
          certificates: DEMO_CERTIFICATES,
          reports: [],
          auditLogs: [],
        });
        return;
      }

      const res = await authFetch('/api/admin/overview');
      if (!res.ok) throw new Error('Platform Admin authorization required');
      setData(await res.json());
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Unable to load Platform Admin console', 'error');
    } finally {
      setLoading(false);
    }
  }, [isDemoMode, toast]);

  useEffect(() => {
    if (isAuthorized) {
      loadAdmin();
    } else {
      setLoading(false);
    }
  }, [isAuthorized, loadAdmin]);

  if (!isAuthorized) {
    return (
      <div className="rounded-2xl aurora-glass border border-[#FF7867]/40 p-8 text-center max-w-lg mx-auto my-12">
        <ShieldCheck className="w-8 h-8 text-[#FF7867] mx-auto mb-3" />
        <h2 className="text-lg font-bold text-[#F8F3FF]">Platform Admin Access Restricted</h2>
        <p className="text-sm text-[#CBBCE3] mt-2">
          This governance console is strictly reserved for Platform Administrators.
        </p>
      </div>
    );
  }

  const handleVerifySmtp = async () => {
    if (isDemoMode) {
      toast('SMTP diagnostics run against live server secrets.', 'info');
      return;
    }
    setVerifyingSmtp(true);
    try {
      const res = await authFetch('/api/admin/email/verify', { method: 'POST' });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || 'SMTP verification request failed');
      if (body.emailConfig) {
        setData((prev) => (prev ? { ...prev, emailConfig: body.emailConfig } : prev));
        toast(
          body.emailConfig.verified ? 'SMTP connection verified!' : body.emailConfig.message || 'SMTP check failed',
          body.emailConfig.verified ? 'success' : 'error',
        );
      }
    } catch (err) {
      toast(err instanceof Error ? err.message : 'SMTP verify failed', 'error');
    } finally {
      setVerifyingSmtp(false);
    }
  };

  const handleSendTestEmail = async () => {
    if (isDemoMode) {
      toast('SMTP email delivery requires Live Mode.', 'info');
      return;
    }
    setSendingTestEmail(true);
    try {
      const res = await authFetch('/api/admin/email/test', {
        method: 'POST',
        body: JSON.stringify({ to: testRecipient.trim() || undefined }),
      });
      const body = await res.json();
      if (body.emailConfig) {
        setData((prev) => (prev ? { ...prev, emailConfig: body.emailConfig } : prev));
      }
      if (!res.ok || !body.result?.sent) {
        toast(body.result?.message || body.error || 'Test email delivery failed', 'error');
        return;
      }
      toast('Test email delivered! Check your inbox.', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to send test email', 'error');
    } finally {
      setSendingTestEmail(false);
    }
  };

  const handleCollegeDecision = async (collegeId: number, status: 'under_review' | 'verified' | 'rejected' | 'suspended') => {
    if (isDemoMode) {
      toast('Demo Mode is read-only.', 'info');
      return;
    }
    const res = await authFetch(`/api/admin/colleges/${collegeId}/verify`, {
      method: 'PATCH',
      body: JSON.stringify({ status, reviewNotes: reviewNotesMap[collegeId] || '' }),
    });
    if (res.ok) {
      toast(`College status updated to ${status.replace('_', ' ')}.`, 'success');
      await loadAdmin();
    } else {
      const d = await res.json().catch(() => ({}));
      toast(d.error || 'Failed to update college verification', 'error');
    }
  };

  const handleOpenPrivateDoc = async (fileId: number, fileName: string) => {
    try {
      const res = await authFetch(`/api/files/${fileId}`);
      if (!res.ok) {
        toast('Could not open verification document.', 'error');
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName || `verification-doc-${fileId}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch {
      toast('Failed to fetch verification document.', 'error');
    }
  };

  const handleRoleChange = async (userId: number, role: UserRole) => {
    if (isDemoMode) return;
    const res = await authFetch(`/api/admin/users/${userId}/role`, {
      method: 'PATCH',
      body: JSON.stringify({ role }),
    });
    if (res.ok) {
      toast(`Primary role updated to ${role}.`, 'success');
      await loadAdmin();
    } else {
      const d = await res.json().catch(() => ({}));
      toast(d.error || 'Failed to update role', 'error');
    }
  };

  const handleMultiRoleToggle = async (u: AdminUser, roleToToggle: UserRole) => {
    if (isDemoMode || u.id === profile?.id) return;
    const current = new Set<UserRole>(u.authorizedRoles || [u.role]);
    if (roleToToggle === 'student') return; // always retained
    if (current.has(roleToToggle)) {
      current.delete(roleToToggle);
    } else {
      current.add(roleToToggle);
    }
    const nextRoles = Array.from(current);
    const primaryRole = nextRoles.includes(u.role) ? u.role : nextRoles[nextRoles.length - 1] || 'student';
    const res = await authFetch(`/api/admin/users/${u.id}/roles`, {
      method: 'PUT',
      body: JSON.stringify({ roles: nextRoles, primaryRole }),
    });
    if (res.ok) {
      toast(`Authorized roles updated for ${u.fullName}.`, 'success');
      await loadAdmin();
    } else {
      const d = await res.json().catch(() => ({}));
      toast(d.error || 'Failed to update multi-role permissions', 'error');
    }
  };

  const handleStatusToggle = async (u: AdminUser) => {
    if (isDemoMode) return;
    const next = u.accountStatus === 'suspended' ? 'active' : 'suspended';
    const ok = await confirm({
      title: `${next === 'suspended' ? 'Suspend' : 'Reactivate'} ${u.fullName}?`,
      message: next === 'suspended' ? 'Suspended accounts are immediately blocked from API access.' : 'Restore access for this user.',
      confirmLabel: next === 'suspended' ? 'Suspend User' : 'Reactivate',
      destructive: next === 'suspended',
    });
    if (!ok) return;
    const res = await authFetch(`/api/admin/users/${u.id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ accountStatus: next }),
    });
    if (res.ok) {
      toast(`User ${next}.`, 'success');
      await loadAdmin();
    } else {
      const d = await res.json().catch(() => ({}));
      toast(d.error || 'Failed to update status', 'error');
    }
  };

  const handleCreateGlobalAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isDemoMode) return;
    const res = await authFetch('/api/announcements', {
      method: 'POST',
      body: JSON.stringify({ ...globalAnn, isGlobal: true }),
    });
    if (res.ok) {
      toast('Global platform announcement published!', 'success');
      setGlobalAnn({ title: '', category: 'Important Updates', summary: '', content: '', isPinned: true });
      await loadAdmin();
    } else {
      const d = await res.json().catch(() => ({}));
      toast(d.error || 'Failed to publish global announcement', 'error');
    }
  };

  const handleProvisionCollegeAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isDemoMode) return;
    const res = await authFetch('/api/admin/college-admins/provision', {
      method: 'POST',
      body: JSON.stringify({
        email: provisionForm.email.trim(),
        collegeId: provisionForm.collegeId,
      }),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      toast(body.error || 'Failed to provision College Admin', 'error');
      return;
    }
    toast(`College Admin provisioned for ${body.user?.fullName || provisionForm.email}.`, 'success');
    setProvisionForm({ email: '', collegeId: 0 });
    await loadAdmin();
  };

  const exportCsv = async (type: 'events' | 'certificates' | 'registrations') => {
    if (isDemoMode) return;
    const res = await authFetch(`/api/exports/${type}`);
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `campusforge-${type}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#FF7867]">Platform Governance</p>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#F8F3FF] mt-1">Platform Admin Console</h1>
          <p className="text-sm text-[#CBBCE3] mt-1">
            Verify institutions, assign multi-role RBAC permissions, monitor platform trust, and audit SMTP/DB health.
          </p>
        </div>

        {data && (
          <span
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-semibold ${
              data.emailConfig.verified
                ? 'bg-emerald-500/15 border-emerald-400/35 text-emerald-300'
                : 'bg-[#B69CFF]/15 border-[#B69CFF]/35 text-[#E5D8FF]'
            }`}
          >
            <Mail className="w-3.5 h-3.5" />
            {data.emailConfig.verified
              ? `${data.emailConfig.provider || 'Email API'} Verified`
              : 'Firebase Auth Email + In-App Alerts Active'}
          </span>
        )}
      </div>

      {/* Section Sub-Nav */}
      <div className="flex flex-wrap gap-1.5 p-1 aurora-glass rounded-xl overflow-x-auto">
        {(
          [
            ['/platform-admin/dashboard', 'Dashboard', 'dashboard'],
            ['/platform-admin/verifications', 'Verifications', 'verifications'],
            ['/platform-admin/colleges', 'Colleges', 'colleges'],
            ['/platform-admin/users', 'Users', 'users'],
            ['/platform-admin/roles', 'Roles & RBAC', 'roles'],
            ['/platform-admin/organizer-approvals', 'Organizer Queue', 'organizer-approvals'],
            ['/platform-admin/clubs', 'Clubs', 'clubs'],
            ['/platform-admin/events', 'Events', 'events'],
            ['/platform-admin/moderation', 'Moderation', 'moderation'],
            ['/platform-admin/certificates', 'Certificates', 'certificates'],
            ['/platform-admin/announcements', 'Global Notices', 'announcements'],
            ['/platform-admin/analytics', 'Analytics', 'analytics'],
            ['/platform-admin/audit-logs', 'Audit Logs', 'audit-logs'],
            ['/platform-admin/system-health', 'System Health', 'system-health'],
          ] as [AppRoute, string, PlatformAdminSection][]
        ).map(([r, label, sec]) => (
          <button
            key={r}
            type="button"
            onClick={() => navigate(r)}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
              section === sec ? 'bg-gradient-to-r from-[#FF7867] to-[#FFB477] text-[#21152F]' : 'text-[#CBBCE3] hover:text-[#F8F3FF]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {loading || !data ? (
        <div className="h-64 rounded-2xl aurora-glass animate-pulse" />
      ) : section === 'dashboard' ? (
        <div className="space-y-6">
          <div className="grid grid-cols-2 md:grid-cols-5 gap-3.5">
            {[
              { label: 'Verified / Total Colleges', val: `${data.stats.verifiedCollegesCount} / ${data.stats.collegesCount}`, route: '/platform-admin/colleges' as AppRoute },
              { label: 'Pending Verifications', val: data.stats.pendingCollegesCount, route: '/platform-admin/verifications' as AppRoute },
              { label: 'Users', val: data.stats.usersCount, route: '/platform-admin/users' as AppRoute },
              { label: 'Events / Registrations', val: `${data.stats.eventsCount} / ${data.stats.registrationsCount}`, route: '/platform-admin/events' as AppRoute },
              { label: 'Valid Certificates', val: data.stats.certificatesIssuedCount, route: '/platform-admin/certificates' as AppRoute },
            ].map((stat) => (
              <button
                key={stat.label}
                type="button"
                onClick={() => navigate(stat.route)}
                className="text-left rounded-2xl aurora-glass p-4 hover:border-[#B69CFF]/45 transition-colors"
              >
                <div className="text-xs text-[#CBBCE3]">{stat.label}</div>
                <div className="text-xl font-bold font-mono tabular-nums text-[#B69CFF] mt-1">{stat.val}</div>
              </button>
            ))}
          </div>

          {data.categoryBreakdown.some((c) => c.events > 0) && (
            <div className="rounded-2xl aurora-glass p-5">
              <h2 className="text-sm font-bold text-[#F8F3FF] mb-3">Platform Activity by Event Category</h2>
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.categoryBreakdown.filter((c) => c.events > 0 || c.registrations > 0)}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(182,156,255,0.14)" />
                    <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#CBBCE3' }} />
                    <YAxis tick={{ fontSize: 11, fill: '#CBBCE3' }} allowDecimals={false} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#21152F',
                        border: '1px solid rgba(182,156,255,0.3)',
                        borderRadius: '12px',
                        color: '#F8F3FF',
                        fontSize: '12px',
                      }}
                    />
                    <Legend wrapperStyle={{ color: '#CBBCE3', fontSize: '12px' }} />
                    <Bar dataKey="events" fill="#B69CFF" radius={[6, 6, 0, 0]} />
                    <Bar dataKey="registrations" fill="#FF7867" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}
        </div>
      ) : section === 'colleges' || section === 'verifications' ? (
        <div className="space-y-4">
          <div className="rounded-2xl aurora-glass p-5 space-y-3">
            <h2 className="text-sm font-bold text-[#F8F3FF] flex items-center gap-2">
              <Building2 className="w-4 h-4 text-[#FF7867]" />
              College Verification Queue ({data.verificationRequests.length})
            </h2>
            {data.verificationRequests.length === 0 ? (
              <p className="text-xs text-[#CBBCE3]">No pending or historical college verification requests yet.</p>
            ) : (
              data.verificationRequests.map((vr) => (
                <div key={vr.id} className="rounded-xl bg-[#21152F]/65 border border-[#B69CFF]/15 p-4 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="text-xs font-semibold text-[#FF7867] uppercase">{vr.status.replace('_', ' ')}</div>
                      <h3 className="text-base font-bold text-[#F8F3FF]">
                        {vr.collegeName} {vr.collegeCity ? `· ${vr.collegeCity}` : ''}
                      </h3>
                      <p className="text-xs text-[#CBBCE3]">
                        Submitted by {vr.requesterName} ({vr.requesterEmail}) · Domain: {vr.officialDomain || 'None'}
                      </p>
                      {vr.notes && <p className="mt-1 text-xs text-[#F8F3FF]">Notes: {vr.notes}</p>}
                    </div>
                    {vr.documentFileId && (
                      <button
                        type="button"
                        onClick={() => handleOpenPrivateDoc(vr.documentFileId!, vr.documentName)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#302044] border border-[#B69CFF]/25 text-xs font-semibold text-[#B69CFF]"
                      >
                        <FileText className="w-3.5 h-3.5" /> Download Verification Doc
                      </button>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      placeholder="Reviewer notes..."
                      value={reviewNotesMap[vr.collegeId] ?? vr.reviewNotes}
                      onChange={(e) => setReviewNotesMap((p) => ({ ...p, [vr.collegeId]: e.target.value }))}
                      className="flex-1 min-w-[200px] h-9 px-3 rounded-lg border border-[#B69CFF]/25 bg-[#302044] text-xs text-[#F8F3FF] placeholder:text-[#9D8CB8]"
                    />
                    <button type="button" onClick={() => handleCollegeDecision(vr.collegeId, 'under_review')} className="px-3 py-1.5 rounded-lg border border-[#B69CFF]/25 bg-[#302044] text-xs font-semibold text-[#F8F3FF]">
                      Under Review
                    </button>
                    <button type="button" onClick={() => handleCollegeDecision(vr.collegeId, 'verified')} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 text-xs font-semibold">
                      <CheckCircle2 className="w-3.5 h-3.5" /> Approve & Verify
                    </button>
                    <button type="button" onClick={() => handleCollegeDecision(vr.collegeId, 'rejected')} className="px-3 py-1.5 rounded-lg bg-[#FF7867]/20 border border-[#FF7867]/40 text-[#FF7867] text-xs font-semibold">
                      Reject
                    </button>
                    <button type="button" onClick={() => handleCollegeDecision(vr.collegeId, 'suspended')} className="px-3 py-1.5 rounded-lg border border-[#FF7867]/35 text-[#FF7867] text-xs font-semibold">
                      Suspend
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="rounded-2xl aurora-glass p-5">
            <h3 className="text-sm font-bold text-[#F8F3FF] mb-3">All Registered Colleges ({data.colleges.length})</h3>
            {data.colleges.length === 0 ? (
              <p className="text-xs text-[#CBBCE3]">No colleges registered yet.</p>
            ) : (
              <div className="divide-y divide-[#B69CFF]/15 text-xs">
                {data.colleges.map((c) => (
                  <div key={c.id} className="py-3 flex items-center justify-between">
                    <div>
                      <span className="font-bold text-[#F8F3FF]">{c.name}</span>
                      <span className="ml-2 text-[#CBBCE3]">{c.city} · {c.domain}</span>
                    </div>
                    <span className={`font-semibold capitalize ${c.isVerified ? 'text-emerald-300' : 'text-[#FFB477]'}`}>
                      {c.verificationStatus.replace('_', ' ')}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : section === 'users' || section === 'roles' ? (
        <div className="rounded-2xl aurora-glass p-5 space-y-4 overflow-x-auto">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-[#F8F3FF] flex items-center gap-2">
                {section === 'roles' ? <KeyRound className="w-4 h-4 text-[#FFB477]" /> : <Users className="w-4 h-4 text-[#B69CFF]" />}
                {section === 'roles' ? 'Multi-Role RBAC Assignment Matrix' : `Platform Users (${data.users.length})`}
              </h2>
              <p className="text-xs text-[#CBBCE3]">
                Assign one or more authorized workspaces per user. Administrative access is strictly verified server-side.
              </p>
            </div>
            <input
              type="search"
              placeholder="Filter by name or email..."
              value={userSearch}
              onChange={(e) => setUserSearch(e.target.value)}
              className={`w-64 text-xs ${INPUT_CLS}`}
            />
          </div>

          <form onSubmit={handleProvisionCollegeAdmin} className="rounded-xl bg-[#21152F]/65 border border-[#B69CFF]/20 p-4 flex flex-wrap items-end gap-3">
            <div className="flex-1 min-w-[200px]">
              <label className="block text-[11px] font-semibold text-[#CBBCE3] mb-1">Provision Verified College Admin (by Registered Email)</label>
              <input
                type="email"
                required
                placeholder="admin@college.edu"
                value={provisionForm.email}
                onChange={(e) => setProvisionForm((p) => ({ ...p, email: e.target.value }))}
                className={`w-full text-xs ${INPUT_CLS}`}
              />
            </div>
            <div className="min-w-[200px]">
              <label className="block text-[11px] font-semibold text-[#CBBCE3] mb-1">Assign Institution</label>
              <select
                required
                value={provisionForm.collegeId || ''}
                onChange={(e) => setProvisionForm((p) => ({ ...p, collegeId: Number(e.target.value) }))}
                className={`w-full text-xs ${INPUT_CLS}`}
              >
                <option value="">Select college...</option>
                {data.colleges.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.verificationStatus})
                  </option>
                ))}
              </select>
            </div>
            <button
              type="submit"
              className="h-10 px-4 rounded-xl bg-gradient-to-r from-[#FF7867] to-[#FFB477] text-[#21152F] text-xs font-semibold whitespace-nowrap"
            >
              Provision College Admin
            </button>
          </form>

          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#B69CFF]/15 text-[#CBBCE3]">
              <tr>
                <th className="py-3 px-3">User</th>
                <th className="py-3 px-3">College</th>
                <th className="py-3 px-3">Primary Role</th>
                <th className="py-3 px-3">Authorized Workspaces (Multi-Role)</th>
                <th className="py-3 px-3 text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#B69CFF]/15">
              {data.users
                .filter((u) => `${u.fullName} ${u.email} ${u.collegeName}`.toLowerCase().includes(userSearch.toLowerCase()))
                .map((u) => (
                  <tr key={u.id}>
                    <td className="py-3 px-3">
                      <p className="font-semibold text-[#F8F3FF]">{u.fullName}</p>
                      <p className="text-[#CBBCE3]">{u.email}</p>
                    </td>
                    <td className="py-3 px-3 text-[#CBBCE3]">{u.collegeName || 'Unassigned'}</td>
                    <td className="py-3 px-3">
                      <select
                        value={u.role}
                        disabled={u.id === profile?.id}
                        onChange={(e) => handleRoleChange(u.id, e.target.value as UserRole)}
                        className="h-8 px-2 rounded-lg border border-[#B69CFF]/25 bg-[#21152F] text-xs font-medium text-[#F8F3FF]"
                      >
                        {ALL_ROLES.map((r) => (
                          <option key={r} value={r}>
                            {r}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="py-3 px-3">
                      <div className="flex flex-wrap gap-2">
                        {ALL_ROLES.map((r) => {
                          const checked = (u.authorizedRoles || [u.role]).includes(r);
                          return (
                            <label key={r} className="inline-flex items-center gap-1 text-[11px] text-[#CBBCE3]">
                              <input
                                type="checkbox"
                                checked={checked}
                                disabled={r === 'student' || u.id === profile?.id}
                                onChange={() => handleMultiRoleToggle(u, r)}
                                className="accent-[#B69CFF]"
                              />
                              <span>{r.replace(/_/g, ' ')}</span>
                            </label>
                          );
                        })}
                      </div>
                    </td>
                    <td className="py-3 px-3 text-right">
                      {u.id !== profile?.id ? (
                        <button
                          type="button"
                          onClick={() => handleStatusToggle(u)}
                          className="px-3 py-1 rounded-lg border border-[#FF7867]/35 text-xs font-semibold text-[#FF7867] hover:bg-[#FF7867]/15"
                        >
                          {u.accountStatus === 'suspended' ? 'Reactivate' : 'Suspend'}
                        </button>
                      ) : (
                        <span className="text-emerald-300 font-semibold">Active (You)</span>
                      )}
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      ) : section === 'organizer-approvals' ? (
        <div className="space-y-6">
          <div className="rounded-2xl aurora-glass p-5 space-y-3">
            <h2 className="text-base font-bold text-[#F8F3FF] flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-[#FFB477]" /> Cross-College Role Applications (Faculty / Organizer / Coordinator) ({(data.roleRequests || []).length})
            </h2>
            {(data.roleRequests || []).length === 0 ? (
              <p className="text-xs text-[#CBBCE3]">No role applications submitted via the Role Request Center yet.</p>
            ) : (
              (data.roleRequests || []).map((rq) => (
                <div key={rq.id} className="rounded-xl bg-[#21152F]/70 border border-[#B69CFF]/15 p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div>
                    <p className="font-bold text-[#F8F3FF]">
                      {rq.applicantName} <span className="font-normal text-[#CBBCE3]">({rq.applicantEmail})</span>
                    </p>
                    <p className="text-[#CBBCE3]">
                      {rq.collegeName} · <span className="capitalize text-[#FFB477] font-semibold">{rq.requestedRole.replace('_', ' ')}</span>
                      {rq.department ? ` · ${rq.department}` : ''} · Status: <span className="capitalize font-semibold">{rq.status}</span>
                    </p>
                    {rq.verificationNote && <p className="text-[#CBBCE3] mt-0.5">{rq.verificationNote}</p>}
                  </div>
                  {rq.status === 'pending' && (
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={async () => {
                          if (isDemoMode) return;
                          const res = await authFetch(`/api/college-admin/role-requests/${rq.id}`, {
                            method: 'PATCH',
                            body: JSON.stringify({ status: 'approved' }),
                          });
                          if (res.ok) {
                            toast('Role request approved.', 'success');
                            await loadAdmin();
                          }
                        }}
                        className="px-3 py-1.5 rounded-lg bg-emerald-500/20 border border-emerald-400/35 text-emerald-300 font-semibold"
                      >
                        Approve
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          if (isDemoMode) return;
                          const res = await authFetch(`/api/college-admin/role-requests/${rq.id}`, {
                            method: 'PATCH',
                            body: JSON.stringify({ status: 'rejected' }),
                          });
                          if (res.ok) {
                            toast('Role request rejected.', 'info');
                            await loadAdmin();
                          }
                        }}
                        className="px-3 py-1.5 rounded-lg bg-[#FF7867]/20 border border-[#FF7867]/35 text-[#FF7867] font-semibold"
                      >
                        Reject
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>

          <div className="rounded-2xl aurora-glass p-5 space-y-3">
            <h2 className="text-base font-bold text-[#F8F3FF] flex items-center gap-2">
              <UserCheck className="w-4 h-4 text-[#FF7867]" /> College Staff Memberships ({(data.organizerApprovals || []).length})
            </h2>
            {(data.organizerApprovals || []).length === 0 ? (
              <p className="text-xs text-[#CBBCE3]">No organizer, faculty, or club coordinator memberships recorded.</p>
            ) : (
              (data.organizerApprovals || []).map((oa) => (
                <div key={oa.id} className="rounded-xl bg-[#21152F]/70 border border-[#B69CFF]/15 p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div>
                    <p className="font-bold text-[#F8F3FF]">
                      {oa.userName} <span className="font-normal text-[#CBBCE3]">({oa.userEmail})</span>
                    </p>
                    <p className="text-[#CBBCE3]">
                      {oa.collegeName} · <span className="capitalize">{oa.membershipRole.replace('_', ' ')}</span> · Status:{' '}
                      <span className="text-[#FFB477] font-semibold capitalize">{oa.status}</span>
                    </p>
                  </div>
                  {oa.status !== 'approved' && (
                    <button
                      type="button"
                      onClick={async () => {
                        if (isDemoMode) return;
                        const res = await authFetch(`/api/college-admin/memberships/${oa.id}`, {
                          method: 'PATCH',
                          body: JSON.stringify({ status: 'approved', membershipRole: oa.membershipRole }),
                        });
                        if (res.ok) {
                          toast('Member access approved.', 'success');
                          await loadAdmin();
                        }
                      }}
                      className="px-3 py-1.5 rounded-lg bg-emerald-500/20 border border-emerald-400/35 text-emerald-300 font-semibold"
                    >
                      Approve Access
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      ) : section === 'events' ? (
        <div className="rounded-2xl aurora-glass p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-[#F8F3FF]">Platform Events ({data.events.length})</h2>
            <div className="flex gap-2">
              <button type="button" onClick={() => exportCsv('events')} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#B69CFF]/25 text-xs font-semibold text-[#F8F3FF]">
                <FileSpreadsheet className="w-3.5 h-3.5" /> Export Events CSV
              </button>
              <button type="button" onClick={() => exportCsv('registrations')} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#B69CFF]/25 text-xs font-semibold text-[#F8F3FF]">
                <FileSpreadsheet className="w-3.5 h-3.5" /> Export Registrations CSV
              </button>
            </div>
          </div>
          {data.events.length === 0 ? (
            <p className="text-xs text-[#CBBCE3]">No events created across the platform yet.</p>
          ) : (
            <div className="divide-y divide-[#B69CFF]/15 text-xs">
              {data.events.map((e) => (
                <div key={e.id} className="py-3 flex items-center justify-between">
                  <div>
                    <p className="font-bold text-[#F8F3FF]">{e.title}</p>
                    <p className="text-[#CBBCE3]">
                      {e.collegeName} · {e.category} · {e.format} · {e.eventDate}
                    </p>
                  </div>
                  <span className="font-semibold text-[#B69CFF]">{e.status}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : section === 'certificates' ? (
        <div className="rounded-2xl aurora-glass p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-[#F8F3FF] flex items-center gap-2">
              <Award className="w-4 h-4 text-[#FF7867]" /> Issued Certificates Registry ({data.certificates.length})
            </h2>
            <button type="button" onClick={() => exportCsv('certificates')} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#B69CFF]/25 text-xs font-semibold text-[#F8F3FF]">
              <FileSpreadsheet className="w-3.5 h-3.5" /> Export CSV
            </button>
          </div>
          {data.certificates.length === 0 ? (
            <p className="text-xs text-[#CBBCE3]">No certificates issued yet.</p>
          ) : (
            data.certificates.map((c) => (
              <div key={c.id} className="rounded-xl bg-[#21152F]/65 border border-[#B69CFF]/15 p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div>
                  <span className="font-mono font-bold text-[#B69CFF]">{c.certificateCode}</span>
                  <span className="ml-2 font-semibold text-[#F8F3FF]">{c.recipientName}</span>
                  <span className="ml-2 text-[#CBBCE3]">{c.eventTitle} · {c.collegeName}</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className={c.status === 'valid' ? 'text-emerald-300 font-semibold' : 'text-[#FF7867] font-semibold'}>
                    {c.status.toUpperCase()}
                  </span>
                  {c.status === 'valid' && !isDemoMode && (
                    <button
                      type="button"
                      onClick={async () => {
                        const ok = await confirm({
                          title: `Revoke ${c.certificateCode}?`,
                          message: 'Revoked certificates will immediately display as REVOKED on /verify.',
                          confirmLabel: 'Revoke Certificate',
                          destructive: true,
                        });
                        if (!ok) return;
                        const res = await authFetch(`/api/certificates/${c.id}/revoke`, {
                          method: 'POST',
                          body: JSON.stringify({ reason: 'Revoked by Platform Administrator' }),
                        });
                        if (res.ok) {
                          toast('Certificate revoked.', 'info');
                          await loadAdmin();
                        } else {
                          toast('Failed to revoke certificate.', 'error');
                        }
                      }}
                      className="px-2.5 py-1 rounded-lg border border-[#FF7867]/35 text-[#FF7867] hover:bg-[#FF7867]/15 font-semibold"
                    >
                      Revoke
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      ) : section === 'clubs' ? (
        <div className="rounded-2xl aurora-glass p-5 space-y-2">
          <h2 className="text-base font-bold text-[#F8F3FF]">All Campus Clubs ({data.clubs.length})</h2>
          {data.clubs.length === 0 ? (
            <p className="text-xs text-[#CBBCE3]">No clubs created yet.</p>
          ) : (
            data.clubs.map((c) => (
              <div key={c.id} className="flex justify-between items-center py-2.5 border-b border-[#B69CFF]/15 text-xs">
                <div>
                  <span className="font-bold text-[#F8F3FF]">{c.name}</span>
                  <span className="ml-2 text-[#CBBCE3]">
                    {c.collegeName} · {c.category} · Lead: {c.coordinatorName || c.presidentName}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    if (isDemoMode) return;
                    await authFetch(`/api/admin/clubs/${c.id}`, { method: 'DELETE' });
                    toast('Club deleted.', 'info');
                    await loadAdmin();
                  }}
                  className="p-1.5 text-[#FF7867] hover:bg-[#FF7867]/15 rounded-lg"
                  aria-label="Delete club"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))
          )}
        </div>
      ) : section === 'announcements' ? (
        <div className="grid lg:grid-cols-2 gap-6">
          <form onSubmit={handleCreateGlobalAnnouncement} className="rounded-2xl aurora-glass p-6 space-y-3">
            <h2 className="text-base font-bold text-[#F8F3FF] flex items-center gap-2">
              <Megaphone className="w-4 h-4 text-[#FF7867]" /> Publish Global Announcement
            </h2>
            <input
              required
              type="text"
              placeholder="Announcement Headline *"
              value={globalAnn.title}
              onChange={(e) => setGlobalAnn((p) => ({ ...p, title: e.target.value }))}
              className={`w-full ${INPUT_CLS}`}
            />
            <input
              required
              type="text"
              placeholder="Summary *"
              value={globalAnn.summary}
              onChange={(e) => setGlobalAnn((p) => ({ ...p, summary: e.target.value }))}
              className={`w-full ${INPUT_CLS}`}
            />
            <textarea
              required
              rows={4}
              placeholder="Global message across all campuses..."
              value={globalAnn.content}
              onChange={(e) => setGlobalAnn((p) => ({ ...p, content: e.target.value }))}
              className="w-full p-3 rounded-xl border border-[#B69CFF]/25 bg-[#21152F]/75 text-sm text-[#F8F3FF]"
            />
            <button type="submit" className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-[#FF7867] to-[#FFB477] text-[#21152F] text-xs font-semibold">
              <Plus className="w-4 h-4" /> Publish Global Notice
            </button>
          </form>

          <div className="rounded-2xl aurora-glass p-6 space-y-2">
            <h3 className="text-sm font-bold text-[#F8F3FF]">Platform Announcements ({data.announcements.length})</h3>
            {data.announcements.length === 0 ? (
              <p className="text-xs text-[#CBBCE3]">No announcements published yet.</p>
            ) : (
              data.announcements.map((a) => (
                <div key={a.id} className="flex justify-between items-center py-2.5 border-b border-[#B69CFF]/15 text-xs">
                  <div>
                    <span className="font-semibold text-[#F8F3FF]">{a.title}</span>
                    {a.isGlobal && <span className="ml-2 text-[#FFB477] font-semibold">(Global)</span>}
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      if (isDemoMode) return;
                      await authFetch(`/api/admin/announcements/${a.id}`, { method: 'DELETE' });
                      toast('Announcement deleted.', 'info');
                      await loadAdmin();
                    }}
                    className="p-1 text-[#FF7867]"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      ) : section === 'moderation' || section === 'reports' ? (
        <div className="rounded-2xl aurora-glass divide-y divide-[#B69CFF]/15">
          {data.reports.length === 0 ? (
            <p className="p-6 text-xs text-[#CBBCE3]">No moderation reports submitted.</p>
          ) : (
            data.reports.map((rep) => (
              <div key={rep.id} className="p-4 flex items-center justify-between gap-3 text-xs">
                <div>
                  <p className="font-semibold text-[#F8F3FF]">
                    {rep.targetType} #{rep.targetId} · Reported by {rep.reporterName}
                  </p>
                  <p className="text-[#CBBCE3] mt-0.5">{rep.reason}</p>
                </div>
                {rep.status === 'open' && (
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={async () => {
                        await authFetch(`/api/admin/reports/${rep.id}`, {
                          method: 'PATCH',
                          body: JSON.stringify({ status: 'dismissed', removeTarget: false }),
                        });
                        await loadAdmin();
                      }}
                      className="px-3 py-1 rounded-lg border border-[#B69CFF]/25 text-[#F8F3FF]"
                    >
                      Dismiss
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await authFetch(`/api/admin/reports/${rep.id}`, {
                          method: 'PATCH',
                          body: JSON.stringify({ status: 'resolved', removeTarget: true }),
                        });
                        await loadAdmin();
                      }}
                      className="px-3 py-1 rounded-lg bg-[#FF7867] text-[#21152F] font-semibold"
                    >
                      Remove Content
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      ) : section === 'analytics' ? (
        <div className="rounded-2xl aurora-glass p-5 space-y-4">
          <h2 className="text-base font-bold text-[#F8F3FF] flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-[#B69CFF]" /> Platform-Wide Category Analytics
          </h2>
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.categoryBreakdown}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(182,156,255,0.14)" />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#CBBCE3' }} />
                <YAxis tick={{ fontSize: 11, fill: '#CBBCE3' }} allowDecimals={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#21152F',
                    border: '1px solid rgba(182,156,255,0.3)',
                    borderRadius: '12px',
                    color: '#F8F3FF',
                    fontSize: '12px',
                  }}
                />
                <Legend wrapperStyle={{ color: '#CBBCE3', fontSize: '12px' }} />
                <Bar dataKey="events" fill="#B69CFF" radius={[6, 6, 0, 0]} />
                <Bar dataKey="registrations" fill="#FF7867" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      ) : section === 'system-health' ? (
        <div className="space-y-5">
          <div className="grid sm:grid-cols-3 gap-4">
            <div className="rounded-2xl aurora-glass p-5">
              <div className="flex items-center gap-2 text-xs text-[#CBBCE3]">
                <Database className="w-4 h-4 text-emerald-300" /> Cloud SQL PostgreSQL
              </div>
              <p className="mt-2 text-lg font-bold text-emerald-300">
                {data.systemHealth?.databaseConnected ? 'Connected & Healthy' : 'Unavailable'}
              </p>
            </div>
            <div className="rounded-2xl aurora-glass p-5">
              <div className="flex items-center gap-2 text-xs text-[#CBBCE3]">
                <Mail className="w-4 h-4 text-[#B69CFF]" /> Auth &amp; Notification Email
              </div>
              <p className="mt-2 text-lg font-bold text-[#F8F3FF]">
                {data.emailConfig.verified ? 'HTTPS Email Active' : 'Firebase Auth + In-App'}
              </p>
            </div>
            <div className="rounded-2xl aurora-glass p-5">
              <div className="flex items-center gap-2 text-xs text-[#CBBCE3]">
                <Activity className="w-4 h-4 text-[#FFB477]" /> API Process Uptime
              </div>
              <p className="mt-2 text-lg font-bold font-mono text-[#FFB477]">
                {data.systemHealth?.uptimeSeconds ?? 0}s
              </p>
            </div>
          </div>

          <div className="rounded-2xl aurora-glass p-5 space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-sm font-bold text-[#F8F3FF]">
                  <Mail className="w-4 h-4 text-[#B69CFF]" />
                  <span>Auth Email &amp; Optional Transactional Delivery</span>
                </div>
                <p className="text-xs text-[#CBBCE3]">
                  Auth Emails: <strong className="text-emerald-300">Firebase Auth (HTTPS)</strong> ·
                  Alerts Transport: <strong className="text-[#F8F3FF]">{data.emailConfig.provider || 'Firebase Auth + In-App Only'}</strong> ·
                  Mode: <strong className="text-[#F8F3FF]">{data.emailConfig.secureMode || 'HTTPS'}</strong>
                </p>
                {data.emailConfig.message && (
                  <p className={`text-xs mt-1 ${data.emailConfig.verified ? 'text-emerald-300' : 'text-[#CBBCE3]'}`}>
                    {data.emailConfig.message}
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="email"
                  value={testRecipient}
                  onChange={(e) => setTestRecipient(e.target.value)}
                  placeholder={profile?.email || 'Test recipient email...'}
                  className="h-9 px-3 rounded-xl border border-[#B69CFF]/25 bg-[#21152F]/75 text-xs text-[#F8F3FF] placeholder:text-[#9D8CB8] w-52"
                />
                <button
                  type="button"
                  disabled={verifyingSmtp}
                  onClick={handleVerifySmtp}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#B69CFF]/30 bg-[#302044] text-xs font-semibold text-[#F8F3FF] hover:border-[#B69CFF]/60"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${verifyingSmtp ? 'animate-spin' : ''}`} />
                  {verifyingSmtp ? 'Checking...' : 'Check Email Transport'}
                </button>
                <button
                  type="button"
                  disabled={sendingTestEmail}
                  onClick={handleSendTestEmail}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-gradient-to-r from-[#FF7867] to-[#FFB477] text-[#21152F] text-xs font-semibold"
                >
                  <Send className="w-3.5 h-3.5" />
                  {sendingTestEmail ? 'Sending...' : 'Send Test Email'}
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* audit-logs */
        <div className="rounded-2xl aurora-glass p-5 space-y-2">
          <h2 className="text-sm font-bold text-[#F8F3FF] flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-[#B69CFF]" /> Recent Governance Audit Logs ({data.auditLogs.length})
          </h2>
          {data.auditLogs.length === 0 ? (
            <p className="text-xs text-[#CBBCE3]">Audit events appear automatically as colleges, events, and certificates are managed.</p>
          ) : (
            <div className="divide-y divide-[#B69CFF]/15 text-xs">
              {data.auditLogs.map((log) => (
                <div key={log.id} className="py-2.5 flex flex-wrap justify-between gap-2">
                  <div>
                    <span className="font-mono font-semibold text-[#B69CFF]">{log.action}</span>
                    <span className="ml-2 text-[#CBBCE3]">
                      {log.actorEmail} ({log.actorRole})
                    </span>
                  </div>
                  <span className="font-mono text-[#CBBCE3] tabular-nums">{log.createdAt.slice(0, 19).replace('T', ' ')}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
