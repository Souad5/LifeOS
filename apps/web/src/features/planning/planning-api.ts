import type {
  CategoryDto,
  CreateTaskInput,
  ProjectDto,
  TaskDto,
  TaskScope,
  UpdateTaskInput,
} from "@lifeos/shared";
import { api } from "@/lib/api";

export interface Page<T> {
  items: T[];
  nextCursor: string | null;
}

export interface TaskFilters {
  status?: string;
  priority?: string;
  projectId?: string;
  overdue?: boolean;
  groupRepeats?: boolean;
  dueFrom?: string;
  dueTo?: string;
  q?: string;
  sort?: string;
  cursor?: string;
}

const qs = (params: Record<string, string | number | boolean | undefined>) => {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== "") sp.set(k, String(v));
  const s = sp.toString();
  return s ? `?${s}` : "";
};

export const listTasks = (f: TaskFilters = {}) => api<Page<TaskDto>>(`/tasks${qs({ ...f, limit: 100 })}`);
export const createTask = (body: CreateTaskInput, idempotencyKey: string) =>
  api<TaskDto>("/tasks", { method: "POST", body, headers: { "Idempotency-Key": idempotencyKey } });
export const updateTask = (id: string, body: UpdateTaskInput, scope?: TaskScope) =>
  api<TaskDto>(`/tasks/${id}${qs({ scope })}`, { method: "PATCH", body });
export const transitionTask = (id: string, action: "complete" | "reopen" | "cancel") =>
  api<TaskDto>(`/tasks/${id}/${action}`, { method: "POST" });
export const deleteTask = (id: string, scope?: TaskScope) =>
  api<{ id: string }>(`/tasks/${id}${qs({ scope })}`, { method: "DELETE" });
export const restoreTask = (id: string) => api<TaskDto>(`/tasks/${id}/restore`, { method: "POST" });

export const listProjects = () => api<Page<ProjectDto>>(`/projects${qs({ limit: 100 })}`);
export const createProject = (body: { name: string; description?: string | null }, idempotencyKey: string) =>
  api<ProjectDto>("/projects", { method: "POST", body, headers: { "Idempotency-Key": idempotencyKey } });
export const deleteProject = (id: string) => api<{ id: string }>(`/projects/${id}`, { method: "DELETE" });
export const restoreProject = (id: string) => api<ProjectDto>(`/projects/${id}/restore`, { method: "POST" });

export const listCategories = () => api<Page<CategoryDto>>(`/categories${qs({ limit: 100 })}`);
