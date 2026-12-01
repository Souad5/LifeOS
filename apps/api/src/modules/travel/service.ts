import type { VisitedDistrictsDto } from "@lifeos/shared";
import type { Db } from "../../lib/db";

export async function listVisitedDistricts(db: Db, userId: string): Promise<VisitedDistrictsDto> {
  const rows = await db.visitedDistrict.findMany({
    where: { userId },
    orderBy: { visitedAt: "asc" },
    select: { districtCode: true },
  });
  return { codes: rows.map((r) => r.districtCode) };
}

export async function markVisited(db: Db, userId: string, code: string): Promise<void> {
  await db.visitedDistrict.upsert({
    where: { userId_districtCode: { userId, districtCode: code } },
    create: { userId, districtCode: code },
    update: {},
  });
}

export async function unmarkVisited(db: Db, userId: string, code: string): Promise<void> {
  await db.visitedDistrict.deleteMany({ where: { userId, districtCode: code } });
}
