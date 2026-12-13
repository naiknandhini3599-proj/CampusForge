import React, { useCallback, useEffect, useState } from 'react';
import { Check, Plus, Search, Send, UserPlus, Users, X } from 'lucide-react';
import type { CollabRequest, ProjectItem, UserProfile } from '../types';
import { authFetch } from '../lib/firebase';
import { useAuth } from '../context/AuthContext';
import { useDemo } from '../context/DemoContext';
import { DEMO_PROFILE_BY_ROLE, DEMO_SHOWCASE_PROJECTS } from '../data/demoSampleData';

type TeamTab = 'students' | 'teams' | 'requests';

interface StudentDirectoryItem extends UserProfile {
  projects?: { id: number; title: string; category: string }[];
}

export function TeamUp() {
  const { profile, toast } = useAuth();
  const { isDemoMode, demoRole } = useDemo();
  const effectiveProfile = isDemoMode ? DEMO_PROFILE_BY_ROLE[demoRole] || DEMO_PROFILE_BY_ROLE.student : profile;

  const [tab, setTab] = useState<TeamTab>('students');
  const [search, setSearch] = useState('');
  const [skillFilter, setSkillFilter] = useState('');
  const [deptFilter, setDeptFilter] = useState('All');
  const [interestFilter, setInterestFilter] = useState('All');
  const [teamCategory, setTeamCategory] = useState('All');

  const [students, setStudents] = useState<StudentDirectoryItem[]>([]);
  const [teams, setTeams] = useState<ProjectItem[]>([]);
  const [myOwnedProjects, setMyOwnedProjects] = useState<ProjectItem[]>([]);
  const [incoming, setIncoming] = useState<CollabRequest[]>([]);
  const [outgoing, setOutgoing] = useState<CollabRequest[]>([]);
  const [loading, setLoading] = useState(true);

  const [inviteTarget, setInviteTarget] = useState<StudentDirectoryItem | null>(null);
  const [inviteProjectId, setInviteProjectId] = useState<string>('');
  const [inviteProjectTitle, setInviteProjectTitle] = useState('');
  const [inviteMessage, setInviteMessage] = useState('');

  const [createTeamOpen, setCreateTeamOpen] = useState(false);
  const [teamTitle, setTeamTitle] = useState('');
  const [teamDesc, setTeamDesc] = useState('');
  const [teamCat, setTeamCat] = useState('Web Development');
  const [teamSkills, setTeamSkills] = useState('');
  const [teamSize, setTeamSize] = useState(4);
  const [teamNotes, setTeamNotes] = useState('');

  const loadData = useCallback(async () => {
    if (isDemoMode) {
      const demoPeers: StudentDirectoryItem[] = [
        {
          ...DEMO_PROFILE_BY_ROLE.student,
          id: 9990,
          fullName: 'Aarav Kulkarni (DEMO)',
          skills: ['TypeScript', 'React', 'PostgreSQL'],
          interests: ['Artificial Intelligence', 'Environment'],
          bio: 'Sample Demo Mode peer profile illustrating skills discovery and team invitations.',
          projects: [{ id: 9601, title: 'EnviroGrid Sample Telemetry (DEMO)', category: 'Environment' }],
        },
        {
          ...DEMO_PROFILE_BY_ROLE.student,
          id: 9991,
          fullName: 'Meera Iyer (DEMO)',
          department: 'Robotics & Automation',
          academicYear: '4th Year',
          skills: ['Python', 'ROS2', 'Embedded C'],
          interests: ['Robotics', 'Healthcare'],
          bio: 'Sample Demo Mode robotics teammate available for cross-college hardware sprints.',
        },
      ];
      setStudents(demoPeers);
      setTeams(DEMO_SHOWCASE_PROJECTS);
      setMyOwnedProjects(DEMO_SHOWCASE_PROJECTS);
      setIncoming([]);
      setOutgoing([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    try {
      const [stRes, tmRes, rqRes, mineRes] = await Promise.all([
        authFetch(
          `/api/teamup/students?search=${encodeURIComponent(search)}&skill=${encodeURIComponent(skillFilter)}&department=${encodeURIComponent(deptFilter)}&interest=${encodeURIComponent(interestFilter)}`,
        ),
        authFetch(`/api/teamup/teams?category=${encodeURIComponent(teamCategory)}&search=${encodeURIComponent(search)}`),
        authFetch('/api/teamup/requests'),
        authFetch('/api/projects/mine'),
      ]);

      if (stRes.ok) {
        const d = await stRes.json();
        setStudents(d.students || []);
      }
      if (tmRes.ok) {
        const d = await tmRes.json();
        setTeams(d.teams || []);
      }
      if (rqRes.ok) {
        const d = await rqRes.json();
        setIncoming(d.incoming || []);
        setOutgoing(d.outgoing || []);
      }
      if (mineRes.ok) {
        const d = await mineRes.json();
        const mine = (d.projects || []).filter((p: ProjectItem) => p.ownerId === effectiveProfile?.id);
        setMyOwnedProjects(mine);
        if (mine.length > 0 && !inviteProjectId) {
          setInviteProjectId(String(mine[0].id));
          setInviteProjectTitle(mine[0].title);
        }
      }
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to load TeamUp data', 'error');
    } finally {
      setLoading(false);
    }
  }, [isDemoMode, search, skillFilter, deptFilter, interestFilter, teamCategory, effectiveProfile?.id, inviteProjectId, toast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleSendInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteTarget) return;
    if (isDemoMode) {
      toast('Demo Mode: Sign in with a real account to send team invitations.', 'info');
      setInviteTarget(null);
      return;
    }
    try {
      const selectedProj = myOwnedProjects.find((p) => String(p.id) === inviteProjectId);
      const res = await authFetch('/api/teamup/requests', {
        method: 'POST',
        body: JSON.stringify({
          receiverId: inviteTarget.id,
          projectId: selectedProj ? selectedProj.id : null,
          requestType: 'invite',
          projectTitle: selectedProj ? selectedProj.title : inviteProjectTitle.trim() || 'Campus Collaboration',
          message: inviteMessage.trim() || 'Would love to collaborate on a CampusForge project together.',
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not send invitation');
      toast(`Invitation sent to ${inviteTarget.fullName}!`, 'success');
      setInviteTarget(null);
      setInviteMessage('');
      await loadData();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Invite failed', 'error');
    }
  };

  const handleRequestJoinTeam = async (team: ProjectItem) => {
    if (isDemoMode) {
      toast('Demo Mode: Sign in with a real account to request team membership.', 'info');
      return;
    }
    try {
      const res = await authFetch('/api/teamup/requests', {
        method: 'POST',
        body: JSON.stringify({
          receiverId: team.ownerId,
          projectId: team.id,
          requestType: 'join_request',
          projectTitle: team.title,
          message: `Hi ${team.owner?.fullName || 'Lead'}, I would like to join "${team.title}".`,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not send join request');
      toast(`Join request sent for ${team.title}!`, 'success');
      await loadData();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Request failed', 'error');
    }
  };

  const handleRespondRequest = async (id: number, status: 'accepted' | 'rejected') => {
    if (isDemoMode) return;
    try {
      const res = await authFetch(`/api/teamup/requests/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      if (!res.ok) throw new Error('Failed to respond to request');
      toast(status === 'accepted' ? 'Teammate added to project!' : 'Request declined.', 'info');
      await loadData();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Update failed', 'error');
    }
  };

  const handleCreateTeam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isDemoMode) {
      toast('Demo Mode: Sign in to create a persistent project team.', 'info');
      setCreateTeamOpen(false);
      return;
    }
    if (!teamTitle.trim() || !teamDesc.trim()) {
      toast('Project title and description are required.', 'error');
      return;
    }
    try {
      const res = await authFetch('/api/projects', {
        method: 'POST',
        body: JSON.stringify({
          title: teamTitle.trim(),
          overview: teamDesc.trim(),
          category: teamCat,
          requiredSkills: teamSkills
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
          teamSizeTarget: teamSize,
          collaborationNotes: teamNotes.trim(),
          status: 'In Progress',
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to create team');
      toast('Project team created and open for collaborators!', 'success');
      setCreateTeamOpen(false);
      setTeamTitle('');
      setTeamDesc('');
      setTeamSkills('');
      setTeamNotes('');
      setTab('teams');
      await loadData();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Team creation failed', 'error');
    }
  };

  const pendingIncomingCount = incoming.filter((r) => r.status === 'pending').length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#FFB477]">Student Collaboration</p>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#F8F3FF] mt-1">TeamUp</h1>
          <p className="text-sm text-[#CBBCE3] mt-1">
            Find teammates by verified skills and interests, form project teams, and manage collaboration invites.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setCreateTeamOpen(true)}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#FF7867] to-[#FFB477] hover:brightness-105 text-[#21152F] text-xs sm:text-sm font-semibold whitespace-nowrap self-start md:self-auto min-h-[44px]"
        >
          <Plus className="w-4 h-4" />
          <span>Create Project Team</span>
        </button>
      </div>

      {/* Tabs + Search */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-center gap-1.5 p-1 aurora-glass rounded-xl w-full lg:w-fit overflow-x-auto">
          <button
            type="button"
            onClick={() => setTab('students')}
            className={`px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold whitespace-nowrap min-h-[40px] transition-colors ${
              tab === 'students'
                ? 'bg-gradient-to-r from-[#B69CFF] to-[#FFB477] text-[#21152F]'
                : 'text-[#CBBCE3] hover:text-[#F8F3FF]'
            }`}
          >
            Discover Students
          </button>
          <button
            type="button"
            onClick={() => setTab('teams')}
            className={`px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold whitespace-nowrap min-h-[40px] transition-colors ${
              tab === 'teams'
                ? 'bg-gradient-to-r from-[#B69CFF] to-[#FFB477] text-[#21152F]'
                : 'text-[#CBBCE3] hover:text-[#F8F3FF]'
            }`}
          >
            Open Teams
          </button>
          <button
            type="button"
            onClick={() => setTab('requests')}
            className={`px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold whitespace-nowrap flex items-center gap-2 min-h-[40px] transition-colors ${
              tab === 'requests'
                ? 'bg-gradient-to-r from-[#B69CFF] to-[#FFB477] text-[#21152F]'
                : 'text-[#CBBCE3] hover:text-[#F8F3FF]'
            }`}
          >
            <span>Requests & Invites</span>
            {pendingIncomingCount > 0 && (
              <span className="font-mono tabular-nums text-xs">({pendingIncomingCount})</span>
            )}
          </button>
        </div>

        <div className="relative w-full lg:w-72">
          <Search className="w-4 h-4 text-[#B69CFF] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name, skill, project..."
            className="w-full pl-10 pr-4 py-2 rounded-xl bg-[#21152F]/75 border border-[#B69CFF]/25 text-sm text-[#F8F3FF] placeholder:text-[#9D8CB8] focus:outline-none focus:border-[#B69CFF]"
          />
        </div>
      </div>

      {/* Filters for Students */}
      {tab === 'students' && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <input
            type="text"
            value={skillFilter}
            onChange={(e) => setSkillFilter(e.target.value)}
            placeholder="Filter by skill (e.g. React, Python, ROS2)"
            className="px-3.5 py-2.5 rounded-xl bg-[#21152F]/75 border border-[#B69CFF]/25 text-xs sm:text-sm text-[#F8F3FF] placeholder:text-[#9D8CB8] focus:outline-none focus:border-[#B69CFF]"
          />
          <select
            aria-label="Filter by department"
            value={deptFilter}
            onChange={(e) => setDeptFilter(e.target.value)}
            className="px-3.5 py-2.5 rounded-xl bg-[#21152F]/75 border border-[#B69CFF]/25 text-xs sm:text-sm text-[#F8F3FF] focus:outline-none focus:border-[#B69CFF]"
          >
            <option value="All">All Departments</option>
            <option value="Computer Engineering">Computer Engineering</option>
            <option value="Information Technology">Information Technology</option>
            <option value="Artificial Intelligence">Artificial Intelligence & Data Science</option>
            <option value="Electronics">Electronics & Robotics</option>
            <option value="Design">Design & Architecture</option>
          </select>
          <select
            aria-label="Filter by interest"
            value={interestFilter}
            onChange={(e) => setInterestFilter(e.target.value)}
            className="px-3.5 py-2.5 rounded-xl bg-[#21152F]/75 border border-[#B69CFF]/25 text-xs sm:text-sm text-[#F8F3FF] focus:outline-none focus:border-[#B69CFF]"
          >
            <option value="All">All Interests</option>
            <option value="Artificial Intelligence">Artificial Intelligence</option>
            <option value="Web Development">Web Development</option>
            <option value="Healthcare">Healthcare</option>
            <option value="Robotics">Robotics</option>
            <option value="Environment">Environment</option>
            <option value="Education">Education</option>
          </select>
        </div>
      )}

      {/* Filters for Teams */}
      {tab === 'teams' && (
        <div className="flex flex-wrap gap-1.5">
          {[
            'All',
            'Artificial Intelligence',
            'Web Development',
            'Mobile Applications',
            'Healthcare',
            'Environment',
            'Agriculture',
          ].map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setTeamCategory(cat)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                teamCategory === cat
                  ? 'bg-[#49264D] border-[#B69CFF]/50 text-[#F8F3FF]'
                  : 'bg-[#21152F]/60 border-[#B69CFF]/20 text-[#CBBCE3] hover:text-[#F8F3FF]'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      )}

      {/* DISCOVER STUDENTS */}
      {tab === 'students' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {loading ? (
            [1, 2, 3].map((i) => <div key={i} className="h-64 rounded-2xl aurora-glass animate-pulse" />)
          ) : students.length === 0 ? (
            <div className="md:col-span-2 lg:col-span-3 rounded-2xl aurora-glass p-10 text-center text-sm text-[#CBBCE3]">
              No matching students found yet. Students who opt into the CampusForge directory appear here.
            </div>
          ) : (
            students.map((st) => {
              const isMe = st.id === effectiveProfile?.id;
              return (
                <div
                  key={st.id}
                  className="rounded-2xl aurora-glass hover:border-[#B69CFF]/40 p-5 flex flex-col justify-between transition-colors"
                >
                  <div>
                    <div className="flex items-start gap-3.5">
                      {st.avatarUrl ? (
                        <img
                          src={st.avatarUrl}
                          alt={st.fullName}
                          referrerPolicy="no-referrer"
                          className="w-12 h-12 rounded-xl object-cover shrink-0 border border-[#B69CFF]/25"
                        />
                      ) : (
                        <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-[#B69CFF]/25 to-[#49264D] border border-[#B69CFF]/30 text-[#F8F3FF] font-bold flex items-center justify-center shrink-0">
                          {st.fullName.slice(0, 1).toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0">
                        <h3 className="text-base font-bold text-[#F8F3FF] truncate">{st.fullName}</h3>
                        <p className="text-xs text-[#CBBCE3] truncate">
                          {st.department || 'Engineering'} {st.academicYear ? `· ${st.academicYear}` : ''}
                        </p>
                        {st.collegeName && (
                          <p className="text-xs text-[#FFB477] font-medium truncate mt-0.5">{st.collegeName}</p>
                        )}
                      </div>
                    </div>

                    <p className="text-xs text-[#CBBCE3] mt-3 leading-relaxed line-clamp-3">
                      {st.bio || 'Student innovator building across CampusForge.'}
                    </p>

                    {st.skills.length > 0 && (
                      <div className="mt-3 text-xs text-[#F8F3FF]">
                        <span className="font-semibold text-[#B69CFF]">Skills: </span>
                        <span className="text-[#CBBCE3]">{st.skills.join(' · ')}</span>
                      </div>
                    )}
                    {st.interests.length > 0 && (
                      <div className="mt-1 text-xs text-[#F8F3FF]">
                        <span className="font-semibold text-[#FFB477]">Interests: </span>
                        <span className="text-[#CBBCE3]">{st.interests.join(' · ')}</span>
                      </div>
                    )}
                    {st.projects && st.projects.length > 0 && (
                      <div className="mt-2 text-xs text-[#9D8CB8] truncate">
                        Projects: {st.projects.map((p) => p.title).join(', ')}
                      </div>
                    )}
                  </div>

                  <div className="mt-4 pt-4 border-t border-[#B69CFF]/15 flex items-center justify-between">
                    <span className="text-[11px] text-[#9D8CB8]">
                      {isDemoMode ? 'DEMO Sample' : 'Verified Member'}
                    </span>
                    {!isMe ? (
                      <button
                        type="button"
                        onClick={() => setInviteTarget(st)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-gradient-to-r from-[#FF7867] to-[#FFB477] hover:brightness-105 text-[#21152F] text-xs font-semibold whitespace-nowrap min-h-[40px]"
                      >
                        <UserPlus className="w-3.5 h-3.5" />
                        <span>Invite to Team</span>
                      </button>
                    ) : (
                      <span className="text-xs font-semibold text-[#B69CFF]">Your Profile</span>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* OPEN TEAMS */}
      {tab === 'teams' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {teams.length === 0 ? (
            <div className="md:col-span-2 rounded-2xl aurora-glass p-10 text-center text-sm text-[#CBBCE3]">
              No open project teams match your filter yet. Start one using Create Project Team.
            </div>
          ) : (
            teams.map((team) => (
              <div
                key={team.id}
                className="rounded-2xl aurora-glass hover:border-[#B69CFF]/40 p-6 flex flex-col justify-between transition-colors"
              >
                <div>
                  <div className="flex items-center justify-between text-xs text-[#CBBCE3]">
                    <span className="font-semibold text-[#FFB477]">{team.category}</span>
                    <span className="font-mono tabular-nums text-[#B69CFF]">
                      {team.members?.length ?? 1}/{team.teamSizeTarget} members
                    </span>
                  </div>
                  <h3 className="text-lg font-bold text-[#F8F3FF] mt-1.5">{team.title}</h3>
                  <p className="text-sm text-[#CBBCE3] mt-1.5 leading-relaxed line-clamp-3">{team.overview}</p>
                  {team.requiredSkills.length > 0 && (
                    <p className="text-xs text-[#F8F3FF] mt-3">
                      <span className="font-semibold text-[#B69CFF]">Needed Skills: </span>
                      <span className="text-[#CBBCE3]">{team.requiredSkills.join(' · ')}</span>
                    </p>
                  )}
                  {team.collaborationNotes && (
                    <p className="text-xs text-[#9D8CB8] mt-2">{team.collaborationNotes}</p>
                  )}
                </div>

                <div className="mt-5 pt-4 border-t border-[#B69CFF]/15 flex items-center justify-between">
                  <div className="text-xs text-[#CBBCE3] flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5 text-[#B69CFF]" />
                    <span>Lead: {team.owner?.fullName || 'Student Lead'}</span>
                  </div>
                  {team.isMember ? (
                    <span className="text-xs font-semibold text-emerald-300">Team Member</span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleRequestJoinTeam(team)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-[#B69CFF] to-[#FFB477] hover:brightness-105 text-[#21152F] text-xs font-semibold min-h-[40px]"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>Request to Join</span>
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* REQUESTS & INVITES */}
      {tab === 'requests' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="rounded-2xl aurora-glass p-6">
            <h2 className="text-base font-bold text-[#F8F3FF] mb-4">Incoming Requests & Invitations</h2>
            {incoming.length === 0 ? (
              <p className="text-sm text-[#CBBCE3]">No incoming invitations yet.</p>
            ) : (
              <div className="space-y-4">
                {incoming.map((req) => (
                  <div key={req.id} className="pb-4 border-b border-[#B69CFF]/15 last:border-b-0 last:pb-0">
                    <div className="flex items-center justify-between text-xs text-[#CBBCE3]">
                      <span className="font-semibold text-[#FFB477]">
                        {req.requestType === 'invite' ? 'Team Invitation' : 'Join Request'}
                      </span>
                      <span className="capitalize font-medium text-[#B69CFF]">{req.status}</span>
                    </div>
                    <p className="text-sm font-bold text-[#F8F3FF] mt-1">{req.projectTitle}</p>
                    <p className="text-xs text-[#CBBCE3] mt-1">
                      From <span className="font-semibold text-[#F8F3FF]">{req.sender?.fullName || 'Student'}</span>: {req.message}
                    </p>
                    {req.status === 'pending' && (
                      <div className="mt-3 flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleRespondRequest(req.id, 'accepted')}
                          className="inline-flex items-center gap-1 px-3.5 py-2 rounded-lg bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 hover:bg-emerald-500/30 text-xs font-semibold min-h-[38px]"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>Accept</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRespondRequest(req.id, 'rejected')}
                          className="px-3.5 py-2 rounded-lg border border-[#B69CFF]/25 text-xs font-semibold text-[#CBBCE3] hover:text-[#F8F3FF] min-h-[38px]"
                        >
                          Decline
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-2xl aurora-glass p-6">
            <h2 className="text-base font-bold text-[#F8F3FF] mb-4">Sent Invitations & Requests</h2>
            {outgoing.length === 0 ? (
              <p className="text-sm text-[#CBBCE3]">You have not sent any collaboration requests yet.</p>
            ) : (
              <div className="space-y-4">
                {outgoing.map((req) => (
                  <div key={req.id} className="pb-4 border-b border-[#B69CFF]/15 last:border-b-0 last:pb-0">
                    <div className="flex items-center justify-between text-xs text-[#CBBCE3]">
                      <span>To {req.receiver?.fullName || 'Student'}</span>
                      <span className="capitalize font-semibold text-[#B69CFF]">{req.status}</span>
                    </div>
                    <p className="text-sm font-semibold text-[#F8F3FF] mt-1">{req.projectTitle}</p>
                    <p className="text-xs text-[#CBBCE3] mt-0.5">{req.message}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Invite Student Modal */}
      {inviteTarget && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center bg-[#120A1B]/75 backdrop-blur-sm p-4">
          <form onSubmit={handleSendInvite} className="aurora-glass-elevated rounded-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-[#F8F3FF]">Invite {inviteTarget.fullName}</h3>
              <button type="button" onClick={() => setInviteTarget(null)} className="p-2 text-[#CBBCE3] hover:text-[#F8F3FF]">
                <X className="w-4 h-4" />
              </button>
            </div>
            {myOwnedProjects.length > 0 ? (
              <div>
                <label className="block text-xs font-semibold text-[#F8F3FF] mb-1.5">Select Your Project Team</label>
                <select
                  value={inviteProjectId}
                  onChange={(e) => setInviteProjectId(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#B69CFF]/25 bg-[#21152F]/80 text-sm text-[#F8F3FF] focus:outline-none focus:border-[#B69CFF]"
                >
                  {myOwnedProjects.map((p) => (
                    <option key={p.id} value={String(p.id)}>
                      {p.title}
                    </option>
                  ))}
                  <option value="">General Collaboration</option>
                </select>
              </div>
            ) : (
              <div>
                <label className="block text-xs font-semibold text-[#F8F3FF] mb-1.5">Project or Hackathon Title</label>
                <input
                  type="text"
                  required
                  value={inviteProjectTitle}
                  onChange={(e) => setInviteProjectTitle(e.target.value)}
                  placeholder="ForgeHack AI Team"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#B69CFF]/25 bg-[#21152F]/80 text-sm text-[#F8F3FF] placeholder:text-[#9D8CB8] focus:outline-none focus:border-[#B69CFF]"
                />
              </div>
            )}
            <div>
              <label className="block text-xs font-semibold text-[#F8F3FF] mb-1.5">Personal Note</label>
              <textarea
                rows={3}
                value={inviteMessage}
                onChange={(e) => setInviteMessage(e.target.value)}
                placeholder="Tell them what role or skills you're excited to collaborate on..."
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#B69CFF]/25 bg-[#21152F]/80 text-sm text-[#F8F3FF] placeholder:text-[#9D8CB8] focus:outline-none focus:border-[#B69CFF]"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setInviteTarget(null)}
                className="px-4 py-2 rounded-xl border border-[#B69CFF]/25 text-xs font-semibold text-[#CBBCE3] hover:text-[#F8F3FF]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-xl bg-gradient-to-r from-[#FF7867] to-[#FFB477] text-[#21152F] text-xs font-semibold"
              >
                Send Invitation
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Create Project Team Modal */}
      {createTeamOpen && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center bg-[#120A1B]/75 backdrop-blur-sm p-4">
          <form onSubmit={handleCreateTeam} className="aurora-glass-elevated rounded-2xl max-w-lg w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-[#F8F3FF]">Create a Project Team</h3>
              <button type="button" onClick={() => setCreateTeamOpen(false)} className="p-2 text-[#CBBCE3] hover:text-[#F8F3FF]">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#F8F3FF] mb-1">Project Title</label>
              <input
                type="text"
                required
                value={teamTitle}
                onChange={(e) => setTeamTitle(e.target.value)}
                placeholder="Smart Lecture Summarizer"
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#B69CFF]/25 bg-[#21152F]/80 text-sm text-[#F8F3FF] placeholder:text-[#9D8CB8] focus:outline-none focus:border-[#B69CFF]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#F8F3FF] mb-1">Description</label>
              <textarea
                rows={3}
                required
                value={teamDesc}
                onChange={(e) => setTeamDesc(e.target.value)}
                placeholder="What are you building and why?"
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#B69CFF]/25 bg-[#21152F]/80 text-sm text-[#F8F3FF] placeholder:text-[#9D8CB8] focus:outline-none focus:border-[#B69CFF]"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#F8F3FF] mb-1">Category</label>
                <select
                  value={teamCat}
                  onChange={(e) => setTeamCat(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl border border-[#B69CFF]/25 bg-[#21152F]/80 text-sm text-[#F8F3FF] focus:outline-none focus:border-[#B69CFF]"
                >
                  <option>Web Development</option>
                  <option>Artificial Intelligence</option>
                  <option>Mobile Applications</option>
                  <option>Healthcare</option>
                  <option>Environment</option>
                  <option>Education</option>
                  <option>Agriculture</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#F8F3FF] mb-1">Team Size</label>
                <input
                  type="number"
                  min={2}
                  max={10}
                  value={teamSize}
                  onChange={(e) => setTeamSize(Number(e.target.value))}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#B69CFF]/25 bg-[#21152F]/80 text-sm text-[#F8F3FF] focus:outline-none focus:border-[#B69CFF]"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#F8F3FF] mb-1">Required Skills (comma separated)</label>
              <input
                type="text"
                value={teamSkills}
                onChange={(e) => setTeamSkills(e.target.value)}
                placeholder="React, FastAPI, UI/UX"
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#B69CFF]/25 bg-[#21152F]/80 text-sm text-[#F8F3FF] placeholder:text-[#9D8CB8] focus:outline-none focus:border-[#B69CFF]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#F8F3FF] mb-1">Collaboration Requirements</label>
              <input
                type="text"
                value={teamNotes}
                onChange={(e) => setTeamNotes(e.target.value)}
                placeholder="Looking for 1 backend developer & 1 designer for 4-week sprint"
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#B69CFF]/25 bg-[#21152F]/80 text-sm text-[#F8F3FF] placeholder:text-[#9D8CB8] focus:outline-none focus:border-[#B69CFF]"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setCreateTeamOpen(false)}
                className="px-4 py-2 rounded-xl border border-[#B69CFF]/25 text-xs font-semibold text-[#CBBCE3] hover:text-[#F8F3FF]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-xl bg-gradient-to-r from-[#FF7867] to-[#FFB477] text-[#21152F] text-xs font-semibold"
              >
                Create Team
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
