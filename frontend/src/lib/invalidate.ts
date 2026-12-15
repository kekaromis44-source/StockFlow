import type { QueryClient } from "@tanstack/react-query";

const INVENTORY_ROOTS = [
  "products",
  "product",
  "movements",
  "alerts",
  "alerts-summary",
  "dashboard",
  "categories",
  "suppliers",
  "supplier",
  "supplier-stock-ins",
  "reports",
];

const ADMIN_ROOTS = ["users", "invitations", "organization", "reports"];

export function invalidateInventory(queryClient: QueryClient): void {
  for (const root of INVENTORY_ROOTS) {
    void queryClient.invalidateQueries({ queryKey: [root] });
  }
}

export function invalidateAdmin(queryClient: QueryClient): void {
  for (const root of ADMIN_ROOTS) {
    void queryClient.invalidateQueries({ queryKey: [root] });
  }
}
