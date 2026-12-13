import { Router } from 'express';
import multer from 'multer';
import { and, count, desc, eq, ilike, inArray, or, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  announcements,
  bookmarks,
  certificates,
  clubActivities,
  clubActivityAttendance,
  clubMembers,
  clubs,
  collaborationRequests,
  collegeMemberships,
  colleges,
  eventAttendance,
  eventProposals,
  eventRegistrations,
  events,
  generatedIdeas,
  notifications,
  profiles,
  projectLikes,
  projectMembers,
  projectTasks,
  projects,
  reports,
  roleRequests,
  studyResources,
  teamMembers,
  teams,
  uploadedFiles,
  userSettings,
  volunteerApplications,
  volunteerAssignments,
  volunteerAttendance,
} from '../db/schema.ts';
import { ensureSystemTaxonomy } from '../db/seed.ts';
import { GeminiConfigError, generateProjectBlueprint } from '../lib/gemini.ts';
import {
  getUserRoleContext,
  normalizeRole,
  optionalAuth,
  rateLimit,
  requireAuth,
  type AuthRequest,
} from '../middleware/auth.ts';
import { logAudit } from '../services/audit.ts';
import { createNotification } from '../services/notifications.ts';
import { isCollegeAdminFor, sanitizeAssetOrHttpUrl, sanitizeHttpUrl, toSafePublicProfile } from './helpers.ts';

export const workspaceRouter = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024 },
});

// ==================== PUBLIC LANDING LIVE STATS (STRICTLY REAL COUNTS) ====================
workspaceRouter.get('/api/public/landing-stats', async (_req, res) => {
  try {
    await ensureSystemTaxonomy();
    const [collegesRes, eventsRes, usersRes, showcaseRes, certsRes, clubsRes] = await Promise.all([
      db.select({ value: count() }).from(colleges).where(eq(colleges.isVerified, true)),
      db.select({ value: count() }).from(events),
      db.select({ value: count() }).from(profiles),
      db.select({ value: count() }).from(projects).where(eq(projects.isPublishedToShowcase, true)),
      db.select({ value: count() }).from(certificates).where(eq(certificates.status, 'valid')),
      db.select({ value: count() }).from(clubs),
    ]);

    res.json({
      verifiedCollegesCount: collegesRes[0]?.value ?? 0,
      eventsCount: eventsRes[0]?.value ?? 0,
      studentsCount: usersRes[0]?.value ?? 0,
      showcaseProjectsCount: showcaseRes[0]?.value ?? 0,
      certificatesIssuedCount: certsRes[0]?.value ?? 0,
      clubsCount: clubsRes[0]?.value ?? 0,
    });
  } catch (err) {
    console.error('GET /api/public/landing-stats failed:', err);
    res.status(500).json({ error: 'Failed to load platform summary' });
  }
});

// ==================== USER PROFILE & SETTINGS ====================
workspaceRouter.get('/api/me', requireAuth, async (req: AuthRequest, res) => {
  try {
    const profile = req.profile!;
    const [settingsRows, roleCtx] = await Promise.all([
      db.select().from(userSettings).where(eq(userSettings.userId, profile.id)).limit(1),
      getUserRoleContext(profile),
    ]);
    let settings = settingsRows[0];
    if (!settings) {
      const inserted = await db.insert(userSettings).values({ userId: profile.id }).returning();
      settings = inserted[0];
    }
    res.json({
      profile: {
        ...profile,
        role: roleCtx.activeRole,
        authorizedRoles: roleCtx.authorizedRoles,
        assignedClubIds: roleCtx.assignedClubIds,
        advisedClubIds: roleCtx.advisedClubIds,
        assignedTeamIds: roleCtx.assignedTeamIds,
        organizerPermissions: roleCtx.organizerPermissions,
      },
      settings,
    });
  } catch (err) {
    console.error('GET /api/me failed:', err);
    res.status(500).json({ error: 'Failed to load profile' });
  }
});

workspaceRouter.post('/api/auth/switch-role', requireAuth, async (req: AuthRequest, res) => {
  try {
    const profile = req.profile!;
    const requested = normalizeRole(req.body?.role);
    const roleCtx = await getUserRoleContext(profile);

    if (!roleCtx.authorizedRoles.includes(requested)) {
      res.status(403).json({
        error: `Forbidden: Your account is not authorized for the ${requested.replace(/_/g, ' ')} workspace.`,
      });
      return;
    }

    const [updated] = await db
      .update(profiles)
      .set({ role: requested, updatedAt: new Date() })
      .where(eq(profiles.id, profile.id))
      .returning();

    await logAudit({
      actorId: profile.id,
      actorEmail: profile.email,
      actorRole: requested,
      action: 'workspace.switched',
      entityType: 'profile',
      entityId: profile.id,
      collegeId: profile.collegeId,
      details: { fromRole: roleCtx.activeRole, toRole: requested },
    });

    res.json({
      profile: {
        ...updated,
        role: requested,
        authorizedRoles: roleCtx.authorizedRoles,
        assignedClubIds: roleCtx.assignedClubIds,
        advisedClubIds: roleCtx.advisedClubIds,
        assignedTeamIds: roleCtx.assignedTeamIds,
        organizerPermissions: roleCtx.organizerPermissions,
      },
    });
  } catch (err) {
    console.error('POST /api/auth/switch-role failed:', err);
    res.status(500).json({ error: 'Failed to switch active workspace role' });
  }
});

workspaceRouter.get('/api/student/activities', requireAuth, async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const [regs, att, myClubMems, allClubs, allEvents, clubActs, clubActAtt, volApps, volAssigns, volAtt, certs] =
      await Promise.all([
        db.select().from(eventRegistrations).where(eq(eventRegistrations.userId, userId)).orderBy(desc(eventRegistrations.createdAt)),
        db.select().from(eventAttendance).where(eq(eventAttendance.userId, userId)),
        db.select().from(clubMembers).where(eq(clubMembers.userId, userId)),
        db.select().from(clubs),
        db.select().from(events),
        db.select().from(clubActivities).orderBy(desc(clubActivities.activityDate)),
        db.select().from(clubActivityAttendance).where(eq(clubActivityAttendance.userId, userId)),
        db.select().from(volunteerApplications).where(eq(volunteerApplications.userId, userId)).orderBy(desc(volunteerApplications.createdAt)),
        db.select().from(volunteerAssignments).where(eq(volunteerAssignments.userId, userId)).orderBy(desc(volunteerAssignments.createdAt)),
        db.select().from(volunteerAttendance).where(eq(volunteerAttendance.userId, userId)),
        db.select().from(certificates).where(eq(certificates.recipientUserId, userId)).orderBy(desc(certificates.createdAt)),
      ]);

    const clubMap = new Map(allClubs.map((c) => [c.id, c]));
    const eventMap = new Map(allEvents.map((e) => [e.id, e]));
    const evAttMap = new Map(att.map((a) => [a.eventId, a]));
    const clubAttMap = new Map(clubActAtt.map((a) => [a.activityId, a]));
    const volAttMap = new Map(volAtt.map((a) => [a.assignmentId, a]));
    const activeClubIds = new Set(myClubMems.filter((m) => m.status === 'active').map((m) => m.clubId));

    res.json({
      summary: {
        eventsRegistered: regs.filter((r) => r.status !== 'cancelled').length,
        eventsAttended: att.filter((a) => a.status === 'present').length,
        activeClubsCount: activeClubIds.size,
        clubSessionsAttended: clubActAtt.filter((a) => a.status === 'present').length,
        volunteerHours: volAtt.reduce((sum, a) => sum + (a.hoursLogged || 0), 0),
        certificatesEarned: certs.filter((c) => c.status === 'valid').length,
      },
      eventParticipation: regs.map((r) => {
        const ev = eventMap.get(r.eventId);
        const evAtt = evAttMap.get(r.eventId);
        return {
          id: r.id,
          eventId: r.eventId,
          eventTitle: ev?.title || 'Campus Event',
          eventDate: ev?.eventDate || '',
          category: ev?.category || '',
          registrationStatus: r.status,
          ticketCode: r.ticketCode,
          attendanceStatus: evAtt?.status || 'unmarked',
          checkedInAt: evAtt?.checkedInAt || null,
        };
      }),
      clubParticipation: myClubMems.map((m) => {
        const club = clubMap.get(m.clubId);
        const acts = clubActs.filter((a) => a.clubId === m.clubId).map((a) => ({
          ...a,
          attendanceStatus: clubAttMap.get(a.id)?.status || 'unmarked',
        }));
        return {
          ...m,
          clubName: club?.name || 'Campus Club',
          clubCategory: club?.category || '',
          activities: acts,
        };
      }),
      volunteerParticipation: {
        applications: volApps,
        assignments: volAssigns.map((va) => ({
          ...va,
          eventTitle: va.eventId ? eventMap.get(va.eventId)?.title || 'Event' : 'Campus Operations',
          attendanceStatus: volAttMap.get(va.id)?.status || 'unmarked',
          hoursLogged: volAttMap.get(va.id)?.hoursLogged || 0,
        })),
      },
      certificates: certs,
    });
  } catch (err) {
    console.error('GET /api/student/activities failed:', err);
    res.status(500).json({ error: 'Failed to load student activities' });
  }
});

workspaceRouter.get('/api/student/proposals', requireAuth, async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const [rows, allColleges, allClubs] = await Promise.all([
      db.select().from(eventProposals).where(eq(eventProposals.proposerId, userId)).orderBy(desc(eventProposals.createdAt)),
      db.select().from(colleges),
      db.select().from(clubs),
    ]);
    const collegeMap = new Map(allColleges.map((c) => [c.id, c]));
    const clubMap = new Map(allClubs.map((c) => [c.id, c]));
    res.json({
      proposals: rows.map((p) => ({
        ...p,
        collegeName: p.collegeId ? collegeMap.get(p.collegeId)?.name || '' : '',
        clubName: p.clubId ? clubMap.get(p.clubId)?.name || '' : '',
      })),
    });
  } catch (err) {
    console.error('GET /api/student/proposals failed:', err);
    res.status(500).json({ error: 'Failed to load event proposals' });
  }
});

workspaceRouter.post('/api/student/proposals', requireAuth, async (req: AuthRequest, res) => {
  try {
    const profile = req.profile!;
    const b = req.body ?? {};
    const targetCollegeId = Number(b.collegeId) || profile.collegeId || null;

    if (!b.title || !b.description || !b.proposedDate || !b.category) {
      res.status(400).json({ error: 'Title, category, description, and proposed date are required.' });
      return;
    }

    if (!targetCollegeId) {
      res.status(400).json({ error: 'Please select or affiliate with a verified college before submitting a proposal.' });
      return;
    }

    const collegeRows = await db.select().from(colleges).where(eq(colleges.id, targetCollegeId)).limit(1);
    const college = collegeRows[0];
    if (!college || !college.isVerified) {
      res.status(400).json({ error: 'Event proposals can only be submitted to verified institutions.' });
      return;
    }

    const format = ['Online', 'Offline', 'Hybrid'].includes(b.format) ? b.format : 'Offline';
    const [created] = await db
      .insert(eventProposals)
      .values({
        proposerId: profile.id,
        collegeId: targetCollegeId,
        clubId: Number(b.clubId) > 0 ? Number(b.clubId) : null,
        title: String(b.title).trim().slice(0, 180),
        description: String(b.description).trim().slice(0, 3000),
        category: String(b.category).trim().slice(0, 80),
        format,
        proposedDate: String(b.proposedDate).slice(0, 20),
        venue: String(b.venue || '').trim().slice(0, 200),
        expectedCapacity: Math.max(10, Math.min(5000, Number(b.expectedCapacity) || 100)),
        objectives: String(b.objectives || '').trim().slice(0, 1500),
        status: 'Pending Review',
      })
      .returning();

    // Notify College Admins of targetCollegeId
    const collegeAdmins = await db
      .select()
      .from(profiles)
      .where(and(eq(profiles.collegeId, targetCollegeId), eq(profiles.role, 'college_admin')));
    for (const ca of collegeAdmins) {
      await createNotification(
        ca.id,
        'event_proposal',
        'New Student Event Proposal',
        `${profile.fullName} submitted an event proposal: "${created.title}".`,
        '/college-admin/approvals',
      );
    }

    res.status(201).json({ proposal: created });
  } catch (err) {
    console.error('POST /api/student/proposals failed:', err);
    res.status(500).json({ error: 'Failed to submit event proposal' });
  }
});

workspaceRouter.put('/api/me/profile', requireAuth, async (req: AuthRequest, res) => {
  try {
    const profile = req.profile!;
    const {
      fullName,
      collegeId,
      collegeName,
      department,
      course,
      academicYear,
      studentIdNumber,
      bio,
      skills,
      interests,
      avatarUrl,
      portfolioUrl,
      githubUrl,
      linkedinUrl,
      profileCompleted,
    } = req.body ?? {};

    const cleanName = typeof fullName === 'string' && fullName.trim() ? fullName.trim().slice(0, 120) : profile.fullName;
    const cleanSkills = Array.isArray(skills)
      ? skills.map((s) => String(s).trim()).filter(Boolean).slice(0, 20)
      : profile.skills;
    const cleanInterests = Array.isArray(interests)
      ? interests.map((s) => String(s).trim()).filter(Boolean).slice(0, 20)
      : profile.interests;

    const cleanAvatar =
      typeof avatarUrl === 'string' ? sanitizeAssetOrHttpUrl(avatarUrl) || profile.avatarUrl : profile.avatarUrl;
    const cleanDept = typeof department === 'string' ? department.trim().slice(0, 120) : profile.department;

    let resolvedCollegeId = profile.collegeId;
    let resolvedCollegeName =
      typeof collegeName === 'string' ? collegeName.trim().slice(0, 160) : profile.collegeName;

    const requestedCollegeId = Number(collegeId);
    if (Number.isFinite(requestedCollegeId) && requestedCollegeId > 0) {
      const colRows = await db.select().from(colleges).where(eq(colleges.id, requestedCollegeId)).limit(1);
      const col = colRows[0];
      if (col && col.isVerified) {
        resolvedCollegeId = col.id;
        resolvedCollegeName = col.name;
        await db
          .insert(collegeMemberships)
          .values({
            collegeId: col.id,
            userId: profile.id,
            membershipRole: 'student',
            status: 'approved',
            department: cleanDept,
            verificationNote: 'Student profile college affiliation',
            approvedAt: new Date(),
          })
          .onConflictDoNothing();
      }
    } else if (typeof collegeName === 'string' && collegeName.trim() !== profile.collegeName) {
      // Match verified college by exact case-insensitive name if typed manually
      const matchedCols = await db
        .select()
        .from(colleges)
        .where(and(eq(colleges.isVerified, true), ilike(colleges.name, collegeName.trim())))
        .limit(1);
      if (matchedCols[0]) {
        resolvedCollegeId = matchedCols[0].id;
        resolvedCollegeName = matchedCols[0].name;
      }
    }

    const [updated] = await db
      .update(profiles)
      .set({
        fullName: cleanName,
        collegeId: resolvedCollegeId,
        collegeName: resolvedCollegeName,
        department: cleanDept,
        course: typeof course === 'string' ? course.trim().slice(0, 120) : profile.course,
        academicYear: typeof academicYear === 'string' ? academicYear.trim().slice(0, 40) : profile.academicYear,
        studentIdNumber:
          typeof studentIdNumber === 'string' ? studentIdNumber.trim().slice(0, 60) : profile.studentIdNumber,
        bio: typeof bio === 'string' ? bio.trim().slice(0, 800) : profile.bio,
        skills: cleanSkills,
        interests: cleanInterests,
        avatarUrl: cleanAvatar,
        portfolioUrl: typeof portfolioUrl === 'string' ? sanitizeHttpUrl(portfolioUrl) : profile.portfolioUrl,
        githubUrl: typeof githubUrl === 'string' ? sanitizeHttpUrl(githubUrl) : profile.githubUrl,
        linkedinUrl: typeof linkedinUrl === 'string' ? sanitizeHttpUrl(linkedinUrl) : profile.linkedinUrl,
        profileCompleted: typeof profileCompleted === 'boolean' ? profileCompleted : true,
        updatedAt: new Date(),
      })
      .where(eq(profiles.id, profile.id))
      .returning();

    const roleCtx = await getUserRoleContext(updated);

    res.json({
      profile: {
        ...updated,
        role: roleCtx.activeRole,
        authorizedRoles: roleCtx.authorizedRoles,
        assignedClubIds: roleCtx.assignedClubIds,
        advisedClubIds: roleCtx.advisedClubIds,
        assignedTeamIds: roleCtx.assignedTeamIds,
        organizerPermissions: roleCtx.organizerPermissions,
      },
    });
  } catch (err) {
    console.error('PUT /api/me/profile failed:', err);
    res.status(500).json({ error: 'Failed to update profile' });
  }
});

// ==================== ROLE REQUEST & APPROVAL CENTER ====================
workspaceRouter.get('/api/role-requests', requireAuth, async (req: AuthRequest, res) => {
  try {
    const profile = req.profile!;
    const [rows, allColleges] = await Promise.all([
      db.select().from(roleRequests).where(eq(roleRequests.userId, profile.id)).orderBy(desc(roleRequests.createdAt)),
      db.select().from(colleges),
    ]);
    const colMap = new Map(allColleges.map((c) => [c.id, c]));
    res.json({
      requests: rows.map((r) => ({
        ...r,
        collegeName: colMap.get(r.collegeId)?.name || 'College',
      })),
    });
  } catch (err) {
    console.error('GET /api/role-requests failed:', err);
    res.status(500).json({ error: 'Failed to load role requests' });
  }
});

workspaceRouter.post('/api/role-requests', requireAuth, async (req: AuthRequest, res) => {
  try {
    const profile = req.profile!;
    const {
      collegeId,
      requestedRole,
      department,
      designation,
      academicId,
      verificationNote,
      documentFileId,
      documentName,
    } = req.body ?? {};

    const allowedRequested = ['faculty', 'college_organizer', 'club_coordinator'];
    if (!allowedRequested.includes(requestedRole)) {
      res.status(400).json({ error: 'You may request Faculty, Event Organizer, or Club Coordinator access.' });
      return;
    }

    const targetCollegeId = Number(collegeId) || profile.collegeId;
    if (!targetCollegeId) {
      res.status(400).json({ error: 'Please select a verified college for your role application.' });
      return;
    }

    const colRows = await db.select().from(colleges).where(eq(colleges.id, targetCollegeId)).limit(1);
    const college = colRows[0];
    if (!college || !college.isVerified) {
      res.status(400).json({ error: 'Role requests can only be submitted to a verified college.' });
      return;
    }

    const existingPending = await db
      .select()
      .from(roleRequests)
      .where(
        and(
          eq(roleRequests.userId, profile.id),
          eq(roleRequests.collegeId, targetCollegeId),
          eq(roleRequests.requestedRole, requestedRole),
          eq(roleRequests.status, 'pending'),
        ),
      )
      .limit(1);

    if (existingPending.length > 0) {
      res.status(409).json({ error: 'You already have a pending request for this role at the selected college.' });
      return;
    }

    const [created] = await db
      .insert(roleRequests)
      .values({
        userId: profile.id,
        collegeId: targetCollegeId,
        requestedRole,
        department: String(department || profile.department || '').trim().slice(0, 120),
        designation: String(designation || '').trim().slice(0, 120),
        academicId: String(academicId || profile.studentIdNumber || '').trim().slice(0, 60),
        verificationNote: String(verificationNote || '').trim().slice(0, 800),
        documentFileId: Number(documentFileId) > 0 ? Number(documentFileId) : null,
        documentName: String(documentName || '').trim().slice(0, 180),
        status: 'pending',
      })
      .returning();

    // Also mirror pending membership entry for unified College Admin visibility
    await db
      .insert(collegeMemberships)
      .values({
        collegeId: targetCollegeId,
        userId: profile.id,
        membershipRole: requestedRole,
        status: 'pending',
        department: String(department || profile.department || '').trim().slice(0, 120),
        verificationNote: String(verificationNote || designation || '').trim().slice(0, 600),
      })
      .onConflictDoUpdate({
        target: [collegeMemberships.collegeId, collegeMemberships.userId],
        set: {
          membershipRole: requestedRole,
          status: 'pending',
          department: String(department || profile.department || '').trim().slice(0, 120),
          verificationNote: String(verificationNote || designation || '').trim().slice(0, 600),
          updatedAt: new Date(),
        },
      });

    // Notify College Admins of this verified college
    const collegeAdmins = await db
      .select()
      .from(collegeMemberships)
      .where(
        and(
          eq(collegeMemberships.collegeId, targetCollegeId),
          eq(collegeMemberships.membershipRole, 'college_admin'),
          eq(collegeMemberships.status, 'approved'),
        ),
      );
    for (const ca of collegeAdmins) {
      await createNotification(
        ca.userId,
        'role_request',
        'New Institutional Role Application',
        `${profile.fullName} applied for ${requestedRole.replace('_', ' ')} access at ${college.name}.`,
        '/college-admin/role-requests',
        { sendEmail: true },
      );
    }

    await logAudit({
      actorId: profile.id,
      actorEmail: profile.email,
      actorRole: profile.role,
      action: 'role_request.submitted',
      entityType: 'role_request',
      entityId: created.id,
      collegeId: targetCollegeId,
      details: { requestedRole },
    });

    res.status(201).json({ request: { ...created, collegeName: college.name } });
  } catch (err) {
    console.error('POST /api/role-requests failed:', err);
    res.status(500).json({ error: 'Failed to submit role request' });
  }
});

workspaceRouter.put('/api/me/settings', requireAuth, async (req: AuthRequest, res) => {
  try {
    const profile = req.profile!;
    const { emailNotifications, eventReminders, teamInviteAlerts, profileVisibility, showCollegePublicly } = req.body ?? {};
    const allowedVisibility = ['campus', 'connections', 'private'].includes(profileVisibility)
      ? profileVisibility
      : 'campus';

    const [updated] = await db
      .insert(userSettings)
      .values({
        userId: profile.id,
        emailNotifications: typeof emailNotifications === 'boolean' ? emailNotifications : true,
        eventReminders: typeof eventReminders === 'boolean' ? eventReminders : true,
        teamInviteAlerts: typeof teamInviteAlerts === 'boolean' ? teamInviteAlerts : true,
        profileVisibility: allowedVisibility,
        showCollegePublicly: typeof showCollegePublicly === 'boolean' ? showCollegePublicly : true,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: userSettings.userId,
        set: {
          emailNotifications: typeof emailNotifications === 'boolean' ? emailNotifications : true,
          eventReminders: typeof eventReminders === 'boolean' ? eventReminders : true,
          teamInviteAlerts: typeof teamInviteAlerts === 'boolean' ? teamInviteAlerts : true,
          profileVisibility: allowedVisibility,
          showCollegePublicly: typeof showCollegePublicly === 'boolean' ? showCollegePublicly : true,
          updatedAt: new Date(),
        },
      })
      .returning();

    res.json({ settings: updated });
  } catch (err) {
    console.error('PUT /api/me/settings failed:', err);
    res.status(500).json({ error: 'Failed to save settings' });
  }
});

// ==================== DASHBOARD SUMMARY ====================
workspaceRouter.get('/api/dashboard', requireAuth, async (req: AuthRequest, res) => {
  try {
    await ensureSystemTaxonomy();
    const userId = req.profile!.id;

    const [
      allEvents,
      myRegs,
      myMemberships,
      myBookmarks,
      myNotifs,
      allAnnouncements,
      allResources,
      pendingRequests,
      myCerts,
      myVolAssigns,
    ] = await Promise.all([
      db.select().from(events).orderBy(events.eventDate),
      db.select().from(eventRegistrations).where(eq(eventRegistrations.userId, userId)),
      db.select().from(projectMembers).where(eq(projectMembers.userId, userId)),
      db.select().from(bookmarks).where(eq(bookmarks.userId, userId)),
      db.select().from(notifications).where(eq(notifications.userId, userId)).orderBy(desc(notifications.createdAt)).limit(10),
      db.select().from(announcements).orderBy(desc(announcements.isPinned), desc(announcements.createdAt)).limit(4),
      db.select().from(studyResources).orderBy(desc(studyResources.createdAt)).limit(10),
      db
        .select()
        .from(collaborationRequests)
        .where(and(eq(collaborationRequests.receiverId, userId), eq(collaborationRequests.status, 'pending'))),
      db.select().from(certificates).where(eq(certificates.recipientUserId, userId)),
      db.select().from(volunteerAssignments).where(eq(volunteerAssignments.userId, userId)),
    ]);

    const memberProjectIds = myMemberships.map((m) => m.projectId);
    const myProjectsRows =
      memberProjectIds.length > 0
        ? await db
            .select()
            .from(projects)
            .where(or(eq(projects.ownerId, userId), inArray(projects.id, memberProjectIds)))
            .orderBy(desc(projects.updatedAt))
        : await db.select().from(projects).where(eq(projects.ownerId, userId)).orderBy(desc(projects.updatedAt));

    const projectIds = myProjectsRows.map((p) => p.id);
    const tasksRows =
      projectIds.length > 0
        ? await db.select().from(projectTasks).where(inArray(projectTasks.projectId, projectIds))
        : [];

    const projectsWithProgress = myProjectsRows.map((proj) => {
      const projTasks = tasksRows.filter((t) => t.projectId === proj.id);
      const completed = projTasks.filter((t) => t.status === 'Completed').length;
      const progress = projTasks.length > 0 ? Math.round((completed / projTasks.length) * 100) : 0;
      return { ...proj, taskCount: projTasks.length, completedTaskCount: completed, progress };
    });

    const activeRegs = myRegs.filter((r) => r.status !== 'cancelled' && r.status !== 'rejected');
    const regEventIds = new Set(activeRegs.map((r) => r.eventId));
    const registeredEvents = allEvents.filter((e) => regEventIds.has(e.id));
    const recommendedEvents = allEvents
      .filter((e) => !regEventIds.has(e.id) && ['Published', 'Registration Open'].includes(e.status))
      .slice(0, 3);
    const upcomingDeadlines = tasksRows
      .filter((t) => t.status !== 'Completed' && t.dueDate)
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
      .slice(0, 5);

    const showcaseRecommended = await db
      .select()
      .from(projects)
      .where(eq(projects.isPublishedToShowcase, true))
      .orderBy(desc(projects.createdAt))
      .limit(3);

    const savedResourceIds = new Set(myBookmarks.filter((b) => b.targetType === 'resource').map((b) => b.targetId));
    const savedResources = allResources.filter((r) => savedResourceIds.has(r.id));

    res.json({
      stats: {
        upcomingEventsCount: registeredEvents.length,
        totalEventsCount: allEvents.length,
        activeProjectsCount: projectsWithProgress.length,
        myTeamsCount: myProjectsRows.length,
        savedResourcesCount: myBookmarks.length,
        unreadNotificationsCount: myNotifs.filter((n) => !n.isRead).length,
        pendingRequestsCount: pendingRequests.length,
        certificatesCount: myCerts.filter((c) => c.status === 'valid').length,
        volunteerAssignmentsCount: myVolAssigns.length,
      },
      registeredEvents,
      recommendedEvents,
      activeProjects: projectsWithProgress.slice(0, 4),
      upcomingDeadlines,
      recentNotifications: myNotifs.slice(0, 5),
      announcements: allAnnouncements,
      savedResources,
      recommendedProjects: showcaseRecommended,
    });
  } catch (err) {
    console.error('GET /api/dashboard failed:', err);
    res.status(500).json({ error: 'Failed to load dashboard' });
  }
});

// ==================== IDEAFORGE AI & GENERATED IDEAS ====================
workspaceRouter.post(
  '/api/ai/generate-project',
  requireAuth,
  rateLimit(10, 60 * 1000, 'ideaforge'),
  async (req: AuthRequest, res) => {
    try {
      const { idea, category, difficulty, duration, preferredTech, projectType } = req.body ?? {};
      if (!idea || typeof idea !== 'string' || idea.trim().length < 5) {
        res.status(400).json({ error: 'Please describe your project idea (at least 5 characters).' });
        return;
      }

      const plan = await generateProjectBlueprint({
        idea: idea.trim().slice(0, 1200),
        category: String(category || 'Artificial Intelligence'),
        difficulty: String(difficulty || 'Intermediate'),
        duration: String(duration || '1 Month'),
        preferredTech: typeof preferredTech === 'string' ? preferredTech.slice(0, 200) : '',
        projectType: typeof projectType === 'string' ? projectType.slice(0, 80) : 'Web App',
      });

      const [savedIdea] = await db
        .insert(generatedIdeas)
        .values({
          userId: req.profile!.id,
          promptInput: idea.trim().slice(0, 1200),
          category: String(category || 'Artificial Intelligence'),
          difficulty: String(difficulty || 'Intermediate'),
          duration: String(duration || '1 Month'),
          preferredTech: typeof preferredTech === 'string' ? preferredTech.slice(0, 200) : '',
          planJson: plan,
        })
        .returning();

      res.json({ plan, savedIdea });
    } catch (err) {
      if (err instanceof GeminiConfigError) {
        res.status(503).json({ error: err.message, code: err.code });
        return;
      }
      console.error('POST /api/ai/generate-project failed:', err);
      const msg = err instanceof Error ? err.message : 'Failed to generate project blueprint with Gemini AI';
      res.status(500).json({ error: msg });
    }
  },
);

workspaceRouter.get('/api/ideas', requireAuth, async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(generatedIdeas)
      .where(eq(generatedIdeas.userId, req.profile!.id))
      .orderBy(desc(generatedIdeas.createdAt));
    res.json({ ideas: rows });
  } catch (err) {
    console.error('GET /api/ideas failed:', err);
    res.status(500).json({ error: 'Failed to load saved ideas' });
  }
});

workspaceRouter.put('/api/ideas/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params['id']);
    const existingRows = await db.select().from(generatedIdeas).where(eq(generatedIdeas.id, id)).limit(1);
    const existing = existingRows[0];
    if (!existing || existing.userId !== req.profile!.id) {
      res.status(404).json({ error: 'Saved idea not found' });
      return;
    }
    const { planJson } = req.body ?? {};
    if (!planJson || typeof planJson !== 'object') {
      res.status(400).json({ error: 'Invalid plan payload' });
      return;
    }
    const [updated] = await db
      .update(generatedIdeas)
      .set({ planJson, updatedAt: new Date() })
      .where(eq(generatedIdeas.id, id))
      .returning();
    res.json({ idea: updated });
  } catch (err) {
    console.error('PUT /api/ideas/:id failed:', err);
    res.status(500).json({ error: 'Failed to update saved idea' });
  }
});

workspaceRouter.delete('/api/ideas/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params['id']);
    await db
      .delete(generatedIdeas)
      .where(and(eq(generatedIdeas.id, id), eq(generatedIdeas.userId, req.profile!.id)));
    res.json({ deleted: true });
  } catch (err) {
    console.error('DELETE /api/ideas/:id failed:', err);
    res.status(500).json({ error: 'Failed to delete saved idea' });
  }
});

// ==================== PROJECTS & TASKS ====================
workspaceRouter.get('/api/projects/mine', requireAuth, async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const memberships = await db.select().from(projectMembers).where(eq(projectMembers.userId, userId));
    const memberProjectIds = memberships.map((m) => m.projectId);

    const rows =
      memberProjectIds.length > 0
        ? await db
            .select()
            .from(projects)
            .where(or(eq(projects.ownerId, userId), inArray(projects.id, memberProjectIds)))
            .orderBy(desc(projects.updatedAt))
        : await db.select().from(projects).where(eq(projects.ownerId, userId)).orderBy(desc(projects.updatedAt));

    const projectIds = rows.map((p) => p.id);
    const [allTasks, allMembers, allProfiles] = await Promise.all([
      projectIds.length > 0 ? db.select().from(projectTasks).where(inArray(projectTasks.projectId, projectIds)) : [],
      projectIds.length > 0 ? db.select().from(projectMembers).where(inArray(projectMembers.projectId, projectIds)) : [],
      db.select().from(profiles),
    ]);

    const profileMap = new Map(allProfiles.map((p) => [p.id, toSafePublicProfile(p)]));

    const enriched = rows.map((proj) => {
      const tasks = allTasks.filter((t) => t.projectId === proj.id);
      const members = allMembers
        .filter((m) => m.projectId === proj.id)
        .map((m) => ({ ...m, profile: profileMap.get(m.userId) }));
      const completed = tasks.filter((t) => t.status === 'Completed').length;
      const progress = tasks.length > 0 ? Math.round((completed / tasks.length) * 100) : 0;
      return { ...proj, tasks, members, progress };
    });

    res.json({ projects: enriched });
  } catch (err) {
    console.error('GET /api/projects/mine failed:', err);
    res.status(500).json({ error: 'Failed to load your projects' });
  }
});

workspaceRouter.post('/api/projects', requireAuth, async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const body = req.body ?? {};
    const title = typeof body.title === 'string' ? body.title.trim().slice(0, 160) : '';
    if (!title) {
      res.status(400).json({ error: 'Project title is required.' });
      return;
    }

    const [created] = await db
      .insert(projects)
      .values({
        ownerId: userId,
        collegeId: req.profile!.collegeId ?? null,
        title,
        overview: String(body.overview || '').slice(0, 2000),
        problemStatement: String(body.problemStatement || '').slice(0, 2000),
        proposedSolution: String(body.proposedSolution || '').slice(0, 2000),
        targetAudience: String(body.targetAudience || '').slice(0, 500),
        mainFeatures: Array.isArray(body.mainFeatures) ? body.mainFeatures.map(String) : [],
        uniqueSellingPoints: Array.isArray(body.uniqueSellingPoints) ? body.uniqueSellingPoints.map(String) : [],
        techStack: Array.isArray(body.techStack) ? body.techStack.map(String) : [],
        requiredSkills: Array.isArray(body.requiredSkills) ? body.requiredSkills.map(String) : [],
        roadmap: Array.isArray(body.roadmap) ? body.roadmap : [],
        moduleBreakdown: Array.isArray(body.moduleBreakdown) ? body.moduleBreakdown : [],
        databaseStructure: Array.isArray(body.databaseStructure) ? body.databaseStructure : [],
        possibleChallenges: Array.isArray(body.possibleChallenges) ? body.possibleChallenges.map(String) : [],
        futureEnhancements: Array.isArray(body.futureEnhancements) ? body.futureEnhancements.map(String) : [],
        category: String(body.category || 'Web Development'),
        difficulty: String(body.difficulty || 'Intermediate'),
        duration: String(body.duration || '1 Month'),
        status: ['Ideation', 'In Progress', 'Completed'].includes(body.status) ? body.status : 'In Progress',
        isAiGenerated: Boolean(body.isAiGenerated),
        isPublishedToShowcase: Boolean(body.isPublishedToShowcase),
        coverImageUrl: sanitizeAssetOrHttpUrl(body.coverImageUrl),
        demoUrl: sanitizeHttpUrl(body.demoUrl),
        githubUrl: sanitizeHttpUrl(body.githubUrl),
        teamSizeTarget: Math.max(1, Math.min(12, Number(body.teamSizeTarget) || 4)),
        collaborationNotes: String(body.collaborationNotes || '').slice(0, 600),
      })
      .returning();

    await db.insert(projectMembers).values({ projectId: created.id, userId, role: 'Owner' }).onConflictDoNothing();

    if (Number(body.ideaId) > 0) {
      await db
        .update(generatedIdeas)
        .set({ convertedProjectId: created.id, updatedAt: new Date() })
        .where(and(eq(generatedIdeas.id, Number(body.ideaId)), eq(generatedIdeas.userId, userId)));
    }

    if (Array.isArray(body.roadmap) && body.roadmap.length > 0) {
      const initialTasks = body.roadmap
        .slice(0, 4)
        .map((phase: { phase?: string; deliverables?: string[] }, idx: number) => ({
          projectId: created.id,
          title: String(phase.phase || `Milestone ${idx + 1}`).slice(0, 140),
          description: Array.isArray(phase.deliverables) ? phase.deliverables.join(' · ') : '',
          assigneeId: userId,
          assigneeName: req.profile!.fullName,
          dueDate: '',
          status: idx === 0 ? 'In Progress' : 'To Do',
        }));
      if (initialTasks.length > 0) {
        await db.insert(projectTasks).values(initialTasks);
      }
    }

    await createNotification(
      userId,
      'project',
      'Project Saved to Workspace',
      `${created.title} has been added to My Projects.`,
      '/projects',
    );

    res.status(201).json({ project: created });
  } catch (err) {
    console.error('POST /api/projects failed:', err);
    res.status(500).json({ error: 'Failed to create project' });
  }
});

workspaceRouter.put('/api/projects/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const projectId = Number(req.params['id']);
    const profile = req.profile!;
    const existingRows = await db.select().from(projects).where(eq(projects.id, projectId)).limit(1);
    const existing = existingRows[0];
    if (!existing) {
      res.status(404).json({ error: 'Project not found' });
      return;
    }
    if (existing.ownerId !== profile.id && normalizeRole(profile.role) !== 'platform_admin') {
      res.status(403).json({ error: 'Only the project owner or Platform Admin can edit this project' });
      return;
    }

    const body = req.body ?? {};
    const [updated] = await db
      .update(projects)
      .set({
        title: typeof body.title === 'string' && body.title.trim() ? body.title.trim().slice(0, 160) : existing.title,
        overview: typeof body.overview === 'string' ? body.overview.slice(0, 2000) : existing.overview,
        problemStatement:
          typeof body.problemStatement === 'string' ? body.problemStatement.slice(0, 2000) : existing.problemStatement,
        proposedSolution:
          typeof body.proposedSolution === 'string' ? body.proposedSolution.slice(0, 2000) : existing.proposedSolution,
        category: typeof body.category === 'string' ? body.category : existing.category,
        difficulty: typeof body.difficulty === 'string' ? body.difficulty : existing.difficulty,
        duration: typeof body.duration === 'string' ? body.duration : existing.duration,
        status: ['Ideation', 'In Progress', 'Completed'].includes(body.status) ? body.status : existing.status,
        techStack: Array.isArray(body.techStack) ? body.techStack.map(String) : existing.techStack,
        requiredSkills: Array.isArray(body.requiredSkills) ? body.requiredSkills.map(String) : existing.requiredSkills,
        isPublishedToShowcase:
          typeof body.isPublishedToShowcase === 'boolean' ? body.isPublishedToShowcase : existing.isPublishedToShowcase,
        coverImageUrl:
          typeof body.coverImageUrl === 'string'
            ? sanitizeAssetOrHttpUrl(body.coverImageUrl)
            : existing.coverImageUrl,
        demoUrl: typeof body.demoUrl === 'string' ? sanitizeHttpUrl(body.demoUrl) : existing.demoUrl,
        githubUrl: typeof body.githubUrl === 'string' ? sanitizeHttpUrl(body.githubUrl) : existing.githubUrl,
        teamSizeTarget:
          body.teamSizeTarget !== undefined ? Math.max(1, Math.min(12, Number(body.teamSizeTarget) || 4)) : existing.teamSizeTarget,
        collaborationNotes:
          typeof body.collaborationNotes === 'string' ? body.collaborationNotes.slice(0, 600) : existing.collaborationNotes,
        updatedAt: new Date(),
      })
      .where(eq(projects.id, projectId))
      .returning();

    res.json({ project: updated });
  } catch (err) {
    console.error('PUT /api/projects/:id failed:', err);
    res.status(500).json({ error: 'Failed to update project' });
  }
});

workspaceRouter.delete('/api/projects/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const projectId = Number(req.params['id']);
    const profile = req.profile!;
    const existingRows = await db.select().from(projects).where(eq(projects.id, projectId)).limit(1);
    const existing = existingRows[0];
    if (!existing) {
      res.status(404).json({ error: 'Project not found' });
      return;
    }
    if (existing.ownerId !== profile.id && normalizeRole(profile.role) !== 'platform_admin') {
      res.status(403).json({ error: 'Only the project owner or Platform Admin can delete this project' });
      return;
    }
    await db.delete(projects).where(eq(projects.id, projectId));
    res.json({ deleted: true });
  } catch (err) {
    console.error('DELETE /api/projects/:id failed:', err);
    res.status(500).json({ error: 'Failed to delete project' });
  }
});

workspaceRouter.delete('/api/projects/:id/members/:memberUserId', requireAuth, async (req: AuthRequest, res) => {
  try {
    const projectId = Number(req.params['id']);
    const targetUserId = Number(req.params['memberUserId']);
    const profile = req.profile!;
    const projRows = await db.select().from(projects).where(eq(projects.id, projectId)).limit(1);
    const proj = projRows[0];
    if (!proj) {
      res.status(404).json({ error: 'Project not found' });
      return;
    }
    if (proj.ownerId === targetUserId) {
      res.status(400).json({ error: 'Project owner cannot be removed from their own team.' });
      return;
    }
    if (proj.ownerId !== profile.id && profile.id !== targetUserId && normalizeRole(profile.role) !== 'platform_admin') {
      res.status(403).json({ error: 'Not authorized to remove this team member.' });
      return;
    }
    await db
      .delete(projectMembers)
      .where(and(eq(projectMembers.projectId, projectId), eq(projectMembers.userId, targetUserId)));
    res.json({ removed: true });
  } catch (err) {
    console.error('DELETE /api/projects/:id/members/:memberUserId failed:', err);
    res.status(500).json({ error: 'Failed to update team members' });
  }
});

// Tasks
workspaceRouter.post('/api/projects/:id/tasks', requireAuth, async (req: AuthRequest, res) => {
  try {
    const projectId = Number(req.params['id']);
    const profile = req.profile!;
    const projRows = await db.select().from(projects).where(eq(projects.id, projectId)).limit(1);
    const proj = projRows[0];
    if (!proj) {
      res.status(404).json({ error: 'Project not found' });
      return;
    }
    const memberRows = await db
      .select()
      .from(projectMembers)
      .where(and(eq(projectMembers.projectId, projectId), eq(projectMembers.userId, profile.id)));
    if (proj.ownerId !== profile.id && memberRows.length === 0 && normalizeRole(profile.role) !== 'platform_admin') {
      res.status(403).json({ error: 'Only project members can add tasks' });
      return;
    }
    const { title, description, assigneeId, assigneeName, dueDate, status } = req.body ?? {};
    if (!title || typeof title !== 'string' || !title.trim()) {
      res.status(400).json({ error: 'Task title is required' });
      return;
    }
    const [task] = await db
      .insert(projectTasks)
      .values({
        projectId,
        title: title.trim().slice(0, 160),
        description: typeof description === 'string' ? description.trim().slice(0, 600) : '',
        assigneeId: Number.isInteger(Number(assigneeId)) && Number(assigneeId) > 0 ? Number(assigneeId) : profile.id,
        assigneeName: typeof assigneeName === 'string' && assigneeName.trim() ? assigneeName.trim() : profile.fullName,
        dueDate: typeof dueDate === 'string' ? dueDate.slice(0, 30) : '',
        status: ['To Do', 'In Progress', 'Under Review', 'Completed'].includes(status) ? status : 'To Do',
      })
      .returning();

    if (task.assigneeId && task.assigneeId !== profile.id) {
      await createNotification(
        task.assigneeId,
        'task',
        'New Task Assigned',
        `You were assigned "${task.title}" in ${proj.title}.`,
        '/projects',
      );
    }

    res.status(201).json({ task });
  } catch (err) {
    console.error('POST /api/projects/:id/tasks failed:', err);
    res.status(500).json({ error: 'Failed to create task' });
  }
});

workspaceRouter.put('/api/tasks/:taskId', requireAuth, async (req: AuthRequest, res) => {
  try {
    const taskId = Number(req.params['taskId']);
    const profile = req.profile!;
    const taskRows = await db.select().from(projectTasks).where(eq(projectTasks.id, taskId)).limit(1);
    const task = taskRows[0];
    if (!task) {
      res.status(404).json({ error: 'Task not found' });
      return;
    }
    const projRows = await db.select().from(projects).where(eq(projects.id, task.projectId)).limit(1);
    const proj = projRows[0];
    const memberRows = await db
      .select()
      .from(projectMembers)
      .where(and(eq(projectMembers.projectId, task.projectId), eq(projectMembers.userId, profile.id)));

    if (proj?.ownerId !== profile.id && memberRows.length === 0 && normalizeRole(profile.role) !== 'platform_admin') {
      res.status(403).json({ error: 'Not authorized to update this task' });
      return;
    }

    const { title, description, status, dueDate, assigneeId, assigneeName } = req.body ?? {};
    const [updated] = await db
      .update(projectTasks)
      .set({
        title: typeof title === 'string' && title.trim() ? title.trim().slice(0, 160) : task.title,
        description: typeof description === 'string' ? description.slice(0, 600) : task.description,
        status: ['To Do', 'In Progress', 'Under Review', 'Completed'].includes(status) ? status : task.status,
        dueDate: typeof dueDate === 'string' ? dueDate.slice(0, 30) : task.dueDate,
        assigneeId: assigneeId !== undefined ? Number(assigneeId) || null : task.assigneeId,
        assigneeName: typeof assigneeName === 'string' ? assigneeName : task.assigneeName,
        updatedAt: new Date(),
      })
      .where(eq(projectTasks.id, taskId))
      .returning();

    res.json({ task: updated });
  } catch (err) {
    console.error('PUT /api/tasks/:taskId failed:', err);
    res.status(500).json({ error: 'Failed to update task' });
  }
});

workspaceRouter.delete('/api/tasks/:taskId', requireAuth, async (req: AuthRequest, res) => {
  try {
    const taskId = Number(req.params['taskId']);
    const profile = req.profile!;
    const taskRows = await db.select().from(projectTasks).where(eq(projectTasks.id, taskId)).limit(1);
    const task = taskRows[0];
    if (!task) {
      res.status(404).json({ error: 'Task not found' });
      return;
    }
    const projRows = await db.select().from(projects).where(eq(projects.id, task.projectId)).limit(1);
    if (projRows[0]?.ownerId !== profile.id && normalizeRole(profile.role) !== 'platform_admin') {
      res.status(403).json({ error: 'Only the project owner can delete tasks' });
      return;
    }
    await db.delete(projectTasks).where(eq(projectTasks.id, taskId));
    res.json({ deleted: true });
  } catch (err) {
    console.error('DELETE /api/tasks/:taskId failed:', err);
    res.status(500).json({ error: 'Failed to delete task' });
  }
});

// ==================== TEAMUP ====================
workspaceRouter.get('/api/teamup/students', requireAuth, async (req: AuthRequest, res) => {
  try {
    const search = String(req.query['search'] || '').trim().toLowerCase();
    const skill = String(req.query['skill'] || '').trim().toLowerCase();
    const department = String(req.query['department'] || '').trim().toLowerCase();
    const interest = String(req.query['interest'] || '').trim().toLowerCase();

    const [allProfiles, allSettings, allProjects] = await Promise.all([
      db.select().from(profiles),
      db.select().from(userSettings),
      db.select().from(projects),
    ]);
    const settingsMap = new Map(allSettings.map((s) => [s.userId, s]));

    const visible = allProfiles
      .filter((p) => p.accountStatus === 'active')
      .filter((p) => {
        const s = settingsMap.get(p.id);
        return !s || s.profileVisibility !== 'private';
      })
      .map((p) => {
        const s = settingsMap.get(p.id);
        const safe = toSafePublicProfile(p);
        if (s && !s.showCollegePublicly) safe.collegeName = '';
        const userProjects = allProjects
          .filter((pr) => pr.ownerId === p.id)
          .map((pr) => ({ id: pr.id, title: pr.title, category: pr.category }));
        return { ...safe, projects: userProjects };
      })
      .filter((p) => {
        if (search) {
          const hay = `${p.fullName} ${p.department} ${p.bio} ${p.skills.join(' ')}`.toLowerCase();
          if (!hay.includes(search)) return false;
        }
        if (skill && !p.skills.some((sk) => sk.toLowerCase().includes(skill))) return false;
        if (department && department !== 'all' && !p.department.toLowerCase().includes(department)) return false;
        if (interest && interest !== 'all' && !p.interests.some((it) => it.toLowerCase().includes(interest))) return false;
        return true;
      });

    res.json({ students: visible });
  } catch (err) {
    console.error('GET /api/teamup/students failed:', err);
    res.status(500).json({ error: 'Failed to load student directory' });
  }
});

workspaceRouter.get('/api/teamup/teams', requireAuth, async (req: AuthRequest, res) => {
  try {
    const category = String(req.query['category'] || 'All').trim();
    const search = String(req.query['search'] || '').trim().toLowerCase();

    const [allProjects, allMembers, allProfiles] = await Promise.all([
      db.select().from(projects).orderBy(desc(projects.createdAt)),
      db.select().from(projectMembers),
      db.select().from(profiles),
    ]);
    const profileMap = new Map(allProfiles.map((p) => [p.id, toSafePublicProfile(p)]));

    const openTeams = allProjects
      .filter((p) => p.status !== 'Completed')
      .filter((p) => (category === 'All' ? true : p.category === category))
      .filter((p) => {
        if (!search) return true;
        return `${p.title} ${p.overview} ${p.requiredSkills.join(' ')}`.toLowerCase().includes(search);
      })
      .map((p) => {
        const members = allMembers
          .filter((m) => m.projectId === p.id)
          .map((m) => ({ ...m, profile: profileMap.get(m.userId) }));
        return {
          ...p,
          owner: profileMap.get(p.ownerId),
          members,
          isMember: members.some((m) => m.userId === req.profile!.id),
        };
      });

    res.json({ teams: openTeams });
  } catch (err) {
    console.error('GET /api/teamup/teams failed:', err);
    res.status(500).json({ error: 'Failed to load teams' });
  }
});

workspaceRouter.post('/api/teamup/teams', requireAuth, async (req: AuthRequest, res) => {
  try {
    const { projectId, name, description, openRoles, maxSize } = req.body ?? {};
    if (!name || typeof name !== 'string') {
      res.status(400).json({ error: 'Team name is required' });
      return;
    }
    const [created] = await db
      .insert(teams)
      .values({
        projectId: Number(projectId) > 0 ? Number(projectId) : null,
        name: name.trim().slice(0, 120),
        description: String(description || '').slice(0, 600),
        openRoles: Array.isArray(openRoles) ? openRoles.map(String) : [],
        maxSize: Math.max(2, Math.min(12, Number(maxSize) || 4)),
        createdBy: req.profile!.id,
      })
      .returning();

    await db.insert(teamMembers).values({ teamId: created.id, userId: req.profile!.id, role: 'Lead' }).onConflictDoNothing();
    res.status(201).json({ team: created });
  } catch (err) {
    console.error('POST /api/teamup/teams failed:', err);
    res.status(500).json({ error: 'Failed to create team' });
  }
});

workspaceRouter.get('/api/teamup/requests', requireAuth, async (req: AuthRequest, res) => {
  try {
    const userId = req.profile!.id;
    const [reqs, allProfiles] = await Promise.all([
      db
        .select()
        .from(collaborationRequests)
        .where(or(eq(collaborationRequests.senderId, userId), eq(collaborationRequests.receiverId, userId)))
        .orderBy(desc(collaborationRequests.createdAt)),
      db.select().from(profiles),
    ]);
    const profileMap = new Map(allProfiles.map((p) => [p.id, toSafePublicProfile(p)]));

    res.json({
      incoming: reqs
        .filter((r) => r.receiverId === userId)
        .map((r) => ({ ...r, sender: profileMap.get(r.senderId), receiver: profileMap.get(r.receiverId) })),
      outgoing: reqs
        .filter((r) => r.senderId === userId)
        .map((r) => ({ ...r, sender: profileMap.get(r.senderId), receiver: profileMap.get(r.receiverId) })),
    });
  } catch (err) {
    console.error('GET /api/teamup/requests failed:', err);
    res.status(500).json({ error: 'Failed to load collaboration requests' });
  }
});

workspaceRouter.post('/api/teamup/requests', requireAuth, async (req: AuthRequest, res) => {
  try {
    const sender = req.profile!;
    const { receiverId, projectId, requestType, projectTitle, message } = req.body ?? {};
    const targetId = Number(receiverId);
    if (!Number.isInteger(targetId) || targetId <= 0 || targetId === sender.id) {
      res.status(400).json({ error: 'Please select another student to collaborate with.' });
      return;
    }

    const existingPending = await db
      .select()
      .from(collaborationRequests)
      .where(
        and(
          eq(collaborationRequests.senderId, sender.id),
          eq(collaborationRequests.receiverId, targetId),
          eq(collaborationRequests.status, 'pending'),
        ),
      );
    if (existingPending.length > 0) {
      res.status(409).json({ error: 'A pending collaboration request already exists for this student.' });
      return;
    }

    const type = requestType === 'join_request' ? 'join_request' : 'invite';
    const [created] = await db
      .insert(collaborationRequests)
      .values({
        senderId: sender.id,
        receiverId: targetId,
        projectId: Number(projectId) > 0 ? Number(projectId) : null,
        requestType: type,
        projectTitle: String(projectTitle || 'Campus Collaboration').slice(0, 140),
        message: String(message || '').slice(0, 500),
        status: 'pending',
      })
      .returning();

    await createNotification(
      targetId,
      type === 'invite' ? 'team_invite' : 'collab_request',
      type === 'invite' ? 'New Team Invitation' : 'New Team Join Request',
      `${sender.fullName} sent a ${type === 'invite' ? 'team invitation' : 'join request'} for "${created.projectTitle}".`,
      '/teamup',
      { sendEmail: true },
    );

    res.status(201).json({ request: created });
  } catch (err) {
    console.error('POST /api/teamup/requests failed:', err);
    res.status(500).json({ error: 'Failed to send collaboration request' });
  }
});

workspaceRouter.patch('/api/teamup/requests/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const reqId = Number(req.params['id']);
    const profile = req.profile!;
    const { status } = req.body ?? {};
    if (!['accepted', 'rejected'].includes(status)) {
      res.status(400).json({ error: 'Invalid status' });
      return;
    }
    const rows = await db.select().from(collaborationRequests).where(eq(collaborationRequests.id, reqId)).limit(1);
    const collab = rows[0];
    if (!collab) {
      res.status(404).json({ error: 'Request not found' });
      return;
    }
    if (collab.receiverId !== profile.id) {
      res.status(403).json({ error: 'Only the recipient can respond to this request' });
      return;
    }

    const [updated] = await db
      .update(collaborationRequests)
      .set({ status, updatedAt: new Date() })
      .where(eq(collaborationRequests.id, reqId))
      .returning();

    if (status === 'accepted' && collab.projectId) {
      const memberToAdd = collab.requestType === 'join_request' ? collab.senderId : collab.receiverId;
      await db
        .insert(projectMembers)
        .values({ projectId: collab.projectId, userId: memberToAdd, role: 'Collaborator' })
        .onConflictDoNothing();
    }

    await createNotification(
      collab.senderId,
      'collab_request',
      `Collaboration Request ${status === 'accepted' ? 'Accepted' : 'Declined'}`,
      `${profile.fullName} ${status} your request for "${collab.projectTitle}".`,
      '/teamup',
    );

    res.json({ request: updated });
  } catch (err) {
    console.error('PATCH /api/teamup/requests/:id failed:', err);
    res.status(500).json({ error: 'Failed to update request' });
  }
});

// ==================== SHOWCASE ====================
workspaceRouter.get('/api/showcase', optionalAuth, async (req: AuthRequest, res) => {
  try {
    const category = String(req.query['category'] || 'All').trim();
    const search = String(req.query['search'] || '').trim().toLowerCase();
    const sort = String(req.query['sort'] || 'trending').trim();

    const [rows, allLikes, allMembers, allProfiles] = await Promise.all([
      db.select().from(projects).where(eq(projects.isPublishedToShowcase, true)).orderBy(desc(projects.createdAt)),
      db.select().from(projectLikes),
      db.select().from(projectMembers),
      db.select().from(profiles),
    ]);

    const profileMap = new Map(allProfiles.map((p) => [p.id, toSafePublicProfile(p)]));
    const userId = req.profile?.id;
    const userBookmarks = userId
      ? await db.select().from(bookmarks).where(and(eq(bookmarks.userId, userId), eq(bookmarks.targetType, 'project')))
      : [];
    const bookmarkedIds = new Set(userBookmarks.map((b) => b.targetId));

    const enriched = rows
      .filter((p) => (category === 'All' ? true : p.category === category))
      .filter((p) => {
        if (!search) return true;
        return `${p.title} ${p.overview} ${p.techStack.join(' ')}`.toLowerCase().includes(search);
      })
      .map((p) => {
        const likes = allLikes.filter((l) => l.projectId === p.id);
        const members = allMembers.filter((m) => m.projectId === p.id);
        return {
          ...p,
          creator: profileMap.get(p.ownerId),
          teamMemberNames: members.map((m) => profileMap.get(m.userId)?.fullName).filter(Boolean),
          likesCount: likes.length,
          isLiked: userId ? likes.some((l) => l.userId === userId) : false,
          isBookmarked: bookmarkedIds.has(p.id),
        };
      });

    if (sort === 'trending') enriched.sort((a, b) => b.likesCount - a.likesCount);
    res.json({ projects: enriched });
  } catch (err) {
    console.error('GET /api/showcase failed:', err);
    res.status(500).json({ error: 'Failed to load project showcase' });
  }
});

workspaceRouter.post('/api/showcase/:id/like', requireAuth, async (req: AuthRequest, res) => {
  try {
    const projectId = Number(req.params['id']);
    const userId = req.profile!.id;
    const existing = await db
      .select()
      .from(projectLikes)
      .where(and(eq(projectLikes.projectId, projectId), eq(projectLikes.userId, userId)))
      .limit(1);

    let liked = false;
    if (existing.length > 0) {
      await db.delete(projectLikes).where(and(eq(projectLikes.projectId, projectId), eq(projectLikes.userId, userId)));
    } else {
      await db.insert(projectLikes).values({ projectId, userId });
      liked = true;
    }

    const allLikes = await db.select().from(projectLikes).where(eq(projectLikes.projectId, projectId));
    res.json({ liked, likesCount: allLikes.length });
  } catch (err) {
    console.error('POST /api/showcase/:id/like failed:', err);
    res.status(500).json({ error: 'Failed to update project upvote' });
  }
});

// ==================== STUDYHUB & UPLOADS ====================
workspaceRouter.get('/api/resources', optionalAuth, async (req: AuthRequest, res) => {
  try {
    const category = String(req.query['category'] || 'All').trim();
    const search = String(req.query['search'] || '').trim();
    const semester = String(req.query['semester'] || 'All').trim();

    const conditions = [];
    if (category && category !== 'All') conditions.push(eq(studyResources.category, category));
    if (semester && semester !== 'All') conditions.push(eq(studyResources.semester, semester));
    if (search) {
      conditions.push(
        or(
          ilike(studyResources.title, `%${search}%`),
          ilike(studyResources.subject, `%${search}%`),
          ilike(studyResources.description, `%${search}%`),
        ),
      );
    }

    const [rows, allProfiles] = await Promise.all([
      conditions.length > 0
        ? db.select().from(studyResources).where(and(...conditions)).orderBy(desc(studyResources.createdAt))
        : db.select().from(studyResources).orderBy(desc(studyResources.createdAt)),
      db.select().from(profiles),
    ]);

    const profileMap = new Map(allProfiles.map((p) => [p.id, toSafePublicProfile(p)]));
    const userId = req.profile?.id;
    const userBookmarks = userId
      ? await db.select().from(bookmarks).where(and(eq(bookmarks.userId, userId), eq(bookmarks.targetType, 'resource')))
      : [];
    const bookmarkedIds = new Set(userBookmarks.map((b) => b.targetId));

    res.json({
      resources: rows.map((r) => ({
        ...r,
        uploaderName: profileMap.get(r.uploaderId)?.fullName || 'Campus Student',
        isBookmarked: bookmarkedIds.has(r.id),
      })),
    });
  } catch (err) {
    console.error('GET /api/resources failed:', err);
    res.status(500).json({ error: 'Failed to load study resources' });
  }
});

workspaceRouter.post('/api/resources', requireAuth, async (req: AuthRequest, res) => {
  try {
    const { title, category, subject, semester, description, fileId, fileName, fileSize, mimeType } = req.body ?? {};
    if (!title || !category || !subject || !fileId) {
      res.status(400).json({ error: 'Title, category, subject, and uploaded file are required.' });
      return;
    }

    const [created] = await db
      .insert(studyResources)
      .values({
        uploaderId: req.profile!.id,
        collegeId: req.profile!.collegeId ?? null,
        title: String(title).trim().slice(0, 160),
        category: String(category).trim(),
        subject: String(subject).trim().slice(0, 120),
        semester: String(semester || 'All Semesters').trim(),
        description: String(description || '').trim().slice(0, 1000),
        fileId: Number(fileId),
        fileName: String(fileName || 'resource.pdf').slice(0, 180),
        fileSize: Number(fileSize) || 0,
        mimeType: String(mimeType || 'application/pdf'),
      })
      .returning();

    res.status(201).json({ resource: created });
  } catch (err) {
    console.error('POST /api/resources failed:', err);
    res.status(500).json({ error: 'Failed to publish study resource' });
  }
});

workspaceRouter.get('/api/resources/:id/download', optionalAuth, async (req: AuthRequest, res) => {
  try {
    const resId = Number(req.params['id']);
    const rows = await db.select().from(studyResources).where(eq(studyResources.id, resId)).limit(1);
    const resource = rows[0];
    if (!resource || !resource.fileId) {
      res.status(404).json({ error: 'Resource file not found' });
      return;
    }
    const fileRows = await db.select().from(uploadedFiles).where(eq(uploadedFiles.id, resource.fileId)).limit(1);
    const file = fileRows[0];
    if (!file) {
      res.status(404).json({ error: 'Stored file missing' });
      return;
    }

    await db
      .update(studyResources)
      .set({ downloadCount: sql`${studyResources.downloadCount} + 1` })
      .where(eq(studyResources.id, resId));

    const buffer = Buffer.from(file.dataBase64, 'base64');
    res.setHeader('Content-Type', file.mimeType);
    res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(file.originalName)}"`);
    res.send(buffer);
  } catch (err) {
    console.error('GET /api/resources/:id/download failed:', err);
    res.status(500).json({ error: 'Failed to download resource' });
  }
});

workspaceRouter.delete('/api/resources/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const resId = Number(req.params['id']);
    const rows = await db.select().from(studyResources).where(eq(studyResources.id, resId)).limit(1);
    const existing = rows[0];
    if (!existing) {
      res.status(404).json({ error: 'Resource not found' });
      return;
    }
    const role = normalizeRole(req.profile!.role);
    if (existing.uploaderId !== req.profile!.id && role !== 'platform_admin') {
      res.status(403).json({ error: 'Only the uploader or a platform admin can remove this resource' });
      return;
    }
    await db.delete(studyResources).where(eq(studyResources.id, resId));
    res.json({ ok: true });
  } catch (err) {
    console.error('DELETE /api/resources/:id failed:', err);
    res.status(500).json({ error: 'Failed to delete resource' });
  }
});

workspaceRouter.post('/api/uploads', requireAuth, upload.single('file'), async (req: AuthRequest, res) => {
  try {
    if (!req.file) {
      res.status(400).json({ error: 'No file attached.' });
      return;
    }
    const allowedMimes = [
      'application/pdf',
      'image/png',
      'image/jpeg',
      'image/webp',
      'text/plain',
      'text/markdown',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    ];
    if (!allowedMimes.includes(req.file.mimetype)) {
      res.status(400).json({ error: 'Unsupported file type. Upload PDF, PNG, JPG, WEBP, TXT, DOCX, or PPTX.' });
      return;
    }

    const visibility =
      req.body?.visibility === 'private_verification' ? 'private_verification' : 'public';

    const [saved] = await db
      .insert(uploadedFiles)
      .values({
        uploaderId: req.profile!.id,
        collegeId: req.profile!.collegeId ?? null,
        visibility,
        originalName: req.file.originalname.slice(0, 180),
        mimeType: req.file.mimetype,
        sizeBytes: req.file.size,
        dataBase64: req.file.buffer.toString('base64'),
        isPublic: visibility === 'public',
      })
      .returning();

    res.status(201).json({
      fileId: saved.id,
      fileName: saved.originalName,
      fileSize: saved.sizeBytes,
      mimeType: saved.mimeType,
      url: `/api/files/${saved.id}`,
    });
  } catch (err) {
    console.error('POST /api/uploads failed:', err);
    res.status(500).json({ error: 'File upload failed' });
  }
});

workspaceRouter.get('/api/files/:id', optionalAuth, async (req: AuthRequest, res) => {
  try {
    const fileId = Number(req.params['id']);
    const rows = await db.select().from(uploadedFiles).where(eq(uploadedFiles.id, fileId)).limit(1);
    const file = rows[0];
    if (!file) {
      res.status(404).json({ error: 'File not found' });
      return;
    }

    if (!file.isPublic || file.visibility === 'private_verification' || file.visibility === 'certificate') {
      const profile = req.profile;
      if (!profile) {
        res.status(401).json({ error: 'Authentication required to access this document' });
        return;
      }
      const role = normalizeRole(profile.role);
      const isAllowed =
        role === 'platform_admin' ||
        file.uploaderId === profile.id ||
        (await isCollegeAdminFor(profile, file.collegeId));
      if (!isAllowed) {
        res.status(403).json({ error: 'Forbidden: You do not have permission to access this file' });
        return;
      }
    }

    const buffer = Buffer.from(file.dataBase64, 'base64');
    res.setHeader('Content-Type', file.mimeType);
    res.setHeader('Cache-Control', file.isPublic ? 'public, max-age=3600' : 'private, no-store');
    res.send(buffer);
  } catch (err) {
    console.error('GET /api/files/:id failed:', err);
    res.status(500).json({ error: 'Failed to serve file' });
  }
});

// ==================== BOOKMARKS, NOTIFICATIONS & REPORTS ====================
workspaceRouter.get('/api/bookmarks', requireAuth, async (req: AuthRequest, res) => {
  try {
    const rows = await db.select().from(bookmarks).where(eq(bookmarks.userId, req.profile!.id));
    res.json({ bookmarks: rows });
  } catch (err) {
    console.error('GET /api/bookmarks failed:', err);
    res.status(500).json({ error: 'Failed to load bookmarks' });
  }
});

workspaceRouter.post('/api/bookmarks/toggle', requireAuth, async (req: AuthRequest, res) => {
  try {
    const { targetType, targetId } = req.body ?? {};
    if (!['event', 'announcement', 'project', 'resource'].includes(targetType) || !Number.isInteger(Number(targetId))) {
      res.status(400).json({ error: 'Invalid bookmark target' });
      return;
    }
    const userId = req.profile!.id;
    const tid = Number(targetId);

    const existing = await db
      .select()
      .from(bookmarks)
      .where(and(eq(bookmarks.userId, userId), eq(bookmarks.targetType, targetType), eq(bookmarks.targetId, tid)))
      .limit(1);

    if (existing.length > 0) {
      await db
        .delete(bookmarks)
        .where(and(eq(bookmarks.userId, userId), eq(bookmarks.targetType, targetType), eq(bookmarks.targetId, tid)));
      res.json({ bookmarked: false });
      return;
    }

    await db.insert(bookmarks).values({ userId, targetType, targetId: tid });
    res.json({ bookmarked: true });
  } catch (err) {
    console.error('POST /api/bookmarks/toggle failed:', err);
    res.status(500).json({ error: 'Failed to update bookmark' });
  }
});

workspaceRouter.get('/api/notifications', requireAuth, async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(notifications)
      .where(eq(notifications.userId, req.profile!.id))
      .orderBy(desc(notifications.createdAt));
    res.json({ notifications: rows, unreadCount: rows.filter((n) => !n.isRead).length });
  } catch (err) {
    console.error('GET /api/notifications failed:', err);
    res.status(500).json({ error: 'Failed to load notifications' });
  }
});

workspaceRouter.patch('/api/notifications/:id/read', requireAuth, async (req: AuthRequest, res) => {
  try {
    const notifId = Number(req.params['id']);
    await db
      .update(notifications)
      .set({ isRead: true })
      .where(and(eq(notifications.id, notifId), eq(notifications.userId, req.profile!.id)));
    res.json({ ok: true });
  } catch (err) {
    console.error('PATCH /api/notifications/:id/read failed:', err);
    res.status(500).json({ error: 'Failed to update notification' });
  }
});

workspaceRouter.post('/api/notifications/read-all', requireAuth, async (req: AuthRequest, res) => {
  try {
    await db.update(notifications).set({ isRead: true }).where(eq(notifications.userId, req.profile!.id));
    res.json({ ok: true });
  } catch (err) {
    console.error('POST /api/notifications/read-all failed:', err);
    res.status(500).json({ error: 'Failed to mark notifications read' });
  }
});

workspaceRouter.delete('/api/notifications/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const notifId = Number(req.params['id']);
    await db
      .delete(notifications)
      .where(and(eq(notifications.id, notifId), eq(notifications.userId, req.profile!.id)));
    res.json({ deleted: true });
  } catch (err) {
    console.error('DELETE /api/notifications/:id failed:', err);
    res.status(500).json({ error: 'Failed to delete notification' });
  }
});

workspaceRouter.post('/api/reports', requireAuth, async (req: AuthRequest, res) => {
  try {
    const { targetType, targetId, reason } = req.body ?? {};
    if (!['resource', 'project', 'event', 'club'].includes(targetType) || !Number.isInteger(Number(targetId)) || !String(reason || '').trim()) {
      res.status(400).json({ error: 'Please provide a valid report target and reason.' });
      return;
    }
    const [created] = await db
      .insert(reports)
      .values({
        reporterId: req.profile!.id,
        collegeId: req.profile!.collegeId ?? null,
        targetType,
        targetId: Number(targetId),
        reason: String(reason).trim().slice(0, 500),
      })
      .returning();
    res.status(201).json({ report: created });
  } catch (err) {
    console.error('POST /api/reports failed:', err);
    res.status(500).json({ error: 'Failed to submit report' });
  }
});
