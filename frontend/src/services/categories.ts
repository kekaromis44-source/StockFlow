import { apiRequest } from "@/lib/api-client";
import { buildQuery } from "@/lib/query-string";
import type {
  Category,
  CategoryCreatePayload,
  CategoryUpdatePayload,
  Page,
} from "@/types/api";

export interface CategoryListParams {
  page?: number;
  page_size?: number;
  q?: string;
  sort_by?: "name" | "product_count" | "total_stock_value" | "created_at";
  sort_order?: "asc" | "desc";
}

export const categoriesApi = {
  list: (params: CategoryListParams = {}) =>
    apiRequest<Page<Category>>(`/categories${buildQuery(params)}`),
  get: (categoryId: string) => apiRequest<Category>(`/categories/${categoryId}`),
  create: (payload: CategoryCreatePayload) =>
    apiRequest<Category>("/categories", { method: "POST", json: payload }),
  update: (categoryId: string, payload: CategoryUpdatePayload) =>
    apiRequest<Category>(`/categories/${categoryId}`, {
      method: "PATCH",
      json: payload,
    }),
  remove: (categoryId: string) =>
    apiRequest<void>(`/categories/${categoryId}`, { method: "DELETE" }),
};
