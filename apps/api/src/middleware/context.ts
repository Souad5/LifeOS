import type { Config } from "../config";
import type { Db } from "../lib/db";
import type { Mailer } from "../lib/mailer";

export interface AppContext {
  config: Config;
  db: Db;
  /** Defaults to the configured provider (see lib/mailer.ts). Tests pass a fake. */
  mailer?: Mailer;
}

export interface AuthContext {
  sessionId: string;
  userId: string;
  csrfToken: string;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      requestId: string;
      auth?: AuthContext;
    }
  }
}
