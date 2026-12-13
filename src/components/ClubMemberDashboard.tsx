import { useCallback, useEffect, useState } from 'react';
import {
  Award,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Download,
  ExternalLink,
  LogOut,
  MapPin,
  Megaphone,
  Users,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useDemo } from '../context/DemoContext';
import { authFetch } from '../lib/firebase';
import type { AppRoute, CampusAnnouncement, CampusClub, CampusEvent, CertificateItem, ClubActivityItem } from '../types';

export type ClubMemberSection =
  | 'dashboard'
  | 'my-clubs'
  | 'activities'
  | 'announcements'
  | 'events'
  | 'certificates';

interface ClubMemberOverview {
  clubs: (CampusClub & { memberRole?: string })[];
  pendingMemberships: { id: number; clubId: number; clubName: string; status: string }[];
  activities: ClubActivityItem[];
  clubEvents: CampusEvent[];
  announcements: CampusAnnouncement[];
  certificates: CertificateItem[];
  stats: {
    activeClubsCount: number;
    activitiesCount: number;
    attendedSessionsCount: number;
    clubCertificatesCount: number;
  };
}

export function ClubMemberDashboard({
  section,
  navigate,
}: {
  section: ClubMemberSection;
  navigate: (route: AppRoute) => void;
}) {
  const { toast, confirm, switchWorkspaceRole } = useAuth();
  const { isDemoMode } = useDemo();
  const [data, setData] = useState<ClubMemberOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [downloadingId, setDownloadingId] = useState<number | null>(null);
  const [leavingClubId, setLeavingClubId] = useState<number | null>(null);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    try {
      if (isDemoMode) {
        setData({
          clubs: [],
          pendingMemberships: [],
          activities: [],
          clubEvents: [],
          announcements: [],
          certificates: [],
          stats: {
            activeClubsCount: 0,
            activitiesCount: 0,
            attendedSessionsCount: 0,
            clubCertificatesCount: 0,
          },
        });
        return;
      }
      const res = await authFetch('/api/club-member/overview');
      if (res.ok) {
        const json = await res.json();
        setData(json);
      } else {
        const err = await res.json().catch(() => ({}));
        toast(err.error || 'Failed to load Club Member workspace.', 'error');
      }
    } catch {
      toast('Network error loading Club Member workspace.', 'error');
    } finally {
      setLoading(false);
    }
  }, [isDemoMode, toast]);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  const handleLeaveClub = async (club: CampusClub) => {
    if (isDemoMode) {
      toast('Demo mode cannot modify live club memberships.', 'info');
      return;
    }
    const ok = await confirm({
      title: `Leave ${club.name}?`,
      message: 'Your active membership in this club will be withdrawn. You can re-apply later if needed.',
      confirmLabel: 'Leave Club',
      destructive: true,
    });
    if (!ok) return;

    setLeavingClubId(club.id);
    try {
      const res = await authFetch(`/api/clubs/${club.id}/leave`, { method: 'DELETE' });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast(json.error || 'Could not leave club.', 'error');
        return;
      }
      toast(`Left ${club.name}.`, 'success');
      await loadOverview();
    } catch {
      toast('Network error leaving club.', 'error');
    } finally {
      setLeavingClubId(null);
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
        const err = await res.json().catch(() => ({}));
        toast(err.error || 'Failed to download certificate.', 'error');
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
      toast(`Downloaded ${cert.certificateCode}.pdf`, 'success');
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
          <div className="h-48 rounded-2xl aurora-glass animate-pulse" />
          <div className="h-48 rounded-2xl aurora-glass animate-pulse" />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#B69CFF]">
            Club Member Workspace
          </p>
          <h1 className="mt-1 text-2xl md:text-3xl font-bold text-[#F8F3FF] tracking-tight">
            {section === 'dashboard' && 'Society Participation Hub'}
            {section === 'my-clubs' && 'My Joined Clubs'}
            {section === 'activities' && 'Club Sessions & Activities'}
            {section === 'announcements' && 'Club Announcements'}
            {section === 'events' && 'Club Events'}
            {section === 'certificates' && 'Club & Leadership Certificates'}
          </h1>
          <p className="mt-1 text-sm text-[#CBBCE3]">
            Track your approved societies, session attendance, club events, notices, and earned credentials.
          </p>
        </div>
        <button
          type="button"
          onClick={async () => {
            if (!isDemoMode) {
              await switchWorkspaceRole('student');
            }
            navigate('/student/join-club');
          }}
          className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#B69CFF] via-[#FF7867] to-[#FFB477] text-[#21152F] text-xs font-bold shadow-lg hover:opacity-95 transition"
        >
          Discover More Clubs
        </button>
      </div>

      {section === 'dashboard' && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="aurora-glass rounded-2xl p-5 border border-[#B69CFF]/20">
              <p className="text-xs text-[#CBBCE3]">Active Clubs</p>
              <p className="mt-2 text-3xl font-bold text-[#F8F3FF] tabular-nums">{data.stats.activeClubsCount}</p>
            </div>
            <div className="aurora-glass rounded-2xl p-5 border border-[#B69CFF]/20">
              <p className="text-xs text-[#CBBCE3]">Scheduled Sessions</p>
              <p className="mt-2 text-3xl font-bold text-[#B69CFF] tabular-nums">{data.stats.activitiesCount}</p>
            </div>
            <div className="aurora-glass rounded-2xl p-5 border border-[#B69CFF]/20">
              <p className="text-xs text-[#CBBCE3]">Sessions Attended</p>
              <p className="mt-2 text-3xl font-bold text-emerald-300 tabular-nums">{data.stats.attendedSessionsCount}</p>
            </div>
            <div className="aurora-glass rounded-2xl p-5 border border-[#B69CFF]/20">
              <p className="text-xs text-[#CBBCE3]">Club Certificates</p>
              <p className="mt-2 text-3xl font-bold text-[#FFB477] tabular-nums">{data.stats.clubCertificatesCount}</p>
            </div>
          </div>

          {data.pendingMemberships.length > 0 && (
            <div className="aurora-glass rounded-2xl p-5 border border-[#FFB477]/30">
              <h2 className="text-sm font-bold text-[#FFB477]">Pending Membership Applications</h2>
              <div className="mt-3 flex flex-wrap gap-2">
                {data.pendingMemberships.map((pm) => (
                  <span
                    key={pm.id}
                    className="px-3 py-1.5 rounded-xl bg-[#21152F]/70 border border-[#FFB477]/25 text-xs text-[#F8F3FF]"
                  >
                    {pm.clubName} · Pending Coordinator Approval
                  </span>
                ))}
              </div>
            </div>
          )}

          <div className="grid lg:grid-cols-2 gap-6">
            <div className="aurora-glass rounded-2xl p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-[#F8F3FF]">Upcoming Club Activities</h2>
                <button
                  type="button"
                  onClick={() => navigate('/club-member/activities')}
                  className="text-xs font-semibold text-[#B69CFF] hover:text-[#F8F3FF]"
                >
                  View All
                </button>
              </div>
              {data.activities.length === 0 ? (
                <p className="text-sm text-[#CBBCE3]">No club activities scheduled yet for your societies.</p>
              ) : (
                <div className="space-y-3">
                  {data.activities.slice(0, 4).map((act) => (
                    <div key={act.id} className="p-4 rounded-xl bg-[#21152F]/60 border border-[#B69CFF]/15 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-[#FFB477]">{act.clubName}</span>
                        <span
                          className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-lg capitalize ${
                            act.myAttendanceStatus === 'present'
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : act.myAttendanceStatus === 'absent'
                                ? 'bg-[#FF7867]/20 text-[#FF7867]'
                                : 'bg-[#302044] text-[#CBBCE3]'
                          }`}
                        >
                          {act.myAttendanceStatus || 'unmarked'}
                        </span>
                      </div>
                      <p className="text-sm font-bold text-[#F8F3FF]">{act.title}</p>
                      <p className="text-xs text-[#CBBCE3] flex flex-wrap items-center gap-3">
                        <span>{act.activityDate}</span>
                        {act.startTime && <span>{act.startTime}</span>}
                        {act.venue && <span>{act.venue}</span>}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="aurora-glass rounded-2xl p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-[#F8F3FF]">Recent Club Notices</h2>
                <button
                  type="button"
                  onClick={() => navigate('/club-member/announcements')}
                  className="text-xs font-semibold text-[#B69CFF] hover:text-[#F8F3FF]"
                >
                  All Notices
                </button>
              </div>
              {data.announcements.length === 0 ? (
                <p className="text-sm text-[#CBBCE3]">No club announcements posted yet.</p>
              ) : (
                <div className="space-y-3">
                  {data.announcements.slice(0, 4).map((ann) => (
                    <div key={ann.id} className="p-4 rounded-xl bg-[#21152F]/60 border border-[#B69CFF]/15 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-[#B69CFF]">{ann.category}</span>
                        <span className="text-[11px] text-[#CBBCE3]">{ann.authorName}</span>
                      </div>
                      <p className="text-sm font-bold text-[#F8F3FF]">{ann.title}</p>
                      <p className="text-xs text-[#CBBCE3] line-clamp-2">{ann.summary}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </>
      )}

      {section === 'my-clubs' && (
        <div className="grid md:grid-cols-2 gap-5">
          {data.clubs.length === 0 ? (
            <div className="md:col-span-2 aurora-glass rounded-2xl p-12 text-center space-y-3">
              <Users className="w-10 h-10 text-[#B69CFF]/60 mx-auto" />
              <h3 className="text-base font-bold text-[#F8F3FF]">No Active Club Memberships</h3>
              <p className="text-sm text-[#CBBCE3] max-w-md mx-auto">
                Apply to join verified campus clubs from the Student Join a Club directory. Once approved by a coordinator or advisor, your society hub unlocks here.
              </p>
            </div>
          ) : (
            data.clubs.map((club) => (
              <div key={club.id} className="aurora-glass rounded-2xl p-6 flex flex-col justify-between gap-4">
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#FFB477]">{club.category}</span>
                    <span className="px-2.5 py-0.5 rounded-lg bg-[#B69CFF]/15 text-[#B69CFF] text-xs font-semibold">
                      {club.memberRole || 'Member'}
                    </span>
                  </div>
                  <h2 className="text-lg font-bold text-[#F8F3FF]">{club.name}</h2>
                  <p className="text-xs text-[#CBBCE3]">{club.collegeName}</p>
                  <p className="text-sm text-[#CBBCE3] leading-relaxed">{club.description}</p>
                  <div className="pt-2 text-xs text-[#CBBCE3] flex flex-wrap gap-3">
                    <span>Schedule: {club.meetingSchedule || 'Weekly'}</span>
                    <span>Lead: {club.presidentName || 'Coordinator'}</span>
                    <span>{club.memberCount} Members</span>
                  </div>
                </div>
                <div className="flex items-center justify-between pt-3 border-t border-[#B69CFF]/15">
                  <button
                    type="button"
                    onClick={() => navigate('/club-member/activities')}
                    className="text-xs font-semibold text-[#B69CFF] hover:text-[#F8F3FF]"
                  >
                    View Sessions &rarr;
                  </button>
                  <button
                    type="button"
                    disabled={leavingClubId === club.id}
                    onClick={() => handleLeaveClub(club)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#FF7867]/30 text-xs font-semibold text-[#FF7867] hover:bg-[#FF7867]/15"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    {leavingClubId === club.id ? 'Leaving...' : 'Leave Club'}
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {section === 'activities' && (
        <div className="space-y-4">
          {data.activities.length === 0 ? (
            <div className="aurora-glass rounded-2xl p-12 text-center space-y-2">
              <ClipboardCheck className="w-10 h-10 text-[#B69CFF]/60 mx-auto" />
              <h3 className="text-base font-bold text-[#F8F3FF]">No Club Activities Yet</h3>
              <p className="text-sm text-[#CBBCE3]">
                Sessions, workshops, and club meetings published by your Club Coordinators will appear here.
              </p>
            </div>
          ) : (
            <div className="grid md:grid-cols-2 gap-4">
              {data.activities.map((act) => (
                <div key={act.id} className="aurora-glass rounded-2xl p-5 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="text-xs font-semibold text-[#FFB477]">
                        {act.clubName} · {act.activityType}
                      </span>
                      <h3 className="mt-1 text-base font-bold text-[#F8F3FF]">{act.title}</h3>
                    </div>
                    <span
                      className={`px-2.5 py-1 rounded-lg text-xs font-semibold capitalize ${
                        act.myAttendanceStatus === 'present'
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : act.myAttendanceStatus === 'excused'
                            ? 'bg-[#B69CFF]/20 text-[#B69CFF]'
                            : act.myAttendanceStatus === 'absent'
                              ? 'bg-[#FF7867]/20 text-[#FF7867]'
                              : 'bg-[#21152F]/80 text-[#CBBCE3]'
                      }`}
                    >
                      {act.myAttendanceStatus || 'unmarked'}
                    </span>
                  </div>
                  {act.description && <p className="text-xs text-[#CBBCE3] leading-relaxed">{act.description}</p>}
                  <div className="flex flex-wrap gap-3 text-xs text-[#CBBCE3] pt-2 border-t border-[#B69CFF]/15">
                    <span className="inline-flex items-center gap-1">
                      <Calendar className="w-3.5 h-3.5 text-[#B69CFF]" /> {act.activityDate}
                    </span>
                    {act.startTime && (
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5 text-[#B69CFF]" /> {act.startTime}
                        {act.endTime ? ` - ${act.endTime}` : ''}
                      </span>
                    )}
                    {act.venue && (
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="w-3.5 h-3.5 text-[#FF7867]" /> {act.venue}
                      </span>
                    )}
                    <span className="ml-auto text-[#F8F3FF] font-medium">{act.status}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {section === 'announcements' && (
        <div className="space-y-4">
          {data.announcements.length === 0 ? (
            <div className="aurora-glass rounded-2xl p-12 text-center space-y-2">
              <Megaphone className="w-10 h-10 text-[#B69CFF]/60 mx-auto" />
              <h3 className="text-base font-bold text-[#F8F3FF]">No Club Announcements</h3>
              <p className="text-sm text-[#CBBCE3]">Club updates from your coordinators will show up here.</p>
            </div>
          ) : (
            data.announcements.map((ann) => (
              <div key={ann.id} className="aurora-glass rounded-2xl p-6 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#FFB477]">{ann.category}</span>
                  <span className="text-xs text-[#CBBCE3]">
                    {ann.authorName} · {new Date(ann.createdAt).toLocaleDateString()}
                  </span>
                </div>
                <h3 className="text-lg font-bold text-[#F8F3FF]">{ann.title}</h3>
                <p className="text-sm text-[#CBBCE3] leading-relaxed">{ann.content || ann.summary}</p>
              </div>
            ))
          )}
        </div>
      )}

      {section === 'events' && (
        <div className="grid md:grid-cols-2 gap-5">
          {data.clubEvents.length === 0 ? (
            <div className="md:col-span-2 aurora-glass rounded-2xl p-12 text-center space-y-2">
              <Calendar className="w-10 h-10 text-[#B69CFF]/60 mx-auto" />
              <h3 className="text-base font-bold text-[#F8F3FF]">No Published Club Events</h3>
              <p className="text-sm text-[#CBBCE3]">
                Events organized by your approved clubs appear here once published.
              </p>
            </div>
          ) : (
            data.clubEvents.map((ev) => (
              <div key={ev.id} className="aurora-glass rounded-2xl p-6 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#B69CFF]">{ev.category}</span>
                  <span className="px-2.5 py-0.5 rounded-lg bg-[#21152F]/80 text-xs font-semibold text-[#FFB477]">
                    {ev.status}
                  </span>
                </div>
                <h3 className="text-lg font-bold text-[#F8F3FF]">{ev.title}</h3>
                <p className="text-xs text-[#CBBCE3] line-clamp-3">{ev.description}</p>
                <div className="pt-3 border-t border-[#B69CFF]/15 text-xs text-[#CBBCE3] flex flex-wrap justify-between gap-2">
                  <span>
                    {ev.eventDate} · {ev.venue}
                  </span>
                  <span className="inline-flex items-center gap-1 text-emerald-300 font-semibold">
                    <CheckCircle2 className="w-3.5 h-3.5" /> {ev.format}
                  </span>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {section === 'certificates' && (
        <div className="grid md:grid-cols-2 gap-5">
          {data.certificates.length === 0 ? (
            <div className="md:col-span-2 aurora-glass rounded-2xl p-12 text-center space-y-2">
              <Award className="w-10 h-10 text-[#B69CFF]/60 mx-auto" />
              <h3 className="text-base font-bold text-[#F8F3FF]">No Club Certificates Issued Yet</h3>
              <p className="text-sm text-[#CBBCE3]">
                Attend club sessions and participate actively to receive verified club membership and leadership certificates.
              </p>
            </div>
          ) : (
            data.certificates.map((cert) => (
              <div key={cert.id} className="aurora-glass rounded-2xl p-6 space-y-4">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs text-[#B69CFF]">{cert.certificateCode}</span>
                    <span
                      className={`text-xs font-semibold ${
                        cert.status === 'valid' ? 'text-emerald-300' : 'text-[#FF7867]'
                      }`}
                    >
                      {cert.status === 'valid' ? 'Verified' : 'Revoked'}
                    </span>
                  </div>
                  <h3 className="mt-2 text-lg font-bold text-[#F8F3FF]">{cert.eventTitle}</h3>
                  <p className="mt-1 text-xs text-[#CBBCE3]">
                    {cert.certificateType.replace('_', ' ')} · {cert.roleOrAchievement}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={downloadingId === cert.id}
                    onClick={() => handleDownloadCertificate(cert)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-[#B69CFF] to-[#FFB477] text-[#21152F] text-xs font-bold"
                  >
                    <Download className="w-3.5 h-3.5" />
                    {downloadingId === cert.id ? 'Preparing...' : 'Download PDF'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      window.history.pushState({}, '', `/verify?code=${encodeURIComponent(cert.certificateCode)}`);
                      navigate('/verify');
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#B69CFF]/25 text-xs font-semibold text-[#B69CFF] hover:text-[#F8F3FF]"
                  >
                    <ExternalLink className="w-3.5 h-3.5" /> Verify
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
