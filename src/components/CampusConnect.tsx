import { useCallback, useEffect, useState } from 'react';
import {
  Bookmark,
  Building2,
  Calendar,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileEdit,
  MapPin,
  Plus,
  QrCode,
  Search,
  Star,
  Trophy,
  Video,
  X,
} from 'lucide-react';
import type { CampusAnnouncement, CampusClub, CampusEvent, CollegeItem, EventProposalItem } from '../types';
import { authFetch, optionalAuthFetch } from '../lib/firebase';
import { useAuth } from '../context/AuthContext';
import { useDemo } from '../context/DemoContext';
import { DEMO_ANNOUNCEMENTS, DEMO_CLUBS, DEMO_COLLEGES, DEMO_EVENTS } from '../data/demoSampleData';

export type CampusConnectTab =
  | 'events'
  | 'registered'
  | 'competitions'
  | 'clubs'
  | 'join-club'
  | 'announcements'
  | 'saved'
  | 'proposals';

const CLUB_CATEGORIES = [
  'All',
  'Technical Clubs',
  'Coding Clubs',
  'AI/ML Communities',
  'Robotics Clubs',
  'Cultural Clubs',
  'Sports Clubs',
  'Entrepreneurship Clubs',
  'Design Communities',
];

const ANNOUNCEMENT_CATEGORIES = [
  'All',
  'College Notices',
  'Competitions',
  'Internship Opportunities',
  'Workshops',
  'Scholarships',
  'Important Updates',
];

export function CampusConnect({ initialTab = 'events' }: { initialTab?: CampusConnectTab }) {
  const { profile, toast, confirm } = useAuth();
  const { isDemoMode } = useDemo();

  const [activeTab, setActiveTab] = useState<CampusConnectTab>(initialTab);
  const [search, setSearch] = useState('');
  const [eventCat, setEventCat] = useState('All');
  const [eventFormat, setEventFormat] = useState('All');
  const [collegeFilter, setCollegeFilter] = useState<number>(0);
  const [eventSort, setEventSort] = useState<'date_asc' | 'date_desc'>('date_asc');
  const [clubCat, setClubCat] = useState('All');
  const [annCat, setAnnCat] = useState('All');
  const [onlyBookmarkedEvents, setOnlyBookmarkedEvents] = useState(false);

  const [categories, setCategories] = useState<string[]>(['All']);
  const [colleges, setColleges] = useState<CollegeItem[]>([]);
  const [eventsList, setEventsList] = useState<CampusEvent[]>([]);
  const [clubsList, setClubsList] = useState<CampusClub[]>([]);
  const [announcementsList, setAnnouncementsList] = useState<CampusAnnouncement[]>([]);
  const [proposalsList, setProposalsList] = useState<EventProposalItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [selectedEvent, setSelectedEvent] = useState<CampusEvent | null>(null);
  const [eventQrPass, setEventQrPass] = useState<{ ticketCode?: string; qrDataUrl?: string } | null>(null);
  const [checkInInput, setCheckInInput] = useState('');
  const [feedbackRating, setFeedbackRating] = useState(5);
  const [feedbackComment, setFeedbackComment] = useState('');

  const [selectedClub, setSelectedClub] = useState<CampusClub | null>(null);
  const [clubJoinMsg, setClubJoinMsg] = useState('');
  const [selectedAnn, setSelectedAnn] = useState<CampusAnnouncement | null>(null);

  const [proposalForm, setProposalForm] = useState({
    collegeId: 0,
    clubId: 0,
    title: '',
    category: 'Workshop',
    format: 'Offline' as 'Online' | 'Offline' | 'Hybrid',
    proposedDate: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10),
    venue: '',
    expectedCapacity: 100,
    description: '',
    objectives: '',
  });
  const [submittingProposal, setSubmittingProposal] = useState(false);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    if (profile?.collegeId && !proposalForm.collegeId) {
      setProposalForm((p) => ({ ...p, collegeId: profile.collegeId || 0 }));
    }
  }, [profile?.collegeId, proposalForm.collegeId]);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      if (isDemoMode) {
        setCategories(['All', 'Hackathon', 'Workshop', 'Seminar', 'Technical Competition']);
        setColleges(DEMO_COLLEGES);
        setEventsList(
          DEMO_EVENTS.filter((e) => (eventCat === 'All' ? true : e.category === eventCat))
            .filter((e) => (eventFormat === 'All' ? true : e.format === eventFormat))
            .filter((e) => (collegeFilter > 0 ? e.collegeId === collegeFilter : true))
            .filter((e) =>
              search.trim()
                ? `${e.title} ${e.description} ${e.collegeName || ''}`.toLowerCase().includes(search.toLowerCase())
                : true,
            ),
        );
        setClubsList(DEMO_CLUBS);
        setAnnouncementsList(DEMO_ANNOUNCEMENTS);
        setProposalsList([]);
        return;
      }

      const [catRes, colRes, evRes, clRes, anRes, propRes] = await Promise.all([
        fetch('/api/categories'),
        fetch('/api/colleges'),
        optionalAuthFetch(
          `/api/events?search=${encodeURIComponent(search)}&category=${encodeURIComponent(eventCat)}&format=${encodeURIComponent(eventFormat)}&collegeId=${collegeFilter}&sort=${eventSort}`,
        ),
        optionalAuthFetch(`/api/clubs?search=${encodeURIComponent(search)}&category=${encodeURIComponent(clubCat)}&collegeId=${collegeFilter}`),
        optionalAuthFetch(
          `/api/announcements?search=${encodeURIComponent(search)}&category=${encodeURIComponent(annCat)}&collegeId=${collegeFilter}`,
        ),
        optionalAuthFetch('/api/student/proposals'),
      ]);

      if (catRes.ok) {
        const d = await catRes.json();
        setCategories(['All', ...(d.categories || []).map((c: { name: string }) => c.name)]);
      }
      if (colRes.ok) {
        const d = await colRes.json();
        setColleges(d.colleges || []);
      }
      if (evRes.ok) {
        const d = await evRes.json();
        setEventsList(d.events || []);
      }
      if (clRes.ok) {
        const d = await clRes.json();
        setClubsList(d.clubs || []);
      }
      if (anRes.ok) {
        const d = await anRes.json();
        setAnnouncementsList(d.announcements || []);
      }
      if (propRes.ok) {
        const d = await propRes.json();
        setProposalsList(d.proposals || []);
      }
    } catch {
      toast('Failed to load CampusConnect feed.', 'error');
    } finally {
      setLoading(false);
    }
  }, [isDemoMode, search, eventCat, eventFormat, collegeFilter, eventSort, clubCat, annCat, toast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const openEventModal = async (ev: CampusEvent) => {
    setSelectedEvent(ev);
    setEventQrPass(null);
    setCheckInInput('');
    if (!isDemoMode && ev.isRegistered) {
      try {
        const res = await authFetch(`/api/events/${ev.id}/qr-checkin`);
        if (res.ok) setEventQrPass(await res.json());
      } catch {
        // Ignore if user isn't approved yet
      }
    }
  };

  const handleRegisterToggle = async (ev: CampusEvent) => {
    if (isDemoMode) {
      toast('Demo Mode is read-only. Switch to Live Mode to register for real events.', 'info');
      return;
    }
    setBusyId(`ev-${ev.id}`);
    try {
      if (ev.isRegistered) {
        const ok = await confirm({
          title: 'Cancel event registration?',
          message: `You will release your seat for "${ev.title}".`,
          confirmLabel: 'Cancel Registration',
          destructive: true,
        });
        if (!ok) return;
        const res = await authFetch(`/api/events/${ev.id}/register`, { method: 'DELETE' });
        if (!res.ok) throw new Error('Could not cancel registration');
        toast('Registration cancelled.', 'info');
        setSelectedEvent(null);
      } else {
        const res = await authFetch(`/api/events/${ev.id}/register`, { method: 'POST', body: JSON.stringify({}) });
        const body = await res.json();
        if (!res.ok) throw new Error(body.error || 'Registration failed');
        toast(
          body.registration?.status === 'pending_approval'
            ? 'Registration submitted for organizer approval!'
            : `Registered for ${ev.title}!`,
          'success',
        );
      }
      await loadData();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Action failed', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleSelfCheckIn = async (ev: CampusEvent) => {
    if (isDemoMode) {
      toast('Demo attendance check-in previewed.', 'success');
      return;
    }
    if (!checkInInput.trim()) return;
    const res = await authFetch(`/api/events/${ev.id}/checkin`, {
      method: 'POST',
      body: JSON.stringify({ checkInCode: checkInInput.trim() }),
    });
    const d = await res.json();
    if (!res.ok) {
      toast(d.error || 'Invalid event QR code', 'error');
      return;
    }
    toast('Attendance recorded via QR check-in!', 'success');
    setCheckInInput('');
    await loadData();
    setSelectedEvent((prev) => (prev ? { ...prev, attendanceStatus: 'present' } : null));
  };

  const handleOnlineJoinAttendance = async (ev: CampusEvent) => {
    if (!isDemoMode) {
      await authFetch(`/api/events/${ev.id}/checkin`, {
        method: 'POST',
        body: JSON.stringify({ checkInMethod: 'online_join' }),
      }).catch(() => {});
      await loadData();
    }
    toast('Online session attendance recorded.', 'success');
  };

  const handleSubmitFeedback = async (ev: CampusEvent) => {
    if (isDemoMode) {
      toast('Demo feedback previewed.', 'success');
      return;
    }
    const res = await authFetch(`/api/events/${ev.id}/feedback`, {
      method: 'POST',
      body: JSON.stringify({ rating: feedbackRating, comment: feedbackComment, wouldRecommend: true }),
    });
    const d = await res.json();
    if (!res.ok) {
      toast(d.error || 'Feedback failed', 'error');
      return;
    }
    toast('Thank you for your event feedback!', 'success');
    setFeedbackComment('');
    await loadData();
  };

  const handleBookmarkToggle = async (targetType: 'event' | 'announcement', targetId: number) => {
    if (isDemoMode) {
      toast('Bookmarks save to your personal account in Live Mode.', 'info');
      return;
    }
    try {
      const res = await authFetch('/api/bookmarks/toggle', {
        method: 'POST',
        body: JSON.stringify({ targetType, targetId }),
      });
      if (!res.ok) throw new Error('Failed to update bookmark');
      const data = await res.json();
      toast(data.bookmarked ? 'Saved to bookmarks.' : 'Removed from bookmarks.', 'info');
      await loadData();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Bookmark update failed', 'error');
    }
  };

  const handleClubMembership = async (club: CampusClub) => {
    if (isDemoMode) {
      toast('Demo Mode is read-only.', 'info');
      return;
    }
    setBusyId(`club-${club.id}`);
    try {
      if (club.membershipStatus) {
        const ok = await confirm({
          title: `Leave ${club.name}?`,
          message: 'You can request to rejoin this community anytime.',
          confirmLabel: 'Leave Club',
          destructive: true,
        });
        if (!ok) return;
        const res = await authFetch(`/api/clubs/${club.id}/leave`, { method: 'DELETE' });
        if (!res.ok) throw new Error('Failed to leave club');
        toast(`Left ${club.name}.`, 'info');
      } else {
        const res = await authFetch(`/api/clubs/${club.id}/join`, {
          method: 'POST',
          body: JSON.stringify({ joinMessage: clubJoinMsg }),
        });
        if (!res.ok) throw new Error('Failed to submit club request');
        toast(`Membership request sent to ${club.name} coordinator!`, 'success');
        setClubJoinMsg('');
      }
      await loadData();
      setSelectedClub(null);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Club update failed', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleCoordinatorMemberDecision = async (clubId: number, memberId: number, status: 'active' | 'rejected') => {
    const res = await authFetch(`/api/clubs/${clubId}/members/${memberId}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    if (res.ok) {
      toast(`Club member ${status === 'active' ? 'approved' : 'declined'}.`, 'success');
      await loadData();
      setSelectedClub(null);
    }
  };

  const handleSubmitProposal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isDemoMode) {
      toast('Demo Mode is read-only. Submit proposals in Live Mode.', 'info');
      return;
    }
    setSubmittingProposal(true);
    try {
      const res = await authFetch('/api/student/proposals', {
        method: 'POST',
        body: JSON.stringify(proposalForm),
      });
      const data = await res.json();
      if (!res.ok) {
        toast(data.error || 'Failed to submit event proposal', 'error');
        return;
      }
      toast('Event proposal submitted to College Admin for review!', 'success');
      setProposalForm((p) => ({
        ...p,
        title: '',
        venue: '',
        description: '',
        objectives: '',
      }));
      await loadData();
    } catch {
      toast('Failed to submit event proposal.', 'error');
    } finally {
      setSubmittingProposal(false);
    }
  };

  const competitionEvents = eventsList.filter((e) => {
    const text = `${e.category} ${e.title}`.toLowerCase();
    return text.includes('hackathon') || text.includes('competition') || text.includes('contest') || text.includes('challenge');
  });

  const savedEvents = eventsList.filter((e) => e.isBookmarked);
  const savedAnnouncements = announcementsList.filter((a) => a.isBookmarked);

  const displayedEvents =
    activeTab === 'registered'
      ? eventsList.filter((e) => e.isRegistered)
      : activeTab === 'competitions'
        ? competitionEvents
        : activeTab === 'saved'
          ? savedEvents
          : onlyBookmarkedEvents
            ? savedEvents
            : eventsList;

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#FF7867]">Multi-College Hub</p>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#F8F3FF] mt-1">
            {activeTab === 'competitions'
              ? 'Competitions & Hackathons'
              : activeTab === 'registered'
                ? 'My Event Registrations'
                : activeTab === 'join-club'
                  ? 'Join a Campus Club'
                  : activeTab === 'clubs'
                    ? 'Clubs & Communities'
                    : activeTab === 'saved'
                      ? 'Saved Items'
                      : activeTab === 'proposals'
                        ? 'Student Event Proposals'
                        : 'CampusConnect'}
          </h1>
          <p className="text-sm text-[#CBBCE3] mt-1">
            Discover verified college events, online & offline sessions, clubs, and institutional notices.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            aria-label="Filter by College"
            value={collegeFilter}
            onChange={(e) => setCollegeFilter(Number(e.target.value))}
            className="h-11 px-3 rounded-xl bg-[#21152F]/75 border border-[#B69CFF]/25 text-xs font-medium text-[#F8F3FF]"
          >
            <option value={0}>All Verified Colleges</option>
            {colleges.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>

          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-[#CBBCE3] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search events, clubs, venues..."
              className="w-full h-11 pl-10 pr-4 rounded-xl bg-[#21152F]/75 border border-[#B69CFF]/25 text-sm text-[#F8F3FF] placeholder:text-[#9D8CB8] focus:outline-none focus:border-[#B69CFF]"
            />
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-1.5 p-1 aurora-glass rounded-xl w-full overflow-x-auto">
        {[
          { id: 'events' as CampusConnectTab, label: 'Explore Events' },
          { id: 'registered' as CampusConnectTab, label: 'My Registrations' },
          { id: 'competitions' as CampusConnectTab, label: 'Competitions' },
          { id: 'clubs' as CampusConnectTab, label: 'Clubs' },
          { id: 'join-club' as CampusConnectTab, label: 'Join a Club' },
          { id: 'announcements' as CampusConnectTab, label: 'Notices' },
          { id: 'proposals' as CampusConnectTab, label: 'Event Proposals' },
          { id: 'saved' as CampusConnectTab, label: 'Saved Items' },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`px-3.5 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 min-h-[38px] ${
              activeTab === tab.id
                ? 'bg-gradient-to-r from-[#FF7867] to-[#FFB477] text-[#21152F]'
                : 'text-[#CBBCE3] hover:text-[#F8F3FF]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* EVENTS, REGISTERED, COMPETITIONS */}
      {(activeTab === 'events' || activeTab === 'registered' || activeTab === 'competitions') && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Filter event category"
                value={eventCat}
                onChange={(e) => setEventCat(e.target.value)}
                className="h-9 px-3 rounded-lg bg-[#21152F]/75 border border-[#B69CFF]/25 text-xs font-medium text-[#F8F3FF]"
              >
                {categories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat === 'All' ? 'All Categories' : cat}
                  </option>
                ))}
              </select>

              {(['All', 'Online', 'Offline', 'Hybrid'] as const).map((fmt) => (
                <button
                  key={fmt}
                  type="button"
                  onClick={() => setEventFormat(fmt)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                    eventFormat === fmt
                      ? 'bg-[#B69CFF]/20 border-[#B69CFF]/45 text-[#F8F3FF]'
                      : 'bg-[#21152F]/60 border-[#B69CFF]/15 text-[#CBBCE3] hover:text-[#F8F3FF]'
                  }`}
                >
                  {fmt === 'All' ? 'All Formats' : fmt}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              {activeTab === 'events' && (
                <button
                  type="button"
                  onClick={() => setOnlyBookmarkedEvents((v) => !v)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                    onlyBookmarkedEvents
                      ? 'bg-[#B69CFF]/20 border-[#B69CFF]/45 text-[#F8F3FF]'
                      : 'bg-[#21152F]/60 border-[#B69CFF]/15 text-[#CBBCE3]'
                  }`}
                >
                  <Bookmark className="w-3.5 h-3.5" />
                  <span>Saved</span>
                </button>
              )}
              <select
                aria-label="Sort events by date"
                value={eventSort}
                onChange={(e) => setEventSort(e.target.value as 'date_asc' | 'date_desc')}
                className="h-9 px-3 rounded-lg bg-[#21152F]/75 border border-[#B69CFF]/25 text-xs font-medium text-[#F8F3FF]"
              >
                <option value="date_asc">Soonest First</option>
                <option value="date_desc">Latest First</option>
              </select>
            </div>
          </div>

          {loading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-80 rounded-2xl aurora-glass animate-pulse" />
              ))}
            </div>
          ) : displayedEvents.length === 0 ? (
            <div className="rounded-2xl aurora-glass p-12 text-center">
              <Calendar className="w-9 h-9 text-[#B69CFF]/60 mx-auto" />
              <p className="mt-3 text-base font-bold text-[#F8F3FF]">
                {activeTab === 'registered'
                  ? 'You have not registered for any events yet'
                  : 'No published events match your filters'}
              </p>
              <p className="text-xs text-[#CBBCE3] mt-1 max-w-md mx-auto">
                {activeTab === 'registered'
                  ? 'Explore upcoming hackathons, workshops, and seminars in Discover Events.'
                  : 'Events published by verified colleges and organizers appear here automatically.'}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {displayedEvents.map((ev) => (
                <article
                  key={ev.id}
                  className="rounded-2xl aurora-glass overflow-hidden flex flex-col justify-between hover:border-[#B69CFF]/45 transition-colors"
                >
                  <div>
                    <div className="aspect-[16/10] bg-[#49264D]/60 relative overflow-hidden">
                      {ev.imageUrl ? (
                        <img
                          src={ev.imageUrl}
                          alt={ev.title}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-[#B69CFF]">
                          <Calendar className="w-8 h-8" />
                        </div>
                      )}
                      <button
                        type="button"
                        aria-label={ev.isBookmarked ? 'Remove from saved events' : 'Save event'}
                        onClick={() => handleBookmarkToggle('event', ev.id)}
                        className="absolute top-3 right-3 p-2 rounded-xl bg-[#21152F]/80 backdrop-blur-md border border-[#B69CFF]/30 text-[#F8F3FF] hover:text-[#FF7867]"
                      >
                        <Bookmark className={`w-4 h-4 ${ev.isBookmarked ? 'fill-[#FF7867] text-[#FF7867]' : ''}`} />
                      </button>
                    </div>

                    <div className="p-5">
                      <div className="text-xs text-[#CBBCE3] flex items-center gap-2 flex-wrap">
                        <span className="font-semibold text-[#FF7867]">{ev.category}</span>
                        <span>·</span>
                        <span>{ev.format}</span>
                        <span>·</span>
                        <span className="font-mono tabular-nums">{ev.eventDate}</span>
                      </div>
                      <h3 className="text-base font-bold text-[#F8F3FF] mt-1.5">{ev.title}</h3>
                      <p className="text-xs text-[#CBBCE3] mt-1.5 line-clamp-2 leading-relaxed">{ev.description}</p>

                      <div className="mt-4 space-y-1.5 text-xs text-[#CBBCE3]">
                        <div className="flex items-center gap-2">
                          <Building2 className="w-3.5 h-3.5 text-[#B69CFF] shrink-0" />
                          <span className="truncate">{ev.collegeName || ev.organizer}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <MapPin className="w-3.5 h-3.5 text-[#FF7867] shrink-0" />
                          <span className="truncate">{ev.venue}</span>
                        </div>
                        <div className="flex items-center gap-2 font-mono tabular-nums">
                          <Clock className="w-3.5 h-3.5 text-[#FFB477] shrink-0" />
                          <span>
                            {ev.registeredCount}/{ev.maxCapacity} seats · {ev.status}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="px-5 pb-5 pt-3 border-t border-[#B69CFF]/15 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => openEventModal(ev)}
                      className="px-3.5 py-2 rounded-xl border border-[#B69CFF]/25 bg-[#21152F]/70 text-xs font-semibold text-[#F8F3FF] hover:border-[#B69CFF]/50 whitespace-nowrap min-h-[38px]"
                    >
                      Details & Check-In
                    </button>
                    <button
                      type="button"
                      disabled={busyId === `ev-${ev.id}`}
                      onClick={() => handleRegisterToggle(ev)}
                      className={`px-4 py-2 rounded-xl text-xs font-semibold transition-all whitespace-nowrap min-h-[38px] flex items-center gap-1.5 ${
                        ev.isRegistered
                          ? 'bg-emerald-500/15 border border-emerald-400/35 text-emerald-300'
                          : 'bg-gradient-to-r from-[#FF7867] to-[#FFB477] text-[#21152F]'
                      }`}
                    >
                      {ev.isRegistered ? (
                        <>
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>{ev.registrationStatus === 'pending_approval' ? 'Pending' : 'Registered'}</span>
                        </>
                      ) : (
                        <span>Register</span>
                      )}
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      )}

      {/* CLUBS & COMMUNITIES */}
      {(activeTab === 'clubs' || activeTab === 'join-club') && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {CLUB_CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setClubCat(cat)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                    clubCat === cat
                      ? 'bg-[#B69CFF]/20 border-[#B69CFF]/45 text-[#F8F3FF]'
                      : 'bg-[#21152F]/60 border-[#B69CFF]/15 text-[#CBBCE3]'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
            <input
              type="text"
              value={clubJoinMsg}
              onChange={(e) => setClubJoinMsg(e.target.value)}
              placeholder="Optional note for club join request..."
              className="h-9 px-3 rounded-lg bg-[#21152F]/75 border border-[#B69CFF]/25 text-xs text-[#F8F3FF] placeholder:text-[#9D8CB8] w-full sm:w-72"
            />
          </div>

          {clubsList.length === 0 ? (
            <div className="rounded-2xl aurora-glass p-10 text-center text-sm text-[#CBBCE3]">
              No clubs published yet. Verified College Admins and Club Coordinators can create campus clubs.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {clubsList.map((club) => (
                <div key={club.id} className="rounded-2xl aurora-glass p-5 flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between text-xs text-[#CBBCE3]">
                      <span className="font-semibold text-[#FF7867]">{club.category}</span>
                      <span className="font-mono tabular-nums">{club.memberCount} members</span>
                    </div>
                    <h3 className="text-base font-bold text-[#F8F3FF] mt-2">{club.name}</h3>
                    {club.collegeName && <p className="text-xs text-[#B69CFF] font-medium mt-0.5">{club.collegeName}</p>}
                    <p className="text-xs text-[#CBBCE3] mt-1.5 leading-relaxed line-clamp-3">{club.description}</p>
                  </div>
                  <div className="mt-5 pt-4 border-t border-[#B69CFF]/15 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setSelectedClub(club)}
                      className="px-3.5 py-2 rounded-xl border border-[#B69CFF]/25 bg-[#21152F]/70 text-xs font-semibold text-[#F8F3FF]"
                    >
                      {club.canManage ? `Manage (${club.pendingCount || 0} pending)` : 'Club Profile'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleClubMembership(club)}
                      className={`px-4 py-2 rounded-xl text-xs font-semibold ${
                        club.membershipStatus
                          ? 'bg-emerald-500/15 border border-emerald-400/35 text-emerald-300'
                          : 'bg-gradient-to-r from-[#B69CFF] to-[#FFB477] text-[#21152F]'
                      }`}
                    >
                      {club.membershipStatus === 'pending'
                        ? 'Pending (Leave)'
                        : club.membershipStatus === 'active'
                          ? 'Member (Leave)'
                          : 'Request Join'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ANNOUNCEMENTS */}
      {activeTab === 'announcements' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-1.5">
            {ANNOUNCEMENT_CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setAnnCat(cat)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                  annCat === cat
                    ? 'bg-[#B69CFF]/20 border-[#B69CFF]/45 text-[#F8F3FF]'
                    : 'bg-[#21152F]/60 border-[#B69CFF]/15 text-[#CBBCE3]'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          {announcementsList.length === 0 ? (
            <div className="rounded-2xl aurora-glass p-10 text-center text-sm text-[#CBBCE3]">
              No campus notices published yet.
            </div>
          ) : (
            <div className="space-y-3">
              {announcementsList.map((ann) => (
                <div
                  key={ann.id}
                  className="rounded-2xl aurora-glass p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div className="min-w-0">
                    <div className="text-xs text-[#CBBCE3] flex items-center gap-2">
                      <span className="font-semibold text-[#FF7867]">{ann.category}</span>
                      <span>·</span>
                      <span>{ann.authorName}</span>
                      {ann.isPinned && <span className="font-semibold text-[#FFB477]">· Pinned</span>}
                    </div>
                    <h3 className="text-base font-bold text-[#F8F3FF] mt-1">{ann.title}</h3>
                    <p className="text-sm text-[#CBBCE3] mt-1">{ann.summary}</p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleBookmarkToggle('announcement', ann.id)}
                      className="p-2.5 rounded-xl border border-[#B69CFF]/25 bg-[#21152F]/70"
                    >
                      <Bookmark className={`w-4 h-4 ${ann.isBookmarked ? 'fill-[#FF7867] text-[#FF7867]' : 'text-[#CBBCE3]'}`} />
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedAnn(ann)}
                      className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#B69CFF] to-[#FFB477] text-[#21152F] text-xs font-semibold"
                    >
                      Read Full Notice
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* SAVED ITEMS */}
      {activeTab === 'saved' && (
        <div className="space-y-6">
          <div className="rounded-2xl aurora-glass p-5 space-y-4">
            <h2 className="text-base font-bold text-[#F8F3FF] flex items-center gap-2">
              <Bookmark className="w-4 h-4 text-[#FF7867]" /> Saved Events ({savedEvents.length})
            </h2>
            {savedEvents.length === 0 ? (
              <p className="text-xs text-[#CBBCE3]">Bookmark events from Explore Events to review them quickly here.</p>
            ) : (
              <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
                {savedEvents.map((ev) => (
                  <div key={ev.id} className="rounded-xl bg-[#21152F]/70 border border-[#B69CFF]/20 p-4 flex flex-col justify-between gap-3">
                    <div>
                      <p className="text-xs text-[#FF7867] font-semibold">
                        {ev.category} · {ev.format} · {ev.eventDate}
                      </p>
                      <h3 className="text-sm font-bold text-[#F8F3FF] mt-1">{ev.title}</h3>
                      <p className="text-xs text-[#CBBCE3] mt-1 line-clamp-2">{ev.description}</p>
                    </div>
                    <div className="flex items-center justify-between pt-2 border-t border-[#B69CFF]/15">
                      <button
                        type="button"
                        onClick={() => openEventModal(ev)}
                        className="text-xs font-semibold text-[#B69CFF] hover:text-[#F8F3FF]"
                      >
                        Open Details
                      </button>
                      <button
                        type="button"
                        onClick={() => handleBookmarkToggle('event', ev.id)}
                        className="text-xs font-semibold text-[#FF7867]"
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-2xl aurora-glass p-5 space-y-4">
            <h2 className="text-base font-bold text-[#F8F3FF] flex items-center gap-2">
              <Trophy className="w-4 h-4 text-[#FFB477]" /> Saved Notices ({savedAnnouncements.length})
            </h2>
            {savedAnnouncements.length === 0 ? (
              <p className="text-xs text-[#CBBCE3]">No saved campus notices yet.</p>
            ) : (
              <div className="space-y-3">
                {savedAnnouncements.map((ann) => (
                  <div key={ann.id} className="rounded-xl bg-[#21152F]/70 border border-[#B69CFF]/20 p-4 flex items-center justify-between gap-3">
                    <div>
                      <p className="text-xs text-[#FF7867] font-semibold">{ann.category}</p>
                      <h3 className="text-sm font-bold text-[#F8F3FF]">{ann.title}</h3>
                      <p className="text-xs text-[#CBBCE3]">{ann.summary}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedAnn(ann)}
                      className="px-3 py-1.5 rounded-lg bg-[#302044] border border-[#B69CFF]/25 text-xs font-semibold text-[#F8F3FF]"
                    >
                      Read
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* STUDENT EVENT PROPOSALS */}
      {activeTab === 'proposals' && (
        <div className="grid lg:grid-cols-2 gap-6">
          <form onSubmit={handleSubmitProposal} className="rounded-2xl aurora-glass p-6 space-y-4">
            <div className="flex items-center gap-2">
              <FileEdit className="w-5 h-5 text-[#FF7867]" />
              <h2 className="text-base font-bold text-[#F8F3FF]">Submit Campus Event Proposal</h2>
            </div>
            <p className="text-xs text-[#CBBCE3]">
              Have an idea for a hackathon, workshop, or seminar? Submit a proposal to your verified College Admin for approval — students cannot directly publish campus events.
            </p>

            <div className="grid sm:grid-cols-2 gap-3 text-xs">
              <select
                value={proposalForm.collegeId}
                onChange={(e) => setProposalForm((p) => ({ ...p, collegeId: Number(e.target.value) }))}
                className="sm:col-span-2 h-10 px-3 rounded-xl border border-[#B69CFF]/25 bg-[#21152F]/75 text-[#F8F3FF]"
              >
                <option value={0}>Select verified target college...</option>
                {colleges.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              <input
                type="text"
                required
                placeholder="Proposed Event Title *"
                value={proposalForm.title}
                onChange={(e) => setProposalForm((p) => ({ ...p, title: e.target.value }))}
                className="sm:col-span-2 h-10 px-3 rounded-xl border border-[#B69CFF]/25 bg-[#21152F]/75 text-[#F8F3FF] placeholder:text-[#9D8CB8]"
              />
              <select
                value={proposalForm.category}
                onChange={(e) => setProposalForm((p) => ({ ...p, category: e.target.value }))}
                className="h-10 px-3 rounded-xl border border-[#B69CFF]/25 bg-[#21152F]/75 text-[#F8F3FF]"
              >
                {categories.filter((c) => c !== 'All').map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
                {categories.length <= 1 && (
                  <>
                    <option value="Workshop">Workshop</option>
                    <option value="Hackathon">Hackathon</option>
                    <option value="Seminar">Seminar</option>
                  </>
                )}
              </select>
              <select
                value={proposalForm.format}
                onChange={(e) => setProposalForm((p) => ({ ...p, format: e.target.value as 'Online' | 'Offline' | 'Hybrid' }))}
                className="h-10 px-3 rounded-xl border border-[#B69CFF]/25 bg-[#21152F]/75 text-[#F8F3FF]"
              >
                <option value="Offline">Offline</option>
                <option value="Online">Online</option>
                <option value="Hybrid">Hybrid</option>
              </select>
              <input
                type="date"
                required
                value={proposalForm.proposedDate}
                onChange={(e) => setProposalForm((p) => ({ ...p, proposedDate: e.target.value }))}
                className="h-10 px-3 rounded-xl border border-[#B69CFF]/25 bg-[#21152F]/75 text-[#F8F3FF]"
              />
              <input
                type="number"
                min={10}
                max={5000}
                value={proposalForm.expectedCapacity}
                onChange={(e) => setProposalForm((p) => ({ ...p, expectedCapacity: Number(e.target.value) }))}
                placeholder="Expected Participants"
                className="h-10 px-3 rounded-xl border border-[#B69CFF]/25 bg-[#21152F]/75 text-[#F8F3FF]"
              />
              <input
                type="text"
                placeholder="Suggested Venue or Meeting Format"
                value={proposalForm.venue}
                onChange={(e) => setProposalForm((p) => ({ ...p, venue: e.target.value }))}
                className="sm:col-span-2 h-10 px-3 rounded-xl border border-[#B69CFF]/25 bg-[#21152F]/75 text-[#F8F3FF] placeholder:text-[#9D8CB8]"
              />
            </div>

            <textarea
              required
              rows={3}
              placeholder="Event summary & schedule overview *"
              value={proposalForm.description}
              onChange={(e) => setProposalForm((p) => ({ ...p, description: e.target.value }))}
              className="w-full p-3 rounded-xl border border-[#B69CFF]/25 bg-[#21152F]/75 text-xs text-[#F8F3FF] placeholder:text-[#9D8CB8]"
            />

            <textarea
              rows={2}
              placeholder="Learning outcomes, resource needs, or faculty sponsor notes (optional)"
              value={proposalForm.objectives}
              onChange={(e) => setProposalForm((p) => ({ ...p, objectives: e.target.value }))}
              className="w-full p-3 rounded-xl border border-[#B69CFF]/25 bg-[#21152F]/75 text-xs text-[#F8F3FF] placeholder:text-[#9D8CB8]"
            />

            <button
              type="submit"
              disabled={submittingProposal}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#FF7867] to-[#FFB477] text-[#21152F] text-xs font-semibold"
            >
              <Plus className="w-4 h-4" />
              <span>{submittingProposal ? 'Submitting...' : 'Submit Proposal for Review'}</span>
            </button>
          </form>

          <div className="rounded-2xl aurora-glass p-6 space-y-3">
            <h2 className="text-base font-bold text-[#F8F3FF]">My Submitted Proposals ({proposalsList.length})</h2>
            {proposalsList.length === 0 ? (
              <p className="text-xs text-[#CBBCE3]">
                You have not submitted any campus event proposals yet. Track College Admin approvals and feedback here.
              </p>
            ) : (
              <div className="space-y-3">
                {proposalsList.map((pr) => (
                  <div key={pr.id} className="rounded-xl bg-[#21152F]/70 border border-[#B69CFF]/20 p-4 space-y-1.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[#FF7867]">
                        {pr.category} · {pr.format} · {pr.proposedDate}
                      </span>
                      <span className="px-2.5 py-0.5 rounded-md bg-[#302044] border border-[#B69CFF]/25 font-semibold text-[#B69CFF]">
                        {pr.status}
                      </span>
                    </div>
                    <h3 className="text-sm font-bold text-[#F8F3FF]">{pr.title}</h3>
                    <p className="text-[#CBBCE3]">{pr.description}</p>
                    {pr.reviewNotes && (
                      <p className="mt-1 p-2 rounded-lg bg-[#302044]/75 text-[#FFB477]">
                        Admin Feedback: {pr.reviewNotes}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
      {selectedEvent && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center bg-[#120A1B]/75 backdrop-blur-sm p-4 overflow-y-auto">
          <div className="aurora-glass-elevated rounded-2xl max-w-2xl w-full overflow-hidden my-8">
            <div className="p-6 space-y-5">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <div className="text-xs font-semibold text-[#FF7867]">
                    {selectedEvent.category} · {selectedEvent.format} · {selectedEvent.eventDate} · {selectedEvent.eventTime}
                  </div>
                  <h3 className="text-xl font-bold text-[#F8F3FF] mt-1">{selectedEvent.title}</h3>
                  <p className="text-xs text-[#CBBCE3] mt-0.5">{selectedEvent.collegeName || selectedEvent.organizer}</p>
                </div>
                <button
                  type="button"
                  aria-label="Close"
                  onClick={() => setSelectedEvent(null)}
                  className="p-1.5 rounded-lg text-[#CBBCE3] hover:text-[#F8F3FF]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <p className="text-sm text-[#CBBCE3] leading-relaxed">{selectedEvent.description}</p>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs bg-[#21152F]/70 border border-[#B69CFF]/15 rounded-xl p-3.5">
                <div>
                  <span className="font-semibold text-[#F8F3FF] block">Venue</span>
                  <span className="text-[#CBBCE3]">{selectedEvent.venue}</span>
                </div>
                <div>
                  <span className="font-semibold text-[#F8F3FF] block">Deadline</span>
                  <span className="text-[#CBBCE3] tabular-nums">{selectedEvent.registrationDeadline}</span>
                </div>
                <div>
                  <span className="font-semibold text-[#F8F3FF] block">Seats</span>
                  <span className="text-[#CBBCE3] font-mono tabular-nums">
                    {selectedEvent.registeredCount}/{selectedEvent.maxCapacity}
                  </span>
                </div>
                <div>
                  <span className="font-semibold text-[#F8F3FF] block">Attendance</span>
                  <span className="text-[#B69CFF] font-semibold capitalize">
                    {selectedEvent.attendanceStatus || 'Not checked in'}
                  </span>
                </div>
              </div>

              {/* Gated Online Meeting URL */}
              {(selectedEvent.format === 'Online' || selectedEvent.format === 'Hybrid') && (
                <div className="rounded-xl bg-[#49264D]/60 border border-[#B69CFF]/25 p-4 text-xs">
                  <div className="flex items-center gap-2 font-bold text-[#B69CFF]">
                    <Video className="w-4 h-4" /> Online Session Access
                  </div>
                  {selectedEvent.onlineMeetingUrl ? (
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-[#F8F3FF] font-mono break-all">{selectedEvent.onlineMeetingUrl}</p>
                        {selectedEvent.onlineAccessNotes && (
                          <p className="text-[#CBBCE3] mt-0.5">{selectedEvent.onlineAccessNotes}</p>
                        )}
                      </div>
                      <a
                        href={selectedEvent.onlineMeetingUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => handleOnlineJoinAttendance(selectedEvent)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-gradient-to-r from-[#FF7867] to-[#FFB477] text-[#21152F] font-semibold"
                      >
                        Join Session & Check In <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    </div>
                  ) : (
                    <p className="mt-1 text-[#CBBCE3]">
                      Register and receive approval for this event to unlock the online meeting link.
                    </p>
                  )}
                </div>
              )}

              {/* Registered Ticket QR + Self Check-In */}
              {selectedEvent.isRegistered && (
                <div className="grid sm:grid-cols-2 gap-4 rounded-xl border border-[#B69CFF]/20 p-4 bg-[#21152F]/70">
                  <div className="flex items-center gap-3">
                    {eventQrPass?.qrDataUrl ? (
                      <img src={eventQrPass.qrDataUrl} alt="Event Ticket QR" className="w-24 h-24 rounded-lg border border-[#B69CFF]/30 bg-[#F8F3FF] p-1" />
                    ) : (
                      <div className="w-24 h-24 rounded-lg border border-[#B69CFF]/25 bg-[#302044] flex items-center justify-center text-[#B69CFF]">
                        <QrCode className="w-8 h-8" />
                      </div>
                    )}
                    <div className="text-xs">
                      <p className="font-bold text-[#F8F3FF]">Your Entry Ticket</p>
                      <p className="font-mono text-[#B69CFF] font-semibold mt-0.5">
                        {selectedEvent.ticketCode || eventQrPass?.ticketCode || 'PENDING'}
                      </p>
                      <p className="text-[#CBBCE3] mt-1">Show this QR to organizers at check-in.</p>
                    </div>
                  </div>

                  <div className="space-y-2 text-xs">
                    <p className="font-bold text-[#F8F3FF]">Venue QR Self Check-In</p>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={checkInInput}
                        onChange={(e) => setCheckInInput(e.target.value)}
                        placeholder="Enter organizer event code..."
                        className="flex-1 h-9 px-3 rounded-lg border border-[#B69CFF]/25 bg-[#302044] text-[#F8F3FF] placeholder:text-[#9D8CB8] font-mono"
                      />
                      <button
                        type="button"
                        onClick={() => handleSelfCheckIn(selectedEvent)}
                        className="px-3 h-9 rounded-lg bg-gradient-to-r from-[#FF7867] to-[#FFB477] text-[#21152F] font-semibold"
                      >
                        Check In
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* Feedback Form */}
              {selectedEvent.isRegistered && (
                <div className="rounded-xl border border-[#B69CFF]/20 p-4 space-y-2 text-xs bg-[#21152F]/60">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-[#F8F3FF] flex items-center gap-1.5">
                      <Star className="w-4 h-4 text-[#FFB477]" /> Event Feedback
                    </span>
                    <div className="flex items-center gap-1">
                      {[1, 2, 3, 4, 5].map((n) => (
                        <button
                          key={n}
                          type="button"
                          onClick={() => setFeedbackRating(n)}
                          className={`px-2 py-1 rounded ${feedbackRating === n ? 'bg-[#B69CFF] text-[#21152F] font-bold' : 'bg-[#302044] text-[#CBBCE3]'}`}
                        >
                          {n}★
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={feedbackComment}
                      onChange={(e) => setFeedbackComment(e.target.value)}
                      placeholder="Share feedback with the event organizers..."
                      className="flex-1 h-9 px-3 rounded-lg border border-[#B69CFF]/25 bg-[#302044] text-[#F8F3FF] placeholder:text-[#9D8CB8]"
                    />
                    <button
                      type="button"
                      onClick={() => handleSubmitFeedback(selectedEvent)}
                      className="px-3.5 h-9 rounded-lg bg-gradient-to-r from-[#B69CFF] to-[#FFB477] text-[#21152F] font-semibold"
                    >
                      Submit
                    </button>
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-3 pt-2 border-t border-[#B69CFF]/15">
                <button
                  type="button"
                  onClick={() => setSelectedEvent(null)}
                  className="px-4 py-2 rounded-xl border border-[#B69CFF]/25 text-xs font-semibold text-[#CBBCE3] hover:text-[#F8F3FF]"
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={() => handleRegisterToggle(selectedEvent)}
                  className={`px-5 py-2 rounded-xl text-xs font-semibold ${
                    selectedEvent.isRegistered
                      ? 'bg-[#FF7867] text-[#21152F]'
                      : 'bg-gradient-to-r from-[#FF7867] to-[#FFB477] text-[#21152F]'
                  }`}
                >
                  {selectedEvent.isRegistered ? 'Cancel Registration' : 'Confirm Registration'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Club Profile & Coordinator Approvals Modal */}
      {selectedClub && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center bg-[#120A1B]/75 backdrop-blur-sm p-4">
          <div className="aurora-glass-elevated rounded-2xl max-w-lg w-full p-6 space-y-4">
            <div className="flex items-start justify-between gap-4">
              <div>
                <span className="text-xs font-semibold text-[#FF7867]">{selectedClub.category}</span>
                <h3 className="text-xl font-bold text-[#F8F3FF] mt-1">{selectedClub.name}</h3>
              </div>
              <button type="button" onClick={() => setSelectedClub(null)} className="p-1.5 text-[#CBBCE3] hover:text-[#F8F3FF]">
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-sm text-[#CBBCE3] leading-relaxed">{selectedClub.description}</p>
            <div className="text-xs text-[#CBBCE3] flex justify-between border-t border-[#B69CFF]/15 pt-3">
              <span>Lead: {selectedClub.presidentName || 'Coordinator'}</span>
              <span>{selectedClub.meetingSchedule}</span>
            </div>

            {selectedClub.canManage && selectedClub.membersList && (
              <div className="border-t border-[#B69CFF]/15 pt-3 space-y-2">
                <h4 className="text-xs font-bold text-[#F8F3FF]">Member Requests & Roster</h4>
                <div className="max-h-44 overflow-y-auto space-y-2">
                  {selectedClub.membersList.map((m) => (
                    <div key={m.id} className="flex items-center justify-between bg-[#21152F]/70 border border-[#B69CFF]/15 rounded-lg px-3 py-2 text-xs">
                      <div>
                        <span className="font-semibold text-[#F8F3FF]">{m.userName}</span>
                        <span className="ml-2 capitalize text-[#CBBCE3]">({m.status})</span>
                      </div>
                      {m.status === 'pending' && (
                        <div className="flex gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleCoordinatorMemberDecision(selectedClub.id, m.id, 'active')}
                            className="px-2 py-1 rounded bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 font-semibold"
                          >
                            Approve
                          </button>
                          <button
                            type="button"
                            onClick={() => handleCoordinatorMemberDecision(selectedClub.id, m.id, 'rejected')}
                            className="px-2 py-1 rounded bg-[#FF7867]/20 border border-[#FF7867]/40 text-[#FF7867] font-semibold"
                          >
                            Reject
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {!selectedClub.membershipStatus && (
              <input
                type="text"
                value={clubJoinMsg}
                onChange={(e) => setClubJoinMsg(e.target.value)}
                placeholder="Optional note for club coordinator..."
                className="w-full h-10 px-3 rounded-xl border border-[#B69CFF]/25 bg-[#21152F]/75 text-xs text-[#F8F3FF] placeholder:text-[#9D8CB8]"
              />
            )}

            <div className="flex justify-end gap-3 pt-2">
              <button type="button" onClick={() => setSelectedClub(null)} className="px-4 py-2 rounded-xl border border-[#B69CFF]/25 text-xs font-semibold text-[#CBBCE3]">
                Close
              </button>
              <button
                type="button"
                onClick={() => handleClubMembership(selectedClub)}
                className={`px-5 py-2 rounded-xl text-xs font-semibold ${
                  selectedClub.membershipStatus
                    ? 'bg-[#FF7867] text-[#21152F]'
                    : 'bg-gradient-to-r from-[#B69CFF] to-[#FFB477] text-[#21152F]'
                }`}
              >
                {selectedClub.membershipStatus ? 'Leave Club' : 'Request Membership'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Announcement Reader Modal */}
      {selectedAnn && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center bg-[#120A1B]/75 backdrop-blur-sm p-4">
          <div className="aurora-glass-elevated rounded-2xl max-w-lg w-full p-6">
            <div className="flex items-start justify-between gap-4">
              <div>
                <span className="text-xs font-semibold text-[#FF7867]">
                  {selectedAnn.category} · {selectedAnn.authorName}
                </span>
                <h3 className="text-xl font-bold text-[#F8F3FF] mt-1">{selectedAnn.title}</h3>
              </div>
              <button type="button" onClick={() => setSelectedAnn(null)} className="p-1.5 text-[#CBBCE3] hover:text-[#F8F3FF]">
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-sm font-medium text-[#F8F3FF] mt-3">{selectedAnn.summary}</p>
            <p className="text-sm text-[#CBBCE3] mt-3 leading-relaxed whitespace-pre-line">{selectedAnn.content}</p>
            <div className="mt-6 flex justify-end">
              <button type="button" onClick={() => setSelectedAnn(null)} className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#B69CFF] to-[#FFB477] text-[#21152F] text-xs font-semibold">
                Close Notice
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
