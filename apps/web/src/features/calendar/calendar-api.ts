import type {
  CalendarDto,
  CreateEventInput,
  CreateHolidayInput,
  EventSavedDto,
  HolidayDto,
  UpdateEventInput,
} from "@lifeos/shared";
import { api } from "@/lib/api";

export const getCalendar = (from: string, to: string) => api<CalendarDto>(`/calendar?from=${from}&to=${to}`);
export const createEvent = (body: CreateEventInput, idempotencyKey: string) =>
  api<EventSavedDto>("/calendar/events", {
    method: "POST",
    body,
    headers: { "Idempotency-Key": idempotencyKey },
  });
export const updateEvent = (id: string, body: UpdateEventInput) =>
  api<EventSavedDto>(`/calendar/events/${id}`, { method: "PATCH", body });
export const deleteEvent = (id: string) =>
  api<{ id: string }>(`/calendar/events/${id}`, { method: "DELETE" });

export const listHolidays = (year: number) => api<HolidayDto[]>(`/holidays?year=${year}`);
export const createHoliday = (body: CreateHolidayInput) =>
  api<HolidayDto>("/holidays", { method: "POST", body });
export const deleteHoliday = (id: string) => api<{ id: string }>(`/holidays/${id}`, { method: "DELETE" });
export const addBangladeshHolidays = (year: number) =>
  api<{ added: number }>("/holidays/bd-defaults", { method: "POST", body: { year } });
