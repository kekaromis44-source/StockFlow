import { apiRequest } from "@/lib/api-client";
import { buildQuery } from "@/lib/query-string";
import type { DashboardResponse } from "@/types/api";

export const dashboardApi = {
  get: (days = 30) =>
    apiRequest<DashboardResponse>(`/dashboard${buildQuery({ days })}`),
};
