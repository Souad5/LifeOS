import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().default(4000),
  DATABASE_URL: z.string().url(),
  SESSION_SECRET: z.string().min(32, "SESSION_SECRET must be at least 32 characters"),
  WEB_ORIGIN: z.string().url().default("http://localhost:5173"),
  SESSION_TTL_DAYS: z.coerce.number().int().positive().default(30),
  /** Sends password-reset codes via Resend (https://resend.com). Without both, codes are only printed in development. */
  RESEND_API_KEY: z.string().min(1).optional(),
  MAIL_FROM: z.string().min(3).optional(),
  /** Bearer token that lets the scheduled attention-email job run. Without it the job is switched off. */
  CRON_SECRET: z.string().min(16).optional(),
});

export type Config = z.infer<typeof envSchema> & { isProd: boolean };

/**
 * On Vercel the site and the API share one address, so the API can work out the allowed origin itself:
 * the production address for production, the deployment's own address for previews.
 * An explicit WEB_ORIGIN (e.g. a custom domain) always wins.
 */
function vercelOrigin(env: NodeJS.ProcessEnv): string | undefined {
  if (env.VERCEL_ENV === "production" && env.VERCEL_PROJECT_PRODUCTION_URL)
    return `https://${env.VERCEL_PROJECT_PRODUCTION_URL}`;
  if (env.VERCEL_URL) return `https://${env.VERCEL_URL}`;
  return undefined;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = envSchema.safeParse({ ...env, WEB_ORIGIN: env.WEB_ORIGIN || vercelOrigin(env) });
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    throw new Error(`Invalid environment configuration: ${issues}`);
  }
  return { ...parsed.data, isProd: parsed.data.NODE_ENV === "production" };
}
