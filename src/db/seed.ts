import { db } from './index.ts';
import { eventCategories, roles } from './schema.ts';

/**
 * STRICT NO-DUMMY-DATA POLICY:
 * This module ONLY populates static system taxonomy (RBAC role definitions and
 * the 14 official event categories). It NEVER inserts fake colleges, students,
 * organizers, events, clubs, announcements, projects, volunteers, or certificates.
 */
let taxonomyPromise: Promise<void> | null = null;

const SYSTEM_ROLES = [
  {
    code: 'student',
    name: 'Student',
    description: 'Participate in campus events, volunteer opportunities, clubs, StudyHub, TeamUp, and IdeaForge AI.',
    permissions: ['events:register', 'volunteers:apply', 'projects:manage_own', 'ideas:generate', 'certificates:view_own'],
  },
  {
    code: 'faculty',
    name: 'Faculty',
    description: 'Supervise college student projects, mentor teams, publish academic notices, and review assigned campus events.',
    permissions: ['faculty:classes', 'projects:supervise_college', 'mentorship:manage', 'announcements:publish_academic'],
  },
  {
    code: 'college_organizer',
    name: 'College Organizer',
    description: 'Create and manage verified college events, registrations, attendance, volunteers, and certificates.',
    permissions: ['events:manage_college', 'attendance:verify', 'volunteers:manage_college', 'certificates:issue_college'],
  },
  {
    code: 'club_coordinator',
    name: 'Club Coordinator',
    description: 'Manage approved college clubs, club memberships, announcements, and club volunteer activities.',
    permissions: ['clubs:manage_assigned', 'announcements:publish_club', 'events:propose_club'],
  },
  {
    code: 'college_admin',
    name: 'College Admin',
    description: 'Manage verified college profile, approve organizers/coordinators, and oversee college events and clubs.',
    permissions: ['college:manage_own', 'organizers:approve_college', 'events:approve_college', 'certificates:oversee_college'],
  },
  {
    code: 'platform_admin',
    name: 'Platform Admin',
    description: 'Review college verifications, manage platform roles, categories, moderation reports, and audit logs.',
    permissions: ['*'],
  },
];

const OFFICIAL_EVENT_CATEGORIES = [
  { name: 'Hackathon', slug: 'hackathon', description: 'Timed product and software/hardware innovation sprints', sortOrder: 1 },
  { name: 'Workshop', slug: 'workshop', description: 'Hands-on technical and creative skill-building sessions', sortOrder: 2 },
  { name: 'Seminar', slug: 'seminar', description: 'Academic lectures, faculty colloquia, and expert talks', sortOrder: 3 },
  { name: 'Technical Competition', slug: 'technical-competition', description: 'Coding, robotics, and engineering design contests', sortOrder: 4 },
  { name: 'Cultural Event', slug: 'cultural-event', description: 'Arts, music, theater, and campus cultural showcases', sortOrder: 5 },
  { name: 'Sports Event', slug: 'sports-event', description: 'Inter-college and intra-campus athletic tournaments', sortOrder: 6 },
  { name: 'Ideathon', slug: 'ideathon', description: 'Pitching, problem discovery, and startup ideation challenges', sortOrder: 7 },
  { name: 'Bootcamp', slug: 'bootcamp', description: 'Multi-day intensive engineering and product cohorts', sortOrder: 8 },
  { name: 'Guest Lecture', slug: 'guest-lecture', description: 'Invited industry and research leader keynotes', sortOrder: 9 },
  { name: 'Career Fair', slug: 'career-fair', description: 'Recruiting expos, portfolio reviews, and internship drives', sortOrder: 10 },
  { name: 'Exhibition', slug: 'exhibition', description: 'Hardware demos, maker expos, and project galleries', sortOrder: 11 },
  { name: 'Community Drive', slug: 'community-drive', description: 'Social impact, sustainability, and outreach initiatives', sortOrder: 12 },
  { name: 'Club Orientation', slug: 'club-orientation', description: 'Student chapter onboarding and open houses', sortOrder: 13 },
  { name: 'Conference', slug: 'conference', description: 'Multi-track student symposia and research conferences', sortOrder: 14 },
];

export async function ensureSystemTaxonomy(): Promise<void> {
  if (!taxonomyPromise) {
    taxonomyPromise = (async () => {
      for (const role of SYSTEM_ROLES) {
        await db.insert(roles).values(role).onConflictDoNothing();
      }
      for (const category of OFFICIAL_EVENT_CATEGORIES) {
        await db.insert(eventCategories).values(category).onConflictDoNothing();
      }
    })().catch((err) => {
      taxonomyPromise = null;
      console.error('Failed to ensure system taxonomy:', err);
    });
  }
  await taxonomyPromise;
}
