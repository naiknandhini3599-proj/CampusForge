import React, { useCallback, useEffect, useState } from 'react';
import {
  Bookmark,
  Download,
  FileText,
  Flag,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { StudyResource } from '../types';
import { authFetch } from '../lib/firebase';
import { useAuth } from '../context/AuthContext';
import { useDemo } from '../context/DemoContext';
import { DEMO_PROFILE_BY_ROLE, DEMO_RESOURCES } from '../data/demoSampleData';

const SUBJECT_CATEGORIES = [
  'All',
  'Computer Engineering',
  'Information Technology',
  'Artificial Intelligence',
  'Electronics',
  'Mathematics',
  'Programming',
  'General Subjects',
];

export function StudyHub() {
  const { profile, toast, confirm } = useAuth();
  const { isDemoMode, demoRole } = useDemo();
  const effectiveProfile = isDemoMode ? DEMO_PROFILE_BY_ROLE[demoRole] || DEMO_PROFILE_BY_ROLE.student : profile;

  const [resources, setResources] = useState<StudyResource[]>([]);
  const [category, setCategory] = useState('All');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);

  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [title, setTitle] = useState('');
  const [formCat, setFormCat] = useState('Computer Engineering');
  const [subject, setSubject] = useState('');
  const [semester, setSemester] = useState('Semester 5');
  const [description, setDescription] = useState('');
  const [pdfFile, setPdfFile] = useState<File | null>(null);

  const [reportTarget, setReportTarget] = useState<StudyResource | null>(null);
  const [reportReason, setReportReason] = useState('');

  const loadResources = useCallback(async () => {
    if (isDemoMode) {
      const q = search.trim().toLowerCase();
      setResources(
        DEMO_RESOURCES.filter((r) => {
          const catOk = category === 'All' || r.category === category;
          const qOk =
            !q ||
            r.title.toLowerCase().includes(q) ||
            r.subject.toLowerCase().includes(q);
          return catOk && qOk;
        }),
      );
      setLoading(false);
      return;
    }

    setLoading(true);
    try {
      const res = await authFetch(
        `/api/resources?category=${encodeURIComponent(category)}&search=${encodeURIComponent(search)}`,
      );
      if (res.ok) {
        const d = await res.json();
        setResources(d.resources || []);
      }
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to load StudyHub', 'error');
    } finally {
      setLoading(false);
    }
  }, [isDemoMode, category, search, toast]);

  useEffect(() => {
    loadResources();
  }, [loadResources]);

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isDemoMode) {
      toast('Demo Mode: Sign in to upload PDF study notes to StudyHub.', 'info');
      setUploadOpen(false);
      return;
    }
    if (!pdfFile) {
      toast('Please select a PDF file to upload.', 'error');
      return;
    }
    if (pdfFile.type !== 'application/pdf' && !pdfFile.name.toLowerCase().endsWith('.pdf')) {
      toast('Only PDF files are permitted in StudyHub.', 'error');
      return;
    }
    if (pdfFile.size > 5 * 1024 * 1024) {
      toast('PDF size must be 5 MB or less.', 'error');
      return;
    }

    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('file', pdfFile);
      const uploadRes = await authFetch('/api/uploads', { method: 'POST', body: fd });
      const uploadData = await uploadRes.json();
      if (!uploadRes.ok) throw new Error(uploadData.error || 'File upload failed');

      const res = await authFetch('/api/resources', {
        method: 'POST',
        body: JSON.stringify({
          title: title.trim(),
          category: formCat,
          subject: subject.trim(),
          semester: semester.trim(),
          description: description.trim(),
          fileId: uploadData.fileId,
          fileName: uploadData.fileName,
          fileSize: uploadData.fileSize,
          mimeType: uploadData.mimeType,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to publish study resource');

      toast('PDF study resource uploaded to StudyHub!', 'success');
      setUploadOpen(false);
      setTitle('');
      setSubject('');
      setDescription('');
      setPdfFile(null);
      await loadResources();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Upload failed', 'error');
    } finally {
      setUploading(false);
    }
  };

  const handleBookmark = async (resourceId: number) => {
    if (isDemoMode) {
      toast('Demo Mode: Sign in to bookmark study notes.', 'info');
      return;
    }
    try {
      const res = await authFetch('/api/bookmarks/toggle', {
        method: 'POST',
        body: JSON.stringify({ targetType: 'resource', targetId: resourceId }),
      });
      if (!res.ok) throw new Error('Failed to update bookmark');
      const d = await res.json();
      toast(d.bookmarked ? 'Resource saved to bookmarks.' : 'Bookmark removed.', 'info');
      await loadResources();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Action failed', 'error');
    }
  };

  const handleDelete = async (resItem: StudyResource) => {
    if (isDemoMode) return;
    const ok = await confirm({
      title: `Delete "${resItem.title}"?`,
      message: 'This removes the PDF note from StudyHub permanently.',
      confirmLabel: 'Delete Resource',
      destructive: true,
    });
    if (!ok) return;
    try {
      const res = await authFetch(`/api/resources/${resItem.id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('Delete failed');
      toast('Resource removed.', 'info');
      await loadResources();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Delete failed', 'error');
    }
  };

  const handleReportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isDemoMode) {
      toast('Demo Mode: Resource reports are enabled for signed-in users.', 'info');
      setReportTarget(null);
      return;
    }
    if (!reportTarget || !reportReason.trim()) return;
    try {
      const res = await authFetch('/api/reports', {
        method: 'POST',
        body: JSON.stringify({
          targetType: 'resource',
          targetId: reportTarget.id,
          reason: reportReason.trim(),
        }),
      });
      if (!res.ok) throw new Error('Failed to submit report');
      toast('Resource reported to administrators for review.', 'success');
      setReportTarget(null);
      setReportReason('');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Report failed', 'error');
    }
  };

  const formatBytes = (bytes: number) => {
    if (!bytes) return 'PDF';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  };

  const isAdminUser = effectiveProfile?.role === 'platform_admin';

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#FFB477]">Academic Resource Library</p>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#F8F3FF] mt-1">StudyHub</h1>
          <p className="text-sm text-[#CBBCE3] mt-1">
            Browse, download, and share original student-authored PDF study guides and lab notes.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setUploadOpen(true)}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#FF7867] to-[#FFB477] hover:brightness-105 text-[#21152F] text-xs sm:text-sm font-semibold whitespace-nowrap self-start md:self-auto min-h-[44px]"
        >
          <Upload className="w-4 h-4" />
          <span>Upload Notes (PDF)</span>
        </button>
      </div>

      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {SUBJECT_CATEGORIES.map((cat) => (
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

        <div className="relative w-full md:w-64 shrink-0">
          <Search className="w-4 h-4 text-[#B69CFF] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search notes or subject..."
            className="w-full pl-9 pr-3 py-2 rounded-xl bg-[#21152F]/75 border border-[#B69CFF]/25 text-xs sm:text-sm text-[#F8F3FF] placeholder:text-[#9D8CB8] focus:outline-none focus:border-[#B69CFF]"
          />
        </div>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-44 rounded-2xl aurora-glass animate-pulse" />
          ))}
        </div>
      ) : resources.length === 0 ? (
        <div className="rounded-2xl aurora-glass p-10 text-center text-sm text-[#CBBCE3]">
          No study resources uploaded yet. Be the first student to upload verified notes!
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {resources.map((r) => {
            const canDelete = !isDemoMode && (effectiveProfile?.id === r.uploaderId || isAdminUser);
            return (
              <div
                key={r.id}
                className="rounded-2xl aurora-glass hover:border-[#B69CFF]/40 p-5 flex flex-col justify-between transition-colors"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#FF7867]/25 to-[#49264D] border border-[#FFB477]/30 text-[#FFB477] flex items-center justify-center shrink-0">
                        <FileText className="w-5 h-5" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs text-[#CBBCE3]">
                          <span className="font-semibold text-[#FFB477]">{r.category}</span> · {r.semester}
                        </div>
                        <h3 className="text-base font-bold text-[#F8F3FF] mt-0.5">{r.title}</h3>
                        <p className="text-xs text-[#9D8CB8] mt-0.5">
                          {r.subject} · Uploaded by {r.uploaderName}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      aria-label="Bookmark resource"
                      onClick={() => handleBookmark(r.id)}
                      className="p-2 rounded-lg border border-[#B69CFF]/25 bg-[#21152F]/60 hover:border-[#B69CFF]/50"
                    >
                      <Bookmark
                        className={`w-4 h-4 ${r.isBookmarked ? 'fill-[#FF7867] text-[#FF7867]' : 'text-[#CBBCE3]'}`}
                      />
                    </button>
                  </div>
                  <p className="text-xs text-[#CBBCE3] mt-3 leading-relaxed">{r.description}</p>
                </div>

                <div className="mt-4 pt-3 border-t border-[#B69CFF]/15 flex items-center justify-between gap-3">
                  <span className="text-xs font-mono tabular-nums text-[#9D8CB8]">
                    {formatBytes(r.fileSize)} · {r.downloadCount} downloads
                  </span>
                  <div className="flex items-center gap-2">
                    {canDelete && (
                      <button
                        type="button"
                        aria-label="Delete resource"
                        onClick={() => handleDelete(r)}
                        className="p-2 rounded-lg text-[#FF7867] hover:bg-[#FF7867]/15"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                    <button
                      type="button"
                      aria-label="Report resource"
                      onClick={() => setReportTarget(r)}
                      className="p-2 rounded-lg text-[#CBBCE3] hover:text-[#FF7867]"
                    >
                      <Flag className="w-4 h-4" />
                    </button>
                    {isDemoMode ? (
                      <button
                        type="button"
                        onClick={() => toast('Demo Mode preview: Sign in to download real PDF study notes.', 'info')}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-gradient-to-r from-[#B69CFF] to-[#FFB477] hover:brightness-105 text-[#21152F] text-xs font-semibold whitespace-nowrap min-h-[38px]"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Download PDF</span>
                      </button>
                    ) : (
                      <a
                        href={`/api/resources/${r.id}/download`}
                        onClick={() => setTimeout(loadResources, 600)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-gradient-to-r from-[#B69CFF] to-[#FFB477] hover:brightness-105 text-[#21152F] text-xs font-semibold whitespace-nowrap min-h-[38px]"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Download PDF</span>
                      </a>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Upload PDF Modal */}
      {uploadOpen && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center bg-[#120A1B]/75 backdrop-blur-sm p-4">
          <form onSubmit={handleUploadSubmit} className="aurora-glass-elevated rounded-2xl max-w-lg w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-[#F8F3FF]">Upload Study Notes (PDF)</h3>
              <button type="button" onClick={() => setUploadOpen(false)} className="p-2 text-[#CBBCE3] hover:text-[#F8F3FF]">
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-[#CBBCE3]">
              Only upload your own notes, lab guides, or openly licensed materials (PDF, max 5 MB).
            </p>

            <div>
              <label className="block text-xs font-semibold text-[#F8F3FF] mb-1">Resource Title</label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="DBMS Normalization & Indexing Notes"
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#B69CFF]/25 bg-[#21152F]/80 text-sm text-[#F8F3FF] placeholder:text-[#9D8CB8] focus:outline-none focus:border-[#B69CFF]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#F8F3FF] mb-1">Category</label>
                <select
                  value={formCat}
                  onChange={(e) => setFormCat(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl border border-[#B69CFF]/25 bg-[#21152F]/80 text-sm text-[#F8F3FF] focus:outline-none focus:border-[#B69CFF]"
                >
                  {SUBJECT_CATEGORIES.filter((c) => c !== 'All').map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#F8F3FF] mb-1">Subject</label>
                <input
                  type="text"
                  required
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="CS401 DBMS"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#B69CFF]/25 bg-[#21152F]/80 text-sm text-[#F8F3FF] placeholder:text-[#9D8CB8] focus:outline-none focus:border-[#B69CFF]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#F8F3FF] mb-1">Semester</label>
                <input
                  type="text"
                  required
                  value={semester}
                  onChange={(e) => setSemester(e.target.value)}
                  placeholder="Semester 5"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#B69CFF]/25 bg-[#21152F]/80 text-sm text-[#F8F3FF] placeholder:text-[#9D8CB8] focus:outline-none focus:border-[#B69CFF]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#F8F3FF] mb-1">Description</label>
              <textarea
                rows={2}
                required
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Brief summary of topics covered in this PDF..."
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#B69CFF]/25 bg-[#21152F]/80 text-sm text-[#F8F3FF] placeholder:text-[#9D8CB8] focus:outline-none focus:border-[#B69CFF]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#F8F3FF] mb-1">PDF File (max 5 MB)</label>
              <input
                type="file"
                required
                accept="application/pdf,.pdf"
                onChange={(e) => setPdfFile(e.target.files?.[0] || null)}
                className="w-full text-xs text-[#CBBCE3] file:mr-3 file:py-2 file:px-4 file:rounded-xl file:border file:border-[#B69CFF]/30 file:text-xs file:font-semibold file:bg-[#49264D] file:text-[#F8F3FF] hover:file:bg-[#302044]"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setUploadOpen(false)}
                className="px-4 py-2 rounded-xl border border-[#B69CFF]/25 text-xs font-semibold text-[#CBBCE3] hover:text-[#F8F3FF]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={uploading}
                className="px-5 py-2 rounded-xl bg-gradient-to-r from-[#FF7867] to-[#FFB477] text-[#21152F] text-xs font-semibold disabled:opacity-60"
              >
                {uploading ? 'Uploading...' : 'Publish PDF'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Report Modal */}
      {reportTarget && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center bg-[#120A1B]/75 backdrop-blur-sm p-4">
          <form onSubmit={handleReportSubmit} className="aurora-glass-elevated rounded-2xl max-w-md w-full p-6 space-y-4">
            <h3 className="text-base font-bold text-[#F8F3FF]">Report "{reportTarget.title}"</h3>
            <textarea
              rows={3}
              required
              value={reportReason}
              onChange={(e) => setReportReason(e.target.value)}
              placeholder="Describe the issue (e.g. copyrighted textbook, broken file, off-topic)..."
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
