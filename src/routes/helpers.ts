import type { Request } from 'express';
import { and, eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { collegeMemberships, colleges, profiles } from '../db/schema.ts';
import { hasAuthorizedRole, normalizeRole } from '../middleware/auth.ts';

export function sanitizeHttpUrl(raw?: string | null): string {
  if (!raw || !raw.trim()) return '';
  const trimmed = raw.trim();
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return '';
  } catch {
    return '';
  }
}

export function sanitizeAssetOrHttpUrl(raw?: string | null): string {
  if (!raw || !raw.trim()) return '';
  const trimmed = raw.trim();
  if (trimmed.startsWith('/api/files/') || trimmed.startsWith('/src/assets/')) {
    return trimmed;
  }
  return sanitizeHttpUrl(trimmed);
}

export function toSafePublicProfile(p: typeof profiles.$inferSelect) {
  return {
    id: p.id,
    fullName: p.fullName,
    role: normalizeRole(p.role),
    collegeId: p.collegeId,
    collegeName: p.collegeName,
    department: p.department,
    academicYear: p.academicYear,
    bio: p.bio,
    skills: p.skills,
    interests: p.interests,
    avatarUrl: p.avatarUrl,
    portfolioUrl: p.portfolioUrl,
    githubUrl: p.githubUrl,
    linkedinUrl: p.linkedinUrl,
    profileCompleted: p.profileCompleted,
  };
}

export function getBaseAppUrl(req: Request): string {
  const configured = process.env['APP_URL']?.trim();
  if (configured && configured !== 'MY_APP_URL' && /^https?:\/\//i.test(configured)) {
    return configured.replace(/\/$/, '');
  }
  const proto = req.get('x-forwarded-proto') || req.protocol || 'http';
  const host = req.get('x-forwarded-host') || req.get('host') || 'localhost:3000';
  return `${proto}://${host}`;
}

export async function isCollegeAdminFor(
  profile: typeof profiles.$inferSelect,
  collegeId: number | null | undefined,
): Promise<boolean> {
  if (await hasAuthorizedRole(profile, 'platform_admin')) return true;
  if (!collegeId) return false;
  if (!(await hasAuthorizedRole(profile, 'college_admin'))) return false;

  const [collegeRows, memRows] = await Promise.all([
    db.select().from(colleges).where(eq(colleges.id, collegeId)).limit(1),
    db
      .select()
      .from(collegeMemberships)
      .where(
        and(
          eq(collegeMemberships.collegeId, collegeId),
          eq(collegeMemberships.userId, profile.id),
          eq(collegeMemberships.status, 'approved'),
        ),
      )
      .limit(1),
  ]);

  return Boolean(collegeRows[0] && memRows[0] && (memRows[0].membershipRole === 'college_admin' || normalizeRole(profile.role) === 'college_admin'));
}

export function escapeCsvCell(value: unknown): string {
  let str = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (str.includes('"') || str.includes(',') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}
