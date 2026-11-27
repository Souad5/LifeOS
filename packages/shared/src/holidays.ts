import { z } from "zod";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD");

export const createHolidaySchema = z.object({
  date: isoDate,
  name: z.string().trim().min(1, "Required").max(100),
});
export type CreateHolidayInput = z.infer<typeof createHolidaySchema>;

export const listHolidaysQuerySchema = z.object({
  year: z.coerce.number().int().min(2000).max(2100),
});
export const seedHolidaysSchema = z.object({ year: z.number().int().min(2000).max(2100) });

export interface HolidayDto {
  id: string;
  date: string;
  name: string;
}

/**
 * Bangladesh public holidays that fall on the same date every year. Eid, Shab-e-Qadr, Ashura, Buddha Purnima,
 * Janmashtami and Durga Puja follow the moon or lunar calendar and are announced each year in the government
 * gazette, so they are added by hand rather than guessed here.
 */
export const BD_FIXED_HOLIDAYS: { month: number; day: number; name: string }[] = [
  { month: 2, day: 21, name: "Shaheed Day and International Mother Language Day" },
  { month: 3, day: 26, name: "Independence Day" },
  { month: 4, day: 14, name: "Pohela Boishakh (Bengali New Year)" },
  { month: 5, day: 1, name: "May Day" },
  { month: 8, day: 5, name: "July Mass Uprising Day" },
  { month: 12, day: 16, name: "Victory Day" },
  { month: 12, day: 25, name: "Christmas Day" },
];

export const bdFixedHolidays = (year: number): { date: string; name: string }[] =>
  BD_FIXED_HOLIDAYS.map((h) => ({
    date: `${year}-${String(h.month).padStart(2, "0")}-${String(h.day).padStart(2, "0")}`,
    name: h.name,
  }));
