-- Migration 004: Create missing volunteer_leaders table and synchronize all tables/columns
-- queried by GET /api/me, syncUserProfile(), and getUserRoleContext() in src/middleware/auth.ts.
-- Safe & idempotent: preserves all existing rows and tables.

-- 1. Required parent table for volunteer_leaders.team_id FK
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

-- 2. Exact volunteer_leaders table definition matching src/db/schema.ts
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

-- 3. Additional tables queried by getUserRoleContext() & syncUserProfile() in src/middleware/auth.ts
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

-- 4. Missing columns on existing tables queried by syncUserProfile(), getUserRoleContext(), and event workflows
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

ALTER TABLE public.colleges
  ADD COLUMN IF NOT EXISTS approval_policy jsonb NOT NULL DEFAULT '{"workflowType":"standard","requireFacultyAdvisorForClubs":false,"requireFacultyApprovalForClubEvents":false,"allowOrganizerDirectPublish":false,"allowCoordinatorVolunteerSelection":true}'::jsonb,
  ADD COLUMN IF NOT EXISTS club_hierarchy_policy jsonb NOT NULL DEFAULT '{"allowClubMemberJoinAutoApprove":false,"allowCoordinatorPromoteVolunteerLeader":true,"requireFacultyForVolunteerLeader":false}'::jsonb;
