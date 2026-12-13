import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Building2,
  Calendar,
  CalendarPlus,
  CheckCircle2,
  ClipboardCheck,
  Edit3,
  FileCheck2,
  FileSpreadsheet,
  HandHeart,
  Megaphone,
  Plus,
  Send,
  Trash2,
  Users,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useDemo } from '../context/DemoContext';
import { authFetch } from '../lib/firebase';
import { DEMO_CLUBS, DEMO_EVENTS, DEMO_VOLUNTEERS } from '../data/demoSampleData';
import type { AppRoute, CampusAnnouncement, CampusClub, CampusEvent } from '../types';

export type ClubSection =
  | 'dashboard'
  | 'my-clubs'
  | 'profile'
  | 'members'
  | 'requests'
  | 'create'
  | 'events'
  | 'activities'
  | 'attendance'
  | 'announcements'
  | 'volunteers'
  | 'records'
  | 'reports';

interface ManagedClub extends CampusClub {
  pendingCount: number;
  membersList: {
    id: number;
    userId: number;
    userName: string;
    userEmail: string;
    department: string;
    role: string;
    status: string;
    joinMessage?: string;
  }[];
}

interface ClubRegRow {
  id: number;
  userId: number;
  studentName: string;
  studentEmail: string;
  department: string;
  ticketCode: string;
  status: string;
  attendanceStatus: string;
}

const INPUT_CLS =
  'h-10 px-3 rounded-xl border border-[#B69CFF]/25 bg-[#21152F]/75 text-sm text-[#F8F3FF] placeholder:text-[#9D8CB8] focus:outline-none focus:border-[#B69CFF]';

const TEXTAREA_CLS =
  'w-full p-3 rounded-xl border border-[#B69CFF]/25 bg-[#21152F]/75 text-sm text-[#F8F3FF] placeholder:text-[#9D8CB8] focus:outline-none focus:border-[#B69CFF]';

export function ClubCoordinatorDashboard({
  section = 'dashboard',
  navigate,
}: {
  section?: ClubSection;
  navigate: (route: AppRoute) => void;
}) {
  const { profile, toast, confirm } = useAuth();
  const { isDemoMode } = useDemo();

  const [loading, setLoading] = useState(true);
  const [canPublishDirectly, setCanPublishDirectly] = useState(false);
  const [clubs, setClubs] = useState<ManagedClub[]>([]);
  const [selectedClubId, setSelectedClubId] = useState<number>(0);
  const [clubEvents, setClubEvents] = useState<CampusEvent[]>([]);
  const [clubAnnouncements, setClubAnnouncements] = useState<CampusAnnouncement[]>([]);
  const [categories, setCategories] = useState<{ id: number; name: string }[]>([]);

  // Volunteers for club events
  const [volApps, setVolApps] = useState<
    { id: number; eventId?: number | null; studentName: string; eventTitle: string; motivation: string; preferredTeam?: string; availability: string; status: string }[]
  >([]);
  const [volAssignments, setVolAssignments] = useState<
    { id: number; userId?: number; eventId: number | null; studentName: string; eventTitle: string; assignedRole: string; attendance: { hoursLogged: number; status: string } | null }[]
  >([]);
  const [volTeams, setVolTeams] = useState<
    { id: number; name: string; locationArea: string; clubId?: number | null; members: { userId: number; fullName: string; roleInTeam: string }[]; leaders: { userId: number; fullName: string; title: string }[] }[]
  >([]);
  const [newTeamForm, setNewTeamForm] = useState({ name: '', description: '', locationArea: '', maxMembers: 20 });
  const [selectedTeamForApp, setSelectedTeamForApp] = useState<Record<number, number>>({});
  const [leaderAssignForm, setLeaderAssignForm] = useState({ teamId: 0, userId: 0, title: 'Volunteer Team Leader' });

  // Club activities & attendance
  const [clubActivitiesList, setClubActivitiesList] = useState<
    { id: number; title: string; description: string; activityType: string; activityDate: string; startTime: string; endTime: string; venue: string; status: string; presentCount?: number; totalMarked?: number }[]
  >([]);
  const [selectedActivityId, setSelectedActivityId] = useState<number>(0);
  const [activityRoster, setActivityRoster] = useState<
    { userId: number; memberRole: string; fullName: string; email: string; department: string; attendanceStatus: string; notes: string }[]
  >([]);
  const [activityForm, setActivityForm] = useState({
    title: '',
    description: '',
    activityType: 'Meeting',
    activityDate: new Date().toISOString().slice(0, 10),
    startTime: '04:00 PM',
    endTime: '05:30 PM',
    venue: '',
    status: 'Scheduled',
  });

  // Participation records for a selected club event
  const [selectedEventId, setSelectedEventId] = useState<number>(0);
  const [eventRegs, setEventRegs] = useState<ClubRegRow[]>([]);
  const [memberSearch, setMemberSearch] = useState('');

  // Club Profile Edit form
  const [clubProfileForm, setClubProfileForm] = useState({
    name: '',
    category: 'Technical Clubs',
    description: '',
    meetingSchedule: '',
    presidentName: '',
    activitiesText: '',
  });

  // Club Event Form
  const [editingEventId, setEditingEventId] = useState<number | null>(null);
  const [eventForm, setEventForm] = useState({
    title: '',
    description: '',
    category: 'Workshop',
    format: 'Offline' as 'Online' | 'Offline' | 'Hybrid',
    eventDate: new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10),
    endDate: new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10),
    eventTime: '02:00 PM',
    venue: '',
    onlineMeetingUrl: '',
    onlineAccessNotes: '',
    registrationDeadline: new Date(Date.now() + 4 * 86400000).toISOString().slice(0, 10),
    maxCapacity: 100,
    eligibility: 'college_only',
    requiresApproval: false,
    volunteerRecruitmentOpen: false,
    certificateEnabled: true,
    instructions: '',
    contactInfo: '',
  });

  // Club Announcement Form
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
        const demoManaged: ManagedClub[] = DEMO_CLUBS.map((c) => ({
          ...c,
          pendingCount: 1,
          membersList: [
            {
              id: 7001,
              userId: 901,
              userName: 'Ananya Verma (DEMO)',
              userEmail: 'ananya@example.edu',
              department: 'Computer Science',
              role: 'member',
              status: 'active',
            },
            {
              id: 7002,
              userId: 902,
              userName: 'Rohan Nair (DEMO)',
              userEmail: 'rohan@example.edu',
              department: 'Electronics',
              role: 'member',
              status: 'pending',
              joinMessage: 'Excited to contribute to AI club workshops.',
            },
          ],
        }));
        setClubs(demoManaged);
        setSelectedClubId((prev) => prev || demoManaged[0]?.id || 0);
        setClubEvents(DEMO_EVENTS);
        setSelectedEventId((prev) => prev || DEMO_EVENTS[0]?.id || 0);
        setVolApps(
          DEMO_VOLUNTEERS.map((v) => ({
            id: v.id,
            eventId: v.eventId,
            studentName: 'Demo Volunteer',
            eventTitle: v.eventTitle || '',
            motivation: 'Ready to coordinate club check-ins.',
            availability: 'Full day',
            status: 'pending',
          })),
        );
        setCanPublishDirectly(false);
        setCategories([{ id: 1, name: 'Workshop' }, { id: 2, name: 'Hackathon' }]);
        return;
      }

      const [ovRes, volRes, catRes, teamRes] = await Promise.all([
        authFetch('/api/club/overview'),
        authFetch('/api/organizer/volunteers'),
        fetch('/api/categories'),
        authFetch('/api/volunteer-teams'),
      ]);

      if (ovRes.ok) {
        const d = await ovRes.json();
        setCanPublishDirectly(Boolean(d.canPublishDirectly));
        const loadedClubs: ManagedClub[] = d.clubs || [];
        setClubs(loadedClubs);
        setSelectedClubId((prev) => (prev && loadedClubs.some((c) => c.id === prev) ? prev : loadedClubs[0]?.id || 0));
        const loadedEvs: CampusEvent[] = d.events || [];
        setClubEvents(loadedEvs);
        setSelectedEventId((prev) => (prev && loadedEvs.some((e) => e.id === prev) ? prev : loadedEvs[0]?.id || 0));
        setClubAnnouncements(d.announcements || []);
      }

      if (volRes.ok) {
        const vd = await volRes.json();
        setVolApps(vd.applications || []);
        setVolAssignments(vd.assignments || []);
      }

      if (teamRes.ok) {
        const td = await teamRes.json();
        setVolTeams(td.teams || []);
      }

      if (catRes.ok) {
        const cd = await catRes.json();
        setCategories(cd.categories || []);
      }
    } catch {
      toast('Failed to load Club Coordinator console.', 'error');
    } finally {
      setLoading(false);
    }
  }, [isDemoMode, toast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const activeClub = useMemo(
    () => clubs.find((c) => c.id === selectedClubId) || clubs[0] || null,
    [clubs, selectedClubId],
  );

  useEffect(() => {
    if (activeClub) {
      setClubProfileForm({
        name: activeClub.name || '',
        category: activeClub.category || 'Technical Clubs',
        description: activeClub.description || '',
        meetingSchedule: activeClub.meetingSchedule || '',
        presidentName: activeClub.presidentName || '',
        activitiesText: (activeClub.activities || []).join(', '),
      });
    }
  }, [activeClub]);

  const scopedClubEvents = useMemo(
    () => (activeClub ? clubEvents.filter((e) => e.clubId === activeClub.id) : clubEvents),
    [clubEvents, activeClub],
  );

  const loadParticipation = useCallback(
    async (evId: number) => {
      if (!evId || isDemoMode) {
        setEventRegs([]);
        return;
      }
      const res = await authFetch(`/api/events/${evId}/registrations`);
      if (res.ok) {
        const d = await res.json();
        setEventRegs(d.registrations || []);
      }
    },
    [isDemoMode],
  );

  useEffect(() => {
    if (selectedEventId > 0) {
      loadParticipation(selectedEventId);
    }
  }, [selectedEventId, loadParticipation]);

  const loadClubActivities = useCallback(async (cId: number) => {
    if (!cId || isDemoMode) {
      setClubActivitiesList([]);
      return;
    }
    const res = await authFetch(`/api/clubs/${cId}/activities`);
    if (res.ok) {
      const d = await res.json();
      const acts = d.activities || [];
      setClubActivitiesList(acts);
      setSelectedActivityId((prev) => (prev && acts.some((a: { id: number }) => a.id === prev) ? prev : acts[0]?.id || 0));
    }
  }, [isDemoMode]);

  const loadActivityRoster = useCallback(async (actId: number) => {
    if (!actId || isDemoMode) {
      setActivityRoster([]);
      return;
    }
    const res = await authFetch(`/api/clubs/activities/${actId}/attendance`);
    if (res.ok) {
      const d = await res.json();
      setActivityRoster(d.roster || []);
    }
  }, [isDemoMode]);

  useEffect(() => {
    if (activeClub?.id) {
      loadClubActivities(activeClub.id);
    }
  }, [activeClub?.id, loadClubActivities]);

  useEffect(() => {
    if (selectedActivityId > 0) {
      loadActivityRoster(selectedActivityId);
    }
  }, [selectedActivityId, loadActivityRoster]);

  const handleSaveClubProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeClub) return;
    if (isDemoMode) {
      toast('Demo Mode is read-only.', 'info');
      return;
    }
    const res = await authFetch(`/api/clubs/${activeClub.id}`, {
      method: 'PUT',
      body: JSON.stringify({
        name: clubProfileForm.name,
        category: clubProfileForm.category,
        description: clubProfileForm.description,
        meetingSchedule: clubProfileForm.meetingSchedule,
        presidentName: clubProfileForm.presidentName,
        activities: clubProfileForm.activitiesText
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      toast(d.error || 'Could not update club profile', 'error');
      return;
    }
    toast('Club profile updated!', 'success');
    await loadData();
  };

  const handleMemberDecision = async (memberId: number, status: 'active' | 'rejected') => {
    if (!activeClub) return;
    if (isDemoMode) {
      toast('Demo Mode is read-only.', 'info');
      return;
    }
    const res = await authFetch(`/api/clubs/${activeClub.id}/members/${memberId}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) {
      toast(d.error || 'Failed to update member status', 'error');
      return;
    }
    toast(`Member request ${status === 'active' ? 'approved' : 'declined'}.`, 'success');
    await loadData();
  };

  const submitClubEvent = async (targetStatus: 'Draft' | 'Pending Approval' | 'Registration Open') => {
    if (!activeClub) {
      toast('No assigned club selected.', 'error');
      return;
    }
    if (isDemoMode) {
      toast('Demo Mode is read-only. Create club events in Live Mode.', 'info');
      return;
    }
    if (targetStatus === 'Registration Open' && !canPublishDirectly) {
      toast('Direct publishing requires College Admin permission. Submit for approval instead.', 'error');
      return;
    }

    const payload = {
      ...eventForm,
      clubId: activeClub.id,
      status: targetStatus,
    };

    const url = editingEventId ? `/api/events/${editingEventId}` : '/api/events';
    const method = editingEventId ? 'PUT' : 'POST';
    const res = await authFetch(url, { method, body: JSON.stringify(payload) });
    const data = await res.json();
    if (!res.ok) {
      toast(data.error || 'Failed to save club event', 'error');
      return;
    }
    toast(
      targetStatus === 'Draft'
        ? 'Club event saved as Draft.'
        : targetStatus === 'Pending Approval'
          ? 'Club event submitted for College Admin approval.'
          : 'Club event published!',
      'success',
    );
    setEditingEventId(null);
    await loadData();
    navigate('/club/events');
  };

  const handleDeleteClubEvent = async (ev: CampusEvent) => {
    const ok = await confirm({
      title: 'Delete Club Event?',
      message: `Delete "${ev.title}"? This removes associated registrations.`,
      confirmLabel: 'Delete Event',
      destructive: true,
    });
    if (!ok || isDemoMode) return;
    const res = await authFetch(`/api/events/${ev.id}`, { method: 'DELETE' });
    if (res.ok) {
      toast('Event deleted.', 'success');
      await loadData();
    } else {
      const d = await res.json().catch(() => ({}));
      toast(d.error || 'Delete failed', 'error');
    }
  };

  const handleSubmitDraftEvent = async (evId: number) => {
    if (isDemoMode) return;
    const res = await authFetch(`/api/events/${evId}/submit`, { method: 'POST' });
    const d = await res.json();
    if (!res.ok) {
      toast(d.error || 'Failed to submit event for approval', 'error');
      return;
    }
    toast('Submitted to College Admin for approval.', 'success');
    await loadData();
  };

  const handlePostAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeClub) return;
    if (isDemoMode) {
      toast('Demo Mode is read-only.', 'info');
      return;
    }
    const res = await authFetch('/api/announcements', {
      method: 'POST',
      body: JSON.stringify({
        ...annForm,
        clubId: activeClub.id,
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      toast(d.error || 'Failed to publish club announcement', 'error');
      return;
    }
    toast('Club announcement posted!', 'success');
    setAnnForm({ title: '', category: 'College Notices', summary: '', content: '', isPinned: false });
    await loadData();
  };

  const handleExportClubCsv = async () => {
    if (isDemoMode) {
      toast('CSV exports require Live Mode.', 'info');
      return;
    }
    if (!selectedEventId) {
      toast('Select a club event first.', 'error');
      return;
    }
    const res = await authFetch(`/api/exports/registrations?eventId=${selectedEventId}`);
    if (!res.ok) {
      toast('CSV export failed.', 'error');
      return;
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `club-event-${selectedEventId}-registrations.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleCreateClubActivity = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeClub || isDemoMode) return;
    const res = await authFetch(`/api/clubs/${activeClub.id}/activities`, {
      method: 'POST',
      body: JSON.stringify(activityForm),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) {
      toast(d.error || 'Failed to schedule club activity', 'error');
      return;
    }
    toast('Club activity scheduled!', 'success');
    setActivityForm({
      title: '',
      description: '',
      activityType: 'Meeting',
      activityDate: new Date().toISOString().slice(0, 10),
      startTime: '04:00 PM',
      endTime: '05:30 PM',
      venue: '',
      status: 'Scheduled',
    });
    await loadClubActivities(activeClub.id);
  };

  const handleUpdateActivityStatus = async (activityId: number, status: string) => {
    if (isDemoMode || !activeClub) return;
    const res = await authFetch(`/api/clubs/activities/${activityId}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    if (res.ok) {
      toast(`Activity marked ${status}.`, 'success');
      await loadClubActivities(activeClub.id);
    }
  };

  const handleMarkActivityAttendance = async (userId: number, status: 'present' | 'absent' | 'excused') => {
    if (isDemoMode || !selectedActivityId) return;
    const res = await authFetch(`/api/clubs/activities/${selectedActivityId}/attendance`, {
      method: 'POST',
      body: JSON.stringify({ userId, status }),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) {
      toast(d.error || 'Could not update attendance', 'error');
      return;
    }
    toast(`Member marked ${status}.`, 'success');
    await loadActivityRoster(selectedActivityId);
    if (activeClub) await loadClubActivities(activeClub.id);
  };

  const handleVolunteerAppReview = async (appId: number, status: 'under_review' | 'shortlisted' | 'selected' | 'rejected') => {
    if (isDemoMode) return;
    const res = await authFetch(`/api/volunteers/applications/${appId}`, {
      method: 'PATCH',
      body: JSON.stringify({
        status,
        teamId: selectedTeamForApp[appId] || undefined,
      }),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) {
      toast(d.error || 'Failed to update volunteer application', 'error');
      return;
    }
    toast(`Application marked ${status.replace('_', ' ')}.`, 'success');
    await loadData();
  };

  const handleCreateClubTeam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeClub || isDemoMode) return;
    const res = await authFetch('/api/volunteer-teams', {
      method: 'POST',
      body: JSON.stringify({
        ...newTeamForm,
        clubId: activeClub.id,
      }),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) {
      toast(d.error || 'Failed to create volunteer team', 'error');
      return;
    }
    toast('Volunteer team created!', 'success');
    setNewTeamForm({ name: '', description: '', locationArea: '', maxMembers: 20 });
    await loadData();
  };

  const handleAssignClubLeader = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isDemoMode || !leaderAssignForm.teamId || !leaderAssignForm.userId) return;
    const res = await authFetch(`/api/volunteer-teams/${leaderAssignForm.teamId}/leaders`, {
      method: 'POST',
      body: JSON.stringify({
        userId: leaderAssignForm.userId,
        title: leaderAssignForm.title,
      }),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) {
      toast(d.error || 'Failed to assign volunteer leader', 'error');
      return;
    }
    toast('Volunteer Leader promoted!', 'success');
    setLeaderAssignForm({ teamId: 0, userId: 0, title: 'Volunteer Team Leader' });
    await loadData();
  };

  const activeMembers = (activeClub?.membersList || []).filter((m) => m.status === 'active');
  const pendingRequests = (activeClub?.membersList || []).filter((m) => m.status === 'pending');

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#FFB477]">Club & Society Operations</p>
          <h1 className="mt-1 text-2xl sm:text-3xl font-bold text-[#F8F3FF] tracking-tight">
            {activeClub ? activeClub.name : 'Club Coordinator Console'}
          </h1>
          <p className="mt-1 text-sm text-[#CBBCE3]">
            {profile?.collegeName || 'Institutional Club Portal'} · Manage club members, membership requests, events, and volunteers.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {clubs.length > 1 && (
            <select
              value={activeClub?.id || 0}
              onChange={(e) => setSelectedClubId(Number(e.target.value))}
              className="h-10 px-3 rounded-xl border border-[#B69CFF]/25 bg-[#21152F]/80 text-xs font-semibold text-[#F8F3FF]"
            >
              {clubs.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            onClick={() => navigate('/club/events/create')}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#FF7867] to-[#FFB477] text-[#21152F] text-xs font-semibold"
          >
            <CalendarPlus className="w-4 h-4" /> Create Club Event
          </button>
        </div>
      </div>

      {/* Quick Sub-Nav */}
      <div className="flex flex-wrap gap-1.5 p-1 aurora-glass rounded-xl overflow-x-auto">
        {(
          [
            ['/club/dashboard', 'Overview', 'dashboard'],
            ['/club/my-clubs', 'My Clubs', 'my-clubs'],
            ['/club/profile', 'Club Profile', 'profile'],
            ['/club/members', `Members (${activeMembers.length})`, 'members'],
            ['/club/requests', `Requests (${pendingRequests.length})`, 'requests'],
            ['/club/events/create', 'Create Event', 'create'],
            ['/club/events', `Events (${scopedClubEvents.length})`, 'events'],
            ['/club/activities', `Activities (${clubActivitiesList.length})`, 'activities'],
            ['/club/attendance', 'Attendance', 'attendance'],
            ['/club/announcements', 'Announcements', 'announcements'],
            ['/club/volunteers', 'Volunteers', 'volunteers'],
            ['/club/records', 'Records', 'records'],
            ['/club/reports', 'Reports', 'reports'],
          ] as [AppRoute, string, ClubSection][]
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

      {loading ? (
        <div className="h-56 rounded-2xl aurora-glass animate-pulse" />
      ) : clubs.length === 0 ? (
        <div className="rounded-2xl aurora-glass p-10 text-center space-y-2">
          <Building2 className="w-8 h-8 text-[#B69CFF] mx-auto" />
          <h2 className="text-base font-bold text-[#F8F3FF]">No Assigned Clubs Yet</h2>
          <p className="text-xs text-[#CBBCE3] max-w-md mx-auto">
            Your College Admin assigns official clubs to your Coordinator account. Once assigned, your clubs, member rosters, and club event controls appear here.
          </p>
        </div>
      ) : section === 'dashboard' ? (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              { label: 'Active Members', val: activeMembers.length, accent: 'text-[#B69CFF]', route: '/club/members' as AppRoute },
              { label: 'Pending Requests', val: pendingRequests.length, accent: 'text-[#FF7867]', route: '/club/requests' as AppRoute },
              { label: 'Club Events', val: scopedClubEvents.length, accent: 'text-[#FFB477]', route: '/club/events' as AppRoute },
              { label: 'Club Notices', val: clubAnnouncements.length, accent: 'text-emerald-300', route: '/club/announcements' as AppRoute },
            ].map((s) => (
              <button
                key={s.label}
                type="button"
                onClick={() => navigate(s.route)}
                className="text-left rounded-2xl aurora-glass p-5 hover:border-[#B69CFF]/45 transition-colors"
              >
                <p className="text-xs text-[#CBBCE3]">{s.label}</p>
                <p className={`mt-1 text-2xl font-bold font-mono tabular-nums ${s.accent}`}>{s.val}</p>
              </button>
            ))}
          </div>

          <div className="grid lg:grid-cols-2 gap-6">
            <div className="rounded-2xl aurora-glass p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-[#F8F3FF] flex items-center gap-2">
                  <ClipboardCheck className="w-4 h-4 text-[#FF7867]" /> Pending Membership Requests ({pendingRequests.length})
                </h2>
                <button type="button" onClick={() => navigate('/club/requests')} className="text-xs text-[#B69CFF] font-semibold">
                  View All
                </button>
              </div>
              {pendingRequests.length === 0 ? (
                <p className="text-xs text-[#CBBCE3]">All club join requests have been reviewed.</p>
              ) : (
                pendingRequests.slice(0, 4).map((m) => (
                  <div key={m.id} className="rounded-xl bg-[#21152F]/70 border border-[#B69CFF]/15 p-3 flex items-center justify-between gap-2 text-xs">
                    <div>
                      <p className="font-semibold text-[#F8F3FF]">{m.userName}</p>
                      <p className="text-[#CBBCE3]">{m.department || m.userEmail}</p>
                    </div>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleMemberDecision(m.id, 'active')}
                        className="px-2.5 py-1 rounded-lg bg-emerald-500/20 border border-emerald-400/35 text-emerald-300 font-semibold"
                      >
                        Approve
                      </button>
                      <button
                        type="button"
                        onClick={() => handleMemberDecision(m.id, 'rejected')}
                        className="px-2.5 py-1 rounded-lg bg-[#FF7867]/20 border border-[#FF7867]/35 text-[#FF7867] font-semibold"
                      >
                        Decline
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="rounded-2xl aurora-glass p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-[#F8F3FF] flex items-center gap-2">
                  <Calendar className="w-4 h-4 text-[#B69CFF]" /> Recent Club Events ({scopedClubEvents.length})
                </h2>
                <button type="button" onClick={() => navigate('/club/events')} className="text-xs text-[#B69CFF] font-semibold">
                  Manage Events
                </button>
              </div>
              {scopedClubEvents.length === 0 ? (
                <p className="text-xs text-[#CBBCE3]">No club events created yet.</p>
              ) : (
                scopedClubEvents.slice(0, 4).map((ev) => (
                  <div key={ev.id} className="rounded-xl bg-[#21152F]/70 border border-[#B69CFF]/15 p-3 flex items-center justify-between gap-2 text-xs">
                    <div>
                      <p className="font-semibold text-[#F8F3FF]">{ev.title}</p>
                      <p className="text-[#CBBCE3]">
                        {ev.eventDate} · {ev.format}
                      </p>
                    </div>
                    <span className="px-2.5 py-0.5 rounded-md bg-[#302044] border border-[#B69CFF]/25 font-semibold text-[#FFB477]">
                      {ev.status}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      ) : section === 'my-clubs' ? (
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-5">
          {clubs.map((c) => (
            <div key={c.id} className="rounded-2xl aurora-glass p-5 flex flex-col justify-between gap-4">
              <div>
                <div className="flex items-center justify-between text-xs text-[#CBBCE3]">
                  <span className="font-semibold text-[#FF7867]">{c.category}</span>
                  <span className="font-mono">{c.memberCount} members</span>
                </div>
                <h3 className="mt-1.5 text-lg font-bold text-[#F8F3FF]">{c.name}</h3>
                <p className="mt-1 text-xs text-[#CBBCE3] line-clamp-3">{c.description}</p>
                {c.meetingSchedule && <p className="mt-2 text-xs text-[#B69CFF]">Schedule: {c.meetingSchedule}</p>}
              </div>
              <div className="flex flex-wrap gap-2 pt-3 border-t border-[#B69CFF]/15">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedClubId(c.id);
                    navigate('/club/profile');
                  }}
                  className="px-3 py-1.5 rounded-lg border border-[#B69CFF]/25 text-xs font-semibold text-[#F8F3FF]"
                >
                  Edit Profile
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedClubId(c.id);
                    navigate('/club/members');
                  }}
                  className="px-3 py-1.5 rounded-lg bg-gradient-to-r from-[#B69CFF] to-[#FFB477] text-[#21152F] text-xs font-semibold"
                >
                  Members ({c.pendingCount} pending)
                </button>
              </div>
            </div>
          ))}
        </div>
      ) : section === 'profile' ? (
        <form onSubmit={handleSaveClubProfile} className="rounded-2xl aurora-glass p-6 space-y-4 max-w-3xl">
          <h2 className="text-base font-bold text-[#F8F3FF]">Edit Club Profile — {activeClub?.name}</h2>
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#F8F3FF] mb-1">Club Name</label>
              <input
                required
                type="text"
                value={clubProfileForm.name}
                onChange={(e) => setClubProfileForm((p) => ({ ...p, name: e.target.value }))}
                className={`w-full ${INPUT_CLS}`}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#F8F3FF] mb-1">Category</label>
              <input
                required
                type="text"
                value={clubProfileForm.category}
                onChange={(e) => setClubProfileForm((p) => ({ ...p, category: e.target.value }))}
                className={`w-full ${INPUT_CLS}`}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#F8F3FF] mb-1">Meeting Schedule</label>
              <input
                type="text"
                placeholder="Wednesdays 4:30 PM · Innovation Lab"
                value={clubProfileForm.meetingSchedule}
                onChange={(e) => setClubProfileForm((p) => ({ ...p, meetingSchedule: e.target.value }))}
                className={`w-full ${INPUT_CLS}`}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#F8F3FF] mb-1">President / Coordinator Display Name</label>
              <input
                type="text"
                value={clubProfileForm.presidentName}
                onChange={(e) => setClubProfileForm((p) => ({ ...p, presidentName: e.target.value }))}
                className={`w-full ${INPUT_CLS}`}
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#F8F3FF] mb-1">Club Overview</label>
            <textarea
              rows={3}
              required
              value={clubProfileForm.description}
              onChange={(e) => setClubProfileForm((p) => ({ ...p, description: e.target.value }))}
              className={TEXTAREA_CLS}
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#F8F3FF] mb-1">Key Activities (comma separated)</label>
            <input
              type="text"
              placeholder="Weekly Study Jams, Annual Hackathon, Project Sprints"
              value={clubProfileForm.activitiesText}
              onChange={(e) => setClubProfileForm((p) => ({ ...p, activitiesText: e.target.value }))}
              className={`w-full ${INPUT_CLS}`}
            />
          </div>
          <button type="submit" className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#B69CFF] to-[#FFB477] text-[#21152F] text-xs font-semibold">
            Save Club Profile
          </button>
        </form>
      ) : section === 'members' || section === 'requests' ? (
        <div className="rounded-2xl aurora-glass p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-bold text-[#F8F3FF]">
              {section === 'requests' ? `Pending Membership Requests (${pendingRequests.length})` : `Club Members (${activeMembers.length})`}
            </h2>
            <input
              type="search"
              placeholder="Search members..."
              value={memberSearch}
              onChange={(e) => setMemberSearch(e.target.value)}
              className={`w-64 text-xs ${INPUT_CLS}`}
            />
          </div>

          {(section === 'requests' ? pendingRequests : activeMembers).filter((m) =>
            `${m.userName} ${m.userEmail} ${m.department}`.toLowerCase().includes(memberSearch.toLowerCase()),
          ).length === 0 ? (
            <p className="text-xs text-[#CBBCE3] py-6">
              {section === 'requests' ? 'No pending join requests right now.' : 'No active club members match this search.'}
            </p>
          ) : (
            <div className="divide-y divide-[#B69CFF]/15 text-xs">
              {(section === 'requests' ? pendingRequests : activeMembers)
                .filter((m) => `${m.userName} ${m.userEmail} ${m.department}`.toLowerCase().includes(memberSearch.toLowerCase()))
                .map((m) => (
                  <div key={m.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="font-bold text-[#F8F3FF]">
                        {m.userName} <span className="font-normal text-[#CBBCE3]">({m.userEmail})</span>
                      </p>
                      <p className="text-[#CBBCE3]">
                        {m.department || 'General'} · Role: {m.role} · Status: <span className="text-[#B69CFF] font-semibold">{m.status}</span>
                      </p>
                      {m.joinMessage && <p className="mt-1 text-[#FFB477]">"{m.joinMessage}"</p>}
                    </div>
                    <div className="flex gap-2">
                      {m.status === 'pending' && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleMemberDecision(m.id, 'active')}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-500/20 border border-emerald-400/35 text-emerald-300 font-semibold"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" /> Approve
                          </button>
                          <button
                            type="button"
                            onClick={() => handleMemberDecision(m.id, 'rejected')}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#FF7867]/20 border border-[#FF7867]/35 text-[#FF7867] font-semibold"
                          >
                            <XCircle className="w-3.5 h-3.5" /> Decline
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                ))}
            </div>
          )}
        </div>
      ) : section === 'create' ? (
        <div className="rounded-2xl aurora-glass p-6 space-y-4 max-w-3xl">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-bold text-[#F8F3FF]">
              {editingEventId ? 'Edit Club Event' : `Create Event for ${activeClub?.name}`}
            </h2>
            {!canPublishDirectly && (
              <span className="text-xs px-3 py-1 rounded-lg bg-[#FFB477]/15 border border-[#FFB477]/35 text-[#FFB477] font-semibold">
                Requires College Admin Approval to Publish
              </span>
            )}
          </div>

          <div className="grid sm:grid-cols-2 gap-3 text-sm">
            <div>
              <label className="block text-xs font-semibold text-[#F8F3FF] mb-1">Event Title *</label>
              <input
                type="text"
                required
                value={eventForm.title}
                onChange={(e) => setEventForm((p) => ({ ...p, title: e.target.value }))}
                className={`w-full ${INPUT_CLS}`}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#F8F3FF] mb-1">Category</label>
              <select
                value={eventForm.category}
                onChange={(e) => setEventForm((p) => ({ ...p, category: e.target.value }))}
                className={`w-full ${INPUT_CLS}`}
              >
                {(categories.length > 0 ? categories : [{ id: 1, name: 'Workshop' }, { id: 2, name: 'Hackathon' }]).map((c) => (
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
              className={TEXTAREA_CLS}
            />
          </div>

          <div className="grid sm:grid-cols-3 gap-3 text-sm">
            <div>
              <label className="block text-xs font-semibold text-[#F8F3FF] mb-1">Format</label>
              <select
                value={eventForm.format}
                onChange={(e) => setEventForm((p) => ({ ...p, format: e.target.value as 'Online' | 'Offline' | 'Hybrid' }))}
                className={`w-full ${INPUT_CLS}`}
              >
                <option value="Offline">Offline</option>
                <option value="Online">Online</option>
                <option value="Hybrid">Hybrid</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#F8F3FF] mb-1">Event Date *</label>
              <input
                type="date"
                value={eventForm.eventDate}
                onChange={(e) => setEventForm((p) => ({ ...p, eventDate: e.target.value }))}
                className={`w-full ${INPUT_CLS}`}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#F8F3FF] mb-1">Time *</label>
              <input
                type="text"
                value={eventForm.eventTime}
                onChange={(e) => setEventForm((p) => ({ ...p, eventTime: e.target.value }))}
                className={`w-full ${INPUT_CLS}`}
              />
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-3 text-sm">
            <div>
              <label className="block text-xs font-semibold text-[#F8F3FF] mb-1">Max Capacity</label>
              <input
                type="number"
                min={5}
                max={5000}
                value={eventForm.maxCapacity}
                onChange={(e) => setEventForm((p) => ({ ...p, maxCapacity: Number(e.target.value) }))}
                className={`w-full ${INPUT_CLS}`}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#F8F3FF] mb-1">Registration Deadline *</label>
              <input
                type="date"
                value={eventForm.registrationDeadline}
                onChange={(e) => setEventForm((p) => ({ ...p, registrationDeadline: e.target.value }))}
                className={`w-full ${INPUT_CLS}`}
              />
            </div>
          </div>

          {(eventForm.format === 'Offline' || eventForm.format === 'Hybrid') && (
            <div>
              <label className="block text-xs font-semibold text-[#F8F3FF] mb-1">Physical Venue *</label>
              <input
                type="text"
                placeholder="Seminar Room 204, Engineering Block"
                value={eventForm.venue}
                onChange={(e) => setEventForm((p) => ({ ...p, venue: e.target.value }))}
                className={`w-full ${INPUT_CLS}`}
              />
            </div>
          )}

          {(eventForm.format === 'Online' || eventForm.format === 'Hybrid') && (
            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#F8F3FF] mb-1">Online Meeting Link *</label>
                <input
                  type="url"
                  placeholder="https://meet.example.edu/club-session"
                  value={eventForm.onlineMeetingUrl}
                  onChange={(e) => setEventForm((p) => ({ ...p, onlineMeetingUrl: e.target.value }))}
                  className={`w-full ${INPUT_CLS}`}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#F8F3FF] mb-1">Joining Instructions</label>
                <input
                  type="text"
                  value={eventForm.onlineAccessNotes}
                  onChange={(e) => setEventForm((p) => ({ ...p, onlineAccessNotes: e.target.value }))}
                  className={`w-full ${INPUT_CLS}`}
                />
              </div>
            </div>
          )}

          <div className="flex flex-wrap gap-4 text-xs text-[#CBBCE3]">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={eventForm.volunteerRecruitmentOpen}
                onChange={(e) => setEventForm((p) => ({ ...p, volunteerRecruitmentOpen: e.target.checked }))}
              />
              Recruit club volunteers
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

          <div className="flex flex-wrap gap-2 pt-3 border-t border-[#B69CFF]/15">
            <button
              type="button"
              onClick={() => submitClubEvent('Draft')}
              className="px-4 py-2.5 rounded-xl border border-[#B69CFF]/30 text-xs font-semibold text-[#F8F3FF]"
            >
              Save as Draft
            </button>
            <button
              type="button"
              onClick={() => submitClubEvent('Pending Approval')}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#B69CFF] to-[#FFB477] text-[#21152F] text-xs font-semibold"
            >
              <Send className="w-3.5 h-3.5" /> Submit for College Admin Approval
            </button>
            <button
              type="button"
              disabled={!canPublishDirectly}
              onClick={() => submitClubEvent('Registration Open')}
              title={!canPublishDirectly ? 'Disabled until College Admin grants direct publish permission' : 'Publish directly'}
              className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#FF7867] to-[#FFB477] disabled:opacity-40 text-[#21152F] text-xs font-semibold"
            >
              Publish Directly
            </button>
          </div>
        </div>
      ) : section === 'events' ? (
        <div className="space-y-4">
          {scopedClubEvents.length === 0 ? (
            <div className="rounded-2xl aurora-glass p-10 text-center text-xs text-[#CBBCE3]">
              No events created under {activeClub?.name} yet.
            </div>
          ) : (
            <div className="grid md:grid-cols-2 gap-4">
              {scopedClubEvents.map((ev) => (
                <div key={ev.id} className="rounded-2xl aurora-glass p-5 space-y-3">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[#FF7867] font-semibold">
                      {ev.category} · {ev.format}
                    </span>
                    <span className="px-2.5 py-0.5 rounded-md bg-[#302044] border border-[#B69CFF]/25 font-semibold text-[#B69CFF]">
                      {ev.status}
                    </span>
                  </div>
                  <h3 className="text-base font-bold text-[#F8F3FF]">{ev.title}</h3>
                  <p className="text-xs text-[#CBBCE3]">
                    {ev.eventDate} · {ev.eventTime} · {ev.registeredCount}/{ev.maxCapacity} seats
                  </p>
                  <div className="flex flex-wrap gap-2 pt-2 border-t border-[#B69CFF]/15">
                    {['Draft', 'Changes Requested'].includes(ev.status) && (
                      <button
                        type="button"
                        onClick={() => handleSubmitDraftEvent(ev.id)}
                        className="px-3 py-1.5 rounded-lg bg-gradient-to-r from-[#B69CFF] to-[#FFB477] text-[#21152F] text-xs font-semibold"
                      >
                        Submit for Approval
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setEditingEventId(ev.id);
                        setEventForm({
                          title: ev.title,
                          description: ev.description,
                          category: ev.category,
                          format: ev.format,
                          eventDate: ev.eventDate,
                          endDate: ev.endDate || ev.eventDate,
                          eventTime: ev.eventTime,
                          venue: ev.venue,
                          onlineMeetingUrl: ev.onlineMeetingUrl || '',
                          onlineAccessNotes: ev.onlineAccessNotes || '',
                          registrationDeadline: ev.registrationDeadline,
                          maxCapacity: ev.maxCapacity,
                          eligibility: ev.eligibility || 'college_only',
                          requiresApproval: Boolean(ev.requiresApproval),
                          volunteerRecruitmentOpen: Boolean(ev.volunteerRecruitmentOpen),
                          certificateEnabled: ev.certificateEnabled !== false,
                          instructions: '',
                          contactInfo: '',
                        });
                        navigate('/club/events/create');
                      }}
                      className="p-1.5 rounded-lg border border-[#B69CFF]/25 text-[#CBBCE3] hover:text-[#F8F3FF]"
                      aria-label="Edit club event"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteClubEvent(ev)}
                      className="p-1.5 rounded-lg border border-[#FF7867]/35 text-[#FF7867]"
                      aria-label="Delete club event"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : section === 'announcements' ? (
        <div className="grid lg:grid-cols-2 gap-6">
          <form onSubmit={handlePostAnnouncement} className="rounded-2xl aurora-glass p-6 space-y-3">
            <h2 className="text-base font-bold text-[#F8F3FF] flex items-center gap-2">
              <Megaphone className="w-4 h-4 text-[#FF7867]" /> Post Club Announcement
            </h2>
            <input
              required
              type="text"
              placeholder="Announcement Title *"
              value={annForm.title}
              onChange={(e) => setAnnForm((p) => ({ ...p, title: e.target.value }))}
              className={`w-full ${INPUT_CLS}`}
            />
            <input
              required
              type="text"
              placeholder="Short summary *"
              value={annForm.summary}
              onChange={(e) => setAnnForm((p) => ({ ...p, summary: e.target.value }))}
              className={`w-full ${INPUT_CLS}`}
            />
            <textarea
              required
              rows={4}
              placeholder="Full announcement details..."
              value={annForm.content}
              onChange={(e) => setAnnForm((p) => ({ ...p, content: e.target.value }))}
              className={TEXTAREA_CLS}
            />
            <label className="flex items-center gap-2 text-xs text-[#CBBCE3]">
              <input
                type="checkbox"
                checked={annForm.isPinned}
                onChange={(e) => setAnnForm((p) => ({ ...p, isPinned: e.target.checked }))}
              />
              Pin announcement at top of club feed
            </label>
            <button type="submit" className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-[#FF7867] to-[#FFB477] text-[#21152F] text-xs font-semibold">
              <Plus className="w-4 h-4" /> Publish Club Notice
            </button>
          </form>

          <div className="rounded-2xl aurora-glass p-6 space-y-3">
            <h2 className="text-base font-bold text-[#F8F3FF]">Published Club Notices ({clubAnnouncements.length})</h2>
            {clubAnnouncements.length === 0 ? (
              <p className="text-xs text-[#CBBCE3]">No club announcements posted yet.</p>
            ) : (
              clubAnnouncements.map((a) => (
                <div key={a.id} className="rounded-xl bg-[#21152F]/70 border border-[#B69CFF]/15 p-3.5 text-xs space-y-1">
                  <p className="font-bold text-[#F8F3FF]">{a.title}</p>
                  <p className="text-[#CBBCE3]">{a.summary}</p>
                </div>
              ))
            )}
          </div>
        </div>
      ) : section === 'activities' ? (
        <div className="grid lg:grid-cols-3 gap-6">
          <form onSubmit={handleCreateClubActivity} className="rounded-2xl aurora-glass p-5 space-y-3">
            <h2 className="text-base font-bold text-[#F8F3FF] flex items-center gap-2">
              <Plus className="w-4 h-4 text-[#FF7867]" /> Schedule Club Activity
            </h2>
            <input
              required
              type="text"
              placeholder="Activity / Session Title *"
              value={activityForm.title}
              onChange={(e) => setActivityForm((p) => ({ ...p, title: e.target.value }))}
              className={`w-full ${INPUT_CLS}`}
            />
            <select
              value={activityForm.activityType}
              onChange={(e) => setActivityForm((p) => ({ ...p, activityType: e.target.value }))}
              className={`w-full ${INPUT_CLS}`}
            >
              <option value="Meeting">Meeting</option>
              <option value="Workshop">Workshop</option>
              <option value="Practice">Practice</option>
              <option value="Project Session">Project Session</option>
              <option value="Drive">Drive</option>
            </select>
            <input
              required
              type="date"
              value={activityForm.activityDate}
              onChange={(e) => setActivityForm((p) => ({ ...p, activityDate: e.target.value }))}
              className={`w-full ${INPUT_CLS}`}
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                placeholder="Start Time"
                value={activityForm.startTime}
                onChange={(e) => setActivityForm((p) => ({ ...p, startTime: e.target.value }))}
                className={INPUT_CLS}
              />
              <input
                type="text"
                placeholder="End Time"
                value={activityForm.endTime}
                onChange={(e) => setActivityForm((p) => ({ ...p, endTime: e.target.value }))}
                className={INPUT_CLS}
              />
            </div>
            <input
              type="text"
              placeholder="Venue / Room / Link"
              value={activityForm.venue}
              onChange={(e) => setActivityForm((p) => ({ ...p, venue: e.target.value }))}
              className={`w-full ${INPUT_CLS}`}
            />
            <textarea
              rows={2}
              placeholder="Session agenda or notes..."
              value={activityForm.description}
              onChange={(e) => setActivityForm((p) => ({ ...p, description: e.target.value }))}
              className={TEXTAREA_CLS}
            />
            <button type="submit" className="w-full h-10 rounded-xl bg-gradient-to-r from-[#FF7867] to-[#FFB477] text-[#21152F] text-xs font-semibold">
              Publish Activity
            </button>
          </form>

          <div className="lg:col-span-2 rounded-2xl aurora-glass p-5 space-y-3">
            <h2 className="text-base font-bold text-[#F8F3FF]">Club Activities & Sessions ({clubActivitiesList.length})</h2>
            {clubActivitiesList.length === 0 ? (
              <p className="text-xs text-[#CBBCE3]">No activities scheduled yet for {activeClub?.name || 'this club'}.</p>
            ) : (
              <div className="space-y-3">
                {clubActivitiesList.map((act) => (
                  <div key={act.id} className="rounded-xl bg-[#21152F]/70 border border-[#B69CFF]/15 p-4 text-xs flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <span className="text-[#FFB477] font-semibold">{act.activityType} · {act.activityDate}</span>
                      <p className="text-sm font-bold text-[#F8F3FF] mt-0.5">{act.title}</p>
                      <p className="text-[#CBBCE3]">
                        {act.startTime}{act.endTime ? ` – ${act.endTime}` : ''} · {act.venue || 'Campus'} · {act.presentCount || 0} present
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={act.status}
                        onChange={(e) => handleUpdateActivityStatus(act.id, e.target.value)}
                        className="h-8 px-2 rounded-lg border border-[#B69CFF]/25 bg-[#302044] text-xs text-[#F8F3FF]"
                      >
                        <option value="Scheduled">Scheduled</option>
                        <option value="Ongoing">Ongoing</option>
                        <option value="Completed">Completed</option>
                        <option value="Cancelled">Cancelled</option>
                      </select>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedActivityId(act.id);
                          navigate('/club/attendance');
                        }}
                        className="px-3 py-1.5 rounded-lg bg-gradient-to-r from-[#B69CFF] to-[#FFB477] text-[#21152F] font-semibold"
                      >
                        Take Attendance
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : section === 'attendance' ? (
        <div className="rounded-2xl aurora-glass p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-[#F8F3FF] flex items-center gap-2">
                <ClipboardCheck className="w-4 h-4 text-[#B69CFF]" /> Club Activity Attendance Verification
              </h2>
              <p className="text-xs text-[#CBBCE3]">
                Mark member attendance for scheduled sessions. Coordinators cannot verify their own attendance.
              </p>
            </div>
            <select
              value={selectedActivityId}
              onChange={(e) => setSelectedActivityId(Number(e.target.value))}
              className="h-9 px-3 rounded-xl border border-[#B69CFF]/25 bg-[#21152F]/80 text-xs text-[#F8F3FF]"
            >
              <option value={0}>Select club activity...</option>
              {clubActivitiesList.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.title} ({a.activityDate})
                </option>
              ))}
            </select>
          </div>
          {activityRoster.length === 0 ? (
            <p className="text-xs text-[#CBBCE3]">
              {selectedActivityId ? 'No active club members found for this club.' : 'Create or select a club activity above to mark member attendance.'}
            </p>
          ) : (
            <div className="divide-y divide-[#B69CFF]/15 text-xs">
              {activityRoster.map((r) => {
                const isSelf = r.userId === profile?.id;
                return (
                  <div key={r.userId} className="py-3 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="font-bold text-[#F8F3FF]">
                        {r.fullName} <span className="font-normal text-[#CBBCE3]">({r.email})</span>
                      </p>
                      <p className="text-[#CBBCE3] capitalize">
                        Role: {r.memberRole} · Current: <strong className="text-[#B69CFF]">{r.attendanceStatus}</strong>
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {(['present', 'absent', 'excused'] as const).map((st) => (
                        <button
                          key={st}
                          type="button"
                          disabled={isSelf}
                          title={isSelf ? 'Coordinators cannot self-verify club attendance' : `Mark ${st}`}
                          onClick={() => handleMarkActivityAttendance(r.userId, st)}
                          className={`px-3 py-1 rounded-lg font-semibold capitalize border disabled:opacity-40 ${
                            r.attendanceStatus === st
                              ? 'bg-[#B69CFF]/25 border-[#B69CFF]/50 text-[#F8F3FF]'
                              : 'border-[#B69CFF]/20 text-[#CBBCE3] hover:text-[#F8F3FF]'
                          }`}
                        >
                          {st}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : section === 'volunteers' ? (
        <div className="space-y-5">
          <div className="rounded-2xl aurora-glass p-5 space-y-3">
            <h2 className="text-base font-bold text-[#F8F3FF] flex items-center gap-2">
              <HandHeart className="w-4 h-4 text-[#FF7867]" /> Club Volunteer Applications ({volApps.length})
            </h2>
            {volApps.length === 0 ? (
              <p className="text-xs text-[#CBBCE3]">No volunteer applications for your club events.</p>
            ) : (
              volApps.map((app) => {
                const reviewable = ['applied', 'pending', 'under_review', 'shortlisted'].includes(app.status);
                return (
                  <div key={app.id} className="rounded-xl bg-[#21152F]/70 border border-[#B69CFF]/15 p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div>
                      <p className="font-bold text-[#F8F3FF]">{app.studentName}</p>
                      <p className="text-[#CBBCE3]">
                        {app.eventTitle} · {app.availability || 'Flexible'}
                        {app.preferredTeam ? ` · Pref: ${app.preferredTeam}` : ''}
                      </p>
                      {app.motivation && <p className="text-[#CBBCE3] mt-0.5">"{app.motivation}"</p>}
                    </div>
                    {reviewable ? (
                      <div className="flex flex-wrap items-center gap-2">
                        {volTeams.length > 0 && (
                          <select
                            value={selectedTeamForApp[app.id] || 0}
                            onChange={(e) => setSelectedTeamForApp((p) => ({ ...p, [app.id]: Number(e.target.value) }))}
                            className="h-8 px-2 rounded-lg border border-[#B69CFF]/25 bg-[#302044] text-xs text-[#F8F3FF]"
                          >
                            <option value={0}>Optional team...</option>
                            {volTeams.map((t) => (
                              <option key={t.id} value={t.id}>
                                {t.name}
                              </option>
                            ))}
                          </select>
                        )}
                        <button
                          type="button"
                          onClick={() => handleVolunteerAppReview(app.id, 'under_review')}
                          className="px-2.5 py-1 rounded-lg border border-[#B69CFF]/30 text-[#B69CFF] font-semibold"
                        >
                          Under Review
                        </button>
                        <button
                          type="button"
                          onClick={() => handleVolunteerAppReview(app.id, 'shortlisted')}
                          className="px-2.5 py-1 rounded-lg bg-[#FFB477]/20 border border-[#FFB477]/35 text-[#FFB477] font-semibold"
                        >
                          Shortlist
                        </button>
                        <button
                          type="button"
                          onClick={() => handleVolunteerAppReview(app.id, 'selected')}
                          className="px-3 py-1 rounded-lg bg-emerald-500/20 border border-emerald-400/35 text-emerald-300 font-semibold"
                        >
                          Select
                        </button>
                        <button
                          type="button"
                          onClick={() => handleVolunteerAppReview(app.id, 'rejected')}
                          className="px-2.5 py-1 rounded-lg bg-[#FF7867]/20 border border-[#FF7867]/35 text-[#FF7867] font-semibold"
                        >
                          Reject
                        </button>
                      </div>
                    ) : (
                      <span className="capitalize font-semibold text-[#B69CFF]">{app.status.replace('_', ' ')}</span>
                    )}
                  </div>
                );
              })
            )}
          </div>

          <div className="grid lg:grid-cols-2 gap-5">
            <form onSubmit={handleCreateClubTeam} className="rounded-2xl aurora-glass p-5 space-y-3">
              <h3 className="text-sm font-bold text-[#F8F3FF]">Create Club Volunteer Team</h3>
              <input
                required
                type="text"
                placeholder="Team Name (e.g., Robotics Expo Logistics)"
                value={newTeamForm.name}
                onChange={(e) => setNewTeamForm((p) => ({ ...p, name: e.target.value }))}
                className={`w-full text-xs ${INPUT_CLS}`}
              />
              <input
                type="text"
                placeholder="Location / Zone"
                value={newTeamForm.locationArea}
                onChange={(e) => setNewTeamForm((p) => ({ ...p, locationArea: e.target.value }))}
                className={`w-full text-xs ${INPUT_CLS}`}
              />
              <button type="submit" className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#FF7867] to-[#FFB477] text-[#21152F] text-xs font-semibold">
                Create Volunteer Team
              </button>
            </form>

            <form onSubmit={handleAssignClubLeader} className="rounded-2xl aurora-glass p-5 space-y-3">
              <h3 className="text-sm font-bold text-[#F8F3FF]">Promote Volunteer Team Leader</h3>
              <select
                required
                value={leaderAssignForm.teamId || ''}
                onChange={(e) => setLeaderAssignForm((p) => ({ ...p, teamId: Number(e.target.value) }))}
                className={`w-full text-xs ${INPUT_CLS}`}
              >
                <option value="">Select volunteer team...</option>
                {volTeams.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
              <select
                required
                value={leaderAssignForm.userId || ''}
                onChange={(e) => setLeaderAssignForm((p) => ({ ...p, userId: Number(e.target.value) }))}
                className={`w-full text-xs ${INPUT_CLS}`}
              >
                <option value="">Select active club member or volunteer...</option>
                {activeMembers.map((m) => (
                  <option key={m.userId} value={m.userId}>
                    {m.userName} ({m.userEmail})
                  </option>
                ))}
              </select>
              <input
                type="text"
                placeholder="Leader Title"
                value={leaderAssignForm.title}
                onChange={(e) => setLeaderAssignForm((p) => ({ ...p, title: e.target.value }))}
                className={`w-full text-xs ${INPUT_CLS}`}
              />
              <button type="submit" className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#B69CFF] to-[#FFB477] text-[#21152F] text-xs font-semibold">
                Assign Volunteer Leader
              </button>
            </form>
          </div>

          <div className="rounded-2xl aurora-glass p-5 space-y-3">
            <h3 className="text-sm font-bold text-[#F8F3FF]">Assigned Club Volunteers ({volAssignments.length})</h3>
            {volAssignments.length === 0 ? (
              <p className="text-xs text-[#CBBCE3]">Selected volunteers for club events appear here.</p>
            ) : (
              volAssignments.map((a) => (
                <div key={a.id} className="rounded-xl bg-[#21152F]/70 border border-[#B69CFF]/15 p-3 text-xs flex justify-between">
                  <div>
                    <span className="font-bold text-[#F8F3FF]">{a.studentName}</span>
                    <span className="ml-2 text-[#B69CFF]">· {a.assignedRole}</span>
                    <span className="ml-2 text-[#CBBCE3]">({a.eventTitle})</span>
                  </div>
                  <span className="text-emerald-300 font-semibold">
                    {a.attendance ? `${a.attendance.hoursLogged}h verified` : 'Active'}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      ) : (
        /* records OR reports */
        <div className="rounded-2xl aurora-glass p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-bold text-[#F8F3FF] flex items-center gap-2">
              <FileCheck2 className="w-4 h-4 text-[#B69CFF]" />
              {section === 'reports' ? 'Club Reports & CSV Export' : 'Club Participation Records'}
            </h2>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={selectedEventId}
                onChange={(e) => setSelectedEventId(Number(e.target.value))}
                className="h-9 px-3 rounded-xl border border-[#B69CFF]/25 bg-[#21152F]/80 text-xs text-[#F8F3FF]"
              >
                <option value={0}>Select club event...</option>
                {scopedClubEvents.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.title} ({e.eventDate})
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={handleExportClubCsv}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-gradient-to-r from-[#B69CFF] to-[#FFB477] text-[#21152F] text-xs font-semibold"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" /> Export Registrations CSV
              </button>
            </div>
          </div>

          {eventRegs.length === 0 ? (
            <p className="text-xs text-[#CBBCE3]">
              {selectedEventId ? 'No registrations recorded for this club event yet.' : 'Select a club event above to inspect attendance and export CSV records.'}
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#B69CFF]/15 text-[#CBBCE3]">
                  <tr>
                    <th className="py-2 pr-3">Participant</th>
                    <th className="py-2 pr-3">Department</th>
                    <th className="py-2 pr-3">Ticket</th>
                    <th className="py-2 pr-3">Status</th>
                    <th className="py-2">Attendance</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#B69CFF]/15">
                  {eventRegs.map((r) => (
                    <tr key={r.id}>
                      <td className="py-2.5 pr-3 font-semibold text-[#F8F3FF]">{r.studentName}</td>
                      <td className="py-2.5 pr-3 text-[#CBBCE3]">{r.department || '—'}</td>
                      <td className="py-2.5 pr-3 font-mono text-[#CBBCE3]">{r.ticketCode}</td>
                      <td className="py-2.5 pr-3 capitalize text-[#CBBCE3]">{r.status}</td>
                      <td className="py-2.5 capitalize font-semibold text-[#B69CFF]">{r.attendanceStatus}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
