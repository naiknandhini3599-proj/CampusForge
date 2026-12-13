import { useCallback, useEffect, useState } from 'react';
import {
  Award,
  BarChart3,
  Calendar,
  CalendarPlus,
  CheckCircle2,
  Clock,
  Download,
  Edit3,
  FileEdit,
  FileSpreadsheet,
  History,
  Megaphone,
  Plus,
  QrCode,
  RefreshCw,
  Send,
  ShieldAlert,
  ShieldX,
  Trash2,
  Upload,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useAuth } from '../context/AuthContext';
import { useDemo } from '../context/DemoContext';
import { authFetch } from '../lib/firebase';
import { DEMO_ANNOUNCEMENTS, DEMO_CERTIFICATES, DEMO_CLUBS, DEMO_EVENTS, DEMO_VOLUNTEERS } from '../data/demoSampleData';
import type { AppRoute, CampusAnnouncement, CampusClub, CampusEvent, CertificateItem, OrganizerPermissionsInfo } from '../types';

export type OrganizerSection =
  | 'dashboard'
  | 'create'
  | 'events'
  | 'drafts'
  | 'pending-approvals'
  | 'registrations'
  | 'participants'
  | 'attendance'
  | 'volunteers'
  | 'team-allocation'
  | 'certificates'
  | 'announcements'
  | 'analytics'
  | 'reports';

interface CategoryOption {
  id: number;
  name: string;
}

interface RegistrationRow {
  id: number;
  eventId: number;
  userId: number;
  status: string;
  ticketCode: string;
  studentName: string;
  studentEmail: string;
  studentCollege: string;
  department: string;
  attendanceId?: number | null;
  attendanceStatus: string;
  checkInMethod: string | null;
}

interface OrganizerVolunteerData {
  opportunities: { id: number; eventId: number | null; title: string; roleName: string; eventTitle: string; slotsNeeded: number; status: string }[];
  applications: {
    id: number;
    opportunityId: number;
    studentName: string;
    studentEmail: string;
    eventTitle: string;
    motivation: string;
    availability: string;
    preferredTeam?: string;
    experience?: string;
    status: string;
  }[];
  assignments: {
    id: number;
    eventId: number | null;
    userId: number;
    studentName: string;
    studentEmail: string;
    eventTitle: string;
    assignedRole: string;
    shiftTime: string;
    locationArea: string;
    tasks: { id: number; title: string; status: string; submissionNote: string }[];
    attendance: { id: number; hoursLogged: number; status: string } | null;
  }[];
}

interface VolunteerTeamRow {
  id: number;
  name: string;
  description: string;
  locationArea: string;
  eventId: number | null;
  eventTitle: string;
  clubId: number | null;
  clubName: string;
  maxMembers: number;
  members: { id: number; userId: number; fullName: string; email: string; department: string; roleInTeam: string }[];
  leaders: { id: number; userId: number; fullName: string; email: string; title: string }[];
}

interface FacultyOption {
  id: number;
  fullName: string;
  department?: string;
}

interface ApprovalStepRow {
  id: number;
  stage: string;
  decision: string;
  comments: string;
  reviewerName: string;
  createdAt: string;
}

interface AttendanceAuditLogRow {
  id: number;
  attendanceType: string;
  targetName: string;
  editorName: string;
  previousStatus: string;
  newStatus: string;
  previousHours?: number | null;
  newHours?: number | null;
  reason: string;
  createdAt: string;
}

interface CertTemplate {
  id: number;
  name: string;
  certificateType: string;
  titleText: string;
  issuerName: string;
  issuerTitle: string;
}

const EVENT_STATUSES = [
  'Draft',
  'Pending Approval',
  'Published',
  'Registration Open',
  'Registration Closed',
  'Ongoing',
  'Completed',
  'Cancelled',
];

const POSTER_PRESETS = [
  '/src/assets/images/event_hackathon_arena_1797143777488.jpg',
  '/src/assets/images/event_robotics_expo_1797143777565.jpg',
  '/src/assets/images/hero_campus_innovation_1797143775478.jpg',
];

const DARK_INPUT =
  'h-10 px-3 rounded-xl border border-[#B69CFF]/25 bg-[#21152F]/75 text-[#F8F3FF] placeholder:text-[#9D8CB8] focus:outline-none focus:border-[#B69CFF]';

export function OrganizerDashboard({
  section = 'dashboard',
  navigate,
}: {
  section?: OrganizerSection;
  navigate: (route: AppRoute) => void;
}) {
  const { profile, organizerPermissions, toast, confirm } = useAuth();
  const { isDemoMode } = useDemo();

  const [loading, setLoading] = useState(true);
  const [eventsList, setEventsList] = useState<CampusEvent[]>([]);
  const [categories, setCategories] = useState<CategoryOption[]>([]);
  const [clubsList, setClubsList] = useState<CampusClub[]>([]);
  const [announcementsList, setAnnouncementsList] = useState<CampusAnnouncement[]>([]);
  const [livePermissions, setLivePermissions] = useState<OrganizerPermissionsInfo | null>(organizerPermissions);
  const [volData, setVolData] = useState<OrganizerVolunteerData>({ opportunities: [], applications: [], assignments: [] });
  const [teamsList, setTeamsList] = useState<VolunteerTeamRow[]>([]);
  const [facultyList, setFacultyList] = useState<FacultyOption[]>([]);
  const [approvalHistoryMap, setApprovalHistoryMap] = useState<Record<number, ApprovalStepRow[]>>({});
  const [attAuditLogs, setAttAuditLogs] = useState<AttendanceAuditLogRow[]>([]);
  const [correctionDraft, setCorrectionDraft] = useState<{
    reg: RegistrationRow;
    newStatus: 'present' | 'absent' | 'excused';
    reason: string;
  } | null>(null);
  const [templates, setTemplates] = useState<CertTemplate[]>([]);

  const [selectedEventId, setSelectedEventId] = useState<number>(0);
  const [registrations, setRegistrations] = useState<RegistrationRow[]>([]);
  const [participantSearch, setParticipantSearch] = useState('');
  const [qrCheckIn, setQrCheckIn] = useState<{ checkInCode?: string; qrDataUrl?: string } | null>(null);
  const [scanTicketCode, setScanTicketCode] = useState('');
  const [eventCerts, setEventCerts] = useState<CertificateItem[]>([]);
  const [eligibilityMap, setEligibilityMap] = useState<Record<number, { eligible: boolean; reason?: string }>>({});

  const [eventModalOpen, setEventModalOpen] = useState(false);
  const [editingEventId, setEditingEventId] = useState<number | null>(null);
  const [eventForm, setEventForm] = useState({
    title: '',
    description: '',
    category: 'Hackathon',
    format: 'Offline' as 'Online' | 'Offline' | 'Hybrid',
    status: 'Draft',
    clubId: 0,
    facultyAdvisorId: 0,
    eventDate: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10),
    endDate: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10),
    eventTime: '10:00 AM',
    venue: '',
    onlineMeetingUrl: '',
    onlineAccessNotes: '',
    registrationOpensAt: new Date().toISOString().slice(0, 10),
    registrationDeadline: new Date(Date.now() + 6 * 86400000).toISOString().slice(0, 10),
    maxCapacity: 150,
    eligibility: 'all_colleges',
    eligibilityDetails: '',
    requiresApproval: false,
    volunteerRecruitmentOpen: false,
    requiredVolunteerCount: 0,
    volunteerRoleDetails: '',
    certificateEnabled: true,
    instructions: '',
    contactInfo: '',
    imageUrl: POSTER_PRESETS[0],
  });
  const [uploadingPoster, setUploadingPoster] = useState(false);

  const [annForm, setAnnForm] = useState({
    title: '',
    category: 'College Notices',
    summary: '',
    content: '',
    isPinned: false,
  });

  const [oppModalOpen, setOppModalOpen] = useState(false);
  const [oppForm, setOppForm] = useState({
    eventId: 0,
    title: '',
    roleName: '',
    description: '',
    dutiesText: '',
    slotsNeeded: 10,
    hoursEstimated: 6,
    deadline: new Date().toISOString().slice(0, 10),
  });

  const [newTeamForm, setNewTeamForm] = useState({
    name: '',
    description: '',
    locationArea: '',
    eventId: 0,
    maxMembers: 20,
  });
  const [teamMemberForm, setTeamMemberForm] = useState({ teamId: 0, userId: 0, roleInTeam: 'Volunteer' });
  const [teamLeaderForm, setTeamLeaderForm] = useState({ teamId: 0, userId: 0, title: 'Volunteer Team Leader' });
  const [selectedTeamForApp, setSelectedTeamForApp] = useState<Record<number, number>>({});

  const [taskDrafts, setTaskDrafts] = useState<Record<number, { title: string; instructions: string }>>({});
  const [hoursDrafts, setHoursDrafts] = useState<Record<number, number>>({});

  const [selectedRecipientIds, setSelectedRecipientIds] = useState<number[]>([]);
  const [certTargetMode, setCertTargetMode] = useState<'event' | 'club'>('event');
  const [selectedClubId, setSelectedClubId] = useState<number>(0);
  const [certType, setCertType] = useState<'participant' | 'volunteer' | 'club_member' | 'leadership' | 'winner' | 'coordinator'>('participant');
  const [certRoleLabel, setCertRoleLabel] = useState('');
  const [selectedTemplateId, setSelectedTemplateId] = useState<number>(0);
  const [templateForm, setTemplateForm] = useState({ name: '', titleText: '', issuerTitle: 'Event Organizer' });
  const [correctCertTarget, setCorrectCertTarget] = useState<{
    cert: CertificateItem;
    reason: string;
    roleOrAchievement: string;
  } | null>(null);

  const canPublishDirectly = Boolean(
    livePermissions?.canPublishDirectly ||
      profile?.role === 'college_admin' ||
      profile?.role === 'platform_admin',
  );

  const loadBase = useCallback(async () => {
    setLoading(true);
    try {
      if (isDemoMode) {
        setEventsList(DEMO_EVENTS);
        setCategories([{ id: 1, name: 'Hackathon' }, { id: 2, name: 'Workshop' }]);
        setClubsList(DEMO_CLUBS);
        setAnnouncementsList(DEMO_ANNOUNCEMENTS);
        setTeamsList([]);
        setFacultyList([]);
        setAttAuditLogs([]);
        setLivePermissions({
          canCreateEvents: true,
          canPublishDirectly: false,
          canManageVolunteers: true,
          canIssueCertificates: true,
          canManageClubs: false,
          canVerifyAttendance: true,
          isFacultyCoordinator: false,
          status: 'active',
        });
        setVolData({
          opportunities: DEMO_VOLUNTEERS.map((v) => ({
            id: v.id,
            eventId: v.eventId || null,
            title: v.title,
            roleName: v.roleName,
            eventTitle: v.eventTitle || '',
            slotsNeeded: v.slotsNeeded,
            status: v.status,
          })),
          applications: [],
          assignments: [],
        });
        setSelectedEventId(DEMO_EVENTS[0].id);
        setEventCerts(DEMO_CERTIFICATES);
        return;
      }

      const [ovRes, evRes, catRes, volRes, tplRes, teamRes, facRes, auditRes, clubRes] = await Promise.all([
        authFetch('/api/organizer/overview'),
        authFetch('/api/events?scope=managed'),
        fetch('/api/categories'),
        authFetch('/api/organizer/volunteers'),
        authFetch('/api/certificates/templates'),
        authFetch('/api/volunteer-teams'),
        authFetch('/api/student/faculty-directory'),
        authFetch('/api/attendance/audit-logs'),
        authFetch('/api/clubs'),
      ]);

      let fallbackClubs: CampusClub[] = [];
      if (ovRes.ok) {
        const od = await ovRes.json();
        if (od.permissions) setLivePermissions(od.permissions);
        fallbackClubs = od.clubs || [];
        setAnnouncementsList(od.announcements || []);
      }
      if (clubRes.ok) {
        const cd = await clubRes.json();
        const allClubs: CampusClub[] = cd.clubs || [];
        const myCollegeClubs = profile?.collegeId
          ? allClubs.filter((c) => !c.collegeId || c.collegeId === profile.collegeId)
          : allClubs;
        setClubsList(myCollegeClubs.length > 0 ? myCollegeClubs : fallbackClubs);
      } else {
        setClubsList(fallbackClubs);
      }
      if (evRes.ok) {
        const d = await evRes.json();
        const evs: CampusEvent[] = d.events || [];
        setEventsList(evs);
        if (evs.length > 0 && !selectedEventId) {
          setSelectedEventId(evs[0].id);
        }
      }
      if (catRes.ok) {
        const d = await catRes.json();
        setCategories(d.categories || []);
      }
      if (volRes.ok) {
        setVolData(await volRes.json());
      }
      if (tplRes.ok) {
        const d = await tplRes.json();
        setTemplates(d.templates || []);
      }
      if (teamRes.ok) {
        const d = await teamRes.json();
        setTeamsList(d.teams || []);
      }
      if (facRes.ok) {
        const d = await facRes.json();
        setFacultyList(d.faculty || []);
      }
      if (auditRes.ok) {
        const d = await auditRes.json();
        setAttAuditLogs(d.logs || []);
      }
    } catch {
      toast('Failed to load organizer console data.', 'error');
    } finally {
      setLoading(false);
    }
  }, [isDemoMode, profile?.collegeId, selectedEventId, toast]);

  useEffect(() => {
    loadBase();
  }, [loadBase]);

  const loadEventDetails = useCallback(
    async (evId: number) => {
      if (!evId || isDemoMode) return;
      try {
        const [regRes, qrRes, certRes] = await Promise.all([
          authFetch(`/api/events/${evId}/registrations`),
          authFetch(`/api/events/${evId}/qr-checkin`),
          authFetch(`/api/events/${evId}/certificates`),
        ]);
        let regs: RegistrationRow[] = [];
        if (regRes.ok) {
          const d = await regRes.json();
          regs = d.registrations || [];
          setRegistrations(regs);
        }
        if (qrRes.ok) {
          setQrCheckIn(await qrRes.json());
        }
        if (certRes.ok) {
          const d = await certRes.json();
          setEventCerts(d.certificates || []);
        }
        if (regs.length > 0) {
          const eligRes = await authFetch('/api/certificates/check-eligibility', {
            method: 'POST',
            body: JSON.stringify({
              eventId: evId,
              userIds: regs.map((r) => r.userId),
              certificateType: certType,
            }),
          });
          if (eligRes.ok) {
            const ed = await eligRes.json();
            const map: Record<number, { eligible: boolean; reason?: string }> = {};
            for (const r of ed.results || []) {
              map[r.userId] = { eligible: r.eligible, reason: r.reason };
            }
            setEligibilityMap(map);
          }
        } else {
          setEligibilityMap({});
        }
      } catch {
        toast('Could not load event operations details.', 'error');
      }
    },
    [certType, isDemoMode, toast],
  );

  useEffect(() => {
    if (certTargetMode === 'event' && selectedEventId > 0) {
      loadEventDetails(selectedEventId);
    }
  }, [certTargetMode, selectedEventId, loadEventDetails]);

  useEffect(() => {
    const checkClubElig = async () => {
      if (isDemoMode || certTargetMode !== 'club' || !selectedClubId) return;
      const club = clubsList.find((c) => c.id === selectedClubId);
      const memberIds = (club?.membersList || []).filter((m) => m.status === 'active').map((m) => m.userId);
      if (memberIds.length === 0) {
        setEligibilityMap({});
        return;
      }
      try {
        const eligRes = await authFetch('/api/certificates/check-eligibility', {
          method: 'POST',
          body: JSON.stringify({
            clubId: selectedClubId,
            userIds: memberIds,
            certificateType: certType,
          }),
        });
        if (eligRes.ok) {
          const ed = await eligRes.json();
          const map: Record<number, { eligible: boolean; reason?: string }> = {};
          for (const r of ed.results || []) {
            map[r.userId] = { eligible: r.eligible, reason: r.reason };
          }
          setEligibilityMap(map);
        }
      } catch {
        setEligibilityMap({});
      }
    };
    checkClubElig();
  }, [certTargetMode, selectedClubId, certType, clubsList, isDemoMode]);

  const handlePosterUpload = async (file: File) => {
    if (isDemoMode) {
      toast('Poster uploads require Live Mode.', 'info');
      return;
    }
    setUploadingPoster(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('visibility', 'public');
      const res = await authFetch('/api/uploads', { method: 'POST', body: fd });
      const data = await res.json();
      if (!res.ok) {
        toast(data.error || 'Poster upload failed', 'error');
        return;
      }
      setEventForm((prev) => ({ ...prev, imageUrl: data.url }));
      toast('Event poster uploaded.', 'success');
    } catch {
      toast('Failed to upload poster.', 'error');
    } finally {
      setUploadingPoster(false);
    }
  };

  const saveEventWithStatus = async (overrideStatus?: string) => {
    if (isDemoMode) {
      toast('Demo Mode is read-only. Create real events in Live Mode after college verification.', 'info');
      setEventModalOpen(false);
      return;
    }
    const targetStatus = overrideStatus || eventForm.status;
    if (['Published', 'Registration Open', 'Approved'].includes(targetStatus) && !canPublishDirectly) {
      toast('Direct publishing requires College Admin permission. Submit for approval instead.', 'error');
      return;
    }
    try {
      const payload = {
        ...eventForm,
        clubId: eventForm.clubId > 0 ? eventForm.clubId : null,
        status: targetStatus,
      };
      const url = editingEventId ? `/api/events/${editingEventId}` : '/api/events';
      const method = editingEventId ? 'PUT' : 'POST';
      const res = await authFetch(url, { method, body: JSON.stringify(payload) });
      const data = await res.json();
      if (!res.ok) {
        toast(data.error || 'Could not save event', 'error');
        return;
      }
      toast(
        targetStatus === 'Pending Approval'
          ? 'Event submitted to College Admin for approval.'
          : editingEventId
            ? 'Event updated.'
            : 'Event saved.',
        'success',
      );
      setEventModalOpen(false);
      setEditingEventId(null);
      await loadBase();
      if (data.event?.id) setSelectedEventId(data.event.id);
      if (section === 'create') {
        navigate(targetStatus === 'Draft' ? '/organizer/drafts' : targetStatus === 'Pending Approval' ? '/organizer/pending-approvals' : '/organizer/events');
      }
    } catch {
      toast('Failed to save event.', 'error');
    }
  };

  const handleSaveEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    await saveEventWithStatus();
  };

  const handleSubmitForApproval = async (eventId: number) => {
    if (isDemoMode) return;
    const res = await authFetch(`/api/events/${eventId}/submit`, { method: 'POST' });
    const d = await res.json();
    if (!res.ok) {
      toast(d.error || 'Could not submit event for approval', 'error');
      return;
    }
    toast('Submitted to institutional review queue!', 'success');
    await loadBase();
  };

  const handleLoadApprovals = async (eventId: number) => {
    if (isDemoMode) {
      setApprovalHistoryMap((prev) => ({ ...prev, [eventId]: [] }));
      return;
    }
    const res = await authFetch(`/api/events/${eventId}/approvals`);
    if (res.ok) {
      const d = await res.json();
      setApprovalHistoryMap((prev) => ({ ...prev, [eventId]: d.approvals || [] }));
    }
  };

  const handlePostOrganizerAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isDemoMode) {
      toast('Demo Mode is read-only.', 'info');
      return;
    }
    const res = await authFetch('/api/announcements', {
      method: 'POST',
      body: JSON.stringify(annForm),
    });
    const d = await res.json();
    if (!res.ok) {
      toast(d.error || 'Could not post announcement', 'error');
      return;
    }
    toast('Announcement published to college feed!', 'success');
    setAnnForm({ title: '', category: 'College Notices', summary: '', content: '', isPinned: false });
    await loadBase();
  };

  const handleDeleteEvent = async (ev: CampusEvent) => {
    const ok = await confirm({
      title: 'Delete Event',
      message: `Delete "${ev.title}" and all associated registrations? This action cannot be undone.`,
      confirmLabel: 'Delete Event',
      destructive: true,
    });
    if (!ok) return;
    if (isDemoMode) {
      toast('Demo Mode is read-only.', 'info');
      return;
    }
    const res = await authFetch(`/api/events/${ev.id}`, { method: 'DELETE' });
    if (res.ok) {
      toast('Event deleted.', 'success');
      await loadBase();
    } else {
      const d = await res.json().catch(() => ({}));
      toast(d.error || 'Delete failed', 'error');
    }
  };

  const handleRegistrationStatus = async (regId: number, status: 'approved' | 'rejected' | 'waitlisted') => {
    const res = await authFetch(`/api/events/${selectedEventId}/registrations/${regId}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    if (res.ok) {
      toast(`Registration marked ${status}.`, 'success');
      await loadEventDetails(selectedEventId);
    } else {
      toast('Failed to update registration.', 'error');
    }
  };

  const handleCheckIn = async (payload: { userId?: number; ticketCode?: string; status?: string; reason?: string }) => {
    const res = await authFetch(`/api/events/${selectedEventId}/checkin`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) {
      toast(data.error || 'Check-in failed', 'error');
      return;
    }
    toast('Participant attendance verified.', 'success');
    setScanTicketCode('');
    await Promise.all([loadEventDetails(selectedEventId), loadBase()]);
  };

  const handleSubmitCorrection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!correctionDraft) return;
    if (isDemoMode) {
      toast('Attendance corrections require Live Mode.', 'info');
      setCorrectionDraft(null);
      return;
    }
    if (!correctionDraft.reason.trim()) {
      toast('Please enter an audit reason for this correction.', 'error');
      return;
    }
    if (correctionDraft.reg.attendanceId) {
      const res = await authFetch('/api/attendance/corrections', {
        method: 'POST',
        body: JSON.stringify({
          attendanceType: 'event_participant',
          recordId: correctionDraft.reg.attendanceId,
          newStatus: correctionDraft.newStatus,
          reason: correctionDraft.reason.trim(),
        }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast(d.error || 'Could not apply attendance correction', 'error');
        return;
      }
      toast('Attendance correction logged and saved.', 'success');
    } else {
      await handleCheckIn({
        userId: correctionDraft.reg.userId,
        status: correctionDraft.newStatus,
        reason: correctionDraft.reason.trim(),
      });
    }
    setCorrectionDraft(null);
    await Promise.all([loadEventDetails(selectedEventId), loadBase()]);
  };

  const handleCreateOpp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isDemoMode) {
      toast('Demo Mode is read-only.', 'info');
      return;
    }
    const duties = oppForm.dutiesText
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);
    const res = await authFetch('/api/volunteers/opportunities', {
      method: 'POST',
      body: JSON.stringify({
        eventId: oppForm.eventId || selectedEventId || null,
        title: oppForm.title,
        roleName: oppForm.roleName,
        description: oppForm.description,
        duties,
        slotsNeeded: oppForm.slotsNeeded,
        hoursEstimated: oppForm.hoursEstimated,
        deadline: oppForm.deadline,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      toast(data.error || 'Failed to post volunteer role', 'error');
      return;
    }
    toast('Volunteer opportunity published.', 'success');
    setOppModalOpen(false);
    await loadBase();
  };

  const handleVolunteerAppDecision = async (
    appId: number,
    status: 'under_review' | 'shortlisted' | 'selected' | 'rejected',
  ) => {
    if (isDemoMode) {
      toast('Volunteer review actions require Live Mode.', 'info');
      return;
    }
    const res = await authFetch(`/api/volunteers/applications/${appId}`, {
      method: 'PATCH',
      body: JSON.stringify({
        status,
        teamId: selectedTeamForApp[appId] || undefined,
      }),
    });
    if (res.ok) {
      toast(`Application moved to ${status.replace('_', ' ')}.`, 'success');
      await loadBase();
    } else {
      const d = await res.json().catch(() => ({}));
      toast(d.error || 'Action failed', 'error');
    }
  };

  const handleCreateTeam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isDemoMode) {
      toast('Creating volunteer teams requires Live Mode.', 'info');
      return;
    }
    const res = await authFetch('/api/volunteer-teams', {
      method: 'POST',
      body: JSON.stringify({
        ...newTeamForm,
        eventId: newTeamForm.eventId || null,
      }),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) {
      toast(d.error || 'Failed to create volunteer team', 'error');
      return;
    }
    toast('Volunteer team created.', 'success');
    setNewTeamForm({ name: '', description: '', locationArea: '', eventId: 0, maxMembers: 20 });
    await loadBase();
  };

  const handleAddTeamMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isDemoMode || !teamMemberForm.teamId || !teamMemberForm.userId) return;
    const res = await authFetch(`/api/volunteer-teams/${teamMemberForm.teamId}/members`, {
      method: 'POST',
      body: JSON.stringify({ userId: teamMemberForm.userId, roleInTeam: teamMemberForm.roleInTeam }),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) {
      toast(d.error || 'Could not assign team member', 'error');
      return;
    }
    toast('Volunteer assigned to team.', 'success');
    setTeamMemberForm({ teamId: 0, userId: 0, roleInTeam: 'Volunteer' });
    await loadBase();
  };

  const handlePromoteTeamLeader = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isDemoMode || !teamLeaderForm.teamId || !teamLeaderForm.userId) return;
    const res = await authFetch(`/api/volunteer-teams/${teamLeaderForm.teamId}/leaders`, {
      method: 'POST',
      body: JSON.stringify({ userId: teamLeaderForm.userId, title: teamLeaderForm.title }),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) {
      toast(d.error || 'Could not appoint volunteer leader', 'error');
      return;
    }
    toast('Volunteer Leader appointed for team.', 'success');
    setTeamLeaderForm({ teamId: 0, userId: 0, title: 'Volunteer Team Leader' });
    await loadBase();
  };

  const handleAssignTask = async (assignmentId: number) => {
    const draft = taskDrafts[assignmentId];
    if (!draft?.title?.trim()) return;
    const res = await authFetch(`/api/volunteers/assignments/${assignmentId}/tasks`, {
      method: 'POST',
      body: JSON.stringify(draft),
    });
    if (res.ok) {
      toast('Volunteer duty assigned.', 'success');
      setTaskDrafts((prev) => ({ ...prev, [assignmentId]: { title: '', instructions: '' } }));
      await loadBase();
    } else {
      toast('Could not assign task.', 'error');
    }
  };

  const handleVerifyVolTask = async (taskId: number, status: 'Verified' | 'Rejected') => {
    const res = await authFetch(`/api/volunteers/tasks/${taskId}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    if (res.ok) {
      toast(`Volunteer task ${status.toLowerCase()}.`, 'success');
      await loadBase();
    }
  };

  const handleVerifyVolAttendance = async (assignmentId: number) => {
    const hoursLogged = hoursDrafts[assignmentId] ?? 4;
    const res = await authFetch(`/api/volunteers/assignments/${assignmentId}/attendance`, {
      method: 'POST',
      body: JSON.stringify({ hoursLogged, status: 'verified' }),
    });
    if (res.ok) {
      toast('Volunteer hours verified.', 'success');
      await loadBase();
    }
  };

  const handleIssueCertificates = async (userIds: number[]) => {
    if (isDemoMode) {
      toast('Certificate PDF generation requires Live Mode.', 'info');
      return;
    }
    if ((certTargetMode === 'event' && !selectedEventId) || (certTargetMode === 'club' && !selectedClubId) || userIds.length === 0) {
      toast('Select a valid event or club and at least one eligible recipient.', 'error');
      return;
    }
    const res = await authFetch('/api/certificates/issue', {
      method: 'POST',
      body: JSON.stringify({
        eventId: certTargetMode === 'event' ? selectedEventId : null,
        clubId: certTargetMode === 'club' ? selectedClubId : null,
        recipientUserIds: userIds,
        certificateType: certType,
        roleOrAchievement: certRoleLabel.trim() || undefined,
        templateId: selectedTemplateId || null,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      toast(data.error || 'Certificate issuance blocked', 'error');
      return;
    }
    toast(`Issued ${data.issued?.length || 0} certificate(s). Skipped: ${data.skipped?.length || 0}.`, 'success');
    setSelectedRecipientIds([]);
    if (certTargetMode === 'event') {
      await loadEventDetails(selectedEventId);
    }
  };

  const handleRevokeCert = async (certId: number) => {
    const ok = await confirm({
      title: 'Revoke Certificate',
      message: 'Revoking immediately marks this credential invalid on the public /verify registry. Continue?',
      confirmLabel: 'Revoke Certificate',
      destructive: true,
    });
    if (!ok) return;
    const res = await authFetch(`/api/certificates/${certId}/revoke`, {
      method: 'POST',
      body: JSON.stringify({ reason: 'Revoked by event organizer' }),
    });
    if (res.ok) {
      toast('Certificate revoked.', 'success');
      await loadEventDetails(selectedEventId);
    }
  };

  const handleCorrectCertificate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!correctCertTarget || isDemoMode) return;
    if (!correctCertTarget.reason.trim()) {
      toast('Please specify a correction reason.', 'error');
      return;
    }
    const res = await authFetch(`/api/certificates/${correctCertTarget.cert.id}/correct`, {
      method: 'POST',
      body: JSON.stringify({
        reason: correctCertTarget.reason.trim(),
        roleOrAchievement: correctCertTarget.roleOrAchievement.trim(),
        certificateType: correctCertTarget.cert.certificateType,
      }),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) {
      toast(d.error || 'Failed to reissue certificate', 'error');
      return;
    }
    toast(`Certificate corrected and reissued (${d.certificate?.certificateCode || 'updated'}).`, 'success');
    setCorrectCertTarget(null);
    await loadEventDetails(selectedEventId);
  };

  const handleCreateTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await authFetch('/api/certificates/templates', {
      method: 'POST',
      body: JSON.stringify({ ...templateForm, certificateType: certType }),
    });
    if (res.ok) {
      toast('Certificate template saved.', 'success');
      setTemplateForm({ name: '', titleText: '', issuerTitle: 'Event Organizer' });
      await loadBase();
    }
  };

  const downloadCsv = async (type: 'events' | 'registrations' | 'certificates') => {
    if (isDemoMode) {
      toast('CSV export requires Live Mode.', 'info');
      return;
    }
    const url =
      type === 'registrations' && selectedEventId
        ? `/api/exports/registrations?eventId=${selectedEventId}`
        : `/api/exports/${type}`;
    const res = await authFetch(url);
    if (!res.ok) {
      toast('CSV export failed.', 'error');
      return;
    }
    const blob = await res.blob();
    const objectUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = objectUrl;
    a.download = `campusforge-${type}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(objectUrl);
  };

  const chartData = eventsList.slice(0, 6).map((e) => ({
    name: e.title.length > 18 ? e.title.slice(0, 18) + '…' : e.title,
    Registrations: e.registeredCount,
    Attended: e.attendedCount ?? 0,
  }));
  const eligibleUserIds = registrations.filter((r) => eligibilityMap[r.userId]?.eligible).map((r) => r.userId);

  const draftEvents = eventsList.filter((e) => e.status === 'Draft');
  const pendingApprovalEvents = eventsList.filter((e) => ['Pending Approval', 'Changes Requested', 'Rejected'].includes(e.status));
  const totalRegistrationsCount = eventsList.reduce((sum, e) => sum + (e.registeredCount || 0), 0);
  const totalAttendedCount = eventsList.reduce((sum, e) => sum + (e.attendedCount || 0), 0);

  const openEditModal = (ev: CampusEvent) => {
    const evExt = ev as CampusEvent & { facultyAdvisorId?: number | null; requiredVolunteerCount?: number };
    setEditingEventId(ev.id);
    setEventForm({
      title: ev.title,
      description: ev.description,
      category: ev.category,
      format: ev.format,
      status: ev.status,
      clubId: ev.clubId || 0,
      facultyAdvisorId: evExt.facultyAdvisorId || 0,
      eventDate: ev.eventDate,
      endDate: ev.endDate || ev.eventDate,
      eventTime: ev.eventTime,
      venue: ev.venue,
      onlineMeetingUrl: ev.onlineMeetingUrl || '',
      onlineAccessNotes: ev.onlineAccessNotes || '',
      registrationOpensAt: ev.eventDate,
      registrationDeadline: ev.registrationDeadline,
      maxCapacity: ev.maxCapacity,
      eligibility: ev.eligibility || 'all_colleges',
      eligibilityDetails: ev.eligibilityDetails || '',
      requiresApproval: Boolean(ev.requiresApproval),
      volunteerRecruitmentOpen: Boolean(ev.volunteerRecruitmentOpen),
      requiredVolunteerCount: evExt.requiredVolunteerCount || 0,
      volunteerRoleDetails: '',
      certificateEnabled: ev.certificateEnabled !== false,
      instructions: '',
      contactInfo: '',
      imageUrl: ev.imageUrl || POSTER_PRESETS[0],
    });
    setEventModalOpen(true);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#FF7867]">Event Operations</p>
          <h1 className="mt-1 text-2xl md:text-3xl font-bold text-[#F8F3FF] tracking-tight">Organizer Console</h1>
          <p className="mt-1 text-sm text-[#CBBCE3]">
            {profile?.collegeName || 'Institutional Operations'} · Manage events, approvals, QR attendance, volunteers, and PDF certificates.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => downloadCsv('events')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl aurora-glass text-xs font-semibold text-[#F8F3FF] hover:border-[#B69CFF]/50"
          >
            <FileSpreadsheet className="w-4 h-4" /> Export CSV
          </button>
          <button
            type="button"
            onClick={() => {
              setEditingEventId(null);
              navigate('/organizer/events/create');
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#FF7867] to-[#FFB477] text-[#21152F] text-xs font-semibold"
          >
            <CalendarPlus className="w-4 h-4" /> Create Event
          </button>
        </div>
      </div>

      {/* Section Sub-Nav */}
      <div className="flex flex-wrap gap-1.5 p-1 aurora-glass rounded-xl overflow-x-auto">
        {(
          [
            ['/organizer/dashboard', 'Dashboard', 'dashboard', BarChart3],
            ['/organizer/events/create', 'Create Event', 'create', CalendarPlus],
            ['/organizer/events', `My Events (${eventsList.length})`, 'events', Calendar],
            ['/organizer/drafts', `Drafts (${draftEvents.length})`, 'drafts', FileEdit],
            ['/organizer/pending-approvals', `Approvals (${pendingApprovalEvents.length})`, 'pending-approvals', Clock],
            ['/organizer/registrations', 'Registrations', 'registrations', Users],
            ['/organizer/participants', 'Participants', 'participants', Users],
            ['/organizer/attendance', 'QR Check-In', 'attendance', QrCode],
            ['/organizer/volunteers', 'Volunteers', 'volunteers', Users],
            ['/organizer/team-allocation', 'Team Allocation', 'team-allocation', UserCheck],
            ['/organizer/certificates', 'Certificates', 'certificates', Award],
            ['/organizer/announcements', 'Announcements', 'announcements', Megaphone],
            ['/organizer/analytics', 'Analytics', 'analytics', BarChart3],
            ['/organizer/reports', 'Reports', 'reports', FileSpreadsheet],
          ] as [AppRoute, string, OrganizerSection, typeof Calendar][]
        ).map(([r, label, sec, Icon]) => (
          <button
            key={r}
            type="button"
            onClick={() => navigate(r)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
              section === sec
                ? 'bg-gradient-to-r from-[#FF7867] to-[#FFB477] text-[#21152F]'
                : 'text-[#CBBCE3] hover:text-[#F8F3FF]'
            }`}
          >
            <Icon className="w-3.5 h-3.5" /> {label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="h-56 rounded-2xl aurora-glass animate-pulse" />
      ) : section === 'dashboard' ? (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              { label: 'Managed Events', val: eventsList.length, accent: 'text-[#B69CFF]', route: '/organizer/events' as AppRoute },
              { label: 'Drafts & Pending', val: draftEvents.length + pendingApprovalEvents.length, accent: 'text-[#FFB477]', route: '/organizer/pending-approvals' as AppRoute },
              { label: 'Total Registrations', val: totalRegistrationsCount, accent: 'text-[#FF7867]', route: '/organizer/registrations' as AppRoute },
              { label: 'Verified Attendance', val: totalAttendedCount, accent: 'text-emerald-300', route: '/organizer/attendance' as AppRoute },
            ].map((stat) => (
              <button
                key={stat.label}
                type="button"
                onClick={() => navigate(stat.route)}
                className="text-left rounded-2xl aurora-glass p-5 hover:border-[#B69CFF]/45 transition-colors"
              >
                <p className="text-xs text-[#CBBCE3]">{stat.label}</p>
                <p className={`mt-1 text-2xl font-bold font-mono tabular-nums ${stat.accent}`}>{stat.val}</p>
              </button>
            ))}
          </div>

          <div className="rounded-2xl aurora-glass p-5 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-[#FFB477]" />
              <span className="text-[#F8F3FF] font-semibold">Publishing Permission:</span>
              <span className={canPublishDirectly ? 'text-emerald-300 font-semibold' : 'text-[#FFB477] font-semibold'}>
                {canPublishDirectly
                  ? 'Direct Publish Authorized by College Admin'
                  : 'Approval Required — Events submit to College Admin review queue before publishing'}
              </span>
            </div>
            <button
              type="button"
              onClick={() => navigate('/organizer/events/create')}
              className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-[#B69CFF] to-[#FFB477] text-[#21152F] font-semibold"
            >
              Launch New Event →
            </button>
          </div>

          {eventsList.length > 0 && (
            <div className="rounded-2xl aurora-glass p-5">
              <div className="flex items-center gap-2 mb-4">
                <BarChart3 className="w-4 h-4 text-[#B69CFF]" />
                <h2 className="text-sm font-bold text-[#F8F3FF]">Registrations vs Verified Attendance</h2>
              </div>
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
                      cursor={{ fill: 'rgba(182,156,255,0.08)' }}
                    />
                    <Legend wrapperStyle={{ color: '#CBBCE3', fontSize: '12px' }} />
                    <Bar dataKey="Registrations" fill="#B69CFF" radius={[6, 6, 0, 0]} />
                    <Bar dataKey="Attended" fill="#FF7867" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}
        </div>
      ) : section === 'create' ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            saveEventWithStatus('Draft');
          }}
          className="rounded-2xl aurora-glass p-6 space-y-5 max-w-4xl"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#B69CFF]/15">
            <div>
              <h2 className="text-lg font-bold text-[#F8F3FF]">Create Campus Event</h2>
              <p className="text-xs text-[#CBBCE3]">Configure format-specific location/links, capacity, eligibility, volunteers, and certificates.</p>
            </div>
            {!canPublishDirectly && (
              <span className="text-xs px-3 py-1 rounded-lg bg-[#FFB477]/15 border border-[#FFB477]/35 text-[#FFB477] font-semibold">
                Approval Workflow Active (Direct Publish Locked)
              </span>
            )}
          </div>

          <div className="grid sm:grid-cols-2 gap-4 text-sm">
            <div>
              <label className="block text-xs font-semibold text-[#F8F3FF] mb-1">Event Title *</label>
              <input
                required
                type="text"
                value={eventForm.title}
                onChange={(e) => setEventForm((p) => ({ ...p, title: e.target.value }))}
                className={`w-full ${DARK_INPUT}`}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#F8F3FF] mb-1">Category *</label>
              <select
                value={eventForm.category}
                onChange={(e) => setEventForm((p) => ({ ...p, category: e.target.value }))}
                className={`w-full ${DARK_INPUT}`}
              >
                {(categories.length > 0
                  ? categories
                  : [{ id: 1, name: 'Hackathon' }, { id: 2, name: 'Workshop' }, { id: 3, name: 'Seminar' }]
                ).map((c) => (
                  <option key={c.id} value={c.name}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#F8F3FF] mb-1">Description *</label>
            <textarea
              rows={3}
              required
              value={eventForm.description}
              onChange={(e) => setEventForm((p) => ({ ...p, description: e.target.value }))}
              className="w-full p-3 rounded-xl border border-[#B69CFF]/25 bg-[#21152F]/75 text-sm text-[#F8F3FF]"
            />
          </div>

          <div className="grid sm:grid-cols-4 gap-3 text-sm">
            <div>
              <label className="block text-xs font-semibold text-[#F8F3FF] mb-1">Format *</label>
              <select
                value={eventForm.format}
                onChange={(e) => setEventForm((p) => ({ ...p, format: e.target.value as 'Online' | 'Offline' | 'Hybrid' }))}
                className={`w-full ${DARK_INPUT}`}
              >
                <option value="Offline">Offline</option>
                <option value="Online">Online</option>
                <option value="Hybrid">Hybrid</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#F8F3FF] mb-1">Host Club (Optional)</label>
              <select
                value={eventForm.clubId}
                onChange={(e) => setEventForm((p) => ({ ...p, clubId: Number(e.target.value) }))}
                className={`w-full ${DARK_INPUT}`}
              >
                <option value={0}>General College Event</option>
                {clubsList.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#F8F3FF] mb-1">Eligibility</label>
              <select
                value={eventForm.eligibility}
                onChange={(e) => setEventForm((p) => ({ ...p, eligibility: e.target.value }))}
                className={`w-full ${DARK_INPUT}`}
              >
                <option value="all_colleges">Open to All Colleges</option>
                <option value="college_only">My College Only</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#F8F3FF] mb-1">Max Capacity *</label>
              <input
                type="number"
                min={1}
                max={10000}
                value={eventForm.maxCapacity}
                onChange={(e) => setEventForm((p) => ({ ...p, maxCapacity: Number(e.target.value) }))}
                className={`w-full tabular-nums ${DARK_INPUT}`}
              />
            </div>
          </div>

          <div className="grid sm:grid-cols-4 gap-3 text-sm">
            <div>
              <label className="block text-xs font-semibold text-[#F8F3FF] mb-1">Event Date *</label>
              <input
                type="date"
                required
                value={eventForm.eventDate}
                onChange={(e) => setEventForm((p) => ({ ...p, eventDate: e.target.value }))}
                className={`w-full ${DARK_INPUT}`}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#F8F3FF] mb-1">End Date</label>
              <input
                type="date"
                value={eventForm.endDate}
                onChange={(e) => setEventForm((p) => ({ ...p, endDate: e.target.value }))}
                className={`w-full ${DARK_INPUT}`}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#F8F3FF] mb-1">Time *</label>
              <input
                type="text"
                required
                value={eventForm.eventTime}
                onChange={(e) => setEventForm((p) => ({ ...p, eventTime: e.target.value }))}
                className={`w-full ${DARK_INPUT}`}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#F8F3FF] mb-1">Reg. Deadline *</label>
              <input
                type="date"
                required
                value={eventForm.registrationDeadline}
                onChange={(e) => setEventForm((p) => ({ ...p, registrationDeadline: e.target.value }))}
                className={`w-full ${DARK_INPUT}`}
              />
            </div>
          </div>

          {(eventForm.format === 'Offline' || eventForm.format === 'Hybrid') && (
            <div>
              <label className="block text-xs font-semibold text-[#F8F3FF] mb-1">Physical Venue & Room *</label>
              <input
                type="text"
                required
                placeholder="Auditorium Hall A, Main Academic Block"
                value={eventForm.venue}
                onChange={(e) => setEventForm((p) => ({ ...p, venue: e.target.value }))}
                className={`w-full ${DARK_INPUT}`}
              />
            </div>
          )}

          {(eventForm.format === 'Online' || eventForm.format === 'Hybrid') && (
            <div className="grid sm:grid-cols-2 gap-3 text-sm">
              <div>
                <label className="block text-xs font-semibold text-[#F8F3FF] mb-1">Online Meeting Link (HTTPS) *</label>
                <input
                  type="url"
                  required
                  placeholder="https://meet.example.edu/session"
                  value={eventForm.onlineMeetingUrl}
                  onChange={(e) => setEventForm((p) => ({ ...p, onlineMeetingUrl: e.target.value }))}
                  className={`w-full ${DARK_INPUT}`}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#F8F3FF] mb-1">Joining Instructions (Gated to Registrants)</label>
                <input
                  type="text"
                  placeholder="Join 10 mins early with student ID"
                  value={eventForm.onlineAccessNotes}
                  onChange={(e) => setEventForm((p) => ({ ...p, onlineAccessNotes: e.target.value }))}
                  className={`w-full ${DARK_INPUT}`}
                />
              </div>
            </div>
          )}

          <div className="grid sm:grid-cols-2 gap-3 text-sm">
            <div>
              <label className="block text-xs font-semibold text-[#F8F3FF] mb-1">Participant Instructions</label>
              <input
                type="text"
                placeholder="Bring laptops, college ID, or pre-installed tools"
                value={eventForm.instructions}
                onChange={(e) => setEventForm((p) => ({ ...p, instructions: e.target.value }))}
                className={`w-full ${DARK_INPUT}`}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#F8F3FF] mb-1">Organizer Contact Info</label>
              <input
                type="text"
                placeholder="events@college.edu or coordinator extension"
                value={eventForm.contactInfo}
                onChange={(e) => setEventForm((p) => ({ ...p, contactInfo: e.target.value }))}
                className={`w-full ${DARK_INPUT}`}
              />
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-3 text-sm">
            <div>
              <label className="block text-xs font-semibold text-[#F8F3FF] mb-1">Faculty Advisor Review (Optional)</label>
              <select
                value={eventForm.facultyAdvisorId}
                onChange={(e) => setEventForm((p) => ({ ...p, facultyAdvisorId: Number(e.target.value) }))}
                className={`w-full ${DARK_INPUT}`}
              >
                <option value={0}>No specific faculty advisor (Admin queue directly)</option>
                {facultyList.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.fullName}{f.department ? ` · ${f.department}` : ''}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#F8F3FF] mb-1">Estimated Volunteers Needed</label>
              <input
                type="number"
                min={0}
                max={500}
                value={eventForm.requiredVolunteerCount}
                onChange={(e) => setEventForm((p) => ({ ...p, requiredVolunteerCount: Number(e.target.value) }))}
                className={`w-full tabular-nums ${DARK_INPUT}`}
              />
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-4 items-center">
            <div>
              <label className="block text-xs font-semibold text-[#F8F3FF] mb-1">Upload Poster Banner</label>
              <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-[#B69CFF]/25 bg-[#21152F]/75 text-xs font-semibold text-[#F8F3FF] cursor-pointer">
                <Upload className="w-4 h-4 text-[#B69CFF]" />
                {uploadingPoster ? 'Uploading...' : 'Upload Poster Image'}
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handlePosterUpload(f);
                  }}
                />
              </label>
            </div>
            <div className="space-y-1.5 text-xs text-[#CBBCE3]">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={eventForm.requiresApproval}
                  onChange={(e) => setEventForm((p) => ({ ...p, requiresApproval: e.target.checked }))}
                />
                Require organizer approval for registrations
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={eventForm.volunteerRecruitmentOpen}
                  onChange={(e) => setEventForm((p) => ({ ...p, volunteerRecruitmentOpen: e.target.checked }))}
                />
                Open volunteer recruitment
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={eventForm.certificateEnabled}
                  onChange={(e) => setEventForm((p) => ({ ...p, certificateEnabled: e.target.checked }))}
                />
                Enable verified certificates
              </label>
            </div>
          </div>

          <div className="flex flex-wrap gap-2.5 pt-4 border-t border-[#B69CFF]/15">
            <button
              type="button"
              onClick={() => saveEventWithStatus('Draft')}
              className="px-4 py-2.5 rounded-xl border border-[#B69CFF]/30 text-xs font-semibold text-[#F8F3FF] hover:bg-[#302044]"
            >
              Save as Draft
            </button>
            <button
              type="button"
              onClick={() => saveEventWithStatus('Pending Approval')}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#B69CFF] to-[#FFB477] text-[#21152F] text-xs font-semibold"
            >
              <Send className="w-3.5 h-3.5" /> Submit for College Admin Approval
            </button>
            <button
              type="button"
              disabled={!canPublishDirectly}
              onClick={() => saveEventWithStatus('Registration Open')}
              title={canPublishDirectly ? 'Publish immediately' : 'Disabled: College Admin approval required'}
              className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#FF7867] to-[#FFB477] disabled:opacity-40 text-[#21152F] text-xs font-semibold"
            >
              Publish Directly
            </button>
          </div>
        </form>
      ) : section === 'events' || section === 'drafts' || section === 'pending-approvals' ? (
        (() => {
          const listToRender =
            section === 'drafts'
              ? draftEvents
              : section === 'pending-approvals'
                ? pendingApprovalEvents
                : eventsList;

          return listToRender.length === 0 ? (
            <div className="rounded-2xl aurora-glass p-12 text-center">
              <Calendar className="w-10 h-10 text-[#B69CFF]/60 mx-auto" />
              <h3 className="mt-3 text-base font-bold text-[#F8F3FF]">
                {section === 'drafts'
                  ? 'No draft events'
                  : section === 'pending-approvals'
                    ? 'No events awaiting College Admin review'
                    : 'No managed events yet'}
              </h3>
              <p className="mt-1 text-sm text-[#CBBCE3] max-w-md mx-auto">
                Create an event draft or submit a new campus event for College Admin approval.
              </p>
            </div>
          ) : (
            <div className="grid md:grid-cols-2 gap-4">
              {listToRender.map((ev) => (
                <div key={ev.id} className="rounded-2xl aurora-glass p-5 flex flex-col justify-between gap-4">
                  <div>
                    <div className="flex items-center justify-between gap-2 text-xs text-[#CBBCE3]">
                      <span>
                        {ev.category} · {ev.format}
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-[#B69CFF]/20 border border-[#B69CFF]/30 text-[#B69CFF] font-semibold">
                        {ev.status}
                      </span>
                    </div>
                    <h3 className="mt-1.5 text-lg font-bold text-[#F8F3FF]">{ev.title}</h3>
                    <p className="mt-1 text-xs text-[#CBBCE3] tabular-nums">
                      {ev.eventDate} · {ev.eventTime} · {ev.registeredCount}/{ev.maxCapacity} registered · {ev.attendedCount || 0} attended
                    </p>
                    {(ev as CampusEvent & { reviewNotes?: string }).reviewNotes && (
                      <p className="mt-2 p-2.5 rounded-xl bg-[#21152F]/80 border border-[#FFB477]/30 text-xs text-[#FFB477]">
                        Review Note: {(ev as CampusEvent & { reviewNotes?: string }).reviewNotes}
                      </p>
                    )}
                    {approvalHistoryMap[ev.id] && (
                      <div className="mt-2 rounded-xl bg-[#21152F]/80 border border-[#B69CFF]/20 p-2.5 space-y-1.5 text-[11px]">
                        <p className="font-semibold text-[#B69CFF] flex items-center gap-1">
                          <History className="w-3 h-3" /> Approval Trail
                        </p>
                        {approvalHistoryMap[ev.id].length === 0 ? (
                          <p className="text-[#CBBCE3]">No approval decisions logged yet.</p>
                        ) : (
                          approvalHistoryMap[ev.id].map((step) => (
                            <div key={step.id} className="text-[#CBBCE3]">
                              <span className="font-semibold text-[#F8F3FF] capitalize">{step.stage.replace('_', ' ')}</span> ·{' '}
                              <span className="capitalize text-[#FFB477]">{step.decision.replace('_', ' ')}</span> by {step.reviewerName}
                              {step.comments ? ` — "${step.comments}"` : ''}
                            </div>
                          ))
                        )}
                      </div>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-2 pt-3 border-t border-[#B69CFF]/15">
                    {['Draft', 'Changes Requested'].includes(ev.status) && (
                      <button
                        type="button"
                        onClick={() => handleSubmitForApproval(ev.id)}
                        className="px-3 py-1.5 rounded-lg bg-gradient-to-r from-[#FF7867] to-[#FFB477] text-[#21152F] text-xs font-semibold"
                      >
                        Submit for Approval
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleLoadApprovals(ev.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#B69CFF]/25 text-xs font-semibold text-[#CBBCE3] hover:text-[#F8F3FF]"
                    >
                      <History className="w-3.5 h-3.5" /> Approval Trail
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedEventId(ev.id);
                        navigate('/organizer/registrations');
                      }}
                      className="px-3 py-1.5 rounded-lg bg-gradient-to-r from-[#B69CFF] to-[#FFB477] text-[#21152F] text-xs font-semibold"
                    >
                      Registrations & QR
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedEventId(ev.id);
                        navigate('/organizer/certificates');
                      }}
                      className="px-3 py-1.5 rounded-lg border border-[#B69CFF]/25 text-xs font-semibold text-[#F8F3FF] hover:bg-[#302044]"
                    >
                      Certificates
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditModal(ev)}
                      className="p-1.5 rounded-lg border border-[#B69CFF]/25 text-[#CBBCE3] hover:text-[#F8F3FF]"
                      aria-label="Edit event"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteEvent(ev)}
                      className="p-1.5 rounded-lg border border-[#FF7867]/35 text-[#FF7867] hover:bg-[#FF7867]/15"
                      aria-label="Delete event"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          );
        })()
      ) : section === 'registrations' || section === 'attendance' || section === 'participants' ? (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <select
              value={selectedEventId}
              onChange={(e) => setSelectedEventId(Number(e.target.value))}
              className={`h-11 px-3.5 rounded-xl border border-[#B69CFF]/25 bg-[#21152F]/75 text-sm font-medium text-[#F8F3FF]`}
            >
              <option value={0}>Select managed event...</option>
              {eventsList.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.title} ({e.eventDate})
                </option>
              ))}
            </select>
            {selectedEventId > 0 && (
              <button
                type="button"
                onClick={() => downloadCsv('registrations')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl aurora-glass text-xs font-semibold text-[#F8F3FF]"
              >
                <FileSpreadsheet className="w-4 h-4" /> Export Registrations CSV
              </button>
            )}
          </div>

          {selectedEventId > 0 && (
            <div className="grid lg:grid-cols-3 gap-5">
              {/* QR Check-in Station */}
              <div className="rounded-2xl aurora-glass p-5 space-y-4">
                <h3 className="text-sm font-bold text-[#F8F3FF]">Venue QR Check-In Station</h3>
                {qrCheckIn?.qrDataUrl && (
                  <div className="text-center p-4 rounded-xl bg-[#21152F]/70 border border-[#B69CFF]/15">
                    <img src={qrCheckIn.qrDataUrl} alt="Event QR Check-In Code" className="w-40 h-40 mx-auto rounded-lg bg-[#F8F3FF] p-1.5" />
                    <p className="mt-2 text-xs text-[#CBBCE3]">Event Check-In Code</p>
                    <p className="font-mono text-xs font-bold text-[#B69CFF] break-all">{qrCheckIn.checkInCode}</p>
                  </div>
                )}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (scanTicketCode.trim()) handleCheckIn({ ticketCode: scanTicketCode.trim() });
                  }}
                  className="space-y-2"
                >
                  <label className="block text-xs font-semibold text-[#F8F3FF]">Verify Participant Ticket Code</label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={scanTicketCode}
                      onChange={(e) => setScanTicketCode(e.target.value.toUpperCase())}
                      placeholder="TKT-..."
                      className={`flex-1 text-xs font-mono ${DARK_INPUT}`}
                    />
                    <button type="submit" className="px-3.5 h-10 rounded-xl bg-gradient-to-r from-[#FF7867] to-[#FFB477] text-[#21152F] text-xs font-semibold">
                      Check In
                    </button>
                  </div>
                </form>
              </div>

              {/* Participant List */}
              <div className="lg:col-span-2 rounded-2xl aurora-glass p-5 overflow-x-auto">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <h3 className="text-sm font-bold text-[#F8F3FF]">
                    Participants ({registrations.length})
                  </h3>
                  <input
                    type="search"
                    placeholder="Filter participants..."
                    value={participantSearch}
                    onChange={(e) => setParticipantSearch(e.target.value)}
                    className={`w-56 text-xs ${DARK_INPUT}`}
                  />
                </div>
                {registrations.length === 0 ? (
                  <p className="text-sm text-[#CBBCE3] py-6">No registrations recorded for this event yet.</p>
                ) : (
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#B69CFF]/15 text-[#CBBCE3]">
                        <th className="py-2 pr-3">Participant</th>
                        <th className="py-2 pr-3">Ticket</th>
                        <th className="py-2 pr-3">Status</th>
                        <th className="py-2 pr-3">Attendance</th>
                        <th className="py-2">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#B69CFF]/15">
                      {registrations
                        .filter((r) =>
                          `${r.studentName} ${r.studentEmail} ${r.studentCollege} ${r.ticketCode}`
                            .toLowerCase()
                            .includes(participantSearch.toLowerCase()),
                        )
                        .map((r) => (
                          <tr key={r.id}>
                            <td className="py-3 pr-3">
                              <p className="font-semibold text-[#F8F3FF]">{r.studentName}</p>
                              <p className="text-[#CBBCE3]">{r.studentCollege || r.studentEmail}</p>
                            </td>
                            <td className="py-3 pr-3 font-mono tabular-nums text-[#CBBCE3]">{r.ticketCode}</td>
                            <td className="py-3 pr-3 capitalize text-[#CBBCE3]">{r.status.replace('_', ' ')}</td>
                            <td className="py-3 pr-3 capitalize font-semibold text-[#B69CFF]">{r.attendanceStatus}</td>
                            <td className="py-3 flex flex-wrap gap-1.5">
                              {r.status === 'pending_approval' && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => handleRegistrationStatus(r.id, 'approved')}
                                    className="px-2 py-1 rounded-md bg-emerald-500/20 border border-emerald-400/35 text-emerald-300 font-semibold"
                                  >
                                    Approve
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleRegistrationStatus(r.id, 'rejected')}
                                    className="px-2 py-1 rounded-md bg-[#FF7867]/20 border border-[#FF7867]/35 text-[#FF7867] font-semibold"
                                  >
                                    Reject
                                  </button>
                                </>
                              )}
                              {['registered', 'approved'].includes(r.status) && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleCheckIn({
                                        userId: r.userId,
                                        status: r.attendanceStatus === 'present' ? 'absent' : 'present',
                                      })
                                    }
                                    className="px-2 py-1 rounded-md bg-[#B69CFF]/20 border border-[#B69CFF]/30 text-[#B69CFF] font-semibold"
                                  >
                                    {r.attendanceStatus === 'present' ? 'Mark Absent' : 'Mark Present'}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setCorrectionDraft({
                                        reg: r,
                                        newStatus: r.attendanceStatus === 'present' ? 'excused' : 'present',
                                        reason: '',
                                      })
                                    }
                                    className="px-2 py-1 rounded-md border border-[#FFB477]/35 text-[#FFB477] font-semibold hover:bg-[#FFB477]/15"
                                  >
                                    Correct
                                  </button>
                                </>
                              )}
                            </td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          )}

          {correctionDraft && (
            <form onSubmit={handleSubmitCorrection} className="rounded-2xl aurora-glass p-5 space-y-3 border border-[#FFB477]/35">
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-bold text-[#F8F3FF]">
                  Audited Attendance Correction — {correctionDraft.reg.studentName}
                </h4>
                <button type="button" onClick={() => setCorrectionDraft(null)} className="text-xs text-[#CBBCE3] hover:text-[#F8F3FF]">
                  Cancel
                </button>
              </div>
              <div className="grid sm:grid-cols-3 gap-3 text-xs">
                <select
                  value={correctionDraft.newStatus}
                  onChange={(e) =>
                    setCorrectionDraft((p) => (p ? { ...p, newStatus: e.target.value as 'present' | 'absent' | 'excused' } : null))
                  }
                  className={DARK_INPUT}
                >
                  <option value="present">Present</option>
                  <option value="absent">Absent</option>
                  <option value="excused">Excused</option>
                </select>
                <input
                  required
                  type="text"
                  placeholder="Reason for correction (logged to audit trail) *"
                  value={correctionDraft.reason}
                  onChange={(e) => setCorrectionDraft((p) => (p ? { ...p, reason: e.target.value } : null))}
                  className={`sm:col-span-2 ${DARK_INPUT}`}
                />
              </div>
              <button type="submit" className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#FF7867] to-[#FFB477] text-[#21152F] text-xs font-semibold">
                Save Audited Correction
              </button>
            </form>
          )}

          {section === 'attendance' && (
            <div className="rounded-2xl aurora-glass p-5 space-y-3">
              <h3 className="text-sm font-bold text-[#F8F3FF]">Attendance Correction & Verification Audit Trail ({attAuditLogs.length})</h3>
              {attAuditLogs.length === 0 ? (
                <p className="text-xs text-[#CBBCE3]">No attendance audit entries recorded yet.</p>
              ) : (
                <div className="space-y-2 max-h-64 overflow-y-auto text-xs">
                  {attAuditLogs.slice(0, 25).map((log) => (
                    <div key={log.id} className="rounded-xl bg-[#21152F]/70 border border-[#B69CFF]/15 px-3.5 py-2.5 flex flex-wrap justify-between gap-2">
                      <div>
                        <span className="font-semibold text-[#F8F3FF]">{log.targetName}</span>
                        <span className="ml-2 text-[#B69CFF] uppercase text-[10px]">{log.attendanceType.replace('_', ' ')}</span>
                        <p className="text-[#CBBCE3] mt-0.5">
                          {log.previousStatus} → <span className="text-emerald-300 font-semibold">{log.newStatus}</span>
                          {log.reason ? ` · "${log.reason}"` : ''}
                        </p>
                      </div>
                      <div className="text-right text-[#CBBCE3]">
                        <p>Edited by {log.editorName}</p>
                        <p className="text-[11px]">{new Date(log.createdAt).toLocaleString()}</p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      ) : section === 'volunteers' ? (
        <div className="space-y-6">
          <div className="flex justify-between items-center">
            <h2 className="text-base font-bold text-[#F8F3FF]">Volunteer Recruitment & Duty Verification</h2>
            <button
              type="button"
              onClick={() => {
                setOppForm((p) => ({ ...p, eventId: selectedEventId }));
                setOppModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-[#FF7867] to-[#FFB477] text-[#21152F] text-xs font-semibold"
            >
              <Plus className="w-4 h-4" /> Post Volunteer Role
            </button>
          </div>

          {/* Volunteer Applications */}
          <div className="rounded-2xl aurora-glass p-5 space-y-3">
            <h3 className="text-sm font-bold text-[#F8F3FF]">Volunteer Applications ({volData.applications.length})</h3>
            {volData.applications.length === 0 ? (
              <p className="text-xs text-[#CBBCE3]">No volunteer applications submitted yet.</p>
            ) : (
              volData.applications.map((app) => (
                <div key={app.id} className="rounded-xl bg-[#21152F]/65 border border-[#B69CFF]/15 p-4 flex flex-wrap items-center justify-between gap-4">
                  <div className="max-w-xl">
                    <p className="text-sm font-bold text-[#F8F3FF]">{app.studentName}</p>
                    <p className="text-xs text-[#CBBCE3]">
                      {app.eventTitle || 'General Campus'} · Availability: {app.availability || 'Flexible'}
                      {app.preferredTeam ? ` · Preferred Team: ${app.preferredTeam}` : ''}
                    </p>
                    {app.experience && <p className="mt-1 text-xs text-[#B69CFF]">Experience: {app.experience}</p>}
                    {app.motivation && <p className="mt-1 text-xs text-[#F8F3FF]">"{app.motivation}"</p>}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-semibold capitalize text-[#FFB477] mr-1">{app.status.replace('_', ' ')}</span>
                    {['applied', 'pending', 'under_review', 'shortlisted'].includes(app.status) && (
                      <>
                        {teamsList.length > 0 && (
                          <select
                            value={selectedTeamForApp[app.id] || 0}
                            onChange={(e) => setSelectedTeamForApp((p) => ({ ...p, [app.id]: Number(e.target.value) }))}
                            className="h-8 px-2 rounded-lg border border-[#B69CFF]/25 bg-[#302044] text-xs text-[#F8F3FF]"
                          >
                            <option value={0}>No team yet</option>
                            {teamsList.map((tm) => (
                              <option key={tm.id} value={tm.id}>
                                {tm.name}
                              </option>
                            ))}
                          </select>
                        )}
                        {app.status !== 'under_review' && (
                          <button
                            type="button"
                            onClick={() => handleVolunteerAppDecision(app.id, 'under_review')}
                            className="px-2.5 py-1.5 rounded-lg border border-[#B69CFF]/30 text-[#B69CFF] text-xs font-semibold"
                          >
                            Under Review
                          </button>
                        )}
                        {app.status !== 'shortlisted' && (
                          <button
                            type="button"
                            onClick={() => handleVolunteerAppDecision(app.id, 'shortlisted')}
                            className="px-2.5 py-1.5 rounded-lg border border-[#FFB477]/35 text-[#FFB477] text-xs font-semibold"
                          >
                            Shortlist
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleVolunteerAppDecision(app.id, 'selected')}
                          className="px-3 py-1.5 rounded-lg bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 text-xs font-semibold"
                        >
                          Select
                        </button>
                        <button
                          type="button"
                          onClick={() => handleVolunteerAppDecision(app.id, 'rejected')}
                          className="px-3 py-1.5 rounded-lg bg-[#FF7867]/20 border border-[#FF7867]/40 text-[#FF7867] text-xs font-semibold"
                        >
                          Reject
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Active Volunteer Assignments */}
          <div className="rounded-2xl aurora-glass p-5 space-y-4">
            <h3 className="text-sm font-bold text-[#F8F3FF]">Active Volunteer Assignments ({volData.assignments.length})</h3>
            {volData.assignments.length === 0 ? (
              <p className="text-xs text-[#CBBCE3]">Approved volunteers appear here for task assignment and hours verification.</p>
            ) : (
              volData.assignments.map((asg) => (
                <div key={asg.id} className="rounded-xl bg-[#21152F]/65 border border-[#B69CFF]/15 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-bold text-[#F8F3FF]">
                        {asg.studentName} · <span className="text-[#B69CFF]">{asg.assignedRole}</span>
                      </p>
                      <p className="text-xs text-[#CBBCE3]">{asg.eventTitle}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        min={1}
                        max={40}
                        value={hoursDrafts[asg.id] ?? asg.attendance?.hoursLogged ?? 4}
                        onChange={(e) => setHoursDrafts((p) => ({ ...p, [asg.id]: Number(e.target.value) }))}
                        className="w-16 h-8 px-2 rounded-lg border border-[#B69CFF]/25 bg-[#302044] text-xs text-[#F8F3FF] tabular-nums"
                      />
                      <button
                        type="button"
                        onClick={() => handleVerifyVolAttendance(asg.id)}
                        className="px-3 py-1.5 rounded-lg bg-gradient-to-r from-[#B69CFF] to-[#FFB477] text-[#21152F] text-xs font-semibold"
                      >
                        {asg.attendance ? `Verified (${asg.attendance.hoursLogged}h)` : 'Verify Hours'}
                      </button>
                    </div>
                  </div>

                  {asg.tasks.map((t) => (
                    <div key={t.id} className="flex flex-wrap items-center justify-between gap-2 bg-[#302044]/75 border border-[#B69CFF]/15 rounded-lg px-3 py-2 text-xs">
                      <div>
                        <span className="font-semibold text-[#F8F3FF]">{t.title}</span>
                        {t.submissionNote && <span className="ml-2 text-[#CBBCE3]">— "{t.submissionNote}"</span>}
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-[#B69CFF]">{t.status}</span>
                        {t.status === 'Submitted' && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleVerifyVolTask(t.id, 'Verified')}
                              className="px-2 py-1 rounded bg-emerald-500/20 border border-emerald-400/35 text-emerald-300 font-semibold"
                            >
                              Verify
                            </button>
                            <button
                              type="button"
                              onClick={() => handleVerifyVolTask(t.id, 'Rejected')}
                              className="px-2 py-1 rounded bg-[#FF7867]/20 border border-[#FF7867]/35 text-[#FF7867] font-semibold"
                            >
                              Reject
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  ))}

                  <div className="flex flex-wrap gap-2">
                    <input
                      type="text"
                      placeholder="New volunteer duty title..."
                      value={taskDrafts[asg.id]?.title || ''}
                      onChange={(e) =>
                        setTaskDrafts((p) => ({
                          ...p,
                          [asg.id]: { title: e.target.value, instructions: p[asg.id]?.instructions || '' },
                        }))
                      }
                      className="flex-1 min-w-[180px] h-9 px-3 rounded-lg bg-[#302044] border border-[#B69CFF]/25 text-xs text-[#F8F3FF] placeholder:text-[#9D8CB8]"
                    />
                    <button
                      type="button"
                      onClick={() => handleAssignTask(asg.id)}
                      className="px-3 py-1.5 rounded-lg border border-[#B69CFF]/35 text-[#B69CFF] text-xs font-semibold hover:bg-[#B69CFF]/15"
                    >
                      Assign Duty
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      ) : section === 'team-allocation' ? (
        <div className="space-y-6">
          <div className="grid lg:grid-cols-3 gap-6">
            <form onSubmit={handleCreateTeam} className="rounded-2xl aurora-glass p-5 space-y-3">
              <h2 className="text-base font-bold text-[#F8F3FF]">Create Volunteer Team</h2>
              <input
                required
                type="text"
                placeholder="Team Name (e.g., Stage & Logistics)"
                value={newTeamForm.name}
                onChange={(e) => setNewTeamForm((p) => ({ ...p, name: e.target.value }))}
                className={`w-full text-xs ${DARK_INPUT}`}
              />
              <select
                value={newTeamForm.eventId}
                onChange={(e) => setNewTeamForm((p) => ({ ...p, eventId: Number(e.target.value) }))}
                className={`w-full text-xs ${DARK_INPUT}`}
              >
                <option value={0}>General Campus Team</option>
                {eventsList.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.title}
                  </option>
                ))}
              </select>
              <input
                type="text"
                placeholder="Assigned Zone / Location (e.g., Main Auditorium)"
                value={newTeamForm.locationArea}
                onChange={(e) => setNewTeamForm((p) => ({ ...p, locationArea: e.target.value }))}
                className={`w-full text-xs ${DARK_INPUT}`}
              />
              <textarea
                rows={2}
                placeholder="Responsibilities & briefing..."
                value={newTeamForm.description}
                onChange={(e) => setNewTeamForm((p) => ({ ...p, description: e.target.value }))}
                className="w-full p-2.5 rounded-xl border border-[#B69CFF]/25 bg-[#21152F]/75 text-xs text-[#F8F3FF]"
              />
              <button type="submit" className="w-full h-10 rounded-xl bg-gradient-to-r from-[#FF7867] to-[#FFB477] text-[#21152F] text-xs font-semibold">
                Create Volunteer Team
              </button>
            </form>

            <form onSubmit={handleAddTeamMember} className="rounded-2xl aurora-glass p-5 space-y-3">
              <h2 className="text-base font-bold text-[#F8F3FF]">Assign Volunteer to Team</h2>
              <select
                required
                value={teamMemberForm.teamId}
                onChange={(e) => setTeamMemberForm((p) => ({ ...p, teamId: Number(e.target.value) }))}
                className={`w-full text-xs ${DARK_INPUT}`}
              >
                <option value={0}>Select team...</option>
                {teamsList.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
              <select
                required
                value={teamMemberForm.userId}
                onChange={(e) => setTeamMemberForm((p) => ({ ...p, userId: Number(e.target.value) }))}
                className={`w-full text-xs ${DARK_INPUT}`}
              >
                <option value={0}>Select active volunteer...</option>
                {volData.assignments.map((a) => (
                  <option key={a.id} value={a.userId}>
                    {a.studentName} ({a.assignedRole})
                  </option>
                ))}
              </select>
              <input
                type="text"
                placeholder="Role in team (e.g., Check-In Desk)"
                value={teamMemberForm.roleInTeam}
                onChange={(e) => setTeamMemberForm((p) => ({ ...p, roleInTeam: e.target.value }))}
                className={`w-full text-xs ${DARK_INPUT}`}
              />
              <button type="submit" className="w-full h-10 rounded-xl bg-gradient-to-r from-[#B69CFF] to-[#FFB477] text-[#21152F] text-xs font-semibold">
                Assign to Team
              </button>
            </form>

            <form onSubmit={handlePromoteTeamLeader} className="rounded-2xl aurora-glass p-5 space-y-3">
              <h2 className="text-base font-bold text-[#F8F3FF]">Appoint Volunteer Leader</h2>
              <select
                required
                value={teamLeaderForm.teamId}
                onChange={(e) => setTeamLeaderForm((p) => ({ ...p, teamId: Number(e.target.value) }))}
                className={`w-full text-xs ${DARK_INPUT}`}
              >
                <option value={0}>Select team...</option>
                {teamsList.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
              <select
                required
                value={teamLeaderForm.userId}
                onChange={(e) => setTeamLeaderForm((p) => ({ ...p, userId: Number(e.target.value) }))}
                className={`w-full text-xs ${DARK_INPUT}`}
              >
                <option value={0}>Select volunteer to promote...</option>
                {volData.assignments.map((a) => (
                  <option key={a.id} value={a.userId}>
                    {a.studentName} ({a.studentEmail})
                  </option>
                ))}
              </select>
              <input
                type="text"
                placeholder="Leader Title (e.g., Stage Lead)"
                value={teamLeaderForm.title}
                onChange={(e) => setTeamLeaderForm((p) => ({ ...p, title: e.target.value }))}
                className={`w-full text-xs ${DARK_INPUT}`}
              />
              <button type="submit" className="w-full h-10 rounded-xl border border-[#B69CFF]/35 bg-[#302044] text-[#F8F3FF] text-xs font-semibold hover:border-[#B69CFF]">
                Appoint Team Leader
              </button>
            </form>
          </div>

          <div className="rounded-2xl aurora-glass p-5 space-y-4">
            <h3 className="text-sm font-bold text-[#F8F3FF]">Active Volunteer Teams ({teamsList.length})</h3>
            {teamsList.length === 0 ? (
              <p className="text-xs text-[#CBBCE3]">No volunteer teams created yet. Create a team above to organize event duties.</p>
            ) : (
              <div className="grid md:grid-cols-2 gap-4">
                {teamsList.map((t) => (
                  <div key={t.id} className="rounded-xl bg-[#21152F]/70 border border-[#B69CFF]/15 p-4 space-y-2.5 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-bold text-[#F8F3FF]">{t.name}</p>
                        <p className="text-[#CBBCE3]">
                          {t.eventTitle || t.clubName || 'Campus Operations'}
                          {t.locationArea ? ` · ${t.locationArea}` : ''}
                        </p>
                      </div>
                      <span className="px-2 py-0.5 rounded-md bg-[#B69CFF]/15 text-[#B69CFF] font-semibold tabular-nums">
                        {t.members.length}/{t.maxMembers}
                      </span>
                    </div>
                    {t.leaders.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {t.leaders.map((l) => (
                          <span key={l.id} className="px-2 py-0.5 rounded-md bg-[#FFB477]/15 border border-[#FFB477]/35 text-[#FFB477] font-semibold">
                            Leader: {l.fullName}
                          </span>
                        ))}
                      </div>
                    )}
                    {t.members.length > 0 && (
                      <div className="space-y-1 pt-1 border-t border-[#B69CFF]/15">
                        {t.members.map((m) => (
                          <div key={m.id} className="flex justify-between text-[#CBBCE3]">
                            <span className="text-[#F8F3FF]">{m.fullName}</span>
                            <span>{m.roleInTeam}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : section === 'announcements' ? (
        <div className="grid lg:grid-cols-2 gap-6">
          <form onSubmit={handlePostOrganizerAnnouncement} className="rounded-2xl aurora-glass p-6 space-y-3">
            <h2 className="text-base font-bold text-[#F8F3FF] flex items-center gap-2">
              <Megaphone className="w-4 h-4 text-[#FF7867]" /> Publish Event / College Notice
            </h2>
            <input
              required
              type="text"
              placeholder="Announcement Headline *"
              value={annForm.title}
              onChange={(e) => setAnnForm((p) => ({ ...p, title: e.target.value }))}
              className={`w-full ${DARK_INPUT}`}
            />
            <select
              value={annForm.category}
              onChange={(e) => setAnnForm((p) => ({ ...p, category: e.target.value }))}
              className={`w-full ${DARK_INPUT}`}
            >
              <option value="College Notices">College Notices</option>
              <option value="Competitions">Competitions</option>
              <option value="Workshops">Workshops</option>
              <option value="Important Updates">Important Updates</option>
            </select>
            <input
              required
              type="text"
              placeholder="Brief summary *"
              value={annForm.summary}
              onChange={(e) => setAnnForm((p) => ({ ...p, summary: e.target.value }))}
              className={`w-full ${DARK_INPUT}`}
            />
            <textarea
              required
              rows={4}
              placeholder="Full details for students..."
              value={annForm.content}
              onChange={(e) => setAnnForm((p) => ({ ...p, content: e.target.value }))}
              className="w-full p-3 rounded-xl border border-[#B69CFF]/25 bg-[#21152F]/75 text-sm text-[#F8F3FF]"
            />
            <button type="submit" className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#FF7867] to-[#FFB477] text-[#21152F] text-xs font-semibold">
              Publish Notice
            </button>
          </form>

          <div className="rounded-2xl aurora-glass p-6 space-y-3">
            <h2 className="text-base font-bold text-[#F8F3FF]">College Notices ({announcementsList.length})</h2>
            {announcementsList.length === 0 ? (
              <p className="text-xs text-[#CBBCE3]">No college notices published yet.</p>
            ) : (
              announcementsList.map((a) => (
                <div key={a.id} className="rounded-xl bg-[#21152F]/70 border border-[#B69CFF]/15 p-3.5 text-xs">
                  <span className="font-semibold text-[#FF7867]">{a.category}</span>
                  <h3 className="font-bold text-[#F8F3FF] mt-0.5">{a.title}</h3>
                  <p className="text-[#CBBCE3] mt-0.5">{a.summary}</p>
                </div>
              ))
            )}
          </div>
        </div>
      ) : section === 'analytics' || section === 'reports' ? (
        <div className="space-y-6">
          <div className="rounded-2xl aurora-glass p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-bold text-[#F8F3FF]">Event Analytics & Exports</h2>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => downloadCsv('events')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#B69CFF]/25 text-xs font-semibold text-[#F8F3FF]"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" /> Events CSV
                </button>
                <button
                  type="button"
                  onClick={() => downloadCsv('registrations')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#B69CFF]/25 text-xs font-semibold text-[#F8F3FF]"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" /> Registrations CSV
                </button>
                <button
                  type="button"
                  onClick={() => downloadCsv('certificates')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#B69CFF]/25 text-xs font-semibold text-[#F8F3FF]"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" /> Certificates CSV
                </button>
              </div>
            </div>
            {eventsList.length > 0 && (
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
                      cursor={{ fill: 'rgba(182,156,255,0.08)' }}
                    />
                    <Legend wrapperStyle={{ color: '#CBBCE3', fontSize: '12px' }} />
                    <Bar dataKey="Registrations" fill="#B69CFF" radius={[6, 6, 0, 0]} />
                    <Bar dataKey="Attended" fill="#FF7867" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
        </div>
      ) : (
        /* Certificates & Templates Tab */
        <div className="space-y-6">
          <div className="rounded-2xl aurora-glass p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <h2 className="text-base font-bold text-[#F8F3FF]">Issue Verified PDF Certificates</h2>
                <div className="flex rounded-lg bg-[#21152F]/80 p-0.5 border border-[#B69CFF]/20 text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      setCertTargetMode('event');
                      setSelectedRecipientIds([]);
                      if (certType === 'club_member') setCertType('participant');
                    }}
                    className={`px-2.5 py-1 rounded-md font-semibold ${
                      certTargetMode === 'event' ? 'bg-[#B69CFF] text-[#21152F]' : 'text-[#CBBCE3]'
                    }`}
                  >
                    Event
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCertTargetMode('club');
                      setSelectedRecipientIds([]);
                      setCertType('club_member');
                    }}
                    className={`px-2.5 py-1 rounded-md font-semibold ${
                      certTargetMode === 'club' ? 'bg-[#B69CFF] text-[#21152F]' : 'text-[#CBBCE3]'
                    }`}
                  >
                    Club
                  </button>
                </div>
              </div>
              <button
                type="button"
                onClick={() => downloadCsv('certificates')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#B69CFF]/25 text-xs font-semibold text-[#F8F3FF]"
              >
                <Download className="w-3.5 h-3.5" /> Export Certificates CSV
              </button>
            </div>

            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {certTargetMode === 'event' ? (
                <select
                  value={selectedEventId}
                  onChange={(e) => setSelectedEventId(Number(e.target.value))}
                  className={`text-xs font-medium ${DARK_INPUT}`}
                >
                  <option value={0}>Select event...</option>
                  {eventsList.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.title}
                    </option>
                  ))}
                </select>
              ) : (
                <select
                  value={selectedClubId}
                  onChange={(e) => setSelectedClubId(Number(e.target.value))}
                  className={`text-xs font-medium ${DARK_INPUT}`}
                >
                  <option value={0}>Select club...</option>
                  {clubsList.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              )}
              <select
                value={certType}
                onChange={(e) => setCertType(e.target.value as typeof certType)}
                className={`text-xs font-medium ${DARK_INPUT}`}
              >
                <option value="participant">Participant</option>
                <option value="volunteer">Volunteer</option>
                <option value="club_member">Club Member</option>
                <option value="leadership">Leadership</option>
                <option value="winner">Winner / Merit</option>
                <option value="coordinator">Coordinator</option>
              </select>
              <select
                value={selectedTemplateId}
                onChange={(e) => setSelectedTemplateId(Number(e.target.value))}
                className={`text-xs font-medium ${DARK_INPUT}`}
              >
                <option value={0}>Default CampusForge Template</option>
                {templates.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={certRoleLabel}
                onChange={(e) => setCertRoleLabel(e.target.value)}
                placeholder="Custom achievement/role label (optional)"
                className={`text-xs ${DARK_INPUT}`}
              />
            </div>

            {certTargetMode === 'event' && registrations.length > 0 && (
              <div className="space-y-3 pt-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs text-[#CBBCE3]">
                    Eligibility check: Only participants with verified attendance (or verified volunteer hours/duties) can be issued certificates.
                  </p>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={selectedRecipientIds.length === 0}
                      onClick={() => handleIssueCertificates(selectedRecipientIds)}
                      className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-[#B69CFF] to-[#FFB477] disabled:opacity-40 text-[#21152F] text-xs font-semibold"
                    >
                      Issue Selected ({selectedRecipientIds.length})
                    </button>
                    <button
                      type="button"
                      disabled={eligibleUserIds.length === 0}
                      onClick={() => handleIssueCertificates(eligibleUserIds)}
                      className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-[#FF7867] to-[#FFB477] disabled:opacity-40 text-[#21152F] text-xs font-semibold"
                    >
                      Batch Issue All Eligible ({eligibleUserIds.length})
                    </button>
                  </div>
                </div>

                <div className="divide-y divide-[#B69CFF]/15 border border-[#B69CFF]/20 rounded-xl overflow-hidden">
                  {registrations.map((r) => {
                    const elig = eligibilityMap[r.userId];
                    const checked = selectedRecipientIds.includes(r.userId);
                    return (
                      <label key={r.id} className="flex items-center justify-between gap-3 px-4 py-2.5 bg-[#21152F]/65 text-xs cursor-pointer hover:bg-[#302044]/75">
                        <div className="flex items-center gap-3">
                          <input
                            type="checkbox"
                            disabled={!elig?.eligible}
                            checked={checked}
                            onChange={(e) => {
                              setSelectedRecipientIds((prev) =>
                                e.target.checked ? [...prev, r.userId] : prev.filter((id) => id !== r.userId),
                              );
                            }}
                          />
                          <div>
                            <span className="font-semibold text-[#F8F3FF]">{r.studentName}</span>
                            <span className="ml-2 text-[#CBBCE3]">{r.studentEmail}</span>
                          </div>
                        </div>
                        {elig?.eligible ? (
                          <span className="inline-flex items-center gap-1 text-emerald-300 font-semibold">
                            <CheckCircle2 className="w-3.5 h-3.5" /> Eligible
                          </span>
                        ) : (
                          <span className="text-[#FFB477]">{elig?.reason || 'Not eligible'}</span>
                        )}
                      </label>
                    );
                  })}
                </div>
              </div>
            )}

            {certTargetMode === 'club' && selectedClubId > 0 && (() => {
              const selectedClub = clubsList.find((c) => c.id === selectedClubId);
              const clubRoster = (selectedClub?.membersList || []).filter((m) => m.status === 'active');
              const eligibleClubIds = clubRoster.filter((m) => eligibilityMap[m.userId]?.eligible).map((m) => m.userId);
              return clubRoster.length === 0 ? (
                <p className="text-xs text-[#FFB477] pt-2">
                  No visible active members for this club (requires coordinator/admin authority over this club).
                </p>
              ) : (
                <div className="space-y-3 pt-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs text-[#CBBCE3]">Active club members eligible for verified Club / Leadership credentials:</p>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={selectedRecipientIds.length === 0}
                        onClick={() => handleIssueCertificates(selectedRecipientIds)}
                        className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-[#B69CFF] to-[#FFB477] disabled:opacity-40 text-[#21152F] text-xs font-semibold"
                      >
                        Issue Selected ({selectedRecipientIds.length})
                      </button>
                      <button
                        type="button"
                        disabled={eligibleClubIds.length === 0}
                        onClick={() => handleIssueCertificates(eligibleClubIds)}
                        className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-[#FF7867] to-[#FFB477] disabled:opacity-40 text-[#21152F] text-xs font-semibold"
                      >
                        Batch Issue Eligible ({eligibleClubIds.length})
                      </button>
                    </div>
                  </div>
                  <div className="divide-y divide-[#B69CFF]/15 border border-[#B69CFF]/20 rounded-xl overflow-hidden">
                    {clubRoster.map((m) => {
                      const elig = eligibilityMap[m.userId];
                      const checked = selectedRecipientIds.includes(m.userId);
                      return (
                        <label key={m.id} className="flex items-center justify-between gap-3 px-4 py-2.5 bg-[#21152F]/65 text-xs cursor-pointer hover:bg-[#302044]/75">
                          <div className="flex items-center gap-3">
                            <input
                              type="checkbox"
                              disabled={!elig?.eligible}
                              checked={checked}
                              onChange={(e) => {
                                setSelectedRecipientIds((prev) =>
                                  e.target.checked ? [...prev, m.userId] : prev.filter((id) => id !== m.userId),
                                );
                              }}
                            />
                            <div>
                              <span className="font-semibold text-[#F8F3FF]">{m.userName}</span>
                              <span className="ml-2 text-[#CBBCE3]">{m.userEmail}</span>
                            </div>
                          </div>
                          {elig?.eligible ? (
                            <span className="inline-flex items-center gap-1 text-emerald-300 font-semibold">
                              <CheckCircle2 className="w-3.5 h-3.5" /> Eligible
                            </span>
                          ) : (
                            <span className="text-[#FFB477]">{elig?.reason || 'Not eligible'}</span>
                          )}
                        </label>
                      );
                    })}
                  </div>
                </div>
              );
            })()}
          </div>

          {/* Issued Certificates */}
          <div className="rounded-2xl aurora-glass p-5 space-y-3">
            <h3 className="text-sm font-bold text-[#F8F3FF]">Issued Event Certificates ({eventCerts.length})</h3>
            {eventCerts.length === 0 ? (
              <p className="text-xs text-[#CBBCE3]">No certificates issued for this event yet.</p>
            ) : (
              eventCerts.map((c) => (
                <div key={c.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[#21152F]/65 border border-[#B69CFF]/15 p-3 text-xs">
                  <div>
                    <span className="font-mono font-bold text-[#B69CFF]">{c.certificateCode}</span>
                    <span className="mx-2 text-[#CBBCE3]">·</span>
                    <span className="font-semibold text-[#F8F3FF]">{c.recipientName}</span>
                    <span className="ml-2 capitalize text-[#CBBCE3]">({c.certificateType.replace('_', ' ')})</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className={c.status === 'valid' ? 'text-emerald-300 font-semibold' : 'text-[#FF7867] font-semibold'}>
                      {c.status.toUpperCase()}
                    </span>
                    {c.status === 'valid' && (
                      <>
                        <button
                          type="button"
                          onClick={() =>
                            setCorrectCertTarget({
                              cert: c,
                              reason: '',
                              roleOrAchievement: c.roleOrAchievement || '',
                            })
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#B69CFF]/35 text-[#B69CFF] hover:bg-[#B69CFF]/15 font-semibold"
                        >
                          <RefreshCw className="w-3.5 h-3.5" /> Correct / Reissue
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRevokeCert(c.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#FF7867]/35 text-[#FF7867] hover:bg-[#FF7867]/15 font-semibold"
                        >
                          <ShieldX className="w-3.5 h-3.5" /> Revoke
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))
            )}

            {correctCertTarget && (
              <form onSubmit={handleCorrectCertificate} className="rounded-xl bg-[#302044]/90 border border-[#B69CFF]/35 p-4 space-y-3 mt-3">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-bold text-[#F8F3FF]">
                    Correct & Reissue {correctCertTarget.cert.certificateCode} ({correctCertTarget.cert.recipientName})
                  </p>
                  <button type="button" onClick={() => setCorrectCertTarget(null)} className="text-xs text-[#CBBCE3]">
                    Cancel
                  </button>
                </div>
                <div className="grid sm:grid-cols-2 gap-3 text-xs">
                  <input
                    required
                    type="text"
                    placeholder="Reason for correction / reissue *"
                    value={correctCertTarget.reason}
                    onChange={(e) => setCorrectCertTarget((p) => (p ? { ...p, reason: e.target.value } : null))}
                    className={DARK_INPUT}
                  />
                  <input
                    type="text"
                    placeholder="Updated role or achievement label"
                    value={correctCertTarget.roleOrAchievement}
                    onChange={(e) => setCorrectCertTarget((p) => (p ? { ...p, roleOrAchievement: e.target.value } : null))}
                    className={DARK_INPUT}
                  />
                </div>
                <button type="submit" className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#B69CFF] to-[#FFB477] text-[#21152F] text-xs font-semibold">
                  Revoke Old & Issue Replacement PDF
                </button>
              </form>
            )}
          </div>

          {/* Template Builder */}
          <form onSubmit={handleCreateTemplate} className="rounded-2xl aurora-glass p-5 space-y-3">
            <h3 className="text-sm font-bold text-[#F8F3FF]">Create Custom Certificate Template</h3>
            <div className="grid sm:grid-cols-3 gap-3">
              <input
                type="text"
                required
                placeholder="Template name (e.g., Annual Hackathon 2027)"
                value={templateForm.name}
                onChange={(e) => setTemplateForm((p) => ({ ...p, name: e.target.value }))}
                className={`text-xs ${DARK_INPUT}`}
              />
              <input
                type="text"
                required
                placeholder="Certificate Heading (e.g., Certificate of Excellence)"
                value={templateForm.titleText}
                onChange={(e) => setTemplateForm((p) => ({ ...p, titleText: e.target.value }))}
                className={`text-xs ${DARK_INPUT}`}
              />
              <button type="submit" className="h-10 rounded-xl bg-gradient-to-r from-[#B69CFF] to-[#FFB477] text-[#21152F] text-xs font-semibold">
                Save Template
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Create / Edit Event Modal */}
      {eventModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#120A1B]/75 backdrop-blur-sm p-4 overflow-y-auto">
          <div className="w-full max-w-2xl rounded-2xl aurora-glass-elevated p-6 my-8">
            <div className="flex items-center justify-between pb-3 border-b border-[#B69CFF]/15">
              <h2 className="text-lg font-bold text-[#F8F3FF]">{editingEventId ? 'Edit Event' : 'Create Campus Event'}</h2>
              <button type="button" onClick={() => setEventModalOpen(false)} className="p-1.5 text-[#CBBCE3] hover:text-[#F8F3FF]">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveEvent} className="mt-4 space-y-4 text-sm">
              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#F8F3FF] mb-1">Event Title</label>
                  <input
                    required
                    type="text"
                    value={eventForm.title}
                    onChange={(e) => setEventForm((p) => ({ ...p, title: e.target.value }))}
                    className={`w-full ${DARK_INPUT}`}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#F8F3FF] mb-1">Category</label>
                  <select
                    value={eventForm.category}
                    onChange={(e) => setEventForm((p) => ({ ...p, category: e.target.value }))}
                    className={`w-full ${DARK_INPUT}`}
                  >
                    {(categories.length > 0
                      ? categories
                      : [{ id: 1, name: 'Hackathon' }, { id: 2, name: 'Workshop' }, { id: 3, name: 'Seminar' }]
                    ).map((c) => (
                      <option key={c.id} value={c.name}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#F8F3FF] mb-1">Description</label>
                <textarea
                  rows={3}
                  required
                  value={eventForm.description}
                  onChange={(e) => setEventForm((p) => ({ ...p, description: e.target.value }))}
                  className="w-full p-3 rounded-xl border border-[#B69CFF]/25 bg-[#21152F]/75 text-[#F8F3FF]"
                />
              </div>

              <div className="grid sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#F8F3FF] mb-1">Format</label>
                  <select
                    value={eventForm.format}
                    onChange={(e) => setEventForm((p) => ({ ...p, format: e.target.value as 'Online' | 'Offline' | 'Hybrid' }))}
                    className={`w-full ${DARK_INPUT}`}
                  >
                    <option value="Offline">Offline</option>
                    <option value="Online">Online</option>
                    <option value="Hybrid">Hybrid</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#F8F3FF] mb-1">Lifecycle Status</label>
                  <select
                    value={eventForm.status}
                    onChange={(e) => setEventForm((p) => ({ ...p, status: e.target.value }))}
                    className={`w-full ${DARK_INPUT}`}
                  >
                    {EVENT_STATUSES.filter((s) =>
                      canPublishDirectly ? true : !['Published', 'Registration Open', 'Approved'].includes(s) || s === eventForm.status,
                    ).map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#F8F3FF] mb-1">Max Capacity</label>
                  <input
                    type="number"
                    min={1}
                    max={10000}
                    value={eventForm.maxCapacity}
                    onChange={(e) => setEventForm((p) => ({ ...p, maxCapacity: Number(e.target.value) }))}
                    className={`w-full tabular-nums ${DARK_INPUT}`}
                  />
                </div>
              </div>

              <div className="grid sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#F8F3FF] mb-1">Event Date</label>
                  <input
                    type="date"
                    required
                    value={eventForm.eventDate}
                    onChange={(e) => setEventForm((p) => ({ ...p, eventDate: e.target.value }))}
                    className={`w-full ${DARK_INPUT}`}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#F8F3FF] mb-1">Time</label>
                  <input
                    type="text"
                    required
                    value={eventForm.eventTime}
                    onChange={(e) => setEventForm((p) => ({ ...p, eventTime: e.target.value }))}
                    className={`w-full ${DARK_INPUT}`}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#F8F3FF] mb-1">Reg. Deadline</label>
                  <input
                    type="date"
                    required
                    value={eventForm.registrationDeadline}
                    onChange={(e) => setEventForm((p) => ({ ...p, registrationDeadline: e.target.value }))}
                    className={`w-full ${DARK_INPUT}`}
                  />
                </div>
              </div>

              {(eventForm.format === 'Offline' || eventForm.format === 'Hybrid') && (
                <div>
                  <label className="block text-xs font-semibold text-[#F8F3FF] mb-1">Physical Venue</label>
                  <input
                    type="text"
                    required
                    placeholder="Auditorium Hall A, Main Block"
                    value={eventForm.venue}
                    onChange={(e) => setEventForm((p) => ({ ...p, venue: e.target.value }))}
                    className={`w-full ${DARK_INPUT}`}
                  />
                </div>
              )}

              {(eventForm.format === 'Online' || eventForm.format === 'Hybrid') && (
                <div className="grid sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-[#F8F3FF] mb-1">Online Meeting Link (HTTPS)</label>
                    <input
                      type="url"
                      required
                      placeholder="https://meet.example.edu/session"
                      value={eventForm.onlineMeetingUrl}
                      onChange={(e) => setEventForm((p) => ({ ...p, onlineMeetingUrl: e.target.value }))}
                      className={`w-full ${DARK_INPUT}`}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#F8F3FF] mb-1">Joining Notes (Gated to Registrants)</label>
                    <input
                      type="text"
                      placeholder="Join 10 mins early with student ID"
                      value={eventForm.onlineAccessNotes}
                      onChange={(e) => setEventForm((p) => ({ ...p, onlineAccessNotes: e.target.value }))}
                      className={`w-full ${DARK_INPUT}`}
                    />
                  </div>
                </div>
              )}

              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#F8F3FF] mb-1">Faculty Advisor (Optional)</label>
                  <select
                    value={eventForm.facultyAdvisorId}
                    onChange={(e) => setEventForm((p) => ({ ...p, facultyAdvisorId: Number(e.target.value) }))}
                    className={`w-full ${DARK_INPUT}`}
                  >
                    <option value={0}>No specific faculty advisor</option>
                    {facultyList.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.fullName}{f.department ? ` · ${f.department}` : ''}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#F8F3FF] mb-1">Volunteers Needed</label>
                  <input
                    type="number"
                    min={0}
                    max={500}
                    value={eventForm.requiredVolunteerCount}
                    onChange={(e) => setEventForm((p) => ({ ...p, requiredVolunteerCount: Number(e.target.value) }))}
                    className={`w-full tabular-nums ${DARK_INPUT}`}
                  />
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-3 items-center">
                <div>
                  <label className="block text-xs font-semibold text-[#F8F3FF] mb-1">Upload Event Poster</label>
                  <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-[#B69CFF]/25 bg-[#21152F]/75 text-xs font-semibold text-[#F8F3FF] cursor-pointer">
                    <Upload className="w-4 h-4 text-[#B69CFF]" />
                    {uploadingPoster ? 'Uploading...' : 'Choose Poster Image'}
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) handlePosterUpload(f);
                      }}
                    />
                  </label>
                </div>
                <div className="space-y-1.5 text-xs text-[#CBBCE3]">
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={eventForm.requiresApproval}
                      onChange={(e) => setEventForm((p) => ({ ...p, requiresApproval: e.target.checked }))}
                    />
                    Require organizer approval for registrations
                  </label>
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={eventForm.volunteerRecruitmentOpen}
                      onChange={(e) => setEventForm((p) => ({ ...p, volunteerRecruitmentOpen: e.target.checked }))}
                    />
                    Open volunteer recruitment
                  </label>
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={eventForm.certificateEnabled}
                      onChange={(e) => setEventForm((p) => ({ ...p, certificateEnabled: e.target.checked }))}
                    />
                    Enable verified certificates
                  </label>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-[#B69CFF]/15">
                <button
                  type="button"
                  onClick={() => setEventModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-[#B69CFF]/25 text-sm font-medium text-[#CBBCE3]"
                >
                  Cancel
                </button>
                <button type="submit" className="px-5 py-2 rounded-xl bg-gradient-to-r from-[#FF7867] to-[#FFB477] text-[#21152F] text-sm font-semibold">
                  {editingEventId ? 'Save Changes' : 'Publish Event'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Post Volunteer Opportunity Modal */}
      {oppModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#120A1B]/75 backdrop-blur-sm p-4">
          <div className="w-full max-w-lg rounded-2xl aurora-glass-elevated p-6">
            <div className="flex items-center justify-between pb-3 border-b border-[#B69CFF]/15">
              <h3 className="text-lg font-bold text-[#F8F3FF]">Post Volunteer Opportunity</h3>
              <button type="button" onClick={() => setOppModalOpen(false)} className="p-1 text-[#CBBCE3]">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateOpp} className="mt-4 space-y-3 text-sm">
              <select
                value={oppForm.eventId}
                onChange={(e) => setOppForm((p) => ({ ...p, eventId: Number(e.target.value) }))}
                className={`w-full ${DARK_INPUT}`}
              >
                <option value={0}>General Campus Role (or select event)</option>
                {eventsList.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.title}
                  </option>
                ))}
              </select>
              <input
                required
                type="text"
                placeholder="Opportunity Title (e.g., Check-In & Hospitality Lead)"
                value={oppForm.title}
                onChange={(e) => setOppForm((p) => ({ ...p, title: e.target.value }))}
                className={`w-full ${DARK_INPUT}`}
              />
              <input
                required
                type="text"
                placeholder="Role Name (e.g., Desk Volunteer)"
                value={oppForm.roleName}
                onChange={(e) => setOppForm((p) => ({ ...p, roleName: e.target.value }))}
                className={`w-full ${DARK_INPUT}`}
              />
              <textarea
                required
                rows={2}
                placeholder="Role description..."
                value={oppForm.description}
                onChange={(e) => setOppForm((p) => ({ ...p, description: e.target.value }))}
                className="w-full p-3 rounded-xl border border-[#B69CFF]/25 bg-[#21152F]/75 text-[#F8F3FF] placeholder:text-[#9D8CB8]"
              />
              <textarea
                rows={2}
                placeholder="Duties (one per line)"
                value={oppForm.dutiesText}
                onChange={(e) => setOppForm((p) => ({ ...p, dutiesText: e.target.value }))}
                className="w-full p-3 rounded-xl border border-[#B69CFF]/25 bg-[#21152F]/75 text-[#F8F3FF] placeholder:text-[#9D8CB8]"
              />
              <div className="grid grid-cols-3 gap-2">
                <input
                  type="number"
                  min={1}
                  value={oppForm.slotsNeeded}
                  onChange={(e) => setOppForm((p) => ({ ...p, slotsNeeded: Number(e.target.value) }))}
                  placeholder="Slots"
                  className={DARK_INPUT}
                />
                <input
                  type="number"
                  min={1}
                  value={oppForm.hoursEstimated}
                  onChange={(e) => setOppForm((p) => ({ ...p, hoursEstimated: Number(e.target.value) }))}
                  placeholder="Est. Hours"
                  className={DARK_INPUT}
                />
                <input
                  type="date"
                  value={oppForm.deadline}
                  onChange={(e) => setOppForm((p) => ({ ...p, deadline: e.target.value }))}
                  className={DARK_INPUT}
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setOppModalOpen(false)} className="px-4 py-2 rounded-xl border border-[#B69CFF]/25 text-[#CBBCE3]">
                  Cancel
                </button>
                <button type="submit" className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#FF7867] to-[#FFB477] text-[#21152F] font-semibold">
                  Publish Role
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
