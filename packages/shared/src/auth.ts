import { z } from "zod";

export const MIN_PASSWORD_LENGTH = 12;

const email = z.string().trim().toLowerCase().email("Enter a valid email address").max(254);
const password = z
  .string()
  .min(MIN_PASSWORD_LENGTH, `Password must be at least ${MIN_PASSWORD_LENGTH} characters`)
  .max(200);

export const setupSchema = z.object({
  email,
  password,
  displayName: z.string().trim().min(1, "Enter a name, or leave it out").max(80).optional(),
});
export type SetupInput = z.infer<typeof setupSchema>;

export const loginSchema = z.object({
  email,
  password: z.string().min(1, "Enter your password").max(200),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, "Enter your current password").max(200),
  newPassword: password,
});
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;

export interface SessionInfo {
  id: string;
  createdAt: string;
  lastSeenAt: string;
  userAgent: string | null;
  current: boolean;
}

export interface AuthUser {
  id: string;
  email: string;
  displayName: string | null;
}

/** Response of GET /auth/session. */
export type AuthSessionState =
  | { authenticated: false; setupRequired: boolean }
  | {
      authenticated: true;
      user: AuthUser;
      csrfToken: string;
      preferences: import("./settings").Preferences;
    };

export const forgotPasswordSchema = z.object({ email });
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;

export const resetPasswordSchema = z.object({
  email,
  code: z.string().trim().regex(/^\d{6}$/, "Enter the 6-digit code from your email"),
  newPassword: password,
});
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
