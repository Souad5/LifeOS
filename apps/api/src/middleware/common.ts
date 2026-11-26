import { randomUUID } from "node:crypto";
import type { ErrorRequestHandler, RequestHandler } from "express";
import type { ApiErrorBody } from "@lifeos/shared";
import { AppError } from "../lib/errors";
import { logger } from "../lib/logger";

export const requestId: RequestHandler = (req, res, next) => {
  req.requestId = randomUUID();
  res.setHeader("X-Request-Id", req.requestId);
  next();
};

/** Logs metadata only. Never bodies, query strings, cookies or headers. */
export const accessLog: RequestHandler = (req, res, next) => {
  const start = process.hrtime.bigint();
  res.on("finish", () => {
    logger.info({
      requestId: req.requestId,
      method: req.method,
      route: req.route?.path ? `${req.baseUrl}${req.route.path}` : req.baseUrl || "unmatched",
      status: res.statusCode,
      ms: Number(process.hrtime.bigint() - start) / 1e6,
      userId: req.auth?.userId,
    });
  });
  next();
};

export const notFoundHandler: RequestHandler = (req, _res, next) => {
  next(new AppError("NOT_FOUND", "Route not found"));
};

export const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
  let appErr: AppError;
  if (err instanceof AppError) {
    appErr = err;
  } else if (err?.type === "entity.parse.failed") {
    appErr = new AppError("VALIDATION_ERROR", "Request body is not valid JSON");
  } else if (err?.type === "entity.too.large") {
    appErr = new AppError("VALIDATION_ERROR", "Request body is too large");
  } else {
    logger.error({ requestId: req.requestId, errName: err?.name, errCode: err?.code }, "unhandled");
    appErr = new AppError("INTERNAL_ERROR", "Something went wrong. Please try again.");
  }
  const body: ApiErrorBody = {
    error: {
      code: appErr.code,
      message: appErr.message,
      ...(appErr.fields ? { fields: appErr.fields } : {}),
      requestId: req.requestId,
    },
  };
  res.status(appErr.status).json(body);
};
