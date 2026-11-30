import type { RenderedEmail } from "./email-templates";

export type AttentionKind = "bill" | "debt" | "task";

export interface AttentionItem {
  /** Identifies this item and its current state, e.g. a bill's next due date. Used to avoid repeat emails. */
  key: string;
  kind: AttentionKind;
  /** The thing itself: a task title, a bill's description, a debt's counterparty. */
  title: string;
  /** Short supporting line, e.g. "1,200.00 BDT · due 2026-12-01". */
  detail: string;
}

const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

const KIND_LABEL: Record<AttentionKind, string> = {
  task: "Overdue task",
  bill: "Bill due",
  debt: "Overdue debt",
};

const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif";

function itemRow(i: AttentionItem, last: boolean): string {
  const border = last ? "" : "border-bottom:1px solid #eeeeee;";
  return `
            <tr><td style="padding:14px 0;${border}">
              <div style="font:500 11px/1 ${FONT};color:#888888;letter-spacing:0.02em">${KIND_LABEL[i.kind]}</div>
              <div style="margin:6px 0 0;font:500 15px/1.4 ${FONT};color:#111111">${escapeHtml(i.title)}</div>
              <div style="margin:2px 0 0;font:400 13px/1.5 ${FONT};color:#666666">${escapeHtml(i.detail)}</div>
            </td></tr>`;
}

/** The attention email: plain layout, one line per item, one button back into the app. */
export function attentionEmail(items: AttentionItem[], appUrl: string): RenderedEmail {
  const n = items.length;
  const headline = n === 1 ? "1 item needs your attention" : `${n} items need your attention`;
  const subject = `Sk-Life: ${headline.charAt(0).toLowerCase()}${headline.slice(1)}`;

  const text = [
    "Sk-Life",
    "",
    headline,
    "",
    ...items.map((i) => `${KIND_LABEL[i.kind]}: ${i.title}\n${i.detail}`),
    "",
    `Open Sk-Life: ${appUrl}`,
    "",
    "You get this email because attention alerts are on for your account.",
  ].join("\n");

  const rows = items.map((i, idx) => itemRow(i, idx === n - 1)).join("");

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <meta name="color-scheme" content="light">
  <title>${escapeHtml(subject)}</title>
</head>
<body style="margin:0;padding:0;background:#f6f6f6">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f6f6f6;padding:40px 16px">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#ffffff;border:1px solid #e5e5e5;border-radius:8px">
        <tr><td style="padding:32px 32px 0">
          <div style="font:600 13px/1 ${FONT};color:#111111;letter-spacing:0.01em">Sk-Life</div>
          <h1 style="margin:24px 0 0;font:600 20px/1.3 ${FONT};color:#111111">${escapeHtml(headline)}</h1>
        </td></tr>

        <tr><td style="padding:12px 32px 0">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top:1px solid #eeeeee">
            ${rows}
          </table>
        </td></tr>

        <tr><td style="padding:12px 32px 32px">
          <a href="${escapeHtml(appUrl)}" style="display:inline-block;background:#111111;color:#ffffff;text-decoration:none;border-radius:6px;padding:11px 18px;font:500 14px/1 ${FONT}">Open Sk-Life</a>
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
