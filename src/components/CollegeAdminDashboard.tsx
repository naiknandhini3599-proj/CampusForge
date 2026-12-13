import { useCallback, useEffect, useState } from 'react';
import {
  BarChart3,
  Building2,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  FileSpreadsheet,
  GraduationCap,
  History,
  KeyRound,
  Megaphone,
  Plus,
  ShieldCheck,
  Upload,
  UserCheck,
  Users,
} from 'lucide-react';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useAuth } from '../context/AuthContext';
import { useDemo } from '../context/DemoContext';
import { authFetch } from '../lib/firebase';
import { DEMO_CLUBS, DEMO_COLLEGES, DEMO_EVENTS } from '../data/demoSampleData';
import type {
  AppRoute,
  CampusAnnouncement,
  CollegeItem,
  EventProposalItem,
  OrganizerPermissionsInfo,
} from '../types';

export type CollegeAdminSection =
  | 'dashboard'
  | 'profile'
  | 'verification'
  | 'students'
  | 'faculty'
  | 'role-requests'
  | 'organizers'
  | 'applications'
  | 'permissions'
  | 'coordinators'
  | 'clubs'
  | 'events'
  | 'approvals'
  | 'policies'
  | 'announcements'
  | 'reports'
  | 'analytics'
  | 'audit';

interface VerificationStatusItem {
  id: number;
  collegeId: number;
  status: string;
  reviewNotes: string;
  documentName: string;
  createdAt: string;
  college: CollegeItem | null;
}

interface CollegeMembershipRow {
  id: number;
  collegeId: number;
  userId: number;
  membershipRole: string;
  status: string;
  department: string;
  verificationNote: string;
  userName?: string;
  userEmail?: string;
  userRole?: string;
  permissions?: OrganizerPermissionsInfo | null;
  college?: CollegeItem | null;
}

interface CollegeEventRow {
  id: number;
  title: string;
  category: string;
  format: string;
  status: string;
  eventDate: string;
  eventTime: string;
  venue: string;
  maxCapacity: number;
  creatorName?: string;
  clubName?: string;
  registrationCount?: number;
  attendanceCount?: number;
  reviewNotes?: string;
}

interface CollegeClubRow {
  id: number;
  name: string;
  category: string;
  description: string;
  meetingSchedule: string;
  coordinatorId?: number | null;
  coordinatorName?: string;
  facultyAdvisorId?: number | null;
  facultyAdvisorName?: string;
}

interface AuditRow {
  id: number;
  actorEmail: string;
  actorRole: string;
  action: string;
  entityType: string;
  createdAt: string;
}

const INPUT_CLS =
  'h-10 px-3 rounded-xl border border-[#B69CFF]/25 bg-[#21152F]/75 text-[#F8F3FF] placeholder:text-[#9D8CB8] focus:outline-none focus:border-[#B69CFF]';

const TEXTAREA_CLS =
  'w-full p-3 rounded-xl border border-[#B69CFF]/25 bg-[#21152F]/75 text-sm text-[#F8F3FF] placeholder:text-[#9D8CB8] focus:outline-none focus:border-[#B69CFF]';

export function CollegeAdminDashboard({
  section = 'dashboard',
  navigate,
}: {
  section?: CollegeAdminSection;
  navigate: (route: AppRoute) => void;
}) {
  const { profile, refreshProfile, toast } = useAuth();
  const { isDemoMode } = useDemo();

  const [loading, setLoading] = useState(true);
  const [verifiedColleges, setVerifiedColleges] = useState<CollegeItem[]>([]);
  const [myMemberships, setMyMemberships] = useState<CollegeMembershipRow[]>([]);
  const [myVerifications, setMyVerifications] = useState<VerificationStatusItem[]>([]);
  const [managedOverview, setManagedOverview] = useState<{
    college: CollegeItem | null;
    students?: {
      id: number;
      fullName: string;
      email: string;
      department: string;
      course?: string;
      academicYear?: string;
      studentIdNumber?: string;
      accountStatus: string;
    }[];
    faculty?: {
      id: number;
      fullName: string;
      email: string;
      department: string;
      accountStatus: string;
    }[];
    roleRequests?: {
      id: number;
      userId: number;
      requestedRole: string;
      department: string;
      designation: string;
      academicIdNumber: string;
      verificationNote: string;
      documentFileId: number | null;
      documentName: string;
      status: string;
      reviewNotes: string;
      createdAt: string;
      applicantName: string;
      applicantEmail: string;
    }[];
    facultyEventAssignments?: {
      id: number;
      eventId: number;
      facultyId: number;
      roleLabel: string;
      facultyName: string;
    }[];
    memberships: CollegeMembershipRow[];
    events: CollegeEventRow[];
    clubs: CollegeClubRow[];
    proposals: EventProposalItem[];
    announcements: CampusAnnouncement[];
    auditLogs: AuditRow[];
    policies?: {
      approvalPolicy?: {
        workflowType: 'standard' | 'faculty_then_admin' | 'coordinator_then_faculty_admin' | 'direct_admin';
        requireFacultyAdvisorForClubs: boolean;
        requireFacultyApprovalForClubEvents: boolean;
        allowOrganizerDirectPublish: boolean;
        allowCoordinatorVolunteerSelection: boolean;
      } | null;
      clubHierarchyPolicy?: {
        allowClubMemberJoinAutoApprove: boolean;
        allowCoordinatorPromoteVolunteerLeader: boolean;
        requireFacultyForVolunteerLeader: boolean;
      } | null;
    };
    volunteerTeams?: { id: number; name: string; locationArea: string }[];
    volunteerLeaders?: { id: number; teamId: number; userId: number; title: string; userName: string; teamName: string }[];
    eventApprovals?: { id: number; eventId: number; stage: string; decision: string; comments: string; reviewerName: string; createdAt: string }[];
    attendanceSummary?: {
      eventPresentCount: number;
      volunteerVerifiedCount: number;
      clubActivityPresentCount: number;
      recentAuditLogs?: { id: number; attendanceType: string; targetUserName: string; editorName: string; previousStatus: string; newStatus: string; reason: string; createdAt: string }[];
    };
  } | null>(null);

  const [reviewNotesMap, setReviewNotesMap] = useState<Record<number, string>>({});
  const [overrideFacultyMap, setOverrideFacultyMap] = useState<Record<number, boolean>>({});
  const [proposalNotesMap, setProposalNotesMap] = useState<Record<number, string>>({});
  const [roleReqNotesMap, setRoleReqNotesMap] = useState<Record<number, string>>({});
  const [studentSearch, setStudentSearch] = useState('');
  const [facultyAssignForm, setFacultyAssignForm] = useState({ eventId: 0, facultyId: 0, roleLabel: 'Faculty Advisor' });
  const [volLeaderForm, setVolLeaderForm] = useState({ teamId: 0, userId: 0, title: 'Volunteer Leader' });
  const [policyForm, setPolicyForm] = useState({
    workflowType: 'standard' as 'standard' | 'faculty_then_admin' | 'coordinator_then_faculty_admin' | 'direct_admin',
    requireFacultyAdvisorForClubs: false,
    requireFacultyApprovalForClubEvents: false,
    allowOrganizerDirectPublish: false,
    allowCoordinatorVolunteerSelection: true,
    allowClubMemberJoinAutoApprove: false,
    allowCoordinatorPromoteVolunteerLeader: true,
    requireFacultyForVolunteerLeader: false,
  });

  // Register new college form
  const [regForm, setRegForm] = useState({
    name: '',
    shortCode: '',
    domain: '',
    city: '',
    state: '',
    country: 'India',
    website: '',
    description: '',
    notes: '',
    documentFileId: null as number | null,
    documentName: '',
  });
  const [uploadingDoc, setUploadingDoc] = useState(false);

  // Request organizer/coordinator membership in existing verified college
  const [joinForm, setJoinForm] = useState({
    collegeId: 0,
    requestedRole: 'college_organizer',
    department: profile?.department || '',
    verificationNote: '',
  });

  // Edit managed college profile
  const [editCollege, setEditCollege] = useState({
    description: '',
    city: '',
    state: '',
    country: '',
    website: '',
    shortCode: '',
  });

  // Create Club form
  const [clubForm, setClubForm] = useState({
    name: '',
    category: 'Technical Clubs',
    description: '',
    meetingSchedule: '',
    coordinatorId: 0,
  });

  // College announcement form
  const [annForm, setAnnForm] = useState({
    title: '',
    category: 'College Notices',
    summary: '',
    content: '',
    isPinned: false,
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      if (isDemoMode) {
        setVerifiedColleges(DEMO_COLLEGES);
        setManagedOverview({
          college: DEMO_COLLEGES[0],
          memberships: [
            {
              id: 9901,
              collegeId: DEMO_COLLEGES[0].id,
              userId: 9998,
              membershipRole: 'college_organizer',
              status: 'pending',
              department: 'Computer Engineering',
              verificationNote: 'Sample Faculty Advisor request (DEMO)',
              userName: 'Demo Organizer Applicant',
              userEmail: 'applicant@example.edu',
            },
            {
              id: 9902,
              collegeId: DEMO_COLLEGES[0].id,
              userId: 9997,
              membershipRole: 'college_organizer',
              status: 'approved',
              department: 'AI & Robotics',
              verificationNote: 'Verified Organizer (DEMO)',
              userName: 'Priya Sharma (DEMO)',
              userEmail: 'priya.organizer@example.edu',
              permissions: {
                canCreateEvents: true,
                canPublishDirectly: false,
                canManageVolunteers: true,
                canIssueCertificates: true,
                canManageClubs: false,
                canVerifyAttendance: true,
                isFacultyCoordinator: true,
                status: 'active',
              },
            },
          ],
          events: DEMO_EVENTS.map((e) => ({
            id: e.id,
            title: e.title,
            category: e.category,
            format: e.format,
            status: e.status,
            eventDate: e.eventDate,
            eventTime: e.eventTime,
            venue: e.venue,
            maxCapacity: e.maxCapacity,
            creatorName: e.organizer,
            registrationCount: e.registeredCount,
            attendanceCount: e.attendedCount ?? 0,
          })),
          clubs: DEMO_CLUBS.map((c) => ({
            id: c.id,
            name: c.name,
            category: c.category,
            description: c.description,
            meetingSchedule: c.meetingSchedule,
            coordinatorName: c.presidentName,
          })),
          proposals: [],
          announcements: [],
          auditLogs: [],
          students: [
            {
              id: 9999,
              fullName: 'Aarav Mehta (DEMO)',
              email: 'student.demo@campusforge.app',
              department: 'Computer Science & Engineering',
              course: 'B.Tech CSE',
              academicYear: '3rd Year',
              studentIdNumber: 'CF-2026-104',
              accountStatus: 'active',
            },
          ],
          faculty: [
            {
              id: 9996,
              fullName: 'Dr. Kavita Iyer (DEMO)',
              email: 'faculty.demo@campusforge.app',
              department: 'Computer Science & AI',
              accountStatus: 'active',
            },
          ],
          roleRequests: [
            {
              id: 9401,
              userId: 9998,
              requestedRole: 'faculty',
              department: 'Data Science',
              designation: 'Assistant Professor',
              academicIdNumber: 'FAC-402',
              verificationNote: 'Faculty supervisor for capstone track (DEMO)',
              documentFileId: null,
              documentName: '',
              status: 'pending',
              reviewNotes: '',
              createdAt: new Date().toISOString(),
              applicantName: 'Prof. Rohan Nair (DEMO)',
              applicantEmail: 'rohan.nair@example.edu',
            },
          ],
          facultyEventAssignments: [],
        });
        return;
      }

      const [colRes, myRes] = await Promise.all([
        fetch('/api/colleges'),
        authFetch('/api/colleges/my/status'),
      ]);

      if (colRes.ok) {
        const d = await colRes.json();
        setVerifiedColleges(d.colleges || []);
      }
      if (myRes.ok) {
        const d = await myRes.json();
        setMyMemberships(d.memberships || []);
        setMyVerifications(d.verificationRequests || []);
      }

      if (profile && ['college_admin', 'platform_admin'].includes(profile.role)) {
        const ovRes = await authFetch('/api/college-admin/overview');
        if (ovRes.ok) {
          const ov = await ovRes.json();
          setManagedOverview(ov);
          if (ov.policies?.approvalPolicy && ov.policies?.clubHierarchyPolicy) {
            setPolicyForm({
              ...ov.policies.approvalPolicy,
              ...ov.policies.clubHierarchyPolicy,
            });
          }
          if (ov.college) {
            setEditCollege({
              description: ov.college.description || '',
              city: ov.college.city || '',
              state: ov.college.state || '',
              country: ov.college.country || '',
              website: ov.college.website || '',
              shortCode: ov.college.shortCode || '',
            });
          }
        }
      }
    } catch {
      toast('Could not load college administration data.', 'error');
    } finally {
      setLoading(false);
    }
  }, [isDemoMode, profile, toast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleUploadVerificationDoc = async (file: File) => {
    if (isDemoMode) {
      toast('Document upload requires Live Mode.', 'info');
      return;
    }
    setUploadingDoc(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('visibility', 'private_verification');
      const res = await authFetch('/api/uploads', { method: 'POST', body: fd });
      const data = await res.json();
      if (!res.ok) {
        toast(data.error || 'Upload failed', 'error');
        return;
      }
      setRegForm((p) => ({ ...p, documentFileId: data.fileId, documentName: data.fileName }));
      toast('Private verification document attached.', 'success');
    } catch {
      toast('Failed to upload verification document.', 'error');
    } finally {
      setUploadingDoc(false);
    }
  };

  const handleRegisterCollege = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isDemoMode) {
      toast('Demo Mode is read-only. Submit college verification in Live Mode.', 'info');
      return;
    }
    const res = await authFetch('/api/colleges/register', {
      method: 'POST',
      body: JSON.stringify(regForm),
    });
    const data = await res.json();
    if (!res.ok) {
      toast(data.error || 'Could not submit college registration', 'error');
      return;
    }
    toast('College verification request submitted for Platform Admin review.', 'success');
    setRegForm({
      name: '',
      shortCode: '',
      domain: '',
      city: '',
      state: '',
      country: 'India',
      website: '',
      description: '',
      notes: '',
      documentFileId: null,
      documentName: '',
    });
    await refreshProfile();
    await loadData();
  };

  const handleRequestMembership = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!joinForm.collegeId) {
      toast('Select a verified college first.', 'error');
      return;
    }
    if (isDemoMode) {
      toast('Demo Mode is read-only.', 'info');
      return;
    }
    const res = await authFetch(`/api/colleges/${joinForm.collegeId}/request-membership`, {
      method: 'POST',
      body: JSON.stringify(joinForm),
    });
    const data = await res.json();
    if (!res.ok) {
      toast(data.error || 'Failed to submit membership request', 'error');
      return;
    }
    toast('Institutional access request submitted.', 'success');
    await loadData();
  };

  const handleMembershipAction = async (membershipId: number, status: 'approved' | 'rejected' | 'suspended', membershipRole: string) => {
    if (isDemoMode) {
      toast('Demo Mode is read-only.', 'info');
      return;
    }
    const res = await authFetch(`/api/college-admin/memberships/${membershipId}`, {
      method: 'PATCH',
      body: JSON.stringify({ status, membershipRole }),
    });
    if (res.ok) {
      toast(`Member access updated (${status}).`, 'success');
      await loadData();
    } else {
      const d = await res.json().catch(() => ({}));
      toast(d.error || 'Action failed', 'error');
    }
  };

  const handlePermissionToggle = async (
    userId: number,
    patch: Partial<OrganizerPermissionsInfo>,
  ) => {
    if (isDemoMode) {
      toast('Demo Mode is read-only.', 'info');
      return;
    }
    const res = await authFetch(`/api/college-admin/permissions/${userId}`, {
      method: 'PATCH',
      body: JSON.stringify({ ...patch, collegeId: managedOverview?.college?.id }),
    });
    const d = await res.json();
    if (!res.ok) {
      toast(d.error || 'Could not update permission', 'error');
      return;
    }
    toast('Organizer permissions updated.', 'success');
    await loadData();
  };

  const handleEventReview = async (
    eventId: number,
    decision: 'under_review' | 'approve' | 'publish' | 'request_changes' | 'reject' | 'cancel',
  ) => {
    if (isDemoMode) {
      toast('Demo Mode is read-only.', 'info');
      return;
    }
    const res = await authFetch(`/api/college-admin/events/${eventId}/review`, {
      method: 'PATCH',
      body: JSON.stringify({
        decision,
        reviewNotes: reviewNotesMap[eventId] || '',
        overrideFacultyApproval: Boolean(overrideFacultyMap[eventId]),
        cancellationReason: decision === 'cancel' ? reviewNotesMap[eventId] || 'Cancelled by College Admin' : undefined,
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      toast(d.error || 'Event review failed', 'error');
      return;
    }
    toast(`Event marked ${d.event?.status || decision}.`, 'success');
    await loadData();
  };

  const handleProposalDecision = async (
    proposalId: number,
    status: 'Approved' | 'Changes Requested' | 'Rejected' | 'Converted',
    convertToDraft = false,
  ) => {
    if (isDemoMode) return;
    const res = await authFetch(`/api/college-admin/proposals/${proposalId}`, {
      method: 'PATCH',
      body: JSON.stringify({
        status,
        reviewNotes: proposalNotesMap[proposalId] || '',
        convertToDraft,
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      toast(d.error || 'Proposal update failed', 'error');
      return;
    }
    toast(convertToDraft ? 'Proposal converted into a Draft event!' : `Proposal marked ${status}.`, 'success');
    await loadData();
  };

  const handleCreateClub = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isDemoMode) {
      toast('Demo Mode is read-only.', 'info');
      return;
    }
    const res = await authFetch('/api/college-admin/clubs', {
      method: 'POST',
      body: JSON.stringify({
        ...clubForm,
        collegeId: managedOverview?.college?.id,
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      toast(d.error || 'Could not create club', 'error');
      return;
    }
    toast('Club created and coordinator assigned!', 'success');
    setClubForm({ name: '', category: 'Technical Clubs', description: '', meetingSchedule: '', coordinatorId: 0 });
    await loadData();
  };

  const handleAssignClubCoordinator = async (clubId: number, coordinatorId: number) => {
    if (isDemoMode || !coordinatorId) return;
    const res = await authFetch(`/api/college-admin/clubs/${clubId}/coordinator`, {
      method: 'PATCH',
      body: JSON.stringify({ coordinatorId }),
    });
    if (res.ok) {
      toast('Club Coordinator assigned.', 'success');
      await loadData();
    } else {
      toast('Failed to assign coordinator.', 'error');
    }
  };

  const handleSaveCollegeProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isDemoMode) {
      toast('Demo Mode is read-only.', 'info');
      return;
    }
    const res = await authFetch('/api/college-admin/profile', {
      method: 'PUT',
      body: JSON.stringify({ ...editCollege, collegeId: managedOverview?.college?.id }),
    });
    if (res.ok) {
      toast('College profile updated.', 'success');
      await loadData();
    } else {
      toast('Failed to update college profile.', 'error');
    }
  };

  const handlePostCollegeAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isDemoMode) return;
    const res = await authFetch('/api/announcements', {
      method: 'POST',
      body: JSON.stringify(annForm),
    });
    if (res.ok) {
      toast('College announcement published.', 'success');
      setAnnForm({ title: '', category: 'College Notices', summary: '', content: '', isPinned: false });
      await loadData();
    } else {
      const d = await res.json().catch(() => ({}));
      toast(d.error || 'Failed to publish notice', 'error');
    }
  };

  const exportCsv = async (type: 'events' | 'registrations' | 'certificates') => {
    if (isDemoMode) {
      toast('CSV export requires Live Mode.', 'info');
      return;
    }
    const res = await authFetch(`/api/exports/${type}`);
    if (!res.ok) {
      toast('Export failed.', 'error');
      return;
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `college-${type}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleRoleRequestDecision = async (requestId: number, status: 'approved' | 'rejected') => {
    if (isDemoMode) {
      toast('Demo Mode is read-only.', 'info');
      return;
    }
    const res = await authFetch(`/api/college-admin/role-requests/${requestId}`, {
      method: 'PATCH',
      body: JSON.stringify({ status, reviewNotes: roleReqNotesMap[requestId] || '' }),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) {
      toast(d.error || 'Failed to review role request', 'error');
      return;
    }
    toast(`Role application ${status}.`, 'success');
    await loadData();
  };

  const handleToggleCollegeUserStatus = async (userId: number, currentStatus: string) => {
    if (isDemoMode) {
      toast('Demo Mode is read-only.', 'info');
      return;
    }
    const next = currentStatus === 'suspended' ? 'active' : 'suspended';
    const res = await authFetch(`/api/college-admin/users/${userId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ accountStatus: next }),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) {
      toast(d.error || 'Could not update member status', 'error');
      return;
    }
    toast(`Member marked ${next}.`, 'success');
    await loadData();
  };

  const handleAssignFacultyToEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isDemoMode) {
      toast('Demo Mode is read-only.', 'info');
      return;
    }
    if (!facultyAssignForm.eventId || !facultyAssignForm.facultyId) {
      toast('Select both an event and a verified faculty member.', 'error');
      return;
    }
    const res = await authFetch('/api/college-admin/faculty-events', {
      method: 'POST',
      body: JSON.stringify(facultyAssignForm),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) {
      toast(d.error || 'Could not assign faculty advisor', 'error');
      return;
    }
    toast('Faculty advisor assigned to event!', 'success');
    setFacultyAssignForm({ eventId: 0, facultyId: 0, roleLabel: 'Faculty Advisor' });
    await loadData();
  };

  const handleAssignClubFacultyAdvisor = async (clubId: number, facultyId: number) => {
    if (isDemoMode || !facultyId) return;
    const res = await authFetch(`/api/college-admin/clubs/${clubId}/faculty-advisor`, {
      method: 'PATCH',
      body: JSON.stringify({ facultyId, roleLabel: 'Faculty Advisor' }),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) {
      toast(d.error || 'Failed to assign club Faculty Advisor', 'error');
      return;
    }
    toast('Club Faculty Advisor assigned.', 'success');
    await loadData();
  };

  const handleAppointVolunteerLeader = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isDemoMode || !volLeaderForm.teamId || !volLeaderForm.userId) return;
    const res = await authFetch('/api/college-admin/volunteer-leaders', {
      method: 'POST',
      body: JSON.stringify(volLeaderForm),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) {
      toast(d.error || 'Failed to appoint Volunteer Leader', 'error');
      return;
    }
    toast('Volunteer Leader appointed!', 'success');
    setVolLeaderForm({ teamId: 0, userId: 0, title: 'Volunteer Leader' });
    await loadData();
  };

  const handleSavePolicies = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isDemoMode) {
      toast('Demo Mode is read-only.', 'info');
      return;
    }
    const res = await authFetch('/api/college-admin/policies', {
      method: 'PUT',
      body: JSON.stringify({
        collegeId: managedOverview?.college?.id,
        approvalPolicy: {
          workflowType: policyForm.workflowType,
          requireFacultyAdvisorForClubs: policyForm.requireFacultyAdvisorForClubs,
          requireFacultyApprovalForClubEvents: policyForm.requireFacultyApprovalForClubEvents,
          allowOrganizerDirectPublish: policyForm.allowOrganizerDirectPublish,
          allowCoordinatorVolunteerSelection: policyForm.allowCoordinatorVolunteerSelection,
        },
        clubHierarchyPolicy: {
          allowClubMemberJoinAutoApprove: policyForm.allowClubMemberJoinAutoApprove,
          allowCoordinatorPromoteVolunteerLeader: policyForm.allowCoordinatorPromoteVolunteerLeader,
          requireFacultyForVolunteerLeader: policyForm.requireFacultyForVolunteerLeader,
        },
      }),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) {
      toast(d.error || 'Failed to save policies', 'error');
      return;
    }
    toast('Institutional approval & hierarchy policies updated!', 'success');
    await loadData();
  };

  const handleOpenPrivateDoc = async (fileId: number, fileName: string) => {
    try {
      const res = await authFetch(`/api/files/${fileId}`);
      if (!res.ok) {
        toast('Could not download private verification file.', 'error');
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName || `verification-${fileId}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch {
      toast('Failed to fetch verification document.', 'error');
    }
  };

  const college = managedOverview?.college || null;
  const studentsList = managedOverview?.students || [];
  const facultyList = managedOverview?.faculty || [];
  const roleRequestsList = managedOverview?.roleRequests || [];
  const facultyAssignmentsList = managedOverview?.facultyEventAssignments || [];
  const memberships = managedOverview?.memberships || [];
  const eventsList = managedOverview?.events || [];
  const clubsList = managedOverview?.clubs || [];
  const proposals = managedOverview?.proposals || [];
  const announcementsList = managedOverview?.announcements || [];
  const auditLogs = managedOverview?.auditLogs || [];

  const pendingMembershipRequests = memberships.filter((m) => m.status === 'pending');
  const pendingRoleRequests = roleRequestsList.filter((r) => r.status === 'pending');
  const approvedOrganizers = memberships.filter((m) => m.status === 'approved' && m.membershipRole !== 'student');
  const pendingEventReviews = eventsList.filter((e) => ['Pending Approval', 'Under Review', 'Changes Requested', 'Draft'].includes(e.status));
  const pendingProposals = proposals.filter((p) => p.status === 'Pending Review');

  const chartData = eventsList.slice(0, 8).map((e) => ({
    name: e.title.length > 16 ? e.title.slice(0, 16) + '…' : e.title,
    Registrations: e.registrationCount || 0,
    Attended: e.attendanceCount || 0,
  }));

  const effectiveSection = !college && section !== 'verification' ? 'verification' : section;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#FF7867]">Institutional Governance</p>
          <h1 className="mt-1 text-2xl md:text-3xl font-bold text-[#F8F3FF] tracking-tight">
            {college ? college.name : 'College Verification & Administration'}
          </h1>
          <p className="mt-1 text-sm text-[#CBBCE3]">
            Govern verified campus students, faculty advisors, organizers, granular permissions, event approvals, and reports.
          </p>
        </div>

        {college && (
          <span
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-semibold ${
              college.isVerified
                ? 'bg-emerald-500/15 border-emerald-400/35 text-emerald-300'
                : 'bg-[#FFB477]/15 border-[#FFB477]/35 text-[#FFB477]'
            }`}
          >
            <ShieldCheck className="w-4 h-4" />
            {college.isVerified ? 'Verified Institution' : college.verificationStatus.replace('_', ' ')}
          </span>
        )}
      </div>

      {/* Sub-Navigation */}
      <div className="flex flex-wrap gap-1.5 p-1 aurora-glass rounded-xl overflow-x-auto">
        {(
          [
            ['/college-admin/dashboard', 'Dashboard', 'dashboard'],
            ['/college-admin/approvals', `Event Approvals (${pendingEventReviews.length + pendingProposals.length})`, 'approvals'],
            ['/college-admin/role-requests', `Role Requests (${pendingRoleRequests.length})`, 'role-requests'],
            ['/college-admin/applications', `Staff Queue (${pendingMembershipRequests.length})`, 'applications'],
            ['/college-admin/students', `Students (${studentsList.length})`, 'students'],
            ['/college-admin/faculty', `Faculty (${facultyList.length})`, 'faculty'],
            ['/college-admin/organizers', 'Organizers', 'organizers'],
            ['/college-admin/permissions', 'Permissions', 'permissions'],
            ['/college-admin/coordinators', 'Coordinators', 'coordinators'],
            ['/college-admin/clubs', `Clubs (${clubsList.length})`, 'clubs'],
            ['/college-admin/events', `Events (${eventsList.length})`, 'events'],
            ['/college-admin/policies', 'Policies', 'policies'],
            ['/college-admin/announcements', 'Notices', 'announcements'],
            ['/college-admin/analytics', 'Analytics', 'analytics'],
            ['/college-admin/reports', 'Exports', 'reports'],
            ['/college-admin/audit', 'Audit Log', 'audit'],
            ['/college-admin/profile', 'College Profile', 'profile'],
            ['/college-admin/verification', 'Verification', 'verification'],
          ] as [AppRoute, string, CollegeAdminSection][]
        ).map(([r, label, sec]) => (
          <button
            key={r}
            type="button"
            onClick={() => navigate(r)}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
              effectiveSection === sec ? 'bg-gradient-to-r from-[#FF7867] to-[#FFB477] text-[#21152F]' : 'text-[#CBBCE3] hover:text-[#F8F3FF]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="h-56 rounded-2xl aurora-glass animate-pulse" />
      ) : effectiveSection === 'dashboard' && college ? (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              { label: 'Pending Event Reviews', val: pendingEventReviews.length + pendingProposals.length, accent: 'text-[#FF7867]', route: '/college-admin/approvals' as AppRoute },
              { label: 'Organizer Applications', val: pendingMembershipRequests.length, accent: 'text-[#FFB477]', route: '/college-admin/applications' as AppRoute },
              { label: 'Active Organizers', val: approvedOrganizers.length, accent: 'text-[#B69CFF]', route: '/college-admin/organizers' as AppRoute },
              { label: 'Verified Clubs', val: clubsList.length, accent: 'text-emerald-300', route: '/college-admin/clubs' as AppRoute },
            ].map((k) => (
              <button
                key={k.label}
                type="button"
                onClick={() => navigate(k.route)}
                className="text-left rounded-2xl aurora-glass p-5 hover:border-[#B69CFF]/45 transition-colors"
              >
                <p className="text-xs text-[#CBBCE3]">{k.label}</p>
                <p className={`mt-1 text-2xl font-bold font-mono tabular-nums ${k.accent}`}>{k.val}</p>
              </button>
            ))}
          </div>

          <div className="grid lg:grid-cols-2 gap-6">
            <div className="rounded-2xl aurora-glass p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-[#F8F3FF] flex items-center gap-2">
                  <Clock className="w-4 h-4 text-[#FF7867]" /> Priority Approval Queue
                </h2>
                <button type="button" onClick={() => navigate('/college-admin/approvals')} className="text-xs font-semibold text-[#B69CFF]">
                  Review All
                </button>
              </div>
              {pendingEventReviews.length === 0 ? (
                <p className="text-xs text-[#CBBCE3]">No events awaiting College Admin approval right now.</p>
              ) : (
                pendingEventReviews.slice(0, 4).map((ev) => (
                  <div key={ev.id} className="rounded-xl bg-[#21152F]/70 border border-[#B69CFF]/15 p-3 flex items-center justify-between gap-2 text-xs">
                    <div>
                      <p className="font-bold text-[#F8F3FF]">{ev.title}</p>
                      <p className="text-[#CBBCE3]">
                        {ev.creatorName} · {ev.eventDate} · <span className="text-[#FFB477] font-semibold">{ev.status}</span>
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleEventReview(ev.id, 'publish')}
                      className="px-3 py-1 rounded-lg bg-emerald-500/20 border border-emerald-400/35 text-emerald-300 font-semibold"
                    >
                      Approve & Publish
                    </button>
                  </div>
                ))
              )}
            </div>

            <div className="rounded-2xl aurora-glass p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-[#F8F3FF] flex items-center gap-2">
                  <Users className="w-4 h-4 text-[#B69CFF]" /> Pending Staff Applications
                </h2>
                <button type="button" onClick={() => navigate('/college-admin/applications')} className="text-xs font-semibold text-[#B69CFF]">
                  Open Queue
                </button>
              </div>
              {pendingMembershipRequests.length === 0 ? (
                <p className="text-xs text-[#CBBCE3]">No pending organizer or coordinator access requests.</p>
              ) : (
                pendingMembershipRequests.slice(0, 4).map((m) => (
                  <div key={m.id} className="rounded-xl bg-[#21152F]/70 border border-[#B69CFF]/15 p-3 flex items-center justify-between gap-2 text-xs">
                    <div>
                      <p className="font-bold text-[#F8F3FF]">{m.userName}</p>
                      <p className="text-[#CBBCE3] capitalize">{m.membershipRole.replace('_', ' ')} · {m.department}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleMembershipAction(m.id, 'approved', m.membershipRole)}
                      className="px-3 py-1 rounded-lg bg-emerald-500/20 border border-emerald-400/35 text-emerald-300 font-semibold"
                    >
                      Approve
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      ) : effectiveSection === 'approvals' ? (
        <div className="space-y-6">
          <div className="rounded-2xl aurora-glass p-5 space-y-4">
            <h2 className="text-base font-bold text-[#F8F3FF] flex items-center gap-2">
              <ClipboardCheck className="w-4 h-4 text-[#FF7867]" /> Event Approval Queue ({eventsList.length} College Events)
            </h2>
            {eventsList.length === 0 ? (
              <p className="text-xs text-[#CBBCE3]">No events created at your college yet.</p>
            ) : (
              <div className="space-y-3">
                {eventsList.map((ev) => (
                  <div key={ev.id} className="rounded-xl bg-[#21152F]/70 border border-[#B69CFF]/15 p-4 space-y-3 text-xs">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <span className="font-semibold text-[#FF7867]">
                          {ev.category} · {ev.format} · {ev.eventDate}
                        </span>
                        <h3 className="text-base font-bold text-[#F8F3FF] mt-0.5">{ev.title}</h3>
                        <p className="text-[#CBBCE3]">
                          Organizer: {ev.creatorName || 'Staff'} {ev.clubName ? `· Club: ${ev.clubName}` : ''} · {ev.venue}
                        </p>
                      </div>
                      <span className="px-2.5 py-1 rounded-lg bg-[#302044] border border-[#B69CFF]/25 font-semibold text-[#B69CFF]">
                        {ev.status}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="text"
                        placeholder="Reviewer notes / requested changes / cancellation reason..."
                        value={reviewNotesMap[ev.id] ?? ev.reviewNotes ?? ''}
                        onChange={(e) => setReviewNotesMap((p) => ({ ...p, [ev.id]: e.target.value }))}
                        className="flex-1 min-w-[220px] h-9 px-3 rounded-lg border border-[#B69CFF]/25 bg-[#302044] text-[#F8F3FF] placeholder:text-[#9D8CB8]"
                      />
                      <label className="inline-flex items-center gap-1.5 text-[11px] text-[#CBBCE3] px-2">
                        <input
                          type="checkbox"
                          checked={Boolean(overrideFacultyMap[ev.id])}
                          onChange={(e) => setOverrideFacultyMap((p) => ({ ...p, [ev.id]: e.target.checked }))}
                          className="accent-[#FFB477]"
                        />
                        Override Faculty Step
                      </label>
                      <button
                        type="button"
                        onClick={() => handleEventReview(ev.id, 'under_review')}
                        className="px-3 py-1.5 rounded-lg border border-[#B69CFF]/30 text-[#B69CFF] font-semibold"
                      >
                        Under Review
                      </button>
                      <button
                        type="button"
                        onClick={() => handleEventReview(ev.id, 'publish')}
                        className="px-3 py-1.5 rounded-lg bg-emerald-500/20 border border-emerald-400/35 text-emerald-300 font-semibold"
                      >
                        Approve & Publish
                      </button>
                      <button
                        type="button"
                        onClick={() => handleEventReview(ev.id, 'request_changes')}
                        className="px-3 py-1.5 rounded-lg bg-[#FFB477]/20 border border-[#FFB477]/35 text-[#FFB477] font-semibold"
                      >
                        Request Changes
                      </button>
                      <button
                        type="button"
                        onClick={() => handleEventReview(ev.id, 'reject')}
                        className="px-3 py-1.5 rounded-lg bg-[#FF7867]/20 border border-[#FF7867]/35 text-[#FF7867] font-semibold"
                      >
                        Reject
                      </button>
                      <button
                        type="button"
                        onClick={() => handleEventReview(ev.id, 'cancel')}
                        className="px-3 py-1.5 rounded-lg border border-[#FF7867]/35 text-[#FF7867] font-semibold"
                      >
                        Cancel Event
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {(managedOverview?.eventApprovals || []).length > 0 && (
            <div className="rounded-2xl aurora-glass p-5 space-y-2">
              <h3 className="text-sm font-bold text-[#F8F3FF]">Multi-Stage Approval Audit Trail</h3>
              <div className="divide-y divide-[#B69CFF]/15 text-xs">
                {(managedOverview?.eventApprovals || []).slice(0, 12).map((ap) => (
                  <div key={ap.id} className="py-2 flex flex-wrap justify-between gap-2">
                    <div>
                      <span className="font-semibold text-[#FFB477] uppercase">{ap.stage}</span>
                      <span className="ml-2 font-bold text-[#F8F3FF] capitalize">{ap.decision.replace('_', ' ')}</span>
                      <span className="ml-2 text-[#CBBCE3]">by {ap.reviewerName} (Event #{ap.eventId})</span>
                    </div>
                    <span className="font-mono text-[#CBBCE3]">{ap.createdAt.slice(0, 10)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Student Event Proposals */}
          <div className="rounded-2xl aurora-glass p-5 space-y-4">
            <h2 className="text-base font-bold text-[#F8F3FF]">Student Event Proposals ({proposals.length})</h2>
            {proposals.length === 0 ? (
              <p className="text-xs text-[#CBBCE3]">No student event proposals submitted to your college yet.</p>
            ) : (
              proposals.map((pr) => (
                <div key={pr.id} className="rounded-xl bg-[#21152F]/70 border border-[#B69CFF]/15 p-4 space-y-2 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-bold text-sm text-[#F8F3FF]">{pr.title}</p>
                      <p className="text-[#CBBCE3]">
                        Proposed by {pr.proposerName} ({pr.proposerEmail}) · {pr.category} · {pr.format} · {pr.proposedDate}
                      </p>
                    </div>
                    <span className="px-2.5 py-0.5 rounded-lg bg-[#302044] text-[#B69CFF] font-semibold">{pr.status}</span>
                  </div>
                  <p className="text-[#CBBCE3]">{pr.description}</p>
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <input
                      type="text"
                      placeholder="Feedback for proposing student..."
                      value={proposalNotesMap[pr.id] ?? pr.reviewNotes ?? ''}
                      onChange={(e) => setProposalNotesMap((p) => ({ ...p, [pr.id]: e.target.value }))}
                      className="flex-1 min-w-[200px] h-9 px-3 rounded-lg border border-[#B69CFF]/25 bg-[#302044] text-[#F8F3FF]"
                    />
                    <button
                      type="button"
                      onClick={() => handleProposalDecision(pr.id, 'Converted', true)}
                      className="px-3 py-1.5 rounded-lg bg-gradient-to-r from-[#B69CFF] to-[#FFB477] text-[#21152F] font-semibold"
                    >
                      Convert to Draft Event
                    </button>
                    <button
                      type="button"
                      onClick={() => handleProposalDecision(pr.id, 'Changes Requested')}
                      className="px-3 py-1.5 rounded-lg border border-[#FFB477]/35 text-[#FFB477] font-semibold"
                    >
                      Request Revision
                    </button>
                    <button
                      type="button"
                      onClick={() => handleProposalDecision(pr.id, 'Rejected')}
                      className="px-3 py-1.5 rounded-lg border border-[#FF7867]/35 text-[#FF7867] font-semibold"
                    >
                      Reject
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      ) : effectiveSection === 'organizers' || effectiveSection === 'applications' ? (
        <div className="rounded-2xl aurora-glass p-5 space-y-3">
          <h2 className="text-base font-bold text-[#F8F3FF] flex items-center gap-2">
            <UserCheck className="w-4 h-4 text-[#B69CFF]" />
            {effectiveSection === 'applications'
              ? `Pending Organizer & Coordinator Applications (${pendingMembershipRequests.length})`
              : `Campus Organizers & Members (${memberships.length})`}
          </h2>
          {(effectiveSection === 'applications' ? pendingMembershipRequests : memberships).length === 0 ? (
            <p className="text-xs text-[#CBBCE3]">No records in this queue.</p>
          ) : (
            (effectiveSection === 'applications' ? pendingMembershipRequests : memberships).map((m) => (
              <div
                key={m.id}
                className="rounded-xl bg-[#21152F]/65 border border-[#B69CFF]/15 p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs"
              >
                <div>
                  <p className="font-bold text-[#F8F3FF]">
                    {m.userName} <span className="font-normal text-[#CBBCE3]">({m.userEmail})</span>
                  </p>
                  <p className="text-[#CBBCE3] capitalize">
                    Role: {m.membershipRole.replace('_', ' ')} · Status: <span className="font-semibold text-[#FFB477]">{m.status}</span>
                    {m.department ? ` · ${m.department}` : ''}
                    {m.verificationNote ? ` · Note: ${m.verificationNote}` : ''}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {m.status !== 'approved' && (
                    <button
                      type="button"
                      onClick={() => handleMembershipAction(m.id, 'approved', m.membershipRole)}
                      className="px-3 py-1.5 rounded-lg bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 font-semibold"
                    >
                      Approve
                    </button>
                  )}
                  {m.status === 'pending' && (
                    <button
                      type="button"
                      onClick={() => handleMembershipAction(m.id, 'rejected', m.membershipRole)}
                      className="px-3 py-1.5 rounded-lg bg-[#FF7867]/20 border border-[#FF7867]/40 text-[#FF7867] font-semibold"
                    >
                      Reject
                    </button>
                  )}
                  {m.status === 'approved' && m.membershipRole !== 'college_admin' && (
                    <button
                      type="button"
                      onClick={() => handleMembershipAction(m.id, 'suspended', m.membershipRole)}
                      className="px-3 py-1.5 rounded-lg border border-[#FF7867]/35 text-[#FF7867] font-semibold"
                    >
                      Suspend
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      ) : effectiveSection === 'students' ? (
        <div className="rounded-2xl aurora-glass p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-bold text-[#F8F3FF] flex items-center gap-2">
              <Users className="w-4 h-4 text-[#B69CFF]" /> Enrolled Campus Students ({studentsList.length})
            </h2>
            <input
              type="search"
              placeholder="Search student name, email, course..."
              value={studentSearch}
              onChange={(e) => setStudentSearch(e.target.value)}
              className={`w-64 text-xs ${INPUT_CLS}`}
            />
          </div>
          {studentsList.length === 0 ? (
            <p className="text-xs text-[#CBBCE3]">No students affiliated with this verified college yet.</p>
          ) : (
            <div className="divide-y divide-[#B69CFF]/15 text-xs">
              {studentsList
                .filter((st) =>
                  `${st.fullName} ${st.email} ${st.department} ${st.course || ''}`
                    .toLowerCase()
                    .includes(studentSearch.toLowerCase()),
                )
                .map((st) => (
                  <div key={st.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="font-bold text-[#F8F3FF]">
                        {st.fullName} <span className="font-normal text-[#CBBCE3]">({st.email})</span>
                      </p>
                      <p className="text-[#CBBCE3] mt-0.5">
                        {st.course || 'Program unset'} · {st.department || 'Department unset'}
                        {st.academicYear ? ` · ${st.academicYear}` : ''}
                        {st.studentIdNumber ? ` · ID: ${st.studentIdNumber}` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span
                        className={`font-semibold capitalize ${
                          st.accountStatus === 'suspended' ? 'text-[#FF7867]' : 'text-emerald-300'
                        }`}
                      >
                        {st.accountStatus}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleToggleCollegeUserStatus(st.id, st.accountStatus)}
                        className="px-3 py-1 rounded-lg border border-[#B69CFF]/25 text-[#F8F3FF] hover:bg-[#302044] font-semibold"
                      >
                        {st.accountStatus === 'suspended' ? 'Activate' : 'Suspend'}
                      </button>
                    </div>
                  </div>
                ))}
            </div>
          )}
        </div>
      ) : effectiveSection === 'faculty' ? (
        <div className="grid lg:grid-cols-2 gap-6">
          <div className="rounded-2xl aurora-glass p-5 space-y-3">
            <h2 className="text-base font-bold text-[#F8F3FF] flex items-center gap-2">
              <GraduationCap className="w-4 h-4 text-[#B69CFF]" /> Verified College Faculty ({facultyList.length})
            </h2>
            {facultyList.length === 0 ? (
              <p className="text-xs text-[#CBBCE3]">
                No verified faculty accounts yet. Approve Faculty applications in Role Requests to onboard faculty mentors.
              </p>
            ) : (
              <div className="divide-y divide-[#B69CFF]/15 text-xs">
                {facultyList.map((f) => (
                  <div key={f.id} className="py-3 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-bold text-[#F8F3FF]">{f.fullName}</p>
                      <p className="text-[#CBBCE3]">
                        {f.email} · {f.department || 'Department unset'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleToggleCollegeUserStatus(f.id, f.accountStatus)}
                      className="px-3 py-1 rounded-lg border border-[#B69CFF]/25 text-[#F8F3FF] font-semibold"
                    >
                      {f.accountStatus === 'suspended' ? 'Activate' : 'Suspend'}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <form onSubmit={handleAssignFacultyToEvent} className="rounded-2xl aurora-glass p-5 space-y-3">
            <h2 className="text-base font-bold text-[#F8F3FF]">Assign Faculty Advisor to College Event</h2>
            <p className="text-xs text-[#CBBCE3]">
              Assign faculty supervisors or judges to upcoming events without granting full event-creation permissions.
            </p>
            <select
              value={facultyAssignForm.facultyId}
              onChange={(e) => setFacultyAssignForm((p) => ({ ...p, facultyId: Number(e.target.value) }))}
              className={`w-full text-xs ${INPUT_CLS}`}
            >
              <option value={0}>Select verified faculty member...</option>
              {facultyList.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.fullName} ({f.department || f.email})
                </option>
              ))}
            </select>
            <select
              value={facultyAssignForm.eventId}
              onChange={(e) => setFacultyAssignForm((p) => ({ ...p, eventId: Number(e.target.value) }))}
              className={`w-full text-xs ${INPUT_CLS}`}
            >
              <option value={0}>Select college event...</option>
              {eventsList.map((ev) => (
                <option key={ev.id} value={ev.id}>
                  {ev.title} ({ev.eventDate})
                </option>
              ))}
            </select>
            <input
              type="text"
              placeholder="Role label (e.g., Faculty Advisor, Jury Lead)"
              value={facultyAssignForm.roleLabel}
              onChange={(e) => setFacultyAssignForm((p) => ({ ...p, roleLabel: e.target.value }))}
              className={`w-full text-xs ${INPUT_CLS}`}
            />
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#B69CFF] to-[#FFB477] text-[#21152F] text-xs font-semibold"
            >
              Assign Faculty Advisor
            </button>

            {facultyAssignmentsList.length > 0 && (
              <div className="pt-3 border-t border-[#B69CFF]/15 space-y-2 text-xs">
                <p className="font-semibold text-[#F8F3FF]">Active Faculty Event Assignments</p>
                {facultyAssignmentsList.map((fa) => (
                  <div key={fa.id} className="flex justify-between text-[#CBBCE3]">
                    <span>
                      {fa.facultyName} · <strong className="text-[#FFB477]">{fa.roleLabel}</strong>
                    </span>
                    <span className="font-mono">Event #{fa.eventId}</span>
                  </div>
                ))}
              </div>
            )}
          </form>

          <form onSubmit={handleAppointVolunteerLeader} className="lg:col-span-2 rounded-2xl aurora-glass p-5 space-y-3">
            <h2 className="text-base font-bold text-[#F8F3FF]">Appoint Volunteer Team Leader</h2>
            <div className="grid sm:grid-cols-4 gap-3">
              <select
                required
                value={volLeaderForm.teamId || ''}
                onChange={(e) => setVolLeaderForm((p) => ({ ...p, teamId: Number(e.target.value) }))}
                className={`text-xs ${INPUT_CLS}`}
              >
                <option value="">Select volunteer team...</option>
                {(managedOverview?.volunteerTeams || []).map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
              <select
                required
                value={volLeaderForm.userId || ''}
                onChange={(e) => setVolLeaderForm((p) => ({ ...p, userId: Number(e.target.value) }))}
                className={`text-xs ${INPUT_CLS}`}
              >
                <option value="">Select college student...</option>
                {studentsList.map((st) => (
                  <option key={st.id} value={st.id}>
                    {st.fullName} ({st.email})
                  </option>
                ))}
              </select>
              <input
                type="text"
                placeholder="Leader Title"
                value={volLeaderForm.title}
                onChange={(e) => setVolLeaderForm((p) => ({ ...p, title: e.target.value }))}
                className={`text-xs ${INPUT_CLS}`}
              />
              <button type="submit" className="h-10 rounded-xl bg-gradient-to-r from-[#FF7867] to-[#FFB477] text-[#21152F] text-xs font-semibold">
                Appoint Volunteer Leader
              </button>
            </div>
          </form>
        </div>
      ) : effectiveSection === 'role-requests' ? (
        <div className="rounded-2xl aurora-glass p-5 space-y-4">
          <h2 className="text-base font-bold text-[#F8F3FF] flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-[#FFB477]" /> Role Request Approval Center ({roleRequestsList.length})
          </h2>
          {roleRequestsList.length === 0 ? (
            <p className="text-xs text-[#CBBCE3]">
              No Faculty, Event Organizer, or Club Coordinator role applications submitted for your college yet.
            </p>
          ) : (
            <div className="space-y-3">
              {roleRequestsList.map((rq) => (
                <div key={rq.id} className="rounded-xl bg-[#21152F]/70 border border-[#B69CFF]/15 p-4 space-y-2.5 text-xs">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="font-bold text-sm text-[#F8F3FF]">
                        {rq.applicantName} <span className="font-normal text-[#CBBCE3]">({rq.applicantEmail})</span>
                      </p>
                      <p className="text-[#CBBCE3] mt-0.5 capitalize">
                        Applying for: <strong className="text-[#FFB477]">{rq.requestedRole.replace('_', ' ')}</strong> ·{' '}
                        {rq.department || 'Department unset'}
                        {rq.designation ? ` · ${rq.designation}` : ''}
                        {rq.academicIdNumber ? ` · ID: ${rq.academicIdNumber}` : ''}
                      </p>
                      {rq.verificationNote && <p className="text-[#F8F3FF] mt-1">Note: {rq.verificationNote}</p>}
                    </div>
                    <div className="flex items-center gap-2">
                      {rq.documentFileId && (
                        <button
                          type="button"
                          onClick={() => handleOpenPrivateDoc(rq.documentFileId!, rq.documentName)}
                          className="px-3 py-1 rounded-lg border border-[#B69CFF]/25 bg-[#302044] text-[#B69CFF] font-semibold"
                        >
                          Download Verification Doc
                        </button>
                      )}
                      <span className="px-2.5 py-1 rounded-lg bg-[#302044] border border-[#B69CFF]/25 font-semibold capitalize text-[#B69CFF]">
                        {rq.status}
                      </span>
                    </div>
                  </div>
                  {rq.status === 'pending' && (
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <input
                        type="text"
                        placeholder="Decision note for applicant..."
                        value={roleReqNotesMap[rq.id] ?? rq.reviewNotes ?? ''}
                        onChange={(e) => setRoleReqNotesMap((p) => ({ ...p, [rq.id]: e.target.value }))}
                        className="flex-1 min-w-[200px] h-9 px-3 rounded-lg border border-[#B69CFF]/25 bg-[#302044] text-[#F8F3FF]"
                      />
                      <button
                        type="button"
                        onClick={() => handleRoleRequestDecision(rq.id, 'approved')}
                        className="px-3 py-1.5 rounded-lg bg-emerald-500/20 border border-emerald-400/35 text-emerald-300 font-semibold"
                      >
                        Approve Role
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRoleRequestDecision(rq.id, 'rejected')}
                        className="px-3 py-1.5 rounded-lg bg-[#FF7867]/20 border border-[#FF7867]/35 text-[#FF7867] font-semibold"
                      >
                        Reject
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      ) : effectiveSection === 'permissions' ? (
        <div className="rounded-2xl aurora-glass p-5 space-y-4 overflow-x-auto">
          <div>
            <h2 className="text-base font-bold text-[#F8F3FF] flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-[#FFB477]" /> Granular Organizer & Coordinator Permissions
            </h2>
            <p className="text-xs text-[#CBBCE3] mt-0.5">
              Control whether organizers can publish events directly without College Admin review, manage volunteers, or issue verified PDF certificates.
            </p>
          </div>
          {approvedOrganizers.length === 0 ? (
            <p className="text-xs text-[#CBBCE3]">Approve at least one organizer or coordinator first to configure permissions.</p>
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#B69CFF]/15 text-[#CBBCE3]">
                <tr>
                  <th className="py-2 pr-3">Staff Member</th>
                  <th className="py-2 px-2 text-center">Create Events</th>
                  <th className="py-2 px-2 text-center">Direct Publish</th>
                  <th className="py-2 px-2 text-center">Volunteers</th>
                  <th className="py-2 px-2 text-center">Check-In</th>
                  <th className="py-2 px-2 text-center">Certificates</th>
                  <th className="py-2 px-2 text-center">Faculty Coord</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#B69CFF]/15">
                {approvedOrganizers.map((m) => {
                  const p = m.permissions || {
                    canCreateEvents: true,
                    canPublishDirectly: false,
                    canManageVolunteers: true,
                    canIssueCertificates: true,
                    canVerifyAttendance: true,
                    canManageClubs: false,
                    isFacultyCoordinator: false,
                    status: 'active',
                  };
                  return (
                    <tr key={m.id}>
                      <td className="py-3 pr-3">
                        <p className="font-bold text-[#F8F3FF]">{m.userName}</p>
                        <p className="text-[#CBBCE3] capitalize">{m.membershipRole.replace('_', ' ')}</p>
                      </td>
                      {(
                        [
                          ['canCreateEvents', p.canCreateEvents],
                          ['canPublishDirectly', p.canPublishDirectly],
                          ['canManageVolunteers', p.canManageVolunteers],
                          ['canVerifyAttendance', p.canVerifyAttendance],
                          ['canIssueCertificates', p.canIssueCertificates],
                          ['isFacultyCoordinator', p.isFacultyCoordinator],
                        ] as [keyof OrganizerPermissionsInfo, boolean][]
                      ).map(([field, val]) => (
                        <td key={field} className="py-3 px-2 text-center">
                          <input
                            type="checkbox"
                            checked={Boolean(val)}
                            onChange={(e) => handlePermissionToggle(m.userId, { [field]: e.target.checked })}
                            className="w-4 h-4 accent-[#B69CFF]"
                          />
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      ) : effectiveSection === 'coordinators' || effectiveSection === 'clubs' ? (
        <div className="grid lg:grid-cols-2 gap-6">
          <form onSubmit={handleCreateClub} className="rounded-2xl aurora-glass p-6 space-y-3">
            <h2 className="text-base font-bold text-[#F8F3FF] flex items-center gap-2">
              <GraduationCap className="w-4 h-4 text-[#FF7867]" /> Create Campus Club & Assign Coordinator
            </h2>
            <input
              required
              type="text"
              placeholder="Club / Society Name *"
              value={clubForm.name}
              onChange={(e) => setClubForm((p) => ({ ...p, name: e.target.value }))}
              className={`w-full ${INPUT_CLS}`}
            />
            <select
              value={clubForm.category}
              onChange={(e) => setClubForm((p) => ({ ...p, category: e.target.value }))}
              className={`w-full ${INPUT_CLS}`}
            >
              {['Technical Clubs', 'Coding Clubs', 'AI/ML Communities', 'Robotics Clubs', 'Cultural Clubs', 'Entrepreneurship Clubs', 'Design Communities'].map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <input
              type="text"
              placeholder="Meeting Schedule (e.g., Fridays 5 PM)"
              value={clubForm.meetingSchedule}
              onChange={(e) => setClubForm((p) => ({ ...p, meetingSchedule: e.target.value }))}
              className={`w-full ${INPUT_CLS}`}
            />
            <select
              value={clubForm.coordinatorId}
              onChange={(e) => setClubForm((p) => ({ ...p, coordinatorId: Number(e.target.value) }))}
              className={`w-full ${INPUT_CLS}`}
            >
              <option value={0}>Assign Coordinator (defaults to you)...</option>
              {memberships
                .filter((m) => m.status === 'approved')
                .map((m) => (
                  <option key={m.userId} value={m.userId}>
                    {m.userName} ({m.userEmail})
                  </option>
                ))}
            </select>
            <textarea
              required
              rows={3}
              placeholder="Club description & mission..."
              value={clubForm.description}
              onChange={(e) => setClubForm((p) => ({ ...p, description: e.target.value }))}
              className={TEXTAREA_CLS}
            />
            <button type="submit" className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#FF7867] to-[#FFB477] text-[#21152F] text-xs font-semibold">
              <Plus className="w-4 h-4" /> Create Club
            </button>
          </form>

          <div className="rounded-2xl aurora-glass p-6 space-y-3">
            <h2 className="text-base font-bold text-[#F8F3FF]">College Clubs & Coordinators ({clubsList.length})</h2>
            {clubsList.length === 0 ? (
              <p className="text-xs text-[#CBBCE3]">No campus clubs created for this college yet.</p>
            ) : (
              clubsList.map((c) => (
                <div key={c.id} className="rounded-xl bg-[#21152F]/70 border border-[#B69CFF]/15 p-3.5 text-xs space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-bold text-[#F8F3FF]">{c.name}</p>
                    <span className="text-[#FF7867] font-semibold">{c.category}</span>
                  </div>
                  <p className="text-[#CBBCE3]">
                    Coordinator: {c.coordinatorName || 'Unassigned'} · Faculty Advisor: {c.facultyAdvisorName || 'Unassigned'}
                  </p>
                  <div className="grid sm:grid-cols-2 gap-2">
                    <select
                      value={c.coordinatorId || 0}
                      onChange={(e) => handleAssignClubCoordinator(c.id, Number(e.target.value))}
                      className="w-full h-9 px-2.5 rounded-lg border border-[#B69CFF]/25 bg-[#302044] text-xs text-[#F8F3FF]"
                    >
                      <option value={0}>Reassign coordinator...</option>
                      {memberships
                        .filter((m) => m.status === 'approved')
                        .map((m) => (
                          <option key={m.userId} value={m.userId}>
                            {m.userName} ({m.userEmail})
                          </option>
                        ))}
                    </select>
                    <select
                      value={c.facultyAdvisorId || 0}
                      onChange={(e) => handleAssignClubFacultyAdvisor(c.id, Number(e.target.value))}
                      className="w-full h-9 px-2.5 rounded-lg border border-[#B69CFF]/25 bg-[#302044] text-xs text-[#F8F3FF]"
                    >
                      <option value={0}>Assign Faculty Advisor...</option>
                      {facultyList.map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.fullName} ({f.department || f.email})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      ) : effectiveSection === 'policies' ? (
        <form onSubmit={handleSavePolicies} className="rounded-2xl aurora-glass p-6 space-y-5 max-w-3xl">
          <div>
            <h2 className="text-base font-bold text-[#F8F3FF] flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#FFB477]" /> Configurable Event Approval & Club Hierarchy Policies
            </h2>
            <p className="text-xs text-[#CBBCE3] mt-0.5">
              Define multi-stage event endorsement rules, club faculty supervision requirements, and volunteer leadership policies for your college.
            </p>
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#F8F3FF] mb-1">Default Event Approval Workflow</label>
            <select
              value={policyForm.workflowType}
              onChange={(e) =>
                setPolicyForm((p) => ({
                  ...p,
                  workflowType: e.target.value as typeof policyForm.workflowType,
                }))
              }
              className={`w-full text-xs ${INPUT_CLS}`}
            >
              <option value="standard">Standard (Organizer → College Admin)</option>
              <option value="faculty_then_admin">Multi-Stage (Organizer → Faculty Endorsement → College Admin)</option>
              <option value="coordinator_then_faculty_admin">Strict Club Hierarchy (Coordinator → Faculty → College Admin)</option>
              <option value="direct_admin">Direct College Admin Publishing</option>
            </select>
          </div>
          <div className="grid sm:grid-cols-2 gap-3 text-xs text-[#CBBCE3]">
            {(
              [
                ['requireFacultyAdvisorForClubs', 'Require Faculty Advisor for Clubs'],
                ['requireFacultyApprovalForClubEvents', 'Require Faculty Endorsement for Club Events'],
                ['allowOrganizerDirectPublish', 'Allow Authorized Organizers to Direct-Publish'],
                ['allowCoordinatorVolunteerSelection', 'Allow Club Coordinators to Select Volunteers'],
                ['allowClubMemberJoinAutoApprove', 'Auto-Approve Student Club Join Requests'],
                ['allowCoordinatorPromoteVolunteerLeader', 'Allow Coordinators to Promote Volunteer Leaders'],
                ['requireFacultyForVolunteerLeader', 'Require Faculty Approval for Volunteer Leaders'],
              ] as const
            ).map(([key, label]) => (
              <label key={key} className="flex items-center gap-2.5 p-3 rounded-xl bg-[#21152F]/65 border border-[#B69CFF]/15 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(policyForm[key])}
                  onChange={(e) => setPolicyForm((p) => ({ ...p, [key]: e.target.checked }))}
                  className="w-4 h-4 accent-[#B69CFF]"
                />
                <span className="text-[#F8F3FF] font-medium">{label}</span>
              </label>
            ))}
          </div>
          <button type="submit" className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#FF7867] to-[#FFB477] text-[#21152F] text-xs font-semibold">
            Save Governance Policies
          </button>
        </form>
      ) : effectiveSection === 'events' ? (
        <div className="rounded-2xl aurora-glass p-5 space-y-3">
          <h2 className="text-base font-bold text-[#F8F3FF] flex items-center gap-2">
            <Calendar className="w-4 h-4 text-[#B69CFF]" /> All College Events ({eventsList.length})
          </h2>
          {eventsList.length === 0 ? (
            <p className="text-xs text-[#CBBCE3]">No college events recorded yet.</p>
          ) : (
            <div className="divide-y divide-[#B69CFF]/15 text-xs">
              {eventsList.map((e) => (
                <div key={e.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="font-bold text-[#F8F3FF]">{e.title}</p>
                    <p className="text-[#CBBCE3]">
                      {e.category} · {e.format} · {e.eventDate} · {e.creatorName}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="font-mono text-[#CBBCE3]">{e.registrationCount || 0} reg · {e.attendanceCount || 0} present</span>
                    <span className="px-2.5 py-0.5 rounded-md bg-[#302044] border border-[#B69CFF]/25 font-semibold text-[#B69CFF]">
                      {e.status}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : effectiveSection === 'announcements' ? (
        <div className="grid lg:grid-cols-2 gap-6">
          <form onSubmit={handlePostCollegeAnnouncement} className="rounded-2xl aurora-glass p-6 space-y-3">
            <h2 className="text-base font-bold text-[#F8F3FF] flex items-center gap-2">
              <Megaphone className="w-4 h-4 text-[#FF7867]" /> Publish Institutional Notice
            </h2>
            <input
              required
              type="text"
              placeholder="Notice Title *"
              value={annForm.title}
              onChange={(e) => setAnnForm((p) => ({ ...p, title: e.target.value }))}
              className={`w-full ${INPUT_CLS}`}
            />
            <input
              required
              type="text"
              placeholder="Summary *"
              value={annForm.summary}
              onChange={(e) => setAnnForm((p) => ({ ...p, summary: e.target.value }))}
              className={`w-full ${INPUT_CLS}`}
            />
            <textarea
              required
              rows={4}
              placeholder="Notice body..."
              value={annForm.content}
              onChange={(e) => setAnnForm((p) => ({ ...p, content: e.target.value }))}
              className={TEXTAREA_CLS}
            />
            <button type="submit" className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#FF7867] to-[#FFB477] text-[#21152F] text-xs font-semibold">
              Publish College Notice
            </button>
          </form>
          <div className="rounded-2xl aurora-glass p-6 space-y-3">
            <h2 className="text-base font-bold text-[#F8F3FF]">Published Notices ({announcementsList.length})</h2>
            {announcementsList.length === 0 ? (
              <p className="text-xs text-[#CBBCE3]">No college notices published yet.</p>
            ) : (
              announcementsList.map((a) => (
                <div key={a.id} className="rounded-xl bg-[#21152F]/70 border border-[#B69CFF]/15 p-3 text-xs">
                  <p className="font-bold text-[#F8F3FF]">{a.title}</p>
                  <p className="text-[#CBBCE3] mt-0.5">{a.summary}</p>
                </div>
              ))
            )}
          </div>
        </div>
      ) : effectiveSection === 'analytics' || effectiveSection === 'reports' ? (
        <div className="rounded-2xl aurora-glass p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-bold text-[#F8F3FF] flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-[#B69CFF]" /> College Reports & Participation Analytics
            </h2>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => exportCsv('events')} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#B69CFF]/25 text-xs font-semibold text-[#F8F3FF]">
                <FileSpreadsheet className="w-3.5 h-3.5" /> Events CSV
              </button>
              <button type="button" onClick={() => exportCsv('registrations')} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#B69CFF]/25 text-xs font-semibold text-[#F8F3FF]">
                <FileSpreadsheet className="w-3.5 h-3.5" /> Registrations CSV
              </button>
              <button type="button" onClick={() => exportCsv('certificates')} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#B69CFF]/25 text-xs font-semibold text-[#F8F3FF]">
                <FileSpreadsheet className="w-3.5 h-3.5" /> Certificates CSV
              </button>
            </div>
          </div>
          {managedOverview?.attendanceSummary && (
            <div className="grid grid-cols-3 gap-3 text-xs">
              <div className="rounded-xl bg-[#21152F]/65 border border-[#B69CFF]/15 p-3.5">
                <p className="text-[#CBBCE3]">Verified Event Check-Ins</p>
                <p className="text-xl font-bold text-[#B69CFF] font-mono mt-1">{managedOverview.attendanceSummary.eventPresentCount}</p>
              </div>
              <div className="rounded-xl bg-[#21152F]/65 border border-[#B69CFF]/15 p-3.5">
                <p className="text-[#CBBCE3]">Verified Volunteer Shifts</p>
                <p className="text-xl font-bold text-[#FF7867] font-mono mt-1">{managedOverview.attendanceSummary.volunteerVerifiedCount}</p>
              </div>
              <div className="rounded-xl bg-[#21152F]/65 border border-[#B69CFF]/15 p-3.5">
                <p className="text-[#CBBCE3]">Club Activity Attendance</p>
                <p className="text-xl font-bold text-emerald-300 font-mono mt-1">{managedOverview.attendanceSummary.clubActivityPresentCount}</p>
              </div>
            </div>
          )}
          {chartData.length > 0 && (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData}>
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
                  <Bar dataKey="Registrations" fill="#B69CFF" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="Attended" fill="#FF7867" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      ) : effectiveSection === 'audit' ? (
        <div className="rounded-2xl aurora-glass p-5 space-y-2">
          <h2 className="text-base font-bold text-[#F8F3FF] flex items-center gap-2">
            <History className="w-4 h-4 text-[#B69CFF]" /> Institutional Activity & Audit Log ({auditLogs.length})
          </h2>
          {auditLogs.length === 0 ? (
            <p className="text-xs text-[#CBBCE3]">Audit entries appear automatically as organizers, events, and memberships are updated.</p>
          ) : (
            <div className="divide-y divide-[#B69CFF]/15 text-xs">
              {auditLogs.map((l) => (
                <div key={l.id} className="py-2.5 flex flex-wrap justify-between gap-2">
                  <div>
                    <span className="font-mono font-semibold text-[#B69CFF]">{l.action}</span>
                    <span className="ml-2 text-[#CBBCE3]">{l.actorEmail}</span>
                  </div>
                  <span className="font-mono text-[#CBBCE3]">{l.createdAt.slice(0, 19).replace('T', ' ')}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : effectiveSection === 'profile' && college ? (
        <form onSubmit={handleSaveCollegeProfile} className="rounded-2xl aurora-glass p-6 space-y-4 max-w-3xl">
          <h2 className="text-base font-bold text-[#F8F3FF]">Update Institution Profile — {college.name}</h2>
          <div className="grid sm:grid-cols-3 gap-3 text-xs">
            <input
              type="text"
              placeholder="Short code (e.g., MITP)"
              value={editCollege.shortCode}
              onChange={(e) => setEditCollege((p) => ({ ...p, shortCode: e.target.value }))}
              className={INPUT_CLS}
            />
            <input
              type="text"
              placeholder="City"
              value={editCollege.city}
              onChange={(e) => setEditCollege((p) => ({ ...p, city: e.target.value }))}
              className={INPUT_CLS}
            />
            <input
              type="url"
              placeholder="Official website"
              value={editCollege.website}
              onChange={(e) => setEditCollege((p) => ({ ...p, website: e.target.value }))}
              className={INPUT_CLS}
            />
          </div>
          <textarea
            rows={3}
            placeholder="Institution overview..."
            value={editCollege.description}
            onChange={(e) => setEditCollege((p) => ({ ...p, description: e.target.value }))}
            className={TEXTAREA_CLS}
          />
          <button type="submit" className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#B69CFF] to-[#FFB477] text-[#21152F] text-xs font-semibold">
            Save Institution Details
          </button>
        </form>
      ) : (
        /* verification & onboarding section */
        <div className="space-y-6">
          {(myVerifications.length > 0 || myMemberships.length > 0) && (
            <div className="rounded-2xl aurora-glass p-5 space-y-3">
              <h2 className="text-sm font-bold text-[#F8F3FF]">My Institutional Status</h2>
              {myVerifications.map((v) => (
                <div key={v.id} className="rounded-xl bg-[#21152F]/65 border border-[#B69CFF]/15 p-3.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div>
                    <p className="font-bold text-[#F8F3FF]">{v.college?.name || 'Submitted College'}</p>
                    <p className="text-[#CBBCE3]">
                      Submitted {v.createdAt.slice(0, 10)}
                      {v.documentName ? ` · Doc: ${v.documentName}` : ''}
                      {v.reviewNotes ? ` · Review Note: ${v.reviewNotes}` : ''}
                    </p>
                  </div>
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[#302044] border border-[#B69CFF]/25 font-semibold capitalize text-[#F8F3FF]">
                    {v.status === 'verified' ? <CheckCircle2 className="w-3.5 h-3.5 text-emerald-300" /> : <Clock className="w-3.5 h-3.5 text-[#FFB477]" />}
                    {v.status.replace('_', ' ')}
                  </span>
                </div>
              ))}
              {myMemberships.map((m) => (
                <div key={m.id} className="rounded-xl bg-[#21152F]/65 border border-[#B69CFF]/15 p-3.5 flex items-center justify-between text-xs">
                  <span>
                    <strong className="text-[#F8F3FF]">{m.college?.name || 'College'}</strong> · <span className="text-[#CBBCE3]">{m.membershipRole.replace('_', ' ')}</span>
                  </span>
                  <span className="capitalize font-semibold text-[#B69CFF]">{m.status}</span>
                </div>
              ))}
            </div>
          )}

          <div className="grid lg:grid-cols-2 gap-6">
            <form onSubmit={handleRegisterCollege} className="rounded-2xl aurora-glass p-6 space-y-4">
              <div className="flex items-center gap-2">
                <Building2 className="w-5 h-5 text-[#B69CFF]" />
                <h2 className="text-base font-bold text-[#F8F3FF]">Register New College for Verification</h2>
              </div>
              <p className="text-xs text-[#CBBCE3]">
                Submit your institution details and optional accreditation/authority document. Once verified by the Platform Admin, you become the verified College Admin.
              </p>

              <div className="grid sm:grid-cols-2 gap-3 text-sm">
                <input
                  required
                  type="text"
                  placeholder="Official College / University Name *"
                  value={regForm.name}
                  onChange={(e) => setRegForm((p) => ({ ...p, name: e.target.value }))}
                  className={`sm:col-span-2 ${INPUT_CLS}`}
                />
                <input
                  type="text"
                  placeholder="Short Code (e.g., VIT)"
                  value={regForm.shortCode}
                  onChange={(e) => setRegForm((p) => ({ ...p, shortCode: e.target.value }))}
                  className={INPUT_CLS}
                />
                <input
                  type="text"
                  placeholder="Official Domain (e.g., mit.edu)"
                  value={regForm.domain}
                  onChange={(e) => setRegForm((p) => ({ ...p, domain: e.target.value }))}
                  className={INPUT_CLS}
                />
                <input
                  type="text"
                  required
                  placeholder="City *"
                  value={regForm.city}
                  onChange={(e) => setRegForm((p) => ({ ...p, city: e.target.value }))}
                  className={INPUT_CLS}
                />
                <input
                  type="text"
                  placeholder="State / Province"
                  value={regForm.state}
                  onChange={(e) => setRegForm((p) => ({ ...p, state: e.target.value }))}
                  className={INPUT_CLS}
                />
                <input
                  type="url"
                  placeholder="Official Website (https://...)"
                  value={regForm.website}
                  onChange={(e) => setRegForm((p) => ({ ...p, website: e.target.value }))}
                  className={`sm:col-span-2 ${INPUT_CLS}`}
                />
              </div>

              <textarea
                rows={2}
                placeholder="Notes for Platform Admin verification..."
                value={regForm.notes}
                onChange={(e) => setRegForm((p) => ({ ...p, notes: e.target.value }))}
                className={TEXTAREA_CLS}
              />

              <div className="flex flex-wrap items-center justify-between gap-3">
                <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-[#B69CFF]/25 bg-[#21152F]/75 text-xs font-semibold text-[#F8F3FF] cursor-pointer hover:border-[#B69CFF]/45">
                  <Upload className="w-4 h-4 text-[#B69CFF]" />
                  {uploadingDoc
                    ? 'Uploading...'
                    : regForm.documentName
                      ? `Attached: ${regForm.documentName}`
                      : 'Attach Verification Doc (PDF/PNG)'}
                  <input
                    type="file"
                    accept="application/pdf,image/png,image/jpeg"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handleUploadVerificationDoc(f);
                    }}
                  />
                </label>

                <button type="submit" className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#B69CFF] to-[#FFB477] text-[#21152F] text-xs font-semibold">
                  Submit for Verification
                </button>
              </div>
            </form>

            <form onSubmit={handleRequestMembership} className="rounded-2xl aurora-glass p-6 space-y-4">
              <h2 className="text-base font-bold text-[#F8F3FF]">Request Organizer / Coordinator Access</h2>
              <p className="text-xs text-[#CBBCE3]">
                Already part of a verified college on CampusForge? Request Organizer or Club Coordinator permissions from your College Admin.
              </p>

              <select
                value={joinForm.collegeId}
                onChange={(e) => setJoinForm((p) => ({ ...p, collegeId: Number(e.target.value) }))}
                className={`w-full text-sm ${INPUT_CLS}`}
              >
                <option value={0}>Select verified college...</option>
                {verifiedColleges.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.city})
                  </option>
                ))}
              </select>

              <select
                value={joinForm.requestedRole}
                onChange={(e) => setJoinForm((p) => ({ ...p, requestedRole: e.target.value }))}
                className={`w-full text-sm ${INPUT_CLS}`}
              >
                <option value="college_organizer">College Organizer (Events, Volunteers, Certificates)</option>
                <option value="club_coordinator">Club Coordinator (Clubs & Student Communities)</option>
                <option value="student">Student Member</option>
              </select>

              <input
                type="text"
                placeholder="Department / Student Council Title"
                value={joinForm.department}
                onChange={(e) => setJoinForm((p) => ({ ...p, department: e.target.value }))}
                className={`w-full text-sm ${INPUT_CLS}`}
              />

              <textarea
                rows={2}
                placeholder="Verification note for your College Admin..."
                value={joinForm.verificationNote}
                onChange={(e) => setJoinForm((p) => ({ ...p, verificationNote: e.target.value }))}
                className={TEXTAREA_CLS}
              />

              <button type="submit" className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#FF7867] to-[#FFB477] text-[#21152F] text-xs font-semibold">
                Request College Access
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
