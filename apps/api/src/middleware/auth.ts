import { timingSafeEqual } from "node:crypto";
import type { NextFunction, Request, RequestHandler, Response } from "express";
import { CSRF_HEADER } from "@lifeos/shared";
import { AppError, unauthenticated } from "../lib/errors";
import { SESSION_COOKIE, findActiveSession } from "../modules/auth/sessions";
import type { AppContext } from "./context";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);
const PRE_SESSION_PATHS = new Set(["/auth/login", "/auth/setup", "/auth/password/forgot", "/auth/password/reset"]);
const LAST_SEEN_THROTTLE_MS = 5 * 60_000;

/** Resolves the session cookie (if any) onto req.auth. Never rejects by itself. */
export const loadSession =
  (ctx: AppContext): RequestHandler =>
  async (req, _res, next) => {
    try {
      const token = req.cookies?.[SESSION_COOKIE];
      if (typeof token === "string" && token) {
        const session = await findActiveSession(ctx.db, token);
        if (session) {
          req.auth = {
            sessionId: session.id,
            userId: session.userId,
            csrfToken: session.csrfToken,
          };
          if (Date.now() - session.lastSeenAt.getTime() > LAST_SEEN_THROTTLE_MS) {
            await ctx.db.session.update({
              where: { id: session.id },
              data: { lastSeenAt: new Date() },
            });
          }
        }
      }
      next();
    } catch (err) {
      next(err);
    }
  };

const safeEqual = (a: string, b: string) => {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  return ba.length === bb.length && timingSafeEqual(ba, bb);
};

/**
 * CSRF defence for cookie-authenticated mutations:
 *  1. If an Origin header is present it must equal the configured web origin.
 *  2. If a session exists, the per-session token must be sent in X-CSRF-Token.
 */
export const csrfProtection =
  (ctx: AppContext): RequestHandler =>
  (req: Request, _res: Response, next: NextFunction) => {
    if (SAFE_METHODS.has(req.method)) return next();
    const origin = req.get("origin");
    if (origin && origin !== ctx.config.WEB_ORIGIN) {
      return next(new AppError("CSRF_FAILED", "Request origin not allowed"));
    }
    // Sign-in and password pages run before a new session exists. A leftover cookie from an old session
    // (for example after a sign-out that never reached the server) must not block them.
    if (req.auth && !PRE_SESSION_PATHS.has(req.path)) {
      const sent = req.get(CSRF_HEADER);
      if (!sent || !safeEqual(sent, req.auth.csrfToken)) {
        return next(new AppError("CSRF_FAILED", "Missing or invalid CSRF token"));
      }
    }
    next();
  };

export const requireAuth: RequestHandler = (req, _res, next) => {
  if (!req.auth) return next(unauthenticated());
  next();
};
