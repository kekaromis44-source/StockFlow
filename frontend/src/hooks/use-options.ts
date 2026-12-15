import { useQuery } from "@tanstack/react-query";
import { categoriesApi } from "@/services/categories";
import { suppliersApi } from "@/services/suppliers";

export function useCategoryOptions() {
  return useQuery({
    queryKey: ["categories", "options"],
    queryFn: () =>
      categoriesApi.list({ page_size: 100, sort_by: "name", sort_order: "asc" }),
    staleTime: 60_000,
  });
}

export function useSupplierOptions() {
  return useQuery({
    queryKey: ["suppliers", "options"],
    queryFn: () =>
      suppliersApi.list({ page_size: 100, sort_by: "company_name", sort_order: "asc" }),
    staleTime: 60_000,
  });
}
