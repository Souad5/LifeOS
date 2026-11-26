import type { CalendarDto, CreateEventInput, EventSavedDto, UpdateEventInput } from "@lifeos/shared";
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
