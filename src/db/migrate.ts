import fs from 'fs';
import path from 'path';
import { createPool, hasDbConfig } from './index.ts';

let migrationPromise: Promise<void> | null = null;

// Built-in critical idempotent DDL guaranteeing colleges.approval_policy, volunteer_leaders,
// and all getUserRoleContext() / GET /api/me dependencies exist even if migration SQL files are absent on disk.
const CRITICAL_SCHEMA_SQL = `
ALTER TABLE public.colleges
  ADD COLUMN IF NOT EXISTS approval_policy jsonb NOT NULL DEFAULT '{"workflowType":"standard","requireFacultyAdvisorForClubs":false,"requireFacultyApprovalForClubEvents":false,"allowOrganizerDirectPublish":false,"allowCoordinatorVolunteerSelection":true}'::jsonb,
  ADD COLUMN IF NOT EXISTS club_hierarchy_policy jsonb NOT NULL DEFAULT '{"allowClubMemberJoinAutoApprove":false,"allowCoordinatorPromoteVolunteerLeader":true,"requireFacultyForVolunteerLeader":false}'::jsonb;

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS course text NOT NULL DEFAULT '';

ALTER TABLE public.clubs
  ADD COLUMN IF NOT EXISTS faculty_advisor_id integer REFERENCES public.profiles(id) ON DELETE SET NULL;

ALTER TABLE public.organizer_permissions
  ADD COLUMN IF NOT EXISTS can_publish_directly boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS is_faculty_coordinator boolean NOT NULL DEFAULT false;

ALTER TABLE public.volunteer_applications
  ADD COLUMN IF NOT EXISTS preferred_team text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS experience text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS additional_info text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS team_id integer,
  ADD COLUMN IF NOT EXISTS status_history jsonb NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE public.volunteer_assignments
  ADD COLUMN IF NOT EXISTS team_id integer,
  ADD COLUMN IF NOT EXISTS is_team_leader boolean NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS public.user_roles (
  id serial PRIMARY KEY,
  user_id integer NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  role text NOT NULL,
  college_id integer REFERENCES public.colleges(id) ON DELETE CASCADE,
  club_id integer,
  status text NOT NULL DEFAULT 'active',
  granted_by integer REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamp NOT NULL DEFAULT now(),
  updated_at timestamp NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS user_roles_unique_idx ON public.user_roles(user_id, role);
CREATE INDEX IF NOT EXISTS user_roles_user_idx ON public.user_roles(user_id);

CREATE TABLE IF NOT EXISTS public.role_assignments (
  id serial PRIMARY KEY,
  user_id integer NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  role text NOT NULL,
  college_id integer REFERENCES public.colleges(id) ON DELETE CASCADE,
  scope_type text NOT NULL DEFAULT 'college',
  scope_id integer,
  status text NOT NULL DEFAULT 'active',
  assigned_by integer REFERENCES public.profiles(id) ON DELETE SET NULL,
  note text NOT NULL DEFAULT '',
  created_at timestamp NOT NULL DEFAULT now(),
  updated_at timestamp NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS role_assignments_user_idx ON public.role_assignments(user_id);
CREATE INDEX IF NOT EXISTS role_assignments_college_idx ON public.role_assignments(college_id);

CREATE TABLE IF NOT EXISTS public.club_faculty_assignments (
  id serial PRIMARY KEY,
  club_id integer NOT NULL REFERENCES public.clubs(id) ON DELETE CASCADE,
  faculty_id integer NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  college_id integer NOT NULL REFERENCES public.colleges(id) ON DELETE CASCADE,
  role_label text NOT NULL DEFAULT 'Faculty Advisor',
  assigned_by integer REFERENCES public.profiles(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'active',
  created_at timestamp NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS club_faculty_unique_idx ON public.club_faculty_assignments(club_id, faculty_id);
CREATE INDEX IF NOT EXISTS club_faculty_faculty_idx ON public.club_faculty_assignments(faculty_id);

CREATE TABLE IF NOT EXISTS public.club_coordinators (
  id serial PRIMARY KEY,
  club_id integer NOT NULL REFERENCES public.clubs(id) ON DELETE CASCADE,
  user_id integer NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  college_id integer NOT NULL REFERENCES public.colleges(id) ON DELETE CASCADE,
  role_title text NOT NULL DEFAULT 'Club Coordinator',
  status text NOT NULL DEFAULT 'active',
  assigned_by integer REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamp NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS club_coord_unique_idx ON public.club_coordinators(club_id, user_id);
CREATE INDEX IF NOT EXISTS club_coord_user_idx ON public.club_coordinators(user_id);

CREATE TABLE IF NOT EXISTS public.volunteer_teams (
  id serial PRIMARY KEY,
  college_id integer REFERENCES public.colleges(id) ON DELETE CASCADE,
  event_id integer REFERENCES public.events(id) ON DELETE CASCADE,
  club_id integer REFERENCES public.clubs(id) ON DELETE CASCADE,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  location_area text NOT NULL DEFAULT '',
  max_members integer NOT NULL DEFAULT 20,
  created_by integer REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamp NOT NULL DEFAULT now(),
  updated_at timestamp NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS vol_teams_college_idx ON public.volunteer_teams(college_id);
CREATE INDEX IF NOT EXISTS vol_teams_event_idx ON public.volunteer_teams(event_id);

CREATE TABLE IF NOT EXISTS public.volunteer_leaders (
  id serial PRIMARY KEY,
  team_id integer NOT NULL REFERENCES public.volunteer_teams(id) ON DELETE CASCADE,
  user_id integer NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  college_id integer REFERENCES public.colleges(id) ON DELETE CASCADE,
  event_id integer REFERENCES public.events(id) ON DELETE CASCADE,
  club_id integer REFERENCES public.clubs(id) ON DELETE CASCADE,
  title text NOT NULL DEFAULT 'Volunteer Leader',
  status text NOT NULL DEFAULT 'active',
  assigned_by integer REFERENCES public.profiles(id) ON DELETE SET NULL,
  approved_by integer REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamp NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS vol_leader_team_user_unique_idx ON public.volunteer_leaders(team_id, user_id);
CREATE INDEX IF NOT EXISTS vol_leader_user_idx ON public.volunteer_leaders(user_id);
`;

const MIGRATION_FILES = [
  'supabase/migrations/003_fix_approval_policy_and_schema_sync.sql',
  'supabase/migrations/004_fix_volunteer_leaders_and_role_context.sql',
];

export async function ensureSchemaMigrations(): Promise<void> {
  if (!hasDbConfig) {
    return;
  }

  if (!migrationPromise) {
    migrationPromise = (async () => {
      const pool = createPool();
      await pool.query(CRITICAL_SCHEMA_SQL);

      for (const relPath of MIGRATION_FILES) {
        const migrationFilePath = path.resolve(process.cwd(), relPath);
        if (fs.existsSync(migrationFilePath)) {
          const sql = fs.readFileSync(migrationFilePath, 'utf-8');
          if (sql.trim().length > 0) {
            await pool.query(sql);
          }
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
