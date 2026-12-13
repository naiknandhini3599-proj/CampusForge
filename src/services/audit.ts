import { db } from '../db/index.ts';
import { auditLogs } from '../db/schema.ts';

export async function logAudit(params: {
  actorId?: number | null;
  actorEmail?: string;
  actorRole?: string;
  action: string;
  entityType: string;
  entityId?: number | null;
  collegeId?: number | null;
  details?: Record<string, unknown>;
}): Promise<void> {
  try {
    await db.insert(auditLogs).values({
      actorId: params.actorId ?? null,
      actorEmail: params.actorEmail ?? '',
      actorRole: params.actorRole ?? '',
      action: params.action,
      entityType: params.entityType,
      entityId: params.entityId ?? null,
      collegeId: params.collegeId ?? null,
      details: params.details ?? {},
    });
  } catch (err) {
    console.error('Audit log insert error:', err);
  }
}
