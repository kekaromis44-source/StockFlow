import { Boxes } from "lucide-react";
import { cn } from "@/lib/utils";

interface BrandProps {
  compact?: boolean;
  className?: string;
}

export function Brand({ compact = false, className }: BrandProps) {
  return (
    <div className={cn("flex items-center gap-2.5", className)}>
      <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground shadow-sm">
        <Boxes className="size-4.5" />
      </div>
      {!compact ? (
        <span className="text-base font-semibold tracking-tight text-foreground">StockFlow</span>
      ) : null}
    </div>
  );
}
