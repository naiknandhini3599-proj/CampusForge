import {
  pgTable,
  serial,
  text,
  integer,
  boolean,
  timestamp,
  jsonb,
  uniqueIndex,
  index,
} from 'drizzle-orm/pg-core';

export type UserRole =
  | 'student'
  | 'club_member'
  | 'volunteer'
  | 'volunteer_leader'
  | 'club_coordinator'
  | 'faculty'
  | 'college_organizer'
  | 'college_admin'
  | 'platform_admin';

export type CollegeVerificationStatus =
  | 'pending_verification'
  | 'under_review'
  | 'verified'
  | 'rejected'
  | 'suspended';

export type EventStatus =
  | 'Draft'
  | 'Submitted'
  | 'Under Review'
  | 'Pending Approval'
  | 'Approved'
  | 'Changes Requested'
  | 'Rejected'
  | 'Published'
  | 'Registration Open'
  | 'Registration Closed'
  | 'Ongoing'
  | 'Completed'
  | 'Cancelled';

export type EventFormat = 'Online' | 'Offline' | 'Hybrid';

export interface AiProjectPlan {
  projectTitle: string;
  projectOverview: string;
  problemStatement: string;
  proposedSolution: string;
  targetAudience: string;
  mainFeatures: string[];
  uniqueSellingPoints: string[];
  recommendedTechStack: string[];
  requiredSkills: string[];
  developmentRoadmap: { phase: string; duration: string; deliverables: string[] }[];
  moduleBreakdown: { moduleName: string; description: string }[];
  suggestedDatabaseStructure: { tableName: string; purpose: string; keyColumns: string[] }[];
  possibleChallenges: string[];
  futureEnhancements: string[];
}

export const roles = pgTable('roles', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  name: text('name').notNull(),
  description: text('description').notNull().default(''),
  permissions: jsonb('permissions').$type<string[]>().notNull().default([]),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const eventCategories = pgTable('event_categories', {
  id: serial('id').primaryKey(),
  name: text('name').notNull().unique(),
  slug: text('slug').notNull().unique(),
  description: text('description').notNull().default(''),
  isActive: boolean('is_active').notNull().default(true),
  sortOrder: integer('sort_order').notNull().default(0),
});

export interface CollegeApprovalPolicy {
  workflowType: 'standard' | 'faculty_then_admin' | 'coordinator_then_faculty_admin' | 'direct_admin';
  requireFacultyAdvisorForClubs: boolean;
  requireFacultyApprovalForClubEvents: boolean;
  allowOrganizerDirectPublish: boolean;
  allowCoordinatorVolunteerSelection: boolean;
}

export interface CollegeClubHierarchyPolicy {
  allowClubMemberJoinAutoApprove: boolean;
  allowCoordinatorPromoteVolunteerLeader: boolean;
  requireFacultyForVolunteerLeader: boolean;
}

export const DEFAULT_COLLEGE_APPROVAL_POLICY: CollegeApprovalPolicy = {
  workflowType: 'standard',
  requireFacultyAdvisorForClubs: false,
  requireFacultyApprovalForClubEvents: false,
  allowOrganizerDirectPublish: false,
  allowCoordinatorVolunteerSelection: true,
};

export const DEFAULT_COLLEGE_CLUB_HIERARCHY_POLICY: CollegeClubHierarchyPolicy = {
  allowClubMemberJoinAutoApprove: false,
  allowCoordinatorPromoteVolunteerLeader: true,
  requireFacultyForVolunteerLeader: false,
};

export const colleges = pgTable(
  'colleges',
  {
    id: serial('id').primaryKey(),
    name: text('name').notNull(),
    shortCode: text('short_code').notNull().default(''),
    domain: text('domain').notNull().default(''),
    city: text('city').notNull().default(''),
    state: text('state').notNull().default(''),
    country: text('country').notNull().default(''),
    website: text('website').notNull().default(''),
    description: text('description').notNull().default(''),
    logoUrl: text('logo_url').notNull().default(''),
    verificationStatus: text('verification_status').notNull().default('pending_verification'),
    isVerified: boolean('is_verified').notNull().default(false),
    verifiedAt: timestamp('verified_at'),
    verifiedBy: integer('verified_by'),
    approvalPolicy: jsonb('approval_policy')
      .$type<CollegeApprovalPolicy>()
      .notNull()
      .default(DEFAULT_COLLEGE_APPROVAL_POLICY),
    clubHierarchyPolicy: jsonb('club_hierarchy_policy')
      .$type<CollegeClubHierarchyPolicy>()
      .notNull()
      .default(DEFAULT_COLLEGE_CLUB_HIERARCHY_POLICY),
    createdBy: integer('created_by'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('colleges_status_idx').on(table.verificationStatus),
    index('colleges_name_idx').on(table.name),
  ],
);

export const profiles = pgTable(
  'profiles',
  {
    id: serial('id').primaryKey(),
    uid: text('uid').notNull().unique(),
    email: text('email').notNull(),
    fullName: text('full_name').notNull().default('Campus Innovator'),
    role: text('role').$type<UserRole>().notNull().default('student'),
    accountStatus: text('account_status').notNull().default('active'), // active | suspended | pending_approval
    collegeId: integer('college_id').references(() => colleges.id, { onDelete: 'set null' }),
    collegeName: text('college_name').notNull().default(''),
    department: text('department').notNull().default(''),
    course: text('course').notNull().default(''),
    academicYear: text('academic_year').notNull().default(''),
    studentIdNumber: text('student_id_number').notNull().default(''),
    bio: text('bio').notNull().default(''),
    skills: jsonb('skills').$type<string[]>().notNull().default([]),
    interests: jsonb('interests').$type<string[]>().notNull().default([]),
    avatarUrl: text('avatar_url').notNull().default(''),
    portfolioUrl: text('portfolio_url').notNull().default(''),
    githubUrl: text('github_url').notNull().default(''),
    linkedinUrl: text('linkedin_url').notNull().default(''),
    emailVerified: boolean('email_verified').notNull().default(false),
    isSeeded: boolean('is_seeded').notNull().default(false),
    profileCompleted: boolean('profile_completed').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('profiles_uid_idx').on(table.uid),
    index('profiles_role_idx').on(table.role),
    index('profiles_college_idx').on(table.collegeId),
  ],
);

export const uploadedFiles = pgTable('uploaded_files', {
  id: serial('id').primaryKey(),
  uploaderId: integer('uploader_id').references(() => profiles.id, { onDelete: 'set null' }),
  collegeId: integer('college_id').references(() => colleges.id, { onDelete: 'set null' }),
  visibility: text('visibility').notNull().default('public'), // public | private_verification | certificate
  originalName: text('original_name').notNull(),
  mimeType: text('mime_type').notNull(),
  sizeBytes: integer('size_bytes').notNull(),
  dataBase64: text('data_base64').notNull(),
  isPublic: boolean('is_public').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const collegeVerificationRequests = pgTable(
  'college_verification_requests',
  {
    id: serial('id').primaryKey(),
    collegeId: integer('college_id')
      .notNull()
      .references(() => colleges.id, { onDelete: 'cascade' }),
    submittedBy: integer('submitted_by')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    requesterName: text('requester_name').notNull(),
    requesterEmail: text('requester_email').notNull(),
    requesterRole: text('requester_role').notNull().default('college_admin'),
    officialDomain: text('official_domain').notNull().default(''),
    documentFileId: integer('document_file_id').references(() => uploadedFiles.id, { onDelete: 'set null' }),
    documentName: text('document_name').notNull().default(''),
    notes: text('notes').notNull().default(''),
    status: text('status').notNull().default('pending_verification'),
    reviewerId: integer('reviewer_id').references(() => profiles.id, { onDelete: 'set null' }),
    reviewNotes: text('review_notes').notNull().default(''),
    reviewedAt: timestamp('reviewed_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('cvr_college_idx').on(table.collegeId), index('cvr_status_idx').on(table.status)],
);

export const collegeMemberships = pgTable(
  'college_memberships',
  {
    id: serial('id').primaryKey(),
    collegeId: integer('college_id')
      .notNull()
      .references(() => colleges.id, { onDelete: 'cascade' }),
    userId: integer('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    membershipRole: text('membership_role').notNull().default('student'),
    status: text('status').notNull().default('pending'), // pending | approved | rejected | suspended
    department: text('department').notNull().default(''),
    verificationNote: text('verification_note').notNull().default(''),
    approvedBy: integer('approved_by').references(() => profiles.id, { onDelete: 'set null' }),
    approvedAt: timestamp('approved_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('college_membership_unique_idx').on(table.collegeId, table.userId),
    index('college_membership_status_idx').on(table.status),
  ],
);

export const userRoles = pgTable(
  'user_roles',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    role: text('role').$type<UserRole>().notNull(),
    collegeId: integer('college_id').references(() => colleges.id, { onDelete: 'cascade' }),
    clubId: integer('club_id'),
    status: text('status').notNull().default('active'), // active | revoked
    grantedBy: integer('granted_by').references(() => profiles.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('user_roles_unique_idx').on(table.userId, table.role),
    index('user_roles_user_idx').on(table.userId),
  ],
);

export const organizerPermissions = pgTable(
  'organizer_permissions',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    collegeId: integer('college_id')
      .notNull()
      .references(() => colleges.id, { onDelete: 'cascade' }),
    canCreateEvents: boolean('can_create_events').notNull().default(true),
    canPublishDirectly: boolean('can_publish_directly').notNull().default(false),
    canManageVolunteers: boolean('can_manage_volunteers').notNull().default(true),
    canIssueCertificates: boolean('can_issue_certificates').notNull().default(true),
    canManageClubs: boolean('can_manage_clubs').notNull().default(false),
    canVerifyAttendance: boolean('can_verify_attendance').notNull().default(true),
    isFacultyCoordinator: boolean('is_faculty_coordinator').notNull().default(false),
    grantedBy: integer('granted_by').references(() => profiles.id, { onDelete: 'set null' }),
    status: text('status').notNull().default('active'), // active | revoked
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('org_perm_unique_idx').on(table.userId, table.collegeId)],
);

export const clubs = pgTable(
  'clubs',
  {
    id: serial('id').primaryKey(),
    collegeId: integer('college_id').references(() => colleges.id, { onDelete: 'set null' }),
    name: text('name').notNull(),
    category: text('category').notNull(),
    description: text('description').notNull(),
    activities: jsonb('activities').$type<string[]>().notNull().default([]),
    meetingSchedule: text('meeting_schedule').notNull().default(''),
    presidentName: text('president_name').notNull().default(''),
    coordinatorId: integer('coordinator_id').references(() => profiles.id, { onDelete: 'set null' }),
    facultyAdvisorId: integer('faculty_advisor_id').references(() => profiles.id, { onDelete: 'set null' }),
    imageUrl: text('image_url').notNull().default(''),
    isActive: boolean('is_active').notNull().default(true),
    isSeeded: boolean('is_seeded').notNull().default(false),
    createdBy: integer('created_by').references(() => profiles.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('clubs_college_idx').on(table.collegeId)],
);

export const clubMembers = pgTable(
  'club_members',
  {
    id: serial('id').primaryKey(),
    clubId: integer('club_id')
      .notNull()
      .references(() => clubs.id, { onDelete: 'cascade' }),
    userId: integer('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    status: text('status').notNull().default('pending'), // pending | active | rejected
    role: text('role').notNull().default('member'), // member | coordinator | volunteer
    joinMessage: text('join_message').notNull().default(''),
    reviewedBy: integer('reviewed_by').references(() => profiles.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('club_member_unique_idx').on(table.clubId, table.userId)],
);
export const clubMemberships = clubMembers;

export const certificateTemplates = pgTable('certificate_templates', {
  id: serial('id').primaryKey(),
  collegeId: integer('college_id').references(() => colleges.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  certificateType: text('certificate_type').notNull().default('participant'), // participant | volunteer | winner | coordinator
  titleText: text('title_text').notNull().default('Certificate of Participation'),
  subtitleText: text('subtitle_text').notNull().default('Presented by CampusForge & Verified Institution'),
  bodyTemplate: text('body_template').notNull().default('This certifies that {{recipientName}} participated in {{eventTitle}} organized by {{collegeName}}.'),
  issuerName: text('issuer_name').notNull().default(''),
  issuerTitle: text('issuer_title').notNull().default('Event Organizer'),
  accentColor: text('accent_color').notNull().default('#3D1E4D'),
  createdBy: integer('created_by').references(() => profiles.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const events = pgTable(
  'events',
  {
    id: serial('id').primaryKey(),
    collegeId: integer('college_id').references(() => colleges.id, { onDelete: 'cascade' }),
    clubId: integer('club_id').references(() => clubs.id, { onDelete: 'set null' }),
    title: text('title').notNull(),
    description: text('description').notNull(),
    category: text('category').notNull(),
    format: text('format').$type<EventFormat>().notNull().default('Offline'),
    status: text('status').$type<EventStatus>().notNull().default('Published'),
    eventDate: text('event_date').notNull(), // YYYY-MM-DD
    endDate: text('end_date').notNull().default(''),
    eventTime: text('event_time').notNull(),
    venue: text('venue').notNull().default(''),
    onlineMeetingUrl: text('online_meeting_url').notNull().default(''),
    onlineAccessNotes: text('online_access_notes').notNull().default(''),
    organizer: text('organizer').notNull(),
    organizerId: integer('organizer_id').references(() => profiles.id, { onDelete: 'set null' }),
    facultyAdvisorId: integer('faculty_advisor_id').references(() => profiles.id, { onDelete: 'set null' }),
    registrationDeadline: text('registration_deadline').notNull(),
    eligibility: text('eligibility').notNull().default('all_colleges'), // all_colleges | college_only | selected_departments
    eligibilityDetails: text('eligibility_details').notNull().default('Open to verified students'),
    imageUrl: text('image_url').notNull().default(''),
    maxCapacity: integer('max_capacity').notNull().default(150),
    requiresApproval: boolean('requires_approval').notNull().default(false),
    volunteerRecruitmentOpen: boolean('volunteer_recruitment_open').notNull().default(false),
    requiredVolunteerCount: integer('required_volunteer_count').notNull().default(0),
    certificateEnabled: boolean('certificate_enabled').notNull().default(true),
    certificateTemplateId: integer('certificate_template_id').references(() => certificateTemplates.id, {
      onDelete: 'set null',
    }),
    checkInSecret: text('check_in_secret').notNull().default(''),
    submittedAt: timestamp('submitted_at'),
    reviewedBy: integer('reviewed_by').references(() => profiles.id, { onDelete: 'set null' }),
    reviewedAt: timestamp('reviewed_at'),
    reviewNotes: text('review_notes').notNull().default(''),
    cancellationReason: text('cancellation_reason').notNull().default(''),
    registrationOpensAt: text('registration_opens_at').notNull().default(''),
    instructions: text('instructions').notNull().default(''),
    contactInfo: text('contact_info').notNull().default(''),
    volunteerRoleDetails: text('volunteer_role_details').notNull().default(''),
    isSeeded: boolean('is_seeded').notNull().default(false),
    createdBy: integer('created_by').references(() => profiles.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('events_category_idx').on(table.category),
    index('events_date_idx').on(table.eventDate),
    index('events_college_idx').on(table.collegeId),
    index('events_status_idx').on(table.status),
  ],
);

export const eventProposals = pgTable(
  'event_proposals',
  {
    id: serial('id').primaryKey(),
    proposerId: integer('proposer_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    collegeId: integer('college_id').references(() => colleges.id, { onDelete: 'cascade' }),
    clubId: integer('club_id').references(() => clubs.id, { onDelete: 'set null' }),
    title: text('title').notNull(),
    description: text('description').notNull(),
    category: text('category').notNull(),
    format: text('format').$type<EventFormat>().notNull().default('Offline'),
    proposedDate: text('proposed_date').notNull(),
    venue: text('venue').notNull().default(''),
    expectedCapacity: integer('expected_capacity').notNull().default(100),
    objectives: text('objectives').notNull().default(''),
    status: text('status').notNull().default('Pending Review'), // Pending Review | Approved | Changes Requested | Rejected | Converted
    reviewedBy: integer('reviewed_by').references(() => profiles.id, { onDelete: 'set null' }),
    reviewNotes: text('review_notes').notNull().default(''),
    reviewedAt: timestamp('reviewed_at'),
    convertedEventId: integer('converted_event_id').references(() => events.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('event_proposals_proposer_idx').on(table.proposerId), index('event_proposals_college_idx').on(table.collegeId)],
);

export const eventRegistrations = pgTable(
  'event_registrations',
  {
    id: serial('id').primaryKey(),
    eventId: integer('event_id')
      .notNull()
      .references(() => events.id, { onDelete: 'cascade' }),
    userId: integer('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    status: text('status').notNull().default('registered'), // registered | pending_approval | approved | rejected | waitlisted | cancelled
    notes: text('notes').notNull().default(''),
    teamName: text('team_name').notNull().default(''),
    ticketCode: text('ticket_code').notNull().default(''),
    reviewedBy: integer('reviewed_by').references(() => profiles.id, { onDelete: 'set null' }),
    reviewedAt: timestamp('reviewed_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('event_reg_unique_idx').on(table.eventId, table.userId),
    index('event_reg_user_idx').on(table.userId),
  ],
);

export const eventAttendance = pgTable(
  'event_attendance',
  {
    id: serial('id').primaryKey(),
    eventId: integer('event_id')
      .notNull()
      .references(() => events.id, { onDelete: 'cascade' }),
    userId: integer('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    registrationId: integer('registration_id').references(() => eventRegistrations.id, { onDelete: 'set null' }),
    status: text('status').notNull().default('present'), // present | absent | excused
    checkInMethod: text('check_in_method').notNull().default('organizer_manual'), // qr | organizer_manual | online_join
    checkInToken: text('check_in_token').notNull().default(''),
    verifiedBy: integer('verified_by').references(() => profiles.id, { onDelete: 'set null' }),
    checkedInAt: timestamp('checked_in_at').defaultNow().notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('event_attendance_unique_idx').on(table.eventId, table.userId)],
);

export const volunteerOpportunities = pgTable(
  'volunteer_opportunities',
  {
    id: serial('id').primaryKey(),
    eventId: integer('event_id').references(() => events.id, { onDelete: 'cascade' }),
    clubId: integer('club_id').references(() => clubs.id, { onDelete: 'cascade' }),
    collegeId: integer('college_id').references(() => colleges.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    roleName: text('role_name').notNull(),
    description: text('description').notNull(),
    duties: jsonb('duties').$type<string[]>().notNull().default([]),
    slotsNeeded: integer('slots_needed').notNull().default(10),
    hoursEstimated: integer('hours_estimated').notNull().default(6),
    deadline: text('deadline').notNull().default(''),
    status: text('status').notNull().default('open'), // open | closed
    createdBy: integer('created_by').references(() => profiles.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('vol_opp_event_idx').on(table.eventId), index('vol_opp_college_idx').on(table.collegeId)],
);

export const volunteerApplications = pgTable(
  'volunteer_applications',
  {
    id: serial('id').primaryKey(),
    opportunityId: integer('opportunity_id')
      .notNull()
      .references(() => volunteerOpportunities.id, { onDelete: 'cascade' }),
    eventId: integer('event_id').references(() => events.id, { onDelete: 'cascade' }),
    userId: integer('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    motivation: text('motivation').notNull().default(''),
    skillsSummary: text('skills_summary').notNull().default(''),
    availability: text('availability').notNull().default(''),
    preferredTeam: text('preferred_team').notNull().default(''),
    experience: text('experience').notNull().default(''),
    additionalInfo: text('additional_info').notNull().default(''),
    teamId: integer('team_id'),
    status: text('status').notNull().default('applied'), // applied | under_review | shortlisted | selected | approved | rejected | withdrawn
    statusHistory: jsonb('status_history')
      .$type<{ status: string; actorId?: number; note?: string; at: string }[]>()
      .notNull()
      .default([]),
    reviewedBy: integer('reviewed_by').references(() => profiles.id, { onDelete: 'set null' }),
    reviewNotes: text('review_notes').notNull().default(''),
    reviewedAt: timestamp('reviewed_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('vol_app_unique_idx').on(table.opportunityId, table.userId),
    index('vol_app_user_idx').on(table.userId),
  ],
);

export const volunteerAssignments = pgTable(
  'volunteer_assignments',
  {
    id: serial('id').primaryKey(),
    applicationId: integer('application_id').references(() => volunteerApplications.id, { onDelete: 'set null' }),
    opportunityId: integer('opportunity_id').references(() => volunteerOpportunities.id, { onDelete: 'cascade' }),
    eventId: integer('event_id').references(() => events.id, { onDelete: 'cascade' }),
    teamId: integer('team_id'),
    userId: integer('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    assignedRole: text('assigned_role').notNull(),
    isTeamLeader: boolean('is_team_leader').notNull().default(false),
    shiftTime: text('shift_time').notNull().default(''),
    locationArea: text('location_area').notNull().default(''),
    assignedBy: integer('assigned_by').references(() => profiles.id, { onDelete: 'set null' }),
    status: text('status').notNull().default('active'), // active | completed | cancelled
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('vol_assign_user_idx').on(table.userId), index('vol_assign_event_idx').on(table.eventId)],
);

export const volunteerTasks = pgTable(
  'volunteer_tasks',
  {
    id: serial('id').primaryKey(),
    assignmentId: integer('assignment_id')
      .notNull()
      .references(() => volunteerAssignments.id, { onDelete: 'cascade' }),
    eventId: integer('event_id').references(() => events.id, { onDelete: 'cascade' }),
    userId: integer('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    instructions: text('instructions').notNull().default(''),
    dueAt: text('due_at').notNull().default(''),
    status: text('status').notNull().default('Assigned'), // Assigned | In Progress | Submitted | Verified | Rejected
    submissionNote: text('submission_note').notNull().default(''),
    verifiedBy: integer('verified_by').references(() => profiles.id, { onDelete: 'set null' }),
    verifiedAt: timestamp('verified_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('vol_task_user_idx').on(table.userId), index('vol_task_assign_idx').on(table.assignmentId)],
);

export const volunteerAttendance = pgTable(
  'volunteer_attendance',
  {
    id: serial('id').primaryKey(),
    assignmentId: integer('assignment_id')
      .notNull()
      .references(() => volunteerAssignments.id, { onDelete: 'cascade' }),
    eventId: integer('event_id').references(() => events.id, { onDelete: 'cascade' }),
    userId: integer('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    hoursLogged: integer('hours_logged').notNull().default(0),
    status: text('status').notNull().default('present'), // present | verified | absent
    verifiedBy: integer('verified_by').references(() => profiles.id, { onDelete: 'set null' }),
    notes: text('notes').notNull().default(''),
    verifiedAt: timestamp('verified_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('vol_att_unique_idx').on(table.assignmentId, table.userId)],
);

export const certificates = pgTable(
  'certificates',
  {
    id: serial('id').primaryKey(),
    certificateCode: text('certificate_code').notNull().unique(),
    recipientUserId: integer('recipient_user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    recipientName: text('recipient_name').notNull(),
    recipientEmail: text('recipient_email').notNull().default(''),
    collegeId: integer('college_id').references(() => colleges.id, { onDelete: 'set null' }),
    collegeName: text('college_name').notNull().default(''),
    eventId: integer('event_id').references(() => events.id, { onDelete: 'set null' }),
    eventTitle: text('event_title').notNull(),
    clubId: integer('club_id').references(() => clubs.id, { onDelete: 'set null' }),
    templateId: integer('template_id').references(() => certificateTemplates.id, { onDelete: 'set null' }),
    certificateType: text('certificate_type').notNull().default('participant'), // participant | volunteer | club_member | leadership | winner | coordinator
    roleOrAchievement: text('role_or_achievement').notNull().default('Participant'),
    issueDate: text('issue_date').notNull(),
    issuedBy: integer('issued_by').references(() => profiles.id, { onDelete: 'set null' }),
    issuerName: text('issuer_name').notNull().default(''),
    status: text('status').notNull().default('valid'), // valid | revoked
    revokedAt: timestamp('revoked_at'),
    revokedBy: integer('revoked_by').references(() => profiles.id, { onDelete: 'set null' }),
    revocationReason: text('revocation_reason').notNull().default(''),
    correctionReason: text('correction_reason').notNull().default(''),
    correctedFromId: integer('corrected_from_id'),
    pdfFileId: integer('pdf_file_id').references(() => uploadedFiles.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('cert_user_idx').on(table.recipientUserId),
    index('cert_event_idx').on(table.eventId),
    index('cert_code_idx').on(table.certificateCode),
  ],
);

export const certificateVerificationRecords = pgTable('certificate_verification_records', {
  id: serial('id').primaryKey(),
  certificateId: integer('certificate_id')
    .notNull()
    .unique()
    .references(() => certificates.id, { onDelete: 'cascade' }),
  certificateCode: text('certificate_code').notNull().unique(),
  verifiedStatus: text('verified_status').notNull().default('valid'),
  lastVerifiedAt: timestamp('last_verified_at'),
  verificationCount: integer('verification_count').notNull().default(0),
  metadataSummary: jsonb('metadata_summary').$type<Record<string, unknown>>().notNull().default({}),
});

export const announcements = pgTable(
  'announcements',
  {
    id: serial('id').primaryKey(),
    collegeId: integer('college_id').references(() => colleges.id, { onDelete: 'cascade' }),
    clubId: integer('club_id').references(() => clubs.id, { onDelete: 'set null' }),
    title: text('title').notNull(),
    category: text('category').notNull(),
    summary: text('summary').notNull(),
    content: text('content').notNull(),
    authorName: text('author_name').notNull().default('Campus Administration'),
    isPinned: boolean('is_pinned').notNull().default(false),
    isSeeded: boolean('is_seeded').notNull().default(false),
    createdBy: integer('created_by').references(() => profiles.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('announcements_cat_idx').on(table.category)],
);

export const projects = pgTable(
  'projects',
  {
    id: serial('id').primaryKey(),
    ownerId: integer('owner_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    collegeId: integer('college_id').references(() => colleges.id, { onDelete: 'set null' }),
    title: text('title').notNull(),
    overview: text('overview').notNull().default(''),
    problemStatement: text('problem_statement').notNull().default(''),
    proposedSolution: text('proposed_solution').notNull().default(''),
    targetAudience: text('target_audience').notNull().default(''),
    mainFeatures: jsonb('main_features').$type<string[]>().notNull().default([]),
    uniqueSellingPoints: jsonb('unique_selling_points').$type<string[]>().notNull().default([]),
    techStack: jsonb('tech_stack').$type<string[]>().notNull().default([]),
    requiredSkills: jsonb('required_skills').$type<string[]>().notNull().default([]),
    roadmap: jsonb('roadmap')
      .$type<{ phase: string; duration: string; deliverables: string[] }[]>()
      .notNull()
      .default([]),
    moduleBreakdown: jsonb('module_breakdown')
      .$type<{ moduleName: string; description: string }[]>()
      .notNull()
      .default([]),
    databaseStructure: jsonb('database_structure')
      .$type<{ tableName: string; purpose: string; keyColumns: string[] }[]>()
      .notNull()
      .default([]),
    possibleChallenges: jsonb('possible_challenges').$type<string[]>().notNull().default([]),
    futureEnhancements: jsonb('future_enhancements').$type<string[]>().notNull().default([]),
    category: text('category').notNull().default('Web Development'),
    difficulty: text('difficulty').notNull().default('Intermediate'),
    duration: text('duration').notNull().default('1 Month'),
    status: text('status').notNull().default('In Progress'),
    isAiGenerated: boolean('is_ai_generated').notNull().default(false),
    isPublishedToShowcase: boolean('is_published_to_showcase').notNull().default(false),
    coverImageUrl: text('cover_image_url').notNull().default(''),
    demoUrl: text('demo_url').notNull().default(''),
    githubUrl: text('github_url').notNull().default(''),
    teamSizeTarget: integer('team_size_target').notNull().default(4),
    collaborationNotes: text('collaboration_notes').notNull().default(''),
    isSeeded: boolean('is_seeded').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('projects_owner_idx').on(table.ownerId),
    index('projects_showcase_idx').on(table.isPublishedToShowcase),
  ],
);

export const generatedIdeas = pgTable(
  'generated_ideas',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    promptInput: text('prompt_input').notNull(),
    category: text('category').notNull(),
    difficulty: text('difficulty').notNull(),
    duration: text('duration').notNull(),
    preferredTech: text('preferred_tech').notNull().default(''),
    planJson: jsonb('plan_json').$type<AiProjectPlan>().notNull(),
    convertedProjectId: integer('converted_project_id').references(() => projects.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('gen_ideas_user_idx').on(table.userId)],
);

export const projectMembers = pgTable(
  'project_members',
  {
    id: serial('id').primaryKey(),
    projectId: integer('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    userId: integer('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    role: text('role').notNull().default('Member'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('project_member_unique_idx').on(table.projectId, table.userId)],
);

export const teams = pgTable('teams', {
  id: serial('id').primaryKey(),
  projectId: integer('project_id').references(() => projects.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  description: text('description').notNull().default(''),
  openRoles: jsonb('open_roles').$type<string[]>().notNull().default([]),
  maxSize: integer('max_size').notNull().default(4),
  createdBy: integer('created_by')
    .notNull()
    .references(() => profiles.id, { onDelete: 'cascade' }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const teamMembers = pgTable(
  'team_members',
  {
    id: serial('id').primaryKey(),
    teamId: integer('team_id')
      .notNull()
      .references(() => teams.id, { onDelete: 'cascade' }),
    userId: integer('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    role: text('role').notNull().default('Member'),
    joinedAt: timestamp('joined_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('team_member_unique_idx').on(table.teamId, table.userId)],
);

export const projectTasks = pgTable(
  'project_tasks',
  {
    id: serial('id').primaryKey(),
    projectId: integer('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    description: text('description').notNull().default(''),
    assigneeId: integer('assignee_id').references(() => profiles.id, { onDelete: 'set null' }),
    assigneeName: text('assignee_name').notNull().default('Unassigned'),
    dueDate: text('due_date').notNull().default(''),
    status: text('status').notNull().default('To Do'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('project_tasks_project_idx').on(table.projectId)],
);

export const collaborationRequests = pgTable(
  'collaboration_requests',
  {
    id: serial('id').primaryKey(),
    senderId: integer('sender_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    receiverId: integer('receiver_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    projectId: integer('project_id').references(() => projects.id, { onDelete: 'cascade' }),
    teamId: integer('team_id').references(() => teams.id, { onDelete: 'set null' }),
    requestType: text('request_type').notNull().default('invite'),
    projectTitle: text('project_title').notNull().default(''),
    message: text('message').notNull().default(''),
    status: text('status').notNull().default('pending'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('collab_sender_idx').on(table.senderId),
    index('collab_receiver_idx').on(table.receiverId),
  ],
);

export const studyResources = pgTable(
  'study_resources',
  {
    id: serial('id').primaryKey(),
    uploaderId: integer('uploader_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    collegeId: integer('college_id').references(() => colleges.id, { onDelete: 'set null' }),
    title: text('title').notNull(),
    category: text('category').notNull(),
    subject: text('subject').notNull(),
    semester: text('semester').notNull(),
    description: text('description').notNull(),
    fileId: integer('file_id'),
    fileName: text('file_name').notNull(),
    fileSize: integer('file_size').notNull().default(0),
    mimeType: text('mime_type').notNull().default('application/pdf'),
    downloadCount: integer('download_count').notNull().default(0),
    isSeeded: boolean('is_seeded').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('study_resources_cat_idx').on(table.category)],
);

export const bookmarks = pgTable(
  'bookmarks',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    targetType: text('target_type').notNull(), // event | announcement | project | resource
    targetId: integer('target_id').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('bookmarks_unique_idx').on(table.userId, table.targetType, table.targetId),
    index('bookmarks_user_idx').on(table.userId),
  ],
);

export const resourceBookmarks = bookmarks;

export const projectBookmarks = pgTable(
  'project_bookmarks',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    projectId: integer('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('project_bookmarks_unique_idx').on(table.userId, table.projectId)],
);

export const projectLikes = pgTable(
  'project_likes',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    projectId: integer('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('project_likes_unique_idx').on(table.userId, table.projectId)],
);

export const notifications = pgTable(
  'notifications',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    type: text('type').notNull(),
    title: text('title').notNull(),
    message: text('message').notNull(),
    link: text('link').notNull().default('/dashboard'),
    isRead: boolean('is_read').notNull().default(false),
    emailDispatched: boolean('email_dispatched').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('notifications_user_idx').on(table.userId)],
);

export const eventFeedback = pgTable(
  'event_feedback',
  {
    id: serial('id').primaryKey(),
    eventId: integer('event_id')
      .notNull()
      .references(() => events.id, { onDelete: 'cascade' }),
    userId: integer('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    rating: integer('rating').notNull(),
    comment: text('comment').notNull().default(''),
    wouldRecommend: boolean('would_recommend').notNull().default(true),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('event_feedback_unique_idx').on(table.eventId, table.userId)],
);

export const reports = pgTable(
  'reports',
  {
    id: serial('id').primaryKey(),
    reporterId: integer('reporter_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    collegeId: integer('college_id').references(() => colleges.id, { onDelete: 'set null' }),
    targetType: text('target_type').notNull(), // resource | project | event | club
    targetId: integer('target_id').notNull(),
    reason: text('reason').notNull(),
    status: text('status').notNull().default('open'),
    adminNotes: text('admin_notes').notNull().default(''),
    resolvedBy: integer('resolved_by').references(() => profiles.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('reports_status_idx').on(table.status)],
);

export const auditLogs = pgTable(
  'audit_logs',
  {
    id: serial('id').primaryKey(),
    actorId: integer('actor_id').references(() => profiles.id, { onDelete: 'set null' }),
    actorEmail: text('actor_email').notNull().default(''),
    actorRole: text('actor_role').notNull().default(''),
    action: text('action').notNull(),
    entityType: text('entity_type').notNull(),
    entityId: integer('entity_id'),
    collegeId: integer('college_id').references(() => colleges.id, { onDelete: 'set null' }),
    details: jsonb('details').$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('audit_logs_actor_idx').on(table.actorId), index('audit_logs_action_idx').on(table.action)],
);

export const userSettings = pgTable('user_settings', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .notNull()
    .unique()
    .references(() => profiles.id, { onDelete: 'cascade' }),
  emailNotifications: boolean('email_notifications').notNull().default(true),
  eventReminders: boolean('event_reminders').notNull().default(true),
  teamInviteAlerts: boolean('team_invite_alerts').notNull().default(true),
  profileVisibility: text('profile_visibility').notNull().default('campus'),
  showCollegePublicly: boolean('show_college_publicly').notNull().default(true),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const roleRequests = pgTable(
  'role_requests',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    collegeId: integer('college_id')
      .notNull()
      .references(() => colleges.id, { onDelete: 'cascade' }),
    requestedRole: text('requested_role').notNull(), // faculty | college_organizer | club_coordinator
    department: text('department').notNull().default(''),
    designation: text('designation').notNull().default(''),
    academicId: text('academic_id').notNull().default(''),
    verificationNote: text('verification_note').notNull().default(''),
    documentFileId: integer('document_file_id').references(() => uploadedFiles.id, { onDelete: 'set null' }),
    documentName: text('document_name').notNull().default(''),
    status: text('status').notNull().default('pending'), // pending | approved | rejected
    reviewerId: integer('reviewer_id').references(() => profiles.id, { onDelete: 'set null' }),
    reviewNotes: text('review_notes').notNull().default(''),
    reviewedAt: timestamp('reviewed_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('role_requests_user_idx').on(table.userId),
    index('role_requests_college_idx').on(table.collegeId),
    index('role_requests_status_idx').on(table.status),
  ],
);

export const facultyClasses = pgTable(
  'faculty_classes',
  {
    id: serial('id').primaryKey(),
    facultyId: integer('faculty_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    collegeId: integer('college_id')
      .notNull()
      .references(() => colleges.id, { onDelete: 'cascade' }),
    className: text('class_name').notNull(),
    courseCode: text('course_code').notNull().default(''),
    department: text('department').notNull().default(''),
    semester: text('semester').notNull().default(''),
    scheduleText: text('schedule_text').notNull().default(''),
    roomOrLink: text('room_or_link').notNull().default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('faculty_classes_faculty_idx').on(table.facultyId), index('faculty_classes_college_idx').on(table.collegeId)],
);

export const facultyProjectReviews = pgTable(
  'faculty_project_reviews',
  {
    id: serial('id').primaryKey(),
    projectId: integer('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    facultyId: integer('faculty_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    collegeId: integer('college_id')
      .notNull()
      .references(() => colleges.id, { onDelete: 'cascade' }),
    rating: integer('rating').notNull().default(4),
    milestoneStatus: text('milestone_status').notNull().default('Reviewed'), // Reviewed | Approved | Needs Revision
    feedback: text('feedback').notNull().default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('faculty_project_reviews_unique_idx').on(table.projectId, table.facultyId),
    index('faculty_project_reviews_college_idx').on(table.collegeId),
  ],
);

export const facultyMentorshipRequests = pgTable(
  'faculty_mentorship_requests',
  {
    id: serial('id').primaryKey(),
    studentId: integer('student_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    facultyId: integer('faculty_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    collegeId: integer('college_id')
      .notNull()
      .references(() => colleges.id, { onDelete: 'cascade' }),
    projectId: integer('project_id').references(() => projects.id, { onDelete: 'set null' }),
    topic: text('topic').notNull(),
    message: text('message').notNull().default(''),
    status: text('status').notNull().default('pending'), // pending | accepted | declined | completed
    responseNotes: text('response_notes').notNull().default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('faculty_mentorship_faculty_idx').on(table.facultyId),
    index('faculty_mentorship_student_idx').on(table.studentId),
  ],
);

export const facultyEventAssignments = pgTable(
  'faculty_event_assignments',
  {
    id: serial('id').primaryKey(),
    eventId: integer('event_id')
      .notNull()
      .references(() => events.id, { onDelete: 'cascade' }),
    facultyId: integer('faculty_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    collegeId: integer('college_id')
      .notNull()
      .references(() => colleges.id, { onDelete: 'cascade' }),
    roleLabel: text('role_label').notNull().default('Faculty Advisor'),
    assignedBy: integer('assigned_by').references(() => profiles.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('faculty_event_assignments_unique_idx').on(table.eventId, table.facultyId),
    index('faculty_event_assignments_faculty_idx').on(table.facultyId),
  ],
);

export const facultyProfiles = pgTable(
  'faculty_profiles',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .notNull()
      .unique()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    collegeId: integer('college_id')
      .notNull()
      .references(() => colleges.id, { onDelete: 'cascade' }),
    designation: text('designation').notNull().default('Faculty Advisor'),
    department: text('department').notNull().default(''),
    specialization: text('specialization').notNull().default(''),
    officeRoom: text('office_room').notNull().default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('faculty_profiles_college_idx').on(table.collegeId)],
);

export const roleAssignments = pgTable(
  'role_assignments',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    role: text('role').$type<UserRole>().notNull(),
    collegeId: integer('college_id').references(() => colleges.id, { onDelete: 'cascade' }),
    scopeType: text('scope_type').notNull().default('college'), // college | club | event | team
    scopeId: integer('scope_id'),
    status: text('status').notNull().default('active'), // active | revoked
    assignedBy: integer('assigned_by').references(() => profiles.id, { onDelete: 'set null' }),
    note: text('note').notNull().default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('role_assignments_user_idx').on(table.userId),
    index('role_assignments_college_idx').on(table.collegeId),
  ],
);

export const clubFacultyAssignments = pgTable(
  'club_faculty_assignments',
  {
    id: serial('id').primaryKey(),
    clubId: integer('club_id')
      .notNull()
      .references(() => clubs.id, { onDelete: 'cascade' }),
    facultyId: integer('faculty_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    collegeId: integer('college_id')
      .notNull()
      .references(() => colleges.id, { onDelete: 'cascade' }),
    roleLabel: text('role_label').notNull().default('Faculty Advisor'),
    assignedBy: integer('assigned_by').references(() => profiles.id, { onDelete: 'set null' }),
    status: text('status').notNull().default('active'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('club_faculty_unique_idx').on(table.clubId, table.facultyId),
    index('club_faculty_faculty_idx').on(table.facultyId),
  ],
);

export const clubCoordinators = pgTable(
  'club_coordinators',
  {
    id: serial('id').primaryKey(),
    clubId: integer('club_id')
      .notNull()
      .references(() => clubs.id, { onDelete: 'cascade' }),
    userId: integer('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    collegeId: integer('college_id')
      .notNull()
      .references(() => colleges.id, { onDelete: 'cascade' }),
    roleTitle: text('role_title').notNull().default('Club Coordinator'),
    status: text('status').notNull().default('active'), // active | revoked
    assignedBy: integer('assigned_by').references(() => profiles.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('club_coord_unique_idx').on(table.clubId, table.userId),
    index('club_coord_user_idx').on(table.userId),
  ],
);

export const clubActivities = pgTable(
  'club_activities',
  {
    id: serial('id').primaryKey(),
    clubId: integer('club_id')
      .notNull()
      .references(() => clubs.id, { onDelete: 'cascade' }),
    collegeId: integer('college_id').references(() => colleges.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    description: text('description').notNull().default(''),
    activityType: text('activity_type').notNull().default('Workshop'), // Workshop | Meeting | Practice | Project Session | Drive
    activityDate: text('activity_date').notNull(),
    startTime: text('start_time').notNull().default(''),
    endTime: text('end_time').notNull().default(''),
    venue: text('venue').notNull().default(''),
    status: text('status').notNull().default('Scheduled'), // Scheduled | Ongoing | Completed | Cancelled
    createdBy: integer('created_by').references(() => profiles.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('club_activities_club_idx').on(table.clubId)],
);

export const clubActivityAttendance = pgTable(
  'club_activity_attendance',
  {
    id: serial('id').primaryKey(),
    activityId: integer('activity_id')
      .notNull()
      .references(() => clubActivities.id, { onDelete: 'cascade' }),
    clubId: integer('club_id')
      .notNull()
      .references(() => clubs.id, { onDelete: 'cascade' }),
    userId: integer('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    status: text('status').notNull().default('present'), // present | absent | excused
    verificationMethod: text('verification_method').notNull().default('manual'), // manual | qr | session_code
    markedBy: integer('marked_by').references(() => profiles.id, { onDelete: 'set null' }),
    notes: text('notes').notNull().default(''),
    markedAt: timestamp('marked_at').defaultNow().notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('club_activity_att_unique_idx').on(table.activityId, table.userId),
    index('club_activity_att_user_idx').on(table.userId),
  ],
);

export const volunteerTeams = pgTable(
  'volunteer_teams',
  {
    id: serial('id').primaryKey(),
    collegeId: integer('college_id').references(() => colleges.id, { onDelete: 'cascade' }),
    eventId: integer('event_id').references(() => events.id, { onDelete: 'cascade' }),
    clubId: integer('club_id').references(() => clubs.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    description: text('description').notNull().default(''),
    locationArea: text('location_area').notNull().default(''),
    maxMembers: integer('max_members').notNull().default(20),
    createdBy: integer('created_by').references(() => profiles.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('vol_teams_college_idx').on(table.collegeId), index('vol_teams_event_idx').on(table.eventId)],
);

export const volunteerTeamMembers = pgTable(
  'volunteer_team_members',
  {
    id: serial('id').primaryKey(),
    teamId: integer('team_id')
      .notNull()
      .references(() => volunteerTeams.id, { onDelete: 'cascade' }),
    userId: integer('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    assignmentId: integer('assignment_id').references(() => volunteerAssignments.id, { onDelete: 'set null' }),
    roleInTeam: text('role_in_team').notNull().default('Volunteer'),
    status: text('status').notNull().default('active'), // active | inactive
    addedBy: integer('added_by').references(() => profiles.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('vol_team_member_unique_idx').on(table.teamId, table.userId),
    index('vol_team_member_user_idx').on(table.userId),
  ],
);

export const volunteerLeaders = pgTable(
  'volunteer_leaders',
  {
    id: serial('id').primaryKey(),
    teamId: integer('team_id')
      .notNull()
      .references(() => volunteerTeams.id, { onDelete: 'cascade' }),
    userId: integer('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    collegeId: integer('college_id').references(() => colleges.id, { onDelete: 'cascade' }),
    eventId: integer('event_id').references(() => events.id, { onDelete: 'cascade' }),
    clubId: integer('club_id').references(() => clubs.id, { onDelete: 'cascade' }),
    title: text('title').notNull().default('Volunteer Leader'),
    status: text('status').notNull().default('active'), // active | revoked
    assignedBy: integer('assigned_by').references(() => profiles.id, { onDelete: 'set null' }),
    approvedBy: integer('approved_by').references(() => profiles.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('vol_leader_team_user_unique_idx').on(table.teamId, table.userId),
    index('vol_leader_user_idx').on(table.userId),
  ],
);

export const volunteerDutySchedules = pgTable(
  'volunteer_duty_schedules',
  {
    id: serial('id').primaryKey(),
    teamId: integer('team_id')
      .notNull()
      .references(() => volunteerTeams.id, { onDelete: 'cascade' }),
    eventId: integer('event_id').references(() => events.id, { onDelete: 'cascade' }),
    collegeId: integer('college_id').references(() => colleges.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    shiftDate: text('shift_date').notNull().default(''),
    startTime: text('start_time').notNull().default(''),
    endTime: text('end_time').notNull().default(''),
    locationArea: text('location_area').notNull().default(''),
    assignedUserId: integer('assigned_user_id').references(() => profiles.id, { onDelete: 'set null' }),
    notes: text('notes').notNull().default(''),
    status: text('status').notNull().default('Scheduled'), // Scheduled | In Progress | Completed
    createdBy: integer('created_by').references(() => profiles.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('vol_duty_team_idx').on(table.teamId)],
);

export const volunteerChecklists = pgTable(
  'volunteer_checklists',
  {
    id: serial('id').primaryKey(),
    teamId: integer('team_id')
      .notNull()
      .references(() => volunteerTeams.id, { onDelete: 'cascade' }),
    eventId: integer('event_id').references(() => events.id, { onDelete: 'cascade' }),
    collegeId: integer('college_id').references(() => colleges.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    description: text('description').notNull().default(''),
    isCompleted: boolean('is_completed').notNull().default(false),
    completedBy: integer('completed_by').references(() => profiles.id, { onDelete: 'set null' }),
    completedAt: timestamp('completed_at'),
    createdBy: integer('created_by').references(() => profiles.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('vol_checklist_team_idx').on(table.teamId)],
);

export const volunteerIssueReports = pgTable(
  'volunteer_issue_reports',
  {
    id: serial('id').primaryKey(),
    teamId: integer('team_id')
      .notNull()
      .references(() => volunteerTeams.id, { onDelete: 'cascade' }),
    eventId: integer('event_id').references(() => events.id, { onDelete: 'cascade' }),
    collegeId: integer('college_id').references(() => colleges.id, { onDelete: 'cascade' }),
    reporterId: integer('reporter_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    severity: text('severity').notNull().default('medium'), // low | medium | high | critical
    description: text('description').notNull(),
    status: text('status').notNull().default('open'), // open | in_review | resolved
    resolutionNotes: text('resolution_notes').notNull().default(''),
    resolvedBy: integer('resolved_by').references(() => profiles.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('vol_issues_team_idx').on(table.teamId)],
);

export const eventApprovals = pgTable(
  'event_approvals',
  {
    id: serial('id').primaryKey(),
    eventId: integer('event_id')
      .notNull()
      .references(() => events.id, { onDelete: 'cascade' }),
    collegeId: integer('college_id').references(() => colleges.id, { onDelete: 'cascade' }),
    reviewerId: integer('reviewer_id').references(() => profiles.id, { onDelete: 'set null' }),
    reviewerRole: text('reviewer_role').notNull(),
    stage: text('stage').notNull().default('admin_review'), // coordinator_review | faculty_review | admin_review
    decision: text('decision').notNull(), // submitted | approved | changes_requested | rejected | published | cancelled
    comments: text('comments').notNull().default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('event_approvals_event_idx').on(table.eventId)],
);

export const attendanceAuditLogs = pgTable(
  'attendance_audit_logs',
  {
    id: serial('id').primaryKey(),
    attendanceType: text('attendance_type').notNull(), // event_participant | volunteer | club_activity
    attendanceRecordId: integer('attendance_record_id').notNull(),
    targetUserId: integer('target_user_id').references(() => profiles.id, { onDelete: 'set null' }),
    collegeId: integer('college_id').references(() => colleges.id, { onDelete: 'cascade' }),
    eventId: integer('event_id').references(() => events.id, { onDelete: 'cascade' }),
    clubId: integer('club_id').references(() => clubs.id, { onDelete: 'cascade' }),
    previousStatus: text('previous_status').notNull().default(''),
    newStatus: text('new_status').notNull(),
    previousHours: integer('previous_hours'),
    newHours: integer('new_hours'),
    reason: text('reason').notNull().default(''),
    editedBy: integer('edited_by').references(() => profiles.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('att_audit_college_idx').on(table.collegeId), index('att_audit_target_idx').on(table.targetUserId)],
);

