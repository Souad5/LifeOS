import type { Config } from "../config";
import type { Db } from "../lib/db";

export interface AppContext {
  config: Config;
  db: Db;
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
