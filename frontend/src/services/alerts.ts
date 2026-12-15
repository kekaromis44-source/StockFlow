import { apiRequest } from "@/lib/api-client";
import { buildQuery } from "@/lib/query-string";
import type { AlertSummary, Page, Product } from "@/types/api";

export interface AlertListParams {
  page?: number;
  page_size?: number;
  status?: "low_stock" | "out_of_stock" | "";
  category_id?: string;
  q?: string;
  sort_by?: "status" | "quantity" | "name" | "updated_at";
  sort_order?: "asc" | "desc";
}

export const alertsApi = {
  summary: () => apiRequest<AlertSummary>("/alerts/summary"),
  list: (params: AlertListParams = {}) =>
    apiRequest<Page<Product>>(`/alerts${buildQuery(params)}`),
};
