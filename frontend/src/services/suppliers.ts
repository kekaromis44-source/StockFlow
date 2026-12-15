import { apiRequest } from "@/lib/api-client";
import { buildQuery } from "@/lib/query-string";
import type {
  Page,
  StockMovement,
  Supplier,
  SupplierCreatePayload,
  SupplierDetail,
  SupplierUpdatePayload,
} from "@/types/api";

export interface SupplierListParams {
  page?: number;
  page_size?: number;
  q?: string;
  sort_by?: "company_name" | "product_count" | "created_at";
  sort_order?: "asc" | "desc";
}

export interface SupplierStockInsParams {
  page?: number;
  page_size?: number;
  q?: string;
  date_from?: string;
  date_to?: string;
  sort_order?: "asc" | "desc";
}

export const suppliersApi = {
  list: (params: SupplierListParams = {}) =>
    apiRequest<Page<Supplier>>(`/suppliers${buildQuery(params)}`),
  get: (supplierId: string) =>
    apiRequest<SupplierDetail>(`/suppliers/${supplierId}`),
  create: (payload: SupplierCreatePayload) =>
    apiRequest<SupplierDetail>("/suppliers", { method: "POST", json: payload }),
  update: (supplierId: string, payload: SupplierUpdatePayload) =>
    apiRequest<SupplierDetail>(`/suppliers/${supplierId}`, {
      method: "PATCH",
      json: payload,
    }),
  remove: (supplierId: string) =>
    apiRequest<void>(`/suppliers/${supplierId}`, { method: "DELETE" }),
  stockIns: (supplierId: string, params: SupplierStockInsParams = {}) =>
    apiRequest<Page<StockMovement>>(
      `/suppliers/${supplierId}/stock-ins${buildQuery(params)}`,
    ),
};
