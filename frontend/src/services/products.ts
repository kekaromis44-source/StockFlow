import { apiDownload, apiRequest } from "@/lib/api-client";
import { buildQuery } from "@/lib/query-string";
import type {
  CsvImportResult,
  Page,
  Product,
  ProductArchiveResponse,
  ProductCreatePayload,
  ProductStatus,
  ProductUpdatePayload,
} from "@/types/api";

export interface ProductListParams {
  page?: number;
  page_size?: number;
  q?: string;
  category_id?: string;
  supplier_id?: string;
  status?: ProductStatus | "";
  include_archived?: boolean;
  sort_by?:
    | "name"
    | "sku"
    | "quantity"
    | "min_stock"
    | "cost_price"
    | "selling_price"
    | "total_value"
    | "status"
    | "created_at"
    | "updated_at";
  sort_order?: "asc" | "desc";
}

export const productsApi = {
  list: (params: ProductListParams = {}) =>
    apiRequest<Page<Product>>(`/products${buildQuery(params)}`),
  get: (productId: string) => apiRequest<Product>(`/products/${productId}`),
  create: (payload: ProductCreatePayload) =>
    apiRequest<Product>("/products", { method: "POST", json: payload }),
  update: (productId: string, payload: ProductUpdatePayload) =>
    apiRequest<Product>(`/products/${productId}`, { method: "PATCH", json: payload }),
  archive: (productId: string) =>
    apiRequest<ProductArchiveResponse>(`/products/${productId}`, { method: "DELETE" }),
  restore: (productId: string) =>
    apiRequest<Product>(`/products/${productId}/restore`, { method: "POST" }),
  exportBlob: (params: ProductListParams = {}) =>
    apiDownload("/products/export", params),
  templateBlob: () => apiDownload("/products/import-template"),
  importFile: (file: File, dryRun: boolean) => {
    const formData = new FormData();
    formData.append("file", file);
    return apiRequest<CsvImportResult>(
      `/products/import${buildQuery({ dry_run: dryRun })}`,
      { method: "POST", body: formData },
    );
  },
};
