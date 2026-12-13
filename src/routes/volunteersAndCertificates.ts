import { Router } from 'express';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  announcements,
  attendanceAuditLogs,
  certificates,
  certificateTemplates,
  certificateVerificationRecords,
  clubs,
  colleges,
  events,
  profiles,
  roleAssignments,
  uploadedFiles,
  userRoles,
  volunteerApplications,
  volunteerAssignments,
  volunteerAttendance,
  volunteerChecklists,
  volunteerDutySchedules,
  volunteerIssueReports,
  volunteerLeaders,
  volunteerOpportunities,
  volunteerTasks,
  volunteerTeamMembers,
  volunteerTeams,
} from '../db/schema.ts';
import {
  canManageClubActivity,
  canManageEventAction,
  canManageVolunteerTeam,
  getUserRoleContext,
  hasAuthorizedRole,
  requireAuth,
  requireRole,
  type AuthRequest,
} from '../middleware/auth.ts';
import { logAudit } from '../services/audit.ts';
import {
  checkCertificateEligibility,
  issueVerifiedCertificate,
  type CertificateCategory,
} from '../services/certificates.ts';
import { createNotification } from '../services/notifications.ts';
import { getBaseAppUrl, isCollegeAdminFor } from './helpers.ts';

export const volunteersAndCertificatesRouter = Router();

const VALID_CERT_TYPES: CertificateCategory[] = [
  'participant',
  'volunteer',
  'club_member',
  'leadership',
  'winner',
  'coordinator',
];

// ==================== VOLUNTEER OPPORTUNITIES & APPLICATIONS ====================
volunteersAndCertificatesRouter.get('/api/volunteers/opportunities', async (_req, res) => {
  try {
    const [opps, allEvents, allColleges, allApps] = await Promise.all([
      db.select().from(volunteerOpportunities).orderBy(desc(volunteerOpportunities.createdAt)),
      db.select().from(events),
      db.select().from(colleges),
      db.select().from(volunteerApplications),
    ]);
    const eventMap = new Map(allEvents.map((e) => [e.id, e]));
    const collegeMap = new Map(allColleges.map((c) => [c.id, c]));

    res.json({
      opportunities: opps.map((o) => {
        const ev = o.eventId ? eventMap.get(o.eventId) : undefined;
        const col = o.collegeId ? collegeMap.get(o.collegeId) : undefined;
        const approvedCount = allApps.filter((a) => a.opportunityId === o.id && a.status === 'approved').length;
        return {
          ...o,
          eventTitle: ev?.title || '',
          eventDate: ev?.eventDate || '',
          collegeName: col?.name || '',
          approvedCount,
        };
      }),
    });
  } catch (err) {
    console.error('GET /api/volunteers/opportunities failed:', err);
    res.status(500).json({ error: 'Failed to load volunteer opportunities' });
  }
});

volunteersAndCertificatesRouter.post('/api/volunteers/opportunities', requireAuth, async (req: AuthRequest, res) => {
  try {
    const profile = req.profile!;
    const { eventId, clubId, title, roleName, description, duties, slotsNeeded, hoursEstimated, deadline } = req.body ?? {};
    const evId = Number(eventId) || null;
    let targetCollegeId = profile.collegeId || null;
    let targetClubId = Number(clubId) > 0 ? Number(clubId) : null;

    if (evId) {
      const evRows = await db.select().from(events).where(eq(events.id, evId)).limit(1);
      if (!evRows[0]) {
        res.status(404).json({ error: 'Event not found' });
        return;
      }
      targetCollegeId = evRows[0].collegeId;
      targetClubId = targetClubId || evRows[0].clubId;
    }

    const authCheck = await canManageEventAction(profile, {
      collegeId: targetCollegeId,
      clubId: targetClubId,
      action: 'manage_volunteers',
    });
    if (!authCheck.allowed) {
      res.status(403).json({ error: authCheck.reason || 'Forbidden: Volunteer management permission required.' });
      return;
    }

    if (!title || !roleName || !description) {
      res.status(400).json({ error: 'Title, role name, and description are required.' });
      return;
    }

    const [created] = await db
      .insert(volunteerOpportunities)
      .values({
        eventId: evId,
        clubId: targetClubId,
        collegeId: targetCollegeId,
        title: String(title).trim().slice(0, 160),
        roleName: String(roleName).trim().slice(0, 100),
        description: String(description).trim().slice(0, 1500),
        duties: Array.isArray(duties) ? duties.map(String).slice(0, 12) : [],
        slotsNeeded: Math.max(1, Number(slotsNeeded) || 10),
        hoursEstimated: Math.max(1, Number(hoursEstimated) || 4),
        deadline: String(deadline || ''),
        status: 'open',
        createdBy: profile.id,
      })
      .returning();

    if (evId) {
      await db.update(events).set({ volunteerRecruitmentOpen: true }).where(eq(events.id, evId));
    }

    res.status(201).json({ opportunity: created });
  } catch (err) {
    console.error('POST /api/volunteers/opportunities failed:', err);
    res.status(500).json({ error: 'Failed to create volunteer opportunity' });
  }
});

volunteersAndCertificatesRouter.post('/api/volunteers/opportunities/:id/apply', requireAuth, async (req: AuthRequest, res) => {
  try {
    const opportunityId = Number(req.params['id']);
    const profile = req.profile!;
    const { motivation, skillsSummary, availability, preferredTeam, experience, additionalInfo } = req.body ?? {};

    const oppRows = await db
      .select()
      .from(volunteerOpportunities)
      .where(eq(volunteerOpportunities.id, opportunityId))
      .limit(1);
    const opp = oppRows[0];
    if (!opp || opp.status !== 'open') {
      res.status(404).json({ error: 'Volunteer opportunity is not open' });
      return;
    }

    const existing = await db
      .select()
      .from(volunteerApplications)
      .where(and(eq(volunteerApplications.opportunityId, opportunityId), eq(volunteerApplications.userId, profile.id)))
      .limit(1);
    if (existing.length > 0 && existing[0].status !== 'withdrawn') {
      res.status(409).json({ error: 'You have already applied for this volunteer role.' });
      return;
    }

    const initialHistory = [{ status: 'applied', actorId: profile.id, note: 'Application submitted', at: new Date().toISOString() }];
    const [created] = existing[0]
      ? await db
          .update(volunteerApplications)
          .set({
            motivation: String(motivation || '').trim().slice(0, 800),
            skillsSummary: String(skillsSummary || profile.skills.join(', ')).trim().slice(0, 400),
            availability: String(availability || '').trim().slice(0, 240),
            preferredTeam: String(preferredTeam || '').trim().slice(0, 120),
            experience: String(experience || '').trim().slice(0, 600),
            additionalInfo: String(additionalInfo || '').trim().slice(0, 600),
            status: 'applied',
            statusHistory: [...(existing[0].statusHistory || []), ...initialHistory],
          })
          .where(eq(volunteerApplications.id, existing[0].id))
          .returning()
      : await db
          .insert(volunteerApplications)
          .values({
            opportunityId,
            eventId: opp.eventId,
            userId: profile.id,
            motivation: String(motivation || '').trim().slice(0, 800),
            skillsSummary: String(skillsSummary || profile.skills.join(', ')).trim().slice(0, 400),
            availability: String(availability || '').trim().slice(0, 240),
            preferredTeam: String(preferredTeam || '').trim().slice(0, 120),
            experience: String(experience || '').trim().slice(0, 600),
            additionalInfo: String(additionalInfo || '').trim().slice(0, 600),
            status: 'applied',
            statusHistory: initialHistory,
          })
          .returning();

    if (opp.createdBy) {
      await createNotification(
        opp.createdBy,
        'volunteer',
        'New Volunteer Application',
        `${profile.fullName} applied for "${opp.roleName}" (${opp.title}).`,
        '/organizer',
      );
    }

    res.status(201).json({ application: created });
  } catch (err) {
    console.error('POST /api/volunteers/opportunities/:id/apply failed:', err);
    res.status(500).json({ error: 'Failed to submit volunteer application' });
  }
});

volunteersAndCertificatesRouter.patch('/api/volunteers/applications/:appId/withdraw', requireAuth, async (req: AuthRequest, res) => {
  try {
    const appId = Number(req.params['appId']);
    const profile = req.profile!;
    const rows = await db.select().from(volunteerApplications).where(eq(volunteerApplications.id, appId)).limit(1);
    const app = rows[0];
    if (!app) {
      res.status(404).json({ error: 'Volunteer application not found' });
      return;
    }
    if (app.userId !== profile.id) {
      res.status(403).json({ error: 'Forbidden: Only the applicant can withdraw this application' });
      return;
    }
    if (['selected', 'approved'].includes(app.status)) {
      res.status(400).json({ error: 'Approved applications cannot be self-withdrawn; contact your coordinator.' });
      return;
    }
    const nextHistory = [
      ...(app.statusHistory || []),
      { status: 'withdrawn', actorId: profile.id, note: 'Withdrawn by student', at: new Date().toISOString() },
    ];
    const [updated] = await db
      .update(volunteerApplications)
      .set({ status: 'withdrawn', statusHistory: nextHistory })
      .where(eq(volunteerApplications.id, appId))
      .returning();
    res.json({ application: updated });
  } catch (err) {
    console.error('PATCH /api/volunteers/applications/:appId/withdraw failed:', err);
    res.status(500).json({ error: 'Failed to withdraw application' });
  }
});

// Student Volunteer Dashboard
volunteersAndCertificatesRouter.get('/api/volunteers/my-dashboard', requireAuth, async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const [apps, assignments, tasks, attendance, opps, allEvents, myCerts, myTeamMems, allTeams, allSchedules, allAnns] =
      await Promise.all([
        db.select().from(volunteerApplications).where(eq(volunteerApplications.userId, userId)).orderBy(desc(volunteerApplications.createdAt)),
        db.select().from(volunteerAssignments).where(eq(volunteerAssignments.userId, userId)).orderBy(desc(volunteerAssignments.createdAt)),
        db.select().from(volunteerTasks).where(eq(volunteerTasks.userId, userId)).orderBy(desc(volunteerTasks.createdAt)),
        db.select().from(volunteerAttendance).where(eq(volunteerAttendance.userId, userId)),
        db.select().from(volunteerOpportunities),
        db.select().from(events),
        db
          .select()
          .from(certificates)
          .where(and(eq(certificates.recipientUserId, userId), inArray(certificates.certificateType, ['volunteer', 'leadership']))),
        db.select().from(volunteerTeamMembers).where(eq(volunteerTeamMembers.userId, userId)),
        db.select().from(volunteerTeams),
        db.select().from(volunteerDutySchedules).orderBy(volunteerDutySchedules.shiftDate),
        db.select().from(announcements).orderBy(desc(announcements.createdAt)),
      ]);

    const oppMap = new Map(opps.map((o) => [o.id, o]));
    const eventMap = new Map(allEvents.map((e) => [e.id, e]));
    const teamMap = new Map(allTeams.map((t) => [t.id, t]));
    const myTeamIds = new Set(myTeamMems.map((tm) => tm.teamId));

    res.json({
      applications: apps.map((a) => ({
        ...a,
        opportunity: oppMap.get(a.opportunityId) || null,
        eventTitle: a.eventId ? eventMap.get(a.eventId)?.title || '' : '',
      })),
      assignments: assignments.map((asg) => ({
        ...asg,
        eventTitle: asg.eventId ? eventMap.get(asg.eventId)?.title || '' : '',
        eventDate: asg.eventId ? eventMap.get(asg.eventId)?.eventDate || '' : '',
        teamName: asg.teamId ? teamMap.get(asg.teamId)?.name || '' : '',
        tasks: tasks.filter((t) => t.assignmentId === asg.id),
        attendance: attendance.find((att) => att.assignmentId === asg.id) || null,
      })),
      teams: myTeamMems.map((tm) => ({
        ...tm,
        team: teamMap.get(tm.teamId) || null,
      })),
      dutySchedules: allSchedules.filter((s) => myTeamIds.has(s.teamId) || s.assignedUserId === userId),
      tasks,
      totalVerifiedHours: attendance
        .filter((att) => ['present', 'verified'].includes(att.status))
        .reduce((sum, att) => sum + att.hoursLogged, 0),
      volunteerCertificates: myCerts,
      announcements: allAnns.filter((a) => !req.profile!.collegeId || a.collegeId === req.profile!.collegeId || a.collegeId === null).slice(0, 12),
    });
  } catch (err) {
    console.error('GET /api/volunteers/my-dashboard failed:', err);
    res.status(500).json({ error: 'Failed to load volunteer dashboard' });
  }
});

// Organizer Volunteer Management Overview
volunteersAndCertificatesRouter.get('/api/organizer/volunteers', requireAuth, async (req: AuthRequest, res) => {
  try {
    const profile = req.profile!;
    const roleCtx = await getUserRoleContext(profile);
    const isPlatformAdmin = roleCtx.authorizedRoles.includes('platform_admin');
    const isCollegeAdmin = roleCtx.authorizedRoles.includes('college_admin');
    const isCollegeOrganizer = roleCtx.authorizedRoles.includes('college_organizer');
    const isClubCoordinator = roleCtx.authorizedRoles.includes('club_coordinator');

    if (!isPlatformAdmin && !isCollegeAdmin && !isCollegeOrganizer && !isClubCoordinator) {
      res.status(403).json({ error: 'Organizer or Club Coordinator access required' });
      return;
    }

    const [opps, apps, assignments, tasks, attendance, allProfiles, allEvents] = await Promise.all([
      db.select().from(volunteerOpportunities).orderBy(desc(volunteerOpportunities.createdAt)),
      db.select().from(volunteerApplications).orderBy(desc(volunteerApplications.createdAt)),
      db.select().from(volunteerAssignments).orderBy(desc(volunteerAssignments.createdAt)),
      db.select().from(volunteerTasks).orderBy(desc(volunteerTasks.createdAt)),
      db.select().from(volunteerAttendance),
      db.select().from(profiles),
      db.select().from(events),
    ]);

    const profileMap = new Map(allProfiles.map((p) => [p.id, p]));
    const eventMap = new Map(allEvents.map((e) => [e.id, e]));

    const visibleOpps = opps.filter((o) => {
      if (isPlatformAdmin) return true;
      if ((isCollegeAdmin || isCollegeOrganizer) && profile.collegeId && o.collegeId === profile.collegeId) {
        return true;
      }
      if (isClubCoordinator) {
        const linkedClubId = o.clubId || (o.eventId ? eventMap.get(o.eventId)?.clubId : null);
        return Boolean(linkedClubId && roleCtx.assignedClubIds.includes(linkedClubId));
      }
      return false;
    });
    const visibleOppIds = new Set(visibleOpps.map((o) => o.id));

    res.json({
      opportunities: visibleOpps.map((o) => ({
        ...o,
        eventTitle: o.eventId ? eventMap.get(o.eventId)?.title || '' : '',
      })),
      applications: apps
        .filter((a) => visibleOppIds.has(a.opportunityId))
        .map((a) => ({
          ...a,
          studentName: profileMap.get(a.userId)?.fullName || 'Student',
          studentEmail: profileMap.get(a.userId)?.email || '',
          eventTitle: a.eventId ? eventMap.get(a.eventId)?.title || '' : '',
        })),
      assignments: assignments
        .filter((asg) => !asg.opportunityId || visibleOppIds.has(asg.opportunityId))
        .map((asg) => ({
          ...asg,
          studentName: profileMap.get(asg.userId)?.fullName || 'Student',
          studentEmail: profileMap.get(asg.userId)?.email || '',
          eventTitle: asg.eventId ? eventMap.get(asg.eventId)?.title || '' : '',
          tasks: tasks.filter((t) => t.assignmentId === asg.id),
          attendance: attendance.find((att) => att.assignmentId === asg.id) || null,
        })),
    });
  } catch (err) {
    console.error('GET /api/organizer/volunteers failed:', err);
    res.status(500).json({ error: 'Failed to load organizer volunteer operations' });
  }
});

// Organizer / Coordinator / Faculty transitions volunteer application lifecycle & grants volunteer role on same account
volunteersAndCertificatesRouter.patch('/api/volunteers/applications/:appId', requireAuth, async (req: AuthRequest, res) => {
  try {
    const appId = Number(req.params['appId']);
    const { status, reviewNotes, shiftTime, locationArea, teamId } = req.body ?? {};
    if (!['under_review', 'shortlisted', 'selected', 'approved', 'rejected'].includes(status)) {
      res.status(400).json({ error: 'Invalid application status transition' });
      return;
    }

    const appRows = await db.select().from(volunteerApplications).where(eq(volunteerApplications.id, appId)).limit(1);
    const application = appRows[0];
    if (!application) {
      res.status(404).json({ error: 'Volunteer application not found' });
      return;
    }

    const oppRows = await db
      .select()
      .from(volunteerOpportunities)
      .where(eq(volunteerOpportunities.id, application.opportunityId))
      .limit(1);
    const opp = oppRows[0];
    let resolvedClubId = opp?.clubId ?? null;
    if (!resolvedClubId && opp?.eventId) {
      const evRows = await db.select().from(events).where(eq(events.id, opp.eventId)).limit(1);
      resolvedClubId = evRows[0]?.clubId ?? null;
    }

    const roleCtx = await getUserRoleContext(req.profile!);
    const isFacultyAdvisorForOpp =
      roleCtx.authorizedRoles.includes('faculty') &&
      Boolean(resolvedClubId && roleCtx.advisedClubIds.includes(resolvedClubId));

    const authCheck = await canManageEventAction(req.profile!, {
      collegeId: opp?.collegeId,
      clubId: resolvedClubId,
      action: 'manage_volunteers',
    });
    if (!authCheck.allowed && !isFacultyAdvisorForOpp) {
      res.status(403).json({ error: authCheck.reason || 'Forbidden' });
      return;
    }

    const targetTeamId = Number(teamId) > 0 ? Number(teamId) : application.teamId;
    const cleanNote = typeof reviewNotes === 'string' ? reviewNotes.trim().slice(0, 400) : '';
    const nextHistory = [
      ...(application.statusHistory || []),
      { status, actorId: req.profile!.id, note: cleanNote, at: new Date().toISOString() },
    ];

    const [updated] = await db
      .update(volunteerApplications)
      .set({
        status,
        teamId: targetTeamId ?? null,
        reviewNotes: cleanNote,
        statusHistory: nextHistory,
        reviewedBy: req.profile!.id,
        reviewedAt: new Date(),
      })
      .where(eq(volunteerApplications.id, appId))
      .returning();

    let assignment = null;
    if (status === 'approved' || status === 'selected') {
      const existingAssign = await db
        .select()
        .from(volunteerAssignments)
        .where(eq(volunteerAssignments.applicationId, appId))
        .limit(1);

      if (existingAssign.length === 0) {
        const createdAssign = await db
          .insert(volunteerAssignments)
          .values({
            applicationId: appId,
            opportunityId: opp.id,
            eventId: opp.eventId,
            teamId: targetTeamId ?? null,
            userId: application.userId,
            assignedRole: opp.roleName,
            shiftTime: typeof shiftTime === 'string' ? shiftTime : '',
            locationArea: typeof locationArea === 'string' ? locationArea : '',
            assignedBy: req.profile!.id,
            status: 'active',
          })
          .returning();
        assignment = createdAssign[0];
      } else {
        assignment = existingAssign[0];
      }

      if (targetTeamId && assignment) {
        await db
          .insert(volunteerTeamMembers)
          .values({
            teamId: targetTeamId,
            userId: application.userId,
            assignmentId: assignment.id,
            roleInTeam: opp.roleName || 'Volunteer',
            addedBy: req.profile!.id,
          })
          .onConflictDoNothing();
      }

      // Grant volunteer role directly on the same student account
      await db
        .insert(userRoles)
        .values({
          userId: application.userId,
          role: 'volunteer',
          collegeId: opp?.collegeId ?? null,
          clubId: resolvedClubId ?? null,
          status: 'active',
          grantedBy: req.profile!.id,
        })
        .onConflictDoUpdate({
          target: [userRoles.userId, userRoles.role],
          set: { status: 'active', grantedBy: req.profile!.id, updatedAt: new Date() },
        });
    }

    await createNotification(
      application.userId,
      'volunteer',
      `Volunteer Application: ${status.replace('_', ' ')}`,
      `Your volunteer application for "${opp.roleName}" is now ${status.replace('_', ' ')}.`,
      status === 'selected' || status === 'approved' ? '/volunteer/dashboard' : '/student/volunteer-applications',
      { sendEmail: true },
    );

    res.json({ application: updated, assignment });
  } catch (err) {
    console.error('PATCH /api/volunteers/applications/:appId failed:', err);
    res.status(500).json({ error: 'Failed to update volunteer application' });
  }
});

// Organizer assigns task to volunteer
volunteersAndCertificatesRouter.post('/api/volunteers/assignments/:assignmentId/tasks', requireAuth, async (req: AuthRequest, res) => {
  try {
    const assignmentId = Number(req.params['assignmentId']);
    const { title, instructions, dueAt } = req.body ?? {};
    const assignRows = await db.select().from(volunteerAssignments).where(eq(volunteerAssignments.id, assignmentId)).limit(1);
    const assign = assignRows[0];
    if (!assign) {
      res.status(404).json({ error: 'Volunteer assignment not found' });
      return;
    }
    let collegeId: number | null = req.profile!.collegeId || null;
    let clubId: number | null = null;
    if (assign.eventId) {
      const evRows = await db.select().from(events).where(eq(events.id, assign.eventId)).limit(1);
      collegeId = evRows[0]?.collegeId ?? collegeId;
      clubId = evRows[0]?.clubId ?? null;
    } else if (assign.opportunityId) {
      const oppRows = await db
        .select()
        .from(volunteerOpportunities)
        .where(eq(volunteerOpportunities.id, assign.opportunityId))
        .limit(1);
      collegeId = oppRows[0]?.collegeId ?? collegeId;
      clubId = oppRows[0]?.clubId ?? null;
    }
    const authCheck = await canManageEventAction(req.profile!, {
      collegeId,
      clubId,
      action: 'manage_volunteers',
    });
    if (!authCheck.allowed) {
      res.status(403).json({ error: authCheck.reason || 'Forbidden' });
      return;
    }
    if (!title || typeof title !== 'string') {
      res.status(400).json({ error: 'Task title is required.' });
      return;
    }

    const [task] = await db
      .insert(volunteerTasks)
      .values({
        assignmentId,
        eventId: assign.eventId,
        userId: assign.userId,
        title: title.trim().slice(0, 160),
        instructions: typeof instructions === 'string' ? instructions.trim().slice(0, 800) : '',
        dueAt: typeof dueAt === 'string' ? dueAt.slice(0, 40) : '',
        status: 'Assigned',
      })
      .returning();

    await createNotification(
      assign.userId,
      'volunteer_task',
      'New Volunteer Duty Assigned',
      `You have a new volunteer duty: "${task.title}".`,
      '/volunteers',
    );

    res.status(201).json({ task });
  } catch (err) {
    console.error('POST /api/volunteers/assignments/:assignmentId/tasks failed:', err);
    res.status(500).json({ error: 'Failed to assign volunteer task' });
  }
});

// Update volunteer task (student submits, organizer verifies/rejects)
volunteersAndCertificatesRouter.patch('/api/volunteers/tasks/:taskId', requireAuth, async (req: AuthRequest, res) => {
  try {
    const taskId = Number(req.params['taskId']);
    const profile = req.profile!;
    const { status, submissionNote } = req.body ?? {};

    const taskRows = await db.select().from(volunteerTasks).where(eq(volunteerTasks.id, taskId)).limit(1);
    const task = taskRows[0];
    if (!task) {
      res.status(404).json({ error: 'Volunteer task not found' });
      return;
    }

    if (task.userId === profile.id && ['In Progress', 'Submitted'].includes(status)) {
      const [updated] = await db
        .update(volunteerTasks)
        .set({
          status,
          submissionNote: typeof submissionNote === 'string' ? submissionNote.trim().slice(0, 600) : task.submissionNote,
          updatedAt: new Date(),
        })
        .where(eq(volunteerTasks.id, taskId))
        .returning();
      res.json({ task: updated });
      return;
    }

    if (['Verified', 'Rejected'].includes(status)) {
      let collegeId: number | null = profile.collegeId || null;
      let clubId: number | null = null;
      if (task.eventId) {
        const evRows = await db.select().from(events).where(eq(events.id, task.eventId)).limit(1);
        collegeId = evRows[0]?.collegeId ?? collegeId;
        clubId = evRows[0]?.clubId ?? null;
      }
      const authCheck = await canManageEventAction(profile, {
        collegeId,
        clubId,
        action: 'manage_volunteers',
      });
      if (!authCheck.allowed) {
        res.status(403).json({ error: authCheck.reason || 'Forbidden' });
        return;
      }

      const [updated] = await db
        .update(volunteerTasks)
        .set({
          status,
          verifiedBy: profile.id,
          verifiedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(volunteerTasks.id, taskId))
        .returning();
      res.json({ task: updated });
      return;
    }

    res.status(403).json({ error: 'Not authorized to transition volunteer task to this status' });
  } catch (err) {
    console.error('PATCH /api/volunteers/tasks/:taskId failed:', err);
    res.status(500).json({ error: 'Failed to update volunteer task' });
  }
});

// Organizer verifies volunteer attendance & hours (blocks self-verification)
volunteersAndCertificatesRouter.post('/api/volunteers/assignments/:assignmentId/attendance', requireAuth, async (req: AuthRequest, res) => {
  try {
    const assignmentId = Number(req.params['assignmentId']);
    const { hoursLogged, status, notes, reason } = req.body ?? {};
    const assignRows = await db.select().from(volunteerAssignments).where(eq(volunteerAssignments.id, assignmentId)).limit(1);
    const assign = assignRows[0];
    if (!assign) {
      res.status(404).json({ error: 'Volunteer assignment not found' });
      return;
    }

    let collegeId: number | null = req.profile!.collegeId || null;
    let clubId: number | null = null;
    if (assign.eventId) {
      const evRows = await db.select().from(events).where(eq(events.id, assign.eventId)).limit(1);
      collegeId = evRows[0]?.collegeId ?? collegeId;
      clubId = evRows[0]?.clubId ?? null;
    } else if (assign.opportunityId) {
      const oppRows = await db
        .select()
        .from(volunteerOpportunities)
        .where(eq(volunteerOpportunities.id, assign.opportunityId))
        .limit(1);
      collegeId = oppRows[0]?.collegeId ?? collegeId;
      clubId = oppRows[0]?.clubId ?? null;
    }
    const authCheck = await canManageEventAction(req.profile!, {
      collegeId,
      clubId,
      action: 'verify_attendance',
    });
    if (!authCheck.allowed) {
      res.status(403).json({ error: authCheck.reason || 'Forbidden' });
      return;
    }

    const roleCtx = await getUserRoleContext(req.profile!);
    if (
      assign.userId === req.profile!.id &&
      !roleCtx.authorizedRoles.includes('college_admin') &&
      !roleCtx.authorizedRoles.includes('platform_admin')
    ) {
      res.status(403).json({ error: 'Self-verification of volunteer attendance is not permitted.' });
      return;
    }

    const prevRows = await db
      .select()
      .from(volunteerAttendance)
      .where(and(eq(volunteerAttendance.assignmentId, assignmentId), eq(volunteerAttendance.userId, assign.userId)))
      .limit(1);
    const prevStatus = prevRows[0]?.status || 'unmarked';
    const prevHours = prevRows[0]?.hoursLogged ?? null;

    const nextStatus = ['present', 'verified', 'absent'].includes(status) ? status : 'verified';
    const nextHours = Math.max(0, Math.min(200, Number(hoursLogged) || 4));
    const [att] = await db
      .insert(volunteerAttendance)
      .values({
        assignmentId,
        eventId: assign.eventId,
        userId: assign.userId,
        hoursLogged: nextHours,
        status: nextStatus,
        verifiedBy: req.profile!.id,
        notes: typeof notes === 'string' ? notes.trim().slice(0, 400) : '',
        verifiedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: [volunteerAttendance.assignmentId, volunteerAttendance.userId],
        set: {
          hoursLogged: nextHours,
          status: nextStatus,
          verifiedBy: req.profile!.id,
          notes: typeof notes === 'string' ? notes.trim().slice(0, 400) : '',
          verifiedAt: new Date(),
        },
      })
      .returning();

    if (prevStatus !== nextStatus || prevHours !== nextHours) {
      await db.insert(attendanceAuditLogs).values({
        attendanceType: 'volunteer',
        attendanceRecordId: att.id,
        targetUserId: assign.userId,
        collegeId,
        eventId: assign.eventId,
        clubId,
        previousStatus: prevStatus,
        newStatus: nextStatus,
        previousHours: prevHours,
        newHours: nextHours,
        reason: String(reason || 'Volunteer attendance verification'),
        editedBy: req.profile!.id,
      });
    }

    res.json({ attendance: att });
  } catch (err) {
    console.error('POST /api/volunteers/assignments/:assignmentId/attendance failed:', err);
    res.status(500).json({ error: 'Failed to verify volunteer attendance' });
  }
});

// ==================== VOLUNTEER TEAMS & VOLUNTEER LEADER WORKSPACE ====================
volunteersAndCertificatesRouter.get('/api/volunteer-teams', requireAuth, async (req: AuthRequest, res) => {
  try {
    const profile = req.profile!;
    const roleCtx = await getUserRoleContext(profile);
    const isPlatformAdmin = roleCtx.authorizedRoles.includes('platform_admin');

    const [allTeams, allMembers, allLeaders, allProfiles, allEvents, allClubs] = await Promise.all([
      db.select().from(volunteerTeams).orderBy(desc(volunteerTeams.createdAt)),
      db.select().from(volunteerTeamMembers),
      db.select().from(volunteerLeaders).where(eq(volunteerLeaders.status, 'active')),
      db.select().from(profiles),
      db.select().from(events),
      db.select().from(clubs),
    ]);

    const pMap = new Map(allProfiles.map((p) => [p.id, p]));
    const evMap = new Map(allEvents.map((e) => [e.id, e]));
    const clubMap = new Map(allClubs.map((c) => [c.id, c]));

    const scoped = allTeams.filter((t) => {
      if (isPlatformAdmin) return true;
      if (profile.collegeId && t.collegeId === profile.collegeId) return true;
      return allMembers.some((m) => m.teamId === t.id && m.userId === profile.id);
    });

    res.json({
      teams: scoped.map((t) => ({
        ...t,
        eventTitle: t.eventId ? evMap.get(t.eventId)?.title || '' : '',
        clubName: t.clubId ? clubMap.get(t.clubId)?.name || '' : '',
        members: allMembers
          .filter((m) => m.teamId === t.id)
          .map((m) => ({
            ...m,
            fullName: pMap.get(m.userId)?.fullName || 'Volunteer',
            email: pMap.get(m.userId)?.email || '',
            department: pMap.get(m.userId)?.department || '',
          })),
        leaders: allLeaders
          .filter((l) => l.teamId === t.id)
          .map((l) => ({
            ...l,
            fullName: pMap.get(l.userId)?.fullName || 'Leader',
            email: pMap.get(l.userId)?.email || '',
          })),
      })),
    });
  } catch (err) {
    console.error('GET /api/volunteer-teams failed:', err);
    res.status(500).json({ error: 'Failed to load volunteer teams' });
  }
});

volunteersAndCertificatesRouter.post('/api/volunteer-teams', requireAuth, async (req: AuthRequest, res) => {
  try {
    const profile = req.profile!;
    const { name, description, locationArea, eventId, clubId, maxMembers } = req.body ?? {};
    if (!name || typeof name !== 'string' || !name.trim()) {
      res.status(400).json({ error: 'Team name is required' });
      return;
    }

    let targetCollegeId = profile.collegeId || null;
    const evId = Number(eventId) > 0 ? Number(eventId) : null;
    const cId = Number(clubId) > 0 ? Number(clubId) : null;
    if (evId) {
      const evRows = await db.select().from(events).where(eq(events.id, evId)).limit(1);
      if (evRows[0]) targetCollegeId = evRows[0].collegeId;
    }

    const authCheck = await canManageEventAction(profile, {
      collegeId: targetCollegeId,
      clubId: cId,
      action: 'manage_volunteers',
    });
    const roleCtx = await getUserRoleContext(profile);
    const isFaculty = roleCtx.authorizedRoles.includes('faculty') && targetCollegeId === profile.collegeId;
    if (!authCheck.allowed && !isFaculty) {
      res.status(403).json({ error: authCheck.reason || 'Forbidden: Not authorized to create volunteer teams' });
      return;
    }

    const [created] = await db
      .insert(volunteerTeams)
      .values({
        collegeId: targetCollegeId,
        eventId: evId,
        clubId: cId,
        name: name.trim().slice(0, 120),
        description: String(description || '').trim().slice(0, 600),
        locationArea: String(locationArea || '').trim().slice(0, 120),
        maxMembers: Math.max(2, Math.min(200, Number(maxMembers) || 20)),
        createdBy: profile.id,
      })
      .returning();

    res.status(201).json({ team: created });
  } catch (err) {
    console.error('POST /api/volunteer-teams failed:', err);
    res.status(500).json({ error: 'Failed to create volunteer team' });
  }
});

volunteersAndCertificatesRouter.post('/api/volunteer-teams/:teamId/members', requireAuth, async (req: AuthRequest, res) => {
  try {
    const teamId = Number(req.params['teamId']);
    const { userId, roleInTeam, assignmentId } = req.body ?? {};
    const targetUserId = Number(userId);
    const teamRows = await db.select().from(volunteerTeams).where(eq(volunteerTeams.id, teamId)).limit(1);
    const team = teamRows[0];
    if (!team) {
      res.status(404).json({ error: 'Volunteer team not found' });
      return;
    }
    const allowed = await canManageVolunteerTeam(req.profile!, team.collegeId, teamId, team.clubId);
    if (!allowed) {
      res.status(403).json({ error: 'Forbidden: Not authorized to add members to this volunteer team' });
      return;
    }
    const [member] = await db
      .insert(volunteerTeamMembers)
      .values({
        teamId,
        userId: targetUserId,
        assignmentId: Number(assignmentId) > 0 ? Number(assignmentId) : null,
        roleInTeam: String(roleInTeam || 'Volunteer').trim().slice(0, 80),
        addedBy: req.profile!.id,
      })
      .onConflictDoUpdate({
        target: [volunteerTeamMembers.teamId, volunteerTeamMembers.userId],
        set: { roleInTeam: String(roleInTeam || 'Volunteer').trim().slice(0, 80), status: 'active' },
      })
      .returning();

    if (Number(assignmentId) > 0) {
      await db
        .update(volunteerAssignments)
        .set({ teamId })
        .where(eq(volunteerAssignments.id, Number(assignmentId)));
    }

    await db
      .insert(userRoles)
      .values({ userId: targetUserId, role: 'volunteer', collegeId: team.collegeId, status: 'active', grantedBy: req.profile!.id })
      .onConflictDoUpdate({
        target: [userRoles.userId, userRoles.role],
        set: { status: 'active', grantedBy: req.profile!.id, updatedAt: new Date() },
      });

    res.status(201).json({ member });
  } catch (err) {
    console.error('POST /api/volunteer-teams/:teamId/members failed:', err);
    res.status(500).json({ error: 'Failed to add volunteer team member' });
  }
});

volunteersAndCertificatesRouter.post('/api/volunteer-teams/:teamId/leaders', requireAuth, async (req: AuthRequest, res) => {
  try {
    const teamId = Number(req.params['teamId']);
    const profile = req.profile!;
    const { userId, title } = req.body ?? {};
    const targetUserId = Number(userId);
    if (!Number.isInteger(targetUserId) || targetUserId <= 0) {
      res.status(400).json({ error: 'Valid userId is required' });
      return;
    }

    const teamRows = await db.select().from(volunteerTeams).where(eq(volunteerTeams.id, teamId)).limit(1);
    const team = teamRows[0];
    if (!team) {
      res.status(404).json({ error: 'Volunteer team not found' });
      return;
    }

    const roleCtx = await getUserRoleContext(profile);
    const isStaff =
      roleCtx.authorizedRoles.includes('platform_admin') ||
      (roleCtx.authorizedRoles.includes('college_admin') && profile.collegeId === team.collegeId) ||
      (roleCtx.authorizedRoles.includes('college_organizer') && profile.collegeId === team.collegeId) ||
      (roleCtx.authorizedRoles.includes('faculty') && profile.collegeId === team.collegeId) ||
      Boolean(team.clubId && roleCtx.assignedClubIds.includes(team.clubId));

    if (!isStaff) {
      res.status(403).json({ error: 'Only College Admins, Organizers, Faculty Advisors, or Club Coordinators can assign Volunteer Leaders.' });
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
        title: String(title || 'Volunteer Team Leader').trim().slice(0, 80),
        status: 'active',
        assignedBy: profile.id,
        approvedBy: profile.id,
      })
      .onConflictDoUpdate({
        target: [volunteerLeaders.teamId, volunteerLeaders.userId],
        set: { status: 'active', title: String(title || 'Volunteer Team Leader').trim().slice(0, 80), approvedBy: profile.id },
      })
      .returning();

    await db
      .insert(volunteerTeamMembers)
      .values({
        teamId,
        userId: targetUserId,
        roleInTeam: 'Team Leader',
        addedBy: profile.id,
      })
      .onConflictDoNothing();

    await db
      .update(volunteerAssignments)
      .set({ isTeamLeader: true, teamId })
      .where(and(eq(volunteerAssignments.userId, targetUserId), eq(volunteerAssignments.teamId, teamId)));

    await db
      .insert(userRoles)
      .values({ userId: targetUserId, role: 'volunteer_leader', collegeId: team.collegeId, clubId: team.clubId, status: 'active', grantedBy: profile.id })
      .onConflictDoUpdate({
        target: [userRoles.userId, userRoles.role],
        set: { status: 'active', grantedBy: profile.id, updatedAt: new Date() },
      });

    await db
      .insert(roleAssignments)
      .values({
        userId: targetUserId,
        role: 'volunteer_leader',
        collegeId: team.collegeId,
        scopeType: 'team',
        scopeId: teamId,
        status: 'active',
        assignedBy: profile.id,
        note: `Promoted as leader for ${team.name}`,
      });

    await createNotification(
      targetUserId,
      'role_update',
      'Appointed as Volunteer Leader',
      `You have been appointed as ${leader.title} for ${team.name}.`,
      '/volunteer-leader/dashboard',
      { sendEmail: true },
    );

    res.status(201).json({ leader });
  } catch (err) {
    console.error('POST /api/volunteer-teams/:teamId/leaders failed:', err);
    res.status(500).json({ error: 'Failed to assign Volunteer Leader' });
  }
});

volunteersAndCertificatesRouter.get(
  '/api/volunteer-leader/overview',
  requireAuth,
  requireRole('volunteer_leader', 'club_coordinator', 'college_organizer', 'college_admin', 'platform_admin'),
  async (req: AuthRequest, res) => {
    try {
      const profile = req.profile!;
      const roleCtx = await getUserRoleContext(profile);
      const isAdmin =
        roleCtx.authorizedRoles.includes('platform_admin') ||
        roleCtx.authorizedRoles.includes('college_admin') ||
        roleCtx.authorizedRoles.includes('college_organizer');

      const [
        allTeams,
        allTeamMembers,
        allAssignments,
        allTasks,
        allAttendance,
        allSchedules,
        allChecklists,
        allIssues,
        allProfiles,
        allEvents,
        allAnns,
      ] = await Promise.all([
        db.select().from(volunteerTeams).orderBy(desc(volunteerTeams.createdAt)),
        db.select().from(volunteerTeamMembers),
        db.select().from(volunteerAssignments),
        db.select().from(volunteerTasks).orderBy(desc(volunteerTasks.createdAt)),
        db.select().from(volunteerAttendance),
        db.select().from(volunteerDutySchedules).orderBy(volunteerDutySchedules.shiftDate),
        db.select().from(volunteerChecklists).orderBy(desc(volunteerChecklists.createdAt)),
        db.select().from(volunteerIssueReports).orderBy(desc(volunteerIssueReports.createdAt)),
        db.select().from(profiles),
        db.select().from(events),
        db.select().from(announcements).orderBy(desc(announcements.createdAt)),
      ]);

      const managedTeams = allTeams.filter((t) => {
        if (roleCtx.authorizedRoles.includes('platform_admin')) return true;
        if (roleCtx.assignedTeamIds.includes(t.id)) return true;
        if (t.clubId && roleCtx.assignedClubIds.includes(t.clubId)) return true;
        if (isAdmin && profile.collegeId && t.collegeId === profile.collegeId) return true;
        return false;
      });
      const teamIds = new Set(managedTeams.map((t) => t.id));
      const pMap = new Map(allProfiles.map((p) => [p.id, p]));
      const evMap = new Map(allEvents.map((e) => [e.id, e]));

      const teamMembersList = allTeamMembers
        .filter((m) => teamIds.has(m.teamId))
        .map((m) => {
          const u = pMap.get(m.userId);
          const asg = allAssignments.find((a) => (m.assignmentId ? a.id === m.assignmentId : a.userId === m.userId && a.teamId === m.teamId));
          const att = asg ? allAttendance.find((a) => a.assignmentId === asg.id && a.userId === m.userId) : undefined;
          return {
            ...m,
            fullName: u?.fullName || 'Volunteer',
            email: u?.email || '',
            department: u?.department || '',
            assignmentId: asg?.id || m.assignmentId || null,
            attendanceStatus: att?.status || 'unmarked',
            hoursLogged: att?.hoursLogged || 0,
            isSelf: m.userId === profile.id,
          };
        });

      const memberUserIds = new Set(teamMembersList.map((m) => m.userId));
      const assignmentIds = new Set(allAssignments.filter((a) => (a.teamId && teamIds.has(a.teamId)) || memberUserIds.has(a.userId)).map((a) => a.id));

      res.json({
        teams: managedTeams.map((t) => ({
          ...t,
          eventTitle: t.eventId ? evMap.get(t.eventId)?.title || '' : '',
          memberCount: teamMembersList.filter((m) => m.teamId === t.id).length,
        })),
        members: teamMembersList,
        tasks: allTasks
          .filter((tk) => assignmentIds.has(tk.assignmentId))
          .map((tk) => ({ ...tk, assigneeName: pMap.get(tk.userId)?.fullName || 'Volunteer' })),
        schedules: allSchedules
          .filter((s) => teamIds.has(s.teamId))
          .map((s) => ({ ...s, assigneeName: s.assignedUserId ? pMap.get(s.assignedUserId)?.fullName || 'Team' : 'All Team' })),
        checklists: allChecklists.filter((c) => teamIds.has(c.teamId)),
        issues: allIssues
          .filter((i) => teamIds.has(i.teamId))
          .map((i) => ({ ...i, reporterName: pMap.get(i.reporterId)?.fullName || 'Volunteer' })),
        announcements: allAnns
          .filter((a) => !profile.collegeId || a.collegeId === profile.collegeId || a.collegeId === null)
          .slice(0, 15),
      });
    } catch (err) {
      console.error('GET /api/volunteer-leader/overview failed:', err);
      res.status(500).json({ error: 'Failed to load Volunteer Leader workspace' });
    }
  },
);

volunteersAndCertificatesRouter.post(
  '/api/volunteer-leader/tasks',
  requireAuth,
  requireRole('volunteer_leader', 'club_coordinator', 'college_organizer', 'college_admin', 'platform_admin'),
  async (req: AuthRequest, res) => {
    try {
      const { teamId, userId, assignmentId, title, instructions, dueAt } = req.body ?? {};
      const tId = Number(teamId);
      const targetUserId = Number(userId);
      if (!Number.isInteger(tId) || !Number.isInteger(targetUserId) || !title) {
        res.status(400).json({ error: 'teamId, userId, and task title are required' });
        return;
      }
      const teamRows = await db.select().from(volunteerTeams).where(eq(volunteerTeams.id, tId)).limit(1);
      const team = teamRows[0];
      if (!team || !(await canManageVolunteerTeam(req.profile!, team.collegeId, tId, team.clubId))) {
        res.status(403).json({ error: 'Forbidden: You cannot assign tasks for this team' });
        return;
      }

      let resolvedAssignmentId = Number(assignmentId) > 0 ? Number(assignmentId) : 0;
      if (!resolvedAssignmentId) {
        const assignRows = await db
          .select()
          .from(volunteerAssignments)
          .where(and(eq(volunteerAssignments.userId, targetUserId), eq(volunteerAssignments.teamId, tId)))
          .limit(1);
        if (assignRows[0]) {
          resolvedAssignmentId = assignRows[0].id;
        } else {
          const [createdAssign] = await db
            .insert(volunteerAssignments)
            .values({
              teamId: tId,
              eventId: team.eventId,
              userId: targetUserId,
              assignedRole: 'Team Volunteer',
              assignedBy: req.profile!.id,
              status: 'active',
            })
            .returning();
          resolvedAssignmentId = createdAssign.id;
        }
      }

      const [task] = await db
        .insert(volunteerTasks)
        .values({
          assignmentId: resolvedAssignmentId,
          eventId: team.eventId,
          userId: targetUserId,
          title: String(title).trim().slice(0, 160),
          instructions: String(instructions || '').trim().slice(0, 800),
          dueAt: String(dueAt || '').slice(0, 40),
          status: 'Assigned',
        })
        .returning();

      await createNotification(
        targetUserId,
        'volunteer_task',
        'New Team Task Assigned',
        `${req.profile!.fullName} assigned you "${task.title}" (${team.name}).`,
        '/volunteer/tasks',
      );
      res.status(201).json({ task });
    } catch (err) {
      console.error('POST /api/volunteer-leader/tasks failed:', err);
      res.status(500).json({ error: 'Failed to assign team task' });
    }
  },
);

volunteersAndCertificatesRouter.post(
  '/api/volunteer-leader/schedules',
  requireAuth,
  requireRole('volunteer_leader', 'club_coordinator', 'college_organizer', 'college_admin', 'platform_admin'),
  async (req: AuthRequest, res) => {
    try {
      const { teamId, title, shiftDate, startTime, endTime, locationArea, assignedUserId, notes } = req.body ?? {};
      const tId = Number(teamId);
      const teamRows = await db.select().from(volunteerTeams).where(eq(volunteerTeams.id, tId)).limit(1);
      const team = teamRows[0];
      if (!team || !(await canManageVolunteerTeam(req.profile!, team.collegeId, tId, team.clubId))) {
        res.status(403).json({ error: 'Forbidden' });
        return;
      }
      if (!title) {
        res.status(400).json({ error: 'Shift title is required' });
        return;
      }
      const [schedule] = await db
        .insert(volunteerDutySchedules)
        .values({
          teamId: tId,
          eventId: team.eventId,
          collegeId: team.collegeId,
          title: String(title).trim().slice(0, 140),
          shiftDate: String(shiftDate || '').slice(0, 20),
          startTime: String(startTime || '').slice(0, 20),
          endTime: String(endTime || '').slice(0, 20),
          locationArea: String(locationArea || team.locationArea || '').trim().slice(0, 140),
          assignedUserId: Number(assignedUserId) > 0 ? Number(assignedUserId) : null,
          notes: String(notes || '').trim().slice(0, 400),
          createdBy: req.profile!.id,
        })
        .returning();
      res.status(201).json({ schedule });
    } catch (err) {
      console.error('POST /api/volunteer-leader/schedules failed:', err);
      res.status(500).json({ error: 'Failed to create duty schedule' });
    }
  },
);

volunteersAndCertificatesRouter.post(
  '/api/volunteer-leader/checklists',
  requireAuth,
  requireRole('volunteer_leader', 'club_coordinator', 'college_organizer', 'college_admin', 'platform_admin'),
  async (req: AuthRequest, res) => {
    try {
      const { teamId, title, description } = req.body ?? {};
      const tId = Number(teamId);
      const teamRows = await db.select().from(volunteerTeams).where(eq(volunteerTeams.id, tId)).limit(1);
      const team = teamRows[0];
      if (!team || !(await canManageVolunteerTeam(req.profile!, team.collegeId, tId, team.clubId))) {
        res.status(403).json({ error: 'Forbidden' });
        return;
      }
      if (!title) {
        res.status(400).json({ error: 'Checklist item title is required' });
        return;
      }
      const [item] = await db
        .insert(volunteerChecklists)
        .values({
          teamId: tId,
          eventId: team.eventId,
          collegeId: team.collegeId,
          title: String(title).trim().slice(0, 160),
          description: String(description || '').trim().slice(0, 400),
          createdBy: req.profile!.id,
        })
        .returning();
      res.status(201).json({ item });
    } catch (err) {
      console.error('POST /api/volunteer-leader/checklists failed:', err);
      res.status(500).json({ error: 'Failed to add checklist item' });
    }
  },
);

volunteersAndCertificatesRouter.patch(
  '/api/volunteer-leader/checklists/:id',
  requireAuth,
  requireRole('volunteer_leader', 'club_coordinator', 'college_organizer', 'college_admin', 'platform_admin'),
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params['id']);
      const rows = await db.select().from(volunteerChecklists).where(eq(volunteerChecklists.id, id)).limit(1);
      const existing = rows[0];
      if (!existing) {
        res.status(404).json({ error: 'Checklist item not found' });
        return;
      }
      const teamRows = await db.select().from(volunteerTeams).where(eq(volunteerTeams.id, existing.teamId)).limit(1);
      if (!teamRows[0] || !(await canManageVolunteerTeam(req.profile!, teamRows[0].collegeId, existing.teamId, teamRows[0].clubId))) {
        res.status(403).json({ error: 'Forbidden' });
        return;
      }
      const nextDone = Boolean(req.body?.isCompleted);
      const [updated] = await db
        .update(volunteerChecklists)
        .set({
          isCompleted: nextDone,
          completedBy: nextDone ? req.profile!.id : null,
          completedAt: nextDone ? new Date() : null,
        })
        .where(eq(volunteerChecklists.id, id))
        .returning();
      res.json({ item: updated });
    } catch (err) {
      console.error('PATCH /api/volunteer-leader/checklists/:id failed:', err);
      res.status(500).json({ error: 'Failed to update checklist item' });
    }
  },
);

volunteersAndCertificatesRouter.post(
  '/api/volunteer-leader/issues',
  requireAuth,
  requireRole('volunteer_leader', 'volunteer', 'club_coordinator', 'college_organizer', 'college_admin', 'platform_admin'),
  async (req: AuthRequest, res) => {
    try {
      const { teamId, title, severity, description } = req.body ?? {};
      const tId = Number(teamId);
      const teamRows = await db.select().from(volunteerTeams).where(eq(volunteerTeams.id, tId)).limit(1);
      const team = teamRows[0];
      if (!team) {
        res.status(404).json({ error: 'Volunteer team not found' });
        return;
      }
      if (!title || !description) {
        res.status(400).json({ error: 'Issue title and description are required' });
        return;
      }
      const [issue] = await db
        .insert(volunteerIssueReports)
        .values({
          teamId: tId,
          eventId: team.eventId,
          collegeId: team.collegeId,
          reporterId: req.profile!.id,
          title: String(title).trim().slice(0, 160),
          severity: ['low', 'medium', 'high', 'critical'].includes(severity) ? severity : 'medium',
          description: String(description).trim().slice(0, 1000),
          status: 'open',
        })
        .returning();
      res.status(201).json({ issue });
    } catch (err) {
      console.error('POST /api/volunteer-leader/issues failed:', err);
      res.status(500).json({ error: 'Failed to submit issue report' });
    }
  },
);

volunteersAndCertificatesRouter.patch(
  '/api/volunteer-leader/issues/:id',
  requireAuth,
  requireRole('volunteer_leader', 'club_coordinator', 'college_organizer', 'college_admin', 'platform_admin'),
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params['id']);
      const rows = await db.select().from(volunteerIssueReports).where(eq(volunteerIssueReports.id, id)).limit(1);
      const issue = rows[0];
      if (!issue) {
        res.status(404).json({ error: 'Issue not found' });
        return;
      }
      const teamRows = await db.select().from(volunteerTeams).where(eq(volunteerTeams.id, issue.teamId)).limit(1);
      if (!teamRows[0] || !(await canManageVolunteerTeam(req.profile!, teamRows[0].collegeId, issue.teamId, teamRows[0].clubId))) {
        res.status(403).json({ error: 'Forbidden' });
        return;
      }
      const nextStatus = ['open', 'in_review', 'resolved'].includes(req.body?.status) ? req.body.status : 'resolved';
      const [updated] = await db
        .update(volunteerIssueReports)
        .set({
          status: nextStatus,
          resolutionNotes: typeof req.body?.resolutionNotes === 'string' ? req.body.resolutionNotes.trim().slice(0, 500) : issue.resolutionNotes,
          resolvedBy: nextStatus === 'resolved' ? req.profile!.id : issue.resolvedBy,
          updatedAt: new Date(),
        })
        .where(eq(volunteerIssueReports.id, id))
        .returning();
      res.json({ issue: updated });
    } catch (err) {
      console.error('PATCH /api/volunteer-leader/issues/:id failed:', err);
      res.status(500).json({ error: 'Failed to update issue' });
    }
  },
);

// Volunteer Leader verifies team volunteer attendance (STRICT anti-self-verification)
volunteersAndCertificatesRouter.post(
  '/api/volunteer-leader/attendance',
  requireAuth,
  requireRole('volunteer_leader', 'club_coordinator', 'college_organizer', 'college_admin', 'platform_admin'),
  async (req: AuthRequest, res) => {
    try {
      const profile = req.profile!;
      const { teamId, userId, assignmentId, status, hoursLogged, notes, reason } = req.body ?? {};
      const tId = Number(teamId);
      const targetUserId = Number(userId);
      if (!Number.isInteger(tId) || !Number.isInteger(targetUserId)) {
        res.status(400).json({ error: 'Valid teamId and userId are required' });
        return;
      }

      const teamRows = await db.select().from(volunteerTeams).where(eq(volunteerTeams.id, tId)).limit(1);
      const team = teamRows[0];
      if (!team || !(await canManageVolunteerTeam(profile, team.collegeId, tId, team.clubId))) {
        res.status(403).json({ error: 'Forbidden: Not authorized to verify attendance for this team' });
        return;
      }

      const roleCtx = await getUserRoleContext(profile);
      if (
        targetUserId === profile.id &&
        !roleCtx.authorizedRoles.includes('college_admin') &&
        !roleCtx.authorizedRoles.includes('platform_admin')
      ) {
        res.status(403).json({ error: 'Volunteer Leaders cannot verify their own attendance or shift hours.' });
        return;
      }

      let resolvedAssignmentId = Number(assignmentId) > 0 ? Number(assignmentId) : 0;
      if (!resolvedAssignmentId) {
        const assignRows = await db
          .select()
          .from(volunteerAssignments)
          .where(and(eq(volunteerAssignments.userId, targetUserId), eq(volunteerAssignments.teamId, tId)))
          .limit(1);
        if (assignRows[0]) {
          resolvedAssignmentId = assignRows[0].id;
        } else {
          const [createdAssign] = await db
            .insert(volunteerAssignments)
            .values({
              teamId: tId,
              eventId: team.eventId,
              userId: targetUserId,
              assignedRole: 'Team Volunteer',
              assignedBy: profile.id,
              status: 'active',
            })
            .returning();
          resolvedAssignmentId = createdAssign.id;
        }
      }

      const prevRows = await db
        .select()
        .from(volunteerAttendance)
        .where(and(eq(volunteerAttendance.assignmentId, resolvedAssignmentId), eq(volunteerAttendance.userId, targetUserId)))
        .limit(1);
      const prevStatus = prevRows[0]?.status || 'unmarked';
      const prevHours = prevRows[0]?.hoursLogged ?? null;

      const nextStatus = ['present', 'verified', 'absent'].includes(status) ? status : 'verified';
      const nextHours = Math.max(0, Math.min(200, Number(hoursLogged) || 4));
      const [att] = await db
        .insert(volunteerAttendance)
        .values({
          assignmentId: resolvedAssignmentId,
          eventId: team.eventId,
          userId: targetUserId,
          hoursLogged: nextHours,
          status: nextStatus,
          verifiedBy: profile.id,
          notes: typeof notes === 'string' ? notes.trim().slice(0, 400) : '',
          verifiedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: [volunteerAttendance.assignmentId, volunteerAttendance.userId],
          set: {
            hoursLogged: nextHours,
            status: nextStatus,
            verifiedBy: profile.id,
            notes: typeof notes === 'string' ? notes.trim().slice(0, 400) : '',
            verifiedAt: new Date(),
          },
        })
        .returning();

      if (prevStatus !== nextStatus || prevHours !== nextHours) {
        await db.insert(attendanceAuditLogs).values({
          attendanceType: 'volunteer',
          attendanceRecordId: att.id,
          targetUserId,
          collegeId: team.collegeId,
          eventId: team.eventId,
          clubId: team.clubId,
          previousStatus: prevStatus,
          newStatus: nextStatus,
          previousHours: prevHours,
          newHours: nextHours,
          reason: String(reason || `Team attendance verified by ${profile.fullName}`),
          editedBy: profile.id,
        });
      }

      res.json({ attendance: att });
    } catch (err) {
      console.error('POST /api/volunteer-leader/attendance failed:', err);
      res.status(500).json({ error: 'Failed to verify team attendance' });
    }
  },
);

// ==================== CERTIFICATES & PUBLIC VERIFICATION ====================
volunteersAndCertificatesRouter.get('/api/certificates/mine', requireAuth, async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(certificates)
      .where(eq(certificates.recipientUserId, req.profile!.id))
      .orderBy(desc(certificates.createdAt));
    res.json({ certificates: rows });
  } catch (err) {
    console.error('GET /api/certificates/mine failed:', err);
    res.status(500).json({ error: 'Failed to load certificates' });
  }
});

volunteersAndCertificatesRouter.get('/api/certificates/templates', requireAuth, async (req: AuthRequest, res) => {
  try {
    const profile = req.profile!;
    const isPlatformAdmin = await hasAuthorizedRole(profile, 'platform_admin');
    const rows = isPlatformAdmin
      ? await db.select().from(certificateTemplates).orderBy(desc(certificateTemplates.createdAt))
      : profile.collegeId
        ? await db
            .select()
            .from(certificateTemplates)
            .where(eq(certificateTemplates.collegeId, profile.collegeId))
            .orderBy(desc(certificateTemplates.createdAt))
        : [];
    res.json({ templates: rows });
  } catch (err) {
    console.error('GET /api/certificates/templates failed:', err);
    res.status(500).json({ error: 'Failed to load certificate templates' });
  }
});

volunteersAndCertificatesRouter.post('/api/certificates/templates', requireAuth, async (req: AuthRequest, res) => {
  try {
    const profile = req.profile!;
    const { collegeId, name, certificateType, titleText, subtitleText, issuerName, issuerTitle, accentColor } = req.body ?? {};
    const targetCollegeId = Number(collegeId) || profile.collegeId || null;
    const authCheck = await canManageEventAction(profile, {
      collegeId: targetCollegeId,
      action: 'issue_certificates',
    });
    if (!authCheck.allowed) {
      res.status(403).json({ error: authCheck.reason || 'Forbidden' });
      return;
    }

    if (!name || !titleText) {
      res.status(400).json({ error: 'Template name and certificate title are required.' });
      return;
    }

    const [created] = await db
      .insert(certificateTemplates)
      .values({
        collegeId: targetCollegeId,
        name: String(name).trim().slice(0, 120),
        certificateType: VALID_CERT_TYPES.includes(certificateType) ? certificateType : 'participant',
        titleText: String(titleText).trim().slice(0, 160),
        subtitleText: String(subtitleText || 'Presented by CampusForge & Verified Institution').trim().slice(0, 200),
        issuerName: String(issuerName || profile.fullName).trim().slice(0, 120),
        issuerTitle: String(issuerTitle || 'Event Organizer').trim().slice(0, 120),
        accentColor: String(accentColor || '#3D1E4D').slice(0, 20),
        createdBy: profile.id,
      })
      .returning();

    res.status(201).json({ template: created });
  } catch (err) {
    console.error('POST /api/certificates/templates failed:', err);
    res.status(500).json({ error: 'Failed to save certificate template' });
  }
});

// Single or batch certificate issuance (supports event certificates & club_member / leadership club certificates)
volunteersAndCertificatesRouter.post('/api/certificates/issue', requireAuth, async (req: AuthRequest, res) => {
  try {
    const profile = req.profile!;
    const {
      eventId,
      clubId,
      recipientUserIds,
      recipientUserId,
      certificateType,
      roleOrAchievement,
      titleOverride,
      templateId,
    } = req.body ?? {};
    const evId = Number(eventId) > 0 ? Number(eventId) : null;
    const cId = Number(clubId) > 0 ? Number(clubId) : null;

    const certType: CertificateCategory = VALID_CERT_TYPES.includes(certificateType) ? certificateType : 'participant';

    if (!evId && !cId) {
      res.status(400).json({ error: 'Valid eventId or clubId is required.' });
      return;
    }

    let targetTitle = 'CampusForge Credential';
    let targetCollegeId: number | null = profile.collegeId ?? null;

    if (evId) {
      const evRows = await db.select().from(events).where(eq(events.id, evId)).limit(1);
      const event = evRows[0];
      if (!event) {
        res.status(404).json({ error: 'Event not found' });
        return;
      }
      targetTitle = event.title;
      targetCollegeId = event.collegeId;
      const authCheck = await canManageEventAction(profile, {
        collegeId: event.collegeId,
        clubId: event.clubId,
        action: 'issue_certificates',
      });
      if (!authCheck.allowed) {
        res.status(403).json({ error: authCheck.reason || 'Forbidden' });
        return;
      }
    } else if (cId) {
      const clubCheck = await canManageClubActivity(profile, cId);
      if (!clubCheck.allowed || !clubCheck.club) {
        res.status(403).json({ error: clubCheck.reason || 'Forbidden' });
        return;
      }
      targetTitle = clubCheck.club.name;
      targetCollegeId = clubCheck.club.collegeId;
    }

    const targetIds: number[] = Array.isArray(recipientUserIds)
      ? recipientUserIds.map(Number).filter((n) => Number.isInteger(n) && n > 0)
      : Number(recipientUserId) > 0
        ? [Number(recipientUserId)]
        : [];

    if (targetIds.length === 0) {
      res.status(400).json({ error: 'At least one recipientUserId is required.' });
      return;
    }

    const baseAppUrl = getBaseAppUrl(req);
    const issued: unknown[] = [];
    const skipped: { userId: number; reason: string }[] = [];

    for (const uid of targetIds) {
      try {
        const cert = await issueVerifiedCertificate({
          eventId: evId,
          clubId: cId,
          recipientUserId: uid,
          certificateType: certType,
          roleOrAchievement: typeof roleOrAchievement === 'string' ? roleOrAchievement : undefined,
          titleOverride: typeof titleOverride === 'string' ? titleOverride : undefined,
          templateId: Number(templateId) > 0 ? Number(templateId) : null,
          issuedBy: profile.id,
          issuerName: profile.fullName,
          baseAppUrl,
        });
        issued.push(cert);
        await createNotification(
          uid,
          'certificate',
          'Verified Certificate Issued',
          `Your ${certType.replace('_', ' ')} certificate (${cert.certificateCode}) for ${targetTitle} is ready to download.`,
          '/certificates',
          { sendEmail: true },
        );
      } catch (err) {
        skipped.push({ userId: uid, reason: err instanceof Error ? err.message : 'Not eligible' });
      }
    }

    if (issued.length > 0) {
      await logAudit({
        actorId: profile.id,
        actorEmail: profile.email,
        actorRole: profile.role,
        action: 'certificate.issued',
        entityType: evId ? 'event' : 'club',
        entityId: evId ?? cId!,
        collegeId: targetCollegeId,
        details: { issuedCount: issued.length, skippedCount: skipped.length, certificateType: certType },
      });
    }

    if (issued.length === 0 && skipped.length > 0) {
      res.status(400).json({ error: skipped[0].reason, issued, skipped });
      return;
    }

    res.status(201).json({ issued, skipped });
  } catch (err) {
    console.error('POST /api/certificates/issue failed:', err);
    res.status(500).json({ error: 'Failed to issue certificates' });
  }
});

// Check eligibility preview for organizer UI
volunteersAndCertificatesRouter.get('/api/events/:id/certificates', requireAuth, async (req: AuthRequest, res) => {
  try {
    const eventId = Number(req.params['id']);
    const evRows = await db.select().from(events).where(eq(events.id, eventId)).limit(1);
    const event = evRows[0];
    if (!event) {
      res.status(404).json({ error: 'Event not found' });
      return;
    }
    const authCheck = await canManageEventAction(req.profile!, {
      collegeId: event.collegeId,
      clubId: event.clubId,
      action: 'issue_certificates',
    });
    if (!authCheck.allowed) {
      res.status(403).json({ error: authCheck.reason || 'Forbidden' });
      return;
    }

    const issued = await db
      .select()
      .from(certificates)
      .where(eq(certificates.eventId, eventId))
      .orderBy(desc(certificates.createdAt));

    res.json({ certificates: issued });
  } catch (err) {
    console.error('GET /api/events/:id/certificates failed:', err);
    res.status(500).json({ error: 'Failed to load event certificates' });
  }
});

volunteersAndCertificatesRouter.post('/api/certificates/:id/revoke', requireAuth, async (req: AuthRequest, res) => {
  try {
    const certId = Number(req.params['id']);
    const { reason } = req.body ?? {};
    const certRows = await db.select().from(certificates).where(eq(certificates.id, certId)).limit(1);
    const cert = certRows[0];
    if (!cert) {
      res.status(404).json({ error: 'Certificate not found' });
      return;
    }

    const isCollegeAdmin = await isCollegeAdminFor(req.profile!, cert.collegeId);
    const authCheck = await canManageEventAction(req.profile!, {
      collegeId: cert.collegeId,
      clubId: cert.clubId,
      action: 'issue_certificates',
    });
    if (!isCollegeAdmin && !authCheck.allowed) {
      res.status(403).json({ error: 'Forbidden: Not authorized to revoke this certificate' });
      return;
    }

    const [updated] = await db
      .update(certificates)
      .set({
        status: 'revoked',
        revokedAt: new Date(),
        revokedBy: req.profile!.id,
        revocationReason: typeof reason === 'string' && reason.trim() ? reason.trim().slice(0, 400) : 'Revoked by issuing authority',
        updatedAt: new Date(),
      })
      .where(eq(certificates.id, certId))
      .returning();

    await db
      .update(certificateVerificationRecords)
      .set({ verifiedStatus: 'revoked' })
      .where(eq(certificateVerificationRecords.certificateId, certId));

    await logAudit({
      actorId: req.profile!.id,
      actorEmail: req.profile!.email,
      actorRole: req.profile!.role,
      action: 'certificate.revoked',
      entityType: 'certificate',
      entityId: certId,
      collegeId: cert.collegeId,
      details: { certificateCode: cert.certificateCode, reason: updated.revocationReason },
    });

    res.json({ certificate: updated });
  } catch (err) {
    console.error('POST /api/certificates/:id/revoke failed:', err);
    res.status(500).json({ error: 'Failed to revoke certificate' });
  }
});

// Download real PDF certificate
volunteersAndCertificatesRouter.get('/api/certificates/:id/download', requireAuth, async (req: AuthRequest, res) => {
  try {
    const certId = Number(req.params['id']);
    const profile = req.profile!;
    const certRows = await db.select().from(certificates).where(eq(certificates.id, certId)).limit(1);
    const cert = certRows[0];
    if (!cert) {
      res.status(404).json({ error: 'Certificate not found' });
      return;
    }

    const isAllowed =
      cert.recipientUserId === profile.id ||
      (await hasAuthorizedRole(profile, 'platform_admin')) ||
      (await isCollegeAdminFor(profile, cert.collegeId)) ||
      (await canManageEventAction(profile, { collegeId: cert.collegeId, clubId: cert.clubId, action: 'issue_certificates' })).allowed;

    if (!isAllowed) {
      res.status(403).json({ error: 'Forbidden: You do not have permission to download this certificate' });
      return;
    }

    if (!cert.pdfFileId) {
      res.status(404).json({ error: 'PDF file unavailable' });
      return;
    }

    const fileRows = await db.select().from(uploadedFiles).where(eq(uploadedFiles.id, cert.pdfFileId)).limit(1);
    const file = fileRows[0];
    if (!file) {
      res.status(404).json({ error: 'Certificate file missing' });
      return;
    }

    const buffer = Buffer.from(file.dataBase64, 'base64');
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${cert.certificateCode}.pdf"`);
    res.send(buffer);
  } catch (err) {
    console.error('GET /api/certificates/:id/download failed:', err);
    res.status(500).json({ error: 'Failed to download certificate PDF' });
  }
});

// PUBLIC Certificate Verification endpoint (exposes zero private PII like email/phone)
volunteersAndCertificatesRouter.get('/api/certificates/verify/:code', async (req, res) => {
  try {
    const code = String(req.params['code'] || '').trim().toUpperCase();
    if (!code) {
      res.status(400).json({ error: 'Certificate verification code is required.' });
      return;
    }

    const certRows = await db.select().from(certificates).where(eq(certificates.certificateCode, code)).limit(1);
    const cert = certRows[0];
    if (!cert) {
      res.status(404).json({ valid: false, status: 'not_found', error: 'No certificate found with this verification code.' });
      return;
    }

    await db
      .update(certificateVerificationRecords)
      .set({
        lastVerifiedAt: new Date(),
        verificationCount: sql`${certificateVerificationRecords.verificationCount} + 1`,
      })
      .where(eq(certificateVerificationRecords.certificateId, cert.id));

    res.json({
      valid: cert.status === 'valid',
      status: cert.status,
      certificate: {
        certificateCode: cert.certificateCode,
        recipientName: cert.recipientName,
        collegeName: cert.collegeName,
        eventTitle: cert.eventTitle,
        certificateType: cert.certificateType,
        roleOrAchievement: cert.roleOrAchievement,
        issueDate: cert.issueDate,
        issuerName: cert.issuerName,
        revokedAt: cert.revokedAt,
        revocationReason: cert.status === 'revoked' ? cert.revocationReason : '',
      },
    });
  } catch (err) {
    console.error('GET /api/certificates/verify/:code failed:', err);
    res.status(500).json({ error: 'Failed to verify certificate' });
  }
});

// Correct & Reissue certificate (revokes old certificate and generates updated replacement)
volunteersAndCertificatesRouter.post('/api/certificates/:id/correct', requireAuth, async (req: AuthRequest, res) => {
  try {
    const certId = Number(req.params['id']);
    const { reason, roleOrAchievement, certificateType } = req.body ?? {};
    const cleanReason = String(reason || '').trim();
    if (!cleanReason) {
      res.status(400).json({ error: 'A correction reason is required to reissue a certificate.' });
      return;
    }

    const certRows = await db.select().from(certificates).where(eq(certificates.id, certId)).limit(1);
    const cert = certRows[0];
    if (!cert) {
      res.status(404).json({ error: 'Certificate not found' });
      return;
    }

    const isCollegeAdmin = await isCollegeAdminFor(req.profile!, cert.collegeId);
    const authCheck = cert.eventId
      ? await canManageEventAction(req.profile!, {
          collegeId: cert.collegeId,
          clubId: cert.clubId,
          action: 'issue_certificates',
        })
      : cert.clubId
        ? await canManageClubActivity(req.profile!, cert.clubId)
        : { allowed: false };

    if (!isCollegeAdmin && !authCheck.allowed) {
      res.status(403).json({ error: 'Forbidden: Not authorized to correct/reissue this certificate' });
      return;
    }

    await db
      .update(certificates)
      .set({
        status: 'revoked',
        revokedAt: new Date(),
        revokedBy: req.profile!.id,
        revocationReason: `Superseded by correction: ${cleanReason}`.slice(0, 400),
        updatedAt: new Date(),
      })
      .where(eq(certificates.id, certId));

    await db
      .update(certificateVerificationRecords)
      .set({ verifiedStatus: 'revoked' })
      .where(eq(certificateVerificationRecords.certificateId, certId));

    const nextType: CertificateCategory = VALID_CERT_TYPES.includes(certificateType)
      ? certificateType
      : (VALID_CERT_TYPES.includes(cert.certificateType as CertificateCategory)
          ? (cert.certificateType as CertificateCategory)
          : 'participant');

    const replacement = await issueVerifiedCertificate({
      eventId: cert.eventId,
      clubId: cert.clubId,
      recipientUserId: cert.recipientUserId,
      certificateType: nextType,
      roleOrAchievement: typeof roleOrAchievement === 'string' && roleOrAchievement.trim() ? roleOrAchievement : cert.roleOrAchievement,
      titleOverride: cert.eventTitle,
      templateId: cert.templateId,
      issuedBy: req.profile!.id,
      issuerName: req.profile!.fullName,
      baseAppUrl: getBaseAppUrl(req),
      correctedFromId: cert.id,
      correctionReason: cleanReason.slice(0, 400),
    });

    await createNotification(
      cert.recipientUserId,
      'certificate',
      'Corrected Certificate Issued',
      `Your certificate for ${cert.eventTitle} was updated and reissued (${replacement.certificateCode}).`,
      '/certificates',
      { sendEmail: true },
    );

    res.status(201).json({ certificate: replacement, supersededId: cert.id });
  } catch (err) {
    console.error('POST /api/certificates/:id/correct failed:', err);
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to reissue certificate' });
  }
});

// Helper check endpoint for UI to see eligibility before issuing
volunteersAndCertificatesRouter.post('/api/certificates/check-eligibility', requireAuth, async (req: AuthRequest, res) => {
  try {
    const { eventId, clubId, userIds, certificateType } = req.body ?? {};
    const evId = Number(eventId) > 0 ? Number(eventId) : null;
    const cId = Number(clubId) > 0 ? Number(clubId) : null;
    if (!evId && !cId) {
      res.status(400).json({ error: 'Valid eventId or clubId is required' });
      return;
    }

    if (evId) {
      const evRows = await db.select().from(events).where(eq(events.id, evId)).limit(1);
      const event = evRows[0];
      if (!event) {
        res.status(404).json({ error: 'Event not found' });
        return;
      }
      const authCheck = await canManageEventAction(req.profile!, {
        collegeId: event.collegeId,
        clubId: event.clubId,
        action: 'issue_certificates',
      });
      if (!authCheck.allowed) {
        res.status(403).json({ error: authCheck.reason || 'Forbidden' });
        return;
      }
    } else if (cId) {
      const clubCheck = await canManageClubActivity(req.profile!, cId);
      if (!clubCheck.allowed) {
        res.status(403).json({ error: clubCheck.reason || 'Forbidden' });
        return;
      }
    }

    const ids: number[] = Array.isArray(userIds) ? userIds.map(Number).filter(Boolean) : [];
    const certType: CertificateCategory = VALID_CERT_TYPES.includes(certificateType) ? certificateType : 'participant';

    const results = await Promise.all(
      ids.map(async (uid) => ({
        userId: uid,
        ...(await checkCertificateEligibility({ eventId: evId, clubId: cId, recipientUserId: uid, certificateType: certType })),
      })),
    );
    res.json({ results });
  } catch (err) {
    console.error('POST /api/certificates/check-eligibility failed:', err);
    res.status(500).json({ error: 'Failed to check eligibility' });
  }
});
