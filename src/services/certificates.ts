import crypto from 'crypto';
import QRCode from 'qrcode';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { and, eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  certificates,
  certificateTemplates,
  certificateVerificationRecords,
  clubActivityAttendance,
  clubCoordinators,
  clubMembers,
  clubs,
  colleges,
  eventAttendance,
  eventRegistrations,
  events,
  profiles,
  roleAssignments,
  uploadedFiles,
  volunteerAssignments,
  volunteerAttendance,
  volunteerLeaders,
  volunteerTasks,
} from '../db/schema.ts';

export type CertificateCategory =
  | 'participant'
  | 'volunteer'
  | 'club_member'
  | 'leadership'
  | 'winner'
  | 'coordinator';

export function generateCertificateCode(): string {
  const year = new Date().getFullYear();
  const suffix = crypto.randomBytes(4).toString('hex').toUpperCase();
  return `CF-${year}-${suffix}`;
}

export async function buildCertificatePdfBuffer(params: {
  certificateCode: string;
  recipientName: string;
  collegeName: string;
  eventTitle: string;
  certificateType: string;
  roleOrAchievement: string;
  issueDate: string;
  issuerName: string;
  issuerTitle: string;
  verificationUrl: string;
  titleText?: string;
  subtitleText?: string;
}): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();
  const page = pdfDoc.addPage([842, 595]); // A4 Landscape
  const { width, height } = page.getSize();

  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontSerifItalic = await pdfDoc.embedFont(StandardFonts.TimesRomanItalic);

  // Warm Cream canvas (#FDF8F3) & Deep Plum (#3D1E4D) + Coral (#E86A50) + Subtle Amber (#D98A2B)
  page.drawRectangle({
    x: 0,
    y: 0,
    width,
    height,
    color: rgb(0.992, 0.973, 0.953),
  });

  // Outer plum border
  page.drawRectangle({
    x: 24,
    y: 24,
    width: width - 48,
    height: height - 48,
    borderColor: rgb(0.239, 0.118, 0.302),
    borderWidth: 3,
  });

  // Inner subtle coral hairline border
  page.drawRectangle({
    x: 34,
    y: 34,
    width: width - 68,
    height: height - 68,
    borderColor: rgb(0.91, 0.416, 0.314),
    borderWidth: 1,
  });

  // Header brand strip
  page.drawText('CAMPUSFORGE VERIFIED CREDENTIAL', {
    x: 60,
    y: height - 76,
    size: 11,
    font: fontBold,
    color: rgb(0.91, 0.416, 0.314),
  });

  // Top-right geometric CampusForge emblem (Deep Plum badge + Lavender/Coral C + Pillars)
  const badgeX = width - 118;
  const badgeY = height - 112;
  page.drawRectangle({
    x: badgeX,
    y: badgeY,
    width: 56,
    height: 56,
    color: rgb(0.188, 0.125, 0.267),
    borderColor: rgb(0.714, 0.612, 1),
    borderWidth: 1.5,
  });
  page.drawSvgPath(
    'M 36 14 L 30 9 H 18 L 9 18 V 34 L 18 43 H 30 L 36 38',
    {
      x: badgeX + 4,
      y: badgeY + 52,
      scale: 0.9,
      borderColor: rgb(0.91, 0.416, 0.314),
      borderWidth: 4.5,
    },
  );
  page.drawRectangle({ x: badgeX + 22, y: badgeY + 17, width: 5, height: 13, color: rgb(0.973, 0.953, 1) });
  page.drawRectangle({ x: badgeX + 30, y: badgeY + 17, width: 5, height: 19, color: rgb(0.714, 0.612, 1) });
  page.drawCircle({ x: badgeX + 44, y: badgeY + 37, size: 3.2, color: rgb(1, 0.706, 0.467) });

  const collegeLabel = (params.collegeName || 'Verified Partner Institution').toUpperCase();
  page.drawText(collegeLabel.slice(0, 56), {
    x: 60,
    y: height - 98,
    size: 13,
    font: fontBold,
    color: rgb(0.239, 0.118, 0.302),
  });

  const heading =
    params.titleText ||
    (params.certificateType === 'volunteer'
      ? 'Certificate of Volunteer Service'
      : params.certificateType === 'club_member'
        ? 'Certificate of Club Membership'
        : params.certificateType === 'leadership'
          ? 'Certificate of Leadership'
          : params.certificateType === 'winner'
            ? 'Certificate of Excellence'
            : params.certificateType === 'coordinator'
              ? 'Certificate of Coordination'
              : 'Certificate of Participation');

  page.drawText(heading, {
    x: 60,
    y: height - 155,
    size: 32,
    font: fontBold,
    color: rgb(0.137, 0.122, 0.125),
  });

  page.drawText(params.subtitleText || 'This credential is officially awarded to', {
    x: 60,
    y: height - 196,
    size: 14,
    font: fontRegular,
    color: rgb(0.4, 0.36, 0.38),
  });

  // Recipient name
  page.drawText(params.recipientName.slice(0, 48), {
    x: 60,
    y: height - 252,
    size: 36,
    font: fontSerifItalic,
    color: rgb(0.239, 0.118, 0.302),
  });

  // Accent divider
  page.drawLine({
    start: { x: 60, y: height - 270 },
    end: { x: 560, y: height - 270 },
    thickness: 1.5,
    color: rgb(0.851, 0.541, 0.169),
  });

  const bodyLines = [
    `For verified ${params.roleOrAchievement || params.certificateType} engagement in`,
    params.eventTitle.slice(0, 72),
    `Issued on ${params.issueDate} via CampusForge Multi-College Ecosystem`,
  ];

  bodyLines.forEach((line, idx) => {
    page.drawText(line, {
      x: 60,
      y: height - 306 - idx * 24,
      size: idx === 1 ? 16 : 13,
      font: idx === 1 ? fontBold : fontRegular,
      color: rgb(0.137, 0.122, 0.125),
    });
  });

  // Signatory block
  page.drawText(params.issuerName || 'Authorized Organizer', {
    x: 60,
    y: 110,
    size: 14,
    font: fontBold,
    color: rgb(0.239, 0.118, 0.302),
  });
  page.drawText(params.issuerTitle || 'Verified College Organizer', {
    x: 60,
    y: 92,
    size: 11,
    font: fontRegular,
    color: rgb(0.4, 0.36, 0.38),
  });

  // Certificate ID & Verification Info
  page.drawText(`Credential ID: ${params.certificateCode}`, {
    x: 60,
    y: 58,
    size: 10,
    font: fontBold,
    color: rgb(0.137, 0.122, 0.125),
  });

  // Embed scannable QR code
  const qrPngBuffer = await QRCode.toBuffer(params.verificationUrl, {
    width: 140,
    margin: 1,
    color: {
      dark: '#3D1E4D',
      light: '#FDF8F3',
    },
  });
  const qrImage = await pdfDoc.embedPng(qrPngBuffer);
  page.drawImage(qrImage, {
    x: width - 175,
    y: 72,
    width: 110,
    height: 110,
  });
  page.drawText('Scan to verify authenticity', {
    x: width - 182,
    y: 55,
    size: 9,
    font: fontRegular,
    color: rgb(0.4, 0.36, 0.38),
  });

  return pdfDoc.save();
}

export async function checkCertificateEligibility(params: {
  eventId?: number | null;
  clubId?: number | null;
  recipientUserId: number;
  certificateType: CertificateCategory;
}): Promise<{ eligible: boolean; reason?: string; defaultRoleLabel: string }> {
  const { eventId, clubId, recipientUserId, certificateType } = params;

  if (certificateType === 'club_member') {
    if (!clubId) {
      return {
        eligible: false,
        reason: 'A club must be specified for a Club Member contribution certificate.',
        defaultRoleLabel: 'Active Club Member',
      };
    }
    const [memRows, actAttRows] = await Promise.all([
      db
        .select()
        .from(clubMembers)
        .where(and(eq(clubMembers.clubId, clubId), eq(clubMembers.userId, recipientUserId)))
        .limit(1),
      db
        .select()
        .from(clubActivityAttendance)
        .where(and(eq(clubActivityAttendance.clubId, clubId), eq(clubActivityAttendance.userId, recipientUserId))),
    ]);

    if (!memRows[0] || memRows[0].status !== 'active') {
      return {
        eligible: false,
        reason: 'Student must be an active member of the selected club.',
        defaultRoleLabel: 'Active Club Member',
      };
    }
    const presentCount = actAttRows.filter((a) => a.status === 'present').length;
    if (actAttRows.length > 0 && presentCount === 0) {
      return {
        eligible: false,
        reason: 'Member has no verified club activity attendance on record.',
        defaultRoleLabel: 'Active Club Member',
      };
    }
    return {
      eligible: true,
      defaultRoleLabel: memRows[0].role === 'coordinator' ? 'Club Coordinator' : 'Active Club Member',
    };
  }

  if (certificateType === 'leadership') {
    const [leaderRows, assignRows, coordRows, clubRows, raRows] = await Promise.all([
      db
        .select()
        .from(volunteerLeaders)
        .where(and(eq(volunteerLeaders.userId, recipientUserId), eq(volunteerLeaders.status, 'active'))),
      eventId
        ? db
            .select()
            .from(volunteerAssignments)
            .where(and(eq(volunteerAssignments.eventId, eventId), eq(volunteerAssignments.userId, recipientUserId)))
        : db.select().from(volunteerAssignments).where(eq(volunteerAssignments.userId, recipientUserId)),
      db
        .select()
        .from(clubCoordinators)
        .where(and(eq(clubCoordinators.userId, recipientUserId), eq(clubCoordinators.status, 'active'))),
      db.select().from(clubs).where(eq(clubs.coordinatorId, recipientUserId)),
      db
        .select()
        .from(roleAssignments)
        .where(and(eq(roleAssignments.userId, recipientUserId), eq(roleAssignments.status, 'active'))),
    ]);

    const hasLeaderEvent = eventId
      ? leaderRows.some((l) => l.eventId === eventId) || assignRows.some((a) => a.isTeamLeader && a.eventId === eventId)
      : false;
    const hasLeaderClub = clubId
      ? leaderRows.some((l) => l.clubId === clubId) ||
        coordRows.some((c) => c.clubId === clubId) ||
        clubRows.some((c) => c.id === clubId)
      : false;
    const hasAnyLeadershipRole =
      leaderRows.length > 0 ||
      coordRows.length > 0 ||
      clubRows.length > 0 ||
      assignRows.some((a) => a.isTeamLeader) ||
      raRows.some((r) => r.role === 'volunteer_leader' || r.role === 'club_coordinator');

    if ((eventId || clubId) && !hasLeaderEvent && !hasLeaderClub && !hasAnyLeadershipRole) {
      return {
        eligible: false,
        reason: 'Recipient must hold a verified Volunteer Leader or Club Coordinator leadership record.',
        defaultRoleLabel: 'Team / Club Leader',
      };
    }
    if (!hasAnyLeadershipRole) {
      return {
        eligible: false,
        reason: 'Recipient does not have an active Volunteer Leader or Club Coordinator leadership record.',
        defaultRoleLabel: 'Team / Club Leader',
      };
    }

    return {
      eligible: true,
      defaultRoleLabel: coordRows.length > 0 || clubRows.length > 0 ? 'Club Coordinator & Leader' : 'Volunteer Team Leader',
    };
  }

  if (!eventId) {
    return {
      eligible: false,
      reason: 'An event is required for Participant, Volunteer, Winner, or Coordinator certificates.',
      defaultRoleLabel: 'Participant',
    };
  }

  if (certificateType === 'volunteer') {
    const assignments = await db
      .select()
      .from(volunteerAssignments)
      .where(and(eq(volunteerAssignments.eventId, eventId), eq(volunteerAssignments.userId, recipientUserId)));

    if (assignments.length === 0) {
      return {
        eligible: false,
        reason: 'Student does not have an approved volunteer assignment for this event.',
        defaultRoleLabel: 'Event Volunteer',
      };
    }

    const assignmentIds = assignments.map((a) => a.id);
    const [attRows, taskRows] = await Promise.all([
      db
        .select()
        .from(volunteerAttendance)
        .where(and(eq(volunteerAttendance.eventId, eventId), eq(volunteerAttendance.userId, recipientUserId))),
      db
        .select()
        .from(volunteerTasks)
        .where(and(eq(volunteerTasks.eventId, eventId), eq(volunteerTasks.userId, recipientUserId))),
    ]);

    const hasVerifiedAttendance = attRows.some(
      (a) => assignmentIds.includes(a.assignmentId) && ['present', 'verified'].includes(a.status),
    );
    const hasVerifiedTask = taskRows.some((t) => assignmentIds.includes(t.assignmentId) && t.status === 'Verified');

    if (!hasVerifiedAttendance && !hasVerifiedTask) {
      return {
        eligible: false,
        reason: 'Volunteer attendance or assigned volunteer task must be verified before issuing a certificate.',
        defaultRoleLabel: assignments[0].assignedRole,
      };
    }

    return { eligible: true, defaultRoleLabel: assignments[0].assignedRole || 'Event Volunteer' };
  }

  // Participant / Winner require valid registration AND verified attendance
  if (certificateType === 'participant' || certificateType === 'winner') {
    const regRows = await db
      .select()
      .from(eventRegistrations)
      .where(and(eq(eventRegistrations.eventId, eventId), eq(eventRegistrations.userId, recipientUserId)))
      .limit(1);
    const reg = regRows[0];
    if (!reg || !['registered', 'approved'].includes(reg.status)) {
      return {
        eligible: false,
        reason: 'Student must have an active/approved registration for this event.',
        defaultRoleLabel: certificateType === 'winner' ? 'Award Winner' : 'Participant',
      };
    }

    const attRows = await db
      .select()
      .from(eventAttendance)
      .where(and(eq(eventAttendance.eventId, eventId), eq(eventAttendance.userId, recipientUserId)))
      .limit(1);
    if (!attRows[0] || attRows[0].status !== 'present') {
      return {
        eligible: false,
        reason: 'Participant attendance must be verified (present) before issuing a certificate.',
        defaultRoleLabel: certificateType === 'winner' ? 'Award Winner' : 'Participant',
      };
    }
  }

  return {
    eligible: true,
    defaultRoleLabel:
      certificateType === 'winner'
        ? 'Competition Winner'
        : certificateType === 'coordinator'
          ? 'Event Coordinator'
          : 'Verified Participant',
  };
}

export async function issueVerifiedCertificate(params: {
  eventId?: number | null;
  clubId?: number | null;
  recipientUserId: number;
  certificateType: CertificateCategory;
  roleOrAchievement?: string;
  titleOverride?: string;
  templateId?: number | null;
  issuedBy: number;
  issuerName: string;
  baseAppUrl: string;
  correctedFromId?: number | null;
  correctionReason?: string;
}) {
  let event: typeof events.$inferSelect | null = null;
  if (params.eventId) {
    const eventRows = await db.select().from(events).where(eq(events.id, params.eventId)).limit(1);
    event = eventRows[0] || null;
    if (!event) {
      throw new Error('Event not found');
    }
    if (!event.certificateEnabled) {
      throw new Error('Certificates are not enabled for this event.');
    }
  }

  let club: typeof clubs.$inferSelect | null = null;
  const targetClubId = params.clubId ?? event?.clubId ?? null;
  if (targetClubId) {
    const clubRows = await db.select().from(clubs).where(eq(clubs.id, targetClubId)).limit(1);
    club = clubRows[0] || null;
  }

  if (!event && !club) {
    throw new Error('Either an event or a club is required to issue a verified certificate.');
  }

  const recipientRows = await db.select().from(profiles).where(eq(profiles.id, params.recipientUserId)).limit(1);
  const recipient = recipientRows[0];
  if (!recipient) {
    throw new Error('Recipient student profile not found');
  }

  // Prevent duplicate active certificate of same type for same user & event/club (unless replacing a corrected cert)
  if (!params.correctedFromId) {
    const duplicateQuery = event
      ? db
          .select()
          .from(certificates)
          .where(
            and(
              eq(certificates.eventId, event.id),
              eq(certificates.recipientUserId, params.recipientUserId),
              eq(certificates.certificateType, params.certificateType),
              eq(certificates.status, 'valid'),
            ),
          )
          .limit(1)
      : db
          .select()
          .from(certificates)
          .where(
            and(
              eq(certificates.clubId, club!.id),
              eq(certificates.recipientUserId, params.recipientUserId),
              eq(certificates.certificateType, params.certificateType),
              eq(certificates.status, 'valid'),
            ),
          )
          .limit(1);
    const existing = await duplicateQuery;
    if (existing.length > 0) {
      throw new Error(`An active ${params.certificateType.replace('_', ' ')} certificate already exists for ${recipient.fullName}.`);
    }
  }

  const eligibility = await checkCertificateEligibility({
    eventId: event?.id ?? null,
    clubId: club?.id ?? null,
    recipientUserId: params.recipientUserId,
    certificateType: params.certificateType,
  });
  if (!eligibility.eligible) {
    throw new Error(eligibility.reason || 'Recipient is not eligible for this certificate yet.');
  }

  let template: typeof certificateTemplates.$inferSelect | undefined;
  const targetTemplateId = params.templateId ?? event?.certificateTemplateId ?? null;
  if (targetTemplateId) {
    const tRows = await db
      .select()
      .from(certificateTemplates)
      .where(eq(certificateTemplates.id, targetTemplateId))
      .limit(1);
    template = tRows[0];
  }

  const targetCollegeId = event?.collegeId ?? club?.collegeId ?? recipient.collegeId ?? null;
  let collegeName = recipient.collegeName || event?.organizer || 'Verified CampusForge Institution';
  if (targetCollegeId) {
    const colRows = await db.select().from(colleges).where(eq(colleges.id, targetCollegeId)).limit(1);
    if (colRows[0]?.name) {
      collegeName = colRows[0].name;
    }
  }

  const certificateCode = generateCertificateCode();
  const issueDate = new Date().toISOString().slice(0, 10);
  const verificationUrl = `${params.baseAppUrl.replace(/\/$/, '')}/verify?code=${encodeURIComponent(certificateCode)}`;
  const roleOrAchievement = params.roleOrAchievement?.trim() || eligibility.defaultRoleLabel;
  const displayTitle =
    params.titleOverride?.trim() ||
    event?.title ||
    (club ? `${club.name} — ${params.certificateType === 'leadership' ? 'Leadership Tenure' : 'Club Contribution'}` : 'CampusForge Credential');

  const pdfBytes = await buildCertificatePdfBuffer({
    certificateCode,
    recipientName: recipient.fullName,
    collegeName,
    eventTitle: displayTitle,
    certificateType: params.certificateType,
    roleOrAchievement,
    issueDate,
    issuerName: template?.issuerName || params.issuerName,
    issuerTitle: template?.issuerTitle || (club && !event ? 'Verified Club Coordinator & College' : 'Verified Event Organizer'),
    verificationUrl,
    titleText: template?.titleText,
    subtitleText: template?.subtitleText,
  });

  const pdfBase64 = Buffer.from(pdfBytes).toString('base64');
  const [pdfFile] = await db
    .insert(uploadedFiles)
    .values({
      uploaderId: params.issuedBy,
      collegeId: targetCollegeId,
      visibility: 'certificate',
      originalName: `${certificateCode}.pdf`,
      mimeType: 'application/pdf',
      sizeBytes: pdfBytes.byteLength,
      dataBase64: pdfBase64,
      isPublic: false,
    })
    .returning();

  const [created] = await db
    .insert(certificates)
    .values({
      certificateCode,
      recipientUserId: recipient.id,
      recipientName: recipient.fullName,
      recipientEmail: recipient.email,
      collegeId: targetCollegeId,
      collegeName,
      eventId: event?.id ?? null,
      eventTitle: displayTitle,
      clubId: club?.id ?? null,
      templateId: template?.id ?? null,
      certificateType: params.certificateType,
      roleOrAchievement,
      issueDate,
      issuedBy: params.issuedBy,
      issuerName: template?.issuerName || params.issuerName,
      status: 'valid',
      correctionReason: params.correctionReason?.trim() || '',
      correctedFromId: params.correctedFromId ?? null,
      pdfFileId: pdfFile.id,
    })
    .returning();

  await db.insert(certificateVerificationRecords).values({
    certificateId: created.id,
    certificateCode,
    verifiedStatus: 'valid',
    metadataSummary: {
      recipientName: created.recipientName,
      eventTitle: created.eventTitle,
      collegeName: created.collegeName,
      certificateType: created.certificateType,
      roleOrAchievement: created.roleOrAchievement,
      issueDate: created.issueDate,
    },
  });

  return created;
}
