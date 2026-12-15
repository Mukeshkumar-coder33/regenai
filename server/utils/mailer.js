import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import nodemailer from 'nodemailer';

const __mailerDir = path.dirname(fileURLToPath(import.meta.url));

let transporter = null;
let transporterKey = '';

const getTransporter = () => {
  const host = String(process.env.SMTP_HOST || '').trim();
  const port = Number(process.env.SMTP_PORT) || 587;
  const user = String(process.env.SMTP_USER || '').trim();
  const pass = String(process.env.SMTP_PASS || '');
  const secure = String(process.env.SMTP_SECURE || '').toLowerCase() === 'true' || port === 465;
  const requireTLS = String(process.env.SMTP_REQUIRE_TLS || 'true').toLowerCase() === 'true';
  const rejectUnauthorized = String(process.env.SMTP_TLS_REJECT_UNAUTHORIZED || 'true').toLowerCase() !== 'false';
  const heloName = String(process.env.SMTP_HELO_NAME || '').trim();
  const dkimDomain = String(process.env.DKIM_DOMAIN || '').trim();
  const dkimSelector = String(process.env.DKIM_SELECTOR || '').trim();
  const dkimKeyPath = String(process.env.DKIM_PRIVATE_KEY_PATH || '').trim();

  if (!host || !user || !pass) {
    console.warn('SMTP not configured – emails will not be sent');
    return null;
  }

  const key = `${host}:${port}:${user}:${secure}:${requireTLS}:${rejectUnauthorized}:${heloName}:${dkimDomain}:${dkimSelector}`;
  if (transporter && transporterKey === key) return transporter;

  const tlsOptions = { rejectUnauthorized };
  if (heloName && /^\d+\.\d+\.\d+\.\d+$/.test(host)) {
    tlsOptions.servername = heloName;
  }

  let dkimConfig;
  if (dkimDomain && dkimSelector && dkimKeyPath && fs.existsSync(dkimKeyPath)) {
    try {
      dkimConfig = {
        domainName: dkimDomain,
        keySelector: dkimSelector,
        privateKey: fs.readFileSync(dkimKeyPath, 'utf8'),
      };
    } catch (dkimErr) {
      console.warn('[MAILER] DKIM key unreadable, continuing without DKIM:', dkimErr.message);
    }
  }

  transporter = nodemailer.createTransport({
    host,
    port,
    ...(heloName ? { name: heloName } : {}),
    secure,
    requireTLS,
    tls: tlsOptions,
    auth: { user, pass },
    ...(dkimConfig ? { dkim: dkimConfig } : {}),
    family: 4,
    connectionTimeout: 20000,
    greetingTimeout: 20000,
    socketTimeout: 30000,
  });
  transporterKey = key;

  return transporter;
};

function getFromAddress() {
  const fromName = String(process.env.SMTP_FROM_NAME || 'ReGen Support').trim();
  const fromEmail = String(process.env.SMTP_FROM || process.env.SMTP_FROM_EMAIL || process.env.SMTP_USER || '').trim();
  if (!fromEmail) return undefined;
  return `"${fromName.replace(/"/g, '')}" <${fromEmail}>`;
}

export const verifySmtpConnection = async () => {
  const t = getTransporter();
  if (!t) return { ok: false, reason: 'SMTP not configured' };
  try {
    await t.verify();
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      reason: err.message,
      code: err.code || null,
      responseCode: err.responseCode || null,
      command: err.command || null,
    };
  }
};

export const buildOtpEmailContent = ({
  otp,
  purpose,
  expiresMinutes = 10,
  recipientName = '',
  companyName = '',
  websiteUrl = process.env.FRONTEND_BASE_URL || 'https://regen.krishub.in',
  supportEmail = process.env.SUPPORT_EMAIL || process.env.SMTP_FROM_EMAIL || process.env.SMTP_USER || 'support@krishub.in',
}) => {
  const purposeMeta = {
    company_register: {
      subject: 'ReGen – Verify Your Company Email',
      title: 'Verify Your Company Email',
      message: 'Use the verification code below to confirm your company email address and complete your ReGen workspace registration.',
    },
    company_registration: {
      subject: 'ReGen – Verify Your Company Email',
      title: 'Verify Your Company Email',
      message: 'Use the verification code below to confirm your company email address and complete your ReGen workspace registration.',
    },
    user_register: {
      subject: 'ReGen – Verify Your Email Address',
      title: 'Verify Your Email Address',
      message: 'Use the verification code below to verify your email address and complete your ReGen account setup.',
    },
    user_registration: {
      subject: 'ReGen – Verify Your Email Address',
      title: 'Verify Your Email Address',
      message: 'Use the verification code below to verify your email address and complete your ReGen account setup.',
    },
    login_verify: {
      subject: 'ReGen – Your Login Verification Code',
      title: 'Your Login Verification Code',
      message: 'Enter the verification code below to sign in securely to your ReGen account.',
    },
    login_verification: {
      subject: 'ReGen – Your Login Verification Code',
      title: 'Your Login Verification Code',
      message: 'Enter the verification code below to sign in securely to your ReGen account.',
    },
    company_forgot_password: {
      subject: 'ReGen – Reset Your Password',
      title: 'Reset Your Password',
      message: 'Use the verification code below to reset your ReGen Company Portal password.',
    },
    employee_forgot_password: {
      subject: 'ReGen – Reset Your Password',
      title: 'Reset Your Password',
      message: 'Use the verification code below to reset your ReGen Employee Portal password.',
    },
    forgot_password: {
      subject: 'ReGen – Reset Your Password',
      title: 'Reset Your Password',
      message: 'Use the verification code below to reset your ReGen account password.',
    },
    password_change: {
      subject: 'ReGen – Confirm Your Password Change',
      title: 'Confirm Your Password Change',
      message: 'Use the verification code below to authorize changing your ReGen account password.',
    },
    company_verify: {
      subject: 'ReGen – Verify Your New Email',
      title: 'Verify Your New Email',
      message: 'Use the verification code below to confirm your new company email address.',
    },
    employee_verify: {
      subject: 'ReGen – Verify Your New Email',
      title: 'Verify Your New Email',
      message: 'Use the verification code below to confirm your new employee email address.',
    },
    email_change: {
      subject: 'ReGen – Verify Your New Email',
      title: 'Verify Your New Email',
      message: 'Use the verification code below to confirm your updated email address.',
    },
    account_verify: {
      subject: 'ReGen – Verify Your Account',
      title: 'Verify Your Account',
      message: 'Use the verification code below to complete your ReGen account verification.',
    },
    account_verification: {
      subject: 'ReGen – Verify Your Account',
      title: 'Verify Your Account',
      message: 'Use the verification code below to complete your ReGen account verification.',
    },
  };

  const meta = purposeMeta[String(purpose || '').trim()] || {
    subject: 'ReGen – Account Security Verification',
    title: 'Account Security Verification',
    message: 'Use the verification code below to complete your ReGen security verification.',
  };

  const esc = (s) =>
    String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  const cleanWebsite = String(websiteUrl || 'https://regen.krishub.in').replace(/\/+$/, '');
  const greeting = recipientName ? `Hello ${esc(recipientName)},` : 'Hello,';
  const companyLine = companyName
    ? `<p style="margin: 0 0 8px; font-size: 13px; font-weight: 600; color: #087B55;">Organization: ${esc(companyName)}</p>`
    : '';
  const spacedOtp = esc(String(otp || '').trim().split('').join(' '));
  const year = new Date().getFullYear();

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta http-equiv="Content-Type" content="text/html; charset=UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="color-scheme" content="light dark" />
  <meta name="supported-color-schemes" content="light dark" />
  <title>${esc(meta.title)}</title>
</head>
<body style="margin: 0; padding: 0; background-color: #F4F7F5; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, Helvetica, sans-serif; color: #172B24; -webkit-text-size-adjust: 100%;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color: #F4F7F5; padding: 24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width: 560px; background-color: #FFFFFF; border-radius: 14px; border: 1px solid #E2EBE6; overflow: hidden;">
          <!-- Header: Lightweight Corporate Brand Mark (No Attachments) -->
          <tr>
            <td style="padding: 22px 24px 18px; border-bottom: 1px solid #E8F0EC; background-color: #FFFFFF;">
              <table role="presentation" cellspacing="0" cellpadding="0" border="0">
                <tr>
                  <td align="center" valign="middle" width="34" height="34" style="width: 34px; height: 34px; background-color: #087B55; border-radius: 8px; color: #FFFFFF; font-size: 18px; font-weight: 800; line-height: 34px; text-align: center;">
                    R
                  </td>
                  <td valign="middle" style="padding-left: 10px;">
                    <div style="font-size: 18px; font-weight: 800; color: #172B24; letter-spacing: -0.3px; line-height: 1.1;">ReGen</div>
                    <div style="font-size: 11px; color: #5C7269; line-height: 1.2;">Workforce &amp; Office Management</div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Main Body -->
          <tr>
            <td style="padding: 26px 24px 22px; background-color: #FFFFFF;">
              <h1 style="margin: 0 0 10px; font-size: 21px; font-weight: 800; color: #172B24; line-height: 1.3;">${esc(meta.title)}</h1>
              ${companyLine}
              <p style="margin: 0 0 10px; font-size: 14px; font-weight: 600; color: #172B24;">${greeting}</p>
              <p style="margin: 0 0 22px; font-size: 14px; line-height: 1.6; color: #405B50;">
                ${esc(meta.message)}
              </p>

              <!-- Prominent OTP Code Box -->
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin: 0 0 22px;">
                <tr>
                  <td align="center" style="background-color: #F0FAF5; border: 1.5px solid #087B55; border-radius: 12px; padding: 20px 14px;">
                    <div style="font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 1.4px; color: #087B55; margin-bottom: 10px;">Your Verification Code</div>
                    <div style="font-size: 32px; font-weight: 800; letter-spacing: 2px; color: #075B43; font-family: 'Courier New', Courier, monospace; line-height: 1.2; white-space: nowrap;">${spacedOtp}</div>
                    <div style="font-size: 12.5px; color: #405B50; margin-top: 10px;">
                      This code expires in <strong>${Number(expiresMinutes)} minutes</strong> &bull; Single-use only
                    </div>
                  </td>
                </tr>
              </table>

              <!-- Security Notice -->
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
                <tr>
                  <td style="background-color: #F8FAF9; border-left: 3px solid #087B55; border-radius: 6px; padding: 12px 14px;">
                    <p style="margin: 0; font-size: 12.5px; line-height: 1.55; color: #405B50;">
                      <strong style="color: #172B24;">Security Notice:</strong> Never share this verification code with anyone. ReGen support will never ask you to disclose your OTP. If you did not request this code, you can safely ignore this email.
                    </p>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td align="center" style="background-color: #F8FAF9; border-top: 1px solid #E8F0EC; padding: 16px 24px;">
              <p style="margin: 0 0 4px; font-size: 12px; font-weight: 600; color: #405B50;">
                ReGen &ndash; Workforce &amp; Office Management Platform
              </p>
              <p style="margin: 0 0 6px; font-size: 11.5px; color: #5C7269;">
                Support: <a href="mailto:${esc(supportEmail)}" style="color: #087B55; text-decoration: none; font-weight: 600;">${esc(supportEmail)}</a>
                &bull;
                <a href="${esc(cleanWebsite)}" style="color: #087B55; text-decoration: none; font-weight: 600;">${esc(cleanWebsite)}</a>
              </p>
              <p style="margin: 0; font-size: 11px; color: #71827A;">
                &copy; ${year} ReGen. All rights reserved.
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  const text = [
    `${meta.title} - ReGen`,
    '',
    recipientName ? `Hello ${recipientName},` : 'Hello,',
    meta.message,
    '',
    `YOUR VERIFICATION CODE: ${otp}`,
    `This code expires in ${expiresMinutes} minutes (single-use only).`,
    '',
    'Security Notice: Never share this verification code with anyone. ReGen support will never ask you to disclose your OTP. If you did not request this code, ignore this email.',
    '',
    'ReGen - Workforce & Office Management Platform',
    `Support: ${supportEmail} | Website: ${cleanWebsite}`,
    `© ${year} ReGen. All rights reserved.`,
  ].join('\n');

  return { subject: meta.subject, html, text, meta };
};

export const sendOtpEmail = async ({
  to,
  otp,
  purpose,
  expiresMinutes = 10,
  recipientName = '',
  companyName = '',
  websiteUrl,
  supportEmail,
}) => {
  const t = getTransporter();
  if (!t) {
    return { sent: false, reason: 'SMTP is not configured on the server' };
  }

  const { subject, html, text } = buildOtpEmailContent({
    otp,
    purpose,
    expiresMinutes,
    recipientName,
    companyName,
    websiteUrl,
    supportEmail,
  });

  try {
    await t.sendMail({
      from: getFromAddress(),
      to,
      subject,
      text,
      html,
      encoding: 'utf-8',
    });
    return { sent: true };
  } catch (err) {
    const isTransient =
      err?.code === 'ETIMEDOUT' ||
      err?.code === 'ESOCKET' ||
      /timeout/i.test(String(err?.message || ''));
    if (isTransient) {
      transporter = null;
      transporterKey = '';
      const retryTransport = getTransporter();
      if (retryTransport) {
        try {
          await retryTransport.sendMail({
            from: getFromAddress(),
            to,
            subject,
            text,
            html,
            encoding: 'utf-8',
          });
          return { sent: true };
        } catch (retryErr) {
          console.error('[MAILER] sendOtpEmail retry failed:', retryErr.message, {
            code: retryErr.code || null,
            command: retryErr.command || null,
            host: process.env.SMTP_HOST || null,
            port: process.env.SMTP_PORT || null,
          });
          return { sent: false, reason: 'Failed to deliver verification email. Please try again.' };
        }
      }
    }
    console.error('[MAILER] sendOtpEmail failed:', err.message, {
      code: err.code || null,
      command: err.command || null,
      host: process.env.SMTP_HOST || null,
      port: process.env.SMTP_PORT || null,
    });
    return { sent: false, reason: 'Failed to deliver verification email. Please try again.' };
  }
};

/**
 * Send welcome credentials email to a newly created company owner.
 */
export const sendCompanyCredentials = async ({ to, companyName, username, password, loginUrl }) => {
  const t = getTransporter();
  if (!t) {
    console.warn(`[MAILER] Skipped email to ${to} – SMTP not configured`);
    return { sent: false, reason: 'SMTP not configured' };
  }

  const from = process.env.SMTP_FROM || process.env.SMTP_USER;

  const html = `
    <div style="font-family: 'Segoe UI', Arial, sans-serif; max-width: 600px; margin: 0 auto; background: #09090b; color: #e4e4e7; border-radius: 16px; overflow: hidden;">
      <div style="background: linear-gradient(135deg, #3b82f6, #6366f1); padding: 32px 24px; text-align: center;">
        <h1 style="margin: 0; font-size: 28px; font-weight: 800; color: #fff; letter-spacing: -0.5px;">Welcome to ReGen</h1>
        <p style="margin: 8px 0 0; font-size: 14px; color: rgba(255,255,255,0.8);">Your company has been registered</p>
      </div>
      <div style="padding: 32px 24px;">
        <p style="margin: 0 0 20px; font-size: 15px; color: #a1a1aa;">Hello,</p>
        <p style="margin: 0 0 20px; font-size: 15px; color: #d4d4d8;">
          Your company <strong style="color: #fff;">${companyName}</strong> has been added to the ReGen platform by the Super Admin.
          Below are your temporary login credentials:
        </p>
        <div style="background: #18181b; border: 1px solid #27272a; border-radius: 12px; padding: 20px; margin: 24px 0;">
          <table style="width: 100%; border-collapse: collapse;">
            <tr>
              <td style="padding: 8px 0; font-size: 13px; color: #71717a; width: 100px;">Username</td>
              <td style="padding: 8px 0; font-size: 15px; color: #fff; font-weight: 600; font-family: monospace;">${username}</td>
            </tr>
            <tr>
              <td style="padding: 8px 0; font-size: 13px; color: #71717a;">Password</td>
              <td style="padding: 8px 0; font-size: 15px; color: #fff; font-weight: 600; font-family: monospace;">${password}</td>
            </tr>
          </table>
        </div>
        <div style="text-align: center; margin: 28px 0;">
          <a href="${loginUrl}" style="display: inline-block; background: #3b82f6; color: #fff; text-decoration: none; padding: 14px 36px; border-radius: 10px; font-size: 15px; font-weight: 700;">
            Login to ReGen →
          </a>
        </div>
        <div style="background: #1c1917; border-left: 3px solid #f59e0b; border-radius: 8px; padding: 14px 16px; margin: 24px 0;">
          <p style="margin: 0; font-size: 13px; color: #fbbf24; font-weight: 600;">⚠ Important</p>
          <p style="margin: 6px 0 0; font-size: 13px; color: #a8a29e;">
            This is a temporary password. You will be required to change it on your first login.
            Do not share these credentials with anyone.
          </p>
        </div>
        <p style="margin: 24px 0 0; font-size: 12px; color: #52525b; text-align: center;">
          This is an automated message from the ReGen platform. Please do not reply.
        </p>
      </div>
    </div>
  `;

  try {
    const info = await t.sendMail({
      from: `"ReGen Platform" <${from}>`,
      to,
      subject: `Welcome to ReGen – Your login credentials for ${companyName}`,
      html,
    });
    console.log(`[MAILER] Credentials sent to ${to} – messageId: ${info.messageId}`);
    return { sent: true, messageId: info.messageId };
  } catch (err) {
    console.error(`[MAILER] Failed to send to ${to}:`, err.message);
    return { sent: false, reason: err.message };
  }
};

/**
 * Send an Attendance or Payment/Payroll Report Email with formatted summary and CSV attachment
 */
export const sendReportEmail = async ({
  to,
  subject,
  companyName = 'Company',
  reportType = 'Report', // 'Attendance Report' | 'Payment & Payroll Report'
  periodLabel = '',
  summaryMetrics = [], // [{ label: 'Total Paid', value: '₹50,000' }, ...]
  notes = '',
  csvContent = '',
  filename = 'report.csv',
}) => {
  const t = getTransporter();
  const from = process.env.SMTP_FROM || process.env.SMTP_USER || 'noreply@regenai.com';

  const metricsHtml = summaryMetrics.length > 0 ? `
    <div style="display: grid; grid-template-columns: repeat(2, 1fr); gap: 12px; margin: 24px 0;">
      ${summaryMetrics.map(m => `
        <div style="background: #18181b; border: 1px solid #27272a; border-radius: 10px; padding: 14px 16px;">
          <div style="font-size: 11px; text-transform: uppercase; color: #a1a1aa; font-weight: 600; letter-spacing: 0.5px;">${m.label}</div>
          <div style="font-size: 20px; font-weight: 700; color: #14b8a6; margin-top: 4px;">${m.value}</div>
        </div>
      `).join('')}
    </div>
  ` : '';

  const html = `
    <div style="font-family: 'Segoe UI', Arial, sans-serif; max-width: 640px; margin: 0 auto; background: #09090b; color: #e4e4e7; border-radius: 16px; overflow: hidden; border: 1px solid #27272a;">
      <div style="background: linear-gradient(135deg, #0d9488, #0284c7); padding: 32px 24px; text-align: center;">
        <h1 style="margin: 0; font-size: 26px; font-weight: 800; color: #ffffff; letter-spacing: -0.5px;">${reportType}</h1>
        <p style="margin: 8px 0 0; font-size: 14px; color: rgba(255,255,255,0.9); font-weight: 500;">
          ${companyName} • Period: ${periodLabel}
        </p>
      </div>

      <div style="padding: 28px 24px;">
        <p style="margin: 0 0 16px; font-size: 15px; color: #d4d4d8;">
          Hello,
        </p>
        <p style="margin: 0 0 16px; font-size: 14px; color: #a1a1aa; line-height: 1.5;">
          Please find enclosed the formal <strong>${reportType}</strong> for <strong>${companyName}</strong> covering <strong>${periodLabel}</strong>.
          The complete line-by-line detailed dataset is attached as a CSV file (<strong>${filename}</strong>).
        </p>

        ${notes ? `
          <div style="background: #1c1917; border-left: 3px solid #14b8a6; border-radius: 8px; padding: 12px 16px; margin: 20px 0;">
            <p style="margin: 0; font-size: 12px; color: #14b8a6; font-weight: 700; text-transform: uppercase;">Message from Management</p>
            <p style="margin: 6px 0 0; font-size: 13px; color: #d4d4d8;">${notes}</p>
          </div>
        ` : ''}

        <h3 style="margin: 20px 0 8px; font-size: 14px; color: #ffffff; text-transform: uppercase; letter-spacing: 0.5px;">Executive Summary</h3>
        ${metricsHtml}

        <div style="background: #18181b; border: 1px dashed #3f3f46; border-radius: 10px; padding: 16px; text-align: center; margin-top: 24px;">
          <p style="margin: 0; font-size: 13px; color: #e4e4e7; font-weight: 600;">📎 Attached File: ${filename}</p>
          <p style="margin: 4px 0 0; font-size: 12px; color: #71717a;">Open the attached CSV spreadsheet in Microsoft Excel, Google Sheets, or any analytics software.</p>
        </div>

        <p style="margin: 32px 0 0; font-size: 12px; color: #52525b; text-align: center; border-top: 1px solid #1f2937; pt: 16px;">
          Generated automatically by reGen Attendance & Payroll System on ${new Date().toLocaleString()}.
        </p>
      </div>
    </div>
  `;

  if (!t) {
    console.log(`[MAILER-SIMULATED] Report email to ${to} (${subject}) – Attached: ${filename} (SMTP not configured)`);
    return {
      sent: true,
      simulated: true,
      message: `Report prepared and sent to ${to} (Simulated mode: SMTP credentials not set in server .env)`
    };
  }

  try {
    const attachments = [];
    if (csvContent) {
      attachments.push({
        filename,
        content: csvContent,
        contentType: 'text/csv; charset=utf-8',
      });
    }

    const info = await t.sendMail({
      from: `"${companyName} Payroll & Attendance via reGen" <${from}>`,
      to,
      subject: subject || `${reportType} - ${companyName} (${periodLabel})`,
      html,
      attachments,
    });
    console.log(`[MAILER] Report sent to ${to} – messageId: ${info.messageId}`);
    return { sent: true, messageId: info.messageId, simulated: false };
  } catch (err) {
    console.error(`[MAILER] Failed to send report to ${to}:`, err.message);
    return { sent: false, reason: err.message };
  }
};

const escHtml = (v) => String(v || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/**
 * Send a Help & Support ticket email to the ReGen support team.
 */
export const sendSupportTicketEmail = async ({
  to = 'mukesh@krishub.in',
  ticketId,
  subject,
  category,
  description,
  userInfo = {},
  attachment = null,
}) => {
  const t = getTransporter();
  if (!t) {
    console.warn(`[MAILER] Skipped support email (${ticketId}) – SMTP not configured`);
    return { sent: false, reason: 'SMTP not configured' };
  }

  const from = process.env.SMTP_FROM || process.env.SMTP_USER;
  const html = `
    <div style="font-family: 'Segoe UI', Arial, sans-serif; max-width: 640px; margin: 0 auto; background: #ffffff; color: #1e293b; border: 1px solid #e2e8f0; border-radius: 12px; overflow: hidden;">
      <div style="background: #14532d; padding: 20px 24px; color: #ffffff;">
        <h2 style="margin: 0; font-size: 18px;">ReGen Help &amp; Support Ticket</h2>
        <p style="margin: 4px 0 0; font-size: 13px; color: #bbf7d0;">Ticket ID: ${escHtml(ticketId)} &bull; Category: ${escHtml(category)}</p>
      </div>
      <div style="padding: 20px 24px;">
        <h3 style="margin: 0 0 8px; font-size: 16px; color: #0f172a;">${escHtml(subject)}</h3>
        <p style="margin: 0 0 18px; white-space: pre-wrap; line-height: 1.5; color: #334155;">${escHtml(description)}</p>
        <table style="width: 100%; border-collapse: collapse; font-size: 13px; background: #f8fafc; border-radius: 8px;">
          <tr><td style="padding: 8px 12px; font-weight: 600; color: #475569;">Name</td><td style="padding: 8px 12px;">${escHtml(userInfo.name || 'N/A')}</td></tr>
          <tr><td style="padding: 8px 12px; font-weight: 600; color: #475569;">Employee ID</td><td style="padding: 8px 12px;">${escHtml(userInfo.userId || 'N/A')}</td></tr>
          <tr><td style="padding: 8px 12px; font-weight: 600; color: #475569;">Company</td><td style="padding: 8px 12px;">${escHtml(userInfo.company || 'N/A')}</td></tr>
          <tr><td style="padding: 8px 12px; font-weight: 600; color: #475569;">Role</td><td style="padding: 8px 12px;">${escHtml(userInfo.role || 'N/A')}</td></tr>
          <tr><td style="padding: 8px 12px; font-weight: 600; color: #475569;">Email</td><td style="padding: 8px 12px;">${escHtml(userInfo.email || 'N/A')}</td></tr>
          <tr><td style="padding: 8px 12px; font-weight: 600; color: #475569;">Phone</td><td style="padding: 8px 12px;">${escHtml(userInfo.phone || 'N/A')}</td></tr>
        </table>
      </div>
    </div>
  `;

  try {
    const attachments = [];
    if (attachment && attachment.name && attachment.contentBase64) {
      attachments.push({
        filename: String(attachment.name),
        content: Buffer.from(String(attachment.contentBase64), 'base64'),
        contentType: attachment.mimeType || undefined,
      });
    }
    const info = await t.sendMail({
      from: `"ReGen Support" <${from}>`,
      to,
      replyTo: userInfo.email || undefined,
      subject: `[ReGen Support][${category}] ${subject} (${ticketId})`,
      html,
      attachments,
    });
    return { sent: true, messageId: info.messageId };
  } catch (err) {
    console.error(`[MAILER] Support ticket email failed (${ticketId}):`, err.message);
    return { sent: false, reason: err.message };
  }
};

