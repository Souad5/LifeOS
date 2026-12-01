import type { RenderedEmail } from "./email-templates";

const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif";

/** Evening reminder that nothing was added today. Same layout as the attention email. */
export function missedLogEmail(appUrl: string): RenderedEmail {
  const subject = "Sk-Life: nothing logged today";
  const headline = "You have not logged anything today";
  const body = "Add today's transactions or tasks, even a quick one, so your records stay complete.";

  const text = [
    "Sk-Life",
    "",
    headline,
    "",
    body,
    "",
    `Open Sk-Life: ${appUrl}`,
    "",
    "You get this email because attention alerts are on for your account.",
  ].join("\n");

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <meta name="color-scheme" content="light">
  <title>${subject}</title>
</head>
<body style="margin:0;padding:0;background:#f6f6f6">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f6f6f6;padding:40px 16px">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#ffffff;border:1px solid #e5e5e5;border-radius:8px">
        <tr><td style="padding:32px 32px 0">
          <div style="font:600 13px/1 ${FONT};color:#111111;letter-spacing:0.01em">Sk-Life</div>
          <h1 style="margin:24px 0 0;font:600 20px/1.3 ${FONT};color:#111111">${headline}</h1>
          <p style="margin:12px 0 0;font:400 14px/1.6 ${FONT};color:#666666">${body}</p>
        </td></tr>
        <tr><td style="padding:24px 32px 32px">
          <a href="${appUrl}" style="display:inline-block;background:#111111;color:#ffffff;text-decoration:none;border-radius:6px;padding:11px 18px;font:500 14px/1 ${FONT}">Open Sk-Life</a>
        </td></tr>
        <tr><td style="padding:16px 32px;border-top:1px solid #eeeeee;font:400 12px/1.6 ${FONT};color:#999999">
          You get this email because attention alerts are on for your account.
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;

  return { subject, text, html };
}
