-- Migration 002: Complete 9-Role Ecosystem, Multi-College Policies, Club Activities,
-- Volunteer Teams/Leaders, Event Approval History, and Attendance Audit Logs

ALTER TABLE colleges
  ADD COLUMN IF NOT EXISTS approval_policy jsonb NOT NULL DEFAULT '{"workflowType":"standard","requireFacultyAdvisorForClubs":false,"requireFacultyApprovalForClubEvents":false,"allowOrganizerDirectPublish":false,"allowCoordinatorVolunteerSelection":true}'::jsonb,
  ADD COLUMN IF NOT EXISTS club_hierarchy_policy jsonb NOT NULL DEFAULT '{"allowClubMemberJoinAutoApprove":false,"allowCoordinatorPromoteVolunteerLeader":true,"requireFacultyForVolunteerLeader":false}'::jsonb;

ALTER TABLE clubs
  ADD COLUMN IF NOT EXISTS faculty_advisor_id integer REFERENCES profiles(id) ON DELETE SET NULL;

ALTER TABLE events
  ADD COLUMN IF NOT EXISTS faculty_advisor_id integer REFERENCES profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS required_volunteer_count integer NOT NULL DEFAULT 0;

ALTER TABLE volunteer_applications
  ADD COLUMN IF NOT EXISTS preferred_team text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS experience text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS additional_info text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS team_id integer,
  ADD COLUMN IF NOT EXISTS status_history jsonb NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE volunteer_assignments
  ADD COLUMN IF NOT EXISTS team_id integer,
  ADD COLUMN IF NOT EXISTS is_team_leader boolean NOT NULL DEFAULT false;

ALTER TABLE certificates
  ADD COLUMN IF NOT EXISTS correction_reason text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS corrected_from_id integer;

CREATE TABLE IF NOT EXISTS faculty_profiles (
  id serial PRIMARY KEY,
  user_id integer NOT NULL UNIQUE REFERENCES profiles(id) ON DELETE CASCADE,
  college_id integer NOT NULL REFERENCES colleges(id) ON DELETE CASCADE,
  designation text NOT NULL DEFAULT 'Faculty Advisor',
  department text NOT NULL DEFAULT '',
  specialization text NOT NULL DEFAULT '',
  office_room text NOT NULL DEFAULT '',
  created_at timestamp NOT NULL DEFAULT now(),
  updated_at timestamp NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS faculty_profiles_college_idx ON faculty_profiles(college_id);

CREATE TABLE IF NOT EXISTS role_assignments (
  id serial PRIMARY KEY,
  user_id integer NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  role text NOT NULL,
  college_id integer REFERENCES colleges(id) ON DELETE CASCADE,
  scope_type text NOT NULL DEFAULT 'college',
  scope_id integer,
  status text NOT NULL DEFAULT 'active',
  assigned_by integer REFERENCES profiles(id) ON DELETE SET NULL,
  note text NOT NULL DEFAULT '',
  created_at timestamp NOT NULL DEFAULT now(),
  updated_at timestamp NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS role_assignments_user_idx ON role_assignments(user_id);
CREATE INDEX IF NOT EXISTS role_assignments_college_idx ON role_assignments(college_id);

CREATE TABLE IF NOT EXISTS club_faculty_assignments (
  id serial PRIMARY KEY,
  club_id integer NOT NULL REFERENCES clubs(id) ON DELETE CASCADE,
  faculty_id integer NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  college_id integer NOT NULL REFERENCES colleges(id) ON DELETE CASCADE,
  role_label text NOT NULL DEFAULT 'Faculty Advisor',
  assigned_by integer REFERENCES profiles(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'active',
  created_at timestamp NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS club_faculty_unique_idx ON club_faculty_assignments(club_id, faculty_id);
CREATE INDEX IF NOT EXISTS club_faculty_faculty_idx ON club_faculty_assignments(faculty_id);

CREATE TABLE IF NOT EXISTS club_coordinators (
  id serial PRIMARY KEY,
  club_id integer NOT NULL REFERENCES clubs(id) ON DELETE CASCADE,
  user_id integer NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  college_id integer NOT NULL REFERENCES colleges(id) ON DELETE CASCADE,
  role_title text NOT NULL DEFAULT 'Club Coordinator',
  status text NOT NULL DEFAULT 'active',
  assigned_by integer REFERENCES profiles(id) ON DELETE SET NULL,
  created_at timestamp NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS club_coord_unique_idx ON club_coordinators(club_id, user_id);
CREATE INDEX IF NOT EXISTS club_coord_user_idx ON club_coordinators(user_id);

CREATE TABLE IF NOT EXISTS club_activities (
  id serial PRIMARY KEY,
  club_id integer NOT NULL REFERENCES clubs(id) ON DELETE CASCADE,
  college_id integer REFERENCES colleges(id) ON DELETE CASCADE,
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  activity_type text NOT NULL DEFAULT 'Workshop',
  activity_date text NOT NULL,
  start_time text NOT NULL DEFAULT '',
  end_time text NOT NULL DEFAULT '',
  venue text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'Scheduled',
  created_by integer REFERENCES profiles(id) ON DELETE SET NULL,
  created_at timestamp NOT NULL DEFAULT now(),
  updated_at timestamp NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS club_activities_club_idx ON club_activities(club_id);

CREATE TABLE IF NOT EXISTS club_activity_attendance (
  id serial PRIMARY KEY,
  activity_id integer NOT NULL REFERENCES club_activities(id) ON DELETE CASCADE,
  club_id integer NOT NULL REFERENCES clubs(id) ON DELETE CASCADE,
  user_id integer NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'present',
  verification_method text NOT NULL DEFAULT 'manual',
  marked_by integer REFERENCES profiles(id) ON DELETE SET NULL,
  notes text NOT NULL DEFAULT '',
  marked_at timestamp NOT NULL DEFAULT now(),
  created_at timestamp NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS club_activity_att_unique_idx ON club_activity_attendance(activity_id, user_id);
CREATE INDEX IF NOT EXISTS club_activity_att_user_idx ON club_activity_attendance(user_id);

CREATE TABLE IF NOT EXISTS volunteer_teams (
  id serial PRIMARY KEY,
  college_id integer REFERENCES colleges(id) ON DELETE CASCADE,
  event_id integer REFERENCES events(id) ON DELETE CASCADE,
  club_id integer REFERENCES clubs(id) ON DELETE CASCADE,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  location_area text NOT NULL DEFAULT '',
  max_members integer NOT NULL DEFAULT 20,
  created_by integer REFERENCES profiles(id) ON DELETE SET NULL,
  created_at timestamp NOT NULL DEFAULT now(),
  updated_at timestamp NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS vol_teams_college_idx ON volunteer_teams(college_id);
CREATE INDEX IF NOT EXISTS vol_teams_event_idx ON volunteer_teams(event_id);

CREATE TABLE IF NOT EXISTS volunteer_team_members (
  id serial PRIMARY KEY,
  team_id integer NOT NULL REFERENCES volunteer_teams(id) ON DELETE CASCADE,
  user_id integer NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  assignment_id integer REFERENCES volunteer_assignments(id) ON DELETE SET NULL,
  role_in_team text NOT NULL DEFAULT 'Volunteer',
  status text NOT NULL DEFAULT 'active',
  added_by integer REFERENCES profiles(id) ON DELETE SET NULL,
  created_at timestamp NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS vol_team_member_unique_idx ON volunteer_team_members(team_id, user_id);
CREATE INDEX IF NOT EXISTS vol_team_member_user_idx ON volunteer_team_members(user_id);

CREATE TABLE IF NOT EXISTS volunteer_leaders (
  id serial PRIMARY KEY,
  team_id integer NOT NULL REFERENCES volunteer_teams(id) ON DELETE CASCADE,
  user_id integer NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  college_id integer REFERENCES colleges(id) ON DELETE CASCADE,
  event_id integer REFERENCES events(id) ON DELETE CASCADE,
  club_id integer REFERENCES clubs(id) ON DELETE CASCADE,
  title text NOT NULL DEFAULT 'Volunteer Leader',
  status text NOT NULL DEFAULT 'active',
  assigned_by integer REFERENCES profiles(id) ON DELETE SET NULL,
  approved_by integer REFERENCES profiles(id) ON DELETE SET NULL,
  created_at timestamp NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS vol_leader_team_user_unique_idx ON volunteer_leaders(team_id, user_id);
CREATE INDEX IF NOT EXISTS vol_leader_user_idx ON volunteer_leaders(user_id);

CREATE TABLE IF NOT EXISTS volunteer_duty_schedules (
  id serial PRIMARY KEY,
  team_id integer NOT NULL REFERENCES volunteer_teams(id) ON DELETE CASCADE,
  event_id integer REFERENCES events(id) ON DELETE CASCADE,
  college_id integer REFERENCES colleges(id) ON DELETE CASCADE,
  title text NOT NULL,
  shift_date text NOT NULL DEFAULT '',
  start_time text NOT NULL DEFAULT '',
  end_time text NOT NULL DEFAULT '',
  location_area text NOT NULL DEFAULT '',
  assigned_user_id integer REFERENCES profiles(id) ON DELETE SET NULL,
  notes text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'Scheduled',
  created_by integer REFERENCES profiles(id) ON DELETE SET NULL,
  created_at timestamp NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS vol_duty_team_idx ON volunteer_duty_schedules(team_id);

CREATE TABLE IF NOT EXISTS volunteer_checklists (
  id serial PRIMARY KEY,
  team_id integer NOT NULL REFERENCES volunteer_teams(id) ON DELETE CASCADE,
  event_id integer REFERENCES events(id) ON DELETE CASCADE,
  college_id integer REFERENCES colleges(id) ON DELETE CASCADE,
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  is_completed boolean NOT NULL DEFAULT false,
  completed_by integer REFERENCES profiles(id) ON DELETE SET NULL,
  completed_at timestamp,
  created_by integer REFERENCES profiles(id) ON DELETE SET NULL,
  created_at timestamp NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS vol_checklist_team_idx ON volunteer_checklists(team_id);

CREATE TABLE IF NOT EXISTS volunteer_issue_reports (
  id serial PRIMARY KEY,
  team_id integer NOT NULL REFERENCES volunteer_teams(id) ON DELETE CASCADE,
  event_id integer REFERENCES events(id) ON DELETE CASCADE,
  college_id integer REFERENCES colleges(id) ON DELETE CASCADE,
  reporter_id integer NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  title text NOT NULL,
  severity text NOT NULL DEFAULT 'medium',
  description text NOT NULL,
  status text NOT NULL DEFAULT 'open',
  resolution_notes text NOT NULL DEFAULT '',
  resolved_by integer REFERENCES profiles(id) ON DELETE SET NULL,
  created_at timestamp NOT NULL DEFAULT now(),
  updated_at timestamp NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS vol_issues_team_idx ON volunteer_issue_reports(team_id);

CREATE TABLE IF NOT EXISTS event_approvals (
  id serial PRIMARY KEY,
  event_id integer NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  college_id integer REFERENCES colleges(id) ON DELETE CASCADE,
  reviewer_id integer REFERENCES profiles(id) ON DELETE SET NULL,
  reviewer_role text NOT NULL,
  stage text NOT NULL DEFAULT 'admin_review',
  decision text NOT NULL,
  comments text NOT NULL DEFAULT '',
  created_at timestamp NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS event_approvals_event_idx ON event_approvals(event_id);

CREATE TABLE IF NOT EXISTS attendance_audit_logs (
  id serial PRIMARY KEY,
  attendance_type text NOT NULL,
  attendance_record_id integer NOT NULL,
  target_user_id integer REFERENCES profiles(id) ON DELETE SET NULL,
  college_id integer REFERENCES colleges(id) ON DELETE CASCADE,
  event_id integer REFERENCES events(id) ON DELETE CASCADE,
  club_id integer REFERENCES clubs(id) ON DELETE CASCADE,
  previous_status text NOT NULL DEFAULT '',
  new_status text NOT NULL,
  previous_hours integer,
  new_hours integer,
  reason text NOT NULL DEFAULT '',
  edited_by integer REFERENCES profiles(id) ON DELETE SET NULL,
  created_at timestamp NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS att_audit_college_idx ON attendance_audit_logs(college_id);
CREATE INDEX IF NOT EXISTS att_audit_target_idx ON attendance_audit_logs(target_user_id);

-- Multi-college Row Level Security (RLS) policies for PostgreSQL / Supabase environments
ALTER TABLE club_activities ENABLE ROW LEVEL SECURITY;
ALTER TABLE club_activity_attendance ENABLE ROW LEVEL SECURITY;
ALTER TABLE volunteer_teams ENABLE ROW LEVEL SECURITY;
ALTER TABLE volunteer_leaders ENABLE ROW LEVEL SECURITY;
ALTER TABLE event_approvals ENABLE ROW LEVEL SECURITY;
ALTER TABLE attendance_audit_logs ENABLE ROW LEVEL SECURITY;
