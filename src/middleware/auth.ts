import type { Request, Response, NextFunction } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { adminAuth } from '../lib/firebase-admin.ts';
import { db } from '../db/index.ts';
import {
  clubMembers,
  clubs,
  collegeMemberships,
  colleges,
  organizerPermissions,
  profiles,
  userRoles,
  userSettings,
  type UserRole,
} from '../db/schema.ts';
import { and, eq } from 'drizzle-orm';

export interface AuthRequest extends Request {
  user?: DecodedIdToken;
  profile?: typeof profiles.$inferSelect;
}

export type EventManagementAction =
  | 'create_event'
  | 'publish_direct'
  | 'edit_event'
  | 'delete_event'
  | 'manage_registrations'
  | 'manage_volunteers'
  | 'verify_attendance'
  | 'issue_certificates';

export interface UserRoleContext {
  activeRole: UserRole;
  authorizedRoles: UserRole[];
  assignedClubIds: number[];
  assignedClubs: (typeof clubs.$inferSelect)[];
  organizerPermissions: typeof organizerPermissions.$inferSelect | null;
}

const DEFAULT_ADMIN_EMAILS = ['naiknandhini3599@gmail.com'];

export function isAdminEmail(email?: string | null): boolean {
  if (!email) return false;
  const configured = (process.env['ADMIN_EMAILS'] || '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  const allAdmins = new Set([...DEFAULT_ADMIN_EMAILS, ...configured]);
  return allAdmins.has(email.toLowerCase());
}

export function normalizeRole(role?: string | null): UserRole {
  if (role === 'admin' || role === 'platform_admin') return 'platform_admin';
  if (role === 'college_admin') return 'college_admin';
  if (role === 'college_organizer') return 'college_organizer';
  if (role === 'club_coordinator') return 'club_coordinator';
  if (role === 'faculty') return 'faculty';
  return 'student';
}

export async function syncUserProfile(decoded: DecodedIdToken) {
  const uid = decoded.uid;
  const email = decoded.email ?? '';
  const nameFromToken =
    typeof decoded.name === 'string' && decoded.name.trim()
      ? decoded.name.trim()
      : email.split('@')[0] || 'Campus Innovator';
  const avatarFromToken = typeof decoded.picture === 'string' ? decoded.picture : '';
  const emailVerified = Boolean(decoded.email_verified);
  const adminFlag = isAdminEmail(email);

  const existing = await db.select().from(profiles).where(eq(profiles.uid, uid)).limit(1);

  let profile: typeof profiles.$inferSelect;
  if (existing.length === 0) {
    const initialRole: UserRole = adminFlag ? 'platform_admin' : 'student';
    const inserted = await db
      .insert(profiles)
      .values({
        uid,
        email,
        fullName: nameFromToken,
        avatarUrl: avatarFromToken,
        role: initialRole,
        emailVerified,
        accountStatus: 'active',
      })
      .onConflictDoUpdate({
        target: profiles.uid,
        set: {
          email,
          emailVerified,
          updatedAt: new Date(),
        },
      })
      .returning();
    profile = inserted[0];

    await db.insert(userSettings).values({ userId: profile.id }).onConflictDoNothing();
    await db
      .insert(userRoles)
      .values({ userId: profile.id, role: 'student', status: 'active' })
      .onConflictDoNothing();
    if (adminFlag) {
      await db
        .insert(userRoles)
        .values({ userId: profile.id, role: 'platform_admin', status: 'active' })
        .onConflictDoNothing();
    }
  } else {
    profile = existing[0];
    const normalized = normalizeRole(profile.role);
    if (adminFlag && normalized !== 'platform_admin') {
      const updated = await db
        .update(profiles)
        .set({ role: 'platform_admin', emailVerified, updatedAt: new Date() })
        .where(eq(profiles.id, profile.id))
        .returning();
      profile = updated[0];
      await db
        .insert(userRoles)
        .values({ userId: profile.id, role: 'platform_admin', status: 'active' })
        .onConflictDoNothing();
    } else if (profile.role !== normalized || profile.emailVerified !== emailVerified) {
      const updated = await db
        .update(profiles)
        .set({ role: normalized, emailVerified, updatedAt: new Date() })
        .where(eq(profiles.id, profile.id))
        .returning();
      profile = updated[0];
    }
  }
  return profile;
}

export async function getUserRoleContext(profile: typeof profiles.$inferSelect): Promise<UserRoleContext> {
  const [roleRows, memberships, coordClubs, coordClubMembers, permRows] = await Promise.all([
    db.select().from(userRoles).where(and(eq(userRoles.userId, profile.id), eq(userRoles.status, 'active'))),
    db
      .select()
      .from(collegeMemberships)
      .where(and(eq(collegeMemberships.userId, profile.id), eq(collegeMemberships.status, 'approved'))),
    db.select().from(clubs).where(eq(clubs.coordinatorId, profile.id)),
    db
      .select()
      .from(clubMembers)
      .where(
        and(eq(clubMembers.userId, profile.id), eq(clubMembers.status, 'active'), eq(clubMembers.role, 'coordinator')),
      ),
    profile.collegeId
      ? db
          .select()
          .from(organizerPermissions)
          .where(and(eq(organizerPermissions.userId, profile.id), eq(organizerPermissions.collegeId, profile.collegeId)))
          .limit(1)
      : Promise.resolve([]),
  ]);

  const roleSet = new Set<UserRole>(['student']);
  const profilePrimaryRole = normalizeRole(profile.role);
  if (profilePrimaryRole) {
    roleSet.add(profilePrimaryRole);
  }
  if (isAdminEmail(profile.email)) {
    roleSet.add('platform_admin');
  }
  for (const r of roleRows) {
    roleSet.add(normalizeRole(r.role));
  }
  for (const m of memberships) {
    const mr = normalizeRole(m.membershipRole);
    if (mr === 'college_admin' || mr === 'college_organizer' || mr === 'club_coordinator' || mr === 'faculty') {
      roleSet.add(mr);
    }
  }

  const assignedClubIdSet = new Set<number>(coordClubs.map((c) => c.id));
  for (const cm of coordClubMembers) {
    assignedClubIdSet.add(cm.clubId);
  }
  let allAssignedClubs = coordClubs;
  if (coordClubMembers.length > 0) {
    const extraIds = coordClubMembers.map((cm) => cm.clubId).filter((id) => !coordClubs.some((c) => c.id === id));
    if (extraIds.length > 0) {
      const allClubs = await db.select().from(clubs);
      allAssignedClubs = [...coordClubs, ...allClubs.filter((c) => extraIds.includes(c.id))];
    }
  }

  if (assignedClubIdSet.size > 0) {
    roleSet.add('club_coordinator');
  }

  // If organizer permissions were explicitly revoked and no active college_organizer userRoles, ensure check respects it
  const perm = permRows[0] ?? null;
  if (perm && perm.status !== 'active' && !roleRows.some((r) => r.role === 'college_organizer')) {
    roleSet.delete('college_organizer');
  }

  const order: UserRole[] = [
    'platform_admin',
    'college_admin',
    'college_organizer',
    'club_coordinator',
    'faculty',
    'student',
  ];
  const authorizedRoles = order.filter((r) => roleSet.has(r));
  const activeRole = authorizedRoles.includes(profilePrimaryRole) ? profilePrimaryRole : authorizedRoles[0] || 'student';

  return {
    activeRole,
    authorizedRoles,
    assignedClubIds: Array.from(assignedClubIdSet),
    assignedClubs: allAssignedClubs,
    organizerPermissions: perm,
  };
}

export async function hasAuthorizedRole(
  profile: typeof profiles.$inferSelect,
  ...allowedRoles: UserRole[]
): Promise<boolean> {
  const ctx = await getUserRoleContext(profile);
  return allowedRoles.some((r) => ctx.authorizedRoles.includes(r));
}

export const requireAuth = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Unauthorized: Missing authentication token' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Unauthorized: Empty token' });
    return;
  }

  try {
    const decoded = await adminAuth.verifyIdToken(token);
    const profile = await syncUserProfile(decoded);
    if (profile.accountStatus === 'suspended') {
      res.status(403).json({ error: 'Your account has been suspended. Please contact a Platform Admin.' });
      return;
    }
    req.user = decoded;
    req.profile = profile;
    next();
  } catch (error) {
    console.error('Error verifying Firebase ID token:', error);
    res.status(401).json({ error: 'Unauthorized: Invalid or expired session' });
  }
};

export const optionalAuth = async (req: AuthRequest, _res: Response, next: NextFunction): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice('Bearer '.length).trim();
    if (token) {
      try {
        const decoded = await adminAuth.verifyIdToken(token);
        const profile = await syncUserProfile(decoded);
        if (profile.accountStatus !== 'suspended') {
          req.user = decoded;
          req.profile = profile;
        }
      } catch {
        // Public routes remain accessible when unauthenticated
      }
    }
  }
  next();
};

export function requireRole(...allowedRoles: UserRole[]) {
  return async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
    if (!req.profile) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    const ok = await hasAuthorizedRole(req.profile, ...allowedRoles);
    if (!ok) {
      res.status(403).json({ error: `Forbidden: Requires ${allowedRoles.join(' or ')} role` });
      return;
    }
    next();
  };
}

export const requireAdmin = requireRole('platform_admin');

export async function canManageEventAction(
  profile: typeof profiles.$inferSelect,
  options: {
    collegeId: number | null | undefined;
    clubId?: number | null;
    action: EventManagementAction;
  },
): Promise<{ allowed: boolean; reason?: string; canPublishDirectly?: boolean }> {
  const ctx = await getUserRoleContext(profile);

  if (ctx.authorizedRoles.includes('platform_admin')) {
    return { allowed: true, canPublishDirectly: true };
  }

  const targetCollegeId = options.collegeId;
  if (!targetCollegeId) {
    return { allowed: false, reason: 'A verified college is required for official campus operations.' };
  }

  const collegeRows = await db.select().from(colleges).where(eq(colleges.id, targetCollegeId)).limit(1);
  const college = collegeRows[0];
  if (!college || !college.isVerified || college.verificationStatus !== 'verified') {
    return {
      allowed: false,
      reason: 'College must complete verification before organizers or coordinators can run official events or issue certificates.',
    };
  }

  // College Admin for this college
  if (ctx.authorizedRoles.includes('college_admin')) {
    const memRows = await db
      .select()
      .from(collegeMemberships)
      .where(
        and(
          eq(collegeMemberships.collegeId, targetCollegeId),
          eq(collegeMemberships.userId, profile.id),
          eq(collegeMemberships.status, 'approved'),
        ),
      )
      .limit(1);
    if (memRows[0] && (memRows[0].membershipRole === 'college_admin' || normalizeRole(profile.role) === 'college_admin')) {
      return { allowed: true, canPublishDirectly: true };
    }
  }

  // College Organizer for this college
  if (ctx.authorizedRoles.includes('college_organizer')) {
    const [memRows, permRows] = await Promise.all([
      db
        .select()
        .from(collegeMemberships)
        .where(
          and(
            eq(collegeMemberships.collegeId, targetCollegeId),
            eq(collegeMemberships.userId, profile.id),
            eq(collegeMemberships.status, 'approved'),
          ),
        )
        .limit(1),
      db
        .select()
        .from(organizerPermissions)
        .where(and(eq(organizerPermissions.collegeId, targetCollegeId), eq(organizerPermissions.userId, profile.id)))
        .limit(1),
    ]);

    const mem = memRows[0];
    const perm = permRows[0];
    if (mem || perm?.status === 'active') {
      if (perm && perm.status !== 'active') {
        return { allowed: false, reason: 'Your organizer permissions for this college have been revoked.' };
      }
      const canCreateEvents = perm ? perm.canCreateEvents : true;
      const canPublishDirectly = perm ? perm.canPublishDirectly : false;
      const canManageVolunteers = perm ? perm.canManageVolunteers : true;
      const canVerifyAttendance = perm ? perm.canVerifyAttendance : true;
      const canIssueCertificates = perm ? perm.canIssueCertificates : true;

      if (options.action === 'create_event' && !canCreateEvents) {
        return { allowed: false, reason: 'Your account does not have permission to create events for this college.' };
      }
      if (options.action === 'publish_direct' && !canPublishDirectly) {
        return {
          allowed: false,
          canPublishDirectly: false,
          reason: 'Direct event publishing requires College Admin approval. Submit your event for review.',
        };
      }
      if (options.action === 'manage_volunteers' && !canManageVolunteers) {
        return { allowed: false, reason: 'Your account does not have volunteer management permission.' };
      }
      if (options.action === 'verify_attendance' && !canVerifyAttendance) {
        return { allowed: false, reason: 'Your account does not have attendance verification permission.' };
      }
      if (options.action === 'issue_certificates' && !canIssueCertificates) {
        return { allowed: false, reason: 'Your account does not have certificate issuance permission.' };
      }

      return { allowed: true, canPublishDirectly };
    }
  }

  // Club Coordinator strictly scoped to assigned clubs
  if (ctx.authorizedRoles.includes('club_coordinator')) {
    if (!options.clubId || !ctx.assignedClubIds.includes(options.clubId)) {
      return {
        allowed: false,
        reason: 'Club Coordinators can only manage events, volunteers, and records for their assigned club(s).',
      };
    }
    const club = ctx.assignedClubs.find((c) => c.id === options.clubId);
    if (!club || club.collegeId !== targetCollegeId) {
      return { allowed: false, reason: 'Club does not belong to the target verified college.' };
    }
    const permRows = await db
      .select()
      .from(organizerPermissions)
      .where(and(eq(organizerPermissions.collegeId, targetCollegeId), eq(organizerPermissions.userId, profile.id)))
      .limit(1);
    const canPublishDirectly = Boolean(permRows[0]?.status === 'active' && permRows[0]?.canPublishDirectly);

    if (options.action === 'publish_direct' && !canPublishDirectly) {
      return {
        allowed: false,
        canPublishDirectly: false,
        reason: 'Club events must be submitted for College Admin approval before publishing.',
      };
    }
    if (options.action === 'issue_certificates') {
      return {
        allowed: Boolean(permRows[0]?.status === 'active' && permRows[0]?.canIssueCertificates),
        reason: 'Issuing official certificates requires College Admin or Organizer certificate authorization.',
      };
    }
    return { allowed: true, canPublishDirectly };
  }

  return {
    allowed: false,
    reason: 'Students and unprivileged Faculty cannot manage official college events or issue certificates without verified organizer authorization.',
  };
}

export async function canManageCollegeEvents(
  profile: typeof profiles.$inferSelect,
  collegeId: number | null | undefined,
  clubId?: number | null,
): Promise<{ allowed: boolean; reason?: string; canPublishDirectly?: boolean }> {
  return canManageEventAction(profile, { collegeId, clubId, action: 'edit_event' });
}

const rateBuckets = new Map<string, { count: number; resetAt: number }>();

export function rateLimit(maxRequests: number, windowMs: number, keyPrefix: string) {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    const identity = req.profile ? `u:${req.profile.id}` : `ip:${req.ip || 'unknown'}`;
    const key = `${keyPrefix}:${identity}`;
    const now = Date.now();
    const bucket = rateBuckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
      next();
      return;
    }
    if (bucket.count >= maxRequests) {
      const retrySeconds = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
      res.status(429).json({
        error: `Too many requests. Please wait ${retrySeconds} seconds before trying again.`,
      });
      return;
    }
    bucket.count += 1;
    next();
  };
}
