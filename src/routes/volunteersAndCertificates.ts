import { Router } from 'express';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  certificates,
  certificateTemplates,
  certificateVerificationRecords,
  colleges,
  events,
  profiles,
  uploadedFiles,
  volunteerApplications,
  volunteerAssignments,
  volunteerAttendance,
  volunteerOpportunities,
  volunteerTasks,
} from '../db/schema.ts';
import {
  canManageEventAction,
  getUserRoleContext,
  hasAuthorizedRole,
  normalizeRole,
  requireAuth,
  type AuthRequest,
} from '../middleware/auth.ts';
import { logAudit } from '../services/audit.ts';
import { checkCertificateEligibility, issueVerifiedCertificate } from '../services/certificates.ts';
import { createNotification } from '../services/notifications.ts';
import { getBaseAppUrl, isCollegeAdminFor } from './helpers.ts';

export const volunteersAndCertificatesRouter = Router();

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
    const { motivation, skillsSummary, availability } = req.body ?? {};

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

    const [created] = await db
      .insert(volunteerApplications)
      .values({
        opportunityId,
        eventId: opp.eventId,
        userId: profile.id,
        motivation: String(motivation || '').trim().slice(0, 800),
        skillsSummary: String(skillsSummary || profile.skills.join(', ')).trim().slice(0, 400),
        availability: String(availability || '').trim().slice(0, 240),
        status: 'pending',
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

// Student Volunteer Dashboard
volunteersAndCertificatesRouter.get('/api/volunteers/my-dashboard', requireAuth, async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const [apps, assignments, tasks, attendance, opps, allEvents, myCerts] = await Promise.all([
      db.select().from(volunteerApplications).where(eq(volunteerApplications.userId, userId)).orderBy(desc(volunteerApplications.createdAt)),
      db.select().from(volunteerAssignments).where(eq(volunteerAssignments.userId, userId)).orderBy(desc(volunteerAssignments.createdAt)),
      db.select().from(volunteerTasks).where(eq(volunteerTasks.userId, userId)).orderBy(desc(volunteerTasks.createdAt)),
      db.select().from(volunteerAttendance).where(eq(volunteerAttendance.userId, userId)),
      db.select().from(volunteerOpportunities),
      db.select().from(events),
      db
        .select()
        .from(certificates)
        .where(and(eq(certificates.recipientUserId, userId), eq(certificates.certificateType, 'volunteer'))),
    ]);

    const oppMap = new Map(opps.map((o) => [o.id, o]));
    const eventMap = new Map(allEvents.map((e) => [e.id, e]));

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
        tasks: tasks.filter((t) => t.assignmentId === asg.id),
        attendance: attendance.find((att) => att.assignmentId === asg.id) || null,
      })),
      tasks,
      totalVerifiedHours: attendance
        .filter((att) => ['present', 'verified'].includes(att.status))
        .reduce((sum, att) => sum + att.hoursLogged, 0),
      volunteerCertificates: myCerts,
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

// Organizer approves/rejects volunteer application -> creates assignment on approval
volunteersAndCertificatesRouter.patch('/api/volunteers/applications/:appId', requireAuth, async (req: AuthRequest, res) => {
  try {
    const appId = Number(req.params['appId']);
    const { status, reviewNotes, shiftTime, locationArea } = req.body ?? {};
    if (!['approved', 'rejected'].includes(status)) {
      res.status(400).json({ error: 'Status must be approved or rejected' });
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
    const authCheck = await canManageEventAction(req.profile!, {
      collegeId: opp?.collegeId,
      clubId: resolvedClubId,
      action: 'manage_volunteers',
    });
    if (!authCheck.allowed) {
      res.status(403).json({ error: authCheck.reason || 'Forbidden' });
      return;
    }

    const [updated] = await db
      .update(volunteerApplications)
      .set({
        status,
        reviewNotes: typeof reviewNotes === 'string' ? reviewNotes.trim().slice(0, 400) : '',
        reviewedBy: req.profile!.id,
        reviewedAt: new Date(),
      })
      .where(eq(volunteerApplications.id, appId))
      .returning();

    let assignment = null;
    if (status === 'approved') {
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
    }

    await createNotification(
      application.userId,
      'volunteer',
      `Volunteer Application ${status === 'approved' ? 'Approved' : 'Declined'}`,
      `Your volunteer application for "${opp.roleName}" was ${status}.`,
      '/volunteers',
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

// Organizer verifies volunteer attendance & hours
volunteersAndCertificatesRouter.post('/api/volunteers/assignments/:assignmentId/attendance', requireAuth, async (req: AuthRequest, res) => {
  try {
    const assignmentId = Number(req.params['assignmentId']);
    const { hoursLogged, status, notes } = req.body ?? {};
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

    const nextStatus = ['present', 'verified', 'absent'].includes(status) ? status : 'verified';
    const [att] = await db
      .insert(volunteerAttendance)
      .values({
        assignmentId,
        eventId: assign.eventId,
        userId: assign.userId,
        hoursLogged: Math.max(0, Math.min(200, Number(hoursLogged) || 4)),
        status: nextStatus,
        verifiedBy: req.profile!.id,
        notes: typeof notes === 'string' ? notes.trim().slice(0, 400) : '',
        verifiedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: [volunteerAttendance.assignmentId, volunteerAttendance.userId],
        set: {
          hoursLogged: Math.max(0, Math.min(200, Number(hoursLogged) || 4)),
          status: nextStatus,
          verifiedBy: req.profile!.id,
          notes: typeof notes === 'string' ? notes.trim().slice(0, 400) : '',
          verifiedAt: new Date(),
        },
      })
      .returning();

    res.json({ attendance: att });
  } catch (err) {
    console.error('POST /api/volunteers/assignments/:assignmentId/attendance failed:', err);
    res.status(500).json({ error: 'Failed to verify volunteer attendance' });
  }
});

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
        certificateType: ['participant', 'volunteer', 'winner', 'coordinator'].includes(certificateType)
          ? certificateType
          : 'participant',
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

// Single or batch certificate issuance
volunteersAndCertificatesRouter.post('/api/certificates/issue', requireAuth, async (req: AuthRequest, res) => {
  try {
    const profile = req.profile!;
    const { eventId, recipientUserIds, recipientUserId, certificateType, roleOrAchievement, templateId } = req.body ?? {};
    const evId = Number(eventId);
    if (!Number.isInteger(evId) || evId <= 0) {
      res.status(400).json({ error: 'Valid eventId is required.' });
      return;
    }

    const evRows = await db.select().from(events).where(eq(events.id, evId)).limit(1);
    const event = evRows[0];
    if (!event) {
      res.status(404).json({ error: 'Event not found' });
      return;
    }

    const authCheck = await canManageEventAction(profile, {
      collegeId: event.collegeId,
      clubId: event.clubId,
      action: 'issue_certificates',
    });
    if (!authCheck.allowed) {
      res.status(403).json({ error: authCheck.reason || 'Forbidden' });
      return;
    }

    const certType = ['participant', 'volunteer', 'winner', 'coordinator'].includes(certificateType)
      ? certificateType
      : 'participant';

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
          recipientUserId: uid,
          certificateType: certType,
          roleOrAchievement: typeof roleOrAchievement === 'string' ? roleOrAchievement : undefined,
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
          `Your ${certType} certificate (${cert.certificateCode}) for ${event.title} is ready to download.`,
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
        entityType: 'event',
        entityId: evId,
        collegeId: event.collegeId,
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

// Helper check endpoint for UI to see eligibility before issuing
volunteersAndCertificatesRouter.post('/api/certificates/check-eligibility', requireAuth, async (req: AuthRequest, res) => {
  try {
    const { eventId, userIds, certificateType } = req.body ?? {};
    const evId = Number(eventId);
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

    const ids: number[] = Array.isArray(userIds) ? userIds.map(Number).filter(Boolean) : [];
    const certType = ['participant', 'volunteer', 'winner', 'coordinator'].includes(certificateType)
      ? certificateType
      : 'participant';

    const results = await Promise.all(
      ids.map(async (uid) => ({
        userId: uid,
        ...(await checkCertificateEligibility({ eventId: evId, recipientUserId: uid, certificateType: certType })),
      })),
    );
    res.json({ results });
  } catch (err) {
    console.error('POST /api/certificates/check-eligibility failed:', err);
    res.status(500).json({ error: 'Failed to check eligibility' });
  }
});
