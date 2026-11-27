import { z } from "zod";

export const TIME_ZONES_VALIDATOR = (tz: string): boolean => {
  try {
    new Intl.DateTimeFormat("en", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
};

export const DATE_FORMATS = ["dd MMM yyyy", "dd/MM/yyyy", "MM/dd/yyyy", "yyyy-MM-dd"] as const;

export const preferencesSchema = z.object({
  timezone: z.string().refine(TIME_ZONES_VALIDATOR, "Unknown IANA time zone"),
  currency: z.literal("BDT"), // MVP is single-currency; widen when multi-currency ships.
  weekStartsOn: z.number().int().min(0).max(6),
  /** Days off every week, 0 = Sunday … 6 = Saturday. Bangladesh default: Friday and Saturday. */
  weekendDays: z
    .array(z.number().int().min(0).max(6))
    .max(7)
    .refine((d) => new Set(d).size === d.length, "Each day can be chosen once"),
  dateFormat: z.enum(DATE_FORMATS),
  timeFormat: z.enum(["H12", "H24"]),
  theme: z.enum(["LIGHT", "DARK", "SYSTEM"]),
});
export type Preferences = z.infer<typeof preferencesSchema>;

export const updatePreferencesSchema = preferencesSchema
  .partial()
  .refine((v) => Object.keys(v).length > 0, "Provide at least one setting");
export type UpdatePreferencesInput = z.infer<typeof updatePreferencesSchema>;

export const updateProfileSchema = z.object({
  displayName: z.string().trim().min(1).max(80).nullable(),
});
