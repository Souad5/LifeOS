import pino from "pino";

/**
 * Logging policy: never log request/response bodies, cookies, tokens or
 * user content (journal, finance). Only metadata: method, route, status, ids.
 * `redact` is a second line of defence if someone logs an object by mistake.
 */
export const logger = pino({
  level: process.env.NODE_ENV === "test" ? "silent" : (process.env.LOG_LEVEL ?? "info"),
  redact: {
    paths: [
      "*.password",
      "*.currentPassword",
      "*.newPassword",
      "*.passwordHash",
      "*.token",
      "*.csrfToken",
      "*.body",
      "headers.cookie",
      "headers.authorization",
      "req.headers.cookie",
      "req.headers.authorization",
    ],
    censor: "[redacted]",
  },
});
