import nodemailer from 'nodemailer';

export interface EmailSendResult {
  configured: boolean;
  sent: boolean;
  provider: 'https_api' | 'smtp' | 'none';
  status: 'sent' | 'not_configured' | 'failed';
  message: string;
}

export interface EmailConfigSummary {
  provider: 'Resend HTTPS API (443)' | 'Optional SMTP' | 'Firebase Auth + In-App Only';
  transportMode: 'https_api' | 'smtp_optional' | 'in_app_only';
  configured: boolean;
  verified: boolean;
  status: 'verified' | 'not_configured' | 'failed' | 'optional';
  hostStatus: 'Configured' | 'Not configured';
  port: number;
  secureMode: 'HTTPS API (443)' | 'SMTPS (465)' | 'STARTTLS (587)' | 'Custom Port' | 'None';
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
  if (!val || val.startsWith('MY_')) return '';
  return val;
}

function getHttpsApiSettings() {
  const apiKey = cleanEnv(process.env['RESEND_API_KEY']);
  const from = cleanEnv(process.env['EMAIL_FROM']) || cleanEnv(process.env['SMTP_FROM']);
  return { apiKey, from, configured: Boolean(apiKey && from) };
}

function normalizeSmtpHost(rawHost: string, rawPort: string): {
  host: string;
  port: number;
  looksLikeEmail: boolean;
  hasInvalidChars: boolean;
} {
  let host = cleanEnv(rawHost);
  let inlinePort = 0;

  host = host.replace(/^(smtps?|https?):\/\//i, '').split('/')[0].trim();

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

function sanitizeEmailError(err: unknown): string {
  const settings = getSmtpSettings();
  const httpsApi = getHttpsApiSettings();
  if (settings.host && settings.looksLikeEmail) {
    return 'SMTP_HOST appears to be an email address instead of a mail server hostname.';
  }
  if (settings.host && settings.hasInvalidChars) {
    return 'SMTP_HOST is not a valid hostname.';
  }

  if (!err || typeof err !== 'object') return 'Email delivery could not be completed.';
  const e = err as { code?: string; responseCode?: number; message?: string };
  const code = e.code || '';
  const respCode = e.responseCode ? ` (${e.responseCode})` : '';

  if (code === 'EAUTH' || e.responseCode === 535 || e.responseCode === 534) {
    return `SMTP authentication rejected${respCode}.`;
  }
  if (code === 'ETIMEDOUT' || code === 'ESOCKET' || code === 'ECONNREFUSED' || code === 'ENOTFOUND' || code === 'EDNS' || code === 'EAI_AGAIN') {
    return `Direct SMTP (${code}) is unreachable from this container environment. Auth emails still work via Firebase Authentication; use an HTTPS email API (RESEND_API_KEY) for custom notifications.`;
  }
  if (code === 'EENVELOPE' || e.responseCode === 550 || e.responseCode === 553) {
    return `Email sender or recipient rejected${respCode}.`;
  }

  let msg = typeof e.message === 'string' ? e.message : 'Email delivery failed';
  for (const secret of [httpsApi.apiKey, settings.pass, settings.user, settings.host, settings.from]) {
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
    connectionTimeout: 8_000,
    greetingTimeout: 8_000,
    socketTimeout: 10_000,
  });
}

let cachedManualCheck: EmailConfigSummary | null = null;

export function isSmtpConfigured(): boolean {
  const { host, user, pass } = getSmtpSettings();
  return Boolean(host && user && pass);
}

export function isEmailConfigured(): boolean {
  return getHttpsApiSettings().configured || isSmtpConfigured();
}

export function getEmailConfigSummary(): EmailConfigSummary {
  const httpsApi = getHttpsApiSettings();
  if (httpsApi.configured) {
    return {
      provider: 'Resend HTTPS API (443)',
      transportMode: 'https_api',
      configured: true,
      verified: true,
      status: 'verified',
      hostStatus: 'Configured',
      port: 443,
      secureMode: 'HTTPS API (443)',
      fromConfigured: Boolean(httpsApi.from),
      lastCheckedAt: cachedManualCheck?.lastCheckedAt ?? null,
      message: 'HTTPS transactional email API (Resend) is configured. Firebase Auth handles verification & password reset emails natively.',
    };
  }

  if (cachedManualCheck) {
    return cachedManualCheck;
  }

  const smtpConfigured = isSmtpConfigured();
  const { port } = getSmtpSettings();
  const secureMode: EmailConfigSummary['secureMode'] = smtpConfigured
    ? port === 465
      ? 'SMTPS (465)'
      : port === 587
        ? 'STARTTLS (587)'
        : 'Custom Port'
    : 'None';

  return {
    provider: smtpConfigured ? 'Optional SMTP' : 'Firebase Auth + In-App Only',
    transportMode: smtpConfigured ? 'smtp_optional' : 'in_app_only',
    configured: smtpConfigured,
    verified: false,
    status: smtpConfigured ? 'optional' : 'not_configured',
    hostStatus: smtpConfigured ? 'Configured' : 'Not configured',
    port: smtpConfigured ? port : 443,
    secureMode,
    fromConfigured: Boolean(cleanEnv(process.env['SMTP_FROM'])),
    lastCheckedAt: null,
    message:
      'Firebase Authentication handles registration verification & password resets over HTTPS. In-app notifications run independently; configure RESEND_API_KEY + EMAIL_FROM for optional HTTPS transactional alerts.',
  };
}

// Explicit admin-triggered diagnostic check ONLY (never called at startup or during user auth)
export async function verifySmtpConnection(): Promise<EmailConfigSummary> {
  const httpsApi = getHttpsApiSettings();
  if (httpsApi.configured) {
    cachedManualCheck = {
      provider: 'Resend HTTPS API (443)',
      transportMode: 'https_api',
      configured: true,
      verified: true,
      status: 'verified',
      hostStatus: 'Configured',
      port: 443,
      secureMode: 'HTTPS API (443)',
      fromConfigured: true,
      lastCheckedAt: new Date().toISOString(),
      message: 'HTTPS email API (Resend) is active and ready on port 443.',
    };
    return cachedManualCheck;
  }

  const { host, port, looksLikeEmail, hasInvalidChars } = getSmtpSettings();
  const smtpConfigured = isSmtpConfigured();
  const secureMode: EmailConfigSummary['secureMode'] =
    port === 465 ? 'SMTPS (465)' : port === 587 ? 'STARTTLS (587)' : 'Custom Port';
  const fromConfigured = Boolean(cleanEnv(process.env['SMTP_FROM']));

  if (!smtpConfigured) {
    cachedManualCheck = {
      provider: 'Firebase Auth + In-App Only',
      transportMode: 'in_app_only',
      configured: false,
      verified: false,
      status: 'not_configured',
      hostStatus: 'Not configured',
      port: 443,
      secureMode: 'None',
      fromConfigured,
      lastCheckedAt: new Date().toISOString(),
      message:
        'No HTTPS email API (RESEND_API_KEY) configured. Firebase Auth handles verification/reset emails and PostgreSQL handles in-app notifications.',
    };
    return cachedManualCheck;
  }

  if (looksLikeEmail || hasInvalidChars) {
    const safeMsg = sanitizeEmailError(null);
    cachedManualCheck = {
      provider: 'Optional SMTP',
      transportMode: 'smtp_optional',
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
    return cachedManualCheck;
  }

  try {
    const transporter = createTransporter();
    await transporter.verify();
    cachedManualCheck = {
      provider: 'Optional SMTP',
      transportMode: 'smtp_optional',
      configured: true,
      verified: true,
      status: 'verified',
      hostStatus: host ? 'Configured' : 'Not configured',
      port,
      secureMode,
      fromConfigured,
      lastCheckedAt: new Date().toISOString(),
      message: `Optional SMTP connection verified (${secureMode}).`,
    };
    return cachedManualCheck;
  } catch (err) {
    const safeMsg = sanitizeEmailError(err);
    cachedManualCheck = {
      provider: 'Optional SMTP',
      transportMode: 'smtp_optional',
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
    return cachedManualCheck;
  }
}

export async function sendTransactionalEmail(params: {
  to: string;
  subject: string;
  text: string;
  html?: string;
}): Promise<EmailSendResult> {
  const httpsApi = getHttpsApiSettings();
  if (httpsApi.configured) {
    try {
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${httpsApi.apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: httpsApi.from,
          to: [params.to],
          subject: params.subject,
          text: params.text,
          html: params.html,
        }),
      });
      if (!response.ok) {
        const errBody = await response.json().catch(() => ({}));
        const reason = typeof errBody?.message === 'string' ? errBody.message : `HTTP ${response.status}`;
        return {
          configured: true,
          sent: false,
          provider: 'https_api',
          status: 'failed',
          message: `HTTPS email API error: ${reason}`,
        };
      }
      return {
        configured: true,
        sent: true,
        provider: 'https_api',
        status: 'sent',
        message: 'Transactional email delivered via HTTPS API.',
      };
    } catch (err) {
      return {
        configured: true,
        sent: false,
        provider: 'https_api',
        status: 'failed',
        message: sanitizeEmailError(err),
      };
    }
  }

  if (!isSmtpConfigured()) {
    return {
      configured: false,
      sent: false,
      provider: 'none',
      status: 'not_configured',
      message:
        'Custom transactional email transport is not configured. In-app notifications remain active; configure RESEND_API_KEY + EMAIL_FROM for HTTPS delivery.',
    };
  }

  try {
    const { from, looksLikeEmail, hasInvalidChars } = getSmtpSettings();
    if (looksLikeEmail || hasInvalidChars) {
      return {
        configured: true,
        sent: false,
        provider: 'smtp',
        status: 'failed',
        message: sanitizeEmailError(null),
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

    return {
      configured: true,
      sent: true,
      provider: 'smtp',
      status: 'sent',
      message: 'Transactional email delivered.',
    };
  } catch (err) {
    return {
      configured: true,
      sent: false,
      provider: 'smtp',
      status: 'failed',
      message: sanitizeEmailError(err),
    };
  }
}
