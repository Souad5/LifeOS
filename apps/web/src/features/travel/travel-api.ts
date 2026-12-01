import type { VisitedDistrictsDto } from "@lifeos/shared";
import { api } from "@/lib/api";

export const listVisitedDistricts = () => api<VisitedDistrictsDto>("/travel/districts");
export const markDistrictVisited = (code: string) =>
  api<VisitedDistrictsDto>(`/travel/districts/${code}`, { method: "PUT" });
export const unmarkDistrictVisited = (code: string) =>
  api<VisitedDistrictsDto>(`/travel/districts/${code}`, { method: "DELETE" });
