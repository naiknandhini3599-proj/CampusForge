-- Migration 003: Fix missing colleges.approval_policy and synchronize schema with src/db/schema.ts
-- Safe & idempotent: preserves all existing rows with non-destructive IF NOT EXISTS / safe defaults.
-- Execute in Supabase SQL Editor or via psql against the configured PostgreSQL database.

-- 1. Colleges institutional approval & club hierarchy policies
ALTER TABLE public.colleges
  ADD COLUMN IF NOT EXISTS approval_policy jsonb NOT NULL DEFAULT '{"workflowType":"standard","requireFacultyAdvisorForClubs":false,"requireFacultyApprovalForClubEvents":false,"allowOrganizerDirectPublish":false,"allowCoordinatorVolunteerSelection":true}'::jsonb,
  ADD COLUMN IF NOT EXISTS club_hierarchy_policy jsonb NOT NULL DEFAULT '{"allowClubMemberJoinAutoApprove":false,"allowCoordinatorPromoteVolunteerLeader":true,"requireFacultyForVolunteerLeader":false}'::jsonb;

CREATE INDEX IF NOT EXISTS colleges_status_idx ON public.colleges(verification_status);
CREATE INDEX IF NOT EXISTS colleges_name_idx ON public.colleges(name);

-- 2. Profiles academic course column & indexes
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS course text NOT NULL DEFAULT '';

CREATE INDEX IF NOT EXISTS profiles_uid_idx ON public.profiles(uid);
CREATE INDEX IF NOT EXISTS profiles_role_idx ON public.profiles(role);
CREATE INDEX IF NOT EXISTS profiles_college_idx ON public.profiles(college_id);

-- 3. Multi-role assignments table (user_roles)
CREATE TABLE IF NOT EXISTS public.user_roles (
  id serial PRIMARY KEY,
  user_id integer NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  role text NOT NULL,
  college_id integer REFERENCES public.colleges(id) ON DELETE CASCADE,
  club_id integer,
  status text NOT NULL DEFAULT 'active',
  granted_by integer REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS user_roles_unique_idx ON public.user_roles(user_id, role);
CREATE INDEX IF NOT EXISTS user_roles_user_idx ON public.user_roles(user_id);

-- 4. Organizer granular permissions columns
ALTER TABLE public.organizer_permissions
  ADD COLUMN IF NOT EXISTS can_publish_directly boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS is_faculty_coordinator boolean NOT NULL DEFAULT false;

-- 5. Clubs faculty advisor column & index
ALTER TABLE public.clubs
  ADD COLUMN IF NOT EXISTS faculty_advisor_id integer REFERENCES public.profiles(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS clubs_college_idx ON public.clubs(college_id);

-- 6. Events approval workflow & metadata columns + indexes
ALTER TABLE public.events
  ADD COLUMN IF NOT EXISTS faculty_advisor_id integer REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS required_volunteer_count integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS submitted_at timestamptz,
  ADD COLUMN IF NOT EXISTS reviewed_by integer REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS reviewed_at timestamptz,
  ADD COLUMN IF NOT EXISTS review_notes text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS cancellation_reason text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS registration_opens_at text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS instructions text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS contact_info text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS volunteer_role_details text NOT NULL DEFAULT '';

CREATE INDEX IF NOT EXISTS events_category_idx ON public.events(category);
CREATE INDEX IF NOT EXISTS events_date_idx ON public.events(event_date);
CREATE INDEX IF NOT EXISTS events_college_idx ON public.events(college_id);
CREATE INDEX IF NOT EXISTS events_status_idx ON public.events(status);

-- 7. Student Event Proposals
CREATE TABLE IF NOT EXISTS public.event_proposals (
  id serial PRIMARY KEY,
  proposer_id integer NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  college_id integer REFERENCES public.colleges(id) ON DELETE CASCADE,
  club_id integer REFERENCES public.clubs(id) ON DELETE SET NULL,
  title text NOT NULL,
  description text NOT NULL,
  category text NOT NULL,
  format text NOT NULL DEFAULT 'Offline',
  proposed_date text NOT NULL,
  venue text NOT NULL DEFAULT '',
  expected_capacity integer NOT NULL DEFAULT 100,
  objectives text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'Pending Review',
  reviewed_by integer REFERENCES public.profiles(id) ON DELETE SET NULL,
  review_notes text NOT NULL DEFAULT '',
  reviewed_at timestamptz,
  converted_event_id integer REFERENCES public.events(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS event_proposals_proposer_idx ON public.event_proposals(proposer_id);
CREATE INDEX IF NOT EXISTS event_proposals_college_idx ON public.event_proposals(college_id);

-- 8. Volunteer applications, assignments & certificates columns
ALTER TABLE public.volunteer_applications
  ADD COLUMN IF NOT EXISTS preferred_team text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS experience text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS additional_info text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS team_id integer,
  ADD COLUMN IF NOT EXISTS status_history jsonb NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE public.volunteer_assignments
  ADD COLUMN IF NOT EXISTS team_id integer,
  ADD COLUMN IF NOT EXISTS is_team_leader boolean NOT NULL DEFAULT false;

ALTER TABLE public.certificates
  ADD COLUMN IF NOT EXISTS correction_reason text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS corrected_from_id integer;

-- 9. Role Requests & Faculty Supervision Tables
CREATE TABLE IF NOT EXISTS public.role_requests (
  id serial PRIMARY KEY,
  user_id integer NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  college_id integer NOT NULL REFERENCES public.colleges(id) ON DELETE CASCADE,
  requested_role text NOT NULL,
  department text NOT NULL DEFAULT '',
  designation text NOT NULL DEFAULT '',
  academic_id text NOT NULL DEFAULT '',
  verification_note text NOT NULL DEFAULT '',
  document_file_id integer REFERENCES public.uploaded_files(id) ON DELETE SET NULL,
  document_name text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'pending',
  reviewer_id integer REFERENCES public.profiles(id) ON DELETE SET NULL,
  review_notes text NOT NULL DEFAULT '',
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS role_requests_user_idx ON public.role_requests(user_id);
CREATE INDEX IF NOT EXISTS role_requests_college_idx ON public.role_requests(college_id);
CREATE INDEX IF NOT EXISTS role_requests_status_idx ON public.role_requests(status);

CREATE TABLE IF NOT EXISTS public.faculty_classes (
  id serial PRIMARY KEY,
  faculty_id integer NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  college_id integer NOT NULL REFERENCES public.colleges(id) ON DELETE CASCADE,
  class_name text NOT NULL,
  course_code text NOT NULL DEFAULT '',
  department text NOT NULL DEFAULT '',
  semester text NOT NULL DEFAULT '',
  schedule_text text NOT NULL DEFAULT '',
  room_or_link text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS faculty_classes_faculty_idx ON public.faculty_classes(faculty_id);
CREATE INDEX IF NOT EXISTS faculty_classes_college_idx ON public.faculty_classes(college_id);

CREATE TABLE IF NOT EXISTS public.faculty_project_reviews (
  id serial PRIMARY KEY,
  project_id integer NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  faculty_id integer NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  college_id integer NOT NULL REFERENCES public.colleges(id) ON DELETE CASCADE,
  rating integer NOT NULL DEFAULT 4,
  milestone_status text NOT NULL DEFAULT 'Reviewed',
  feedback text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS faculty_project_reviews_unique_idx ON public.faculty_project_reviews(project_id, faculty_id);
CREATE INDEX IF NOT EXISTS faculty_project_reviews_college_idx ON public.faculty_project_reviews(college_id);

CREATE TABLE IF NOT EXISTS public.faculty_mentorship_requests (
  id serial PRIMARY KEY,
  student_id integer NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  faculty_id integer NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  college_id integer NOT NULL REFERENCES public.colleges(id) ON DELETE CASCADE,
  project_id integer REFERENCES public.projects(id) ON DELETE SET NULL,
  topic text NOT NULL,
  message text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'pending',
  response_notes text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS faculty_mentorship_faculty_idx ON public.faculty_mentorship_requests(faculty_id);
CREATE INDEX IF NOT EXISTS faculty_mentorship_student_idx ON public.faculty_mentorship_requests(student_id);

CREATE TABLE IF NOT EXISTS public.faculty_event_assignments (
  id serial PRIMARY KEY,
  event_id integer NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  faculty_id integer NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  college_id integer NOT NULL REFERENCES public.colleges(id) ON DELETE CASCADE,
  role_label text NOT NULL DEFAULT 'Faculty Advisor',
  assigned_by integer REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS faculty_event_assignments_unique_idx ON public.faculty_event_assignments(event_id, faculty_id);
CREATE INDEX IF NOT EXISTS faculty_event_assignments_faculty_idx ON public.faculty_event_assignments(faculty_id);

-- 10. Faculty profiles, scoped role assignments, club hierarchy & volunteer teams/leaders
CREATE TABLE IF NOT EXISTS public.faculty_profiles (
  id serial PRIMARY KEY,
  user_id integer NOT NULL UNIQUE REFERENCES public.profiles(id) ON DELETE CASCADE,
  college_id integer NOT NULL REFERENCES public.colleges(id) ON DELETE CASCADE,
  designation text NOT NULL DEFAULT 'Faculty Advisor',
  department text NOT NULL DEFAULT '',
  specialization text NOT NULL DEFAULT '',
  office_room text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS faculty_profiles_college_idx ON public.faculty_profiles(college_id);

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
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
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
  created_at timestamptz NOT NULL DEFAULT now()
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
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS club_coord_unique_idx ON public.club_coordinators(club_id, user_id);
CREATE INDEX IF NOT EXISTS club_coord_user_idx ON public.club_coordinators(user_id);

CREATE TABLE IF NOT EXISTS public.club_activities (
  id serial PRIMARY KEY,
  club_id integer NOT NULL REFERENCES public.clubs(id) ON DELETE CASCADE,
  college_id integer REFERENCES public.colleges(id) ON DELETE CASCADE,
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  activity_type text NOT NULL DEFAULT 'Workshop',
  activity_date text NOT NULL,
  start_time text NOT NULL DEFAULT '',
  end_time text NOT NULL DEFAULT '',
  venue text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'Scheduled',
  created_by integer REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS club_activities_club_idx ON public.club_activities(club_id);

CREATE TABLE IF NOT EXISTS public.club_activity_attendance (
  id serial PRIMARY KEY,
  activity_id integer NOT NULL REFERENCES public.club_activities(id) ON DELETE CASCADE,
  club_id integer NOT NULL REFERENCES public.clubs(id) ON DELETE CASCADE,
  user_id integer NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'present',
  verification_method text NOT NULL DEFAULT 'manual',
  marked_by integer REFERENCES public.profiles(id) ON DELETE SET NULL,
  notes text NOT NULL DEFAULT '',
  marked_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS club_activity_att_unique_idx ON public.club_activity_attendance(activity_id, user_id);
CREATE INDEX IF NOT EXISTS club_activity_att_user_idx ON public.club_activity_attendance(user_id);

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
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS vol_teams_college_idx ON public.volunteer_teams(college_id);
CREATE INDEX IF NOT EXISTS vol_teams_event_idx ON public.volunteer_teams(event_id);

CREATE TABLE IF NOT EXISTS public.volunteer_team_members (
  id serial PRIMARY KEY,
  team_id integer NOT NULL REFERENCES public.volunteer_teams(id) ON DELETE CASCADE,
  user_id integer NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  assignment_id integer REFERENCES public.volunteer_assignments(id) ON DELETE SET NULL,
  role_in_team text NOT NULL DEFAULT 'Volunteer',
  status text NOT NULL DEFAULT 'active',
  added_by integer REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS vol_team_member_unique_idx ON public.volunteer_team_members(team_id, user_id);
CREATE INDEX IF NOT EXISTS vol_team_member_user_idx ON public.volunteer_team_members(user_id);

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
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS vol_leader_team_user_unique_idx ON public.volunteer_leaders(team_id, user_id);
CREATE INDEX IF NOT EXISTS vol_leader_user_idx ON public.volunteer_leaders(user_id);

CREATE TABLE IF NOT EXISTS public.volunteer_duty_schedules (
  id serial PRIMARY KEY,
  team_id integer NOT NULL REFERENCES public.volunteer_teams(id) ON DELETE CASCADE,
  event_id integer REFERENCES public.events(id) ON DELETE CASCADE,
  college_id integer REFERENCES public.colleges(id) ON DELETE CASCADE,
  title text NOT NULL,
  shift_date text NOT NULL DEFAULT '',
  start_time text NOT NULL DEFAULT '',
  end_time text NOT NULL DEFAULT '',
  location_area text NOT NULL DEFAULT '',
  assigned_user_id integer REFERENCES public.profiles(id) ON DELETE SET NULL,
  notes text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'Scheduled',
  created_by integer REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS vol_duty_team_idx ON public.volunteer_duty_schedules(team_id);

CREATE TABLE IF NOT EXISTS public.volunteer_checklists (
  id serial PRIMARY KEY,
  team_id integer NOT NULL REFERENCES public.volunteer_teams(id) ON DELETE CASCADE,
  event_id integer REFERENCES public.events(id) ON DELETE CASCADE,
  college_id integer REFERENCES public.colleges(id) ON DELETE CASCADE,
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  is_completed boolean NOT NULL DEFAULT false,
  completed_by integer REFERENCES public.profiles(id) ON DELETE SET NULL,
  completed_at timestamptz,
  created_by integer REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS vol_checklist_team_idx ON public.volunteer_checklists(team_id);

CREATE TABLE IF NOT EXISTS public.volunteer_issue_reports (
  id serial PRIMARY KEY,
  team_id integer NOT NULL REFERENCES public.volunteer_teams(id) ON DELETE CASCADE,
  event_id integer REFERENCES public.events(id) ON DELETE CASCADE,
  college_id integer REFERENCES public.colleges(id) ON DELETE CASCADE,
  reporter_id integer NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title text NOT NULL,
  severity text NOT NULL DEFAULT 'medium',
  description text NOT NULL,
  status text NOT NULL DEFAULT 'open',
  resolution_notes text NOT NULL DEFAULT '',
  resolved_by integer REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS vol_issues_team_idx ON public.volunteer_issue_reports(team_id);

CREATE TABLE IF NOT EXISTS public.event_approvals (
  id serial PRIMARY KEY,
  event_id integer NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  college_id integer REFERENCES public.colleges(id) ON DELETE CASCADE,
  reviewer_id integer REFERENCES public.profiles(id) ON DELETE SET NULL,
  reviewer_role text NOT NULL,
  stage text NOT NULL DEFAULT 'admin_review',
  decision text NOT NULL,
  comments text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS event_approvals_event_idx ON public.event_approvals(event_id);

CREATE TABLE IF NOT EXISTS public.attendance_audit_logs (
  id serial PRIMARY KEY,
  attendance_type text NOT NULL,
  attendance_record_id integer NOT NULL,
  target_user_id integer REFERENCES public.profiles(id) ON DELETE SET NULL,
  college_id integer REFERENCES public.colleges(id) ON DELETE CASCADE,
  event_id integer REFERENCES public.events(id) ON DELETE CASCADE,
  club_id integer REFERENCES public.clubs(id) ON DELETE CASCADE,
  previous_status text NOT NULL DEFAULT '',
  new_status text NOT NULL,
  previous_hours integer,
  new_hours integer,
  reason text NOT NULL DEFAULT '',
  edited_by integer REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS att_audit_college_idx ON public.attendance_audit_logs(college_id);
CREATE INDEX IF NOT EXISTS att_audit_target_idx ON public.attendance_audit_logs(target_user_id);
