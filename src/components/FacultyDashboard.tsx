import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  BookOpen,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  FolderKanban,
  GraduationCap,
  HandHeart,
  Megaphone,
  Plus,
  RefreshCw,
  Star,
  Trash2,
  Users,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useAuth } from '../context/AuthContext';
import { useDemo } from '../context/DemoContext';
import { authFetch } from '../lib/firebase';
import { NotificationsView } from './NotificationsView';
import { ProfileSettingsView } from './ProfileSettingsView';
import type {
  AppRoute,
  CampusAnnouncement,
  CampusEvent,
  CollegeItem,
  FacultyClassItem,
  FacultyMentorshipItem,
  FacultyProjectReviewItem,
} from '../types';

interface FacultyStudentRow {
  id: number;
  fullName: string;
  email: string;
  department: string;
  course: string;
  academicYear: string;
  studentIdNumber: string;
  skills: string[];
  bio: string;
  accountStatus: string;
  projectCount: number;
}

interface FacultyProjectRow {
  id: number;
  ownerId: number;
  title: string;
  overview: string;
  category: string;
  status: string;
  techStack: string[];
  ownerName: string;
  ownerEmail: string;
  ownerDepartment: string;
  ownerCourse: string;
  taskCount: number;
  completedTaskCount: number;
  progress: number;
  myReview: FacultyProjectReviewItem | null;
}

interface FacultyOverviewPayload {
  college: CollegeItem | null;
  classes: FacultyClassItem[];
  students: FacultyStudentRow[];
  projects: FacultyProjectRow[];
  reviews: (FacultyProjectReviewItem & { projectTitle: string; studentName: string })[];
  mentorships: FacultyMentorshipItem[];
  assignedEvents: { assignmentId: number; roleLabel: string; event: CampusEvent }[];
  collegeEvents: CampusEvent[];
  announcements: CampusAnnouncement[];
  analytics: {
    classesCount: number;
    studentsCount: number;
    projectsCount: number;
    reviewsCount: number;
    pendingMentorshipsCount: number;
    assignedEventsCount: number;
    departmentBreakdown: { department: string; count: number }[];
    projectStatusBreakdown: { status: string; count: number }[];
  };
}

const INPUT_CLS =
  'h-10 px-3.5 rounded-xl border border-[#B69CFF]/25 bg-[#21152F]/75 text-sm text-[#F8F3FF] placeholder:text-[#9D8CB8] focus:outline-none focus:border-[#B69CFF]';
const TEXTAREA_CLS =
  'w-full p-3 rounded-xl border border-[#B69CFF]/25 bg-[#21152F]/75 text-sm text-[#F8F3FF] placeholder:text-[#9D8CB8] focus:outline-none focus:border-[#B69CFF]';

const DEMO_FACULTY_PAYLOAD: FacultyOverviewPayload = {
  college: {
    id: 9001,
    name: 'Sahyadri Institute of Technology (DEMO)',
    shortCode: 'SIT-DEMO',
    domain: 'sahyadri.demo.edu',
    city: 'Pune',
    state: 'Maharashtra',
    country: 'India',
    website: 'https://example.edu/sahyadri',
    description: 'Verified partner college (Demo Mode preview).',
    logoUrl: '',
    verificationStatus: 'verified',
    isVerified: true,
  },
  classes: [
    {
      id: 9801,
      facultyId: 9994,
      collegeId: 9001,
      className: 'Capstone Innovation Studio — Batch A',
      courseCode: 'CS490',
      department: 'Computer Engineering',
      semester: 'Semester 7',
      scheduleText: 'Tue & Thu · 11:00 AM',
      roomOrLink: 'Innovation Lab 302',
      createdAt: new Date().toISOString(),
    },
  ],
  students: [
    {
      id: 9999,
      fullName: 'Demo Student Explorer',
      email: 'demo.student@example.edu',
      department: 'Computer Engineering',
      course: 'B.Tech Computer Science',
      academicYear: '3rd Year',
      studentIdNumber: 'SIT-2025-042',
      skills: ['TypeScript', 'React', 'PostgreSQL'],
      bio: 'Building campus sustainability tools.',
      accountStatus: 'active',
      projectCount: 1,
    },
  ],
  projects: [
    {
      id: 9601,
      ownerId: 9999,
      title: 'EnviroGrid Sample Telemetry (DEMO)',
      overview: 'Smart building energy & room comfort telemetry with real-time alerts.',
      category: 'Environment',
      status: 'In Progress',
      techStack: ['React', 'TypeScript', 'PostgreSQL'],
      ownerName: 'Demo Student Explorer',
      ownerEmail: 'demo.student@example.edu',
      ownerDepartment: 'Computer Engineering',
      ownerCourse: 'B.Tech Computer Science',
      taskCount: 5,
      completedTaskCount: 3,
      progress: 60,
      myReview: null,
    },
  ],
  reviews: [],
  mentorships: [
    {
      id: 9701,
      studentId: 9999,
      studentName: 'Demo Student Explorer',
      studentEmail: 'demo.student@example.edu',
      studentDepartment: 'Computer Engineering',
      facultyId: 9994,
      collegeId: 9001,
      projectId: 9601,
      projectTitle: 'EnviroGrid Sample Telemetry (DEMO)',
      topic: 'Telemetry Data Aggregation Architecture',
      message: 'Seeking guidance on PostgreSQL time-series partitioning for our sensor nodes.',
      status: 'pending',
      responseNotes: '',
      createdAt: new Date().toISOString(),
    },
  ],
  assignedEvents: [],
  collegeEvents: [],
  announcements: [],
  analytics: {
    classesCount: 1,
    studentsCount: 1,
    projectsCount: 1,
    reviewsCount: 0,
    pendingMentorshipsCount: 1,
    assignedEventsCount: 0,
    departmentBreakdown: [{ department: 'Computer Engineering', count: 1 }],
    projectStatusBreakdown: [
      { status: 'Ideation', count: 0 },
      { status: 'In Progress', count: 1 },
      { status: 'Completed', count: 0 },
    ],
  },
};

export function FacultyDashboard({
  section,
  navigate,
}: {
  section:
    | 'dashboard'
    | 'classes'
    | 'students'
    | 'supervision'
    | 'reviews'
    | 'mentorship'
    | 'announcements'
    | 'events'
    | 'performance'
    | 'notifications'
    | 'profile'
    | 'settings';
  navigate: (route: AppRoute) => void;
}) {
  const { profile, toast } = useAuth();
  const { isDemoMode } = useDemo();

  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<FacultyOverviewPayload | null>(null);
  const [studentSearch, setStudentSearch] = useState('');

  // Create class form
  const [classForm, setClassForm] = useState({
    className: '',
    courseCode: '',
    department: profile?.department || '',
    semester: '',
    scheduleText: '',
    roomOrLink: '',
  });

  // Review draft per projectId
  const [reviewDrafts, setReviewDrafts] = useState<
    Record<number, { rating: number; milestoneStatus: 'Reviewed' | 'Approved' | 'Needs Revision'; feedback: string }>
  >({});

  // Mentorship response notes
  const [mentorNotes, setMentorNotes] = useState<Record<number, string>>({});

  // Academic announcement form
  const [annForm, setAnnForm] = useState({
    title: '',
    category: 'Academic Notices',
    summary: '',
    content: '',
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      if (isDemoMode) {
        setData(DEMO_FACULTY_PAYLOAD);
        return;
      }
      const res = await authFetch('/api/faculty/overview');
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to load Faculty workspace');
      setData(json);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Unable to load Faculty workspace', 'error');
    } finally {
      setLoading(false);
    }
  }, [isDemoMode, toast]);

  useEffect(() => {
    if (section !== 'notifications' && section !== 'profile' && section !== 'settings') {
      loadData();
    }
  }, [loadData, section]);

  const filteredStudents = useMemo(() => {
    if (!data) return [];
    const q = studentSearch.trim().toLowerCase();
    if (!q) return data.students;
    return data.students.filter((s) =>
      `${s.fullName} ${s.email} ${s.department} ${s.course} ${s.studentIdNumber}`.toLowerCase().includes(q),
    );
  }, [data, studentSearch]);

  if (section === 'notifications') {
    return <NotificationsView navigate={navigate} />;
  }
  if (section === 'profile' || section === 'settings') {
    return <ProfileSettingsView initialTab={section === 'settings' ? 'settings' : 'profile'} navigate={navigate} />;
  }

  const handleCreateClass = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isDemoMode) {
      toast('Demo Mode: Class creation simulated locally.', 'info');
      return;
    }
    try {
      const res = await authFetch('/api/faculty/classes', {
        method: 'POST',
        body: JSON.stringify(classForm),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to create class');
      toast('Class / batch added to your schedule.', 'success');
      setClassForm({ className: '', courseCode: '', department: profile?.department || '', semester: '', scheduleText: '', roomOrLink: '' });
      await loadData();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Unable to save class', 'error');
    }
  };

  const handleDeleteClass = async (id: number) => {
    if (isDemoMode) {
      toast('Demo Mode: Simulated deletion.', 'info');
      return;
    }
    try {
      const res = await authFetch(`/api/faculty/classes/${id}`, { method: 'DELETE' });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to delete class');
      toast('Class removed.', 'info');
      await loadData();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Unable to remove class', 'error');
    }
  };

  const handleSubmitReview = async (projectId: number) => {
    const draft = reviewDrafts[projectId] || { rating: 4, milestoneStatus: 'Reviewed', feedback: '' };
    if (!draft.feedback.trim()) {
      toast('Please enter constructive review feedback before submitting.', 'error');
      return;
    }
    if (isDemoMode) {
      toast('Demo Mode: Project review saved locally.', 'info');
      return;
    }
    try {
      const res = await authFetch(`/api/faculty/projects/${projectId}/review`, {
        method: 'POST',
        body: JSON.stringify(draft),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to submit review');
      toast('Student project review published & student notified.', 'success');
      await loadData();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Unable to save review', 'error');
    }
  };

  const handleMentorshipDecision = async (id: number, status: 'accepted' | 'declined' | 'completed') => {
    if (isDemoMode) {
      toast(`Demo Mode: Mentorship marked ${status}.`, 'info');
      return;
    }
    try {
      const res = await authFetch(`/api/faculty/mentorship/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status, responseNotes: mentorNotes[id] || '' }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to update mentorship request');
      toast(`Mentorship request marked ${status}.`, 'success');
      await loadData();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Unable to update mentorship request', 'error');
    }
  };

  const handlePostAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isDemoMode) {
      toast('Demo Mode: Academic notice simulated locally.', 'info');
      return;
    }
    try {
      const res = await authFetch('/api/faculty/announcements', {
        method: 'POST',
        body: JSON.stringify(annForm),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to publish notice');
      toast('Academic announcement published for your college.', 'success');
      setAnnForm({ title: '', category: 'Academic Notices', summary: '', content: '' });
      await loadData();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Unable to post announcement', 'error');
    }
  };

  if (loading || !data) {
    return (
      <div className="aurora-glass rounded-2xl p-8 text-center text-sm text-[#CBBCE3]">
        Loading Faculty Academic Workspace...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="aurora-glass-elevated rounded-2xl p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[#FFB477]">
            Faculty Academic Console · {data.college?.name || 'No Verified College Linked'}
          </p>
          <h1 className="text-2xl font-bold text-[#F8F3FF] mt-1">
            {section === 'dashboard' && 'Academic Supervision & Mentorship Overview'}
            {section === 'classes' && 'My Classes & Assigned Batches'}
            {section === 'students' && 'College Student Directory'}
            {section === 'supervision' && 'Student Project Supervision'}
            {section === 'reviews' && 'Submitted Project Reviews'}
            {section === 'mentorship' && 'Student Mentorship Requests'}
            {section === 'announcements' && 'Academic Notices & Departmental Bulletins'}
            {section === 'events' && 'Assigned Campus Events (Advisory)'}
            {section === 'performance' && 'Student Innovation & Performance Analytics'}
          </h1>
          <p className="text-xs text-[#CBBCE3] mt-1">
            Strictly scoped to your verified college. Faculty supervise projects and mentor teams without overriding event or admin permissions.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={loadData}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#B69CFF]/25 bg-[#302044]/75 text-xs font-semibold text-[#F8F3FF]"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Refresh
          </button>
          <button
            type="button"
            onClick={() => navigate('/faculty/supervision')}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-[#FF7867] to-[#FFB477] text-[#21152F] text-xs font-semibold"
          >
            <FolderKanban className="w-3.5 h-3.5" /> Supervise Projects
          </button>
        </div>
      </div>

      {!data.college && (
        <div className="rounded-2xl border border-[#FFB477]/40 bg-[#49264D]/55 p-5 text-sm text-[#F8F3FF]">
          Your faculty profile is not linked to a verified college yet. Update your college affiliation in Profile Settings or apply via the Role Request Center.
        </div>
      )}

      {/* DASHBOARD OVERVIEW */}
      {section === 'dashboard' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-6 gap-4">
            {[
              { label: 'My Classes', value: data.analytics.classesCount, icon: GraduationCap, route: '/faculty/classes' as AppRoute },
              { label: 'College Students', value: data.analytics.studentsCount, icon: Users, route: '/faculty/students' as AppRoute },
              { label: 'Supervised Projects', value: data.analytics.projectsCount, icon: FolderKanban, route: '/faculty/supervision' as AppRoute },
              { label: 'Project Reviews', value: data.analytics.reviewsCount, icon: ClipboardCheck, route: '/faculty/reviews' as AppRoute },
              { label: 'Pending Mentorship', value: data.analytics.pendingMentorshipsCount, icon: HandHeart, route: '/faculty/mentorship' as AppRoute },
              { label: 'Assigned Events', value: data.analytics.assignedEventsCount, icon: Calendar, route: '/faculty/events' as AppRoute },
            ].map((stat) => {
              const Icon = stat.icon;
              return (
                <button
                  key={stat.label}
                  type="button"
                  onClick={() => navigate(stat.route)}
                  className="text-left rounded-2xl aurora-glass p-4 hover:border-[#B69CFF]/45 transition-colors"
                >
                  <div className="flex items-center justify-between text-[#B69CFF]">
                    <Icon className="w-4 h-4" />
                  </div>
                  <p className="text-2xl font-bold text-[#F8F3FF] mt-2 tabular-nums">{stat.value}</p>
                  <p className="text-xs text-[#CBBCE3] mt-0.5">{stat.label}</p>
                </button>
              );
            })}
          </div>

          <div className="grid lg:grid-cols-2 gap-6">
            <div className="rounded-2xl aurora-glass p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-[#F8F3FF]">Pending Mentorship Queue</h2>
                <button type="button" onClick={() => navigate('/faculty/mentorship')} className="text-xs text-[#B69CFF] font-semibold">
                  Manage All
                </button>
              </div>
              {data.mentorships.filter((m) => m.status === 'pending').length === 0 ? (
                <p className="text-xs text-[#CBBCE3]">No pending mentorship requests from students right now.</p>
              ) : (
                data.mentorships
                  .filter((m) => m.status === 'pending')
                  .slice(0, 4)
                  .map((m) => (
                    <div key={m.id} className="rounded-xl bg-[#21152F]/70 border border-[#B69CFF]/15 p-3.5 text-xs">
                      <p className="font-bold text-[#F8F3FF]">{m.topic}</p>
                      <p className="text-[#CBBCE3] mt-0.5">
                        {m.studentName} · {m.studentDepartment || 'Student'}
                      </p>
                    </div>
                  ))
              )}
            </div>

            <div className="rounded-2xl aurora-glass p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-[#F8F3FF]">Recent College Student Projects</h2>
                <button type="button" onClick={() => navigate('/faculty/supervision')} className="text-xs text-[#B69CFF] font-semibold">
                  Open Supervision
                </button>
              </div>
              {data.projects.length === 0 ? (
                <p className="text-xs text-[#CBBCE3]">No student projects created in your college yet.</p>
              ) : (
                data.projects.slice(0, 4).map((p) => (
                  <div key={p.id} className="rounded-xl bg-[#21152F]/70 border border-[#B69CFF]/15 p-3.5 text-xs flex items-center justify-between gap-3">
                    <div>
                      <p className="font-bold text-[#F8F3FF]">{p.title}</p>
                      <p className="text-[#CBBCE3]">
                        {p.ownerName} · {p.status} · {p.progress}% tasks complete
                      </p>
                    </div>
                    <span className="text-[#FFB477] font-semibold shrink-0">
                      {p.myReview ? p.myReview.milestoneStatus : 'Unreviewed'}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* CLASSES & BATCHES */}
      {section === 'classes' && (
        <div className="grid lg:grid-cols-3 gap-6">
          <form onSubmit={handleCreateClass} className="rounded-2xl aurora-glass p-5 space-y-3">
            <h2 className="text-sm font-bold text-[#F8F3FF] flex items-center gap-2">
              <Plus className="w-4 h-4 text-[#FF7867]" /> Add Class / Assigned Batch
            </h2>
            <input
              required
              type="text"
              placeholder="Class or Batch Name *"
              value={classForm.className}
              onChange={(e) => setClassForm((p) => ({ ...p, className: e.target.value }))}
              className={`w-full ${INPUT_CLS}`}
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                placeholder="Course Code (CS401)"
                value={classForm.courseCode}
                onChange={(e) => setClassForm((p) => ({ ...p, courseCode: e.target.value }))}
                className={INPUT_CLS}
              />
              <input
                type="text"
                placeholder="Semester (Sem 7)"
                value={classForm.semester}
                onChange={(e) => setClassForm((p) => ({ ...p, semester: e.target.value }))}
                className={INPUT_CLS}
              />
            </div>
            <input
              type="text"
              placeholder="Department"
              value={classForm.department}
              onChange={(e) => setClassForm((p) => ({ ...p, department: e.target.value }))}
              className={`w-full ${INPUT_CLS}`}
            />
            <input
              type="text"
              placeholder="Schedule (e.g., Mon/Wed 10:00 AM)"
              value={classForm.scheduleText}
              onChange={(e) => setClassForm((p) => ({ ...p, scheduleText: e.target.value }))}
              className={`w-full ${INPUT_CLS}`}
            />
            <input
              type="text"
              placeholder="Room or Session Link"
              value={classForm.roomOrLink}
              onChange={(e) => setClassForm((p) => ({ ...p, roomOrLink: e.target.value }))}
              className={`w-full ${INPUT_CLS}`}
            />
            <button type="submit" className="w-full h-10 rounded-xl bg-gradient-to-r from-[#FF7867] to-[#FFB477] text-[#21152F] text-xs font-semibold">
              Save Class / Batch
            </button>
          </form>

          <div className="lg:col-span-2 rounded-2xl aurora-glass p-5 space-y-3">
            <h2 className="text-sm font-bold text-[#F8F3FF]">Assigned Classes ({data.classes.length})</h2>
            {data.classes.length === 0 ? (
              <p className="text-xs text-[#CBBCE3]">No classes or capstone batches added yet.</p>
            ) : (
              <div className="grid sm:grid-cols-2 gap-3">
                {data.classes.map((c) => (
                  <div key={c.id} className="rounded-xl bg-[#21152F]/70 border border-[#B69CFF]/15 p-4 flex flex-col justify-between gap-3 text-xs">
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <p className="font-bold text-[#F8F3FF] text-sm">{c.className}</p>
                        <button
                          type="button"
                          onClick={() => handleDeleteClass(c.id)}
                          className="p-1 text-[#FF7867] hover:bg-[#FF7867]/15 rounded-lg"
                          aria-label="Delete class"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <p className="text-[#B69CFF] font-mono mt-1">
                        {c.courseCode || 'General'} · {c.semester || 'Active Term'}
                      </p>
                      <p className="text-[#CBBCE3] mt-1">{c.department}</p>
                      {(c.scheduleText || c.roomOrLink) && (
                        <p className="text-[#CBBCE3] mt-1">
                          {c.scheduleText} {c.roomOrLink ? `· ${c.roomOrLink}` : ''}
                        </p>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* STUDENT DIRECTORY */}
      {section === 'students' && (
        <div className="rounded-2xl aurora-glass p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-sm font-bold text-[#F8F3FF]">Verified College Students ({filteredStudents.length})</h2>
            <input
              type="search"
              placeholder="Search name, course, department, ID..."
              value={studentSearch}
              onChange={(e) => setStudentSearch(e.target.value)}
              className={`w-72 ${INPUT_CLS}`}
            />
          </div>
          {filteredStudents.length === 0 ? (
            <p className="text-xs text-[#CBBCE3]">No students matched your search in this college.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#B69CFF]/15 text-[#CBBCE3]">
                  <tr>
                    <th className="py-2 pr-3">Student</th>
                    <th className="py-2 pr-3">Course / Dept</th>
                    <th className="py-2 pr-3">Year & ID</th>
                    <th className="py-2 pr-3">Projects</th>
                    <th className="py-2">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#B69CFF]/15">
                  {filteredStudents.map((s) => (
                    <tr key={s.id}>
                      <td className="py-3 pr-3">
                        <p className="font-semibold text-[#F8F3FF]">{s.fullName}</p>
                        <p className="text-[#CBBCE3]">{s.email}</p>
                      </td>
                      <td className="py-3 pr-3 text-[#CBBCE3]">
                        <p className="text-[#F8F3FF]">{s.course || '—'}</p>
                        <p>{s.department || '—'}</p>
                      </td>
                      <td className="py-3 pr-3 text-[#CBBCE3]">
                        {s.academicYear || '—'} {s.studentIdNumber ? `· ${s.studentIdNumber}` : ''}
                      </td>
                      <td className="py-3 pr-3 font-semibold text-[#B69CFF] tabular-nums">{s.projectCount}</td>
                      <td className="py-3 capitalize text-emerald-300 font-semibold">{s.accountStatus}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* PROJECT SUPERVISION */}
      {section === 'supervision' && (
        <div className="space-y-4">
          {data.projects.length === 0 ? (
            <div className="rounded-2xl aurora-glass p-6 text-xs text-[#CBBCE3]">
              No student projects exist in your verified college yet.
            </div>
          ) : (
            data.projects.map((p) => {
              const draft = reviewDrafts[p.id] || {
                rating: p.myReview?.rating || 4,
                milestoneStatus: (p.myReview?.milestoneStatus as 'Reviewed' | 'Approved' | 'Needs Revision') || 'Reviewed',
                feedback: p.myReview?.feedback || '',
              };
              return (
                <div key={p.id} className="rounded-2xl aurora-glass p-5 space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <span className="text-xs font-semibold text-[#FFB477]">{p.category} · {p.status}</span>
                      <h3 className="text-base font-bold text-[#F8F3FF] mt-0.5">{p.title}</h3>
                      <p className="text-xs text-[#CBBCE3]">
                        Lead: <strong className="text-[#F8F3FF]">{p.ownerName}</strong> ({p.ownerCourse || p.ownerDepartment || 'Student'})
                        · Tasks: {p.completedTaskCount}/{p.taskCount} ({p.progress}%)
                      </p>
                      <p className="text-xs text-[#CBBCE3] mt-2">{p.overview}</p>
                    </div>
                    {p.myReview && (
                      <div className="rounded-xl bg-[#21152F]/80 border border-emerald-400/30 px-3 py-2 text-xs text-emerald-300 font-semibold">
                        Current Review: {p.myReview.milestoneStatus} ({p.myReview.rating}/5)
                      </div>
                    )}
                  </div>

                  <div className="grid sm:grid-cols-4 gap-3 pt-3 border-t border-[#B69CFF]/15">
                    <select
                      value={draft.milestoneStatus}
                      onChange={(e) =>
                        setReviewDrafts((prev) => ({
                          ...prev,
                          [p.id]: { ...draft, milestoneStatus: e.target.value as 'Reviewed' | 'Approved' | 'Needs Revision' },
                        }))
                      }
                      className={INPUT_CLS}
                    >
                      <option value="Reviewed">Reviewed</option>
                      <option value="Approved">Approved Milestone</option>
                      <option value="Needs Revision">Needs Revision</option>
                    </select>
                    <select
                      value={draft.rating}
                      onChange={(e) =>
                        setReviewDrafts((prev) => ({ ...prev, [p.id]: { ...draft, rating: Number(e.target.value) } }))
                      }
                      className={INPUT_CLS}
                    >
                      {[5, 4, 3, 2, 1].map((r) => (
                        <option key={r} value={r}>
                          Rating: {r} / 5
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      placeholder="Academic feedback & next milestone notes..."
                      value={draft.feedback}
                      onChange={(e) =>
                        setReviewDrafts((prev) => ({ ...prev, [p.id]: { ...draft, feedback: e.target.value } }))
                      }
                      className={`sm:col-span-2 ${INPUT_CLS}`}
                    />
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => handleSubmitReview(p.id)}
                      className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#B69CFF] to-[#FFB477] text-[#21152F] text-xs font-semibold"
                    >
                      {p.myReview ? 'Update Project Review' : 'Submit Faculty Review'}
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* SUBMITTED REVIEWS */}
      {section === 'reviews' && (
        <div className="rounded-2xl aurora-glass p-5 space-y-3">
          <h2 className="text-sm font-bold text-[#F8F3FF]">Published Faculty Reviews ({data.reviews.length})</h2>
          {data.reviews.length === 0 ? (
            <p className="text-xs text-[#CBBCE3]">You haven't reviewed any student projects yet. Visit Project Supervision to evaluate college teams.</p>
          ) : (
            data.reviews.map((rev) => (
              <div key={rev.id} className="rounded-xl bg-[#21152F]/70 border border-[#B69CFF]/15 p-4 text-xs space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <p className="font-bold text-[#F8F3FF]">
                    {rev.projectTitle} · <span className="text-[#CBBCE3] font-normal">{rev.studentName}</span>
                  </p>
                  <span className="inline-flex items-center gap-1 text-[#FFB477] font-semibold">
                    <Star className="w-3.5 h-3.5" /> {rev.rating}/5 · {rev.milestoneStatus}
                  </span>
                </div>
                <p className="text-[#CBBCE3]">{rev.feedback}</p>
              </div>
            ))
          )}
        </div>
      )}

      {/* MENTORSHIP REQUESTS */}
      {section === 'mentorship' && (
        <div className="rounded-2xl aurora-glass p-5 space-y-4">
          <h2 className="text-sm font-bold text-[#F8F3FF]">Student Mentorship Requests ({data.mentorships.length})</h2>
          {data.mentorships.length === 0 ? (
            <p className="text-xs text-[#CBBCE3]">No mentorship requests from students in your college yet.</p>
          ) : (
            data.mentorships.map((m) => (
              <div key={m.id} className="rounded-xl bg-[#21152F]/70 border border-[#B69CFF]/15 p-4 space-y-3 text-xs">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-sm font-bold text-[#F8F3FF]">{m.topic}</p>
                    <p className="text-[#CBBCE3]">
                      From: <strong className="text-[#F8F3FF]">{m.studentName}</strong> ({m.studentEmail})
                      {m.projectTitle ? ` · Project: ${m.projectTitle}` : ''}
                    </p>
                    {m.message && <p className="text-[#CBBCE3] mt-1">"{m.message}"</p>}
                  </div>
                  <span className="capitalize font-semibold text-[#B69CFF]">{m.status}</span>
                </div>

                {m.status === 'pending' ? (
                  <div className="flex flex-wrap gap-2 items-center">
                    <input
                      type="text"
                      placeholder="Optional office-hours / guidance note..."
                      value={mentorNotes[m.id] || ''}
                      onChange={(e) => setMentorNotes((p) => ({ ...p, [m.id]: e.target.value }))}
                      className={`flex-1 min-w-[200px] ${INPUT_CLS}`}
                    />
                    <button
                      type="button"
                      onClick={() => handleMentorshipDecision(m.id, 'accepted')}
                      className="px-3 py-2 rounded-xl bg-emerald-500/20 border border-emerald-400/35 text-emerald-300 font-semibold"
                    >
                      Accept Mentorship
                    </button>
                    <button
                      type="button"
                      onClick={() => handleMentorshipDecision(m.id, 'declined')}
                      className="px-3 py-2 rounded-xl bg-[#FF7867]/20 border border-[#FF7867]/35 text-[#FF7867] font-semibold"
                    >
                      Decline
                    </button>
                  </div>
                ) : m.status === 'accepted' ? (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#CBBCE3]">{m.responseNotes || 'Active mentorship session'}</span>
                    <button
                      type="button"
                      onClick={() => handleMentorshipDecision(m.id, 'completed')}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#B69CFF]/30 text-[#B69CFF] font-semibold"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" /> Mark Completed
                    </button>
                  </div>
                ) : null}
              </div>
            ))
          )}
        </div>
      )}

      {/* ACADEMIC ANNOUNCEMENTS */}
      {section === 'announcements' && (
        <div className="grid lg:grid-cols-2 gap-6">
          <form onSubmit={handlePostAnnouncement} className="rounded-2xl aurora-glass p-5 space-y-3">
            <h2 className="text-sm font-bold text-[#F8F3FF] flex items-center gap-2">
              <Megaphone className="w-4 h-4 text-[#FF7867]" /> Publish Academic / Department Notice
            </h2>
            <input
              required
              type="text"
              placeholder="Notice Headline *"
              value={annForm.title}
              onChange={(e) => setAnnForm((p) => ({ ...p, title: e.target.value }))}
              className={`w-full ${INPUT_CLS}`}
            />
            <select
              value={annForm.category}
              onChange={(e) => setAnnForm((p) => ({ ...p, category: e.target.value }))}
              className={`w-full ${INPUT_CLS}`}
            >
              <option value="Academic Notices">Academic Notices</option>
              <option value="Project Deadlines">Project Deadlines</option>
              <option value="Workshops">Workshops & Seminars</option>
              <option value="Department Updates">Department Updates</option>
            </select>
            <input
              required
              type="text"
              placeholder="Brief Summary *"
              value={annForm.summary}
              onChange={(e) => setAnnForm((p) => ({ ...p, summary: e.target.value }))}
              className={`w-full ${INPUT_CLS}`}
            />
            <textarea
              required
              rows={4}
              placeholder="Full notice details for college students..."
              value={annForm.content}
              onChange={(e) => setAnnForm((p) => ({ ...p, content: e.target.value }))}
              className={TEXTAREA_CLS}
            />
            <button type="submit" className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#FF7867] to-[#FFB477] text-[#21152F] text-xs font-semibold">
              Publish Notice
            </button>
          </form>

          <div className="rounded-2xl aurora-glass p-5 space-y-3">
            <h2 className="text-sm font-bold text-[#F8F3FF]">College Notices ({data.announcements.length})</h2>
            {data.announcements.length === 0 ? (
              <p className="text-xs text-[#CBBCE3]">No notices published for this college yet.</p>
            ) : (
              data.announcements.map((a) => (
                <div key={a.id} className="rounded-xl bg-[#21152F]/70 border border-[#B69CFF]/15 p-3.5 text-xs">
                  <span className="text-[#FFB477] font-semibold">{a.category}</span>
                  <h3 className="font-bold text-[#F8F3FF] mt-0.5">{a.title}</h3>
                  <p className="text-[#CBBCE3] mt-0.5">{a.summary}</p>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* ASSIGNED EVENTS (READ-ONLY ADVISORY) */}
      {section === 'events' && (
        <div className="space-y-4">
          <div className="rounded-2xl aurora-glass p-5 space-y-3">
            <h2 className="text-sm font-bold text-[#F8F3FF] flex items-center gap-2">
              <BookOpen className="w-4 h-4 text-[#B69CFF]" /> Events Where You Are Assigned as Faculty Advisor ({data.assignedEvents.length})
            </h2>
            {data.assignedEvents.length === 0 ? (
              <p className="text-xs text-[#CBBCE3]">
                No official campus events assigned to you yet. Your College Admin can assign you as a Faculty Advisor to specific events.
              </p>
            ) : (
              data.assignedEvents.map((item) => (
                <div key={item.assignmentId} className="rounded-xl bg-[#21152F]/70 border border-[#B69CFF]/15 p-4 text-xs flex flex-wrap justify-between gap-2">
                  <div>
                    <span className="text-[#FFB477] font-semibold">{item.roleLabel}</span>
                    <p className="text-sm font-bold text-[#F8F3FF] mt-0.5">{item.event.title}</p>
                    <p className="text-[#CBBCE3]">
                      {item.event.eventDate} · {item.event.venue || item.event.format} · Status: {item.event.status}
                    </p>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* STUDENT PERFORMANCE OVERVIEW (RECHARTS) */}
      {section === 'performance' && (
        <div className="grid lg:grid-cols-2 gap-6">
          <div className="rounded-2xl aurora-glass p-5 space-y-4">
            <h2 className="text-sm font-bold text-[#F8F3FF] flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-[#B69CFF]" /> Project Milestones by Status
            </h2>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.analytics.projectStatusBreakdown}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(182,156,255,0.14)" />
                  <XAxis dataKey="status" tick={{ fontSize: 11, fill: '#CBBCE3' }} />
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
                  <Bar dataKey="count" name="Projects" fill="#B69CFF" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="rounded-2xl aurora-glass p-5 space-y-4">
            <h2 className="text-sm font-bold text-[#F8F3FF]">Students by Department</h2>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.analytics.departmentBreakdown}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(182,156,255,0.14)" />
                  <XAxis dataKey="department" tick={{ fontSize: 11, fill: '#CBBCE3' }} />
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
                  <Bar dataKey="count" name="Students" fill="#FF7867" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
