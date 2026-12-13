import React, { useCallback, useEffect, useState } from 'react';
import {
  Bookmark,
  ExternalLink,
  Flag,
  Github,
  Heart,
  Plus,
  Rocket,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { ProjectItem } from '../types';
import { authFetch } from '../lib/firebase';
import { useAuth } from '../context/AuthContext';
import { useDemo } from '../context/DemoContext';
import { DEMO_PROFILE_BY_ROLE, DEMO_SHOWCASE_PROJECTS } from '../data/demoSampleData';

const CATEGORIES = [
  'All',
  'Artificial Intelligence',
  'Web Development',
  'Mobile Applications',
  'Healthcare',
  'Environment',
  'Agriculture',
  'Education',
  'Social Impact',
];

export function ProjectShowcase() {
  const { profile, toast, confirm } = useAuth();
  const { isDemoMode, demoRole } = useDemo();
  const effectiveProfile = isDemoMode ? DEMO_PROFILE_BY_ROLE[demoRole] || DEMO_PROFILE_BY_ROLE.student : profile;

  const [projects, setProjects] = useState<ProjectItem[]>([]);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('All');
  const [sort, setSort] = useState<'trending' | 'recent'>('trending');
  const [loading, setLoading] = useState(true);

  const [selected, setSelected] = useState<ProjectItem | null>(null);
  const [publishOpen, setPublishOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [reportTarget, setReportTarget] = useState<ProjectItem | null>(null);
  const [reportReason, setReportReason] = useState('');

  // Form state
  const [title, setTitle] = useState('');
  const [overview, setOverview] = useState('');
  const [formCat, setFormCat] = useState('Web Development');
  const [status, setStatus] = useState<'Ideation' | 'In Progress' | 'Completed'>('Completed');
  const [techStackText, setTechStackText] = useState('');
  const [demoUrl, setDemoUrl] = useState('');
  const [githubUrl, setGithubUrl] = useState('');
  const [coverImageUrl, setCoverImageUrl] = useState('');
  const [uploadingImg, setUploadingImg] = useState(false);

  const loadProjects = useCallback(async () => {
    if (isDemoMode) {
      const q = search.trim().toLowerCase();
      setProjects(
        DEMO_SHOWCASE_PROJECTS.filter((p) => {
          const catOk = category === 'All' || p.category === category;
          const qOk = !q || p.title.toLowerCase().includes(q) || p.overview.toLowerCase().includes(q);
          return catOk && qOk;
        }),
      );
      setLoading(false);
      return;
    }

    setLoading(true);
    try {
      const res = await authFetch(
        `/api/showcase?search=${encodeURIComponent(search)}&category=${encodeURIComponent(category)}&sort=${sort}`,
      );
      if (res.ok) {
        const d = await res.json();
        setProjects(d.projects || []);
      }
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to load showcase', 'error');
    } finally {
      setLoading(false);
    }
  }, [isDemoMode, search, category, sort, toast]);

  useEffect(() => {
    loadProjects();
  }, [loadProjects]);

  const handleImageUpload = async (file: File) => {
    if (isDemoMode) {
      toast('Demo Mode: Sign in to upload cover images.', 'info');
      return;
    }
    setUploadingImg(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await authFetch('/api/uploads', {
        method: 'POST',
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Image upload failed');
      setCoverImageUrl(data.url);
      toast('Project cover image uploaded!', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Image upload failed', 'error');
    } finally {
      setUploadingImg(false);
    }
  };

  const resetForm = () => {
    setEditingId(null);
    setTitle('');
    setOverview('');
    setFormCat('Web Development');
    setStatus('Completed');
    setTechStackText('');
    setDemoUrl('');
    setGithubUrl('');
    setCoverImageUrl('');
  };

  const openEditModal = (proj: ProjectItem) => {
    setEditingId(proj.id);
    setTitle(proj.title);
    setOverview(proj.overview);
    setFormCat(proj.category);
    setStatus(proj.status);
    setTechStackText(proj.techStack.join(', '));
    setDemoUrl(proj.demoUrl);
    setGithubUrl(proj.githubUrl);
    setCoverImageUrl(proj.coverImageUrl);
    setSelected(null);
    setPublishOpen(true);
  };

  const handlePublishSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isDemoMode) {
      toast('Demo Mode: Sign in to publish projects to the live showcase.', 'info');
      setPublishOpen(false);
      return;
    }
    if (!title.trim() || !overview.trim()) {
      toast('Project title and description are required.', 'error');
      return;
    }
    try {
      const payload = {
        title: title.trim(),
        overview: overview.trim(),
        category: formCat,
        status,
        techStack: techStackText
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        demoUrl: demoUrl.trim(),
        githubUrl: githubUrl.trim(),
        coverImageUrl: coverImageUrl.trim(),
        isPublishedToShowcase: true,
      };
      const url = editingId ? `/api/projects/${editingId}` : '/api/projects';
      const method = editingId ? 'PUT' : 'POST';
      const res = await authFetch(url, { method, body: JSON.stringify(payload) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to save project');
      toast(editingId ? 'Showcase project updated!' : 'Project published to Showcase!', 'success');
      setPublishOpen(false);
      resetForm();
      await loadProjects();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Save failed', 'error');
    }
  };

  const handleLike = async (projId: number) => {
    if (isDemoMode) {
      toast('Demo Mode: Sign in to appreciate showcase projects.', 'info');
      return;
    }
    try {
      const res = await authFetch(`/api/showcase/${projId}/like`, { method: 'POST' });
      if (!res.ok) throw new Error('Failed to like project');
      await loadProjects();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Action failed', 'error');
    }
  };

  const handleBookmark = async (projId: number) => {
    if (isDemoMode) {
      toast('Demo Mode: Sign in to bookmark projects.', 'info');
      return;
    }
    try {
      const res = await authFetch('/api/bookmarks/toggle', {
        method: 'POST',
        body: JSON.stringify({ targetType: 'project', targetId: projId }),
      });
      if (!res.ok) throw new Error('Failed to update bookmark');
      const d = await res.json();
      toast(d.bookmarked ? 'Project bookmarked.' : 'Bookmark removed.', 'info');
      await loadProjects();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Bookmark failed', 'error');
    }
  };

  const handleDelete = async (proj: ProjectItem) => {
    if (isDemoMode) return;
    const ok = await confirm({
      title: `Delete "${proj.title}"?`,
      message: 'This permanently deletes the project and its tasks from CampusForge.',
      confirmLabel: 'Delete Project',
      destructive: true,
    });
    if (!ok) return;
    try {
      const res = await authFetch(`/api/projects/${proj.id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('Delete failed');
      toast('Project deleted.', 'info');
      setSelected(null);
      await loadProjects();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not delete project', 'error');
    }
  };

  const handleSubmitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isDemoMode) {
      toast('Demo Mode: Moderation reports are enabled for signed-in users.', 'info');
      setReportTarget(null);
      return;
    }
    if (!reportTarget || !reportReason.trim()) return;
    try {
      const res = await authFetch('/api/reports', {
        method: 'POST',
        body: JSON.stringify({
          targetType: 'project',
          targetId: reportTarget.id,
          reason: reportReason.trim(),
        }),
      });
      if (!res.ok) throw new Error('Report submission failed');
      toast('Report submitted for administrator review.', 'success');
      setReportTarget(null);
      setReportReason('');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to submit report', 'error');
    }
  };

  const isAdminUser = effectiveProfile?.role === 'platform_admin';

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#FFB477]">Innovation Gallery</p>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#F8F3FF] mt-1">
            Discover What Students Are Building.
          </h1>
          <p className="text-sm text-[#CBBCE3] mt-1">
            Explore student software, robotics, and AI projects with live demos and source repositories.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            resetForm();
            setPublishOpen(true);
          }}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#FF7867] to-[#FFB477] hover:brightness-105 text-[#21152F] text-xs sm:text-sm font-semibold whitespace-nowrap self-start md:self-auto min-h-[44px]"
        >
          <Plus className="w-4 h-4" />
          <span>Publish a Project</span>
        </button>
      </div>

      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                category === cat
                  ? 'bg-[#49264D] border-[#B69CFF]/50 text-[#F8F3FF]'
                  : 'bg-[#21152F]/60 border-[#B69CFF]/20 text-[#CBBCE3] hover:text-[#F8F3FF]'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div className="relative w-56">
            <Search className="w-4 h-4 text-[#B69CFF] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search projects..."
              className="w-full pl-9 pr-3 py-2 rounded-xl bg-[#21152F]/75 border border-[#B69CFF]/25 text-xs sm:text-sm text-[#F8F3FF] placeholder:text-[#9D8CB8] focus:outline-none focus:border-[#B69CFF]"
            />
          </div>
          <select
            aria-label="Sort showcase projects"
            value={sort}
            onChange={(e) => setSort(e.target.value as 'trending' | 'recent')}
            className="px-3 py-2 rounded-xl bg-[#21152F]/75 border border-[#B69CFF]/25 text-xs font-medium text-[#F8F3FF] focus:outline-none focus:border-[#B69CFF]"
          >
            <option value="trending">Trending</option>
            <option value="recent">Newest</option>
          </select>
        </div>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-80 rounded-2xl aurora-glass animate-pulse" />
          ))}
        </div>
      ) : projects.length === 0 ? (
        <div className="rounded-2xl aurora-glass p-10 text-center text-sm text-[#CBBCE3]">
          No showcase projects published yet. Publish your completed project from My Projects or above!
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {projects.map((proj) => {
            const canModify = !isDemoMode && (effectiveProfile?.id === proj.ownerId || isAdminUser);
            return (
              <article
                key={proj.id}
                className="rounded-2xl aurora-glass overflow-hidden flex flex-col justify-between hover:border-[#B69CFF]/45 transition-colors"
              >
                <div>
                  <div className="aspect-[16/10] bg-gradient-to-br from-[#302044] via-[#49264D]/65 to-[#21152F] relative overflow-hidden">
                    {proj.coverImageUrl ? (
                      <img
                        src={proj.coverImageUrl}
                        alt={proj.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-[#B69CFF]">
                        <Rocket className="w-8 h-8" />
                      </div>
                    )}
                    <button
                      type="button"
                      aria-label="Bookmark project"
                      onClick={() => handleBookmark(proj.id)}
                      className="absolute top-3 right-3 p-2 rounded-xl bg-[#21152F]/85 backdrop-blur-md border border-[#B69CFF]/30"
                    >
                      <Bookmark
                        className={`w-4 h-4 ${proj.isBookmarked ? 'fill-[#FF7867] text-[#FF7867]' : 'text-[#CBBCE3]'}`}
                      />
                    </button>
                  </div>

                  <div className="p-5">
                    <div className="text-xs text-[#CBBCE3] flex items-center gap-2">
                      <span className="font-semibold text-[#FFB477]">{proj.category}</span>
                      <span aria-hidden="true">·</span>
                      <span>{proj.status}</span>
                    </div>
                    <h3 className="text-base font-bold text-[#F8F3FF] mt-1.5">{proj.title}</h3>
                    <p className="text-xs text-[#CBBCE3] mt-1.5 line-clamp-2 leading-relaxed">{proj.overview}</p>
                    <p className="text-xs text-[#9D8CB8] mt-3 truncate">
                      By {proj.creator?.fullName || 'Student Innovator'}
                    </p>
                    {proj.techStack.length > 0 && (
                      <p className="text-xs font-mono text-[#B69CFF] mt-1.5 truncate">
                        {proj.techStack.slice(0, 4).join(' · ')}
                      </p>
                    )}
                  </div>
                </div>

                <div className="px-5 pb-5 pt-3 border-t border-[#B69CFF]/15 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleLike(proj.id)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold font-mono tabular-nums ${
                        proj.isLiked
                          ? 'bg-[#FF7867]/20 border-[#FF7867]/45 text-[#FF7867]'
                          : 'border-[#B69CFF]/25 text-[#CBBCE3] hover:text-[#F8F3FF]'
                      }`}
                    >
                      <Heart className={`w-3.5 h-3.5 ${proj.isLiked ? 'fill-[#FF7867]' : ''}`} />
                      <span>{proj.likesCount ?? 0}</span>
                    </button>
                    {canModify && (
                      <button
                        type="button"
                        onClick={() => openEditModal(proj)}
                        className="px-2.5 py-1.5 rounded-lg border border-[#B69CFF]/25 text-xs font-semibold text-[#F8F3FF] hover:bg-[#302044]"
                      >
                        Edit
                      </button>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => setSelected(proj)}
                    className="px-3.5 py-1.5 rounded-xl bg-[#49264D] hover:bg-[#49264D]/90 border border-[#B69CFF]/25 text-xs font-semibold text-[#F8F3FF]"
                  >
                    View Project
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Detail Modal */}
      {selected && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center bg-[#120A1B]/75 backdrop-blur-sm p-4">
          <div className="aurora-glass-elevated rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto">
            {selected.coverImageUrl && (
              <div className="aspect-[16/9] bg-[#302044]">
                <img
                  src={selected.coverImageUrl}
                  alt={selected.title}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
            )}
            <div className="p-6 space-y-4">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <span className="text-xs font-semibold text-[#FFB477]">
                    {selected.category} · {selected.status}
                  </span>
                  <h3 className="text-xl font-bold text-[#F8F3FF] mt-1">{selected.title}</h3>
                  <p className="text-xs text-[#CBBCE3] mt-1">
                    Created by {selected.creator?.fullName || 'Student Team'}
                    {selected.teamMemberNames && selected.teamMemberNames.length > 1
                      ? ` · Team: ${selected.teamMemberNames.join(', ')}`
                      : ''}
                  </p>
                </div>
                <button type="button" onClick={() => setSelected(null)} className="p-2 text-[#CBBCE3] hover:text-[#F8F3FF]">
                  <X className="w-4 h-4" />
                </button>
              </div>

              <p className="text-sm text-[#CBBCE3] leading-relaxed">{selected.overview}</p>
              {selected.techStack.length > 0 && (
                <div className="text-xs">
                  <span className="font-semibold text-[#F8F3FF]">Tech Stack: </span>
                  <span className="font-mono text-[#B69CFF]">{selected.techStack.join(' · ')}</span>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-[#B69CFF]/15">
                <div className="flex flex-wrap items-center gap-2">
                  {selected.demoUrl && (
                    <a
                      href={selected.demoUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-gradient-to-r from-[#FF7867] to-[#FFB477] text-[#21152F] text-xs font-semibold"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>Live Demo</span>
                    </a>
                  )}
                  {selected.githubUrl && (
                    <a
                      href={selected.githubUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#B69CFF]/25 bg-[#21152F]/70 text-[#F8F3FF] text-xs font-semibold"
                    >
                      <Github className="w-3.5 h-3.5 text-[#B69CFF]" />
                      <span>GitHub</span>
                    </a>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  {!isDemoMode && (effectiveProfile?.id === selected.ownerId || isAdminUser) && (
                    <button
                      type="button"
                      onClick={() => handleDelete(selected)}
                      className="inline-flex items-center gap-1 px-3 py-2 rounded-xl text-xs font-semibold text-[#FF7867] hover:bg-[#FF7867]/15"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Delete</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setReportTarget(selected);
                      setSelected(null);
                    }}
                    className="inline-flex items-center gap-1 px-3 py-2 rounded-xl text-xs font-medium text-[#CBBCE3] hover:text-[#FF7867]"
                  >
                    <Flag className="w-3.5 h-3.5" />
                    <span>Report</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Publish / Edit Modal */}
      {publishOpen && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center bg-[#120A1B]/75 backdrop-blur-sm p-4">
          <form
            onSubmit={handlePublishSubmit}
            className="aurora-glass-elevated rounded-2xl max-w-lg w-full max-h-[90vh] overflow-y-auto p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-[#F8F3FF]">
                {editingId ? 'Edit Showcase Project' : 'Publish Project to Showcase'}
              </h3>
              <button type="button" onClick={() => setPublishOpen(false)} className="p-2 text-[#CBBCE3] hover:text-[#F8F3FF]">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#F8F3FF] mb-1">Project Title</label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#B69CFF]/25 bg-[#21152F]/80 text-sm text-[#F8F3FF] focus:outline-none focus:border-[#B69CFF]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#F8F3FF] mb-1">Description</label>
              <textarea
                rows={3}
                required
                value={overview}
                onChange={(e) => setOverview(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#B69CFF]/25 bg-[#21152F]/80 text-sm text-[#F8F3FF] focus:outline-none focus:border-[#B69CFF]"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#F8F3FF] mb-1">Category</label>
                <select
                  value={formCat}
                  onChange={(e) => setFormCat(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl border border-[#B69CFF]/25 bg-[#21152F]/80 text-sm text-[#F8F3FF] focus:outline-none focus:border-[#B69CFF]"
                >
                  {CATEGORIES.filter((c) => c !== 'All').map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#F8F3FF] mb-1">Project Status</label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as 'Ideation' | 'In Progress' | 'Completed')}
                  className="w-full px-3 py-2.5 rounded-xl border border-[#B69CFF]/25 bg-[#21152F]/80 text-sm text-[#F8F3FF] focus:outline-none focus:border-[#B69CFF]"
                >
                  <option value="Ideation">Ideation</option>
                  <option value="In Progress">In Progress</option>
                  <option value="Completed">Completed</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#F8F3FF] mb-1">
                Technology Stack (comma separated)
              </label>
              <input
                type="text"
                value={techStackText}
                onChange={(e) => setTechStackText(e.target.value)}
                placeholder="React, TypeScript, PostgreSQL, Gemini API"
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#B69CFF]/25 bg-[#21152F]/80 text-sm text-[#F8F3FF] placeholder:text-[#9D8CB8] focus:outline-none focus:border-[#B69CFF]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#F8F3FF] mb-1">Live Demo URL</label>
                <input
                  type="url"
                  value={demoUrl}
                  onChange={(e) => setDemoUrl(e.target.value)}
                  placeholder="https://..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#B69CFF]/25 bg-[#21152F]/80 text-sm text-[#F8F3FF] placeholder:text-[#9D8CB8] focus:outline-none focus:border-[#B69CFF]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#F8F3FF] mb-1">GitHub URL (optional)</label>
                <input
                  type="url"
                  value={githubUrl}
                  onChange={(e) => setGithubUrl(e.target.value)}
                  placeholder="https://github.com/..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#B69CFF]/25 bg-[#21152F]/80 text-sm text-[#F8F3FF] placeholder:text-[#9D8CB8] focus:outline-none focus:border-[#B69CFF]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#F8F3FF] mb-1">Project Cover Image</label>
              <div className="flex items-center gap-3">
                <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-[#B69CFF]/25 bg-[#21152F]/70 text-xs font-semibold text-[#F8F3FF] cursor-pointer hover:bg-[#302044]">
                  <Upload className="w-3.5 h-3.5 text-[#B69CFF]" />
                  <span>{uploadingImg ? 'Uploading...' : 'Upload Image (PNG/JPG)'}</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handleImageUpload(f);
                    }}
                  />
                </label>
                {coverImageUrl && <span className="text-xs text-emerald-300 font-medium">Image attached</span>}
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPublishOpen(false)}
                className="px-4 py-2 rounded-xl border border-[#B69CFF]/25 text-xs font-semibold text-[#CBBCE3] hover:text-[#F8F3FF]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-xl bg-gradient-to-r from-[#FF7867] to-[#FFB477] text-[#21152F] text-xs font-semibold"
              >
                {editingId ? 'Save Changes' : 'Publish to Showcase'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Report Modal */}
      {reportTarget && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center bg-[#120A1B]/75 backdrop-blur-sm p-4">
          <form onSubmit={handleSubmitReport} className="aurora-glass-elevated rounded-2xl max-w-md w-full p-6 space-y-4">
            <h3 className="text-base font-bold text-[#F8F3FF]">Report "{reportTarget.title}"</h3>
            <textarea
              rows={3}
              required
              value={reportReason}
              onChange={(e) => setReportReason(e.target.value)}
              placeholder="Explain why this project violates community guidelines..."
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#B69CFF]/25 bg-[#21152F]/80 text-sm text-[#F8F3FF] placeholder:text-[#9D8CB8] focus:outline-none focus:border-[#B69CFF]"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setReportTarget(null)}
                className="px-4 py-2 rounded-xl border border-[#B69CFF]/25 text-xs font-semibold text-[#CBBCE3] hover:text-[#F8F3FF]"
              >
                Cancel
              </button>
              <button type="submit" className="px-4 py-2 rounded-xl bg-[#FF7867] text-[#21152F] text-xs font-semibold">
                Submit Report
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
