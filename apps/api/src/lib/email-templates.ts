export interface RenderedEmail {
  subject: string;
  text: string;
  html: string;
}

/** The password-reset email: a clear code, how long it lasts, and what to do if it wasn't you. */
export function passwordResetEmail(code: string, expiresMinutes: number, resetUrl: string): RenderedEmail {
  const html = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Reset your Sk-Life password</title></head>
<body style="margin:0;padding:0;background:#f4f4f5">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f4f5;padding:32px 16px">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#ffffff;border-radius:16px;border:1px solid #e4e4e7">
        <tr><td style="padding:28px 28px 0;font:600 16px/1 -apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#18181b;letter-spacing:-0.01em">Sk-Life</td></tr>
        <tr><td style="padding:20px 28px 0;font:600 22px/1.3 -apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#18181b">Reset your password</td></tr>
        <tr><td style="padding:8px 28px 0;font:400 15px/1.6 -apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#52525b">
          Use this code to choose a new password. It expires in ${expiresMinutes} minutes.
        </td></tr>
        <tr><td style="padding:24px 28px 0">
          <div style="background:#f4f4f5;border-radius:12px;padding:18px 16px;text-align:center;font:600 32px/1 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;letter-spacing:0.3em;color:#18181b;user-select:all;-webkit-user-select:all">${code}</div>
          <p style="margin:8px 0 0;text-align:center;font:400 12px/1.4 -apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#71717a">Tap and hold the code to copy it.</p>
        </td></tr>
        <tr><td align="center" style="padding:24px 28px 0">
          <a href="${resetUrl}" style="display:inline-block;background:#18181b;color:#ffffff;text-decoration:none;border-radius:10px;padding:12px 22px;font:600 15px/1 -apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif">Enter code and set new password</a>
        </td></tr>
        <tr><td style="padding:16px 28px 0;font:400 13px/1.6 -apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#71717a">
          Don't share this code with anyone.
        </td></tr>
        <tr><td style="padding:24px 28px 28px;border-top:1px solid #f4f4f5;font:400 12px/1.6 -apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#a1a1aa">
          Didn't ask for this? You can ignore this email. Your password won't change.
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;

  const text = [
    "Reset your Sk-Life password",
    "",
    `Your code is ${code}. It expires in ${expiresMinutes} minutes.`,
    "",
    `Reset page: ${resetUrl}`,
    "",
    "Don't share this code with anyone.",
    "",
    "Didn't ask for this? You can ignore this email. Your password won't change.",
  ].join("\n");

  return { subject: "Your Sk-Life password reset code", text, html };
}
