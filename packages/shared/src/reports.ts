import { z } from "zod";

export const reportsQuerySchema = z.object({
  months: z.coerce.number().int().min(1).max(12).default(6),
});

export interface ReportMonthDto {
  month: string;
  incomeMinor: number;
  expensesMinor: number;
  netMinor: number;
  /** net ÷ income, or null when there was no income that month. */
  savingsRate: number | null;
}
export interface ReportsDto {
  currency: "BDT";
  /** Oldest first, ending with the current month. */
  months: ReportMonthDto[];
  /** Expenses (after refunds) over all the months shown, biggest first. */
  topCategories: { categoryId: string | null; name: string; amountMinor: number }[];
  tasks: {
    /** Last 8 weeks, oldest first, each starting on the user's first day of the week. */
    completedByWeek: { weekStart: string; completed: number }[];
    totalCompleted: number;
    overdueNow: number;
  };
  habits: {
    id: string;
    title: string;
    /** completed ÷ scheduled over the last 30 days; null when nothing was scheduled. */
    adherence: number | null;
    currentStreak: number;
    bestStreak: number;
  }[];
}
