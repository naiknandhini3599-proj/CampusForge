import nodemailer from 'nodemailer';

export interface EmailSendResult {
  configured: boolean;
  sent: boolean;
  status: 'sent' | 'not_configured' | 'failed';
  message: string;
}

export interface SmtpVerificationSummary {
  configured: boolean;
  verified: boolean;
  status: 'verified' | 'not_configured' | 'failed' | 'pending';
  hostStatus: 'Configured' | 'Not configured';
  port: number;
  secureMode: 'SMTPS (465)' | 'STARTTLS (587)' | 'Custom Port';
  fromConfigured: boolean;
  lastCheckedAt: string | null;
  message: string;
}

function cleanEnv(raw: string | undefined): string {
  if (!raw) return '';
  let val = raw.trim();
  if (
    (val.startsWith('"') && val.endsWith('"')) ||
    (val.startsWith("'") && val.endsWith("'"))
  ) {
    val = val.slice(1, -1).trim();
  }
  return val;
}

function normalizeSmtpHost(rawHost: string, rawPort: string): {
  host: string;
  port: number;
  looksLikeEmail: boolean;
  hasInvalidChars: boolean;
} {
  let host = cleanEnv(rawHost);
  let inlinePort = 0;

  // Strip accidental protocol prefixes like smtp:// or https://
  host = host.replace(/^(smtps?|https?):\/\//i, '').split('/')[0].trim();

  // Extract inline :port if provided inside SMTP_HOST (e.g. smtp.gmail.com:587)
  if (host.includes(':') && !host.includes('@')) {
    const [hPart, pPart] = host.split(':');
    const pNum = Number(pPart);
    if (hPart && Number.isFinite(pNum) && pNum > 0) {
      host = hPart.trim();
      inlinePort = pNum;
    }
  }

  const parsedEnvPort = Number(cleanEnv(rawPort) || '0');
  const port =
    Number.isFinite(parsedEnvPort) && parsedEnvPort > 0
      ? parsedEnvPort
      : inlinePort > 0
        ? inlinePort
        : 587;

  return {
    host,
    port,
    looksLikeEmail: host.includes('@'),
    hasInvalidChars: /\s/.test(host) || !host.includes('.'),
  };
}

function getSmtpSettings() {
  const { host, port, looksLikeEmail, hasInvalidChars } = normalizeSmtpHost(
    process.env['SMTP_HOST'] || '',
    process.env['SMTP_PORT'] || '',
  );
  const user = cleanEnv(process.env['SMTP_USER']);
  const pass = cleanEnv(process.env['SMTP_PASS']);
  const from = cleanEnv(process.env['SMTP_FROM']) || user;
  return { host, user, pass, from, port, looksLikeEmail, hasInvalidChars };
}

function sanitizeSmtpError(err: unknown): string {
  const settings = getSmtpSettings();
  if (settings.looksLikeEmail) {
    return 'SMTP_HOST appears to be an email address instead of a mail server hostname (for example, smtp.gmail.com).';
  }
  if (settings.hasInvalidChars) {
    return 'SMTP_HOST does not look like a valid hostname (missing domain dot or contains whitespace).';
  }

  if (!err || typeof err !== 'object') return 'SMTP connection or delivery failed.';
  const e = err as { code?: string; responseCode?: number; message?: string };
  const code = e.code || '';
  const respCode = e.responseCode ? ` (${e.responseCode})` : '';

  if (code === 'EAUTH' || e.responseCode === 535 || e.responseCode === 534) {
    return `SMTP authentication rejected${respCode}. Verify SMTP_USER and SMTP_PASS (use an App Password if 2FA is enabled).`;
  }
  if (code === 'ETIMEDOUT' || code === 'ESOCKET') {
    return `SMTP TLS/network timeout on port ${settings.port}${respCode}. Confirm port 587 (STARTTLS) or 465 (SSL/TLS).`;
  }
  if (code === 'ECONNREFUSED' || code === 'ENOTFOUND' || code === 'EDNS' || code === 'EAI_AGAIN') {
    return `DNS lookup or TCP connection failed for configured SMTP_HOST on port ${settings.port} (${code}). Confirm the SMTP server hostname is reachable and has no typos.`;
  }
  if (code === 'EENVELOPE' || e.responseCode === 550 || e.responseCode === 553) {
    return `SMTP sender or recipient rejected${respCode}. Ensure SMTP_FROM is authorized by your mail provider.`;
  }

  let msg = typeof e.message === 'string' ? e.message : 'SMTP delivery failed';
  for (const secret of [settings.pass, settings.user, settings.host, settings.from]) {
    if (secret && secret.length > 2) {
      msg = msg.split(secret).join('[redacted]');
    }
  }
  return `${code ? `${code}: ` : ''}${msg.slice(0, 220)}`;
}

function createTransporter() {
  const { host, user, pass, port } = getSmtpSettings();
  return nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    requireTLS: port === 587,
    auth: { user, pass },
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 15_000,
  });
}

let cachedVerification: SmtpVerificationSummary | null = null;

export function isEmailConfigured(): boolean {
  const { host, user, pass } = getSmtpSettings();
  return Boolean(host && user && pass);
}

export function getEmailConfigSummary(): SmtpVerificationSummary {
  const { host, port } = getSmtpSettings();
  const configured = isEmailConfigured();
  const secureMode: SmtpVerificationSummary['secureMode'] =
    port === 465 ? 'SMTPS (465)' : port === 587 ? 'STARTTLS (587)' : 'Custom Port';

  if (cachedVerification) {
    return cachedVerification;
  }

  return {
    configured,
    verified: false,
    status: configured ? 'pending' : 'not_configured',
    hostStatus: host ? 'Configured' : 'Not configured',
    port,
    secureMode,
    fromConfigured: Boolean(cleanEnv(process.env['SMTP_FROM'])),
    lastCheckedAt: null,
    message: configured
      ? 'SMTP credentials detected in server environment; pending verification.'
      : 'SMTP email delivery is not configured in server environment variables.',
  };
}

export async function verifySmtpConnection(): Promise<SmtpVerificationSummary> {
  const { host, port, looksLikeEmail, hasInvalidChars } = getSmtpSettings();
  const configured = isEmailConfigured();
  const secureMode: SmtpVerificationSummary['secureMode'] =
    port === 465 ? 'SMTPS (465)' : port === 587 ? 'STARTTLS (587)' : 'Custom Port';
  const fromConfigured = Boolean(cleanEnv(process.env['SMTP_FROM']));

  if (!configured) {
    cachedVerification = {
      configured: false,
      verified: false,
      status: 'not_configured',
      hostStatus: 'Not configured',
      port,
      secureMode,
      fromConfigured,
      lastCheckedAt: new Date().toISOString(),
      message: 'SMTP email delivery is not configured in server environment variables.',
    };
    return cachedVerification;
  }

  if (looksLikeEmail || hasInvalidChars) {
    const safeMsg = sanitizeSmtpError(null);
    console.error('SMTP configuration validation failed:', safeMsg);
    cachedVerification = {
      configured: true,
      verified: false,
      status: 'failed',
      hostStatus: 'Configured',
      port,
      secureMode,
      fromConfigured,
      lastCheckedAt: new Date().toISOString(),
      message: safeMsg,
    };
    return cachedVerification;
  }

  try {
    const transporter = createTransporter();
    await transporter.verify();
    cachedVerification = {
      configured: true,
      verified: true,
      status: 'verified',
      hostStatus: host ? 'Configured' : 'Not configured',
      port,
      secureMode,
      fromConfigured,
      lastCheckedAt: new Date().toISOString(),
      message: `SMTP connection and authentication verified (${secureMode}).`,
    };
    console.log(`SMTP verification succeeded (${secureMode}).`);
    return cachedVerification;
  } catch (err) {
    const safeMsg = sanitizeSmtpError(err);
    console.error('SMTP verification failed:', safeMsg);
    cachedVerification = {
      configured: true,
      verified: false,
      status: 'failed',
      hostStatus: host ? 'Configured' : 'Not configured',
      port,
      secureMode,
      fromConfigured,
      lastCheckedAt: new Date().toISOString(),
      message: safeMsg,
    };
    return cachedVerification;
  }
}

export async function sendTransactionalEmail(params: {
  to: string;
  subject: string;
  text: string;
  html?: string;
}): Promise<EmailSendResult> {
  if (!isEmailConfigured()) {
    return {
      configured: false,
      sent: false,
      status: 'not_configured',
      message: 'SMTP email delivery is not configured in server environment variables.',
    };
  }

  try {
    const { from, looksLikeEmail, hasInvalidChars } = getSmtpSettings();
    if (looksLikeEmail || hasInvalidChars) {
      return {
        configured: true,
        sent: false,
        status: 'failed',
        message: sanitizeSmtpError(null),
      };
    }

    const transporter = createTransporter();

    await transporter.sendMail({
      from,
      to: params.to,
      subject: params.subject,
      text: params.text,
      html: params.html,
    });

    if (cachedVerification && !cachedVerification.verified) {
      cachedVerification = {
        ...cachedVerification,
        verified: true,
        status: 'verified',
        lastCheckedAt: new Date().toISOString(),
        message: 'SMTP connection verified via outbound delivery.',
      };
    }

    return {
      configured: true,
      sent: true,
      status: 'sent',
      message: 'Transactional email delivered.',
    };
  } catch (err) {
    const safeMsg = sanitizeSmtpError(err);
    console.error('SMTP email send failed:', safeMsg);
    return {
      configured: true,
      sent: false,
      status: 'failed',
      message: safeMsg,
    };
  }
}
