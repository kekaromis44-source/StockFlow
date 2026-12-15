import { apiRequest } from "@/lib/api-client";
import { buildQuery } from "@/lib/query-string";
import type {
  MovementType,
  Page,
  StockMovement,
  StockMovementCreatePayload,
} from "@/types/api";

export interface MovementListParams {
  page?: number;
  page_size?: number;
  product_id?: string;
  movement_type?: MovementType | "";
  category_id?: string;
  supplier_id?: string;
  created_by_id?: string;
  date_from?: string;
  date_to?: string;
  q?: string;
  sort_order?: "asc" | "desc";
}

export const movementsApi = {
  list: (params: MovementListParams = {}) =>
    apiRequest<Page<StockMovement>>(`/stock-movements${buildQuery(params)}`),
  get: (movementId: string) =>
    apiRequest<StockMovement>(`/stock-movements/${movementId}`),
  create: (payload: StockMovementCreatePayload) =>
    apiRequest<StockMovement>("/stock-movements", { method: "POST", json: payload }),
};
