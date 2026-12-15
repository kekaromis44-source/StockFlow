import { Badge } from "@/components/ui/badge";
import { statusLabel } from "@/lib/format";
import type { ProductStatus } from "@/types/api";

const VARIANTS: Record<ProductStatus, "success" | "warning" | "danger"> = {
  in_stock: "success",
  low_stock: "warning",
  out_of_stock: "danger",
};

export function StatusBadge({ status }: { status: ProductStatus }) {
  return <Badge variant={VARIANTS[status]}>{statusLabel(status)}</Badge>;
}
