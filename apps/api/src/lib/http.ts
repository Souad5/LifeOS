import type { NextFunction, Request, RequestHandler, Response } from "express";
import type { ZodTypeAny, z } from "zod";
import { AppError, notFound } from "./errors";

export const asyncHandler =
  (fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>): RequestHandler =>
  (req, res, next) => {
    fn(req, res, next).catch(next);
  };

export function parseWith<S extends ZodTypeAny>(schema: S, input: unknown): z.infer<S> {
  const result = schema.safeParse(input);
  if (result.success) return result.data;
  const fields: Record<string, string> = {};
  for (const issue of result.error.issues) {
    const key = issue.path.join(".") || "_";
    fields[key] ??= issue.message;
  }
  throw new AppError("VALIDATION_ERROR", "Some fields are invalid", fields);
}

export const ok = <T>(res: Response, data: T, status = 200, meta?: Record<string, unknown>) =>
  res.status(status).json(meta ? { data, meta } : { data });

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Route id param; anything that isn't a UUID can't exist, so it is a 404 (never a DB error). */
export function idParam(req: Request, name = "id"): string {
  const v = String(req.params[name] ?? "");
  if (!UUID.test(v)) throw notFound();
  return v;
}
