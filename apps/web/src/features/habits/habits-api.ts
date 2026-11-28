import type { CreateHabitInput, HabitDto, HabitLogDto, LogHabitInput } from "@lifeos/shared";
import { api } from "@/lib/api";

export const listHabits = () => api<HabitDto[]>("/habits");
export const createHabit = (body: CreateHabitInput, idempotencyKey: string) =>
  api<HabitDto>("/habits", { method: "POST", body, headers: { "Idempotency-Key": idempotencyKey } });
export const deleteHabit = (id: string) => api<{ id: string }>(`/habits/${id}`, { method: "DELETE" });
export const logHabit = (id: string, date: string, body: LogHabitInput) =>
  api<HabitLogDto>(`/habits/${id}/logs/${date}`, { method: "PUT", body });
export const unlogHabit = (id: string, date: string) =>
  api<{ date: string }>(`/habits/${id}/logs/${date}`, { method: "DELETE" });
