import type { Preferences, UpdatePreferencesInput } from "@lifeos/shared";
import type { Db } from "../../lib/db";

export async function getPreferences(db: Db, userId: string): Promise<Preferences> {
  const p = await db.userPreferences.upsert({
    where: { userId },
    create: { userId },
    update: {},
  });
  return {
    timezone: p.timezone,
    currency: p.currency as "BDT",
    weekStartsOn: p.weekStartsOn,
    weekendDays: [...(p.weekendDays ?? [5, 6])].sort((a, b) => a - b),
    dateFormat: p.dateFormat as Preferences["dateFormat"],
    timeFormat: p.timeFormat,
    theme: p.theme,
  };
}

export async function updatePreferences(db: Db, userId: string, input: UpdatePreferencesInput) {
  await db.userPreferences.upsert({ where: { userId }, create: { userId, ...input }, update: input });
  return getPreferences(db, userId);
}
