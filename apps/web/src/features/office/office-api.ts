import type { OfficeMonthDto, OfficeStatus, OfficeYearDto } from "@lifeos/shared";
import { api } from "@/lib/api";

export const officeKey = (month: string) => ["office", month] as const;

export const getOfficeMonth = (month: string) =>
  api<OfficeMonthDto>(`/office?month=${encodeURIComponent(month)}`);

export const setOfficeDay = (date: string, status: OfficeStatus | null) =>
  api<{ date: string; status: OfficeStatus | null }>("/office/days", { method: "PUT", body: { date, status } });

export const setOfficeTarget = (perWeek: number) =>
  api<{ perWeek: number }>("/office/target", { method: "PUT", body: { perWeek } });

export const getOfficeYear = (year: number) => api<OfficeYearDto>(`/office/year?year=${year}`);
export const officeYearKey = (year: number) => ["office", "year", year] as const;
