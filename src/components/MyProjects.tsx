import React, { useCallback, useEffect, useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  Edit3,
  GraduationCap,
  Plus,
  Rocket,
  Trash2,
  UserMinus,
  Users,
  X,
} from 'lucide-react';
import type { AppRoute, FacultyMentorshipItem, ProjectItem, ProjectTask } from '../types';
import { authFetch } from '../lib/firebase';
import { useAuth } from '../context/AuthContext';
import { useDemo } from '../context/DemoContext';
import { DEMO_PROFILE_BY_ROLE, DEMO_SHOWCASE_PROJECTS } from '../data/demoSampleData';

const TASK_STATUSES: ProjectTask['status'][] = ['To Do', 'In Progress', 'Under Review', 'Completed'];

export function MyProjects({ navigate }: { navigate: (route: AppRoute) => void }) {
  const { profile, toast, confirm } = useAuth();
  const { isDemoMode, demoRole } = useDemo();
  const effectiveProfile = isDemoMode ? DEMO_PROFILE_BY_ROLE[demoRole] || DEMO_PROFILE_BY_ROLE.student : profile;

  const [projects, setProjects] = useState<ProjectItem[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);

  const [createOpen, setCreateOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [projTitle, setProjTitle] = useState('');
  const [projOverview, setProjOverview] = useState('');
  const [projCat, setProjCat] = useState('Web Development');
  const [projStatus, setProjStatus] = useState<'Ideation' | 'In Progress' | 'Completed'>('In Progress');

  // Task creation state
  const [taskTitle, setTaskTitle] = useState('');
  const [taskDue, setTaskDue] = useState('');
  const [taskAssigneeId, setTaskAssigneeId] = useState<string>('');

  // Faculty Mentorship state
  const [facultyList, setFacultyList] = useState<{ id: number; fullName: string; department: string }[]>([]);
  const [mentorshipRequests, setMentorshipRequests] = useState<FacultyMentorshipItem[]>([]);
  const [mentorForm, setMentorForm] = useState({ facultyId: 0, topic: '', message: '' });
  const [sendingMentor, setSendingMentor] = useState(false);

  const loadProjects = useCallback(async () => {
    if (isDemoMode) {
      const demoProj: ProjectItem[] = DEMO_SHOWCASE_PROJECTS.map((p) => ({
        ...p,
        progress: 75,
        tasks: [
          {
            id: 9801,
            projectId: p.id,
            title: 'Deploy ESP32 telemetry collector (DEMO)',
            description: '',
            assigneeId: effectiveProfile?.id ?? 9999,
            assigneeName: effectiveProfile?.fullName || 'Demo Explorer',
            dueDate: '2027-02-12',
            status: 'Completed',
            createdAt: new Date().toISOString(),
          },
          {
            id: 9802,
            projectId: p.id,
            title: 'Add threshold alert rules (DEMO)',
            description: '',
            assigneeId: effectiveProfile?.id ?? 9999,
            assigneeName: effectiveProfile?.fullName || 'Demo Explorer',
            dueDate: '2027-02-18',
            status: 'In Progress',
            createdAt: new Date().toISOString(),
          },
        ],
        members: [
          {
            id: 9811,
            projectId: p.id,
            userId: p.ownerId,
            role: 'Project Lead',
            profile: DEMO_PROFILE_BY_ROLE.student,
          },
        ],
      }));
      setProjects(demoProj);
      setSelectedId(demoProj[0]?.id ?? null);
      setFacultyList([
        { id: 9996, fullName: 'Dr. Kavita Iyer (DEMO)', department: 'Computer Science & AI' },
      ]);
      setMentorshipRequests([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    try {
      const [projRes, facRes, mentRes] = await Promise.all([
        authFetch('/api/projects/mine'),
        authFetch('/api/student/faculty-directory'),
        authFetch('/api/student/mentorship-requests'),
      ]);
      if (projRes.ok) {
        const d = await projRes.json();
        const list: ProjectItem[] = d.projects || [];
        setProjects(list);
        if (list.length > 0 && (!selectedId || !list.some((p) => p.id === selectedId))) {
          setSelectedId(list[0].id);
        } else if (list.length === 0) {
          setSelectedId(null);
        }
      }
      if (facRes.ok) {
        const fd = await facRes.json();
        setFacultyList(fd.faculty || []);
      }
      if (mentRes.ok) {
        const md = await mentRes.json();
        setMentorshipRequests(md.requests || []);
      }
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to load projects', 'error');
    } finally {
      setLoading(false);
    }
  }, [isDemoMode, effectiveProfile?.id, effectiveProfile?.fullName, selectedId, toast]);

  useEffect(() => {
    loadProjects();
  }, [loadProjects]);

  const activeProject = projects.find((p) => p.id === selectedId) || null;

  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isDemoMode) {
      toast('Demo Mode: Sign in with a real account to save projects.', 'info');
      setCreateOpen(false);
      return;
    }
    if (!projTitle.trim()) return;
    try {
      const res = await authFetch('/api/projects', {
        method: 'POST',
        body: JSON.stringify({
          title: projTitle.trim(),
          overview: projOverview.trim(),
          category: projCat,
          status: projStatus,
        }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Could not create project');
      toast('Project created!', 'success');
      setCreateOpen(false);
      setProjTitle('');
      setProjOverview('');
      await loadProjects();
      setSelectedId(d.project.id);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Create failed', 'error');
    }
  };

  const handleEditProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeProject || isDemoMode) return;
    try {
      const res = await authFetch(`/api/projects/${activeProject.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          title: projTitle.trim(),
          overview: projOverview.trim(),
          category: projCat,
          status: projStatus,
        }),
      });
      if (!res.ok) throw new Error('Update failed');
      toast('Project updated!', 'success');
      setEditOpen(false);
      await loadProjects();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Update failed', 'error');
    }
  };

  const handleDeleteProject = async (proj: ProjectItem) => {
    if (isDemoMode) return;
    const ok = await confirm({
      title: `Delete "${proj.title}"?`,
      message: 'All tasks and roadmap data inside this project will be removed permanently.',
      confirmLabel: 'Delete Project',
      destructive: true,
    });
    if (!ok) return;
    try {
      const res = await authFetch(`/api/projects/${proj.id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('Delete failed');
      toast('Project deleted.', 'info');
      setSelectedId(null);
      await loadProjects();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Delete failed', 'error');
    }
  };

  const handleTogglePublishShowcase = async (proj: ProjectItem) => {
    if (isDemoMode) {
      toast('Demo Mode: Sign in to publish projects to the live showcase.', 'info');
      return;
    }
    try {
      const res = await authFetch(`/api/projects/${proj.id}`, {
        method: 'PUT',
        body: JSON.stringify({ isPublishedToShowcase: !proj.isPublishedToShowcase }),
      });
      if (!res.ok) throw new Error('Update failed');
      toast(
        !proj.isPublishedToShowcase ? 'Published to Project Showcase!' : 'Removed from public Showcase.',
        'success',
      );
      await loadProjects();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to update showcase status', 'error');
    }
  };

  const handleAddTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeProject || !taskTitle.trim()) return;
    if (isDemoMode) {
      toast('Demo Mode: Sign in to add persistent project tasks.', 'info');
      return;
    }
    const assignee = activeProject.members?.find((m) => String(m.userId) === taskAssigneeId);
    try {
      const res = await authFetch(`/api/projects/${activeProject.id}/tasks`, {
        method: 'POST',
        body: JSON.stringify({
          title: taskTitle.trim(),
          dueDate: taskDue,
          assigneeId: assignee ? assignee.userId : effectiveProfile?.id,
          assigneeName: assignee?.profile?.fullName || effectiveProfile?.fullName || 'Project Lead',
          status: 'To Do',
        }),
      });
      if (!res.ok) throw new Error('Could not add task');
      setTaskTitle('');
      setTaskDue('');
      toast('Task added to board.', 'success');
      await loadProjects();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to create task', 'error');
    }
  };

  const handleTaskStatusChange = async (taskId: number, nextStatus: ProjectTask['status']) => {
    if (isDemoMode) {
      toast('Demo Mode: Sign in to update task status in the database.', 'info');
      return;
    }
    try {
      const res = await authFetch(`/api/tasks/${taskId}`, {
        method: 'PUT',
        body: JSON.stringify({ status: nextStatus }),
      });
      if (!res.ok) throw new Error('Could not update task');
      await loadProjects();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Task update failed', 'error');
    }
  };

  const handleDeleteTask = async (taskId: number) => {
    if (isDemoMode) return;
    try {
      const res = await authFetch(`/api/tasks/${taskId}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('Could not delete task');
      toast('Task removed.', 'info');
      await loadProjects();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Delete failed', 'error');
    }
  };

  const handleRemoveMember = async (memberUserId: number, memberName: string) => {
    if (!activeProject || isDemoMode) return;
    const isSelf = memberUserId === effectiveProfile?.id;
    const ok = await confirm({
      title: isSelf ? `Leave "${activeProject.title}"?` : `Remove ${memberName}?`,
      message: isSelf ? 'You will no longer have access to this team board.' : 'They will be removed from the project team.',
      confirmLabel: isSelf ? 'Leave Team' : 'Remove Member',
      destructive: true,
    });
    if (!ok) return;
    try {
      const res = await authFetch(`/api/projects/${activeProject.id}/members/${memberUserId}`, {
        method: 'DELETE',
      });
      if (!res.ok) throw new Error('Could not update team');
      toast(isSelf ? 'You left the team.' : 'Team member removed.', 'info');
      await loadProjects();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Update failed', 'error');
    }
  };

  const handleRequestMentor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isDemoMode) {
      toast('Demo Mode: Sign in with a verified student account to request Faculty mentorship.', 'info');
      return;
    }
    if (!mentorForm.facultyId || !mentorForm.topic.trim()) {
      toast('Select a faculty mentor and enter your topic.', 'error');
      return;
    }
    setSendingMentor(true);
    try {
      const res = await authFetch('/api/student/mentorship-requests', {
        method: 'POST',
        body: JSON.stringify({
          facultyId: mentorForm.facultyId,
          projectId: activeProject?.id || null,
          topic: mentorForm.topic.trim(),
          message: mentorForm.message.trim(),
        }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast(d.error || 'Could not submit mentorship request', 'error');
        return;
      }
      toast('Mentorship request sent to Faculty!', 'success');
      setMentorForm({ facultyId: 0, topic: '', message: '' });
      await loadProjects();
    } catch {
      toast('Failed to send mentorship request.', 'error');
    } finally {
      setSendingMentor(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#FFB477]">Workspace Execution</p>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#F8F3FF] mt-1">My Projects</h1>
          <p className="text-sm text-[#CBBCE3] mt-1">
            Manage saved IdeaForge AI blueprints, sprint tasks, deadlines, and team collaborators.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => navigate('/ideaforge')}
            className="px-4 py-2.5 rounded-xl border border-[#B69CFF]/25 bg-[#21152F]/70 hover:bg-[#302044] text-xs sm:text-sm font-semibold text-[#F8F3FF] whitespace-nowrap min-h-[44px]"
          >
            Generate With AI
          </button>
          <button
            type="button"
            onClick={() => {
              setProjTitle('');
              setProjOverview('');
              setProjCat('Web Development');
              setProjStatus('In Progress');
              setCreateOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#FF7867] to-[#FFB477] hover:brightness-105 text-[#21152F] text-xs sm:text-sm font-semibold whitespace-nowrap min-h-[44px]"
          >
            <Plus className="w-4 h-4" />
            <span>New Project</span>
          </button>
        </div>
      </div>

      {loading ? (
        <div className="h-80 rounded-2xl aurora-glass animate-pulse" />
      ) : projects.length === 0 ? (
        <div className="rounded-2xl aurora-glass p-10 text-center">
          <h2 className="text-base font-bold text-[#F8F3FF]">No projects yet</h2>
          <p className="text-sm text-[#CBBCE3] mt-1">
            Generate a structured plan with IdeaForge AI or start a manual project to track tasks.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left Project List */}
          <div className="lg:col-span-4 space-y-3">
            {projects.map((p) => {
              const active = p.id === activeProject?.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setSelectedId(p.id)}
                  className={`w-full text-left rounded-2xl border p-4 transition-colors ${
                    active
                      ? 'aurora-glass-elevated border-[#B69CFF]/60'
                      : 'aurora-glass border-[#B69CFF]/18 hover:border-[#B69CFF]/45'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs text-[#CBBCE3]">
                    <span className="font-semibold text-[#FFB477]">
                      {p.isAiGenerated ? 'IdeaForge AI' : p.category}
                    </span>
                    <span className="font-mono tabular-nums font-semibold text-[#B69CFF]">{p.progress ?? 0}%</span>
                  </div>
                  <h3 className="text-sm font-bold text-[#F8F3FF] mt-1 truncate">{p.title}</h3>
                  <div className="mt-2.5 h-1.5 rounded-full bg-[#21152F] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[#B69CFF] via-[#FF7867] to-[#FFB477]"
                      style={{ width: `${p.progress ?? 0}%` }}
                    />
                  </div>
                </button>
              );
            })}
          </div>

          {/* Right Active Project Board */}
          {activeProject && (
            <div className="lg:col-span-8 space-y-6">
              <div className="rounded-2xl aurora-glass p-6">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                  <div>
                    <div className="text-xs text-[#FFB477] font-semibold">
                      {activeProject.category} · {activeProject.status}
                      {activeProject.isPublishedToShowcase ? ' · Published in Showcase' : ''}
                    </div>
                    <h2 className="text-xl font-bold text-[#F8F3FF] mt-1">{activeProject.title}</h2>
                    <p className="text-sm text-[#CBBCE3] mt-2 leading-relaxed">{activeProject.overview}</p>
                  </div>

                  {!isDemoMode && activeProject.ownerId === effectiveProfile?.id && (
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleTogglePublishShowcase(activeProject)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border ${
                          activeProject.isPublishedToShowcase
                            ? 'bg-emerald-500/15 border-emerald-400/35 text-emerald-300'
                            : 'border-[#B69CFF]/25 bg-[#21152F]/70 text-[#F8F3FF] hover:bg-[#302044]'
                        }`}
                      >
                        <Rocket className="w-3.5 h-3.5" />
                        <span>{activeProject.isPublishedToShowcase ? 'In Showcase' : 'Publish to Showcase'}</span>
                      </button>
                      <button
                        type="button"
                        aria-label="Edit project"
                        onClick={() => {
                          setProjTitle(activeProject.title);
                          setProjOverview(activeProject.overview);
                          setProjCat(activeProject.category);
                          setProjStatus(activeProject.status);
                          setEditOpen(true);
                        }}
                        className="p-2 rounded-xl border border-[#B69CFF]/25 bg-[#21152F]/70 text-[#F8F3FF] hover:bg-[#302044]"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        aria-label="Delete project"
                        onClick={() => handleDeleteProject(activeProject)}
                        className="p-2 rounded-xl border border-[#FF7867]/35 bg-[#FF7867]/10 text-[#FF7867] hover:bg-[#FF7867]/20"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                </div>

                {/* Progress Indicator */}
                <div className="mt-5 pt-4 border-t border-[#B69CFF]/15">
                  <div className="flex items-center justify-between text-xs mb-1.5">
                    <span className="font-semibold text-[#F8F3FF]">Project Completion</span>
                    <span className="font-mono tabular-nums font-bold text-[#FFB477]">
                      {activeProject.progress ?? 0}%
                    </span>
                  </div>
                  <div className="h-2.5 rounded-full bg-[#21152F] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[#B69CFF] via-[#FF7867] to-[#FFB477] transition-all"
                      style={{ width: `${activeProject.progress ?? 0}%` }}
                    />
                  </div>
                </div>
              </div>

              {/* Tasks & Checklist */}
              <div className="rounded-2xl aurora-glass p-6 space-y-4">
                <h3 className="text-base font-bold text-[#F8F3FF]">Project Tasks & Milestones</h3>

                <form onSubmit={handleAddTask} className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                  <input
                    type="text"
                    required
                    value={taskTitle}
                    onChange={(e) => setTaskTitle(e.target.value)}
                    placeholder="Add a new task or milestone..."
                    className="sm:col-span-5 px-3.5 py-2 rounded-xl border border-[#B69CFF]/25 bg-[#21152F]/75 text-xs sm:text-sm text-[#F8F3FF] placeholder:text-[#9D8CB8] focus:outline-none focus:border-[#B69CFF]"
                  />
                  <input
                    type="date"
                    aria-label="Task deadline"
                    value={taskDue}
                    onChange={(e) => setTaskDue(e.target.value)}
                    className="sm:col-span-3 px-3 py-2 rounded-xl border border-[#B69CFF]/25 bg-[#21152F]/75 text-xs sm:text-sm text-[#F8F3FF] focus:outline-none focus:border-[#B69CFF]"
                  />
                  <select
                    aria-label="Assign task"
                    value={taskAssigneeId}
                    onChange={(e) => setTaskAssigneeId(e.target.value)}
                    className="sm:col-span-2 px-2.5 py-2 rounded-xl border border-[#B69CFF]/25 bg-[#21152F]/75 text-xs text-[#F8F3FF] focus:outline-none focus:border-[#B69CFF]"
                  >
                    <option value="">Assign self</option>
                    {activeProject.members?.map((m) => (
                      <option key={m.id} value={String(m.userId)}>
                        {m.profile?.fullName || 'Member'}
                      </option>
                    ))}
                  </select>
                  <button
                    type="submit"
                    className="sm:col-span-2 px-3 py-2 rounded-xl bg-gradient-to-r from-[#B69CFF] to-[#FFB477] text-[#21152F] text-xs font-semibold whitespace-nowrap min-h-[38px]"
                  >
                    Add Task
                  </button>
                </form>

                {!activeProject.tasks || activeProject.tasks.length === 0 ? (
                  <p className="text-xs text-[#CBBCE3] py-4">No tasks yet. Add your first task above.</p>
                ) : (
                  <div className="divide-y divide-[#B69CFF]/15">
                    {activeProject.tasks.map((task) => (
                      <div key={task.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="flex items-start gap-2.5 min-w-0">
                          <CheckCircle2
                            className={`w-4 h-4 shrink-0 mt-0.5 ${
                              task.status === 'Completed' ? 'text-emerald-400' : 'text-[#9D8CB8]'
                            }`}
                          />
                          <div className="min-w-0">
                            <p
                              className={`text-sm font-medium ${
                                task.status === 'Completed' ? 'line-through text-[#9D8CB8]' : 'text-[#F8F3FF]'
                              }`}
                            >
                              {task.title}
                            </p>
                            <div className="text-xs text-[#CBBCE3] flex flex-wrap items-center gap-2 mt-0.5">
                              <span>{task.assigneeName}</span>
                              {task.dueDate && (
                                <span className="inline-flex items-center gap-1 font-mono tabular-nums text-[#FFB477]">
                                  <Calendar className="w-3 h-3" />
                                  {task.dueDate}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <select
                            aria-label={`Status for ${task.title}`}
                            value={task.status}
                            onChange={(e) =>
                              handleTaskStatusChange(task.id, e.target.value as ProjectTask['status'])
                            }
                            className="px-2.5 py-1.5 rounded-lg border border-[#B69CFF]/25 bg-[#21152F]/75 text-xs font-medium text-[#F8F3FF] focus:outline-none focus:border-[#B69CFF]"
                          >
                            {TASK_STATUSES.map((st) => (
                              <option key={st} value={st}>
                                {st}
                              </option>
                            ))}
                          </select>
                          {!isDemoMode && activeProject.ownerId === effectiveProfile?.id && (
                            <button
                              type="button"
                              aria-label="Delete task"
                              onClick={() => handleDeleteTask(task.id)}
                              className="p-1.5 text-[#CBBCE3] hover:text-[#FF7867]"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Team Members & Roadmap */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <div className="rounded-2xl aurora-glass p-5">
                  <div className="flex items-center justify-between mb-3">
                    <h3 className="text-sm font-bold text-[#F8F3FF] flex items-center gap-2">
                      <Users className="w-4 h-4 text-[#FFB477]" />
                      <span>Team Members</span>
                    </h3>
                    <button
                      type="button"
                      onClick={() => navigate('/teamup')}
                      className="text-xs font-semibold text-[#B69CFF] hover:text-[#F8F3FF]"
                    >
                      Invite via TeamUp
                    </button>
                  </div>
                  <div className="space-y-2.5">
                    {activeProject.members?.map((m) => (
                      <div key={m.id} className="flex items-center justify-between text-xs">
                        <div>
                          <p className="font-semibold text-[#F8F3FF]">{m.profile?.fullName || 'Team Member'}</p>
                          <p className="text-[#CBBCE3]">{m.role}</p>
                        </div>
                        {!isDemoMode &&
                          m.userId !== activeProject.ownerId &&
                          (activeProject.ownerId === effectiveProfile?.id || m.userId === effectiveProfile?.id) && (
                            <button
                              type="button"
                              onClick={() => handleRemoveMember(m.userId, m.profile?.fullName || 'member')}
                              className="inline-flex items-center gap-1 text-[#FF7867] hover:underline"
                            >
                              <UserMinus className="w-3.5 h-3.5" />
                              <span>{m.userId === effectiveProfile?.id ? 'Leave' : 'Remove'}</span>
                            </button>
                          )}
                      </div>
                    ))}
                  </div>
                </div>

                <div className="rounded-2xl aurora-glass p-5">
                  <h3 className="text-sm font-bold text-[#F8F3FF] mb-3">Project Timeline</h3>
                  {activeProject.roadmap.length === 0 ? (
                    <p className="text-xs text-[#CBBCE3]">
                      AI-generated projects include phased roadmap milestones automatically.
                    </p>
                  ) : (
                    <div className="space-y-2.5">
                      {activeProject.roadmap.map((phase) => (
                        <div key={phase.phase} className="text-xs">
                          <div className="flex justify-between font-semibold text-[#F8F3FF]">
                            <span>{phase.phase}</span>
                            <span className="font-mono text-[#FFB477]">{phase.duration}</span>
                          </div>
                          <p className="text-[#CBBCE3] mt-0.5">{phase.deliverables.join(' · ')}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Faculty Mentorship & Academic Supervision */}
              <div className="rounded-2xl aurora-glass p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-[#F8F3FF] flex items-center gap-2">
                      <GraduationCap className="w-4 h-4 text-[#B69CFF]" /> Request Faculty Mentor
                    </h3>
                    <p className="text-xs text-[#CBBCE3] mt-0.5">
                      Connect with verified faculty members at your college for architecture reviews and project mentorship.
                    </p>
                  </div>
                </div>

                {facultyList.length === 0 ? (
                  <p className="text-xs text-[#CBBCE3]">
                    No verified faculty mentors are listed for your college yet. Confirm your verified college in Profile or ask your College Admin to approve Faculty accounts.
                  </p>
                ) : (
                  <form onSubmit={handleRequestMentor} className="grid sm:grid-cols-12 gap-2.5">
                    <select
                      value={mentorForm.facultyId}
                      onChange={(e) => setMentorForm((p) => ({ ...p, facultyId: Number(e.target.value) }))}
                      className="sm:col-span-4 px-3 py-2 rounded-xl border border-[#B69CFF]/25 bg-[#21152F]/75 text-xs text-[#F8F3FF] focus:outline-none focus:border-[#B69CFF]"
                    >
                      <option value={0}>Select faculty mentor...</option>
                      {facultyList.map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.fullName} {f.department ? `(${f.department})` : ''}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      required
                      placeholder="Topic / milestone review request..."
                      value={mentorForm.topic}
                      onChange={(e) => setMentorForm((p) => ({ ...p, topic: e.target.value }))}
                      className="sm:col-span-5 px-3 py-2 rounded-xl border border-[#B69CFF]/25 bg-[#21152F]/75 text-xs text-[#F8F3FF] placeholder:text-[#9D8CB8] focus:outline-none focus:border-[#B69CFF]"
                    />
                    <button
                      type="submit"
                      disabled={sendingMentor}
                      className="sm:col-span-3 px-4 py-2 rounded-xl bg-gradient-to-r from-[#B69CFF] to-[#FFB477] text-[#21152F] text-xs font-semibold disabled:opacity-60"
                    >
                      {sendingMentor ? 'Sending...' : 'Request Mentor'}
                    </button>
                    <input
                      type="text"
                      placeholder="Optional context or preferred meeting slot..."
                      value={mentorForm.message}
                      onChange={(e) => setMentorForm((p) => ({ ...p, message: e.target.value }))}
                      className="sm:col-span-12 px-3 py-2 rounded-xl border border-[#B69CFF]/25 bg-[#21152F]/75 text-xs text-[#F8F3FF] placeholder:text-[#9D8CB8] focus:outline-none focus:border-[#B69CFF]"
                    />
                  </form>
                )}

                {mentorshipRequests.length > 0 && (
                  <div className="pt-3 border-t border-[#B69CFF]/15 space-y-2 text-xs">
                    <p className="font-semibold text-[#F8F3FF]">My Mentorship Requests</p>
                    {mentorshipRequests.map((mr) => (
                      <div key={mr.id} className="rounded-xl bg-[#21152F]/65 border border-[#B69CFF]/15 p-3 flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="font-semibold text-[#F8F3FF]">
                            {mr.topic} <span className="font-normal text-[#CBBCE3]">· {mr.facultyName || 'Faculty Mentor'}</span>
                          </p>
                          {mr.responseNotes && <p className="text-[#CBBCE3] mt-0.5">Faculty note: {mr.responseNotes}</p>}
                        </div>
                        <span className="capitalize font-semibold text-[#FFB477]">{mr.status}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Create / Edit Project Modal */}
      {(createOpen || editOpen) && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center bg-[#120A1B]/75 backdrop-blur-sm p-4">
          <form
            onSubmit={editOpen ? handleEditProject : handleCreateProject}
            className="aurora-glass-elevated rounded-2xl max-w-md w-full p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-[#F8F3FF]">
                {editOpen ? 'Edit Project Details' : 'Create New Project'}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setCreateOpen(false);
                  setEditOpen(false);
                }}
                className="p-2 text-[#CBBCE3] hover:text-[#F8F3FF]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#F8F3FF] mb-1">Project Title</label>
              <input
                type="text"
                required
                value={projTitle}
                onChange={(e) => setProjTitle(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#B69CFF]/25 bg-[#21152F]/80 text-sm text-[#F8F3FF] focus:outline-none focus:border-[#B69CFF]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#F8F3FF] mb-1">Description</label>
              <textarea
                rows={3}
                value={projOverview}
                onChange={(e) => setProjOverview(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#B69CFF]/25 bg-[#21152F]/80 text-sm text-[#F8F3FF] focus:outline-none focus:border-[#B69CFF]"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#F8F3FF] mb-1">Category</label>
                <select
                  value={projCat}
                  onChange={(e) => setProjCat(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl border border-[#B69CFF]/25 bg-[#21152F]/80 text-sm text-[#F8F3FF] focus:outline-none focus:border-[#B69CFF]"
                >
                  <option>Web Development</option>
                  <option>Artificial Intelligence</option>
                  <option>Mobile Applications</option>
                  <option>Healthcare</option>
                  <option>Education</option>
                  <option>Environment</option>
                  <option>Agriculture</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#F8F3FF] mb-1">Status</label>
                <select
                  value={projStatus}
                  onChange={(e) => setProjStatus(e.target.value as 'Ideation' | 'In Progress' | 'Completed')}
                  className="w-full px-3 py-2.5 rounded-xl border border-[#B69CFF]/25 bg-[#21152F]/80 text-sm text-[#F8F3FF] focus:outline-none focus:border-[#B69CFF]"
                >
                  <option value="Ideation">Ideation</option>
                  <option value="In Progress">In Progress</option>
                  <option value="Completed">Completed</option>
                </select>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  setCreateOpen(false);
                  setEditOpen(false);
                }}
                className="px-4 py-2 rounded-xl border border-[#B69CFF]/25 text-xs font-semibold text-[#CBBCE3] hover:text-[#F8F3FF]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-xl bg-gradient-to-r from-[#FF7867] to-[#FFB477] text-[#21152F] text-xs font-semibold"
              >
                {editOpen ? 'Save Changes' : 'Create Project'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
