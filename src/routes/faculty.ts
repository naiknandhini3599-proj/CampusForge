import { Router } from 'express';
import { and, desc, eq, inArray } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  announcements,
  collegeMemberships,
  colleges,
  events,
  facultyClasses,
  facultyEventAssignments,
  facultyMentorshipRequests,
  facultyProjectReviews,
  profiles,
  projects,
  projectTasks,
  userRoles,
} from '../db/schema.ts';
import { getUserRoleContext, requireAuth, requireRole, type AuthRequest } from '../middleware/auth.ts';
import { logAudit } from '../services/audit.ts';
import { createNotification } from '../services/notifications.ts';

export const facultyRouter = Router();

// ==================== FACULTY OVERVIEW (STRICTLY SCOPED TO VERIFIED COLLEGE) ====================
facultyRouter.get(
  '/api/faculty/overview',
  requireAuth,
  requireRole('faculty', 'college_admin', 'platform_admin'),
  async (req: AuthRequest, res) => {
    try {
      const profile = req.profile!;
      const roleCtx = await getUserRoleContext(profile);
      const isPlatformAdmin = roleCtx.authorizedRoles.includes('platform_admin');
      const targetCollegeId = isPlatformAdmin && Number(req.query['collegeId']) > 0
        ? Number(req.query['collegeId'])
        : profile.collegeId;

      if (!targetCollegeId) {
        res.json({
          college: null,
          classes: [],
          students: [],
          projects: [],
          reviews: [],
          mentorships: [],
          assignedEvents: [],
          announcements: [],
          analytics: {
            classesCount: 0,
            studentsCount: 0,
            projectsCount: 0,
            reviewsCount: 0,
            pendingMentorshipsCount: 0,
            assignedEventsCount: 0,
            departmentBreakdown: [],
            projectStatusBreakdown: [],
          },
        });
        return;
      }

      const [
        collegeRows,
        classRows,
        collegeProfiles,
        collegeMems,
        allProjects,
        allTasks,
        reviewRows,
        mentorshipRows,
        eventAssignmentRows,
        collegeEvents,
        collegeAnnouncements,
      ] = await Promise.all([
        db.select().from(colleges).where(eq(colleges.id, targetCollegeId)).limit(1),
        db
          .select()
          .from(facultyClasses)
          .where(and(eq(facultyClasses.facultyId, profile.id), eq(facultyClasses.collegeId, targetCollegeId)))
          .orderBy(desc(facultyClasses.createdAt)),
        db.select().from(profiles).where(eq(profiles.collegeId, targetCollegeId)),
        db
          .select()
          .from(collegeMemberships)
          .where(and(eq(collegeMemberships.collegeId, targetCollegeId), eq(collegeMemberships.status, 'approved'))),
        db.select().from(projects).orderBy(desc(projects.createdAt)),
        db.select().from(projectTasks),
        db
          .select()
          .from(facultyProjectReviews)
          .where(eq(facultyProjectReviews.collegeId, targetCollegeId))
          .orderBy(desc(facultyProjectReviews.updatedAt)),
        db
          .select()
          .from(facultyMentorshipRequests)
          .where(
            and(
              eq(facultyMentorshipRequests.facultyId, profile.id),
              eq(facultyMentorshipRequests.collegeId, targetCollegeId),
            ),
          )
          .orderBy(desc(facultyMentorshipRequests.createdAt)),
        db
          .select()
          .from(facultyEventAssignments)
          .where(
            and(
              eq(facultyEventAssignments.facultyId, profile.id),
              eq(facultyEventAssignments.collegeId, targetCollegeId),
            ),
          )
          .orderBy(desc(facultyEventAssignments.createdAt)),
        db.select().from(events).where(eq(events.collegeId, targetCollegeId)).orderBy(events.eventDate),
        db
          .select()
          .from(announcements)
          .where(eq(announcements.collegeId, targetCollegeId))
          .orderBy(desc(announcements.createdAt)),
      ]);

      const memberUserIds = new Set(collegeMems.filter((m) => m.membershipRole === 'student').map((m) => m.userId));
      const studentProfiles = collegeProfiles.filter(
        (p) => p.role === 'student' || memberUserIds.has(p.id),
      );
      const studentIdSet = new Set(studentProfiles.map((s) => s.id));
      const profileMap = new Map(collegeProfiles.map((p) => [p.id, p]));
      const eventMap = new Map(collegeEvents.map((e) => [e.id, e]));

      // Only projects owned by students in the faculty's verified college
      const collegeProjects = allProjects
        .filter((p) => studentIdSet.has(p.ownerId))
        .map((p) => {
          const owner = profileMap.get(p.ownerId);
          const tasks = allTasks.filter((t) => t.projectId === p.id);
          const completedTasks = tasks.filter((t) => t.status === 'Completed').length;
          const progress = tasks.length > 0 ? Math.round((completedTasks / tasks.length) * 100) : 0;
          const myReview = reviewRows.find((r) => r.projectId === p.id && r.facultyId === profile.id) || null;
          return {
            ...p,
            ownerName: owner?.fullName || 'Campus Student',
            ownerEmail: owner?.email || '',
            ownerDepartment: owner?.department || '',
            ownerCourse: owner?.course || '',
            taskCount: tasks.length,
            completedTaskCount: completedTasks,
            progress,
            myReview,
          };
        });

      const projectMap = new Map(collegeProjects.map((p) => [p.id, p]));

      const deptCounts = new Map<string, number>();
      for (const s of studentProfiles) {
        const dept = (s.department || 'General').trim() || 'General';
        deptCounts.set(dept, (deptCounts.get(dept) || 0) + 1);
      }

      const statusCounts = ['Ideation', 'In Progress', 'Completed'].map((st) => ({
        status: st,
        count: collegeProjects.filter((p) => p.status === st).length,
      }));

      res.json({
        college: collegeRows[0] || null,
        classes: classRows,
        students: studentProfiles.map((s) => ({
          id: s.id,
          fullName: s.fullName,
          email: s.email,
          department: s.department,
          course: s.course,
          academicYear: s.academicYear,
          studentIdNumber: s.studentIdNumber,
          skills: s.skills,
          bio: s.bio,
          accountStatus: s.accountStatus,
          projectCount: collegeProjects.filter((p) => p.ownerId === s.id).length,
        })),
        projects: collegeProjects,
        reviews: reviewRows
          .filter((r) => r.facultyId === profile.id)
          .map((r) => ({
            ...r,
            projectTitle: projectMap.get(r.projectId)?.title || 'Student Project',
            studentName: projectMap.get(r.projectId)?.ownerName || 'Student',
          })),
        mentorships: mentorshipRows.map((m) => {
          const st = profileMap.get(m.studentId);
          return {
            ...m,
            studentName: st?.fullName || 'Student',
            studentEmail: st?.email || '',
            studentDepartment: st?.department || '',
            projectTitle: m.projectId ? projectMap.get(m.projectId)?.title || '' : '',
          };
        }),
        assignedEvents: eventAssignmentRows
          .map((a) => {
            const ev = eventMap.get(a.eventId);
            if (!ev) return null;
            return {
              assignmentId: a.id,
              roleLabel: a.roleLabel,
              event: { ...ev, checkInSecret: undefined },
            };
          })
          .filter(Boolean),
        collegeEvents: collegeEvents.map((ev) => ({ ...ev, checkInSecret: undefined })),
        announcements: collegeAnnouncements,
        analytics: {
          classesCount: classRows.length,
          studentsCount: studentProfiles.length,
          projectsCount: collegeProjects.length,
          reviewsCount: reviewRows.filter((r) => r.facultyId === profile.id).length,
          pendingMentorshipsCount: mentorshipRows.filter((m) => m.status === 'pending').length,
          assignedEventsCount: eventAssignmentRows.length,
          departmentBreakdown: Array.from(deptCounts.entries()).map(([department, count]) => ({ department, count })),
          projectStatusBreakdown: statusCounts,
        },
      });
    } catch (err) {
      console.error('GET /api/faculty/overview failed:', err);
      res.status(500).json({ error: 'Failed to load Faculty workspace' });
    }
  },
);

// ==================== FACULTY CLASSES CRUD ====================
facultyRouter.post(
  '/api/faculty/classes',
  requireAuth,
  requireRole('faculty', 'college_admin', 'platform_admin'),
  async (req: AuthRequest, res) => {
    try {
      const profile = req.profile!;
      if (!profile.collegeId) {
        res.status(400).json({ error: 'Verified college affiliation is required to create faculty classes.' });
        return;
      }
      const b = req.body ?? {};
      const className = String(b.className || '').trim();
      if (!className) {
        res.status(400).json({ error: 'Class or batch name is required.' });
        return;
      }

      const [created] = await db
        .insert(facultyClasses)
        .values({
          facultyId: profile.id,
          collegeId: profile.collegeId,
          className: className.slice(0, 140),
          courseCode: String(b.courseCode || '').trim().slice(0, 40),
          department: String(b.department || profile.department || '').trim().slice(0, 120),
          semester: String(b.semester || '').trim().slice(0, 60),
          scheduleText: String(b.scheduleText || '').trim().slice(0, 140),
          roomOrLink: String(b.roomOrLink || '').trim().slice(0, 180),
        })
        .returning();

      res.status(201).json({ classItem: created });
    } catch (err) {
      console.error('POST /api/faculty/classes failed:', err);
      res.status(500).json({ error: 'Failed to save faculty class' });
    }
  },
);

facultyRouter.delete(
  '/api/faculty/classes/:id',
  requireAuth,
  requireRole('faculty', 'college_admin', 'platform_admin'),
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params['id']);
      const profile = req.profile!;
      const roleCtx = await getUserRoleContext(profile);
      const rows = await db.select().from(facultyClasses).where(eq(facultyClasses.id, id)).limit(1);
      if (!rows[0]) {
        res.status(404).json({ error: 'Class not found' });
        return;
      }
      if (rows[0].facultyId !== profile.id && !roleCtx.authorizedRoles.includes('platform_admin')) {
        res.status(403).json({ error: 'Forbidden' });
        return;
      }
      await db.delete(facultyClasses).where(eq(facultyClasses.id, id));
      res.json({ deleted: true });
    } catch (err) {
      console.error('DELETE /api/faculty/classes/:id failed:', err);
      res.status(500).json({ error: 'Failed to delete class' });
    }
  },
);

// ==================== FACULTY PROJECT SUPERVISION & REVIEWS ====================
facultyRouter.post(
  '/api/faculty/projects/:projectId/review',
  requireAuth,
  requireRole('faculty', 'college_admin', 'platform_admin'),
  async (req: AuthRequest, res) => {
    try {
      const profile = req.profile!;
      const projectId = Number(req.params['projectId']);
      if (!profile.collegeId) {
        res.status(403).json({ error: 'Verified college affiliation is required to review student projects.' });
        return;
      }

      const projRows = await db.select().from(projects).where(eq(projects.id, projectId)).limit(1);
      const project = projRows[0];
      if (!project) {
        res.status(404).json({ error: 'Student project not found' });
        return;
      }

      const ownerRows = await db.select().from(profiles).where(eq(profiles.id, project.ownerId)).limit(1);
      const owner = ownerRows[0];
      if (!owner || owner.collegeId !== profile.collegeId) {
        res.status(403).json({ error: 'Forbidden: Faculty can only review projects owned by students in their own verified college.' });
        return;
      }

      const b = req.body ?? {};
      const rating = Math.min(5, Math.max(1, Number(b.rating) || 4));
      const milestoneStatus = ['Reviewed', 'Approved', 'Needs Revision'].includes(b.milestoneStatus)
        ? b.milestoneStatus
        : 'Reviewed';
      const feedback = String(b.feedback || '').trim().slice(0, 1200);

      if (!feedback) {
        res.status(400).json({ error: 'Review feedback is required.' });
        return;
      }

      const [saved] = await db
        .insert(facultyProjectReviews)
        .values({
          projectId,
          facultyId: profile.id,
          collegeId: profile.collegeId,
          rating,
          milestoneStatus,
          feedback,
        })
        .onConflictDoUpdate({
          target: [facultyProjectReviews.projectId, facultyProjectReviews.facultyId],
          set: {
            rating,
            milestoneStatus,
            feedback,
            updatedAt: new Date(),
          },
        })
        .returning();

      await createNotification(
        project.ownerId,
        'project_review',
        `Faculty Review: ${milestoneStatus}`,
        `${profile.fullName} reviewed "${project.title}" (${rating}/5): ${feedback.slice(0, 140)}`,
        '/student/projects',
        { sendEmail: true },
      );

      await logAudit({
        actorId: profile.id,
        actorEmail: profile.email,
        actorRole: 'faculty',
        action: 'faculty.project_reviewed',
        entityType: 'project',
        entityId: projectId,
        collegeId: profile.collegeId,
        details: { milestoneStatus, rating },
      });

      res.json({ review: saved });
    } catch (err) {
      console.error('POST /api/faculty/projects/:projectId/review failed:', err);
      res.status(500).json({ error: 'Failed to save project review' });
    }
  },
);

// ==================== FACULTY MENTORSHIP RESPONSE ====================
facultyRouter.patch(
  '/api/faculty/mentorship/:id',
  requireAuth,
  requireRole('faculty', 'college_admin', 'platform_admin'),
  async (req: AuthRequest, res) => {
    try {
      const profile = req.profile!;
      const id = Number(req.params['id']);
      const { status, responseNotes } = req.body ?? {};
      if (!['accepted', 'declined', 'completed'].includes(status)) {
        res.status(400).json({ error: 'Invalid mentorship status' });
        return;
      }

      const rows = await db
        .select()
        .from(facultyMentorshipRequests)
        .where(eq(facultyMentorshipRequests.id, id))
        .limit(1);
      const item = rows[0];
      if (!item) {
        res.status(404).json({ error: 'Mentorship request not found' });
        return;
      }
      if (item.facultyId !== profile.id) {
        res.status(403).json({ error: 'Forbidden: Only the assigned faculty mentor can respond.' });
        return;
      }

      const [updated] = await db
        .update(facultyMentorshipRequests)
        .set({
          status,
          responseNotes: typeof responseNotes === 'string' ? responseNotes.trim().slice(0, 800) : item.responseNotes,
          updatedAt: new Date(),
        })
        .where(eq(facultyMentorshipRequests.id, id))
        .returning();

      await createNotification(
        item.studentId,
        'mentorship',
        `Mentorship Request ${status === 'accepted' ? 'Accepted' : status === 'completed' ? 'Completed' : 'Declined'}`,
        `${profile.fullName} updated your mentorship request "${item.topic}" to ${status}.`,
        '/student/projects',
        { sendEmail: true },
      );

      res.json({ mentorship: updated });
    } catch (err) {
      console.error('PATCH /api/faculty/mentorship/:id failed:', err);
      res.status(500).json({ error: 'Failed to update mentorship request' });
    }
  },
);

// ==================== FACULTY ACADEMIC ANNOUNCEMENTS ====================
facultyRouter.post(
  '/api/faculty/announcements',
  requireAuth,
  requireRole('faculty', 'college_admin', 'platform_admin'),
  async (req: AuthRequest, res) => {
    try {
      const profile = req.profile!;
      if (!profile.collegeId) {
        res.status(403).json({ error: 'Verified college affiliation is required to post academic notices.' });
        return;
      }
      const b = req.body ?? {};
      if (!b.title || !b.summary) {
        res.status(400).json({ error: 'Title and summary are required.' });
        return;
      }

      const [created] = await db
        .insert(announcements)
        .values({
          collegeId: profile.collegeId,
          title: String(b.title).trim().slice(0, 180),
          category: String(b.category || 'Academic Notices').trim(),
          summary: String(b.summary).trim().slice(0, 300),
          content: String(b.content || b.summary).trim(),
          authorName: `${profile.fullName} (Faculty)`,
          isPinned: Boolean(b.isPinned),
          createdBy: profile.id,
        })
        .returning();

      res.status(201).json({ announcement: created });
    } catch (err) {
      console.error('POST /api/faculty/announcements failed:', err);
      res.status(500).json({ error: 'Failed to publish academic notice' });
    }
  },
);

// ==================== STUDENT -> FACULTY DIRECTORY & MENTORSHIP REQUESTS ====================
facultyRouter.get('/api/student/faculty-directory', requireAuth, async (req: AuthRequest, res) => {
  try {
    const profile = req.profile!;
    if (!profile.collegeId) {
      res.json({ faculty: [] });
      return;
    }

    const [collegeProfiles, facultyRoleRows, facultyMems] = await Promise.all([
      db.select().from(profiles).where(eq(profiles.collegeId, profile.collegeId)),
      db.select().from(userRoles).where(and(eq(userRoles.role, 'faculty'), eq(userRoles.status, 'active'))),
      db
        .select()
        .from(collegeMemberships)
        .where(
          and(
            eq(collegeMemberships.collegeId, profile.collegeId),
            eq(collegeMemberships.membershipRole, 'faculty'),
            eq(collegeMemberships.status, 'approved'),
          ),
        ),
    ]);

    const roleUserIds = new Set(facultyRoleRows.map((r) => r.userId));
    const memUserIds = new Set(facultyMems.map((m) => m.userId));

    const facultyList = collegeProfiles
      .filter((p) => p.role === 'faculty' || roleUserIds.has(p.id) || memUserIds.has(p.id))
      .map((f) => ({
        id: f.id,
        fullName: f.fullName,
        department: f.department,
        bio: f.bio,
        skills: f.skills,
      }));

    res.json({ faculty: facultyList });
  } catch (err) {
    console.error('GET /api/student/faculty-directory failed:', err);
    res.status(500).json({ error: 'Failed to load college faculty directory' });
  }
});

facultyRouter.get('/api/student/mentorship-requests', requireAuth, async (req: AuthRequest, res) => {
  try {
    const profile = req.profile!;
    const rows = await db
      .select()
      .from(facultyMentorshipRequests)
      .where(eq(facultyMentorshipRequests.studentId, profile.id))
      .orderBy(desc(facultyMentorshipRequests.createdAt));

    const facultyIds = Array.from(new Set(rows.map((r) => r.facultyId)));
    const facultyProfiles =
      facultyIds.length > 0 ? await db.select().from(profiles).where(inArray(profiles.id, facultyIds)) : [];
    const facultyMap = new Map(facultyProfiles.map((f) => [f.id, f]));

    res.json({
      requests: rows.map((r) => ({
        ...r,
        facultyName: facultyMap.get(r.facultyId)?.fullName || 'Faculty Mentor',
      })),
    });
  } catch (err) {
    console.error('GET /api/student/mentorship-requests failed:', err);
    res.status(500).json({ error: 'Failed to load mentorship requests' });
  }
});

facultyRouter.post('/api/student/mentorship-requests', requireAuth, async (req: AuthRequest, res) => {
  try {
    const profile = req.profile!;
    if (!profile.collegeId) {
      res.status(400).json({ error: 'Please link your verified college in your profile before requesting faculty mentorship.' });
      return;
    }
    const { facultyId, projectId, topic, message } = req.body ?? {};
    const targetFacultyId = Number(facultyId);
    if (!Number.isInteger(targetFacultyId) || targetFacultyId <= 0 || !String(topic || '').trim()) {
      res.status(400).json({ error: 'Please select a faculty mentor and enter a mentorship topic.' });
      return;
    }

    const facultyRows = await db.select().from(profiles).where(eq(profiles.id, targetFacultyId)).limit(1);
    const faculty = facultyRows[0];
    if (!faculty || faculty.collegeId !== profile.collegeId) {
      res.status(403).json({ error: 'Selected mentor must belong to your verified college.' });
      return;
    }

    const facultyCtx = await getUserRoleContext(faculty);
    if (!facultyCtx.authorizedRoles.includes('faculty')) {
      res.status(400).json({ error: 'Selected user does not hold an approved Faculty role.' });
      return;
    }

    const [created] = await db
      .insert(facultyMentorshipRequests)
      .values({
        studentId: profile.id,
        facultyId: targetFacultyId,
        collegeId: profile.collegeId,
        projectId: Number(projectId) > 0 ? Number(projectId) : null,
        topic: String(topic).trim().slice(0, 160),
        message: String(message || '').trim().slice(0, 800),
      })
      .returning();

    await createNotification(
      targetFacultyId,
      'mentorship',
      'New Student Mentorship Request',
      `${profile.fullName} requested mentorship on "${created.topic}".`,
      '/faculty/mentorship',
      { sendEmail: true },
    );

    res.status(201).json({ request: created });
  } catch (err) {
    console.error('POST /api/student/mentorship-requests failed:', err);
    res.status(500).json({ error: 'Failed to submit mentorship request' });
  }
});
