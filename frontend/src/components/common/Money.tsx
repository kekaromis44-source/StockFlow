import { useAuth } from "@/hooks/use-auth";
import { formatCompactMoney, formatMoney } from "@/lib/format";
import { cn } from "@/lib/utils";

interface MoneyProps {
  value: string | number;
  className?: string;
  compact?: boolean;
}

export function Money({ value, className, compact = false }: MoneyProps) {
  const { user } = useAuth();
  const currency = user?.currency ?? "USD";
  return (
    <span className={cn("tabular-nums", className)}>
      {compact ? formatCompactMoney(value, currency) : formatMoney(value, currency)}
    </span>
  );
}
