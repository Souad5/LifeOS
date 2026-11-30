import { Router, type Response } from "express";
import rateLimit from "express-rate-limit";
import {
  changePasswordSchema,
  forgotPasswordSchema,
  loginSchema,
  resetPasswordSchema,
  setupSchema,
  type ApiErrorBody,
  type AuthSessionState,
} from "@lifeos/shared";
import { asyncHandler, ok, parseWith } from "../../lib/http";
import { notFound } from "../../lib/errors";
import { logger } from "../../lib/logger";
import { createMailer } from "../../lib/mailer";
import { requireAuth } from "../../middleware/auth";
import type { AppContext } from "../../middleware/context";
import { getPreferences } from "../settings/service";
import * as svc from "./service";
import { SESSION_COOKIE, createSession } from "./sessions";

export interface AuthRouteOptions {
  loginRateLimit: { windowMs: number; max: number };
}

export function authRoutes(ctx: AppContext, opts: AuthRouteOptions) {
  const router = Router();
  const mailer = ctx.mailer ?? createMailer(ctx.config);

  const limiter = rateLimit({
    windowMs: opts.loginRateLimit.windowMs,
    limit: opts.loginRateLimit.max,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (req, res) => {
      const body: ApiErrorBody = {
        error: {
          code: "RATE_LIMITED",
          message: "Too many attempts. Please wait and try again.",
          requestId: req.requestId,
        },
      };
      res.status(429).json(body);
    },
  });

  const setCookie = (res: Response, token: string, expiresAt: Date) =>
    res.cookie(SESSION_COOKIE, token, {
      httpOnly: true,
      secure: ctx.config.isProd,
      sameSite: "lax",
      path: "/",
      expires: expiresAt,
    });

  const clearCookie = (res: Response) =>
    res.clearCookie(SESSION_COOKIE, {
      httpOnly: true,
      secure: ctx.config.isProd,
      sameSite: "lax",
      path: "/",
    });

  router.get(
    "/session",
    asyncHandler(async (req, res) => {
      if (!req.auth) {
        const state: AuthSessionState = {
          authenticated: false,
          setupRequired: await svc.isSetupRequired(ctx.db),
        };
        return ok(res, state);
      }
      const user = await ctx.db.user.findUnique({ where: { id: req.auth.userId } });
      if (!user) throw notFound("User");
      const state: AuthSessionState = {
        authenticated: true,
        user: svc.toAuthUser(user),
        csrfToken: req.auth.csrfToken,
        preferences: await getPreferences(ctx.db, user.id),
      };
      ok(res, state);
    }),
  );

  router.post(
    "/setup",
    limiter,
    asyncHandler(async (req, res) => {
      const input = parseWith(setupSchema, req.body);
      const user = await svc.setupOwner(ctx.db, input);
      const { token, expiresAt } = await createSession(ctx.db, {
        userId: user.id,
        ttlDays: ctx.config.SESSION_TTL_DAYS,
        userAgent: req.get("user-agent"),
      });
      setCookie(res, token, expiresAt);
      ok(res, svc.toAuthUser(user), 201);
    }),
  );

  router.post(
    "/login",
    limiter,
    asyncHandler(async (req, res) => {
      const input = parseWith(loginSchema, req.body);
      const user = await svc.verifyLogin(ctx.db, input);
      // New session id on every login (session fixation defence).
      const { token, expiresAt } = await createSession(ctx.db, {
        userId: user.id,
        ttlDays: ctx.config.SESSION_TTL_DAYS,
        userAgent: req.get("user-agent"),
      });
      setCookie(res, token, expiresAt);
      ok(res, svc.toAuthUser(user));
    }),
  );

  router.post(
    "/logout",
    asyncHandler(async (req, res) => {
      if (req.auth) {
        await ctx.db.session.update({
          where: { id: req.auth.sessionId },
          data: { revokedAt: new Date() },
        });
      }
      clearCookie(res);
      ok(res, { loggedOut: true });
    }),
  );

  router.post(
    "/password",
    requireAuth,
    limiter,
    asyncHandler(async (req, res) => {
      const input = parseWith(changePasswordSchema, req.body);
      const { token, expiresAt } = await svc.changePassword(
        ctx.db,
        {
          userId: req.auth!.userId,
          currentSessionId: req.auth!.sessionId,
          ttlDays: ctx.config.SESSION_TTL_DAYS,
          userAgent: req.get("user-agent"),
        },
        input,
      );
      setCookie(res, token, expiresAt);
      ok(res, { changed: true });
    }),
  );

  // Always the same answer, so the form can't be used to find out which emails have accounts.
  router.post(
    "/password/forgot",
    limiter,
    asyncHandler(async (req, res) => {
      const { email } = parseWith(forgotPasswordSchema, req.body);
      try {
        await svc.requestPasswordReset(ctx.db, mailer, ctx.config.SESSION_SECRET, ctx.config.WEB_ORIGIN, email);
      } catch (err) {
        logger.error({ err: (err as Error).message }, "Password reset email failed");
      }
      ok(res, { sent: true });
    }),
  );

  router.post(
    "/password/reset",
    limiter,
    asyncHandler(async (req, res) => {
      const input = parseWith(resetPasswordSchema, req.body);
      await svc.resetPassword(ctx.db, ctx.config.SESSION_SECRET, input);
      ok(res, { reset: true });
    }),
  );

  router.get(
    "/sessions",
    requireAuth,
    asyncHandler(async (req, res) => {
      ok(res, await svc.listSessions(ctx.db, req.auth!.userId, req.auth!.sessionId));
    }),
  );

  router.delete(
    "/sessions/:id",
    requireAuth,
    asyncHandler(async (req, res) => {
      const id = String(req.params.id);
      if (!/^[0-9a-f-]{36}$/i.test(id)) throw notFound("Session");
      await svc.revokeSession(ctx.db, req.auth!.userId, id);
      if (id === req.auth!.sessionId) clearCookie(res);
      ok(res, { revoked: true });
    }),
  );

  return router;
}
