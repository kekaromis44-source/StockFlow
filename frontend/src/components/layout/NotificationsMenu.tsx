import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, ArrowRight, Bell } from "lucide-react";
import { Link } from "react-router-dom";
import { StatusBadge } from "@/components/common/StatusBadge";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Skeleton } from "@/components/ui/skeleton";
import { alertsApi } from "@/services/alerts";

export function NotificationsMenu() {
  const [open, setOpen] = useState(false);

  const summaryQuery = useQuery({
    queryKey: ["alerts-summary"],
    queryFn: alertsApi.summary,
    refetchInterval: 60_000,
  });
  const alertsQuery = useQuery({
    queryKey: ["alerts", "notifications"],
    queryFn: () => alertsApi.list({ page_size: 5, sort_by: "status", sort_order: "asc" }),
    enabled: open,
    refetchInterval: open ? 60_000 : false,
  });

  const total = summaryQuery.data?.total ?? 0;
  const items = alertsQuery.data?.items ?? [];

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="relative"
          aria-label={total > 0 ? `Notifications, ${total} stock alerts` : "Notifications"}
        >
          <Bell />
          {total > 0 ? (
            <span className="absolute top-2 right-2 size-2 rounded-full bg-destructive ring-2 ring-background" />
          ) : null}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[min(360px,calc(100vw-2rem))] p-0">
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <div>
            <p className="text-sm font-semibold">Stock alerts</p>
            <p className="text-xs text-muted-foreground">
              {total > 0 ? `${total} product${total === 1 ? "" : "s"} need attention` : "Everything looks healthy"}
            </p>
          </div>
          <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
            {total}
          </span>
        </div>

        <div className="max-h-80 overflow-y-auto">
          {alertsQuery.isLoading ? (
            <div className="space-y-3 p-4">
              {Array.from({ length: 3 }).map((_, index) => (
                <div key={index} className="space-y-1.5">
                  <Skeleton className="h-4 w-40" />
                  <Skeleton className="h-3 w-28" />
                </div>
              ))}
            </div>
          ) : alertsQuery.isError ? (
            <div className="p-4 text-center text-sm text-muted-foreground">
              Could not load alerts.
              <Button
                type="button"
                variant="link"
                size="sm"
                className="ml-1 h-auto p-0"
                onClick={() => void alertsQuery.refetch()}
              >
                Retry
              </Button>
            </div>
          ) : items.length === 0 ? (
            <div className="flex flex-col items-center gap-2 px-4 py-8 text-center">
              <div className="flex size-9 items-center justify-center rounded-lg bg-success/10 text-success">
                <AlertTriangle className="size-4" />
              </div>
              <p className="text-sm font-medium">No stock alerts</p>
              <p className="text-xs text-muted-foreground">
                Products at or below their minimum level will appear here.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-border/70">
              {items.map((product) => (
                <li key={product.id}>
                  <Link
                    to={`/products/${product.id}`}
                    onClick={() => setOpen(false)}
                    className="flex items-start justify-between gap-3 px-4 py-3 transition-colors hover:bg-muted/50"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-foreground">{product.name}</p>
                      <p className="truncate text-xs text-muted-foreground">
                        {product.sku} · {product.quantity} in stock (min {product.min_stock})
                      </p>
                    </div>
                    <StatusBadge status={product.status} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="border-t border-border p-2">
          <Button asChild variant="ghost" size="sm" className="w-full justify-between">
            <Link to="/alerts" onClick={() => setOpen(false)}>
              View all alerts
              <ArrowRight />
            </Link>
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
