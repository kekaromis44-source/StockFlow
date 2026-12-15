import { apiRequest } from "@/lib/api-client";
import { buildQuery } from "@/lib/query-string";
import type { Category, Page, Product, Supplier } from "@/types/api";

export interface GlobalSearchResults {
  products: Product[];
  categories: Category[];
  suppliers: Supplier[];
}

export async function globalSearch(query: string): Promise<GlobalSearchResults> {
  const params = buildQuery({ q: query, page_size: 5 });
  const [products, categories, suppliers] = await Promise.all([
    apiRequest<Page<Product>>(`/products${params}`),
    apiRequest<Page<Category>>(`/categories${params}`),
    apiRequest<Page<Supplier>>(`/suppliers${params}`),
  ]);
  return {
    products: products.items,
    categories: categories.items,
    suppliers: suppliers.items,
  };
}
