export type AppRoute =
  | '/'
  | '/auth'
  | '/verify'
  // Legacy compatibility routes (mapped cleanly per active role)
  | '/dashboard'
  | '/campus'
  | '/volunteers'
  | '/certificates'
  | '/ideaforge'
  | '/teamup'
  | '/showcase'
  | '/studyhub'
  | '/projects'
  | '/notifications'
  | '/profile'
  | '/organizer'
  | '/college-admin'
  | '/admin'
  // Student Workspace
  | '/student/dashboard'
  | '/student/events'
  | '/student/registrations'
  | '/student/competitions'
  | '/student/volunteer-opportunities'
  | '/student/volunteer-applications'
  | '/student/volunteering'
  | '/student/clubs'
  | '/student/join-club'
  | '/student/proposals'
  | '/student/ideaforge'
  | '/student/projects'
  | '/student/teamup'
  | '/student/showcase'
  | '/student/studyhub'
  | '/student/activities'
  | '/student/certificates'
  | '/student/saved'
  | '/student/role-requests'
  | '/student/notifications'
  | '/student/profile'
  | '/student/settings'
  // Club Member Workspace
  | '/club-member/dashboard'
  | '/club-member/my-clubs'
  | '/club-member/activities'
  | '/club-member/announcements'
  | '/club-member/events'
  | '/club-member/certificates'
  | '/club-member/notifications'
  | '/club-member/profile'
  | '/club-member/settings'
  // Volunteer Workspace
  | '/volunteer/dashboard'
  | '/volunteer/assigned-events'
  | '/volunteer/teams'
  | '/volunteer/tasks'
  | '/volunteer/schedules'
  | '/volunteer/attendance'
  | '/volunteer/availability'
  | '/volunteer/club-volunteering'
  | '/volunteer/applications'
  | '/volunteer/certificates'
  | '/volunteer/announcements'
  | '/volunteer/notifications'
  | '/volunteer/profile'
  | '/volunteer/settings'
  | '/volunteer/help'
  // Volunteer Leader Workspace
  | '/volunteer-leader/dashboard'
  | '/volunteer-leader/team'
  | '/volunteer-leader/members'
  | '/volunteer-leader/tasks'
  | '/volunteer-leader/schedules'
  | '/volunteer-leader/checklists'
  | '/volunteer-leader/attendance'
  | '/volunteer-leader/issues'
  | '/volunteer-leader/reports'
  | '/volunteer-leader/announcements'
  | '/volunteer-leader/notifications'
  | '/volunteer-leader/profile'
  | '/volunteer-leader/settings'
  | '/volunteer-leader/help'
  // Faculty Workspace
  | '/faculty/dashboard'
  | '/faculty/classes'
  | '/faculty/students'
  | '/faculty/supervision'
  | '/faculty/reviews'
  | '/faculty/clubs'
  | '/faculty/volunteers'
  | '/faculty/approvals'
  | '/faculty/attendance'
  | '/faculty/reports'
  | '/faculty/announcements'
  | '/faculty/mentorship'
  | '/faculty/events'
  | '/faculty/performance'
  | '/faculty/notifications'
  | '/faculty/profile'
  | '/faculty/settings'
  // Event Organizer Workspace
  | '/organizer/dashboard'
  | '/organizer/events/create'
  | '/organizer/events'
  | '/organizer/drafts'
  | '/organizer/pending-approvals'
  | '/organizer/registrations'
  | '/organizer/participants'
  | '/organizer/attendance'
  | '/organizer/volunteers'
  | '/organizer/team-allocation'
  | '/organizer/certificates'
  | '/organizer/announcements'
  | '/organizer/analytics'
  | '/organizer/reports'
  | '/organizer/profile'
  | '/organizer/settings'
  | '/organizer/notifications'
  // Club Coordinator Workspace
  | '/club/dashboard'
  | '/club/my-clubs'
  | '/club/profile'
  | '/club/members'
  | '/club/requests'
  | '/club/activities'
  | '/club/attendance'
  | '/club/events/create'
  | '/club/events'
  | '/club/announcements'
  | '/club/volunteers'
  | '/club/records'
  | '/club/reports'
  | '/club/notifications'
  | '/club/user-profile'
  | '/club/settings'
  // College Admin Workspace
  | '/college-admin/dashboard'
  | '/college-admin/profile'
  | '/college-admin/verification'
  | '/college-admin/students'
  | '/college-admin/faculty'
  | '/college-admin/role-requests'
  | '/college-admin/organizers'
  | '/college-admin/applications'
  | '/college-admin/permissions'
  | '/college-admin/coordinators'
  | '/college-admin/clubs'
  | '/college-admin/events'
  | '/college-admin/approvals'
  | '/college-admin/policies'
  | '/college-admin/announcements'
  | '/college-admin/reports'
  | '/college-admin/analytics'
  | '/college-admin/audit'
  | '/college-admin/notifications'
  | '/college-admin/settings'
  // Platform Admin Workspace
  | '/platform-admin/dashboard'
  | '/platform-admin/colleges'
  | '/platform-admin/verifications'
  | '/platform-admin/users'
  | '/platform-admin/roles'
  | '/platform-admin/organizer-approvals'
  | '/platform-admin/clubs'
  | '/platform-admin/events'
  | '/platform-admin/moderation'
  | '/platform-admin/reports'
  | '/platform-admin/certificates'
  | '/platform-admin/announcements'
  | '/platform-admin/analytics'
  | '/platform-admin/audit-logs'
  | '/platform-admin/system-health'
  | '/platform-admin/notifications'
  | '/platform-admin/settings';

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

export interface OrganizerPermissionsInfo {
  canCreateEvents: boolean;
  canPublishDirectly: boolean;
  canManageVolunteers: boolean;
  canIssueCertificates: boolean;
  canManageClubs: boolean;
  canVerifyAttendance: boolean;
  isFacultyCoordinator: boolean;
  status: string;
}

export interface UserProfile {
  id: number;
  uid?: string;
  email?: string;
  fullName: string;
  role: UserRole;
  authorizedRoles?: UserRole[];
  assignedClubIds?: number[];
  advisedClubIds?: number[];
  assignedTeamIds?: number[];
  organizerPermissions?: OrganizerPermissionsInfo | null;
  accountStatus?: string;
  collegeId?: number | null;
  collegeName: string;
  department: string;
  course?: string;
  academicYear: string;
  studentIdNumber?: string;
  bio: string;
  skills: string[];
  interests: string[];
  avatarUrl: string;
  portfolioUrl: string;
  githubUrl: string;
  linkedinUrl: string;
  emailVerified?: boolean;
  profileCompleted?: boolean;
}

export interface EventProposalItem {
  id: number;
  proposerId: number;
  proposerName?: string;
  proposerEmail?: string;
  collegeId?: number | null;
  clubId?: number | null;
  clubName?: string;
  title: string;
  description: string;
  category: string;
  format: 'Online' | 'Offline' | 'Hybrid';
  proposedDate: string;
  venue: string;
  expectedCapacity: number;
  objectives: string;
  status: 'Pending Review' | 'Approved' | 'Changes Requested' | 'Rejected' | 'Converted';
  reviewNotes: string;
  convertedEventId?: number | null;
  createdAt: string;
}

export interface UserSettings {
  id: number;
  userId: number;
  emailNotifications: boolean;
  eventReminders: boolean;
  teamInviteAlerts: boolean;
  profileVisibility: 'campus' | 'connections' | 'private';
  showCollegePublicly: boolean;
}

export interface CollegeItem {
  id: number;
  name: string;
  shortCode: string;
  domain: string;
  city: string;
  state: string;
  country: string;
  website: string;
  description: string;
  logoUrl: string;
  verificationStatus: string;
  isVerified: boolean;
  approvalPolicy?: CollegePolicyConfig['approvalPolicy'];
  clubHierarchyPolicy?: CollegePolicyConfig['clubHierarchyPolicy'];
  memberCount?: number;
  eventsCount?: number;
  clubsCount?: number;
  createdAt?: string;
}

export interface CampusEvent {
  id: number;
  collegeId?: number | null;
  collegeName?: string;
  collegeVerified?: boolean;
  clubId?: number | null;
  title: string;
  description: string;
  category: string;
  format: 'Online' | 'Offline' | 'Hybrid';
  status: string;
  eventDate: string;
  endDate?: string;
  eventTime: string;
  venue: string;
  onlineMeetingUrl?: string;
  onlineAccessNotes?: string;
  organizer: string;
  registrationDeadline: string;
  eligibility?: string;
  eligibilityDetails?: string;
  imageUrl: string;
  maxCapacity: number;
  requiresApproval?: boolean;
  volunteerRecruitmentOpen?: boolean;
  certificateEnabled?: boolean;
  registeredCount: number;
  attendedCount?: number;
  isRegistered: boolean;
  registrationStatus?: string | null;
  ticketCode?: string | null;
  attendanceStatus?: string | null;
  isBookmarked: boolean;
  averageRating?: number | null;
  feedbackCount?: number;
}

export interface CampusClub {
  id: number;
  collegeId?: number | null;
  collegeName?: string;
  name: string;
  category: string;
  description: string;
  activities: string[];
  meetingSchedule: string;
  presidentName: string;
  imageUrl: string;
  memberCount: number;
  pendingCount?: number;
  membershipStatus: string | null;
  canManage?: boolean;
  membersList?: {
    id: number;
    userId: number;
    userName: string;
    userEmail: string;
    department?: string;
    status: string;
    role: string;
    joinMessage?: string;
  }[];
}

export interface CampusAnnouncement {
  id: number;
  collegeId?: number | null;
  title: string;
  category: string;
  summary: string;
  content: string;
  authorName: string;
  isPinned: boolean;
  isGlobal?: boolean;
  isBookmarked: boolean;
  createdAt: string;
}

export interface VolunteerOpportunity {
  id: number;
  eventId?: number | null;
  clubId?: number | null;
  collegeId?: number | null;
  eventTitle?: string;
  eventDate?: string;
  collegeName?: string;
  title: string;
  roleName: string;
  description: string;
  duties: string[];
  slotsNeeded: number;
  hoursEstimated: number;
  deadline: string;
  status: string;
  approvedCount?: number;
}

export interface VolunteerApplicationItem {
  id: number;
  opportunityId: number;
  eventId?: number | null;
  userId: number;
  motivation: string;
  skillsSummary: string;
  availability: string;
  preferredTeam?: string;
  experience?: string;
  additionalInfo?: string;
  teamId?: number | null;
  status: 'applied' | 'under_review' | 'shortlisted' | 'selected' | 'approved' | 'rejected' | 'withdrawn';
  statusHistory?: { status: string; actorId?: number; note?: string; at: string }[];
  reviewNotes?: string;
  opportunityTitle?: string;
  roleName?: string;
  eventTitle?: string;
  clubId?: number | null;
  studentName?: string;
  studentEmail?: string;
  createdAt: string;
}

export interface CertificateItem {
  id: number;
  certificateCode: string;
  recipientUserId: number;
  recipientName: string;
  collegeId?: number | null;
  collegeName: string;
  eventId?: number | null;
  clubId?: number | null;
  eventTitle: string;
  certificateType: 'participant' | 'volunteer' | 'club_member' | 'leadership' | 'winner' | 'coordinator';
  roleOrAchievement: string;
  issueDate: string;
  issuerName: string;
  status: 'valid' | 'revoked';
  revocationReason?: string;
  correctionReason?: string;
  correctedFromId?: number | null;
  createdAt: string;
}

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

export interface SavedIdeaItem {
  id: number;
  promptInput: string;
  category: string;
  difficulty: string;
  duration: string;
  preferredTech: string;
  planJson: AiProjectPlan;
  convertedProjectId: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectTask {
  id: number;
  projectId: number;
  title: string;
  description: string;
  assigneeId: number | null;
  assigneeName: string;
  dueDate: string;
  status: 'To Do' | 'In Progress' | 'Under Review' | 'Completed';
  createdAt: string;
}

export interface ProjectMember {
  id: number;
  projectId: number;
  userId: number;
  role: string;
  profile?: UserProfile;
}

export interface ProjectItem {
  id: number;
  ownerId: number;
  title: string;
  overview: string;
  problemStatement: string;
  proposedSolution: string;
  targetAudience: string;
  mainFeatures: string[];
  uniqueSellingPoints: string[];
  techStack: string[];
  requiredSkills: string[];
  roadmap: { phase: string; duration: string; deliverables: string[] }[];
  moduleBreakdown: { moduleName: string; description: string }[];
  databaseStructure: { tableName: string; purpose: string; keyColumns: string[] }[];
  possibleChallenges: string[];
  futureEnhancements: string[];
  category: string;
  difficulty: string;
  duration: string;
  status: 'Ideation' | 'In Progress' | 'Completed';
  isAiGenerated: boolean;
  isPublishedToShowcase: boolean;
  coverImageUrl: string;
  demoUrl: string;
  githubUrl: string;
  teamSizeTarget: number;
  collaborationNotes: string;
  createdAt: string;
  updatedAt: string;
  tasks?: ProjectTask[];
  members?: ProjectMember[];
  progress?: number;
  taskCount?: number;
  completedTaskCount?: number;
  creator?: UserProfile;
  owner?: UserProfile;
  teamMemberNames?: string[];
  likesCount?: number;
  isLiked?: boolean;
  isBookmarked?: boolean;
  isMember?: boolean;
}

export interface StudyResource {
  id: number;
  uploaderId: number;
  uploaderName: string;
  title: string;
  category: string;
  subject: string;
  semester: string;
  description: string;
  fileId: number | null;
  fileName: string;
  fileSize: number;
  mimeType: string;
  downloadCount: number;
  isBookmarked: boolean;
  createdAt: string;
}

export interface NotificationItem {
  id: number;
  userId: number;
  type: string;
  title: string;
  message: string;
  link: string;
  isRead: boolean;
  emailDispatched?: boolean;
  createdAt: string;
}

export interface CollabRequest {
  id: number;
  senderId: number;
  receiverId: number;
  projectId: number | null;
  requestType: 'invite' | 'join_request';
  projectTitle: string;
  message: string;
  status: 'pending' | 'accepted' | 'rejected';
  createdAt: string;
  sender?: UserProfile;
  receiver?: UserProfile;
}

export interface RoleRequestItem {
  id: number;
  userId: number;
  collegeId: number;
  collegeName?: string;
  applicantName?: string;
  applicantEmail?: string;
  requestedRole: 'faculty' | 'college_organizer' | 'club_coordinator';
  department: string;
  designation: string;
  academicId: string;
  verificationNote: string;
  documentFileId?: number | null;
  documentName?: string;
  status: 'pending' | 'approved' | 'rejected';
  reviewerId?: number | null;
  reviewNotes?: string;
  reviewedAt?: string | null;
  createdAt: string;
}

export interface FacultyClassItem {
  id: number;
  facultyId: number;
  collegeId: number;
  className: string;
  courseCode: string;
  department: string;
  semester: string;
  scheduleText: string;
  roomOrLink: string;
  createdAt: string;
}

export interface FacultyProjectReviewItem {
  id: number;
  projectId: number;
  facultyId: number;
  collegeId: number;
  rating: number;
  milestoneStatus: 'Reviewed' | 'Approved' | 'Needs Revision';
  feedback: string;
  createdAt: string;
  updatedAt: string;
}

export interface FacultyMentorshipItem {
  id: number;
  studentId: number;
  studentName?: string;
  studentEmail?: string;
  studentDepartment?: string;
  facultyId: number;
  facultyName?: string;
  collegeId: number;
  projectId?: number | null;
  projectTitle?: string;
  topic: string;
  message: string;
  status: 'pending' | 'accepted' | 'declined' | 'completed';
  responseNotes: string;
  createdAt: string;
}

export interface CollegePolicyConfig {
  approvalPolicy: {
    workflowType: 'standard' | 'faculty_then_admin' | 'coordinator_then_faculty_admin' | 'direct_admin';
    requireFacultyAdvisorForClubs: boolean;
    requireFacultyApprovalForClubEvents: boolean;
    allowOrganizerDirectPublish: boolean;
    allowCoordinatorVolunteerSelection: boolean;
  };
  clubHierarchyPolicy: {
    allowClubMemberJoinAutoApprove: boolean;
    allowCoordinatorPromoteVolunteerLeader: boolean;
    requireFacultyForVolunteerLeader: boolean;
  };
}

export interface VolunteerTeamItem {
  id: number;
  collegeId?: number | null;
  eventId?: number | null;
  clubId?: number | null;
  name: string;
  description: string;
  locationArea: string;
  maxMembers: number;
  memberCount?: number;
  leaders?: { userId: number; userName: string; title: string }[];
  createdAt: string;
}

export interface ClubActivityItem {
  id: number;
  clubId: number;
  clubName?: string;
  collegeId?: number | null;
  title: string;
  description: string;
  activityType: string;
  activityDate: string;
  startTime: string;
  endTime: string;
  venue: string;
  status: string;
  presentCount?: number;
  totalMarked?: number;
  myAttendanceStatus?: string | null;
}

export interface EventApprovalItem {
  id: number;
  eventId: number;
  reviewerId?: number | null;
  reviewerName?: string;
  reviewerRole: string;
  stage: string;
  decision: string;
  comments: string;
  createdAt: string;
}

export interface AttendanceAuditItem {
  id: number;
  attendanceType: string;
  attendanceRecordId: number;
  targetUserId?: number | null;
  targetUserName?: string;
  editorName?: string;
  previousStatus: string;
  newStatus: string;
  previousHours?: number | null;
  newHours?: number | null;
  reason: string;
  createdAt: string;
}

