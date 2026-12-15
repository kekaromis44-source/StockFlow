import { apiRequest } from "@/lib/api-client";
import { buildQuery } from "@/lib/query-string";
import type { Page, Role, UserSummary, UserUpdatePayload } from "@/types/api";

export interface UserListParams {
  page?: number;
  page_size?: number;
  q?: string;
  role?: Role | "";
  is_active?: boolean | "";
}

export const usersApi = {
  list: (params: UserListParams = {}) =>
    apiRequest<Page<UserSummary>>(`/users${buildQuery(params)}`),
  update: (userId: string, payload: UserUpdatePayload) =>
    apiRequest<UserSummary>(`/users/${userId}`, { method: "PATCH", json: payload }),
};
