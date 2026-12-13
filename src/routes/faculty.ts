import { Router } from 'express';
import { and, desc, eq, inArray } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  announcements,
  clubActivities,
  clubActivityAttendance,
  clubFacultyAssignments,
  clubMembers,
  clubs,
  collegeMemberships,
  colleges,
  eventApprovals,
  eventAttendance,
  eventProposals,
  events,
  facultyClasses,
  facultyEventAssignments,
  facultyMentorshipRequests,
  facultyProjectReviews,
  profiles,
  projects,
  projectTasks,
  reports,
  userRoles,
  volunteerApplications,
  volunteerAssignments,
  volunteerAttendance,
  volunteerLeaders,
  volunteerOpportunities,
  volunteerTeamMembers,
  volunteerTeams,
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
      const isCollegeAdmin = roleCtx.authorizedRoles.includes('college_admin');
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
          collegeEvents: [],
          announcements: [],
          assignedClubs: [],
          allCollegeClubs: [],
          membershipRequests: [],
          clubMembers: [],
          volunteerApplications: [],
          volunteerTeams: [],
          volunteerLeaders: [],
          proposals: [],
          eventApprovals: [],
          reports: [],
          attendanceSummary: {
            eventPresentCount: 0,
            volunteerVerifiedCount: 0,
            clubActivityPresentCount: 0,
            clubActivitiesCount: 0,
          },
          analytics: {
            classesCount: 0,
            studentsCount: 0,
            projectsCount: 0,
            reviewsCount: 0,
            pendingMentorshipsCount: 0,
            assignedEventsCount: 0,
            assignedClubsCount: 0,
            pendingApprovalsCount: 0,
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
        collegeClubs,
        clubFacRows,
        allClubMembers,
        collegeClubActivities,
        allClubActivityAtt,
        collegeVolOpps,
        allVolApps,
        collegeVolTeams,
        collegeVolLeaders,
        allVolAtt,
        allEventAtt,
        collegeProposals,
        collegeApprovals,
        collegeReports,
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
        db.select().from(clubs).where(eq(clubs.collegeId, targetCollegeId)).orderBy(clubs.name),
        db
          .select()
          .from(clubFacultyAssignments)
          .where(and(eq(clubFacultyAssignments.collegeId, targetCollegeId), eq(clubFacultyAssignments.status, 'active'))),
        db.select().from(clubMembers),
        db
          .select()
          .from(clubActivities)
          .where(eq(clubActivities.collegeId, targetCollegeId))
          .orderBy(desc(clubActivities.activityDate)),
        db.select().from(clubActivityAttendance),
        db.select().from(volunteerOpportunities).where(eq(volunteerOpportunities.collegeId, targetCollegeId)),
        db.select().from(volunteerApplications).orderBy(desc(volunteerApplications.createdAt)),
        db.select().from(volunteerTeams).where(eq(volunteerTeams.collegeId, targetCollegeId)),
        db.select().from(volunteerLeaders).where(eq(volunteerLeaders.collegeId, targetCollegeId)),
        db.select().from(volunteerAttendance),
        db.select().from(eventAttendance),
        db
          .select()
          .from(eventProposals)
          .where(eq(eventProposals.collegeId, targetCollegeId))
          .orderBy(desc(eventProposals.createdAt)),
        db
          .select()
          .from(eventApprovals)
          .where(eq(eventApprovals.collegeId, targetCollegeId))
          .orderBy(desc(eventApprovals.createdAt)),
        db
          .select()
          .from(reports)
          .where(eq(reports.collegeId, targetCollegeId))
          .orderBy(desc(reports.createdAt)),
      ]);

      const memberUserIds = new Set(collegeMems.filter((m) => m.membershipRole === 'student').map((m) => m.userId));
      const studentProfiles = collegeProfiles.filter(
        (p) => p.role === 'student' || memberUserIds.has(p.id),
      );
      const studentIdSet = new Set(studentProfiles.map((s) => s.id));
      const profileMap = new Map(collegeProfiles.map((p) => [p.id, p]));
      const eventMap = new Map(collegeEvents.map((e) => [e.id, e]));
      const collegeEventIds = new Set(collegeEvents.map((e) => e.id));

      const advisedClubIdSet = new Set<number>(roleCtx.advisedClubIds);
      for (const c of collegeClubs) {
        if (c.facultyAdvisorId === profile.id) advisedClubIdSet.add(c.id);
      }
      for (const cfa of clubFacRows) {
        if (cfa.facultyId === profile.id) advisedClubIdSet.add(cfa.clubId);
      }

      const scopedClubIds = new Set(
        isCollegeAdmin || isPlatformAdmin
          ? collegeClubs.map((c) => c.id)
          : Array.from(advisedClubIdSet),
      );

      const enrichedCollegeClubs = collegeClubs.map((c) => ({
        ...c,
        isAdvisedByMe: advisedClubIdSet.has(c.id),
        coordinatorName: c.coordinatorId ? profileMap.get(c.coordinatorId)?.fullName || c.presidentName : c.presidentName,
        facultyAdvisorName: c.facultyAdvisorId ? profileMap.get(c.facultyAdvisorId)?.fullName || '' : '',
        memberCount: allClubMembers.filter((m) => m.clubId === c.id && m.status === 'active').length,
        pendingCount: allClubMembers.filter((m) => m.clubId === c.id && m.status === 'pending').length,
        activitiesCount: collegeClubActivities.filter((a) => a.clubId === c.id).length,
      }));

      const assignedClubs = enrichedCollegeClubs.filter((c) => scopedClubIds.has(c.id));
      const clubMap = new Map(collegeClubs.map((c) => [c.id, c]));

      const clubMembersScoped = allClubMembers
        .filter((m) => scopedClubIds.has(m.clubId))
        .map((m) => ({
          ...m,
          clubName: clubMap.get(m.clubId)?.name || 'Club',
          userName: profileMap.get(m.userId)?.fullName || 'Student',
          userEmail: profileMap.get(m.userId)?.email || '',
          department: profileMap.get(m.userId)?.department || '',
        }));

      const membershipRequests = clubMembersScoped.filter((m) => m.status === 'pending');

      const oppMap = new Map(collegeVolOpps.map((o) => [o.id, o]));
      const scopedVolApps = allVolApps
        .filter((a) => oppMap.has(a.opportunityId))
        .map((a) => {
          const opp = oppMap.get(a.opportunityId);
          const applicant = profileMap.get(a.userId);
          return {
            ...a,
            opportunityTitle: opp?.title || 'Volunteer Opportunity',
            roleName: opp?.roleName || '',
            clubId: opp?.clubId || null,
            eventTitle: a.eventId ? eventMap.get(a.eventId)?.title || '' : '',
            studentName: applicant?.fullName || 'Student',
            studentEmail: applicant?.email || '',
            department: applicant?.department || '',
          };
        });

      const teamMap = new Map(collegeVolTeams.map((t) => [t.id, t]));
      const enrichedLeaders = collegeVolLeaders.map((vl) => ({
        ...vl,
        userName: profileMap.get(vl.userId)?.fullName || 'Volunteer',
        userEmail: profileMap.get(vl.userId)?.email || '',
        teamName: teamMap.get(vl.teamId)?.name || 'Team',
      }));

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

      const collegeClubIdSet = new Set(collegeClubs.map((c) => c.id));
      const eventPresentCount = allEventAtt.filter((a) => collegeEventIds.has(a.eventId) && a.status === 'present').length;
      const volunteerVerifiedCount = allVolAtt.filter(
        (v) => v.eventId && collegeEventIds.has(v.eventId) && (v.status === 'verified' || v.status === 'present'),
      ).length;
      const clubActivityPresentCount = allClubActivityAtt.filter(
        (ca) => collegeClubIdSet.has(ca.clubId) && ca.status === 'present',
      ).length;

      const pendingApprovalsCount = collegeEvents.filter(
        (e) =>
          (e.facultyAdvisorId === profile.id || (e.clubId && advisedClubIdSet.has(e.clubId)) || isCollegeAdmin || isPlatformAdmin) &&
          ['Submitted', 'Under Review', 'Pending Approval'].includes(e.status),
      ).length;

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
        collegeEvents: collegeEvents.map((ev) => ({
          ...ev,
          checkInSecret: undefined,
          clubName: ev.clubId ? clubMap.get(ev.clubId)?.name || '' : '',
        })),
        announcements: collegeAnnouncements,
        assignedClubs,
        allCollegeClubs: enrichedCollegeClubs,
        membershipRequests,
        clubMembers: clubMembersScoped,
        volunteerApplications: scopedVolApps,
        volunteerTeams: collegeVolTeams,
        volunteerLeaders: enrichedLeaders,
        proposals: collegeProposals.map((pr) => ({
          ...pr,
          proposerName: profileMap.get(pr.proposerId)?.fullName || 'Student',
          proposerEmail: profileMap.get(pr.proposerId)?.email || '',
          clubName: pr.clubId ? clubMap.get(pr.clubId)?.name || '' : '',
        })),
        eventApprovals: collegeApprovals.map((ap) => ({
          ...ap,
          reviewerName: ap.reviewerId ? profileMap.get(ap.reviewerId)?.fullName || 'Reviewer' : 'Reviewer',
        })),
        reports: collegeReports.map((rep) => ({
          ...rep,
          reporterName: profileMap.get(rep.reporterId)?.fullName || 'Member',
        })),
        attendanceSummary: {
          eventPresentCount,
          volunteerVerifiedCount,
          clubActivityPresentCount,
          clubActivitiesCount: collegeClubActivities.length,
        },
        analytics: {
          classesCount: classRows.length,
          studentsCount: studentProfiles.length,
          projectsCount: collegeProjects.length,
          reviewsCount: reviewRows.filter((r) => r.facultyId === profile.id).length,
          pendingMentorshipsCount: mentorshipRows.filter((m) => m.status === 'pending').length,
          assignedEventsCount: eventAssignmentRows.length,
          assignedClubsCount: assignedClubs.length,
          pendingApprovalsCount,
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

// ==================== FACULTY CLUB & VOLUNTEER OVERSIGHT + EVENT APPROVALS ====================
facultyRouter.patch(
  '/api/faculty/clubs/:clubId/members/:memberId',
  requireAuth,
  requireRole('faculty', 'college_admin', 'platform_admin'),
  async (req: AuthRequest, res) => {
    try {
      const profile = req.profile!;
      const clubId = Number(req.params['clubId']);
      const memberId = Number(req.params['memberId']);
      const { status, role } = req.body ?? {};
      if (!['active', 'rejected'].includes(status)) {
        res.status(400).json({ error: 'Status must be active or rejected.' });
        return;
      }

      const clubRows = await db.select().from(clubs).where(eq(clubs.id, clubId)).limit(1);
      const club = clubRows[0];
      if (!club) {
        res.status(404).json({ error: 'Club not found' });
        return;
      }

      const roleCtx = await getUserRoleContext(profile);
      const isPlatformAdmin = roleCtx.authorizedRoles.includes('platform_admin');
      const isCollegeAdmin = roleCtx.authorizedRoles.includes('college_admin') && profile.collegeId === club.collegeId;
      const isAdvisor =
        club.facultyAdvisorId === profile.id || roleCtx.advisedClubIds.includes(clubId);

      if (!isPlatformAdmin && !isCollegeAdmin && !isAdvisor) {
        res.status(403).json({ error: 'Forbidden: Only an assigned Faculty Advisor or College Admin can review club members.' });
        return;
      }

      const memberRows = await db
        .select()
        .from(clubMembers)
        .where(and(eq(clubMembers.id, memberId), eq(clubMembers.clubId, clubId)))
        .limit(1);
      const member = memberRows[0];
      if (!member) {
        res.status(404).json({ error: 'Club membership request not found' });
        return;
      }

      const nextClubRole = ['member', 'volunteer', 'coordinator'].includes(role) ? role : member.role;
      const [updated] = await db
        .update(clubMembers)
        .set({
          status,
          role: nextClubRole,
          reviewedBy: profile.id,
          updatedAt: new Date(),
        })
        .where(eq(clubMembers.id, memberId))
        .returning();

      if (status === 'active') {
        await db
          .insert(userRoles)
          .values({
            userId: member.userId,
            role: 'club_member',
            collegeId: club.collegeId,
            clubId: club.id,
            status: 'active',
            grantedBy: profile.id,
          })
          .onConflictDoUpdate({
            target: [userRoles.userId, userRoles.role],
            set: { status: 'active', collegeId: club.collegeId, clubId: club.id, grantedBy: profile.id, updatedAt: new Date() },
          });
      }

      await createNotification(
        member.userId,
        'club_membership',
        `Club Membership ${status === 'active' ? 'Approved' : 'Declined'}`,
        `Faculty Advisor ${profile.fullName} marked your membership request for ${club.name} as ${status}.`,
        status === 'active' ? '/club-member/dashboard' : '/student/clubs',
        { sendEmail: true },
      );

      await logAudit({
        actorId: profile.id,
        actorEmail: profile.email,
        actorRole: profile.role,
        action: `faculty.club_member_${status}`,
        entityType: 'club_member',
        entityId: memberId,
        collegeId: club.collegeId,
        details: { clubId, targetUserId: member.userId },
      });

      res.json({ member: updated });
    } catch (err) {
      console.error('PATCH /api/faculty/clubs/:clubId/members/:memberId failed:', err);
      res.status(500).json({ error: 'Failed to update club membership' });
    }
  },
);

facultyRouter.patch(
  '/api/faculty/volunteers/applications/:appId',
  requireAuth,
  requireRole('faculty', 'college_admin', 'platform_admin'),
  async (req: AuthRequest, res) => {
    try {
      const profile = req.profile!;
      const appId = Number(req.params['appId']);
      const { status, reviewNotes, teamId, assignedRole, shiftTime, locationArea } = req.body ?? {};
      if (!['under_review', 'shortlisted', 'selected', 'approved', 'rejected'].includes(status)) {
        res.status(400).json({ error: 'Invalid volunteer application decision.' });
        return;
      }

      const appRows = await db.select().from(volunteerApplications).where(eq(volunteerApplications.id, appId)).limit(1);
      const app = appRows[0];
      if (!app) {
        res.status(404).json({ error: 'Volunteer application not found' });
        return;
      }

      const oppRows = await db
        .select()
        .from(volunteerOpportunities)
        .where(eq(volunteerOpportunities.id, app.opportunityId))
        .limit(1);
      const opp = oppRows[0];
      const targetCollegeId = opp?.collegeId || profile.collegeId;

      const roleCtx = await getUserRoleContext(profile);
      const isPlatformAdmin = roleCtx.authorizedRoles.includes('platform_admin');
      if (!isPlatformAdmin && targetCollegeId !== profile.collegeId) {
        res.status(403).json({ error: 'Forbidden: Faculty can only review volunteer applications in their own college.' });
        return;
      }

      const nextStatus = status === 'approved' ? 'selected' : status;
      const history = [
        ...(Array.isArray(app.statusHistory) ? app.statusHistory : []),
        {
          status: nextStatus,
          actorId: profile.id,
          note: typeof reviewNotes === 'string' ? reviewNotes.trim().slice(0, 300) : '',
          at: new Date().toISOString(),
        },
      ];

      const [updated] = await db
        .update(volunteerApplications)
        .set({
          status: nextStatus,
          teamId: Number(teamId) > 0 ? Number(teamId) : app.teamId,
          statusHistory: history,
          reviewedBy: profile.id,
          reviewNotes: typeof reviewNotes === 'string' ? reviewNotes.trim().slice(0, 600) : app.reviewNotes,
          reviewedAt: new Date(),
        })
        .where(eq(volunteerApplications.id, appId))
        .returning();

      if (nextStatus === 'selected') {
        const [assignment] = await db
          .insert(volunteerAssignments)
          .values({
            applicationId: app.id,
            opportunityId: app.opportunityId,
            eventId: app.eventId,
            teamId: Number(teamId) > 0 ? Number(teamId) : app.teamId,
            userId: app.userId,
            assignedRole: String(assignedRole || opp?.roleName || 'Volunteer').trim().slice(0, 100),
            shiftTime: String(shiftTime || '').trim().slice(0, 100),
            locationArea: String(locationArea || '').trim().slice(0, 120),
            assignedBy: profile.id,
            status: 'active',
          })
          .returning();

        await db
          .insert(userRoles)
          .values({
            userId: app.userId,
            role: 'volunteer',
            collegeId: targetCollegeId ?? null,
            clubId: opp?.clubId ?? null,
            status: 'active',
            grantedBy: profile.id,
          })
          .onConflictDoUpdate({
            target: [userRoles.userId, userRoles.role],
            set: { status: 'active', collegeId: targetCollegeId ?? null, grantedBy: profile.id, updatedAt: new Date() },
          });

        const chosenTeamId = Number(teamId) > 0 ? Number(teamId) : app.teamId;
        if (chosenTeamId) {
          await db
            .insert(volunteerTeamMembers)
            .values({
              teamId: chosenTeamId,
              userId: app.userId,
              assignmentId: assignment.id,
              roleInTeam: assignment.assignedRole,
              status: 'active',
              addedBy: profile.id,
            })
            .onConflictDoNothing();
        }
      }

      await createNotification(
        app.userId,
        'volunteer_application',
        `Volunteer Application: ${nextStatus.replace('_', ' ')}`,
        `Your volunteer application for "${opp?.title || 'Campus Role'}" was marked ${nextStatus.replace('_', ' ')} by ${profile.fullName}.`,
        nextStatus === 'selected' ? '/volunteer/dashboard' : '/student/volunteer-applications',
        { sendEmail: true },
      );

      res.json({ application: updated });
    } catch (err) {
      console.error('PATCH /api/faculty/volunteers/applications/:appId failed:', err);
      res.status(500).json({ error: 'Failed to update volunteer application' });
    }
  },
);

facultyRouter.post(
  '/api/faculty/volunteer-teams/:teamId/leaders',
  requireAuth,
  requireRole('faculty', 'college_admin', 'platform_admin'),
  async (req: AuthRequest, res) => {
    try {
      const profile = req.profile!;
      const teamId = Number(req.params['teamId']);
      const targetUserId = Number(req.body?.userId);
      const title = String(req.body?.title || 'Volunteer Leader').trim().slice(0, 100);
      if (!Number.isInteger(targetUserId) || targetUserId <= 0) {
        res.status(400).json({ error: 'Valid userId is required.' });
        return;
      }

      const teamRows = await db.select().from(volunteerTeams).where(eq(volunteerTeams.id, teamId)).limit(1);
      const team = teamRows[0];
      if (!team) {
        res.status(404).json({ error: 'Volunteer team not found' });
        return;
      }

      const roleCtx = await getUserRoleContext(profile);
      const isPlatformAdmin = roleCtx.authorizedRoles.includes('platform_admin');
      if (!isPlatformAdmin && team.collegeId !== profile.collegeId) {
        res.status(403).json({ error: 'Forbidden: Team belongs to another college.' });
        return;
      }

      const [leader] = await db
        .insert(volunteerLeaders)
        .values({
          teamId,
          userId: targetUserId,
          collegeId: team.collegeId,
          eventId: team.eventId,
          clubId: team.clubId,
          title,
          status: 'active',
          assignedBy: profile.id,
          approvedBy: profile.id,
        })
        .onConflictDoUpdate({
          target: [volunteerLeaders.teamId, volunteerLeaders.userId],
          set: { status: 'active', title, approvedBy: profile.id },
        })
        .returning();

      await db
        .insert(volunteerTeamMembers)
        .values({
          teamId,
          userId: targetUserId,
          roleInTeam: title,
          status: 'active',
          addedBy: profile.id,
        })
        .onConflictDoNothing();

      for (const roleName of ['volunteer', 'volunteer_leader'] as const) {
        await db
          .insert(userRoles)
          .values({
            userId: targetUserId,
            role: roleName,
            collegeId: team.collegeId,
            clubId: team.clubId,
            status: 'active',
            grantedBy: profile.id,
          })
          .onConflictDoUpdate({
            target: [userRoles.userId, userRoles.role],
            set: { status: 'active', collegeId: team.collegeId, grantedBy: profile.id, updatedAt: new Date() },
          });
      }

      await createNotification(
        targetUserId,
        'volunteer_leader',
        'Appointed Volunteer Leader',
        `Faculty Advisor ${profile.fullName} approved you as ${title} for team "${team.name}".`,
        '/volunteer-leader/dashboard',
        { sendEmail: true },
      );

      res.status(201).json({ leader });
    } catch (err) {
      console.error('POST /api/faculty/volunteer-teams/:teamId/leaders failed:', err);
      res.status(500).json({ error: 'Failed to assign volunteer leader' });
    }
  },
);

facultyRouter.patch(
  '/api/faculty/events/:eventId/review',
  requireAuth,
  requireRole('faculty', 'college_admin', 'platform_admin'),
  async (req: AuthRequest, res) => {
    try {
      const profile = req.profile!;
      const eventId = Number(req.params['eventId']);
      const { decision, reviewNotes } = req.body ?? {};
      if (!['approve', 'request_changes', 'reject'].includes(decision)) {
        res.status(400).json({ error: 'Decision must be approve, request_changes, or reject.' });
        return;
      }

      const evRows = await db.select().from(events).where(eq(events.id, eventId)).limit(1);
      const event = evRows[0];
      if (!event) {
        res.status(404).json({ error: 'Event not found' });
        return;
      }

      const roleCtx = await getUserRoleContext(profile);
      const isPlatformAdmin = roleCtx.authorizedRoles.includes('platform_admin');
      const isCollegeAdmin = roleCtx.authorizedRoles.includes('college_admin') && profile.collegeId === event.collegeId;
      const isAssignedFaculty =
        event.facultyAdvisorId === profile.id ||
        (event.clubId && roleCtx.advisedClubIds.includes(event.clubId)) ||
        (await db
          .select()
          .from(facultyEventAssignments)
          .where(and(eq(facultyEventAssignments.eventId, eventId), eq(facultyEventAssignments.facultyId, profile.id)))
          .limit(1)
        ).length > 0;

      if (!isPlatformAdmin && !isCollegeAdmin && !(profile.collegeId === event.collegeId && isAssignedFaculty)) {
        res.status(403).json({ error: 'Forbidden: Only assigned Faculty Advisor or College Admin can review this event.' });
        return;
      }

      let nextStatus: typeof events.$inferSelect.status = 'Changes Requested';
      if (decision === 'approve') {
        nextStatus = 'Pending Approval';
      } else if (decision === 'reject') {
        nextStatus = 'Rejected';
      }

      const notes = typeof reviewNotes === 'string' ? reviewNotes.trim().slice(0, 800) : '';
      const [updated] = await db
        .update(events)
        .set({
          status: nextStatus,
          reviewedBy: profile.id,
          reviewedAt: new Date(),
          reviewNotes: notes,
          updatedAt: new Date(),
        })
        .where(eq(events.id, eventId))
        .returning();

      await db.insert(eventApprovals).values({
        eventId,
        collegeId: event.collegeId,
        reviewerId: profile.id,
        reviewerRole: 'faculty',
        stage: 'faculty_review',
        decision: decision === 'approve' ? 'approved' : String(decision),
        comments: notes,
      });

      const ownerId = event.organizerId || event.createdBy;
      if (ownerId) {
        await createNotification(
          ownerId,
          'event_review',
          `Faculty Event Review: ${nextStatus}`,
          `${profile.fullName} reviewed "${event.title}" (${nextStatus}).${notes ? ` Notes: ${notes}` : ''}`,
          '/organizer/pending-approvals',
          { sendEmail: true },
        );
      }

      await logAudit({
        actorId: profile.id,
        actorEmail: profile.email,
        actorRole: 'faculty',
        action: `faculty.event_${decision}`,
        entityType: 'event',
        entityId: eventId,
        collegeId: event.collegeId,
        details: { nextStatus, notes },
      });

      res.json({ event: { ...updated, checkInSecret: undefined } });
    } catch (err) {
      console.error('PATCH /api/faculty/events/:eventId/review failed:', err);
      res.status(500).json({ error: 'Failed to submit faculty event review' });
    }
  },
);

facultyRouter.patch(
  '/api/faculty/proposals/:proposalId',
  requireAuth,
  requireRole('faculty', 'college_admin', 'platform_admin'),
  async (req: AuthRequest, res) => {
    try {
      const profile = req.profile!;
      const proposalId = Number(req.params['proposalId']);
      const { status, reviewNotes } = req.body ?? {};
      if (!['Approved', 'Changes Requested', 'Rejected'].includes(status)) {
        res.status(400).json({ error: 'Status must be Approved, Changes Requested, or Rejected.' });
        return;
      }

      const rows = await db.select().from(eventProposals).where(eq(eventProposals.id, proposalId)).limit(1);
      const proposal = rows[0];
      if (!proposal) {
        res.status(404).json({ error: 'Event proposal not found' });
        return;
      }

      const roleCtx = await getUserRoleContext(profile);
      if (!roleCtx.authorizedRoles.includes('platform_admin') && proposal.collegeId !== profile.collegeId) {
        res.status(403).json({ error: 'Forbidden: Proposal belongs to another college.' });
        return;
      }

      const notes = typeof reviewNotes === 'string' ? reviewNotes.trim().slice(0, 800) : '';
      const [updated] = await db
        .update(eventProposals)
        .set({
          status,
          reviewNotes: notes,
          reviewedBy: profile.id,
          reviewedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(eventProposals.id, proposalId))
        .returning();

      await createNotification(
        proposal.proposerId,
        'proposal_review',
        `Faculty Proposal Review: ${status}`,
        `Faculty Advisor ${profile.fullName} updated "${proposal.title}" to ${status}.`,
        '/student/proposals',
        { sendEmail: true },
      );

      res.json({ proposal: updated });
    } catch (err) {
      console.error('PATCH /api/faculty/proposals/:proposalId failed:', err);
      res.status(500).json({ error: 'Failed to review event proposal' });
    }
  },
);
