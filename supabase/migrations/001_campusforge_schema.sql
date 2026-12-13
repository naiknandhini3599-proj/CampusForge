-- CampusForge Complete Multi-College Ecosystem PostgreSQL + Supabase RLS Schema
-- Covers 36+ normalized domain entities, Supabase Auth helpers, Storage buckets, and Row-Level Security

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. System Roles & Event Categories
CREATE TABLE IF NOT EXISTS public.roles (
  id SERIAL PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  permissions JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.event_categories (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  slug TEXT NOT NULL UNIQUE,
  description TEXT NOT NULL DEFAULT '',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INTEGER NOT NULL DEFAULT 0
);

-- 2. Colleges & Verification
CREATE TABLE IF NOT EXISTS public.colleges (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  short_code TEXT NOT NULL DEFAULT '',
  domain TEXT NOT NULL DEFAULT '',
  city TEXT NOT NULL DEFAULT '',
  state TEXT NOT NULL DEFAULT '',
  country TEXT NOT NULL DEFAULT '',
  website TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  logo_url TEXT NOT NULL DEFAULT '',
  verification_status TEXT NOT NULL DEFAULT 'pending_verification',
  is_verified BOOLEAN NOT NULL DEFAULT FALSE,
  verified_at TIMESTAMPTZ,
  verified_by INTEGER,
  created_by INTEGER,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Profiles (Users)
CREATE TABLE IF NOT EXISTS public.profiles (
  id SERIAL PRIMARY KEY,
  uid TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL,
  full_name TEXT NOT NULL DEFAULT 'Campus Innovator',
  role TEXT NOT NULL DEFAULT 'student',
  account_status TEXT NOT NULL DEFAULT 'active',
  college_id INTEGER REFERENCES public.colleges(id) ON DELETE SET NULL,
  college_name TEXT NOT NULL DEFAULT '',
  department TEXT NOT NULL DEFAULT '',
  academic_year TEXT NOT NULL DEFAULT '',
  student_id_number TEXT NOT NULL DEFAULT '',
  bio TEXT NOT NULL DEFAULT '',
  skills JSONB NOT NULL DEFAULT '[]'::jsonb,
  interests JSONB NOT NULL DEFAULT '[]'::jsonb,
  avatar_url TEXT NOT NULL DEFAULT '',
  portfolio_url TEXT NOT NULL DEFAULT '',
  github_url TEXT NOT NULL DEFAULT '',
  linkedin_url TEXT NOT NULL DEFAULT '',
  email_verified BOOLEAN NOT NULL DEFAULT FALSE,
  is_seeded BOOLEAN NOT NULL DEFAULT FALSE,
  profile_completed BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.uploaded_files (
  id SERIAL PRIMARY KEY,
  uploader_id INTEGER REFERENCES public.profiles(id) ON DELETE SET NULL,
  college_id INTEGER REFERENCES public.colleges(id) ON DELETE SET NULL,
  visibility TEXT NOT NULL DEFAULT 'public',
  original_name TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  data_base64 TEXT NOT NULL,
  is_public BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.college_verification_requests (
  id SERIAL PRIMARY KEY,
  college_id INTEGER NOT NULL REFERENCES public.colleges(id) ON DELETE CASCADE,
  submitted_by INTEGER NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  requester_name TEXT NOT NULL,
  requester_email TEXT NOT NULL,
  requester_role TEXT NOT NULL DEFAULT 'college_admin',
  official_domain TEXT NOT NULL DEFAULT '',
  document_file_id INTEGER REFERENCES public.uploaded_files(id) ON DELETE SET NULL,
  document_name TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending_verification',
  reviewer_id INTEGER REFERENCES public.profiles(id) ON DELETE SET NULL,
  review_notes TEXT NOT NULL DEFAULT '',
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.college_memberships (
  id SERIAL PRIMARY KEY,
  college_id INTEGER NOT NULL REFERENCES public.colleges(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  membership_role TEXT NOT NULL DEFAULT 'student',
  status TEXT NOT NULL DEFAULT 'pending',
  department TEXT NOT NULL DEFAULT '',
  verification_note TEXT NOT NULL DEFAULT '',
  approved_by INTEGER REFERENCES public.profiles(id) ON DELETE SET NULL,
  approved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (college_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.organizer_permissions (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  college_id INTEGER NOT NULL REFERENCES public.colleges(id) ON DELETE CASCADE,
  can_create_events BOOLEAN NOT NULL DEFAULT TRUE,
  can_manage_volunteers BOOLEAN NOT NULL DEFAULT TRUE,
  can_issue_certificates BOOLEAN NOT NULL DEFAULT TRUE,
  can_manage_clubs BOOLEAN NOT NULL DEFAULT FALSE,
  can_verify_attendance BOOLEAN NOT NULL DEFAULT TRUE,
  granted_by INTEGER REFERENCES public.profiles(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'active',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, college_id)
);

-- 4. Clubs & Memberships
CREATE TABLE IF NOT EXISTS public.clubs (
  id SERIAL PRIMARY KEY,
  college_id INTEGER REFERENCES public.colleges(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  description TEXT NOT NULL,
  activities JSONB NOT NULL DEFAULT '[]'::jsonb,
  meeting_schedule TEXT NOT NULL DEFAULT '',
  president_name TEXT NOT NULL DEFAULT '',
  coordinator_id INTEGER REFERENCES public.profiles(id) ON DELETE SET NULL,
  image_url TEXT NOT NULL DEFAULT '',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  is_seeded BOOLEAN NOT NULL DEFAULT FALSE,
  created_by INTEGER REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.club_members (
  id SERIAL PRIMARY KEY,
  club_id INTEGER NOT NULL REFERENCES public.clubs(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pending',
  role TEXT NOT NULL DEFAULT 'member',
  join_message TEXT NOT NULL DEFAULT '',
  reviewed_by INTEGER REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (club_id, user_id)
);

-- 5. Certificate Templates, Events, Registrations & Attendance
CREATE TABLE IF NOT EXISTS public.certificate_templates (
  id SERIAL PRIMARY KEY,
  college_id INTEGER REFERENCES public.colleges(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  certificate_type TEXT NOT NULL DEFAULT 'participant',
  title_text TEXT NOT NULL DEFAULT 'Certificate of Participation',
  subtitle_text TEXT NOT NULL DEFAULT 'Presented by CampusForge & Verified Institution',
  body_template TEXT NOT NULL DEFAULT 'This certifies that {{recipientName}} participated in {{eventTitle}} organized by {{collegeName}}.',
  issuer_name TEXT NOT NULL DEFAULT '',
  issuer_title TEXT NOT NULL DEFAULT 'Event Organizer',
  accent_color TEXT NOT NULL DEFAULT '#3D1E4D',
  created_by INTEGER REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.events (
  id SERIAL PRIMARY KEY,
  college_id INTEGER REFERENCES public.colleges(id) ON DELETE CASCADE,
  club_id INTEGER REFERENCES public.clubs(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  category TEXT NOT NULL,
  format TEXT NOT NULL DEFAULT 'Offline',
  status TEXT NOT NULL DEFAULT 'Published',
  event_date TEXT NOT NULL,
  end_date TEXT NOT NULL DEFAULT '',
  event_time TEXT NOT NULL,
  venue TEXT NOT NULL DEFAULT '',
  online_meeting_url TEXT NOT NULL DEFAULT '',
  online_access_notes TEXT NOT NULL DEFAULT '',
  organizer TEXT NOT NULL,
  organizer_id INTEGER REFERENCES public.profiles(id) ON DELETE SET NULL,
  registration_deadline TEXT NOT NULL,
  eligibility TEXT NOT NULL DEFAULT 'all_colleges',
  eligibility_details TEXT NOT NULL DEFAULT 'Open to verified students',
  image_url TEXT NOT NULL DEFAULT '',
  max_capacity INTEGER NOT NULL DEFAULT 150,
  requires_approval BOOLEAN NOT NULL DEFAULT FALSE,
  volunteer_recruitment_open BOOLEAN NOT NULL DEFAULT FALSE,
  certificate_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  certificate_template_id INTEGER REFERENCES public.certificate_templates(id) ON DELETE SET NULL,
  check_in_secret TEXT NOT NULL DEFAULT '',
  is_seeded BOOLEAN NOT NULL DEFAULT FALSE,
  created_by INTEGER REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.event_registrations (
  id SERIAL PRIMARY KEY,
  event_id INTEGER NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'registered',
  notes TEXT NOT NULL DEFAULT '',
  team_name TEXT NOT NULL DEFAULT '',
  ticket_code TEXT NOT NULL DEFAULT '',
  reviewed_by INTEGER REFERENCES public.profiles(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (event_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.event_attendance (
  id SERIAL PRIMARY KEY,
  event_id INTEGER NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  registration_id INTEGER REFERENCES public.event_registrations(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'present',
  check_in_method TEXT NOT NULL DEFAULT 'organizer_manual',
  check_in_token TEXT NOT NULL DEFAULT '',
  verified_by INTEGER REFERENCES public.profiles(id) ON DELETE SET NULL,
  checked_in_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (event_id, user_id)
);

-- 6. Volunteer System
CREATE TABLE IF NOT EXISTS public.volunteer_opportunities (
  id SERIAL PRIMARY KEY,
  event_id INTEGER REFERENCES public.events(id) ON DELETE CASCADE,
  club_id INTEGER REFERENCES public.clubs(id) ON DELETE CASCADE,
  college_id INTEGER REFERENCES public.colleges(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  role_name TEXT NOT NULL,
  description TEXT NOT NULL,
  duties JSONB NOT NULL DEFAULT '[]'::jsonb,
  slots_needed INTEGER NOT NULL DEFAULT 10,
  hours_estimated INTEGER NOT NULL DEFAULT 6,
  deadline TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'open',
  created_by INTEGER REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.volunteer_applications (
  id SERIAL PRIMARY KEY,
  opportunity_id INTEGER NOT NULL REFERENCES public.volunteer_opportunities(id) ON DELETE CASCADE,
  event_id INTEGER REFERENCES public.events(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  motivation TEXT NOT NULL DEFAULT '',
  skills_summary TEXT NOT NULL DEFAULT '',
  availability TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending',
  reviewed_by INTEGER REFERENCES public.profiles(id) ON DELETE SET NULL,
  review_notes TEXT NOT NULL DEFAULT '',
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (opportunity_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.volunteer_assignments (
  id SERIAL PRIMARY KEY,
  application_id INTEGER REFERENCES public.volunteer_applications(id) ON DELETE SET NULL,
  opportunity_id INTEGER REFERENCES public.volunteer_opportunities(id) ON DELETE CASCADE,
  event_id INTEGER REFERENCES public.events(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  assigned_role TEXT NOT NULL,
  shift_time TEXT NOT NULL DEFAULT '',
  location_area TEXT NOT NULL DEFAULT '',
  assigned_by INTEGER REFERENCES public.profiles(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'active',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.volunteer_tasks (
  id SERIAL PRIMARY KEY,
  assignment_id INTEGER NOT NULL REFERENCES public.volunteer_assignments(id) ON DELETE CASCADE,
  event_id INTEGER REFERENCES public.events(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  instructions TEXT NOT NULL DEFAULT '',
  due_at TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'Assigned',
  submission_note TEXT NOT NULL DEFAULT '',
  verified_by INTEGER REFERENCES public.profiles(id) ON DELETE SET NULL,
  verified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.volunteer_attendance (
  id SERIAL PRIMARY KEY,
  assignment_id INTEGER NOT NULL REFERENCES public.volunteer_assignments(id) ON DELETE CASCADE,
  event_id INTEGER REFERENCES public.events(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  hours_logged INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'present',
  verified_by INTEGER REFERENCES public.profiles(id) ON DELETE SET NULL,
  notes TEXT NOT NULL DEFAULT '',
  verified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (assignment_id, user_id)
);

-- 7. Certificates & Public Verification
CREATE TABLE IF NOT EXISTS public.certificates (
  id SERIAL PRIMARY KEY,
  certificate_code TEXT NOT NULL UNIQUE,
  recipient_user_id INTEGER NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  recipient_name TEXT NOT NULL,
  recipient_email TEXT NOT NULL DEFAULT '',
  college_id INTEGER REFERENCES public.colleges(id) ON DELETE SET NULL,
  college_name TEXT NOT NULL DEFAULT '',
  event_id INTEGER REFERENCES public.events(id) ON DELETE SET NULL,
  event_title TEXT NOT NULL,
  club_id INTEGER REFERENCES public.clubs(id) ON DELETE SET NULL,
  template_id INTEGER REFERENCES public.certificate_templates(id) ON DELETE SET NULL,
  certificate_type TEXT NOT NULL DEFAULT 'participant',
  role_or_achievement TEXT NOT NULL DEFAULT 'Participant',
  issue_date TEXT NOT NULL,
  issued_by INTEGER REFERENCES public.profiles(id) ON DELETE SET NULL,
  issuer_name TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'valid',
  revoked_at TIMESTAMPTZ,
  revoked_by INTEGER REFERENCES public.profiles(id) ON DELETE SET NULL,
  revocation_reason TEXT NOT NULL DEFAULT '',
  pdf_file_id INTEGER REFERENCES public.uploaded_files(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.certificate_verification_records (
  id SERIAL PRIMARY KEY,
  certificate_id INTEGER NOT NULL UNIQUE REFERENCES public.certificates(id) ON DELETE CASCADE,
  certificate_code TEXT NOT NULL UNIQUE,
  verified_status TEXT NOT NULL DEFAULT 'valid',
  last_verified_at TIMESTAMPTZ,
  verification_count INTEGER NOT NULL DEFAULT 0,
  metadata_summary JSONB NOT NULL DEFAULT '{}'::jsonb
);

-- 8. Announcements, Projects, IdeaForge, Teams, StudyHub, Feedback & Audit
CREATE TABLE IF NOT EXISTS public.announcements (
  id SERIAL PRIMARY KEY,
  college_id INTEGER REFERENCES public.colleges(id) ON DELETE CASCADE,
  club_id INTEGER REFERENCES public.clubs(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  category TEXT NOT NULL,
  summary TEXT NOT NULL,
  content TEXT NOT NULL,
  author_name TEXT NOT NULL DEFAULT 'Campus Administration',
  is_pinned BOOLEAN NOT NULL DEFAULT FALSE,
  is_seeded BOOLEAN NOT NULL DEFAULT FALSE,
  created_by INTEGER REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.projects (
  id SERIAL PRIMARY KEY,
  owner_id INTEGER NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  college_id INTEGER REFERENCES public.colleges(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  overview TEXT NOT NULL DEFAULT '',
  problem_statement TEXT NOT NULL DEFAULT '',
  proposed_solution TEXT NOT NULL DEFAULT '',
  target_audience TEXT NOT NULL DEFAULT '',
  main_features JSONB NOT NULL DEFAULT '[]'::jsonb,
  unique_selling_points JSONB NOT NULL DEFAULT '[]'::jsonb,
  tech_stack JSONB NOT NULL DEFAULT '[]'::jsonb,
  required_skills JSONB NOT NULL DEFAULT '[]'::jsonb,
  roadmap JSONB NOT NULL DEFAULT '[]'::jsonb,
  module_breakdown JSONB NOT NULL DEFAULT '[]'::jsonb,
  database_structure JSONB NOT NULL DEFAULT '[]'::jsonb,
  possible_challenges JSONB NOT NULL DEFAULT '[]'::jsonb,
  future_enhancements JSONB NOT NULL DEFAULT '[]'::jsonb,
  category TEXT NOT NULL DEFAULT 'Web Development',
  difficulty TEXT NOT NULL DEFAULT 'Intermediate',
  duration TEXT NOT NULL DEFAULT '1 Month',
  status TEXT NOT NULL DEFAULT 'In Progress',
  is_ai_generated BOOLEAN NOT NULL DEFAULT FALSE,
  is_published_to_showcase BOOLEAN NOT NULL DEFAULT FALSE,
  cover_image_url TEXT NOT NULL DEFAULT '',
  demo_url TEXT NOT NULL DEFAULT '',
  github_url TEXT NOT NULL DEFAULT '',
  team_size_target INTEGER NOT NULL DEFAULT 4,
  collaboration_notes TEXT NOT NULL DEFAULT '',
  is_seeded BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.generated_ideas (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  prompt_input TEXT NOT NULL,
  category TEXT NOT NULL,
  difficulty TEXT NOT NULL,
  duration TEXT NOT NULL,
  preferred_tech TEXT NOT NULL DEFAULT '',
  plan_json JSONB NOT NULL,
  converted_project_id INTEGER REFERENCES public.projects(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.project_members (
  id SERIAL PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'Member',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (project_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.teams (
  id SERIAL PRIMARY KEY,
  project_id INTEGER REFERENCES public.projects(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  open_roles JSONB NOT NULL DEFAULT '[]'::jsonb,
  max_size INTEGER NOT NULL DEFAULT 4,
  created_by INTEGER NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.team_members (
  id SERIAL PRIMARY KEY,
  team_id INTEGER NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'Member',
  joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (team_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.project_tasks (
  id SERIAL PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  assignee_id INTEGER REFERENCES public.profiles(id) ON DELETE SET NULL,
  assignee_name TEXT NOT NULL DEFAULT 'Unassigned',
  due_date TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'To Do',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.collaboration_requests (
  id SERIAL PRIMARY KEY,
  sender_id INTEGER NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  receiver_id INTEGER NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  project_id INTEGER REFERENCES public.projects(id) ON DELETE CASCADE,
  team_id INTEGER REFERENCES public.teams(id) ON DELETE SET NULL,
  request_type TEXT NOT NULL DEFAULT 'invite',
  project_title TEXT NOT NULL DEFAULT '',
  message TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.study_resources (
  id SERIAL PRIMARY KEY,
  uploader_id INTEGER NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  college_id INTEGER REFERENCES public.colleges(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  category TEXT NOT NULL,
  subject TEXT NOT NULL,
  semester TEXT NOT NULL,
  description TEXT NOT NULL,
  file_id INTEGER,
  file_name TEXT NOT NULL,
  file_size INTEGER NOT NULL DEFAULT 0,
  mime_type TEXT NOT NULL DEFAULT 'application/pdf',
  download_count INTEGER NOT NULL DEFAULT 0,
  is_seeded BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.bookmarks (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  target_type TEXT NOT NULL,
  target_id INTEGER NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, target_type, target_id)
);

CREATE TABLE IF NOT EXISTS public.project_bookmarks (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  project_id INTEGER NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, project_id)
);

CREATE TABLE IF NOT EXISTS public.project_likes (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  project_id INTEGER NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, project_id)
);

CREATE TABLE IF NOT EXISTS public.notifications (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  link TEXT NOT NULL DEFAULT '/dashboard',
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  email_dispatched BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.event_feedback (
  id SERIAL PRIMARY KEY,
  event_id INTEGER NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment TEXT NOT NULL DEFAULT '',
  would_recommend BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (event_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.reports (
  id SERIAL PRIMARY KEY,
  reporter_id INTEGER NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  college_id INTEGER REFERENCES public.colleges(id) ON DELETE SET NULL,
  target_type TEXT NOT NULL,
  target_id INTEGER NOT NULL,
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',
  admin_notes TEXT NOT NULL DEFAULT '',
  resolved_by INTEGER REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.audit_logs (
  id SERIAL PRIMARY KEY,
  actor_id INTEGER REFERENCES public.profiles(id) ON DELETE SET NULL,
  actor_email TEXT NOT NULL DEFAULT '',
  actor_role TEXT NOT NULL DEFAULT '',
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id INTEGER,
  college_id INTEGER REFERENCES public.colleges(id) ON DELETE SET NULL,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.user_settings (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL UNIQUE REFERENCES public.profiles(id) ON DELETE CASCADE,
  email_notifications BOOLEAN NOT NULL DEFAULT TRUE,
  event_reminders BOOLEAN NOT NULL DEFAULT TRUE,
  team_invite_alerts BOOLEAN NOT NULL DEFAULT TRUE,
  profile_visibility TEXT NOT NULL DEFAULT 'campus',
  show_college_publicly BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ==========================================================
-- Supabase RLS Helper Functions & Strict Row-Level Security
-- ==========================================================
CREATE OR REPLACE FUNCTION public.current_profile_id()
RETURNS INTEGER LANGUAGE SQL STABLE SECURITY DEFINER AS $$
  SELECT id FROM public.profiles WHERE uid = auth.uid()::text LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.current_profile_role()
RETURNS TEXT LANGUAGE SQL STABLE SECURITY DEFINER AS $$
  SELECT role FROM public.profiles WHERE uid = auth.uid()::text LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.is_platform_admin()
RETURNS BOOLEAN LANGUAGE SQL STABLE SECURITY DEFINER AS $$
  SELECT COALESCE(public.current_profile_role() = 'platform_admin', FALSE);
$$;

ALTER TABLE public.colleges ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.college_verification_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.college_memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organizer_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.event_registrations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.event_attendance ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.volunteer_opportunities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.volunteer_applications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.volunteer_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.volunteer_tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.volunteer_attendance ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.certificates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.certificate_verification_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.clubs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.club_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bookmarks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.generated_ideas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.collaboration_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.study_resources ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.event_feedback ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_settings ENABLE ROW LEVEL SECURITY;

CREATE POLICY "colleges_public_verified" ON public.colleges FOR SELECT USING (is_verified = TRUE OR created_by = public.current_profile_id() OR public.is_platform_admin());
CREATE POLICY "profiles_read_own_or_public" ON public.profiles FOR SELECT USING (uid = auth.uid()::text OR public.is_platform_admin());
CREATE POLICY "profiles_update_own" ON public.profiles FOR UPDATE USING (uid = auth.uid()::text) WITH CHECK (uid = auth.uid()::text);
CREATE POLICY "events_read_published" ON public.events FOR SELECT USING (status IN ('Published','Registration Open','Registration Closed','Ongoing','Completed') OR organizer_id = public.current_profile_id() OR public.is_platform_admin());
CREATE POLICY "registrations_own_or_organizer" ON public.event_registrations FOR ALL USING (user_id = public.current_profile_id() OR public.is_platform_admin());
CREATE POLICY "certificates_own_or_admin" ON public.certificates FOR SELECT USING (recipient_user_id = public.current_profile_id() OR public.is_platform_admin());
CREATE POLICY "cert_verification_public_read" ON public.certificate_verification_records FOR SELECT USING (TRUE);
CREATE POLICY "ideas_own" ON public.generated_ideas FOR ALL USING (user_id = public.current_profile_id());
CREATE POLICY "notifications_own" ON public.notifications FOR ALL USING (user_id = public.current_profile_id());
CREATE POLICY "audit_platform_admin_only" ON public.audit_logs FOR SELECT USING (public.is_platform_admin());

-- Supabase Storage Buckets (run in Supabase SQL editor when deploying to Supabase)
INSERT INTO storage.buckets (id, name, public) VALUES ('event-posters', 'event-posters', true) ON CONFLICT (id) DO NOTHING;
INSERT INTO storage.buckets (id, name, public) VALUES ('study-resources', 'study-resources', false) ON CONFLICT (id) DO NOTHING;
INSERT INTO storage.buckets (id, name, public) VALUES ('verification-docs', 'verification-docs', false) ON CONFLICT (id) DO NOTHING;
INSERT INTO storage.buckets (id, name, public) VALUES ('certificates', 'certificates', false) ON CONFLICT (id) DO NOTHING;
INSERT INTO storage.buckets (id, name, public) VALUES ('avatars', 'avatars', true) ON CONFLICT (id) DO NOTHING;
