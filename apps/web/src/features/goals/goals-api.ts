import type { CreateGoalInput, GoalDto, MilestoneDto, UpdateGoalInput } from "@lifeos/shared";
import { api } from "@/lib/api";

export interface GoalPage {
  items: GoalDto[];
  nextCursor: string | null;
}

export const listGoals = (status?: string) =>
  api<GoalPage>(`/goals?limit=100${status && status !== "all" ? `&status=${status}` : ""}`);
export const createGoal = (body: CreateGoalInput, idempotencyKey: string) =>
  api<GoalDto>("/goals", { method: "POST", body, headers: { "Idempotency-Key": idempotencyKey } });
export const updateGoal = (id: string, body: UpdateGoalInput) =>
  api<GoalDto>(`/goals/${id}`, { method: "PATCH", body });
export const deleteGoal = (id: string) => api<{ id: string }>(`/goals/${id}`, { method: "DELETE" });
export const restoreGoal = (id: string) => api<GoalDto>(`/goals/${id}/restore`, { method: "POST" });
export const addMilestone = (goalId: string, body: { title: string; dueDate?: string | null }) =>
  api<MilestoneDto>(`/goals/${goalId}/milestones`, { method: "POST", body });
export const updateMilestone = (
  goalId: string,
  id: string,
  body: { status?: "open" | "completed"; title?: string },
) => api<MilestoneDto>(`/goals/${goalId}/milestones/${id}`, { method: "PATCH", body });
export const deleteMilestone = (goalId: string, id: string) =>
  api<{ id: string }>(`/goals/${goalId}/milestones/${id}`, { method: "DELETE" });
