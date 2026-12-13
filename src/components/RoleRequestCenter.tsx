import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  KeyRound,
  Send,
  ShieldCheck,
  Upload,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useDemo } from '../context/DemoContext';
import { authFetch } from '../lib/firebase';
import type { CollegeItem, RoleRequestItem } from '../types';

const INPUT_CLS =
  'h-10 px-3.5 rounded-xl border border-[#B69CFF]/25 bg-[#21152F]/75 text-sm text-[#F8F3FF] placeholder:text-[#9D8CB8] focus:outline-none focus:border-[#B69CFF]';

export function RoleRequestCenter() {
  const { profile, toast } = useAuth();
  const { isDemoMode } = useDemo();

  const [colleges, setColleges] = useState<CollegeItem[]>([]);
  const [requests, setRequests] = useState<RoleRequestItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [uploadingDoc, setUploadingDoc] = useState(false);

  const [form, setForm] = useState({
    collegeId: profile?.collegeId || 0,
    requestedRole: 'faculty' as 'faculty' | 'college_organizer' | 'club_coordinator',
    department: profile?.department || '',
    designation: '',
    academicId: profile?.studentIdNumber || '',
    verificationNote: '',
    documentFileId: 0,
    documentName: '',
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      if (isDemoMode) {
        setColleges([]);
        setRequests([]);
        return;
      }
      const [colRes, reqRes] = await Promise.all([
        fetch('/api/colleges'),
        authFetch('/api/role-requests'),
      ]);
      const colJson = await colRes.json();
      const reqJson = await reqRes.json();
      setColleges(colJson.colleges || []);
      setRequests(reqJson.requests || []);
    } catch {
      toast('Unable to load role applications.', 'error');
    } finally {
      setLoading(false);
    }
  }, [isDemoMode, toast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleUploadDoc = async (file: File) => {
    if (isDemoMode) {
      toast('Demo Mode: Document upload disabled.', 'info');
      return;
    }
    setUploadingDoc(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('visibility', 'private_verification');
      const res = await authFetch('/api/uploads', { method: 'POST', body: fd });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Upload failed');
      setForm((p) => ({ ...p, documentFileId: json.fileId, documentName: json.fileName }));
      toast('Verification document attached.', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Unable to upload verification document', 'error');
    } finally {
      setUploadingDoc(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isDemoMode) {
      toast('Demo Mode: Role applications require a signed-in account.', 'info');
      return;
    }
    if (!form.collegeId) {
      toast('Please select your verified college.', 'error');
      return;
    }
    setSubmitting(true);
    try {
      const res = await authFetch('/api/role-requests', {
        method: 'POST',
        body: JSON.stringify(form),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to submit role request');
      toast('Role application submitted to your College Admin for review.', 'success');
      setForm((p) => ({
        ...p,
        designation: '',
        verificationNote: '',
        documentFileId: 0,
        documentName: '',
      }));
      await loadData();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Unable to submit role application', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="aurora-glass-elevated rounded-2xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[#FFB477]">
            Verified Institutional Access
          </p>
          <h1 className="text-2xl font-bold text-[#F8F3FF] mt-1 flex items-center gap-2">
            <KeyRound className="w-5 h-5 text-[#B69CFF]" /> Role Request & Approval Center
          </h1>
          <p className="text-xs text-[#CBBCE3] mt-1">
            Students register with standard access by default. Apply here for Faculty, Event Organizer, or Club Coordinator permissions reviewed by your verified College Admin.
          </p>
        </div>
        <div className="rounded-xl bg-[#21152F]/80 border border-[#B69CFF]/25 px-4 py-2.5 text-xs text-[#CBBCE3] flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-emerald-300 shrink-0" />
          <span>Strict server-side verification enforced</span>
        </div>
      </div>

      <div className="grid lg:grid-cols-2 gap-6">
        <form onSubmit={handleSubmit} className="rounded-2xl aurora-glass p-6 space-y-4">
          <h2 className="text-base font-bold text-[#F8F3FF]">Submit Role Application</h2>

          <div>
            <label className="block text-xs font-semibold text-[#CBBCE3] mb-1.5">Verified College *</label>
            <select
              required
              value={form.collegeId}
              onChange={(e) => setForm((p) => ({ ...p, collegeId: Number(e.target.value) }))}
              className={`w-full ${INPUT_CLS}`}
            >
              <option value={0}>Select verified institution...</option>
              {colleges.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.city})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#CBBCE3] mb-1.5">Requested Role *</label>
            <select
              value={form.requestedRole}
              onChange={(e) =>
                setForm((p) => ({
                  ...p,
                  requestedRole: e.target.value as 'faculty' | 'college_organizer' | 'club_coordinator',
                }))
              }
              className={`w-full ${INPUT_CLS}`}
            >
              <option value="faculty">Faculty Member (Project Supervision & Mentorship)</option>
              <option value="college_organizer">Event Organizer (Events, Attendance & Certificates)</option>
              <option value="club_coordinator">Club Coordinator (Clubs & Student Communities)</option>
            </select>
          </div>

          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#CBBCE3] mb-1.5">Department *</label>
              <input
                required
                type="text"
                placeholder="e.g., Computer Engineering"
                value={form.department}
                onChange={(e) => setForm((p) => ({ ...p, department: e.target.value }))}
                className={`w-full ${INPUT_CLS}`}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#CBBCE3] mb-1.5">Designation / Title *</label>
              <input
                required
                type="text"
                placeholder="e.g., Assistant Professor / Fest Lead"
                value={form.designation}
                onChange={(e) => setForm((p) => ({ ...p, designation: e.target.value }))}
                className={`w-full ${INPUT_CLS}`}
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#CBBCE3] mb-1.5">Academic / Employee / Student Council ID</label>
            <input
              type="text"
              placeholder="Institutional ID number"
              value={form.academicId}
              onChange={(e) => setForm((p) => ({ ...p, academicId: e.target.value }))}
              className={`w-full ${INPUT_CLS}`}
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#CBBCE3] mb-1.5">Verification Note *</label>
            <textarea
              required
              rows={3}
              placeholder="Explain your campus role, club, or academic responsibilities for your College Admin..."
              value={form.verificationNote}
              onChange={(e) => setForm((p) => ({ ...p, verificationNote: e.target.value }))}
              className="w-full p-3 rounded-xl border border-[#B69CFF]/25 bg-[#21152F]/75 text-sm text-[#F8F3FF] placeholder:text-[#9D8CB8]"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-[#B69CFF]/25 bg-[#21152F]/75 text-xs font-semibold text-[#F8F3FF] cursor-pointer hover:border-[#B69CFF]/45">
              <Upload className="w-4 h-4 text-[#B69CFF]" />
              {uploadingDoc
                ? 'Uploading...'
                : form.documentName
                  ? `Attached: ${form.documentName}`
                  : 'Attach ID / Letter (Optional)'}
              <input
                type="file"
                accept="application/pdf,image/png,image/jpeg"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleUploadDoc(f);
                }}
              />
            </label>

            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#FF7867] to-[#FFB477] text-[#21152F] text-xs font-semibold disabled:opacity-60"
            >
              <Send className="w-3.5 h-3.5" />
              {submitting ? 'Submitting...' : 'Submit Application'}
            </button>
          </div>
        </form>

        <div className="rounded-2xl aurora-glass p-6 space-y-4">
          <h2 className="text-base font-bold text-[#F8F3FF]">My Submitted Role Requests ({requests.length})</h2>
          {loading ? (
            <p className="text-xs text-[#CBBCE3]">Loading applications...</p>
          ) : requests.length === 0 ? (
            <p className="text-xs text-[#CBBCE3]">
              You have not submitted any role applications yet. Standard Student workspace features remain active immediately upon signup.
            </p>
          ) : (
            <div className="space-y-3">
              {requests.map((r) => (
                <div key={r.id} className="rounded-xl bg-[#21152F]/70 border border-[#B69CFF]/15 p-4 text-xs space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-[#F8F3FF] capitalize">
                      {r.requestedRole.replace('_', ' ')} · {r.collegeName}
                    </span>
                    <span className="inline-flex items-center gap-1 font-semibold capitalize text-[#FFB477]">
                      {r.status === 'approved' ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-300" />
                      ) : r.status === 'rejected' ? (
                        <XCircle className="w-3.5 h-3.5 text-[#FF7867]" />
                      ) : (
                        <Clock className="w-3.5 h-3.5 text-[#FFB477]" />
                      )}
                      {r.status}
                    </span>
                  </div>
                  <p className="text-[#CBBCE3]">
                    {r.designation} · {r.department} {r.academicId ? `· ID: ${r.academicId}` : ''}
                  </p>
                  {r.reviewNotes && (
                    <p className="text-[#B69CFF] bg-[#302044]/70 rounded-lg p-2">Reviewer Note: {r.reviewNotes}</p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
