import { apiDownload, apiRequest } from "@/lib/api-client";
import { buildQuery } from "@/lib/query-string";
import type {
  InventoryReportResponse,
  MovementReportResponse,
  MovementType,
  ReportInterval,
  StockFlowReportResponse,
} from "@/types/api";

export type InventoryReportSortField =
  | "name"
  | "quantity"
  | "cost_value"
  | "retail_value"
  | "status";

export interface InventoryReportParams {
  page?: number;
  page_size?: number;
  q?: string;
  category_id?: string;
  include_archived?: boolean;
  sort_by?: InventoryReportSortField;
  sort_order?: "asc" | "desc";
}

export interface StockFlowReportParams {
  date_from?: string;
  date_to?: string;
  interval?: ReportInterval;
  category_id?: string;
  product_id?: string;
}

export interface MovementReportParams {
  page?: number;
  page_size?: number;
  product_id?: string;
  movement_type?: MovementType | "";
  category_id?: string;
  date_from?: string;
  date_to?: string;
  q?: string;
  sort_order?: "asc" | "desc";
}

export const reportsApi = {
  inventory: (params: InventoryReportParams = {}) =>
    apiRequest<InventoryReportResponse>(`/reports/inventory${buildQuery(params)}`),
  exportInventory: (params: InventoryReportParams = {}) =>
    apiDownload("/reports/inventory/export", params),
  stockFlow: (params: StockFlowReportParams = {}) =>
    apiRequest<StockFlowReportResponse>(`/reports/stock-flow${buildQuery(params)}`),
  exportStockFlow: (params: StockFlowReportParams = {}) =>
    apiDownload("/reports/stock-flow/export", params),
  movements: (params: MovementReportParams = {}) =>
    apiRequest<MovementReportResponse>(`/reports/movements${buildQuery(params)}`),
  exportMovements: (params: MovementReportParams = {}) =>
    apiDownload("/reports/movements/export", params),
};
