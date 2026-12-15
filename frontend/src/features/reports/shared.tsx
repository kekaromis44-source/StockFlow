import { X } from "lucide-react";
import { ProductPicker } from "@/components/common/ProductPicker";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";

export const REPORT_TOOLTIP_STYLE = {
  backgroundColor: "var(--popover)",
  border: "1px solid var(--border)",
  borderRadius: "8px",
  color: "var(--popover-foreground)",
  fontSize: "12px",
};

export const REPORT_AXIS_TICK = { fill: "var(--muted-foreground)", fontSize: 12 };

interface ClearableProductPickerProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
}

export function ClearableProductPicker({
  value,
  onChange,
  placeholder = "All products",
}: ClearableProductPickerProps) {
  return (
    <div className="flex items-center gap-1">
      <ProductPicker
        value={value || null}
        onChange={(product) => onChange(product.id)}
        placeholder={placeholder}
        className="w-[220px]"
      />
      {value ? (
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label="Clear product filter"
          onClick={() => onChange("")}
        >
          <X />
        </Button>
      ) : null}
    </div>
  );
}

interface DateRangeFieldsProps {
  from: string;
  to: string;
  onFromChange: (value: string) => void;
  onToChange: (value: string) => void;
}

export function DateRangeFields({
  from,
  to,
  onFromChange,
  onToChange,
}: DateRangeFieldsProps) {
  return (
    <div className="grid w-full grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 sm:flex sm:w-auto">
      <Input
        type="date"
        value={from}
        max={to || undefined}
        onChange={(event) => onFromChange(event.target.value)}
        aria-label="From date"
        className="w-full min-w-0 sm:w-[150px]"
      />
      <span className="text-xs text-muted-foreground">to</span>
      <Input
        type="date"
        value={to}
        min={from || undefined}
        onChange={(event) => onToChange(event.target.value)}
        aria-label="To date"
        className="w-full min-w-0 sm:w-[150px]"
      />
    </div>
  );
}

export function CategoryDot({ color }: { color: string }) {
  return (
    <span
      className="inline-block size-2.5 shrink-0 rounded-full"
      style={{ backgroundColor: color }}
      aria-hidden="true"
    />
  );
}

export function ReportSkeleton() {
  return (
    <div className="space-y-6" role="status" aria-label="Loading report">
      <span className="sr-only">Loading report…</span>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        {Array.from({ length: 5 }).map((_, index) => (
          <Skeleton key={index} className="h-[104px] rounded-xl" />
        ))}
      </div>
      <div className="grid gap-4 xl:grid-cols-3">
        <Skeleton className="h-[380px] rounded-xl xl:col-span-2" />
        <Skeleton className="h-[380px] rounded-xl" />
      </div>
      <Skeleton className="h-[420px] rounded-xl" />
    </div>
  );
}
