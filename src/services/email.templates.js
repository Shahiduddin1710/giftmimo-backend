const DEFAULT_LOGO_URL =
  'https://res.cloudinary.com/pgudrwpe/image/upload/v1796838329/giftmimo/brand/giftmimo-logo.png';

function escapeHtml(input) {
  return String(input ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderEmailLayout({
  preheader,
  heading,
  greeting,
  bodyParagraphs,
  otpCode,
  metadataRows,
  messagePanel,
  messagePanelLabel = 'Message',
  calloutText,
  footerNote,
  logoUrl = DEFAULT_LOGO_URL,
}) {
  const safePreheader = escapeHtml(preheader);
  const safeHeading = escapeHtml(heading);
  const safeGreeting = escapeHtml(greeting);

  const paragraphsHtml = bodyParagraphs
    .map(
      (p) =>
        `<p style="margin: 0 0 14px 0; font-size: 15px; line-height: 23px; color: #242038;">${escapeHtml(p).replace(/\n/g, '<br />')}</p>`
    )
    .join('');

  const otpHtml = otpCode
    ? `
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin: 22px 0;">
        <tr>
          <td align="center" style="background-color: #F5EEFA; border: 1px solid #DDD2FA; border-radius: 14px; padding: 20px 16px;">
            <span style="display: inline-block; font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; font-size: 32px; font-weight: 700; line-height: 40px; letter-spacing: 8px; color: #242038;">
              ${escapeHtml(otpCode)}
            </span>
          </td>
        </tr>
      </table>`
    : '';

  const metadataHtml =
    Array.isArray(metadataRows) && metadataRows.length > 0
      ? `
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin: 18px 0; background-color: #F5EEFA; border: 1px solid #E8E5ED; border-radius: 12px;">
        ${metadataRows
          .map(
            ([label, value], index) => `
        <tr>
          <td style="padding: ${index === 0 ? '14px' : '10px'} 16px ${index === metadataRows.length - 1 ? '14px' : '10px'} 16px; ${index < metadataRows.length - 1 ? 'border-bottom: 1px solid #E8E5ED;' : ''} font-size: 13px; line-height: 20px; color: #6F6C7A; width: 110px; vertical-align: top; font-weight: 600;">
            ${escapeHtml(label)}
          </td>
          <td style="padding: ${index === 0 ? '14px' : '10px'} 16px ${index === metadataRows.length - 1 ? '14px' : '10px'} 8px; ${index < metadataRows.length - 1 ? 'border-bottom: 1px solid #E8E5ED;' : ''} font-size: 14px; line-height: 20px; color: #242038; vertical-align: top; word-break: break-word;">
            ${escapeHtml(value)}
          </td>
        </tr>`
          )
          .join('')}
      </table>`
      : '';

  const messagePanelHtml = messagePanel
    ? `
      <div style="margin: 18px 0; padding: 16px; background-color: #FAF9FC; border: 1px solid #E8E5ED; border-radius: 12px;">
        <p style="margin: 0 0 8px 0; font-size: 12px; font-weight: 600; color: #6F6C7A; text-transform: uppercase; letter-spacing: 0.4px;">${escapeHtml(messagePanelLabel)}</p>
        <p style="margin: 0; font-size: 15px; line-height: 23px; color: #242038; word-break: break-word;">
          ${escapeHtml(messagePanel).replace(/\n/g, '<br />')}
        </p>
      </div>`
    : '';

  const calloutHtml = calloutText
    ? `
      <div style="margin: 18px 0 0 0; padding: 14px 16px; background-color: #FFF8F1; border: 1px solid #E8E5ED; border-radius: 12px;">
        <p style="margin: 0; font-size: 13px; line-height: 20px; color: #242038;">
          ${escapeHtml(calloutText)}
        </p>
      </div>`
    : '';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${safeHeading}</title>
</head>
<body style="margin: 0; padding: 0; background-color: #FAF9FC; font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif; color: #242038;">
  <div style="display: none; max-height: 0; overflow: hidden; opacity: 0; color: transparent;">
    ${safePreheader}
  </div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color: #FAF9FC; padding: 28px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width: 520px; background-color: #FFFFFF; border: 1px solid #E8E5ED; border-radius: 16px; overflow: hidden;">
          <tr>
            <td style="padding: 22px 24px 16px 24px; border-bottom: 1px solid #E8E5ED;">
              <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td style="vertical-align: middle;">
                    <img src="${escapeHtml(logoUrl)}" width="40" height="40" alt="GiftMimo" style="display: block; width: 40px; height: 40px; border-radius: 10px;" />
                  </td>
                  <td style="padding-left: 12px; vertical-align: middle;">
                    <span style="font-size: 18px; font-weight: 700; color: #242038; letter-spacing: -0.2px;">GiftMimo</span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding: 28px 24px;">
              <h1 style="margin: 0 0 12px 0; font-size: 22px; line-height: 28px; font-weight: 700; color: #242038; letter-spacing: -0.3px;">
                ${safeHeading}
              </h1>
              <p style="margin: 0 0 14px 0; font-size: 15px; line-height: 23px; color: #242038;">
                ${safeGreeting}
              </p>
              ${paragraphsHtml}
              ${metadataHtml}
              ${messagePanelHtml}
              ${otpHtml}
              ${calloutHtml}
            </td>
          </tr>
          <tr>
            <td style="padding: 18px 24px; background-color: #FAF9FC; border-top: 1px solid #E8E5ED;">
              <p style="margin: 0 0 4px 0; font-size: 13px; font-weight: 600; line-height: 18px; color: #242038;">
                Team GiftMimo
              </p>
              <p style="margin: 0; font-size: 12px; line-height: 18px; color: #6F6C7A;">
                ${escapeHtml(footerNote || 'Every gift, a memory.')}
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export function buildVerificationEmail({ fullName, otp }) {
  const name = fullName?.trim() || 'there';
  return {
    subject: 'Your GiftMimo verification code',
    html: renderEmailLayout({
      preheader: `Your GiftMimo verification code is ${otp}. Valid for 10 minutes.`,
      heading: 'Verify your email address',
      greeting: `Hi ${name},`,
      bodyParagraphs: [
        'Use the verification code below to complete your GiftMimo registration.',
        'This code is valid for 10 minutes.',
      ],
      otpCode: otp,
      calloutText:
        'For your security, do not share this code with anyone. If you did not request this verification, you can safely ignore this email.',
    }),
    text: [
      'Verify your email address',
      '',
      `Hi ${name},`,
      '',
      'Use the verification code below to complete your GiftMimo registration.',
      '',
      otp,
      '',
      'This code is valid for 10 minutes.',
      '',
      'For your security, do not share this code with anyone.',
      '',
      'If you did not request this verification, you can safely ignore this email.',
      '',
      'Team GiftMimo',
      'Every gift, a memory.',
    ].join('\n'),
  };
}

export function buildWelcomeEmail({ fullName }) {
  const name = fullName?.trim() || 'there';
  return {
    subject: 'Welcome to GiftMimo: Every gift, a memory.',
    html: renderEmailLayout({
      preheader: 'Your private family gift journal is ready.',
      heading: 'Welcome to GiftMimo',
      greeting: `Hi ${name},`,
      bodyParagraphs: [
        'Your private family gift journal is ready.',
        'Whenever you receive a gift at a birthday, naming ceremony, festival, or family gathering, simply snap a photo, optionally note who gifted it, and save the memory in seconds.',
      ],
      calloutText:
        'Your gift photos and notes are private to your account and never shared on public feeds.',
    }),
    text: [
      `Hi ${name},`,
      '',
      'Welcome to GiftMimo: Every gift, a memory.',
      '',
      'Your private family gift journal is ready. Snap a photo of any gift, optionally note who gifted it, and keep the memory close.',
      '',
      'Your gift photos and notes remain private to your account.',
      '',
      'Team GiftMimo',
      'Every gift, a memory.',
    ].join('\n'),
  };
}

export function buildPasswordResetEmail({ fullName, otp }) {
  const name = fullName?.trim() || 'there';
  return {
    subject: 'Your GiftMimo password reset code',
    html: renderEmailLayout({
      preheader: `Your GiftMimo password reset code is ${otp}. Valid for 10 minutes.`,
      heading: 'Reset your password',
      greeting: `Hi ${name},`,
      bodyParagraphs: [
        'Use the 6-digit verification code below to reset your GiftMimo account password.',
        'This code is valid for 10 minutes.',
      ],
      otpCode: otp,
      calloutText:
        'For your security, do not share this code with anyone. If you did not request a password reset, you can safely ignore this email and your account remains safe.',
    }),
    text: [
      'Reset your password',
      '',
      `Hi ${name},`,
      '',
      'Use the 6-digit verification code below to reset your GiftMimo account password.',
      '',
      otp,
      '',
      'This code is valid for 10 minutes.',
      '',
      'For your security, do not share this code with anyone.',
      '',
      'If you did not request a password reset, you can safely ignore this email and your account remains safe.',
      '',
      'Team GiftMimo',
      'Every gift, a memory.',
    ].join('\n'),
  };
}

export function buildPasswordChangedEmail({ fullName, changedAt = new Date() }) {
  const name = fullName?.trim() || 'there';
  const timeString = changedAt.toUTCString();
  return {
    subject: 'Your GiftMimo password was changed',
    html: renderEmailLayout({
      preheader: 'Security confirmation: your GiftMimo password was updated.',
      heading: 'Password updated',
      greeting: `Hi ${name},`,
      bodyParagraphs: [
        'This is a confirmation that the password for your GiftMimo account was changed.',
        `Time of change: ${timeString}.`,
        'For your security, any previous sessions on other devices have been signed out.',
      ],
      calloutText:
        'If you did not make this change, reset your password immediately from the GiftMimo login screen.',
    }),
    text: [
      `Hi ${name},`,
      '',
      'This is a confirmation that your GiftMimo account password was changed.',
      `Time of change: ${timeString}`,
      'For your security, previous sessions on other devices have been signed out.',
      '',
      'If you did not make this change, reset your password immediately from the GiftMimo login screen.',
      '',
      'Team GiftMimo',
      'Every gift, a memory.',
    ].join('\n'),
  };
}

export function buildSecurityNotificationEmail({
  fullName,
  headline,
  summary,
  actionHint,
  occurredAt = new Date(),
}) {
  const name = fullName?.trim() || 'there';
  const timeString = occurredAt.toUTCString();
  return {
    subject: `GiftMimo security notice: ${headline}`,
    html: renderEmailLayout({
      preheader: summary,
      heading: headline,
      greeting: `Hi ${name},`,
      bodyParagraphs: [summary, `Recorded at: ${timeString}.`],
      calloutText: actionHint,
    }),
    text: [
      `Hi ${name},`,
      '',
      `Security notice: ${headline}`,
      summary,
      `Recorded at: ${timeString}`,
      '',
      actionHint,
      '',
      'Team GiftMimo',
      'Every gift, a memory.',
    ].join('\n'),
  };
}

export function buildContactEmail({ name, email, subject, message }) {
  return {
    subject: `GiftMimo website | ${subject}`,
    html: renderEmailLayout({
      preheader: `New ${subject} inquiry from ${name}`,
      heading: 'New website contact inquiry',
      greeting: 'Hello GiftMimo Support,',
      bodyParagraphs: [
        'A visitor submitted a message through the official GiftMimo website contact form.',
      ],
      metadataRows: [
        ['Name', name],
        ['Email', email],
        ['Subject', subject],
      ],
      messagePanel: message,
      calloutText: `Use Reply in your email client to respond directly to ${name} (${email}).`,
      footerNote: 'Sent via the GiftMimo website contact form.',
    }),
    text: [
      'New GiftMimo website contact inquiry',
      '',
      `Name: ${name}`,
      `Email: ${email}`,
      `Subject: ${subject}`,
      '',
      'Message:',
      message,
      '',
      `Reply to this email to respond directly to ${name} (${email}).`,
    ].join('\n'),
  };
}

export function buildAccountDeletionRequestEmail({
  name,
  email,
  reason = '',
  requestedAt = new Date(),
}) {
  const trimmedReason = String(reason ?? '').trim();
  const submittedAt = requestedAt.toUTCString();

  return {
    subject: 'GiftMimo website | Account and data deletion request',
    html: renderEmailLayout({
      preheader: `Account deletion request from ${name} (${email})`,
      heading: 'Account and data deletion request',
      greeting: 'Hello GiftMimo Support,',
      bodyParagraphs: [
        'A user submitted an account and data deletion request through the official GiftMimo website (/delete).',
        'Verify account ownership with the registered email address below before permanently deleting any account records.',
      ],
      metadataRows: [
        ['Full name', name],
        ['Registered email', email],
        ['Confirmation', 'Confirmed permanent deletion request'],
        ['Submitted at', submittedAt],
      ],
      ...(trimmedReason
        ? {
            messagePanel: trimmedReason,
            messagePanelLabel: 'Reason for deletion (optional)',
          }
        : {}),
      calloutText: `Reply directly to ${name} (${email}) to verify account ownership before permanently deleting any account.`,
      footerNote: 'Sent via the GiftMimo website Account and Data Deletion page (/delete).',
    }),
    text: [
      'GiftMimo Account and Data Deletion Request',
      '',
      `Full name: ${name}`,
      `Registered email: ${email}`,
      'Confirmation: Confirmed permanent deletion request',
      `Submitted at: ${submittedAt}`,
      ...(trimmedReason ? ['', 'Reason for deletion (optional):', trimmedReason] : []),
      '',
      `Reply to ${name} (${email}) to verify account ownership before permanently deleting any account.`,
    ].join('\n'),
  };
}
