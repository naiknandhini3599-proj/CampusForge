import { Router } from 'express';
import { and, desc, eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  announcements,
  auditLogs,
  certificates,
  clubs,
  collegeMemberships,
  colleges,
  collegeVerificationRequests,
  eventCategories,
  eventRegistrations,
  events,
  profiles,
  projects,
  reports,
  roleRequests,
  studyResources,
  userRoles,
  volunteerAssignments,
  type UserRole,
} from '../db/schema.ts';
import { ensureSystemTaxonomy } from '../db/seed.ts';
import { getUserRoleContext, requireAdmin, requireAuth, type AuthRequest } from '../middleware/auth.ts';
import { logAudit } from '../services/audit.ts';
import { getEmailConfigSummary, sendTransactionalEmail, verifySmtpConnection } from '../services/email.ts';
import { createNotification } from '../services/notifications.ts';
import { escapeCsvCell } from './helpers.ts';

export const adminRouter = Router();

adminRouter.post('/api/admin/email/verify', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const summary = await verifySmtpConnection();
    await logAudit({
      actorId: req.profile!.id,
      actorEmail: req.profile!.email,
      actorRole: req.profile!.role,
      action: 'admin.smtp_verify',
      entityType: 'system',
      details: { status: summary.status, verified: summary.verified },
    });
    res.json({ emailConfig: summary });
  } catch (err) {
    console.error('POST /api/admin/email/verify failed:', err);
    res.status(500).json({ error: 'Unable to verify SMTP connection' });
  }
});

adminRouter.post('/api/admin/email/test', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const targetEmail =
      typeof req.body?.to === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(req.body.to.trim())
        ? req.body.to.trim()
        : req.profile!.email;

    if (!targetEmail) {
      res.status(400).json({ error: 'No destination email address available for SMTP delivery test.' });
      return;
    }

    const result = await sendTransactionalEmail({
      to: targetEmail,
      subject: 'CampusForge — SMTP Delivery Test',
      text: 'This is a verification message confirming your CampusForge transactional email integration is active.',
      html: `<div style="font-family:sans-serif;padding:24px;background:#21152F;color:#F8F3FF;border-radius:12px;">
        <h2 style="color:#B69CFF;margin:0 0 12px;">CampusForge Email Integration Verified</h2>
        <p style="margin:0 0 8px;">Your CampusForge server successfully connected to the configured SMTP provider and delivered this test message.</p>
        <p style="color:#FFB477;font-size:12px;margin:16px 0 0;">In-app notifications continue operating independently alongside transactional email alerts.</p>
      </div>`,
    });

    await logAudit({
      actorId: req.profile!.id,
      actorEmail: req.profile!.email,
      actorRole: req.profile!.role,
      action: 'admin.smtp_test_email',
      entityType: 'system',
      details: { sent: result.sent, status: result.status },
    });

    if (!result.sent) {
      res.status(result.configured ? 502 : 400).json({ result, emailConfig: getEmailConfigSummary() });
      return;
    }

    res.json({ result, emailConfig: getEmailConfigSummary() });
  } catch (err) {
    console.error('POST /api/admin/email/test failed:', err);
    res.status(500).json({ error: 'SMTP test email failed' });
  }
});

adminRouter.get('/api/admin/overview', requireAuth, requireAdmin, async (_req: AuthRequest, res) => {
  try {
    await ensureSystemTaxonomy();
    const [
      allUsers,
      allColleges,
      allVerifications,
      allEvents,
      allRegs,
      allClubs,
      allAnnouncements,
      allProjects,
      allResources,
      allReports,
      allCerts,
      allVolunteers,
      allLogs,
      allCategories,
      allUserRoles,
      allMemberships,
      allRoleRequests,
    ] = await Promise.all([
      db.select().from(profiles).orderBy(desc(profiles.createdAt)),
      db.select().from(colleges).orderBy(desc(colleges.createdAt)),
      db.select().from(collegeVerificationRequests).orderBy(desc(collegeVerificationRequests.createdAt)),
      db.select().from(events).orderBy(desc(events.createdAt)),
      db.select().from(eventRegistrations),
      db.select().from(clubs).orderBy(clubs.name),
      db.select().from(announcements).orderBy(desc(announcements.createdAt)),
      db.select().from(projects).orderBy(desc(projects.createdAt)),
      db.select().from(studyResources).orderBy(desc(studyResources.createdAt)),
      db.select().from(reports).orderBy(desc(reports.createdAt)),
      db.select().from(certificates).orderBy(desc(certificates.createdAt)),
      db.select().from(volunteerAssignments),
      db.select().from(auditLogs).orderBy(desc(auditLogs.createdAt)).limit(100),
      db.select().from(eventCategories).orderBy(eventCategories.sortOrder),
      db.select().from(userRoles).where(eq(userRoles.status, 'active')),
      db.select().from(collegeMemberships).orderBy(desc(collegeMemberships.createdAt)),
      db.select().from(roleRequests).orderBy(desc(roleRequests.createdAt)),
    ]);

    const profileMap = new Map(allUsers.map((u) => [u.id, u]));
    const collegeMap = new Map(allColleges.map((c) => [c.id, c]));

    // Real category analytics for Recharts
    const categoryBreakdown = allCategories.map((cat) => ({
      name: cat.name,
      events: allEvents.filter((e) => e.category === cat.name).length,
      registrations: allRegs.filter((r) => allEvents.find((e) => e.id === r.eventId)?.category === cat.name).length,
    }));

    const emailSummary = getEmailConfigSummary();

    res.json({
      stats: {
        usersCount: allUsers.length,
        collegesCount: allColleges.length,
        verifiedCollegesCount: allColleges.filter((c) => c.isVerified).length,
        pendingCollegesCount: allColleges.filter(
          (c) => c.verificationStatus === 'pending_verification' || c.verificationStatus === 'under_review',
        ).length,
        eventsCount: allEvents.length,
        registrationsCount: allRegs.length,
        clubsCount: allClubs.length,
        projectsCount: allProjects.length,
        showcaseCount: allProjects.filter((p) => p.isPublishedToShowcase).length,
        resourcesCount: allResources.length,
        openReportsCount: allReports.filter((r) => r.status === 'open').length,
        certificatesIssuedCount: allCerts.filter((c) => c.status === 'valid').length,
        volunteersCount: allVolunteers.length,
        pendingOrganizerRequestsCount: allMemberships.filter(
          (m) => m.status === 'pending' && m.membershipRole !== 'student',
        ).length,
      },
      emailConfig: emailSummary,
      systemHealth: {
        databaseConnected: true,
        smtpStatus: emailSummary.status,
        smtpConfigured: emailSummary.configured,
        smtpVerified: emailSummary.verified,
        uptimeSeconds: Math.round(process.uptime()),
      },
      categoryBreakdown,
      colleges: allColleges,
      verificationRequests: allVerifications.map((v) => ({
        ...v,
        collegeName: collegeMap.get(v.collegeId)?.name || 'College',
        collegeCity: collegeMap.get(v.collegeId)?.city || '',
      })),
      organizerApprovals: allMemberships
        .filter((m) => m.membershipRole !== 'student')
        .map((m) => ({
          ...m,
          userName: profileMap.get(m.userId)?.fullName || 'User',
          userEmail: profileMap.get(m.userId)?.email || '',
          collegeName: collegeMap.get(m.collegeId)?.name || 'College',
        })),
      roleRequests: allRoleRequests.map((rq) => ({
        ...rq,
        applicantName: profileMap.get(rq.userId)?.fullName || 'User',
        applicantEmail: profileMap.get(rq.userId)?.email || '',
        collegeName: collegeMap.get(rq.collegeId)?.name || 'College',
      })),
      users: allUsers.map((u) => {
        const rolesList = Array.from(
          new Set<UserRole>(['student', u.role, ...allUserRoles.filter((ur) => ur.userId === u.id).map((ur) => ur.role)]),
        );
        return {
          id: u.id,
          fullName: u.fullName,
          email: u.email,
          role: u.role,
          authorizedRoles: rolesList,
          accountStatus: u.accountStatus,
          collegeId: u.collegeId,
          collegeName: u.collegeName,
          department: u.department,
          createdAt: u.createdAt,
        };
      }),
      events: allEvents.map((e) => ({
        ...e,
        checkInSecret: undefined,
        collegeName: e.collegeId ? collegeMap.get(e.collegeId)?.name || e.organizer : e.organizer,
        registrations: allRegs
          .filter((r) => r.eventId === e.id)
          .map((r) => ({
            id: r.id,
            userName: profileMap.get(r.userId)?.fullName || 'Student',
            userEmail: profileMap.get(r.userId)?.email || '',
            status: r.status,
            createdAt: r.createdAt,
          })),
      })),
      clubs: allClubs.map((c) => ({
        ...c,
        collegeName: c.collegeId ? collegeMap.get(c.collegeId)?.name || '' : '',
        coordinatorName: c.coordinatorId ? profileMap.get(c.coordinatorId)?.fullName || c.presidentName : c.presidentName,
      })),
      announcements: allAnnouncements,
      certificates: allCerts,
      categories: allCategories,
      reports: allReports.map((r) => ({
        ...r,
        reporterName: profileMap.get(r.reporterId)?.fullName || 'User',
      })),
      auditLogs: allLogs,
    });
  } catch (err) {
    console.error('GET /api/admin/overview failed:', err);
    res.status(500).json({ error: 'Failed to load Platform Admin console' });
  }
});

// Platform Admin verifies / reviews / rejects / suspends college
adminRouter.patch('/api/admin/colleges/:id/verify', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const collegeId = Number(req.params['id']);
    const { status, reviewNotes } = req.body ?? {};
    const allowed = ['pending_verification', 'under_review', 'verified', 'rejected', 'suspended'];
    if (!allowed.includes(status)) {
      res.status(400).json({ error: 'Invalid verification status' });
      return;
    }

    const collegeRows = await db.select().from(colleges).where(eq(colleges.id, collegeId)).limit(1);
    const college = collegeRows[0];
    if (!college) {
      res.status(404).json({ error: 'College not found' });
      return;
    }

    const isVerified = status === 'verified';
    const [updatedCollege] = await db
      .update(colleges)
      .set({
        verificationStatus: status,
        isVerified,
        verifiedAt: isVerified ? new Date() : null,
        verifiedBy: isVerified ? req.profile!.id : null,
        updatedAt: new Date(),
      })
      .where(eq(colleges.id, collegeId))
      .returning();

    const verRows = await db
      .select()
      .from(collegeVerificationRequests)
      .where(eq(collegeVerificationRequests.collegeId, collegeId));

    await db
      .update(collegeVerificationRequests)
      .set({
        status,
        reviewerId: req.profile!.id,
        reviewNotes: typeof reviewNotes === 'string' ? reviewNotes.trim().slice(0, 800) : '',
        reviewedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(collegeVerificationRequests.collegeId, collegeId));

    // When verified, approve the college onboarding submitter as College Admin (unless Platform Admin)
    for (const vr of verRows) {
      if (isVerified) {
        await db
          .update(collegeMemberships)
          .set({
            status: 'approved',
            membershipRole: 'college_admin',
            approvedBy: req.profile!.id,
            approvedAt: new Date(),
            updatedAt: new Date(),
          })
          .where(eq(collegeMemberships.collegeId, collegeId));

        const submitterRows = await db.select().from(profiles).where(eq(profiles.id, vr.submittedBy)).limit(1);
        const submitter = submitterRows[0];
        if (submitter && submitter.role !== 'platform_admin') {
          await db
            .update(profiles)
            .set({
              role: 'college_admin',
              collegeId,
              collegeName: college.name,
              updatedAt: new Date(),
            })
            .where(eq(profiles.id, vr.submittedBy));
        }
      }

      await createNotification(
        vr.submittedBy,
        'college_verification',
        `College Verification: ${status.replace('_', ' ')}`,
        `${college.name} status was updated to ${status.replace('_', ' ')}.${reviewNotes ? ` Notes: ${reviewNotes}` : ''}`,
        '/college-admin',
        { sendEmail: true },
      );
    }

    await logAudit({
      actorId: req.profile!.id,
      actorEmail: req.profile!.email,
      actorRole: req.profile!.role,
      action: `college.${status}`,
      entityType: 'college',
      entityId: collegeId,
      collegeId,
      details: { reviewNotes: reviewNotes || '' },
    });

    res.json({ college: updatedCollege });
  } catch (err) {
    console.error('PATCH /api/admin/colleges/:id/verify failed:', err);
    res.status(500).json({ error: 'Failed to update college verification' });
  }
});

const ALL_ECOSYSTEM_ROLES: UserRole[] = [
  'student',
  'club_member',
  'volunteer',
  'volunteer_leader',
  'club_coordinator',
  'faculty',
  'college_organizer',
  'college_admin',
  'platform_admin',
];

adminRouter.patch('/api/admin/users/:id/role', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const targetId = Number(req.params['id']);
    const { role, collegeId } = req.body ?? {};
    if (!ALL_ECOSYSTEM_ROLES.includes(role)) {
      res.status(400).json({ error: `Role must be one of: ${ALL_ECOSYSTEM_ROLES.join(', ')}` });
      return;
    }

    const nextCollegeId = collegeId !== undefined ? Number(collegeId) || null : undefined;
    const [updated] = await db
      .update(profiles)
      .set({
        role,
        collegeId: nextCollegeId,
        updatedAt: new Date(),
      })
      .where(eq(profiles.id, targetId))
      .returning();

    await db
      .insert(userRoles)
      .values({
        userId: targetId,
        role,
        collegeId: nextCollegeId ?? updated?.collegeId ?? null,
        status: 'active',
        grantedBy: req.profile!.id,
      })
      .onConflictDoUpdate({
        target: [userRoles.userId, userRoles.role],
        set: {
          status: 'active',
          collegeId: nextCollegeId ?? updated?.collegeId ?? null,
          grantedBy: req.profile!.id,
          updatedAt: new Date(),
        },
      });

    await logAudit({
      actorId: req.profile!.id,
      actorEmail: req.profile!.email,
      actorRole: req.profile!.role,
      action: 'user.role_updated',
      entityType: 'profile',
      entityId: targetId,
      collegeId: nextCollegeId ?? updated?.collegeId ?? null,
      details: { role },
    });

    res.json({ user: updated });
  } catch (err) {
    console.error('PATCH /api/admin/users/:id/role failed:', err);
    res.status(500).json({ error: 'Failed to update user role' });
  }
});

adminRouter.put('/api/admin/users/:id/roles', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const targetId = Number(req.params['id']);
    const { roles: requestedRoles, primaryRole, activeRole, collegeId } = req.body ?? {};

    const normalizedList: UserRole[] = Array.isArray(requestedRoles)
      ? Array.from(new Set<UserRole>(['student', ...requestedRoles.filter((r): r is UserRole => ALL_ECOSYSTEM_ROLES.includes(r))]))
      : ['student'];

    const resolvedPrimaryInput = primaryRole || activeRole;
    const chosenPrimary: UserRole =
      resolvedPrimaryInput && normalizedList.includes(resolvedPrimaryInput)
        ? resolvedPrimaryInput
        : normalizedList.find((r) => r !== 'student') || 'student';

    const existingUser = await db.select().from(profiles).where(eq(profiles.id, targetId)).limit(1);
    if (!existingUser[0]) {
      res.status(404).json({ error: 'User not found' });
      return;
    }

    const nextCollegeId = collegeId !== undefined ? Number(collegeId) || null : existingUser[0].collegeId;

    // Revoke roles omitted from normalizedList, activate roles present
    for (const r of ALL_ECOSYSTEM_ROLES) {
      if (normalizedList.includes(r)) {
        await db
          .insert(userRoles)
          .values({
            userId: targetId,
            role: r,
            collegeId: nextCollegeId,
            status: 'active',
            grantedBy: req.profile!.id,
          })
          .onConflictDoUpdate({
            target: [userRoles.userId, userRoles.role],
            set: { status: 'active', collegeId: nextCollegeId, grantedBy: req.profile!.id, updatedAt: new Date() },
          });
      } else {
        await db
          .update(userRoles)
          .set({ status: 'revoked', updatedAt: new Date() })
          .where(and(eq(userRoles.userId, targetId), eq(userRoles.role, r)));
      }
    }

    const [updated] = await db
      .update(profiles)
      .set({ role: chosenPrimary, collegeId: nextCollegeId, updatedAt: new Date() })
      .where(eq(profiles.id, targetId))
      .returning();

    await logAudit({
      actorId: req.profile!.id,
      actorEmail: req.profile!.email,
      actorRole: req.profile!.role,
      action: 'user.roles_synced',
      entityType: 'profile',
      entityId: targetId,
      collegeId: nextCollegeId,
      details: { roles: normalizedList, primaryRole: chosenPrimary },
    });

    res.json({ user: updated, authorizedRoles: normalizedList });
  } catch (err) {
    console.error('PUT /api/admin/users/:id/roles failed:', err);
    res.status(500).json({ error: 'Failed to update user roles' });
  }
});

adminRouter.post('/api/admin/college-admins/provision', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const { userId, email, collegeId } = req.body ?? {};
    const targetCollegeId = Number(collegeId);
    if (!Number.isInteger(targetCollegeId) || targetCollegeId <= 0) {
      res.status(400).json({ error: 'Valid collegeId is required.' });
      return;
    }

    const colRows = await db.select().from(colleges).where(eq(colleges.id, targetCollegeId)).limit(1);
    const college = colRows[0];
    if (!college) {
      res.status(404).json({ error: 'College not found.' });
      return;
    }

    let targetProfile: typeof profiles.$inferSelect | undefined;
    if (Number(userId) > 0) {
      const rows = await db.select().from(profiles).where(eq(profiles.id, Number(userId))).limit(1);
      targetProfile = rows[0];
    } else if (typeof email === 'string' && email.trim()) {
      const cleanEmail = email.trim().toLowerCase();
      const allUsers = await db.select().from(profiles);
      targetProfile = allUsers.find((u) => u.email.toLowerCase() === cleanEmail);
    }

    if (!targetProfile) {
      res.status(404).json({ error: 'Target user account not found. Ask the user to sign up once first.' });
      return;
    }

    await db
      .insert(collegeMemberships)
      .values({
        collegeId: targetCollegeId,
        userId: targetProfile.id,
        membershipRole: 'college_admin',
        status: 'approved',
        department: targetProfile.department,
        verificationNote: 'Provisioned directly by Platform Super Admin',
        approvedBy: req.profile!.id,
        approvedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: [collegeMemberships.collegeId, collegeMemberships.userId],
        set: {
          membershipRole: 'college_admin',
          status: 'approved',
          approvedBy: req.profile!.id,
          approvedAt: new Date(),
          updatedAt: new Date(),
        },
      });

    await db
      .insert(userRoles)
      .values({
        userId: targetProfile.id,
        role: 'college_admin',
        collegeId: targetCollegeId,
        status: 'active',
        grantedBy: req.profile!.id,
      })
      .onConflictDoUpdate({
        target: [userRoles.userId, userRoles.role],
        set: { status: 'active', collegeId: targetCollegeId, grantedBy: req.profile!.id, updatedAt: new Date() },
      });

    const nextRole = targetProfile.role === 'platform_admin' ? 'platform_admin' : 'college_admin';
    const [updated] = await db
      .update(profiles)
      .set({
        role: nextRole,
        collegeId: targetCollegeId,
        collegeName: college.name,
        updatedAt: new Date(),
      })
      .where(eq(profiles.id, targetProfile.id))
      .returning();

    await createNotification(
      targetProfile.id,
      'role_update',
      'College Admin Provisioned',
      `You have been provisioned as College Admin for ${college.name}. Use the role switcher to open your institutional console.`,
      '/college-admin/dashboard',
      { sendEmail: true },
    );

    await logAudit({
      actorId: req.profile!.id,
      actorEmail: req.profile!.email,
      actorRole: req.profile!.role,
      action: 'admin.college_admin_provisioned',
      entityType: 'profile',
      entityId: targetProfile.id,
      collegeId: targetCollegeId,
      details: { email: targetProfile.email, collegeName: college.name },
    });

    res.status(201).json({ user: updated, college });
  } catch (err) {
    console.error('POST /api/admin/college-admins/provision failed:', err);
    res.status(500).json({ error: 'Failed to provision College Admin' });
  }
});

adminRouter.patch('/api/admin/users/:id/status', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const targetId = Number(req.params['id']);
    const { accountStatus } = req.body ?? {};
    if (!['active', 'suspended'].includes(accountStatus)) {
      res.status(400).json({ error: 'Account status must be active or suspended' });
      return;
    }
    if (targetId === req.profile!.id && accountStatus === 'suspended') {
      res.status(400).json({ error: 'You cannot suspend your own Platform Admin account.' });
      return;
    }

    const [updated] = await db
      .update(profiles)
      .set({ accountStatus, updatedAt: new Date() })
      .where(eq(profiles.id, targetId))
      .returning();

    await logAudit({
      actorId: req.profile!.id,
      actorEmail: req.profile!.email,
      actorRole: req.profile!.role,
      action: `user.${accountStatus}`,
      entityType: 'profile',
      entityId: targetId,
    });

    res.json({ user: updated });
  } catch (err) {
    console.error('PATCH /api/admin/users/:id/status failed:', err);
    res.status(500).json({ error: 'Failed to update user status' });
  }
});

adminRouter.patch('/api/admin/reports/:id', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const reportId = Number(req.params['id']);
    const { status, adminNotes, removeTarget } = req.body ?? {};
    const rows = await db.select().from(reports).where(eq(reports.id, reportId)).limit(1);
    const rep = rows[0];
    if (!rep) {
      res.status(404).json({ error: 'Report not found' });
      return;
    }

    if (removeTarget) {
      if (rep.targetType === 'resource') {
        await db.delete(studyResources).where(eq(studyResources.id, rep.targetId));
      } else if (rep.targetType === 'project') {
        await db.update(projects).set({ isPublishedToShowcase: false }).where(eq(projects.id, rep.targetId));
      } else if (rep.targetType === 'event') {
        await db.update(events).set({ status: 'Cancelled' }).where(eq(events.id, rep.targetId));
      }
    }

    const [updated] = await db
      .update(reports)
      .set({
        status: ['open', 'resolved', 'dismissed'].includes(status) ? status : 'resolved',
        adminNotes: typeof adminNotes === 'string' ? adminNotes.slice(0, 400) : '',
        resolvedBy: req.profile!.id,
      })
      .where(eq(reports.id, reportId))
      .returning();

    await logAudit({
      actorId: req.profile!.id,
      actorEmail: req.profile!.email,
      actorRole: req.profile!.role,
      action: 'report.resolved',
      entityType: 'report',
      entityId: reportId,
      details: { status: updated.status, removeTarget: Boolean(removeTarget) },
    });

    res.json({ report: updated });
  } catch (err) {
    console.error('PATCH /api/admin/reports/:id failed:', err);
    res.status(500).json({ error: 'Failed to resolve report' });
  }
});

adminRouter.delete('/api/admin/announcements/:id', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    await db.delete(announcements).where(eq(announcements.id, Number(req.params['id'])));
    res.json({ deleted: true });
  } catch (err) {
    console.error('DELETE /api/admin/announcements/:id failed:', err);
    res.status(500).json({ error: 'Failed to delete announcement' });
  }
});

adminRouter.delete('/api/admin/clubs/:id', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    await db.delete(clubs).where(eq(clubs.id, Number(req.params['id'])));
    res.json({ deleted: true });
  } catch (err) {
    console.error('DELETE /api/admin/clubs/:id failed:', err);
    res.status(500).json({ error: 'Failed to delete club' });
  }
});

// CSV Export for Organizers & Admins (strictly scoped by college for non-Platform-Admin)
adminRouter.get('/api/exports/:type', requireAuth, async (req: AuthRequest, res) => {
  try {
    const profile = req.profile!;
    const roleCtx = await getUserRoleContext(profile);
    const isPlatformAdmin = roleCtx.authorizedRoles.includes('platform_admin');
    const isAllowed =
      isPlatformAdmin ||
      roleCtx.authorizedRoles.includes('college_admin') ||
      roleCtx.authorizedRoles.includes('college_organizer') ||
      roleCtx.authorizedRoles.includes('club_coordinator');

    if (!isAllowed) {
      res.status(403).json({ error: 'Forbidden: Organizer or Admin access required for CSV exports' });
      return;
    }

    if (!isPlatformAdmin && !profile.collegeId) {
      res.status(403).json({ error: 'Forbidden: Verified college affiliation required for CSV exports' });
      return;
    }

    const type = req.params['type'];
    const allProfiles = await db.select().from(profiles);
    const profileMap = new Map(allProfiles.map((p) => [p.id, p]));

    let csvRows: string[][] = [];
    if (type === 'events') {
      const evRows = isPlatformAdmin
        ? await db.select().from(events).orderBy(events.eventDate)
        : await db.select().from(events).where(eq(events.collegeId, profile.collegeId!)).orderBy(events.eventDate);
      const filtered =
        !isPlatformAdmin && !roleCtx.authorizedRoles.includes('college_admin') && !roleCtx.authorizedRoles.includes('college_organizer')
          ? evRows.filter((e) => e.clubId && roleCtx.assignedClubIds.includes(e.clubId))
          : evRows;
      csvRows = [
        ['ID', 'Title', 'Category', 'Format', 'Status', 'Event Date', 'Venue', 'Capacity'],
        ...filtered.map((e) => [
          String(e.id),
          e.title,
          e.category,
          e.format,
          e.status,
          e.eventDate,
          e.venue,
          String(e.maxCapacity),
        ]),
      ];
    } else if (type === 'certificates') {
      const certRows = isPlatformAdmin
        ? await db.select().from(certificates).orderBy(desc(certificates.createdAt))
        : await db
            .select()
            .from(certificates)
            .where(eq(certificates.collegeId, profile.collegeId!))
            .orderBy(desc(certificates.createdAt));
      csvRows = [
        ['Certificate Code', 'Recipient Name', 'Event Title', 'College', 'Type', 'Role', 'Issue Date', 'Status'],
        ...certRows.map((c) => [
          c.certificateCode,
          c.recipientName,
          c.eventTitle,
          c.collegeName,
          c.certificateType,
          c.roleOrAchievement,
          c.issueDate,
          c.status,
        ]),
      ];
    } else if (type === 'registrations') {
      const eventId = Number(req.query['eventId']) || 0;
      const collegeEvents = isPlatformAdmin
        ? await db.select().from(events)
        : await db.select().from(events).where(eq(events.collegeId, profile.collegeId!));
      const allowedEventIds = new Set(
        (!isPlatformAdmin && !roleCtx.authorizedRoles.includes('college_admin') && !roleCtx.authorizedRoles.includes('college_organizer')
          ? collegeEvents.filter((e) => e.clubId && roleCtx.assignedClubIds.includes(e.clubId))
          : collegeEvents
        ).map((e) => e.id),
      );

      if (eventId > 0 && !allowedEventIds.has(eventId)) {
        res.status(403).json({ error: 'Forbidden: You cannot export registrations for events outside your college or assigned clubs.' });
        return;
      }

      const rawRegs = eventId
        ? await db.select().from(eventRegistrations).where(eq(eventRegistrations.eventId, eventId))
        : await db.select().from(eventRegistrations);
      const regs = rawRegs.filter((r) => allowedEventIds.has(r.eventId));

      csvRows = [
        ['Registration ID', 'Event ID', 'Ticket Code', 'Student Name', 'Student Email', 'Status', 'Created At'],
        ...regs.map((r) => [
          String(r.id),
          String(r.eventId),
          r.ticketCode,
          profileMap.get(r.userId)?.fullName || 'Student',
          profileMap.get(r.userId)?.email || '',
          r.status,
          r.createdAt.toISOString(),
        ]),
      ];
    } else {
      res.status(400).json({ error: 'Unsupported export type' });
      return;
    }

    const csv = csvRows.map((row) => row.map(escapeCsvCell).join(',')).join('\n');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="campusforge-${type}-${new Date().toISOString().slice(0, 10)}.csv"`);
    res.send(csv);
  } catch (err) {
    console.error('GET /api/exports/:type failed:', err);
    res.status(500).json({ error: 'Failed to export CSV' });
  }
});
