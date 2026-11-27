import { bdFixedHolidays, type CreateHolidayInput, type HolidayDto } from "@lifeos/shared";
import type { Holiday } from "@prisma/client";
import type { Db } from "../../lib/db";
import { isUniqueViolation } from "../../lib/create";
import { AppError, notFound } from "../../lib/errors";

const day = (d: Date) => d.toISOString().slice(0, 10);
const asDate = (s: string) => new Date(`${s}T00:00:00.000Z`);
const validDate = (s: string) => !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) && day(asDate(s)) === s;

export const toHolidayDto = (h: Holiday): HolidayDto => ({ id: h.id, date: day(h.date), name: h.name });

export async function holidaysBetween(db: Db, userId: string, from: string, to: string) {
  const rows = await db.holiday.findMany({
    where: { userId, date: { gte: asDate(from), lte: asDate(to) } },
    orderBy: { date: "asc" },
  });
  return rows.map(toHolidayDto);
}

export const listHolidays = (db: Db, userId: string, year: number) =>
  holidaysBetween(db, userId, `${year}-01-01`, `${year}-12-31`);

export async function createHoliday(db: Db, userId: string, input: CreateHolidayInput) {
  if (!validDate(input.date))
    throw new AppError("VALIDATION_ERROR", "Some fields are invalid", { date: "Use a real date" });
  try {
    return toHolidayDto(
      await db.holiday.create({ data: { userId, date: asDate(input.date), name: input.name } }),
    );
  } catch (e) {
    if (isUniqueViolation(e))
      throw new AppError("VALIDATION_ERROR", "Some fields are invalid", {
        date: "There is already a holiday on that date",
      });
    throw e;
  }
}

export async function deleteHoliday(db: Db, userId: string, id: string) {
  const res = await db.holiday.deleteMany({ where: { id, userId } });
  if (res.count === 0) throw notFound("Holiday");
}

/** Adds the fixed-date Bangladesh holidays for a year, never overwriting a date you already have. */
export async function addBangladeshDefaults(db: Db, userId: string, year: number) {
  const res = await db.holiday.createMany({
    data: bdFixedHolidays(year).map((h) => ({ userId, date: asDate(h.date), name: h.name })),
    skipDuplicates: true,
  });
  return { added: res.count };
}
