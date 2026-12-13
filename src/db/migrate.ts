import fs from 'fs';
import path from 'path';
import { createPool, hasDbConfig } from './index.ts';

let migrationPromise: Promise<void> | null = null;

const CRITICAL_APPROVAL_POLICY_SQL = `
ALTER TABLE public.colleges
  ADD COLUMN IF NOT EXISTS approval_policy jsonb NOT NULL DEFAULT '{"workflowType":"standard","requireFacultyAdvisorForClubs":false,"requireFacultyApprovalForClubEvents":false,"allowOrganizerDirectPublish":false,"allowCoordinatorVolunteerSelection":true}'::jsonb,
  ADD COLUMN IF NOT EXISTS club_hierarchy_policy jsonb NOT NULL DEFAULT '{"allowClubMemberJoinAutoApprove":false,"allowCoordinatorPromoteVolunteerLeader":true,"requireFacultyForVolunteerLeader":false}'::jsonb;
`;

export async function ensureSchemaMigrations(): Promise<void> {
  if (!hasDbConfig) {
    return;
  }

  if (!migrationPromise) {
    migrationPromise = (async () => {
      const pool = createPool();
      // Always guarantee colleges.approval_policy exists before full schema sync
      await pool.query(CRITICAL_APPROVAL_POLICY_SQL);

      const migrationFilePath = path.resolve(
        process.cwd(),
        'supabase/migrations/003_fix_approval_policy_and_schema_sync.sql',
      );
      if (fs.existsSync(migrationFilePath)) {
        const sql = fs.readFileSync(migrationFilePath, 'utf-8');
        if (sql.trim().length > 0) {
          await pool.query(sql);
        }
      }
    })().catch((err) => {
      migrationPromise = null;
      console.error('Database schema migration error:', err);
      throw err;
    });
  }

  await migrationPromise;
}
