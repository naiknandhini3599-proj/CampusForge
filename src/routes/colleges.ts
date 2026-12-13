import { Router } from 'express';
import { and, desc, eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  announcements,
  attendanceAuditLogs,
  auditLogs,
  clubActivityAttendance,
  clubFacultyAssignments,
  clubMembers,
  clubs,
  collegeMemberships,
  colleges,
  collegeVerificationRequests,
  DEFAULT_COLLEGE_APPROVAL_POLICY,
  DEFAULT_COLLEGE_CLUB_HIERARCHY_POLICY,
  eventApprovals,
  eventAttendance,
  eventProposals,
  eventRegistrations,
  events,
  facultyEventAssignments,
  organizerPermissions,
  profiles,
  reports,
  roleRequests,
  userRoles,
  volunteerAttendance,
  volunteerLeaders,
  volunteerTeamMembers,
  volunteerTeams,
} from '../db/schema.ts';
import {
  hasAuthorizedRole,
  normalizeRole,
  optionalAuth,
  requireAuth,
  requireRole,
  type AuthRequest,
} from '../middleware/auth.ts';
import { logAudit } from '../services/audit.ts';
import { createNotification } from '../services/notifications.ts';
import { isCollegeAdminFor, sanitizeAssetOrHttpUrl, sanitizeHttpUrl } from './helpers.ts';

export const collegesRouter = Router();

// Public list of verified colleges (Platform Admin can request includeAll=true)
collegesRouter.get('/api/colleges', optionalAuth, async (req: AuthRequest, res) => {
  try {
    const includeAll =
      req.query['includeAll'] === 'true' &&
      req.profile &&
      (await hasAuthorizedRole(req.profile, 'platform_admin'));
    const rows = includeAll
      ? await db.select().from(colleges).orderBy(desc(colleges.createdAt))
      : await db.select().from(colleges).where(eq(colleges.isVerified, true)).orderBy(colleges.name);

    const allMembers = await db.select().from(collegeMemberships);
    const allEvents = await db.select().from(events);
    const allClubs = await db.select().from(clubs);

    const enriched = rows.map((c) => ({
      ...c,
      memberCount: allMembers.filter((m) => m.collegeId === c.id && m.status === 'approved').length,
      eventsCount: allEvents.filter((e) => e.collegeId === c.id).length,
      clubsCount: allClubs.filter((cl) => cl.collegeId === c.id).length,
    }));

    res.json({ colleges: enriched });
  } catch (err) {
    console.error('GET /api/colleges failed:', err);
    res.status(500).json({ error: 'Failed to load colleges' });
  }
});

// Register a new college & submit verification request
collegesRouter.post('/api/colleges/register', requireAuth, async (req: AuthRequest, res) => {
  try {
    const profile = req.profile!;
    const {
      name,
      shortCode,
      domain,
      city,
      state,
      country,
      website,
      description,
      requesterRole,
      documentFileId,
      documentName,
      notes,
    } = req.body ?? {};

    if (!name || typeof name !== 'string' || name.trim().length < 3) {
      res.status(400).json({ error: 'College name must be at least 3 characters.' });
      return;
    }

    const cleanName = name.trim().slice(0, 180);
    const cleanDomain = typeof domain === 'string' ? domain.trim().toLowerCase().slice(0, 120) : '';

    const [college] = await db
      .insert(colleges)
      .values({
        name: cleanName,
        shortCode: typeof shortCode === 'string' ? shortCode.trim().toUpperCase().slice(0, 16) : '',
        domain: cleanDomain,
        city: typeof city === 'string' ? city.trim().slice(0, 100) : '',
        state: typeof state === 'string' ? state.trim().slice(0, 100) : '',
        country: typeof country === 'string' ? country.trim().slice(0, 100) : '',
        website: sanitizeHttpUrl(website),
        description: typeof description === 'string' ? description.trim().slice(0, 1200) : '',
        verificationStatus: 'pending_verification',
        isVerified: false,
        createdBy: profile.id,
      })
      .returning();

    const [verification] = await db
      .insert(collegeVerificationRequests)
      .values({
        collegeId: college.id,
        submittedBy: profile.id,
        requesterName: profile.fullName,
        requesterEmail: profile.email,
        requesterRole: requesterRole === 'college_organizer' ? 'college_organizer' : 'college_admin',
        officialDomain: cleanDomain,
        documentFileId: Number(documentFileId) > 0 ? Number(documentFileId) : null,
        documentName: typeof documentName === 'string' ? documentName.trim().slice(0, 160) : '',
        notes: typeof notes === 'string' ? notes.trim().slice(0, 1000) : '',
        status: 'pending_verification',
      })
      .returning();

    await db
      .insert(collegeMemberships)
      .values({
        collegeId: college.id,
        userId: profile.id,
        membershipRole: 'college_admin',
        status: 'pending',
        department: profile.department,
        verificationNote: 'College onboarding submitter awaiting platform verification',
      })
      .onConflictDoNothing();

    // Update user's profile college display reference without granting admin privileges yet
    await db
      .update(profiles)
      .set({
        collegeId: college.id,
        collegeName: cleanName,
        updatedAt: new Date(),
      })
      .where(eq(profiles.id, profile.id));

    const platformAdmins = await db.select().from(profiles).where(eq(profiles.role, 'platform_admin'));
    for (const admin of platformAdmins) {
      await createNotification(
        admin.id,
        'college_verification',
        'New College Verification Request',
        `${profile.fullName} submitted verification for ${cleanName}.`,
        '/admin',
        { sendEmail: true },
      );
    }

    await logAudit({
      actorId: profile.id,
      actorEmail: profile.email,
      actorRole: profile.role,
      action: 'college.register_submitted',
      entityType: 'college',
      entityId: college.id,
      collegeId: college.id,
      details: { name: cleanName, domain: cleanDomain },
    });

    res.status(201).json({ college, verification });
  } catch (err) {
    console.error('POST /api/colleges/register failed:', err);
    res.status(500).json({ error: 'Failed to register college for verification' });
  }
});

// Request membership in a verified college (Student / Organizer / Club Coordinator)
collegesRouter.post('/api/colleges/:id/request-membership', requireAuth, async (req: AuthRequest, res) => {
  try {
    const collegeId = Number(req.params['id']);
    const profile = req.profile!;
    const { requestedRole, department, verificationNote } = req.body ?? {};

    const collegeRows = await db.select().from(colleges).where(eq(colleges.id, collegeId)).limit(1);
    const college = collegeRows[0];
    if (!college) {
      res.status(404).json({ error: 'College not found' });
      return;
    }

    const safeRole = ['student', 'college_organizer', 'club_coordinator'].includes(requestedRole)
      ? requestedRole
      : 'student';

    // Student affiliation in a verified college can auto-approve unless college requires manual check; organizer/coordinator always require approval
    const autoApprove = safeRole === 'student' && college.isVerified;

    const [membership] = await db
      .insert(collegeMemberships)
      .values({
        collegeId,
        userId: profile.id,
        membershipRole: safeRole,
        status: autoApprove ? 'approved' : 'pending',
        department: typeof department === 'string' ? department.trim().slice(0, 120) : profile.department,
        verificationNote: typeof verificationNote === 'string' ? verificationNote.trim().slice(0, 400) : '',
        approvedAt: autoApprove ? new Date() : null,
      })
      .onConflictDoUpdate({
        target: [collegeMemberships.collegeId, collegeMemberships.userId],
        set: {
          membershipRole: safeRole,
          status: autoApprove ? 'approved' : 'pending',
          department: typeof department === 'string' ? department.trim().slice(0, 120) : profile.department,
          verificationNote: typeof verificationNote === 'string' ? verificationNote.trim().slice(0, 400) : '',
          updatedAt: new Date(),
        },
      })
      .returning();

    if (autoApprove) {
      await db
        .update(profiles)
        .set({
          collegeId: college.id,
          collegeName: college.name,
          department: membership.department || profile.department,
          updatedAt: new Date(),
        })
        .where(eq(profiles.id, profile.id));
    } else {
      const collegeAdmins = await db
        .select()
        .from(collegeMemberships)
        .where(and(eq(collegeMemberships.collegeId, collegeId), eq(collegeMemberships.membershipRole, 'college_admin')));
      for (const ca of collegeAdmins) {
        await createNotification(
          ca.userId,
          'role_request',
          'Organizer / Coordinator Request',
          `${profile.fullName} requested ${safeRole.replace('_', ' ')} access at ${college.name}.`,
          '/college-admin',
        );
      }
    }

    res.status(201).json({ membership });
  } catch (err) {
    console.error('POST /api/colleges/:id/request-membership failed:', err);
    res.status(500).json({ error: 'Failed to submit college membership request' });
  }
});

// Get single college profile + verification state + memberships for current user
collegesRouter.get('/api/colleges/my/status', requireAuth, async (req: AuthRequest, res) => {
  try {
    const profile = req.profile!;
    const [memberships, verifications] = await Promise.all([
      db.select().from(collegeMemberships).where(eq(collegeMemberships.userId, profile.id)),
      db.select().from(collegeVerificationRequests).where(eq(collegeVerificationRequests.submittedBy, profile.id)),
    ]);

    const collegeList = await db.select().from(colleges);
    const collegeMap = new Map(collegeList.map((c) => [c.id, c]));

    res.json({
      memberships: memberships.map((m) => ({ ...m, college: collegeMap.get(m.collegeId) || null })),
      verificationRequests: verifications.map((v) => ({ ...v, college: collegeMap.get(v.collegeId) || null })),
    });
  } catch (err) {
    console.error('GET /api/colleges/my/status failed:', err);
    res.status(500).json({ error: 'Failed to load college membership status' });
  }
});

// College Admin Dashboard Overview
collegesRouter.get(
  '/api/college-admin/overview',
  requireAuth,
  requireRole('college_admin', 'platform_admin'),
  async (req: AuthRequest, res) => {
    try {
      const profile = req.profile!;
      const requestedCollegeId = Number(req.query['collegeId']) || profile.collegeId;
      if (!requestedCollegeId) {
        res.json({
          college: null,
          memberships: [],
          students: [],
          faculty: [],
          roleRequests: [],
          facultyEventAssignments: [],
          permissions: [],
          events: [],
          clubs: [],
          reports: [],
          proposals: [],
          announcements: [],
          auditLogs: [],
        });
        return;
      }

      const allowed = await isCollegeAdminFor(profile, requestedCollegeId);
      if (!allowed) {
        res.status(403).json({ error: 'Forbidden: You are not an approved College Admin for this college.' });
        return;
      }

      const [
        collegeRows,
        memRows,
        permRows,
        eventRows,
        clubRows,
        reportRows,
        proposalRows,
        announcementRows,
        auditRows,
        allRegs,
        allAtt,
        allProfiles,
        roleRequestRows,
        facultyAssignmentRows,
        clubFacultyRows,
        volTeamRows,
        volLeaderRows,
        eventApprovalRows,
        allVolAtt,
        allClubAtt,
        attAuditRows,
      ] = await Promise.all([
        db.select().from(colleges).where(eq(colleges.id, requestedCollegeId)).limit(1),
        db
          .select()
          .from(collegeMemberships)
          .where(eq(collegeMemberships.collegeId, requestedCollegeId))
          .orderBy(desc(collegeMemberships.createdAt)),
        db.select().from(organizerPermissions).where(eq(organizerPermissions.collegeId, requestedCollegeId)),
        db.select().from(events).where(eq(events.collegeId, requestedCollegeId)).orderBy(desc(events.createdAt)),
        db.select().from(clubs).where(eq(clubs.collegeId, requestedCollegeId)).orderBy(clubs.name),
        db.select().from(reports).where(eq(reports.collegeId, requestedCollegeId)).orderBy(desc(reports.createdAt)),
        db
          .select()
          .from(eventProposals)
          .where(eq(eventProposals.collegeId, requestedCollegeId))
          .orderBy(desc(eventProposals.createdAt)),
        db
          .select()
          .from(announcements)
          .where(eq(announcements.collegeId, requestedCollegeId))
          .orderBy(desc(announcements.createdAt)),
        db
          .select()
          .from(auditLogs)
          .where(eq(auditLogs.collegeId, requestedCollegeId))
          .orderBy(desc(auditLogs.createdAt))
          .limit(80),
        db.select().from(eventRegistrations),
        db.select().from(eventAttendance),
        db.select().from(profiles),
        db
          .select()
          .from(roleRequests)
          .where(eq(roleRequests.collegeId, requestedCollegeId))
          .orderBy(desc(roleRequests.createdAt)),
        db
          .select()
          .from(facultyEventAssignments)
          .where(eq(facultyEventAssignments.collegeId, requestedCollegeId)),
        db
          .select()
          .from(clubFacultyAssignments)
          .where(and(eq(clubFacultyAssignments.collegeId, requestedCollegeId), eq(clubFacultyAssignments.status, 'active'))),
        db.select().from(volunteerTeams).where(eq(volunteerTeams.collegeId, requestedCollegeId)),
        db.select().from(volunteerLeaders).where(eq(volunteerLeaders.collegeId, requestedCollegeId)),
        db
          .select()
          .from(eventApprovals)
          .where(eq(eventApprovals.collegeId, requestedCollegeId))
          .orderBy(desc(eventApprovals.createdAt)),
        db.select().from(volunteerAttendance),
        db.select().from(clubActivityAttendance),
        db
          .select()
          .from(attendanceAuditLogs)
          .where(eq(attendanceAuditLogs.collegeId, requestedCollegeId))
          .orderBy(desc(attendanceAuditLogs.createdAt))
          .limit(50),
      ]);

      const profileMap = new Map(allProfiles.map((p) => [p.id, p]));
      const permMap = new Map(permRows.map((pm) => [pm.userId, pm]));
      const clubMap = new Map(clubRows.map((c) => [c.id, c]));
      const collegeEventIds = new Set(eventRows.map((e) => e.id));
      const collegeClubIds = new Set(clubRows.map((c) => c.id));
      const teamMap = new Map(volTeamRows.map((t) => [t.id, t]));

      const collegeUsers = allProfiles.filter((p) => p.collegeId === requestedCollegeId);
      const facultyMemberIds = new Set(
        memRows.filter((m) => m.membershipRole === 'faculty' && m.status === 'approved').map((m) => m.userId),
      );
      const students = collegeUsers
        .filter((u) => u.role === 'student' || memRows.some((m) => m.userId === u.id && m.membershipRole === 'student'))
        .map((u) => ({
          id: u.id,
          fullName: u.fullName,
          email: u.email,
          department: u.department,
          course: u.course,
          academicYear: u.academicYear,
          studentIdNumber: u.studentIdNumber,
          accountStatus: u.accountStatus,
          createdAt: u.createdAt,
        }));
      const faculty = collegeUsers
        .filter((u) => u.role === 'faculty' || facultyMemberIds.has(u.id))
        .map((u) => ({
          id: u.id,
          fullName: u.fullName,
          email: u.email,
          department: u.department,
          accountStatus: u.accountStatus,
          createdAt: u.createdAt,
        }));

      res.json({
        college: collegeRows[0] || null,
        policies: {
          approvalPolicy: collegeRows[0]?.approvalPolicy ?? DEFAULT_COLLEGE_APPROVAL_POLICY,
          clubHierarchyPolicy: collegeRows[0]?.clubHierarchyPolicy ?? DEFAULT_COLLEGE_CLUB_HIERARCHY_POLICY,
        },
        students,
        faculty,
        roleRequests: roleRequestRows.map((rq) => ({
          ...rq,
          applicantName: profileMap.get(rq.userId)?.fullName || 'Applicant',
          applicantEmail: profileMap.get(rq.userId)?.email || '',
        })),
        facultyEventAssignments: facultyAssignmentRows.map((fa) => ({
          ...fa,
          facultyName: profileMap.get(fa.facultyId)?.fullName || 'Faculty',
        })),
        clubFacultyAssignments: clubFacultyRows.map((cfa) => ({
          ...cfa,
          facultyName: profileMap.get(cfa.facultyId)?.fullName || 'Faculty',
          clubName: clubMap.get(cfa.clubId)?.name || 'Club',
        })),
        volunteerTeams: volTeamRows,
        volunteerLeaders: volLeaderRows.map((vl) => ({
          ...vl,
          userName: profileMap.get(vl.userId)?.fullName || 'Volunteer',
          userEmail: profileMap.get(vl.userId)?.email || '',
          teamName: teamMap.get(vl.teamId)?.name || 'Team',
        })),
        eventApprovals: eventApprovalRows.map((ea) => ({
          ...ea,
          reviewerName: ea.reviewerId ? profileMap.get(ea.reviewerId)?.fullName || 'Reviewer' : 'Reviewer',
        })),
        attendanceSummary: {
          eventPresentCount: allAtt.filter((a) => collegeEventIds.has(a.eventId) && a.status === 'present').length,
          volunteerVerifiedCount: allVolAtt.filter(
            (va) => va.eventId && collegeEventIds.has(va.eventId) && (va.status === 'verified' || va.status === 'present'),
          ).length,
          clubActivityPresentCount: allClubAtt.filter(
            (ca) => collegeClubIds.has(ca.clubId) && ca.status === 'present',
          ).length,
          recentAuditLogs: attAuditRows.map((l) => ({
            ...l,
            targetUserName: l.targetUserId ? profileMap.get(l.targetUserId)?.fullName || 'Member' : 'Member',
            editorName: l.editedBy ? profileMap.get(l.editedBy)?.fullName || 'Staff' : 'Staff',
          })),
        },
        memberships: memRows.map((m) => {
          const u = profileMap.get(m.userId);
          return {
            ...m,
            userName: u?.fullName || 'User',
            userEmail: u?.email || '',
            userRole: u?.role || 'student',
            permissions: permMap.get(m.userId) || null,
          };
        }),
        permissions: permRows.map((pm) => ({
          ...pm,
          userName: profileMap.get(pm.userId)?.fullName || 'User',
          userEmail: profileMap.get(pm.userId)?.email || '',
        })),
        events: eventRows.map((ev) => ({
          ...ev,
          checkInSecret: undefined,
          creatorName: ev.organizerId
            ? profileMap.get(ev.organizerId)?.fullName || ev.organizer
            : ev.createdBy
              ? profileMap.get(ev.createdBy)?.fullName || ev.organizer
              : ev.organizer,
          clubName: ev.clubId ? clubMap.get(ev.clubId)?.name || '' : '',
          registrationCount: allRegs.filter(
            (r) => r.eventId === ev.id && ['registered', 'approved', 'pending_approval'].includes(r.status),
          ).length,
          attendanceCount: allAtt.filter((a) => a.eventId === ev.id && a.status === 'present').length,
        })),
        clubs: clubRows.map((c) => ({
          ...c,
          coordinatorName: c.coordinatorId ? profileMap.get(c.coordinatorId)?.fullName || c.presidentName : c.presidentName,
          facultyAdvisorName: c.facultyAdvisorId ? profileMap.get(c.facultyAdvisorId)?.fullName || '' : '',
        })),
        reports: reportRows,
        proposals: proposalRows.map((pr) => ({
          ...pr,
          proposerName: profileMap.get(pr.proposerId)?.fullName || 'Student',
          proposerEmail: profileMap.get(pr.proposerId)?.email || '',
          clubName: pr.clubId ? clubMap.get(pr.clubId)?.name || '' : '',
        })),
        announcements: announcementRows,
        auditLogs: auditRows,
      });
    } catch (err) {
      console.error('GET /api/college-admin/overview failed:', err);
      res.status(500).json({ error: 'Failed to load College Admin console' });
    }
  },
);

// College Admin approves / rejects / suspends organizer or coordinator membership
collegesRouter.patch(
  '/api/college-admin/memberships/:membershipId',
  requireAuth,
  requireRole('college_admin', 'platform_admin'),
  async (req: AuthRequest, res) => {
    try {
      const membershipId = Number(req.params['membershipId']);
      const { status, membershipRole } = req.body ?? {};
      if (!['approved', 'rejected', 'suspended'].includes(status)) {
        res.status(400).json({ error: 'Invalid status' });
        return;
      }

      const memRows = await db.select().from(collegeMemberships).where(eq(collegeMemberships.id, membershipId)).limit(1);
      const mem = memRows[0];
      if (!mem) {
        res.status(404).json({ error: 'Membership request not found' });
        return;
      }

      const allowed = await isCollegeAdminFor(req.profile!, mem.collegeId);
      if (!allowed) {
        res.status(403).json({ error: 'Forbidden: Not authorized for this college' });
        return;
      }

      const nextRole = ['student', 'college_organizer', 'club_coordinator', 'college_admin'].includes(membershipRole)
        ? membershipRole
        : mem.membershipRole;

      const [updated] = await db
        .update(collegeMemberships)
        .set({
          status,
          membershipRole: nextRole,
          approvedBy: req.profile!.id,
          approvedAt: status === 'approved' ? new Date() : null,
          updatedAt: new Date(),
        })
        .where(eq(collegeMemberships.id, membershipId))
        .returning();

      const collegeRows = await db.select().from(colleges).where(eq(colleges.id, mem.collegeId)).limit(1);
      const college = collegeRows[0];

      if (status === 'approved') {
        const targetUserRows = await db.select().from(profiles).where(eq(profiles.id, mem.userId)).limit(1);
        const targetUser = targetUserRows[0];
        if (targetUser && normalizeRole(targetUser.role) !== 'platform_admin') {
          await db
            .update(profiles)
            .set({
              role: nextRole,
              collegeId: mem.collegeId,
              collegeName: college?.name || targetUser.collegeName,
              updatedAt: new Date(),
            })
            .where(eq(profiles.id, mem.userId));
        }

        await db
          .insert(userRoles)
          .values({
            userId: mem.userId,
            role: nextRole as 'student' | 'college_organizer' | 'club_coordinator' | 'college_admin',
            collegeId: mem.collegeId,
            status: 'active',
            grantedBy: req.profile!.id,
          })
          .onConflictDoUpdate({
            target: [userRoles.userId, userRoles.role],
            set: { status: 'active', collegeId: mem.collegeId, grantedBy: req.profile!.id, updatedAt: new Date() },
          });

        if (nextRole === 'college_organizer' || nextRole === 'college_admin' || nextRole === 'club_coordinator') {
          await db
            .insert(organizerPermissions)
            .values({
              userId: mem.userId,
              collegeId: mem.collegeId,
              canCreateEvents: true,
              canPublishDirectly: nextRole === 'college_admin',
              canManageVolunteers: true,
              canIssueCertificates: nextRole !== 'club_coordinator',
              canManageClubs: nextRole === 'college_admin',
              canVerifyAttendance: true,
              isFacultyCoordinator: false,
              grantedBy: req.profile!.id,
              status: 'active',
            })
            .onConflictDoUpdate({
              target: [organizerPermissions.userId, organizerPermissions.collegeId],
              set: { status: 'active', grantedBy: req.profile!.id, updatedAt: new Date() },
            });
        }
      } else {
        await db
          .update(userRoles)
          .set({ status: 'revoked', updatedAt: new Date() })
          .where(and(eq(userRoles.userId, mem.userId), eq(userRoles.role, nextRole as 'college_organizer')));
        if (nextRole === 'college_organizer') {
          await db
            .update(organizerPermissions)
            .set({ status: 'revoked', updatedAt: new Date() })
            .where(and(eq(organizerPermissions.userId, mem.userId), eq(organizerPermissions.collegeId, mem.collegeId)));
        }
      }

      await createNotification(
        mem.userId,
        'role_update',
        `College Access ${status === 'approved' ? 'Approved' : status === 'rejected' ? 'Declined' : 'Suspended'}`,
        `Your ${nextRole.replace('_', ' ')} status at ${college?.name || 'your college'} is now ${status}.`,
        status === 'approved' ? '/organizer/dashboard' : '/student/dashboard',
        { sendEmail: true },
      );

      await logAudit({
        actorId: req.profile!.id,
        actorEmail: req.profile!.email,
        actorRole: req.profile!.role,
        action: `college_membership.${status}`,
        entityType: 'college_membership',
        entityId: membershipId,
        collegeId: mem.collegeId,
        details: { targetUserId: mem.userId, role: nextRole },
      });

      res.json({ membership: updated });
    } catch (err) {
      console.error('PATCH /api/college-admin/memberships/:membershipId failed:', err);
      res.status(500).json({ error: 'Failed to update membership status' });
    }
  },
);

// College Admin updates granular organizer / faculty coordinator permissions
collegesRouter.patch(
  '/api/college-admin/permissions/:userId',
  requireAuth,
  requireRole('college_admin', 'platform_admin'),
  async (req: AuthRequest, res) => {
    try {
      const targetUserId = Number(req.params['userId']);
      const b = req.body ?? {};
      const targetCollegeId = Number(b.collegeId) || req.profile!.collegeId;
      if (!targetCollegeId) {
        res.status(400).json({ error: 'College ID is required' });
        return;
      }

      const allowed = await isCollegeAdminFor(req.profile!, targetCollegeId);
      if (!allowed) {
        res.status(403).json({ error: 'Forbidden: Not authorized for this college' });
        return;
      }

      const existing = await db
        .select()
        .from(organizerPermissions)
        .where(and(eq(organizerPermissions.userId, targetUserId), eq(organizerPermissions.collegeId, targetCollegeId)))
        .limit(1);
      const cur = existing[0];

      const nextStatus = b.status === 'revoked' ? 'revoked' : 'active';
      const [saved] = await db
        .insert(organizerPermissions)
        .values({
          userId: targetUserId,
          collegeId: targetCollegeId,
          canCreateEvents: b.canCreateEvents !== undefined ? Boolean(b.canCreateEvents) : (cur?.canCreateEvents ?? true),
          canPublishDirectly:
            b.canPublishDirectly !== undefined ? Boolean(b.canPublishDirectly) : (cur?.canPublishDirectly ?? false),
          canManageVolunteers:
            b.canManageVolunteers !== undefined ? Boolean(b.canManageVolunteers) : (cur?.canManageVolunteers ?? true),
          canIssueCertificates:
            b.canIssueCertificates !== undefined ? Boolean(b.canIssueCertificates) : (cur?.canIssueCertificates ?? true),
          canManageClubs: b.canManageClubs !== undefined ? Boolean(b.canManageClubs) : (cur?.canManageClubs ?? false),
          canVerifyAttendance:
            b.canVerifyAttendance !== undefined ? Boolean(b.canVerifyAttendance) : (cur?.canVerifyAttendance ?? true),
          isFacultyCoordinator:
            b.isFacultyCoordinator !== undefined ? Boolean(b.isFacultyCoordinator) : (cur?.isFacultyCoordinator ?? false),
          grantedBy: req.profile!.id,
          status: nextStatus,
        })
        .onConflictDoUpdate({
          target: [organizerPermissions.userId, organizerPermissions.collegeId],
          set: {
            canCreateEvents: b.canCreateEvents !== undefined ? Boolean(b.canCreateEvents) : (cur?.canCreateEvents ?? true),
            canPublishDirectly:
              b.canPublishDirectly !== undefined ? Boolean(b.canPublishDirectly) : (cur?.canPublishDirectly ?? false),
            canManageVolunteers:
              b.canManageVolunteers !== undefined ? Boolean(b.canManageVolunteers) : (cur?.canManageVolunteers ?? true),
            canIssueCertificates:
              b.canIssueCertificates !== undefined ? Boolean(b.canIssueCertificates) : (cur?.canIssueCertificates ?? true),
            canManageClubs: b.canManageClubs !== undefined ? Boolean(b.canManageClubs) : (cur?.canManageClubs ?? false),
            canVerifyAttendance:
              b.canVerifyAttendance !== undefined ? Boolean(b.canVerifyAttendance) : (cur?.canVerifyAttendance ?? true),
            isFacultyCoordinator:
              b.isFacultyCoordinator !== undefined ? Boolean(b.isFacultyCoordinator) : (cur?.isFacultyCoordinator ?? false),
            grantedBy: req.profile!.id,
            status: nextStatus,
            updatedAt: new Date(),
          },
        })
        .returning();

      await logAudit({
        actorId: req.profile!.id,
        actorEmail: req.profile!.email,
        actorRole: req.profile!.role,
        action: 'organizer.permissions_updated',
        entityType: 'organizer_permissions',
        entityId: targetUserId,
        collegeId: targetCollegeId,
        details: {
          canCreateEvents: saved.canCreateEvents,
          canPublishDirectly: saved.canPublishDirectly,
          canManageVolunteers: saved.canManageVolunteers,
          canIssueCertificates: saved.canIssueCertificates,
          canVerifyAttendance: saved.canVerifyAttendance,
          canManageClubs: saved.canManageClubs,
          isFacultyCoordinator: saved.isFacultyCoordinator,
          status: saved.status,
        },
      });

      res.json({ permissions: saved });
    } catch (err) {
      console.error('PATCH /api/college-admin/permissions/:userId failed:', err);
      res.status(500).json({ error: 'Failed to update organizer permissions' });
    }
  },
);

// College Admin Event Approval / Review Workflow
collegesRouter.patch(
  '/api/college-admin/events/:id/review',
  requireAuth,
  requireRole('college_admin', 'platform_admin'),
  async (req: AuthRequest, res) => {
    try {
      const eventId = Number(req.params['id']);
      const { decision, reviewNotes, cancellationReason } = req.body ?? {};
      const evRows = await db.select().from(events).where(eq(events.id, eventId)).limit(1);
      const event = evRows[0];
      if (!event) {
        res.status(404).json({ error: 'Event not found' });
        return;
      }

      const allowed = await isCollegeAdminFor(req.profile!, event.collegeId);
      if (!allowed) {
        res.status(403).json({ error: 'Forbidden: You can only review events belonging to your verified college.' });
        return;
      }

      const statusMap: Record<string, typeof events.$inferSelect.status> = {
        under_review: 'Under Review',
        approve: 'Approved',
        publish: 'Registration Open',
        request_changes: 'Changes Requested',
        reject: 'Rejected',
        cancel: 'Cancelled',
      };
      const nextStatus = statusMap[String(decision)];
      if (!nextStatus) {
        res.status(400).json({ error: 'Invalid review decision. Use under_review, approve, publish, request_changes, reject, or cancel.' });
        return;
      }

      if ((decision === 'approve' || decision === 'publish') && event.collegeId && !req.body?.overrideFacultyApproval) {
        const colRows = await db.select().from(colleges).where(eq(colleges.id, event.collegeId)).limit(1);
        const policy = colRows[0]?.approvalPolicy ?? DEFAULT_COLLEGE_APPROVAL_POLICY;
        const requiresFacultyApproval =
          (Boolean(event.clubId) && Boolean(policy.requireFacultyApprovalForClubEvents)) ||
          (['faculty_then_admin', 'coordinator_then_faculty_admin'].includes(policy.workflowType) &&
            (Boolean(event.facultyAdvisorId) || Boolean(event.clubId)));

        if (requiresFacultyApproval) {
          const facApprovals = await db
            .select()
            .from(eventApprovals)
            .where(
              and(
                eq(eventApprovals.eventId, eventId),
                eq(eventApprovals.stage, 'faculty_review'),
                eq(eventApprovals.decision, 'approved'),
              ),
            )
            .limit(1);
          if (!facApprovals[0]) {
            res.status(400).json({
              error: 'College policy requires Faculty Advisor approval before College Admin approval (pass overrideFacultyApproval: true to override).',
            });
            return;
          }
        }
      }

      const notes = typeof reviewNotes === 'string' ? reviewNotes.trim().slice(0, 800) : '';
      const cancelReason =
        nextStatus === 'Cancelled' && typeof cancellationReason === 'string'
          ? cancellationReason.trim().slice(0, 400)
          : event.cancellationReason;

      const [updated] = await db
        .update(events)
        .set({
          status: nextStatus,
          reviewedBy: req.profile!.id,
          reviewedAt: new Date(),
          reviewNotes: notes,
          cancellationReason: cancelReason,
          updatedAt: new Date(),
        })
        .where(eq(events.id, eventId))
        .returning();

      await db.insert(eventApprovals).values({
        eventId,
        collegeId: event.collegeId,
        reviewerId: req.profile!.id,
        reviewerRole: req.profile!.role,
        stage: 'admin_review',
        decision: String(decision),
        comments: notes,
      });

      const ownerId = event.organizerId || event.createdBy;
      if (ownerId) {
        await createNotification(
          ownerId,
          'event_review',
          `Event Review: ${nextStatus}`,
          `Your event "${event.title}" was marked ${nextStatus}.${notes ? ` Notes: ${notes}` : ''}`,
          '/organizer/events',
          { sendEmail: true },
        );
      }

      await logAudit({
        actorId: req.profile!.id,
        actorEmail: req.profile!.email,
        actorRole: req.profile!.role,
        action: `event.review_${decision}`,
        entityType: 'event',
        entityId: eventId,
        collegeId: event.collegeId,
        details: { title: event.title, nextStatus, reviewNotes: notes },
      });

      res.json({ event: { ...updated, checkInSecret: undefined } });
    } catch (err) {
      console.error('PATCH /api/college-admin/events/:id/review failed:', err);
      res.status(500).json({ error: 'Failed to review event' });
    }
  },
);

// College Admin Student Event Proposal Review (with optional Convert to Draft Event)
collegesRouter.patch(
  '/api/college-admin/proposals/:id',
  requireAuth,
  requireRole('college_admin', 'platform_admin'),
  async (req: AuthRequest, res) => {
    try {
      const proposalId = Number(req.params['id']);
      const { status, reviewNotes, convertToDraft } = req.body ?? {};
      if (!['Approved', 'Changes Requested', 'Rejected', 'Converted'].includes(status)) {
        res.status(400).json({ error: 'Invalid proposal status' });
        return;
      }

      const rows = await db.select().from(eventProposals).where(eq(eventProposals.id, proposalId)).limit(1);
      const proposal = rows[0];
      if (!proposal) {
        res.status(404).json({ error: 'Event proposal not found' });
        return;
      }

      const allowed = await isCollegeAdminFor(req.profile!, proposal.collegeId);
      if (!allowed) {
        res.status(403).json({ error: 'Forbidden: Not authorized for this college' });
        return;
      }

      let convertedEventId = proposal.convertedEventId;
      let createdEvent = null;
      if (convertToDraft && !convertedEventId && proposal.collegeId) {
        const collegeRows = await db.select().from(colleges).where(eq(colleges.id, proposal.collegeId)).limit(1);
        const [draftEvent] = await db
          .insert(events)
          .values({
            collegeId: proposal.collegeId,
            clubId: proposal.clubId,
            title: proposal.title,
            description: proposal.description,
            category: proposal.category,
            format: proposal.format,
            status: 'Draft',
            eventDate: proposal.proposedDate,
            eventTime: '10:00 AM',
            venue: proposal.venue || 'Campus Main Hall',
            organizer: collegeRows[0]?.name || 'College Campus',
            organizerId: req.profile!.id,
            registrationDeadline: proposal.proposedDate,
            maxCapacity: proposal.expectedCapacity || 100,
            instructions: proposal.objectives || '',
            createdBy: req.profile!.id,
          })
          .returning();
        convertedEventId = draftEvent.id;
        createdEvent = { ...draftEvent, checkInSecret: undefined };
      }

      const finalStatus = createdEvent ? 'Converted' : status;
      const [updated] = await db
        .update(eventProposals)
        .set({
          status: finalStatus,
          reviewNotes: typeof reviewNotes === 'string' ? reviewNotes.trim().slice(0, 800) : '',
          reviewedBy: req.profile!.id,
          reviewedAt: new Date(),
          convertedEventId,
          updatedAt: new Date(),
        })
        .where(eq(eventProposals.id, proposalId))
        .returning();

      await createNotification(
        proposal.proposerId,
        'proposal_review',
        `Event Proposal ${finalStatus}`,
        `Your event proposal "${proposal.title}" is now ${finalStatus}.${reviewNotes ? ` Notes: ${reviewNotes}` : ''}`,
        '/student/proposals',
        { sendEmail: true },
      );

      res.json({ proposal: updated, createdEvent });
    } catch (err) {
      console.error('PATCH /api/college-admin/proposals/:id failed:', err);
      res.status(500).json({ error: 'Failed to update event proposal' });
    }
  },
);

// College Admin Create Club or Assign Coordinator
collegesRouter.post(
  '/api/college-admin/clubs',
  requireAuth,
  requireRole('college_admin', 'platform_admin'),
  async (req: AuthRequest, res) => {
    try {
      const b = req.body ?? {};
      const targetCollegeId = Number(b.collegeId) || req.profile!.collegeId;
      if (!targetCollegeId) {
        res.status(400).json({ error: 'College ID is required' });
        return;
      }
      const allowed = await isCollegeAdminFor(req.profile!, targetCollegeId);
      if (!allowed) {
        res.status(403).json({ error: 'Forbidden' });
        return;
      }
      if (!b.name || !b.description) {
        res.status(400).json({ error: 'Club name and description are required' });
        return;
      }

      const coordId = Number(b.coordinatorId) > 0 ? Number(b.coordinatorId) : req.profile!.id;
      const [created] = await db
        .insert(clubs)
        .values({
          collegeId: targetCollegeId,
          name: String(b.name).trim().slice(0, 140),
          category: String(b.category || 'Technical Clubs'),
          description: String(b.description).trim(),
          activities: Array.isArray(b.activities) ? b.activities.map(String) : [],
          meetingSchedule: String(b.meetingSchedule || ''),
          presidentName: String(b.presidentName || req.profile!.fullName),
          coordinatorId: coordId,
          imageUrl: sanitizeAssetOrHttpUrl(b.imageUrl) || '/src/assets/images/hero_campus_innovation_1797143775478.jpg',
          createdBy: req.profile!.id,
        })
        .returning();

      await db
        .insert(clubMembers)
        .values({ clubId: created.id, userId: coordId, status: 'active', role: 'coordinator', reviewedBy: req.profile!.id })
        .onConflictDoUpdate({
          target: [clubMembers.clubId, clubMembers.userId],
          set: { status: 'active', role: 'coordinator', reviewedBy: req.profile!.id, updatedAt: new Date() },
        });

      await db
        .insert(userRoles)
        .values({ userId: coordId, role: 'club_coordinator', collegeId: targetCollegeId, clubId: created.id, status: 'active', grantedBy: req.profile!.id })
        .onConflictDoUpdate({
          target: [userRoles.userId, userRoles.role],
          set: { status: 'active', collegeId: targetCollegeId, clubId: created.id, grantedBy: req.profile!.id, updatedAt: new Date() },
        });

      res.status(201).json({ club: created });
    } catch (err) {
      console.error('POST /api/college-admin/clubs failed:', err);
      res.status(500).json({ error: 'Failed to create club' });
    }
  },
);

collegesRouter.patch(
  '/api/college-admin/clubs/:id/coordinator',
  requireAuth,
  requireRole('college_admin', 'platform_admin'),
  async (req: AuthRequest, res) => {
    try {
      const clubId = Number(req.params['id']);
      const coordinatorId = Number(req.body?.coordinatorId);
      if (!Number.isInteger(coordinatorId) || coordinatorId <= 0) {
        res.status(400).json({ error: 'Valid coordinatorId is required' });
        return;
      }

      const clubRows = await db.select().from(clubs).where(eq(clubs.id, clubId)).limit(1);
      const club = clubRows[0];
      if (!club) {
        res.status(404).json({ error: 'Club not found' });
        return;
      }

      const allowed = await isCollegeAdminFor(req.profile!, club.collegeId);
      if (!allowed) {
        res.status(403).json({ error: 'Forbidden' });
        return;
      }

      const [updated] = await db
        .update(clubs)
        .set({ coordinatorId, updatedAt: new Date() })
        .where(eq(clubs.id, clubId))
        .returning();

      await db
        .insert(clubMembers)
        .values({ clubId, userId: coordinatorId, status: 'active', role: 'coordinator', reviewedBy: req.profile!.id })
        .onConflictDoUpdate({
          target: [clubMembers.clubId, clubMembers.userId],
          set: { status: 'active', role: 'coordinator', reviewedBy: req.profile!.id, updatedAt: new Date() },
        });

      await db
        .insert(userRoles)
        .values({
          userId: coordinatorId,
          role: 'club_coordinator',
          collegeId: club.collegeId,
          clubId,
          status: 'active',
          grantedBy: req.profile!.id,
        })
        .onConflictDoUpdate({
          target: [userRoles.userId, userRoles.role],
          set: { status: 'active', collegeId: club.collegeId, clubId, grantedBy: req.profile!.id, updatedAt: new Date() },
        });

      await createNotification(
        coordinatorId,
        'club_assignment',
        'Assigned as Club Coordinator',
        `You have been assigned as Coordinator for ${club.name}.`,
        '/club/dashboard',
        { sendEmail: true },
      );

      res.json({ club: updated });
    } catch (err) {
      console.error('PATCH /api/college-admin/clubs/:id/coordinator failed:', err);
      res.status(500).json({ error: 'Failed to assign club coordinator' });
    }
  },
);

collegesRouter.put(
  '/api/college-admin/profile',
  requireAuth,
  requireRole('college_admin', 'platform_admin'),
  async (req: AuthRequest, res) => {
    try {
      const { collegeId, description, city, state, country, website, shortCode } = req.body ?? {};
      const targetCollegeId = Number(collegeId) || req.profile!.collegeId;
      if (!targetCollegeId) {
        res.status(400).json({ error: 'College ID is required' });
        return;
      }
      const allowed = await isCollegeAdminFor(req.profile!, targetCollegeId);
      if (!allowed) {
        res.status(403).json({ error: 'Forbidden' });
        return;
      }

      const [updated] = await db
        .update(colleges)
        .set({
          description: typeof description === 'string' ? description.trim().slice(0, 1500) : undefined,
          city: typeof city === 'string' ? city.trim().slice(0, 100) : undefined,
          state: typeof state === 'string' ? state.trim().slice(0, 100) : undefined,
          country: typeof country === 'string' ? country.trim().slice(0, 100) : undefined,
          website: typeof website === 'string' ? sanitizeHttpUrl(website) : undefined,
          shortCode: typeof shortCode === 'string' ? shortCode.trim().toUpperCase().slice(0, 16) : undefined,
          updatedAt: new Date(),
        })
        .where(eq(colleges.id, targetCollegeId))
        .returning();

      res.json({ college: updated });
    } catch (err) {
      console.error('PUT /api/college-admin/profile failed:', err);
      res.status(500).json({ error: 'Failed to update college profile' });
    }
  },
);

// College Admin approves or rejects roleRequests (Faculty / Organizer / Club Coordinator)
collegesRouter.patch(
  '/api/college-admin/role-requests/:id',
  requireAuth,
  requireRole('college_admin', 'platform_admin'),
  async (req: AuthRequest, res) => {
    try {
      const requestId = Number(req.params['id']);
      const { status, reviewNotes } = req.body ?? {};
      if (!['approved', 'rejected'].includes(status)) {
        res.status(400).json({ error: 'Invalid role request decision' });
        return;
      }

      const rows = await db.select().from(roleRequests).where(eq(roleRequests.id, requestId)).limit(1);
      const roleReq = rows[0];
      if (!roleReq) {
        res.status(404).json({ error: 'Role request not found' });
        return;
      }

      const allowed = await isCollegeAdminFor(req.profile!, roleReq.collegeId);
      if (!allowed) {
        res.status(403).json({ error: 'Forbidden: Not authorized for this college' });
        return;
      }

      const [updated] = await db
        .update(roleRequests)
        .set({
          status,
          reviewerId: req.profile!.id,
          reviewNotes: typeof reviewNotes === 'string' ? reviewNotes.trim().slice(0, 600) : '',
          reviewedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(roleRequests.id, requestId))
        .returning();

      const colRows = await db.select().from(colleges).where(eq(colleges.id, roleReq.collegeId)).limit(1);
      const collegeName = colRows[0]?.name || 'your college';

      if (status === 'approved') {
        const targetUserRows = await db.select().from(profiles).where(eq(profiles.id, roleReq.userId)).limit(1);
        const targetUser = targetUserRows[0];
        if (targetUser && normalizeRole(targetUser.role) !== 'platform_admin') {
          await db
            .update(profiles)
            .set({
              role: roleReq.requestedRole as 'faculty' | 'college_organizer' | 'club_coordinator',
              collegeId: roleReq.collegeId,
              collegeName,
              department: roleReq.department || targetUser.department,
              updatedAt: new Date(),
            })
            .where(eq(profiles.id, roleReq.userId));
        }

        await db
          .insert(collegeMemberships)
          .values({
            collegeId: roleReq.collegeId,
            userId: roleReq.userId,
            membershipRole: roleReq.requestedRole,
            status: 'approved',
            department: roleReq.department,
            verificationNote: roleReq.verificationNote,
            approvedBy: req.profile!.id,
            approvedAt: new Date(),
          })
          .onConflictDoUpdate({
            target: [collegeMemberships.collegeId, collegeMemberships.userId],
            set: {
              membershipRole: roleReq.requestedRole,
              status: 'approved',
              approvedBy: req.profile!.id,
              approvedAt: new Date(),
              updatedAt: new Date(),
            },
          });

        await db
          .insert(userRoles)
          .values({
            userId: roleReq.userId,
            role: roleReq.requestedRole as 'faculty' | 'college_organizer' | 'club_coordinator',
            collegeId: roleReq.collegeId,
            status: 'active',
            grantedBy: req.profile!.id,
          })
          .onConflictDoUpdate({
            target: [userRoles.userId, userRoles.role],
            set: {
              status: 'active',
              collegeId: roleReq.collegeId,
              grantedBy: req.profile!.id,
              updatedAt: new Date(),
            },
          });

        if (roleReq.requestedRole === 'college_organizer' || roleReq.requestedRole === 'club_coordinator') {
          await db
            .insert(organizerPermissions)
            .values({
              userId: roleReq.userId,
              collegeId: roleReq.collegeId,
              canCreateEvents: true,
              canPublishDirectly: false,
              canManageVolunteers: true,
              canIssueCertificates: roleReq.requestedRole === 'college_organizer',
              canManageClubs: false,
              canVerifyAttendance: true,
              isFacultyCoordinator: false,
              grantedBy: req.profile!.id,
              status: 'active',
            })
            .onConflictDoUpdate({
              target: [organizerPermissions.userId, organizerPermissions.collegeId],
              set: { status: 'active', grantedBy: req.profile!.id, updatedAt: new Date() },
            });
        }
      } else {
        await db
          .update(collegeMemberships)
          .set({ status: 'rejected', updatedAt: new Date() })
          .where(
            and(
              eq(collegeMemberships.collegeId, roleReq.collegeId),
              eq(collegeMemberships.userId, roleReq.userId),
              eq(collegeMemberships.membershipRole, roleReq.requestedRole),
            ),
          );
      }

      const nextLink =
        roleReq.requestedRole === 'faculty'
          ? '/faculty/dashboard'
          : roleReq.requestedRole === 'college_organizer'
            ? '/organizer/dashboard'
            : '/club/dashboard';

      await createNotification(
        roleReq.userId,
        'role_request_decision',
        `Role Application ${status === 'approved' ? 'Approved' : 'Declined'}`,
        `Your application for ${roleReq.requestedRole.replace('_', ' ')} at ${collegeName} was ${status}.`,
        status === 'approved' ? nextLink : '/student/role-requests',
        { sendEmail: true },
      );

      await logAudit({
        actorId: req.profile!.id,
        actorEmail: req.profile!.email,
        actorRole: req.profile!.role,
        action: `role_request.${status}`,
        entityType: 'role_request',
        entityId: requestId,
        collegeId: roleReq.collegeId,
        details: { userId: roleReq.userId, requestedRole: roleReq.requestedRole },
      });

      res.json({ request: updated });
    } catch (err) {
      console.error('PATCH /api/college-admin/role-requests/:id failed:', err);
      res.status(500).json({ error: 'Failed to process role request' });
    }
  },
);

// Assign a verified Faculty member to advise/oversee a college event
collegesRouter.post(
  '/api/college-admin/faculty-events',
  requireAuth,
  requireRole('college_admin', 'platform_admin'),
  async (req: AuthRequest, res) => {
    try {
      const { eventId, facultyId, roleLabel } = req.body ?? {};
      const evId = Number(eventId);
      const facId = Number(facultyId);
      if (!Number.isInteger(evId) || !Number.isInteger(facId)) {
        res.status(400).json({ error: 'Valid eventId and facultyId are required' });
        return;
      }

      const evRows = await db.select().from(events).where(eq(events.id, evId)).limit(1);
      const ev = evRows[0];
      if (!ev || !ev.collegeId) {
        res.status(404).json({ error: 'College event not found' });
        return;
      }

      const allowed = await isCollegeAdminFor(req.profile!, ev.collegeId);
      if (!allowed) {
        res.status(403).json({ error: 'Forbidden' });
        return;
      }

      const facRows = await db.select().from(profiles).where(eq(profiles.id, facId)).limit(1);
      if (!facRows[0] || facRows[0].collegeId !== ev.collegeId) {
        res.status(400).json({ error: 'Faculty member must belong to the same verified college.' });
        return;
      }

      const [assignment] = await db
        .insert(facultyEventAssignments)
        .values({
          eventId: evId,
          facultyId: facId,
          collegeId: ev.collegeId,
          roleLabel: String(roleLabel || 'Faculty Advisor').trim().slice(0, 80),
          assignedBy: req.profile!.id,
        })
        .onConflictDoUpdate({
          target: [facultyEventAssignments.eventId, facultyEventAssignments.facultyId],
          set: { roleLabel: String(roleLabel || 'Faculty Advisor').trim().slice(0, 80), assignedBy: req.profile!.id },
        })
        .returning();

      await createNotification(
        facId,
        'event_assignment',
        'Assigned as Faculty Advisor',
        `You were assigned as ${assignment.roleLabel} for "${ev.title}".`,
        '/faculty/events',
        { sendEmail: true },
      );

      res.status(201).json({ assignment });
    } catch (err) {
      console.error('POST /api/college-admin/faculty-events failed:', err);
      res.status(500).json({ error: 'Failed to assign faculty to event' });
    }
  },
);

// College Admin can activate/suspend student or faculty accounts belonging to own verified college
collegesRouter.patch(
  '/api/college-admin/users/:userId/status',
  requireAuth,
  requireRole('college_admin', 'platform_admin'),
  async (req: AuthRequest, res) => {
    try {
      const targetUserId = Number(req.params['userId']);
      const { accountStatus } = req.body ?? {};
      if (!['active', 'suspended'].includes(accountStatus)) {
        res.status(400).json({ error: 'Invalid accountStatus' });
        return;
      }

      const targetRows = await db.select().from(profiles).where(eq(profiles.id, targetUserId)).limit(1);
      const target = targetRows[0];
      if (!target || !target.collegeId) {
        res.status(404).json({ error: 'College member not found' });
        return;
      }

      const allowed = await isCollegeAdminFor(req.profile!, target.collegeId);
      if (!allowed) {
        res.status(403).json({ error: 'Forbidden: You can only manage users within your verified college.' });
        return;
      }
      if (normalizeRole(target.role) === 'platform_admin' || target.id === req.profile!.id) {
        res.status(400).json({ error: 'Cannot change status of your own account or a Platform Admin.' });
        return;
      }

      const [updated] = await db
        .update(profiles)
        .set({ accountStatus, updatedAt: new Date() })
        .where(eq(profiles.id, targetUserId))
        .returning();

      await logAudit({
        actorId: req.profile!.id,
        actorEmail: req.profile!.email,
        actorRole: req.profile!.role,
        action: `college_admin.user_${accountStatus}`,
        entityType: 'profile',
        entityId: targetUserId,
        collegeId: target.collegeId,
        details: { email: target.email },
      });

      res.json({ user: updated });
    } catch (err) {
      console.error('PATCH /api/college-admin/users/:userId/status failed:', err);
      res.status(500).json({ error: 'Failed to update member status' });
    }
  },
);

// College Admin Configurable Approval & Club Hierarchy Policies
collegesRouter.get(
  '/api/college-admin/policies',
  requireAuth,
  requireRole('college_admin', 'platform_admin'),
  async (req: AuthRequest, res) => {
    try {
      const targetCollegeId = Number(req.query['collegeId']) || req.profile!.collegeId;
      if (!targetCollegeId) {
        res.status(400).json({ error: 'College ID is required' });
        return;
      }
      const allowed = await isCollegeAdminFor(req.profile!, targetCollegeId);
      if (!allowed) {
        res.status(403).json({ error: 'Forbidden' });
        return;
      }
      const rows = await db.select().from(colleges).where(eq(colleges.id, targetCollegeId)).limit(1);
      if (!rows[0]) {
        res.status(404).json({ error: 'College not found' });
        return;
      }
      res.json({
        collegeId: targetCollegeId,
        approvalPolicy: rows[0].approvalPolicy ?? DEFAULT_COLLEGE_APPROVAL_POLICY,
        clubHierarchyPolicy: rows[0].clubHierarchyPolicy ?? DEFAULT_COLLEGE_CLUB_HIERARCHY_POLICY,
      });
    } catch (err) {
      console.error('GET /api/college-admin/policies failed:', err);
      res.status(500).json({ error: 'Failed to load college policies' });
    }
  },
);

collegesRouter.put(
  '/api/college-admin/policies',
  requireAuth,
  requireRole('college_admin', 'platform_admin'),
  async (req: AuthRequest, res) => {
    try {
      const b = req.body ?? {};
      const targetCollegeId = Number(b.collegeId) || req.profile!.collegeId;
      if (!targetCollegeId) {
        res.status(400).json({ error: 'College ID is required' });
        return;
      }
      const allowed = await isCollegeAdminFor(req.profile!, targetCollegeId);
      if (!allowed) {
        res.status(403).json({ error: 'Forbidden' });
        return;
      }

      const existingRows = await db.select().from(colleges).where(eq(colleges.id, targetCollegeId)).limit(1);
      const existing = existingRows[0];
      if (!existing) {
        res.status(404).json({ error: 'College not found' });
        return;
      }

      const currentApproval = existing.approvalPolicy ?? DEFAULT_COLLEGE_APPROVAL_POLICY;
      const currentClub = existing.clubHierarchyPolicy ?? DEFAULT_COLLEGE_CLUB_HIERARCHY_POLICY;
      const validWorkflows = ['standard', 'faculty_then_admin', 'coordinator_then_faculty_admin', 'direct_admin'] as const;
      const incomingApproval = b.approvalPolicy || {};
      const incomingClub = b.clubHierarchyPolicy || {};

      const nextApprovalPolicy = {
        workflowType: validWorkflows.includes(incomingApproval.workflowType)
          ? incomingApproval.workflowType
          : currentApproval.workflowType,
        requireFacultyAdvisorForClubs:
          incomingApproval.requireFacultyAdvisorForClubs !== undefined
            ? Boolean(incomingApproval.requireFacultyAdvisorForClubs)
            : currentApproval.requireFacultyAdvisorForClubs,
        requireFacultyApprovalForClubEvents:
          incomingApproval.requireFacultyApprovalForClubEvents !== undefined
            ? Boolean(incomingApproval.requireFacultyApprovalForClubEvents)
            : currentApproval.requireFacultyApprovalForClubEvents,
        allowOrganizerDirectPublish:
          incomingApproval.allowOrganizerDirectPublish !== undefined
            ? Boolean(incomingApproval.allowOrganizerDirectPublish)
            : currentApproval.allowOrganizerDirectPublish,
        allowCoordinatorVolunteerSelection:
          incomingApproval.allowCoordinatorVolunteerSelection !== undefined
            ? Boolean(incomingApproval.allowCoordinatorVolunteerSelection)
            : currentApproval.allowCoordinatorVolunteerSelection,
      };

      const nextClubPolicy = {
        allowClubMemberJoinAutoApprove:
          incomingClub.allowClubMemberJoinAutoApprove !== undefined
            ? Boolean(incomingClub.allowClubMemberJoinAutoApprove)
            : currentClub.allowClubMemberJoinAutoApprove,
        allowCoordinatorPromoteVolunteerLeader:
          incomingClub.allowCoordinatorPromoteVolunteerLeader !== undefined
            ? Boolean(incomingClub.allowCoordinatorPromoteVolunteerLeader)
            : currentClub.allowCoordinatorPromoteVolunteerLeader,
        requireFacultyForVolunteerLeader:
          incomingClub.requireFacultyForVolunteerLeader !== undefined
            ? Boolean(incomingClub.requireFacultyForVolunteerLeader)
            : currentClub.requireFacultyForVolunteerLeader,
      };

      const [updated] = await db
        .update(colleges)
        .set({
          approvalPolicy: nextApprovalPolicy,
          clubHierarchyPolicy: nextClubPolicy,
          updatedAt: new Date(),
        })
        .where(eq(colleges.id, targetCollegeId))
        .returning();

      await logAudit({
        actorId: req.profile!.id,
        actorEmail: req.profile!.email,
        actorRole: req.profile!.role,
        action: 'college_admin.policies_updated',
        entityType: 'college',
        entityId: targetCollegeId,
        collegeId: targetCollegeId,
        details: { approvalPolicy: nextApprovalPolicy, clubHierarchyPolicy: nextClubPolicy },
      });

      res.json({
        college: updated,
        approvalPolicy: updated.approvalPolicy,
        clubHierarchyPolicy: updated.clubHierarchyPolicy,
      });
    } catch (err) {
      console.error('PUT /api/college-admin/policies failed:', err);
      res.status(500).json({ error: 'Failed to update college policies' });
    }
  },
);

// Assign a Faculty Advisor to a Club
collegesRouter.patch(
  '/api/college-admin/clubs/:id/faculty-advisor',
  requireAuth,
  requireRole('college_admin', 'platform_admin'),
  async (req: AuthRequest, res) => {
    try {
      const clubId = Number(req.params['id']);
      const facultyId = Number(req.body?.facultyId);
      const roleLabel = String(req.body?.roleLabel || 'Faculty Advisor').trim().slice(0, 80);
      if (!Number.isInteger(facultyId) || facultyId <= 0) {
        res.status(400).json({ error: 'Valid facultyId is required.' });
        return;
      }

      const clubRows = await db.select().from(clubs).where(eq(clubs.id, clubId)).limit(1);
      const club = clubRows[0];
      if (!club || !club.collegeId) {
        res.status(404).json({ error: 'Club not found' });
        return;
      }

      const allowed = await isCollegeAdminFor(req.profile!, club.collegeId);
      if (!allowed) {
        res.status(403).json({ error: 'Forbidden' });
        return;
      }

      const facRows = await db.select().from(profiles).where(eq(profiles.id, facultyId)).limit(1);
      if (!facRows[0] || facRows[0].collegeId !== club.collegeId) {
        res.status(400).json({ error: 'Faculty Advisor must belong to the same verified college.' });
        return;
      }

      const [updatedClub] = await db
        .update(clubs)
        .set({ facultyAdvisorId: facultyId, updatedAt: new Date() })
        .where(eq(clubs.id, clubId))
        .returning();

      await db
        .insert(clubFacultyAssignments)
        .values({
          clubId,
          facultyId,
          collegeId: club.collegeId,
          roleLabel,
          assignedBy: req.profile!.id,
          status: 'active',
        })
        .onConflictDoUpdate({
          target: [clubFacultyAssignments.clubId, clubFacultyAssignments.facultyId],
          set: { status: 'active', roleLabel, assignedBy: req.profile!.id },
        });

      await db
        .insert(userRoles)
        .values({
          userId: facultyId,
          role: 'faculty',
          collegeId: club.collegeId,
          clubId,
          status: 'active',
          grantedBy: req.profile!.id,
        })
        .onConflictDoUpdate({
          target: [userRoles.userId, userRoles.role],
          set: { status: 'active', collegeId: club.collegeId, grantedBy: req.profile!.id, updatedAt: new Date() },
        });

      await createNotification(
        facultyId,
        'club_assignment',
        'Assigned as Club Faculty Advisor',
        `You have been assigned as ${roleLabel} for ${club.name}.`,
        '/faculty/clubs',
        { sendEmail: true },
      );

      await logAudit({
        actorId: req.profile!.id,
        actorEmail: req.profile!.email,
        actorRole: req.profile!.role,
        action: 'college_admin.club_faculty_assigned',
        entityType: 'club',
        entityId: clubId,
        collegeId: club.collegeId,
        details: { facultyId, roleLabel },
      });

      res.json({ club: updatedClub });
    } catch (err) {
      console.error('PATCH /api/college-admin/clubs/:id/faculty-advisor failed:', err);
      res.status(500).json({ error: 'Failed to assign club Faculty Advisor' });
    }
  },
);

// College Admin assigns or approves Volunteer Leaders for a team
collegesRouter.post(
  '/api/college-admin/volunteer-leaders',
  requireAuth,
  requireRole('college_admin', 'platform_admin'),
  async (req: AuthRequest, res) => {
    try {
      const teamId = Number(req.body?.teamId);
      const targetUserId = Number(req.body?.userId);
      const title = String(req.body?.title || 'Volunteer Leader').trim().slice(0, 100);
      if (!Number.isInteger(teamId) || !Number.isInteger(targetUserId)) {
        res.status(400).json({ error: 'Valid teamId and userId are required.' });
        return;
      }

      const teamRows = await db.select().from(volunteerTeams).where(eq(volunteerTeams.id, teamId)).limit(1);
      const team = teamRows[0];
      if (!team || !team.collegeId) {
        res.status(404).json({ error: 'Volunteer team not found' });
        return;
      }

      const allowed = await isCollegeAdminFor(req.profile!, team.collegeId);
      if (!allowed) {
        res.status(403).json({ error: 'Forbidden' });
        return;
      }

      const userRows = await db.select().from(profiles).where(eq(profiles.id, targetUserId)).limit(1);
      if (!userRows[0] || userRows[0].collegeId !== team.collegeId) {
        res.status(400).json({ error: 'Selected student/volunteer must belong to the same college.' });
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
          assignedBy: req.profile!.id,
          approvedBy: req.profile!.id,
        })
        .onConflictDoUpdate({
          target: [volunteerLeaders.teamId, volunteerLeaders.userId],
          set: { status: 'active', title, approvedBy: req.profile!.id },
        })
        .returning();

      await db
        .insert(volunteerTeamMembers)
        .values({
          teamId,
          userId: targetUserId,
          roleInTeam: title,
          status: 'active',
          addedBy: req.profile!.id,
        })
        .onConflictDoNothing();

      for (const r of ['volunteer', 'volunteer_leader'] as const) {
        await db
          .insert(userRoles)
          .values({
            userId: targetUserId,
            role: r,
            collegeId: team.collegeId,
            clubId: team.clubId,
            status: 'active',
            grantedBy: req.profile!.id,
          })
          .onConflictDoUpdate({
            target: [userRoles.userId, userRoles.role],
            set: { status: 'active', collegeId: team.collegeId, grantedBy: req.profile!.id, updatedAt: new Date() },
          });
      }

      await createNotification(
        targetUserId,
        'volunteer_leader',
        'Assigned Volunteer Leader',
        `You were appointed as ${title} for "${team.name}".`,
        '/volunteer-leader/dashboard',
        { sendEmail: true },
      );

      res.status(201).json({ leader });
    } catch (err) {
      console.error('POST /api/college-admin/volunteer-leaders failed:', err);
      res.status(500).json({ error: 'Failed to assign volunteer leader' });
    }
  },
);
