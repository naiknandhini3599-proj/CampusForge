import crypto from 'crypto';
import QRCode from 'qrcode';
import { Router } from 'express';
import { and, desc, eq, ilike, or } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  announcements,
  bookmarks,
  clubMembers,
  clubs,
  colleges,
  eventAttendance,
  eventCategories,
  eventFeedback,
  eventRegistrations,
  events,
  profiles,
} from '../db/schema.ts';
import { ensureSystemTaxonomy } from '../db/seed.ts';
import {
  canManageCollegeEvents,
  canManageEventAction,
  getUserRoleContext,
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

export const eventsAndOperationsRouter = Router();

const PUBLIC_EVENT_STATUSES = ['Published', 'Registration Open', 'Registration Closed', 'Ongoing', 'Completed'];
const ALL_EVENT_STATUSES = [
  'Draft',
  'Pending Approval',
  'Approved',
  'Changes Requested',
  'Rejected',
  'Published',
  'Registration Open',
  'Registration Closed',
  'Ongoing',
  'Completed',
  'Cancelled',
];

eventsAndOperationsRouter.get('/api/categories', async (_req, res) => {
  try {
    await ensureSystemTaxonomy();
    const rows = await db
      .select()
      .from(eventCategories)
      .where(eq(eventCategories.isActive, true))
      .orderBy(eventCategories.sortOrder);
    res.json({ categories: rows });
  } catch (err) {
    console.error('GET /api/categories failed:', err);
    res.status(500).json({ error: 'Failed to load event categories' });
  }
});

// ==================== EVENTS DISCOVERY & MANAGEMENT ====================
eventsAndOperationsRouter.get('/api/events', optionalAuth, async (req: AuthRequest, res) => {
  try {
    await ensureSystemTaxonomy();
    const search = String(req.query['search'] || '').trim();
    const category = String(req.query['category'] || 'All').trim();
    const format = String(req.query['format'] || 'All').trim();
    const collegeIdParam = Number(req.query['collegeId']) || 0;
    const includeManaged = req.query['scope'] === 'managed' && Boolean(req.profile);
    const sort = String(req.query['sort'] || 'date_asc').trim();

    const conditions = [];
    if (category && category !== 'All') conditions.push(eq(events.category, category));
    if (format && format !== 'All') conditions.push(eq(events.format, format as 'Online' | 'Offline' | 'Hybrid'));
    if (collegeIdParam > 0) conditions.push(eq(events.collegeId, collegeIdParam));
    if (search) {
      conditions.push(
        or(
          ilike(events.title, `%${search}%`),
          ilike(events.description, `%${search}%`),
          ilike(events.organizer, `%${search}%`),
          ilike(events.venue, `%${search}%`),
        ),
      );
    }

    const rows =
      conditions.length > 0
        ? await db
            .select()
            .from(events)
            .where(and(...conditions))
            .orderBy(sort === 'date_desc' ? desc(events.eventDate) : events.eventDate)
        : await db
            .select()
            .from(events)
            .orderBy(sort === 'date_desc' ? desc(events.eventDate) : events.eventDate);

    const [allRegs, allAtt, allFeedback, allColleges] = await Promise.all([
      db.select().from(eventRegistrations),
      db.select().from(eventAttendance),
      db.select().from(eventFeedback),
      db.select().from(colleges),
    ]);

    const collegeMap = new Map(allColleges.map((c) => [c.id, c]));
    const userId = req.profile?.id;
    const roleCtx = req.profile ? await getUserRoleContext(req.profile) : null;
    const userRole = roleCtx?.activeRole || null;
    const userBookmarks = userId
      ? await db
          .select()
          .from(bookmarks)
          .where(and(eq(bookmarks.userId, userId), eq(bookmarks.targetType, 'event')))
      : [];
    const bookmarkedIds = new Set(userBookmarks.map((b) => b.targetId));

    const visibleRows = rows.filter((ev) => {
      if (includeManaged && req.profile && roleCtx) {
        if (roleCtx.authorizedRoles.includes('platform_admin')) return true;
        if (userRole === 'college_admin' || (roleCtx.authorizedRoles.includes('college_admin') && userRole !== 'club_coordinator' && userRole !== 'student')) {
          return Boolean(req.profile.collegeId && ev.collegeId === req.profile.collegeId);
        }
        if (userRole === 'college_organizer') {
          return (
            ev.organizerId === req.profile.id ||
            ev.createdBy === req.profile.id ||
            Boolean(req.profile.collegeId && ev.collegeId === req.profile.collegeId)
          );
        }
        if (userRole === 'club_coordinator') {
          return Boolean(ev.clubId && roleCtx.assignedClubIds.includes(ev.clubId));
        }
        return false;
      }
      return PUBLIC_EVENT_STATUSES.includes(ev.status);
    });

    const enriched = visibleRows.map((ev) => {
      const eventRegs = allRegs.filter((r) => r.eventId === ev.id && r.status !== 'cancelled' && r.status !== 'rejected');
      const myReg = userId ? allRegs.find((r) => r.eventId === ev.id && r.userId === userId) : undefined;
      const myAtt = userId ? allAtt.find((a) => a.eventId === ev.id && a.userId === userId) : undefined;
      const evFeedback = allFeedback.filter((f) => f.eventId === ev.id);
      const avgRating =
        evFeedback.length > 0
          ? Number((evFeedback.reduce((sum, f) => sum + f.rating, 0) / evFeedback.length).toFixed(1))
          : null;

      const canAccessOnlineLink =
        userRole === 'platform_admin' ||
        (userId && (ev.organizerId === userId || ev.createdBy === userId)) ||
        (myReg && ['registered', 'approved'].includes(myReg.status));

      const college = ev.collegeId ? collegeMap.get(ev.collegeId) : undefined;

      return {
        ...ev,
        checkInSecret: undefined, // Never expose check-in secret in public listing
        onlineMeetingUrl: canAccessOnlineLink ? ev.onlineMeetingUrl : '',
        onlineAccessNotes: canAccessOnlineLink ? ev.onlineAccessNotes : '',
        collegeName: college?.name || ev.organizer,
        collegeVerified: Boolean(college?.isVerified),
        registeredCount: eventRegs.length,
        attendedCount: allAtt.filter((a) => a.eventId === ev.id && a.status === 'present').length,
        isRegistered: Boolean(myReg && myReg.status !== 'cancelled'),
        registrationStatus: myReg?.status || null,
        ticketCode: myReg?.ticketCode || null,
        attendanceStatus: myAtt?.status || null,
        isBookmarked: bookmarkedIds.has(ev.id),
        averageRating: avgRating,
        feedbackCount: evFeedback.length,
      };
    });

    res.json({ events: enriched });
  } catch (err) {
    console.error('GET /api/events failed:', err);
    res.status(500).json({ error: 'Failed to load events' });
  }
});

eventsAndOperationsRouter.post('/api/events', requireAuth, async (req: AuthRequest, res) => {
  try {
    const profile = req.profile!;
    const b = req.body ?? {};
    const targetCollegeId = Number(b.collegeId) || profile.collegeId || null;
    const targetClubId = Number(b.clubId) > 0 ? Number(b.clubId) : null;

    const authCheck = await canManageEventAction(profile, {
      collegeId: targetCollegeId,
      clubId: targetClubId,
      action: 'create_event',
    });
    if (!authCheck.allowed) {
      res.status(403).json({ error: authCheck.reason || 'Forbidden: Not authorized to create events for this college.' });
      return;
    }

    if (!b.title || !b.eventDate || !b.category) {
      res.status(400).json({ error: 'Event title, category, and date are required.' });
      return;
    }

    const format = ['Online', 'Offline', 'Hybrid'].includes(b.format) ? b.format : 'Offline';
    if ((format === 'Offline' || format === 'Hybrid') && !String(b.venue || '').trim()) {
      res.status(400).json({ error: 'Physical venue is required for Offline and Hybrid events.' });
      return;
    }
    if ((format === 'Online' || format === 'Hybrid') && !sanitizeHttpUrl(b.onlineMeetingUrl)) {
      res.status(400).json({ error: 'Valid HTTPS/HTTP meeting link is required for Online and Hybrid events.' });
      return;
    }

    const requestedStatus = ALL_EVENT_STATUSES.includes(b.status)
      ? b.status
      : authCheck.canPublishDirectly
        ? 'Registration Open'
        : 'Pending Approval';

    // Enforce direct-publish authorization
    if (['Published', 'Registration Open', 'Approved'].includes(requestedStatus)) {
      const pubCheck = await canManageEventAction(profile, {
        collegeId: targetCollegeId,
        clubId: targetClubId,
        action: 'publish_direct',
      });
      if (!pubCheck.allowed) {
        res.status(403).json({
          error:
            pubCheck.reason ||
            'Direct event publishing requires College Admin approval. Save as Draft or Submit for Approval.',
        });
        return;
      }
    }

    const [created] = await db
      .insert(events)
      .values({
        collegeId: targetCollegeId,
        clubId: targetClubId,
        title: String(b.title).trim().slice(0, 180),
        description: String(b.description || '').trim().slice(0, 4000),
        category: String(b.category).trim(),
        format,
        status: requestedStatus,
        eventDate: String(b.eventDate),
        endDate: String(b.endDate || b.eventDate),
        eventTime: String(b.eventTime || '10:00 AM'),
        venue: String(b.venue || (format === 'Online' ? 'Online Virtual Session' : '')).trim().slice(0, 240),
        onlineMeetingUrl: sanitizeHttpUrl(b.onlineMeetingUrl),
        onlineAccessNotes: String(b.onlineAccessNotes || '').trim().slice(0, 500),
        organizer: String(b.organizer || profile.collegeName || profile.fullName).trim().slice(0, 160),
        organizerId: profile.id,
        registrationOpensAt: String(b.registrationOpensAt || '').slice(0, 30),
        registrationDeadline: String(b.registrationDeadline || b.eventDate),
        eligibility: ['all_colleges', 'college_only', 'selected_departments'].includes(b.eligibility)
          ? b.eligibility
          : 'all_colleges',
        eligibilityDetails: String(b.eligibilityDetails || 'Open to registered students').trim().slice(0, 300),
        instructions: String(b.instructions || '').trim().slice(0, 2000),
        contactInfo: String(b.contactInfo || profile.email || '').trim().slice(0, 200),
        volunteerRoleDetails: String(b.volunteerRoleDetails || '').trim().slice(0, 1000),
        imageUrl: sanitizeAssetOrHttpUrl(b.imageUrl) || '/src/assets/images/event_hackathon_arena_1797143777488.jpg',
        maxCapacity: Math.max(1, Math.min(10000, Number(b.maxCapacity) || 150)),
        requiresApproval: Boolean(b.requiresApproval),
        volunteerRecruitmentOpen: Boolean(b.volunteerRecruitmentOpen),
        certificateEnabled: b.certificateEnabled !== false,
        submittedAt: requestedStatus === 'Pending Approval' ? new Date() : null,
        checkInSecret: crypto.randomBytes(16).toString('hex'),
        createdBy: profile.id,
      })
      .returning();

    if (requestedStatus === 'Pending Approval' && targetCollegeId) {
      const collegeAdmins = await db
        .select()
        .from(profiles)
        .where(and(eq(profiles.collegeId, targetCollegeId), eq(profiles.role, 'college_admin')));
      for (const ca of collegeAdmins) {
        await createNotification(
          ca.id,
          'event_approval',
          'Event Submitted for Approval',
          `${profile.fullName} submitted "${created.title}" for College Admin approval.`,
          '/college-admin/approvals',
        );
      }
    }

    await logAudit({
      actorId: profile.id,
      actorEmail: profile.email,
      actorRole: profile.role,
      action: 'event.created',
      entityType: 'event',
      entityId: created.id,
      collegeId: created.collegeId,
      details: { title: created.title, format: created.format, status: created.status, clubId: created.clubId },
    });

    res.status(201).json({ event: { ...created, checkInSecret: undefined } });
  } catch (err) {
    console.error('POST /api/events failed:', err);
    res.status(500).json({ error: 'Failed to create event' });
  }
});

eventsAndOperationsRouter.post('/api/events/:id/submit', requireAuth, async (req: AuthRequest, res) => {
  try {
    const eventId = Number(req.params['id']);
    const profile = req.profile!;
    const existingRows = await db.select().from(events).where(eq(events.id, eventId)).limit(1);
    const existing = existingRows[0];
    if (!existing) {
      res.status(404).json({ error: 'Event not found' });
      return;
    }

    const authCheck = await canManageEventAction(profile, {
      collegeId: existing.collegeId,
      clubId: existing.clubId,
      action: 'edit_event',
    });
    if (!authCheck.allowed) {
      res.status(403).json({ error: authCheck.reason || 'Forbidden' });
      return;
    }

    if (!['Draft', 'Changes Requested', 'Rejected'].includes(existing.status)) {
      res.status(400).json({ error: `Only Draft or Changes Requested events can be submitted (current: ${existing.status}).` });
      return;
    }

    const [updated] = await db
      .update(events)
      .set({ status: 'Pending Approval', submittedAt: new Date(), updatedAt: new Date() })
      .where(eq(events.id, eventId))
      .returning();

    if (existing.collegeId) {
      const collegeAdmins = await db
        .select()
        .from(profiles)
        .where(and(eq(profiles.collegeId, existing.collegeId), eq(profiles.role, 'college_admin')));
      for (const ca of collegeAdmins) {
        await createNotification(
          ca.id,
          'event_approval',
          'Event Awaiting Approval',
          `${profile.fullName} submitted "${updated.title}" for College Admin review.`,
          '/college-admin/approvals',
        );
      }
    }

    await logAudit({
      actorId: profile.id,
      actorEmail: profile.email,
      actorRole: profile.role,
      action: 'event.submitted_for_approval',
      entityType: 'event',
      entityId: eventId,
      collegeId: existing.collegeId,
    });

    res.json({ event: { ...updated, checkInSecret: undefined } });
  } catch (err) {
    console.error('POST /api/events/:id/submit failed:', err);
    res.status(500).json({ error: 'Failed to submit event for approval' });
  }
});

eventsAndOperationsRouter.put('/api/events/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const eventId = Number(req.params['id']);
    const profile = req.profile!;
    const existingRows = await db.select().from(events).where(eq(events.id, eventId)).limit(1);
    const existing = existingRows[0];
    if (!existing) {
      res.status(404).json({ error: 'Event not found' });
      return;
    }

    const authCheck = await canManageEventAction(profile, {
      collegeId: existing.collegeId,
      clubId: existing.clubId,
      action: 'edit_event',
    });
    if (!authCheck.allowed) {
      res.status(403).json({ error: authCheck.reason || 'Forbidden' });
      return;
    }

    const b = req.body ?? {};
    const nextStatus = ALL_EVENT_STATUSES.includes(b.status) ? b.status : existing.status;
    const isPublishingTransition =
      ['Published', 'Registration Open', 'Approved'].includes(nextStatus) &&
      !['Approved', 'Published', 'Registration Open', 'Registration Closed', 'Ongoing', 'Completed'].includes(existing.status);

    if (isPublishingTransition) {
      const pubCheck = await canManageEventAction(profile, {
        collegeId: existing.collegeId,
        clubId: existing.clubId,
        action: 'publish_direct',
      });
      if (!pubCheck.allowed) {
        res.status(403).json({
          error:
            pubCheck.reason ||
            'Cannot publish directly without College Admin approval. Submit for approval instead.',
        });
        return;
      }
    }

    const [updated] = await db
      .update(events)
      .set({
        title: typeof b.title === 'string' && b.title.trim() ? b.title.trim().slice(0, 180) : existing.title,
        description: typeof b.description === 'string' ? b.description.trim().slice(0, 4000) : existing.description,
        category: typeof b.category === 'string' ? b.category.trim() : existing.category,
        format: ['Online', 'Offline', 'Hybrid'].includes(b.format) ? b.format : existing.format,
        status: nextStatus,
        eventDate: typeof b.eventDate === 'string' ? b.eventDate : existing.eventDate,
        endDate: typeof b.endDate === 'string' ? b.endDate : existing.endDate,
        eventTime: typeof b.eventTime === 'string' ? b.eventTime : existing.eventTime,
        venue: typeof b.venue === 'string' ? b.venue.trim().slice(0, 240) : existing.venue,
        onlineMeetingUrl:
          typeof b.onlineMeetingUrl === 'string' ? sanitizeHttpUrl(b.onlineMeetingUrl) : existing.onlineMeetingUrl,
        onlineAccessNotes:
          typeof b.onlineAccessNotes === 'string' ? b.onlineAccessNotes.trim().slice(0, 500) : existing.onlineAccessNotes,
        registrationOpensAt:
          typeof b.registrationOpensAt === 'string' ? b.registrationOpensAt.slice(0, 30) : existing.registrationOpensAt,
        registrationDeadline:
          typeof b.registrationDeadline === 'string' ? b.registrationDeadline : existing.registrationDeadline,
        eligibilityDetails:
          typeof b.eligibilityDetails === 'string' ? b.eligibilityDetails.trim().slice(0, 300) : existing.eligibilityDetails,
        instructions:
          typeof b.instructions === 'string' ? b.instructions.trim().slice(0, 2000) : existing.instructions,
        contactInfo:
          typeof b.contactInfo === 'string' ? b.contactInfo.trim().slice(0, 200) : existing.contactInfo,
        volunteerRoleDetails:
          typeof b.volunteerRoleDetails === 'string' ? b.volunteerRoleDetails.trim().slice(0, 1000) : existing.volunteerRoleDetails,
        cancellationReason:
          nextStatus === 'Cancelled' && typeof b.cancellationReason === 'string'
            ? b.cancellationReason.trim().slice(0, 400)
            : existing.cancellationReason,
        submittedAt:
          nextStatus === 'Pending Approval' && existing.status !== 'Pending Approval'
            ? new Date()
            : existing.submittedAt,
        maxCapacity:
          b.maxCapacity !== undefined ? Math.max(1, Math.min(10000, Number(b.maxCapacity) || 150)) : existing.maxCapacity,
        requiresApproval:
          typeof b.requiresApproval === 'boolean' ? b.requiresApproval : existing.requiresApproval,
        volunteerRecruitmentOpen:
          typeof b.volunteerRecruitmentOpen === 'boolean'
            ? b.volunteerRecruitmentOpen
            : existing.volunteerRecruitmentOpen,
        certificateEnabled:
          typeof b.certificateEnabled === 'boolean' ? b.certificateEnabled : existing.certificateEnabled,
        imageUrl: typeof b.imageUrl === 'string' ? sanitizeAssetOrHttpUrl(b.imageUrl) || existing.imageUrl : existing.imageUrl,
        updatedAt: new Date(),
      })
      .where(eq(events.id, eventId))
      .returning();

    await logAudit({
      actorId: profile.id,
      actorEmail: profile.email,
      actorRole: profile.role,
      action: 'event.updated',
      entityType: 'event',
      entityId: eventId,
      collegeId: existing.collegeId,
      details: { status: updated.status },
    });

    res.json({ event: { ...updated, checkInSecret: undefined } });
  } catch (err) {
    console.error('PUT /api/events/:id failed:', err);
    res.status(500).json({ error: 'Failed to update event' });
  }
});

eventsAndOperationsRouter.delete('/api/events/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const eventId = Number(req.params['id']);
    const profile = req.profile!;
    const existingRows = await db.select().from(events).where(eq(events.id, eventId)).limit(1);
    const existing = existingRows[0];
    if (!existing) {
      res.status(404).json({ error: 'Event not found' });
      return;
    }

    const authCheck = await canManageEventAction(profile, {
      collegeId: existing.collegeId,
      clubId: existing.clubId,
      action: 'delete_event',
    });
    if (!authCheck.allowed) {
      res.status(403).json({ error: authCheck.reason || 'Forbidden' });
      return;
    }

    await db.delete(events).where(eq(events.id, eventId));
    await logAudit({
      actorId: profile.id,
      actorEmail: profile.email,
      actorRole: profile.role,
      action: 'event.deleted',
      entityType: 'event',
      entityId: eventId,
      collegeId: existing.collegeId,
    });
    res.json({ deleted: true });
  } catch (err) {
    console.error('DELETE /api/events/:id failed:', err);
    res.status(500).json({ error: 'Failed to delete event' });
  }
});

// ==================== DEDICATED ROLE OVERVIEWS ====================
eventsAndOperationsRouter.get(
  '/api/organizer/overview',
  requireAuth,
  requireRole('college_organizer', 'college_admin', 'platform_admin'),
  async (req: AuthRequest, res) => {
    try {
      const profile = req.profile!;
      const roleCtx = await getUserRoleContext(profile);
      const isPlatformAdmin = roleCtx.authorizedRoles.includes('platform_admin');

      const [allEvents, allRegs, allAtt, allFeedback, allAnns, myClubs] = await Promise.all([
        db.select().from(events).orderBy(desc(events.createdAt)),
        db.select().from(eventRegistrations),
        db.select().from(eventAttendance),
        db.select().from(eventFeedback),
        db.select().from(announcements).orderBy(desc(announcements.createdAt)),
        profile.collegeId
          ? db.select().from(clubs).where(eq(clubs.collegeId, profile.collegeId)).orderBy(clubs.name)
          : db.select().from(clubs).orderBy(clubs.name),
      ]);

      const managedEvents = allEvents.filter((ev) => {
        if (isPlatformAdmin) return true;
        if (profile.collegeId && ev.collegeId === profile.collegeId) return true;
        return ev.organizerId === profile.id || ev.createdBy === profile.id;
      });
      const managedIds = new Set(managedEvents.map((e) => e.id));

      const perms = roleCtx.organizerPermissions || {
        canCreateEvents: true,
        canPublishDirectly: isPlatformAdmin || roleCtx.authorizedRoles.includes('college_admin'),
        canManageVolunteers: true,
        canIssueCertificates: true,
        canManageClubs: false,
        canVerifyAttendance: true,
        isFacultyCoordinator: false,
        status: 'active',
      };

      res.json({
        permissions: perms,
        clubs: myClubs,
        announcements: isPlatformAdmin
          ? allAnns
          : allAnns.filter((a) => (profile.collegeId && a.collegeId === profile.collegeId) || a.createdBy === profile.id),
        stats: {
          totalEvents: managedEvents.length,
          publishedEvents: managedEvents.filter((e) => PUBLIC_EVENT_STATUSES.includes(e.status)).length,
          draftsCount: managedEvents.filter((e) => e.status === 'Draft').length,
          pendingApprovalCount: managedEvents.filter((e) => e.status === 'Pending Approval' || e.status === 'Changes Requested').length,
          totalRegistrations: allRegs.filter((r) => managedIds.has(r.eventId) && r.status !== 'cancelled').length,
          totalAttended: allAtt.filter((a) => managedIds.has(a.eventId) && a.status === 'present').length,
          feedbackCount: allFeedback.filter((f) => managedIds.has(f.eventId)).length,
        },
      });
    } catch (err) {
      console.error('GET /api/organizer/overview failed:', err);
      res.status(500).json({ error: 'Failed to load organizer overview' });
    }
  },
);

eventsAndOperationsRouter.get(
  '/api/club/overview',
  requireAuth,
  requireRole('club_coordinator', 'college_admin', 'platform_admin'),
  async (req: AuthRequest, res) => {
    try {
      const profile = req.profile!;
      const roleCtx = await getUserRoleContext(profile);
      const isPlatformAdmin = roleCtx.authorizedRoles.includes('platform_admin');
      const isCollegeAdmin = roleCtx.authorizedRoles.includes('college_admin');

      const [allClubs, allMembers, allEvents, allAnns, allProfiles, allColleges] = await Promise.all([
        db.select().from(clubs).orderBy(clubs.name),
        db.select().from(clubMembers),
        db.select().from(events).orderBy(desc(events.createdAt)),
        db.select().from(announcements).orderBy(desc(announcements.createdAt)),
        db.select().from(profiles),
        db.select().from(colleges),
      ]);

      const managedClubs = allClubs.filter((c) => {
        if (isPlatformAdmin) return true;
        if (roleCtx.assignedClubIds.includes(c.id)) return true;
        if (isCollegeAdmin && profile.collegeId && c.collegeId === profile.collegeId) return true;
        return false;
      });
      const managedClubIds = new Set(managedClubs.map((c) => c.id));
      const profileMap = new Map(allProfiles.map((p) => [p.id, p]));
      const collegeMap = new Map(allColleges.map((c) => [c.id, c]));

      const clubEvents = allEvents.filter((e) => e.clubId && managedClubIds.has(e.clubId));
      const clubAnnouncements = allAnns.filter((a) => a.clubId && managedClubIds.has(a.clubId));

      res.json({
        canPublishDirectly: Boolean(
          isPlatformAdmin ||
            isCollegeAdmin ||
            (roleCtx.organizerPermissions?.status === 'active' && roleCtx.organizerPermissions?.canPublishDirectly),
        ),
        clubs: managedClubs.map((c) => {
          const members = allMembers.filter((m) => m.clubId === c.id);
          return {
            ...c,
            collegeName: c.collegeId ? collegeMap.get(c.collegeId)?.name || '' : '',
            memberCount: members.filter((m) => m.status === 'active').length,
            pendingCount: members.filter((m) => m.status === 'pending').length,
            membersList: members.map((m) => ({
              ...m,
              userName: profileMap.get(m.userId)?.fullName || 'Student',
              userEmail: profileMap.get(m.userId)?.email || '',
              department: profileMap.get(m.userId)?.department || '',
            })),
          };
        }),
        events: clubEvents.map((e) => ({ ...e, checkInSecret: undefined })),
        announcements: clubAnnouncements,
      });
    } catch (err) {
      console.error('GET /api/club/overview failed:', err);
      res.status(500).json({ error: 'Failed to load Club Coordinator workspace' });
    }
  },
);

// ==================== EVENT REGISTRATIONS & ATTENDANCE ====================
eventsAndOperationsRouter.post('/api/events/:id/register', requireAuth, async (req: AuthRequest, res) => {
  try {
    const eventId = Number(req.params['id']);
    const profile = req.profile!;
    const { notes, teamName } = req.body ?? {};
    if (!Number.isInteger(eventId) || eventId <= 0) {
      res.status(400).json({ error: 'Invalid event ID' });
      return;
    }

    const eventRows = await db.select().from(events).where(eq(events.id, eventId)).limit(1);
    const event = eventRows[0];
    if (!event) {
      res.status(404).json({ error: 'Event not found' });
      return;
    }

    if (!['Published', 'Registration Open'].includes(event.status)) {
      res.status(400).json({ error: `Registrations are not open (status: ${event.status}).` });
      return;
    }

    if (event.eligibility === 'college_only' && event.collegeId && profile.collegeId !== event.collegeId) {
      res.status(403).json({ error: 'This event is restricted to students from the hosting college.' });
      return;
    }

    const today = new Date().toISOString().slice(0, 10);
    if (event.registrationDeadline && event.registrationDeadline < today) {
      res.status(400).json({ error: 'Registration deadline for this event has passed.' });
      return;
    }

    const existing = await db
      .select()
      .from(eventRegistrations)
      .where(and(eq(eventRegistrations.eventId, eventId), eq(eventRegistrations.userId, profile.id)))
      .limit(1);

    if (existing[0] && existing[0].status !== 'cancelled') {
      res.status(409).json({ error: 'You are already registered for this event' });
      return;
    }

    const activeRegs = await db.select().from(eventRegistrations).where(eq(eventRegistrations.eventId, eventId));
    const occupiedCount = activeRegs.filter((r) => ['registered', 'approved', 'pending_approval'].includes(r.status)).length;
    if (occupiedCount >= event.maxCapacity) {
      res.status(400).json({ error: 'This event has reached full capacity' });
      return;
    }

    const nextStatus = event.requiresApproval ? 'pending_approval' : 'registered';
    const ticketCode = `TKT-${eventId}-${profile.id}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

    const [reg] = existing[0]
      ? await db
          .update(eventRegistrations)
          .set({
            status: nextStatus,
            notes: typeof notes === 'string' ? notes.trim().slice(0, 400) : '',
            teamName: typeof teamName === 'string' ? teamName.trim().slice(0, 120) : '',
            ticketCode,
            updatedAt: new Date(),
          })
          .where(eq(eventRegistrations.id, existing[0].id))
          .returning()
      : await db
          .insert(eventRegistrations)
          .values({
            eventId,
            userId: profile.id,
            status: nextStatus,
            notes: typeof notes === 'string' ? notes.trim().slice(0, 400) : '',
            teamName: typeof teamName === 'string' ? teamName.trim().slice(0, 120) : '',
            ticketCode,
          })
          .returning();

    await createNotification(
      profile.id,
      'event',
      nextStatus === 'pending_approval' ? 'Registration Submitted for Review' : 'Event Registration Confirmed',
      `Your registration (${ticketCode}) for ${event.title} is ${nextStatus.replace('_', ' ')}.`,
      '/campus',
      { sendEmail: true },
    );

    res.status(201).json({ registered: true, registration: reg });
  } catch (err) {
    console.error('POST /api/events/:id/register failed:', err);
    res.status(500).json({ error: 'Failed to register for event' });
  }
});

eventsAndOperationsRouter.delete('/api/events/:id/register', requireAuth, async (req: AuthRequest, res) => {
  try {
    const eventId = Number(req.params['id']);
    await db
      .update(eventRegistrations)
      .set({ status: 'cancelled', updatedAt: new Date() })
      .where(and(eq(eventRegistrations.eventId, eventId), eq(eventRegistrations.userId, req.profile!.id)));
    res.json({ registered: false });
  } catch (err) {
    console.error('DELETE /api/events/:id/register failed:', err);
    res.status(500).json({ error: 'Failed to cancel registration' });
  }
});

eventsAndOperationsRouter.get('/api/events/:id/registrations', requireAuth, async (req: AuthRequest, res) => {
  try {
    const eventId = Number(req.params['id']);
    const eventRows = await db.select().from(events).where(eq(events.id, eventId)).limit(1);
    const event = eventRows[0];
    if (!event) {
      res.status(404).json({ error: 'Event not found' });
      return;
    }

    const authCheck = await canManageEventAction(req.profile!, {
      collegeId: event.collegeId,
      clubId: event.clubId,
      action: 'manage_registrations',
    });
    if (!authCheck.allowed) {
      res.status(403).json({ error: authCheck.reason || 'Forbidden' });
      return;
    }

    const [regs, attRows, allProfiles] = await Promise.all([
      db.select().from(eventRegistrations).where(eq(eventRegistrations.eventId, eventId)).orderBy(desc(eventRegistrations.createdAt)),
      db.select().from(eventAttendance).where(eq(eventAttendance.eventId, eventId)),
      db.select().from(profiles),
    ]);

    const profileMap = new Map(allProfiles.map((p) => [p.id, p]));
    const attMap = new Map(attRows.map((a) => [a.userId, a]));

    res.json({
      event: { ...event, checkInSecret: undefined },
      registrations: regs.map((r) => {
        const u = profileMap.get(r.userId);
        const att = attMap.get(r.userId);
        return {
          ...r,
          studentName: u?.fullName || 'Student',
          studentEmail: u?.email || '',
          studentCollege: u?.collegeName || '',
          department: u?.department || '',
          attendanceStatus: att?.status || 'unmarked',
          checkInMethod: att?.checkInMethod || null,
          checkedInAt: att?.checkedInAt || null,
        };
      }),
    });
  } catch (err) {
    console.error('GET /api/events/:id/registrations failed:', err);
    res.status(500).json({ error: 'Failed to load event registrations' });
  }
});

eventsAndOperationsRouter.patch('/api/events/:id/registrations/:regId', requireAuth, async (req: AuthRequest, res) => {
  try {
    const eventId = Number(req.params['id']);
    const regId = Number(req.params['regId']);
    const { status } = req.body ?? {};
    if (!['approved', 'rejected', 'waitlisted'].includes(status)) {
      res.status(400).json({ error: 'Invalid status' });
      return;
    }

    const eventRows = await db.select().from(events).where(eq(events.id, eventId)).limit(1);
    const event = eventRows[0];
    if (!event) {
      res.status(404).json({ error: 'Event not found' });
      return;
    }

    const authCheck = await canManageEventAction(req.profile!, {
      collegeId: event.collegeId,
      clubId: event.clubId,
      action: 'manage_registrations',
    });
    if (!authCheck.allowed) {
      res.status(403).json({ error: authCheck.reason || 'Forbidden' });
      return;
    }

    const [updated] = await db
      .update(eventRegistrations)
      .set({ status, reviewedBy: req.profile!.id, reviewedAt: new Date(), updatedAt: new Date() })
      .where(and(eq(eventRegistrations.id, regId), eq(eventRegistrations.eventId, eventId)))
      .returning();

    if (updated) {
      await createNotification(
        updated.userId,
        'event',
        `Event Registration ${status === 'approved' ? 'Approved' : status === 'rejected' ? 'Declined' : 'Waitlisted'}`,
        `Your registration for ${event.title} is now ${status}.`,
        '/campus',
        { sendEmail: true },
      );
    }

    res.json({ registration: updated });
  } catch (err) {
    console.error('PATCH /api/events/:id/registrations/:regId failed:', err);
    res.status(500).json({ error: 'Failed to update registration status' });
  }
});

// QR Check-In Payload & Attendance Verification
eventsAndOperationsRouter.get('/api/events/:id/qr-checkin', requireAuth, async (req: AuthRequest, res) => {
  try {
    const eventId = Number(req.params['id']);
    const profile = req.profile!;
    const eventRows = await db.select().from(events).where(eq(events.id, eventId)).limit(1);
    const event = eventRows[0];
    if (!event) {
      res.status(404).json({ error: 'Event not found' });
      return;
    }

    const authCheck = await canManageEventAction(profile, {
      collegeId: event.collegeId,
      clubId: event.clubId,
      action: 'verify_attendance',
    });
    if (authCheck.allowed) {
      const secret = event.checkInSecret || crypto.randomBytes(16).toString('hex');
      if (!event.checkInSecret) {
        await db.update(events).set({ checkInSecret: secret }).where(eq(events.id, eventId));
      }
      const qrPayload = JSON.stringify({ type: 'campusforge_event_checkin', eventId, secret });
      const qrDataUrl = await QRCode.toDataURL(qrPayload, { width: 220, margin: 1 });
      res.json({ role: 'organizer', eventId, checkInCode: secret, qrPayload, qrDataUrl });
      return;
    }

    const regRows = await db
      .select()
      .from(eventRegistrations)
      .where(and(eq(eventRegistrations.eventId, eventId), eq(eventRegistrations.userId, profile.id)))
      .limit(1);
    const reg = regRows[0];
    if (!reg || !['registered', 'approved'].includes(reg.status)) {
      res.status(403).json({ error: 'Active registration required to view check-in pass' });
      return;
    }
    const qrPayload = JSON.stringify({ type: 'campusforge_ticket', eventId, ticketCode: reg.ticketCode });
    const qrDataUrl = await QRCode.toDataURL(qrPayload, { width: 200, margin: 1 });
    res.json({ role: 'participant', eventId, ticketCode: reg.ticketCode, qrPayload, qrDataUrl });
  } catch (err) {
    console.error('GET /api/events/:id/qr-checkin failed:', err);
    res.status(500).json({ error: 'Failed to generate QR pass' });
  }
});

eventsAndOperationsRouter.post('/api/events/:id/checkin', requireAuth, async (req: AuthRequest, res) => {
  try {
    const eventId = Number(req.params['id']);
    const profile = req.profile!;
    const { userId, ticketCode, checkInCode, status, checkInMethod } = req.body ?? {};

    const eventRows = await db.select().from(events).where(eq(events.id, eventId)).limit(1);
    const event = eventRows[0];
    if (!event) {
      res.status(404).json({ error: 'Event not found' });
      return;
    }

    // Mode 1: Organizer manual / ticket scan verification
    const authCheck = await canManageEventAction(profile, {
      collegeId: event.collegeId,
      clubId: event.clubId,
      action: 'verify_attendance',
    });
    if (authCheck.allowed && (userId || ticketCode)) {
      let regRows = userId
        ? await db
            .select()
            .from(eventRegistrations)
            .where(and(eq(eventRegistrations.eventId, eventId), eq(eventRegistrations.userId, Number(userId))))
            .limit(1)
        : await db
            .select()
            .from(eventRegistrations)
            .where(and(eq(eventRegistrations.eventId, eventId), eq(eventRegistrations.ticketCode, String(ticketCode).trim())))
            .limit(1);

      const reg = regRows[0];
      if (!reg || !['registered', 'approved'].includes(reg.status)) {
        res.status(400).json({ error: 'No active approved registration found for this participant.' });
        return;
      }

      const nextStatus = ['present', 'absent', 'excused'].includes(status) ? status : 'present';
      const [att] = await db
        .insert(eventAttendance)
        .values({
          eventId,
          userId: reg.userId,
          registrationId: reg.id,
          status: nextStatus,
          checkInMethod: ticketCode ? 'qr' : checkInMethod || 'organizer_manual',
          checkInToken: reg.ticketCode,
          verifiedBy: profile.id,
        })
        .onConflictDoUpdate({
          target: [eventAttendance.eventId, eventAttendance.userId],
          set: {
            status: nextStatus,
            checkInMethod: ticketCode ? 'qr' : checkInMethod || 'organizer_manual',
            verifiedBy: profile.id,
            checkedInAt: new Date(),
          },
        })
        .returning();

      res.json({ attendance: att });
      return;
    }

    // Mode 2: Student self QR check-in or online session join attendance
    const regRows = await db
      .select()
      .from(eventRegistrations)
      .where(and(eq(eventRegistrations.eventId, eventId), eq(eventRegistrations.userId, profile.id)))
      .limit(1);
    const reg = regRows[0];
    if (!reg || !['registered', 'approved'].includes(reg.status)) {
      res.status(403).json({ error: 'Only registered/approved participants can check in.' });
      return;
    }

    if (checkInMethod === 'online_join') {
      if (event.format === 'Offline') {
        res.status(400).json({ error: 'Online join check-in is only valid for Online or Hybrid events.' });
        return;
      }
      const [att] = await db
        .insert(eventAttendance)
        .values({
          eventId,
          userId: profile.id,
          registrationId: reg.id,
          status: 'present',
          checkInMethod: 'online_join',
          checkInToken: reg.ticketCode,
        })
        .onConflictDoUpdate({
          target: [eventAttendance.eventId, eventAttendance.userId],
          set: { status: 'present', checkInMethod: 'online_join', checkedInAt: new Date() },
        })
        .returning();
      res.json({ attendance: att });
      return;
    }

    if (!checkInCode || !event.checkInSecret || String(checkInCode).trim() !== event.checkInSecret) {
      res.status(400).json({ error: 'Invalid event QR check-in code.' });
      return;
    }

    const [att] = await db
      .insert(eventAttendance)
      .values({
        eventId,
        userId: profile.id,
        registrationId: reg.id,
        status: 'present',
        checkInMethod: 'qr',
        checkInToken: String(checkInCode).trim(),
      })
      .onConflictDoUpdate({
        target: [eventAttendance.eventId, eventAttendance.userId],
        set: { status: 'present', checkInMethod: 'qr', checkedInAt: new Date() },
      })
      .returning();

    res.json({ attendance: att });
  } catch (err) {
    console.error('POST /api/events/:id/checkin failed:', err);
    res.status(500).json({ error: 'Failed to record attendance' });
  }
});

// Event Feedback
eventsAndOperationsRouter.post('/api/events/:id/feedback', requireAuth, async (req: AuthRequest, res) => {
  try {
    const eventId = Number(req.params['id']);
    const profile = req.profile!;
    const { rating, comment, wouldRecommend } = req.body ?? {};
    const numRating = Number(rating);
    if (!Number.isInteger(numRating) || numRating < 1 || numRating > 5) {
      res.status(400).json({ error: 'Rating must be between 1 and 5.' });
      return;
    }

    const regRows = await db
      .select()
      .from(eventRegistrations)
      .where(and(eq(eventRegistrations.eventId, eventId), eq(eventRegistrations.userId, profile.id)))
      .limit(1);
    if (!regRows[0] || regRows[0].status === 'cancelled') {
      res.status(403).json({ error: 'Only registered participants can submit feedback.' });
      return;
    }

    const [saved] = await db
      .insert(eventFeedback)
      .values({
        eventId,
        userId: profile.id,
        rating: numRating,
        comment: typeof comment === 'string' ? comment.trim().slice(0, 1000) : '',
        wouldRecommend: wouldRecommend !== false,
      })
      .onConflictDoUpdate({
        target: [eventFeedback.eventId, eventFeedback.userId],
        set: {
          rating: numRating,
          comment: typeof comment === 'string' ? comment.trim().slice(0, 1000) : '',
          wouldRecommend: wouldRecommend !== false,
        },
      })
      .returning();

    res.status(201).json({ feedback: saved });
  } catch (err) {
    console.error('POST /api/events/:id/feedback failed:', err);
    res.status(500).json({ error: 'Failed to submit event feedback' });
  }
});

// ==================== CLUBS & COORDINATOR MANAGEMENT ====================
eventsAndOperationsRouter.get('/api/clubs', optionalAuth, async (req: AuthRequest, res) => {
  try {
    const category = String(req.query['category'] || 'All').trim();
    const search = String(req.query['search'] || '').trim();
    const collegeIdParam = Number(req.query['collegeId']) || 0;

    const conditions = [];
    if (category && category !== 'All') conditions.push(eq(clubs.category, category));
    if (collegeIdParam > 0) conditions.push(eq(clubs.collegeId, collegeIdParam));
    if (search) conditions.push(or(ilike(clubs.name, `%${search}%`), ilike(clubs.description, `%${search}%`)));

    const [rows, allMembers, allColleges, allProfiles] = await Promise.all([
      conditions.length > 0 ? db.select().from(clubs).where(and(...conditions)).orderBy(clubs.name) : db.select().from(clubs).orderBy(clubs.name),
      db.select().from(clubMembers),
      db.select().from(colleges),
      db.select().from(profiles),
    ]);

    const collegeMap = new Map(allColleges.map((c) => [c.id, c]));
    const profileMap = new Map(allProfiles.map((p) => [p.id, p]));
    const userId = req.profile?.id;

    const roleCtx = req.profile ? await getUserRoleContext(req.profile) : null;
    const enriched = rows.map((c) => {
      const members = allMembers.filter((m) => m.clubId === c.id);
      const myMembership = userId ? members.find((m) => m.userId === userId) : undefined;
      const canCoordinate =
        Boolean(roleCtx && roleCtx.assignedClubIds.includes(c.id)) ||
        Boolean(roleCtx && roleCtx.authorizedRoles.includes('platform_admin')) ||
        Boolean(roleCtx && roleCtx.authorizedRoles.includes('college_admin') && req.profile?.collegeId === c.collegeId);

      return {
        ...c,
        collegeName: c.collegeId ? collegeMap.get(c.collegeId)?.name || '' : '',
        memberCount: members.filter((m) => m.status === 'active').length,
        pendingCount: members.filter((m) => m.status === 'pending').length,
        membershipStatus: myMembership ? myMembership.status : null,
        canManage: canCoordinate,
        membersList: canCoordinate
          ? members.map((m) => ({
              ...m,
              userName: profileMap.get(m.userId)?.fullName || 'Student',
              userEmail: profileMap.get(m.userId)?.email || '',
            }))
          : [],
      };
    });

    res.json({ clubs: enriched });
  } catch (err) {
    console.error('GET /api/clubs failed:', err);
    res.status(500).json({ error: 'Failed to load clubs' });
  }
});

eventsAndOperationsRouter.post('/api/clubs', requireAuth, async (req: AuthRequest, res) => {
  try {
    const profile = req.profile!;
    const roleCtx = await getUserRoleContext(profile);
    const b = req.body ?? {};
    const targetCollegeId =
      roleCtx.authorizedRoles.includes('platform_admin')
        ? Number(b.collegeId) || profile.collegeId || null
        : profile.collegeId || null;

    const canManageClubsPerm = Boolean(
      roleCtx.organizerPermissions?.status === 'active' && roleCtx.organizerPermissions?.canManageClubs,
    );
    const isAllowed =
      roleCtx.authorizedRoles.includes('platform_admin') ||
      (await isCollegeAdminFor(profile, targetCollegeId)) ||
      (canManageClubsPerm && targetCollegeId === profile.collegeId);

    if (!isAllowed) {
      res.status(403).json({ error: 'Only verified College Admins, authorized club managers, or Platform Admins can create clubs.' });
      return;
    }

    if (!b.name || !b.description) {
      res.status(400).json({ error: 'Club name and description are required.' });
      return;
    }

    const coordinatorId = Number(b.coordinatorId) || profile.id;
    const [created] = await db
      .insert(clubs)
      .values({
        collegeId: targetCollegeId,
        name: String(b.name).trim().slice(0, 140),
        category: String(b.category || 'Technical Clubs'),
        description: String(b.description).trim(),
        activities: Array.isArray(b.activities) ? b.activities.map(String) : [],
        meetingSchedule: String(b.meetingSchedule || ''),
        presidentName: String(b.presidentName || profile.fullName),
        coordinatorId,
        imageUrl: sanitizeAssetOrHttpUrl(b.imageUrl) || '/src/assets/images/hero_campus_innovation_1797143775478.jpg',
        createdBy: profile.id,
      })
      .returning();

    await db
      .insert(clubMembers)
      .values({ clubId: created.id, userId: coordinatorId, status: 'active', role: 'coordinator' })
      .onConflictDoUpdate({
        target: [clubMembers.clubId, clubMembers.userId],
        set: { status: 'active', role: 'coordinator', updatedAt: new Date() },
      });

    res.status(201).json({ club: created });
  } catch (err) {
    console.error('POST /api/clubs failed:', err);
    res.status(500).json({ error: 'Failed to create club' });
  }
});

eventsAndOperationsRouter.put('/api/clubs/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const clubId = Number(req.params['id']);
    const profile = req.profile!;
    const roleCtx = await getUserRoleContext(profile);
    const clubRows = await db.select().from(clubs).where(eq(clubs.id, clubId)).limit(1);
    const club = clubRows[0];
    if (!club) {
      res.status(404).json({ error: 'Club not found' });
      return;
    }

    const canManage =
      roleCtx.authorizedRoles.includes('platform_admin') ||
      roleCtx.assignedClubIds.includes(clubId) ||
      (await isCollegeAdminFor(profile, club.collegeId));

    if (!canManage) {
      res.status(403).json({ error: 'Only assigned Club Coordinators or College Admins can edit this club.' });
      return;
    }

    const b = req.body ?? {};
    const [updated] = await db
      .update(clubs)
      .set({
        name: b.name ? String(b.name).trim().slice(0, 140) : club.name,
        category: b.category ? String(b.category) : club.category,
        description: b.description ? String(b.description).trim() : club.description,
        activities: Array.isArray(b.activities) ? b.activities.map(String) : club.activities,
        meetingSchedule: b.meetingSchedule !== undefined ? String(b.meetingSchedule) : club.meetingSchedule,
        presidentName: b.presidentName !== undefined ? String(b.presidentName) : club.presidentName,
        imageUrl: b.imageUrl ? sanitizeAssetOrHttpUrl(b.imageUrl) || club.imageUrl : club.imageUrl,
        updatedAt: new Date(),
      })
      .where(eq(clubs.id, clubId))
      .returning();

    res.json({ club: updated });
  } catch (err) {
    console.error('PUT /api/clubs/:id failed:', err);
    res.status(500).json({ error: 'Failed to update club' });
  }
});

eventsAndOperationsRouter.post('/api/clubs/:id/join', requireAuth, async (req: AuthRequest, res) => {
  try {
    const clubId = Number(req.params['id']);
    const userId = req.profile!.id;
    const { joinMessage, role } = req.body ?? {};
    const clubRows = await db.select().from(clubs).where(eq(clubs.id, clubId)).limit(1);
    const club = clubRows[0];
    if (!club) {
      res.status(404).json({ error: 'Club not found' });
      return;
    }

    await db
      .insert(clubMembers)
      .values({
        clubId,
        userId,
        status: 'pending',
        role: role === 'volunteer' ? 'volunteer' : 'member',
        joinMessage: typeof joinMessage === 'string' ? joinMessage.trim().slice(0, 300) : '',
      })
      .onConflictDoUpdate({
        target: [clubMembers.clubId, clubMembers.userId],
        set: { status: 'pending', updatedAt: new Date() },
      });

    if (club.coordinatorId) {
      await createNotification(
        club.coordinatorId,
        'club',
        'New Club Membership Request',
        `${req.profile!.fullName} requested to join ${club.name}.`,
        '/club/requests',
      );
    }

    res.status(201).json({ status: 'pending' });
  } catch (err) {
    console.error('POST /api/clubs/:id/join failed:', err);
    res.status(500).json({ error: 'Failed to submit club join request' });
  }
});

eventsAndOperationsRouter.patch('/api/clubs/:id/members/:memberId', requireAuth, async (req: AuthRequest, res) => {
  try {
    const clubId = Number(req.params['id']);
    const memberId = Number(req.params['memberId']);
    const { status, role } = req.body ?? {};
    if (!['active', 'rejected'].includes(status)) {
      res.status(400).json({ error: 'Invalid status' });
      return;
    }

    const clubRows = await db.select().from(clubs).where(eq(clubs.id, clubId)).limit(1);
    const club = clubRows[0];
    if (!club) {
      res.status(404).json({ error: 'Club not found' });
      return;
    }

    const roleCtx = await getUserRoleContext(req.profile!);
    const canManage =
      roleCtx.assignedClubIds.includes(clubId) ||
      roleCtx.authorizedRoles.includes('platform_admin') ||
      (await isCollegeAdminFor(req.profile!, club.collegeId));

    if (!canManage) {
      res.status(403).json({ error: 'Only the assigned Club Coordinator or College Admin can approve club members.' });
      return;
    }

    const [updated] = await db
      .update(clubMembers)
      .set({
        status,
        role: ['member', 'coordinator', 'volunteer'].includes(role) ? role : 'member',
        reviewedBy: req.profile!.id,
        updatedAt: new Date(),
      })
      .where(and(eq(clubMembers.id, memberId), eq(clubMembers.clubId, clubId)))
      .returning();

    if (updated) {
      await createNotification(
        updated.userId,
        'club',
        `Club Request ${status === 'active' ? 'Approved' : 'Declined'}`,
        `Your request to join ${club.name} was ${status === 'active' ? 'approved' : 'declined'}.`,
        '/campus',
      );
    }

    res.json({ membership: updated });
  } catch (err) {
    console.error('PATCH /api/clubs/:id/members/:memberId failed:', err);
    res.status(500).json({ error: 'Failed to update club membership' });
  }
});

eventsAndOperationsRouter.delete('/api/clubs/:id/leave', requireAuth, async (req: AuthRequest, res) => {
  try {
    const clubId = Number(req.params['id']);
    await db.delete(clubMembers).where(and(eq(clubMembers.clubId, clubId), eq(clubMembers.userId, req.profile!.id)));
    res.json({ status: null });
  } catch (err) {
    console.error('DELETE /api/clubs/:id/leave failed:', err);
    res.status(500).json({ error: 'Failed to leave club' });
  }
});

// ==================== ANNOUNCEMENTS ====================
eventsAndOperationsRouter.get('/api/announcements', optionalAuth, async (req: AuthRequest, res) => {
  try {
    const category = String(req.query['category'] || 'All').trim();
    const search = String(req.query['search'] || '').trim();
    const collegeIdParam = Number(req.query['collegeId']) || 0;

    const conditions = [];
    if (category && category !== 'All') conditions.push(eq(announcements.category, category));
    if (collegeIdParam > 0) conditions.push(eq(announcements.collegeId, collegeIdParam));
    if (search) {
      conditions.push(
        or(
          ilike(announcements.title, `%${search}%`),
          ilike(announcements.summary, `%${search}%`),
          ilike(announcements.content, `%${search}%`),
        ),
      );
    }

    const rows =
      conditions.length > 0
        ? await db
            .select()
            .from(announcements)
            .where(and(...conditions))
            .orderBy(desc(announcements.isPinned), desc(announcements.createdAt))
        : await db.select().from(announcements).orderBy(desc(announcements.isPinned), desc(announcements.createdAt));

    const userId = req.profile?.id;
    const userBookmarks = userId
      ? await db
          .select()
          .from(bookmarks)
          .where(and(eq(bookmarks.userId, userId), eq(bookmarks.targetType, 'announcement')))
      : [];
    const bookmarkedIds = new Set(userBookmarks.map((b) => b.targetId));

    res.json({
      announcements: rows.map((a) => ({
        ...a,
        isBookmarked: bookmarkedIds.has(a.id),
      })),
    });
  } catch (err) {
    console.error('GET /api/announcements failed:', err);
    res.status(500).json({ error: 'Failed to load announcements' });
  }
});

eventsAndOperationsRouter.post('/api/announcements', requireAuth, async (req: AuthRequest, res) => {
  try {
    const profile = req.profile!;
    const roleCtx = await getUserRoleContext(profile);
    const isPlatformAdmin = roleCtx.authorizedRoles.includes('platform_admin');
    const isCollegeStaff =
      roleCtx.authorizedRoles.includes('college_admin') || roleCtx.authorizedRoles.includes('college_organizer');
    const isClubCoordinator = roleCtx.authorizedRoles.includes('club_coordinator');

    if (!isPlatformAdmin && !isCollegeStaff && !isClubCoordinator) {
      res.status(403).json({ error: 'Only verified organizers, coordinators, or admins can publish announcements.' });
      return;
    }

    const b = req.body ?? {};
    if (!b.title || !b.summary) {
      res.status(400).json({ error: 'Title and summary are required.' });
      return;
    }

    const requestedClubId = Number(b.clubId) > 0 ? Number(b.clubId) : null;
    if (!isPlatformAdmin && !isCollegeStaff && isClubCoordinator) {
      if (!requestedClubId || !roleCtx.assignedClubIds.includes(requestedClubId)) {
        res.status(403).json({ error: 'Club Coordinators can only publish announcements for their assigned club(s).' });
        return;
      }
    }

    const targetCollegeId = isPlatformAdmin
      ? b.isGlobal
        ? null
        : Number(b.collegeId) || profile.collegeId || null
      : profile.collegeId || null;

    if (!isPlatformAdmin && !targetCollegeId) {
      res.status(403).json({ error: 'Verified college affiliation is required to publish announcements.' });
      return;
    }

    const [created] = await db
      .insert(announcements)
      .values({
        collegeId: targetCollegeId,
        clubId: requestedClubId,
        title: String(b.title).trim().slice(0, 180),
        category: String(b.category || 'College Notices'),
        summary: String(b.summary).trim().slice(0, 300),
        content: String(b.content || b.summary).trim(),
        authorName: profile.fullName,
        isPinned: Boolean(b.isPinned),
        createdBy: profile.id,
      })
      .returning();

    res.status(201).json({ announcement: created });
  } catch (err) {
    console.error('POST /api/announcements failed:', err);
    res.status(500).json({ error: 'Failed to publish announcement' });
  }
});
