import type { Config } from "../config";
import { logger } from "./logger";

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

export interface Mailer {
  send(message: MailMessage): Promise<void>;
}

/**
 * Picks where mail goes. With RESEND_API_KEY and MAIL_FROM set, mail is sent through Resend.
 * Otherwise, in development only, the message is printed to the terminal so you can try the flow locally.
 * In production without a provider nothing is sent, and the server log says so.
 */
export function createMailer(config: Config): Mailer {
  if (config.RESEND_API_KEY && config.MAIL_FROM) {
    const apiKey = config.RESEND_API_KEY;
    const from = config.MAIL_FROM;
    return {
      async send(m) {
        const res = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
          body: JSON.stringify({ from, to: [m.to], subject: m.subject, text: m.text, html: m.html }),
        });
        if (!res.ok) throw new Error(`Mail provider responded ${res.status}`);
      },
    };
  }
  if (config.isProd) {
    return {
      async send(m) {
        // The subject is logged; the body (which holds the code) never is.
        logger.error({ subject: m.subject }, "Mail not sent: set RESEND_API_KEY and MAIL_FROM");
      },
    };
  }
  return {
    async send(m) {
      if (config.NODE_ENV === "test") return;
      console.info(`\n[dev mail] to ${m.to}\n${m.subject}\n${m.text}\n`);
    },
  };
}
