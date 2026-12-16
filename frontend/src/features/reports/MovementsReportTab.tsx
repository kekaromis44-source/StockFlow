import { useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import {
  ArrowLeftRight,
  Download,
  Scale,
  Search,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { DataTable, type DataTableColumn } from "@/components/common/DataTable";
import { EmptyState } from "@/components/common/EmptyState";
import { ErrorState } from "@/components/common/ErrorState";
import { KpiCard } from "@/components/common/KpiCard";
import { Pagination } from "@/components/common/Pagination";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  ClearableProductPicker,
  DateRangeFields,
  ReportSkeleton,
} from "@/features/reports/shared";
import { useAuth } from "@/hooks/use-auth";
import { useCategoryOptions } from "@/hooks/use-options";
import { useSearchQuery } from "@/hooks/use-search-query";
import { parsePage, useUrlParams } from "@/hooks/use-url-params";
import { errorMessage, triggerBlobDownload } from "@/lib/api-client";
import {
  formatDateTime,
  formatNumber,
  movementTypeLabel,
  movementTypeTone,
} from "@/lib/format";
import { cn } from "@/lib/utils";
import { reportsApi } from "@/services/reports";
import type { MovementType, StockMovement } from "@/types/api";

const PAGE_SIZE = 10;

const MOVEMENTS_DEFAULTS = {
  movement_q: "",
  movement_type: "",
  category_id: "",
  product_id: "",
  date_from: "",
  date_to: "",
  sort_order: "desc",
  page: "1",
};

function parseMovementType(value: string): MovementType | "" {
  return value === "in" || value === "out" || value === "adjustment" ? value : "";
}

export function MovementsReportTab() {
  const { user } = useAuth();
  const timezone = user?.timezone;
  const [params, setParams] = useUrlParams(MOVEMENTS_DEFAULTS);
  const { value: q, input: searchInput, setInput: setSearchInput } =
    useSearchQuery("movement_q");
  const categoriesQuery = useCategoryOptions();
  const [exporting, setExporting] = useState(false);

  const page = parsePage(params.page);
  const movementType = parseMovementType(params.movement_type);
  const categoryId = params.category_id;
  const productId = params.product_id;
  const dateFrom = params.date_from;
  const dateTo = params.date_to;
  const sortOrder: "desc" | "asc" = params.sort_order === "asc" ? "asc" : "desc";

  const filters = {
    q: q || undefined,
    movement_type: movementType || undefined,
    category_id: categoryId || undefined,
    product_id: productId || undefined,
    date_from: dateFrom || undefined,
    date_to: dateTo || undefined,
    sort_order: sortOrder,
  };

  const reportQuery = useQuery({
    queryKey: ["reports", "movements", { page, ...filters }],
    queryFn: () =>
      reportsApi.movements({
        page,
        page_size: PAGE_SIZE,
        ...filters,
      }),
    placeholderData: keepPreviousData,
  });

  const clearFilters = () => {
    setSearchInput("");
    setParams({ ...MOVEMENTS_DEFAULTS });
  };

  const handleExport = async () => {
    setExporting(true);
    try {
      const blob = await reportsApi.exportMovements(filters);
      triggerBlobDownload(blob, `movement-history-${new Date().toISOString().slice(0, 10)}.csv`);
      toast.success("Movement history exported");
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setExporting(false);
    }
  };

  const hasFilters =
    Boolean(q) ||
    Boolean(movementType) ||
    Boolean(categoryId) ||
    Boolean(productId) ||
    Boolean(dateFrom) ||
    Boolean(dateTo) ||
    sortOrder !== "desc";

  const columns: DataTableColumn<StockMovement>[] = [
    {
      key: "date",
      header: "Date",
      render: (movement) => (
        <span className="text-muted-foreground">
          {formatDateTime(movement.created_at, timezone)}
        </span>
      ),
    },
    {
      key: "product",
      header: "Product",
      render: (movement) => (
        <div className="min-w-0">
          <Link
            to={`/products/${movement.product.id}`}
            className="block max-w-56 truncate font-medium text-foreground hover:text-primary-text"
          >
            {movement.product.name}
          </Link>
          <p className="font-mono text-xs text-muted-foreground">{movement.product.sku}</p>
        </div>
      ),
    },
    {
      key: "type",
      header: "Type",
      render: (movement) => (
        <Badge variant={movementTypeTone(movement.movement_type)}>
          {movementTypeLabel(movement.movement_type)}
        </Badge>
      ),
    },
    {
      key: "change",
      header: "Change",
      render: (movement) => {
        const delta = movement.new_quantity - movement.previous_quantity;
        return (
          <span
            className={
              delta > 0
                ? "font-medium text-success tabular-nums"
                : "font-medium text-destructive-text tabular-nums"
            }
          >
            {delta > 0 ? `+${delta}` : delta}
          </span>
        );
      },
    },
    {
      key: "stock",
      header: "Stock after",
      render: (movement) => (
        <span className="text-muted-foreground tabular-nums">
          {movement.previous_quantity} → {movement.new_quantity}
        </span>
      ),
    },
    {
      key: "reason",
      header: "Reason",
      render: (movement) => (
        <div className="max-w-56">
          <p className="truncate">{movement.reason}</p>
          {movement.notes ? (
            <p className="truncate text-xs text-muted-foreground" title={movement.notes}>
              {movement.notes}
            </p>
          ) : null}
        </div>
      ),
    },
    {
      key: "user",
      header: "Recorded by",
      render: (movement) => (
        <span className="text-muted-foreground">{movement.created_by.full_name}</span>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 xl:flex-row xl:items-center">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-full sm:w-[240px]">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              placeholder="Search product, SKU, reason…"
              className="pl-9"
              aria-label="Search movement history report"
            />
          </div>
          <Select
            value={movementType || "all"}
            onValueChange={(value) => {
              setParams({
                movement_type: value === "all" ? "" : value,
                page: "1",
              });
            }}
          >
            <SelectTrigger className="w-[150px]" aria-label="Filter report by movement type">
              <SelectValue placeholder="Type" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All types</SelectItem>
              <SelectItem value="in">Stock In</SelectItem>
              <SelectItem value="out">Stock Out</SelectItem>
              <SelectItem value="adjustment">Adjustment</SelectItem>
            </SelectContent>
          </Select>
          <Select
            value={categoryId || "all"}
            onValueChange={(value) => {
              setParams({ category_id: value === "all" ? "" : value, page: "1" });
            }}
          >
            <SelectTrigger className="w-[160px]" aria-label="Filter report by category">
              <SelectValue placeholder="Category" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All categories</SelectItem>
              {(categoriesQuery.data?.items ?? []).map((category) => (
                <SelectItem key={category.id} value={category.id}>
                  {category.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <ClearableProductPicker
            value={productId}
            onChange={(value) => setParams({ product_id: value, page: "1" })}
          />
          <DateRangeFields
            from={dateFrom}
            to={dateTo}
            onFromChange={(value) => setParams({ date_from: value, page: "1" })}
            onToChange={(value) => setParams({ date_to: value, page: "1" })}
          />
          <Select
            value={sortOrder}
            onValueChange={(value) => setParams({ sort_order: value, page: "1" })}
          >
            <SelectTrigger className="w-[160px]" aria-label="Sort movement history report">
              <SelectValue placeholder="Sort" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="desc">Newest first</SelectItem>
              <SelectItem value="asc">Oldest first</SelectItem>
            </SelectContent>
          </Select>
          {hasFilters ? (
            <Button type="button" variant="ghost" size="sm" onClick={clearFilters}>
              Clear filters
            </Button>
          ) : null}
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="xl:ml-auto"
          onClick={() => void handleExport()}
          disabled={exporting}
        >
          <Download />
          {exporting ? "Exporting…" : "Export CSV"}
        </Button>
      </div>

      {reportQuery.isLoading ? (
        <ReportSkeleton />
      ) : reportQuery.isError || !reportQuery.data ? (
        <ErrorState
          title="Movement history report could not be loaded"
          message={errorMessage(reportQuery.error)}
          onRetry={() => void reportQuery.refetch()}
        />
      ) : (
        (() => {
          const { summary } = reportQuery.data;
          return (
            <div
              className={cn(
                "space-y-6 transition-opacity duration-150",
                reportQuery.isFetching && "opacity-60",
              )}
              aria-busy={reportQuery.isFetching || undefined}
            >
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <KpiCard
                  title="Movements"
                  value={formatNumber(summary.total_movements)}
                  hint="Matching the current filters"
                  icon={ArrowLeftRight}
                />
                <KpiCard
                  title="Units In"
                  value={formatNumber(summary.total_in_quantity)}
                  hint="Received into stock"
                  icon={TrendingUp}
                  tone="success"
                />
                <KpiCard
                  title="Units Out"
                  value={formatNumber(summary.total_out_quantity)}
                  hint="Written off or sold"
                  icon={TrendingDown}
                  tone="danger"
                />
                <KpiCard
                  title="Net Change"
                  value={
                    summary.net_quantity > 0
                      ? `+${formatNumber(summary.net_quantity)}`
                      : formatNumber(summary.net_quantity)
                  }
                  hint="In minus out plus adjustments"
                  icon={Scale}
                  tone={summary.net_quantity >= 0 ? "success" : "danger"}
                />
              </div>

              <DataTable
                columns={columns}
                data={reportQuery.data.items}
                getRowKey={(movement) => movement.id}
                ariaLabel="Movement history report table"
                loading={reportQuery.isLoading}
                empty={
                  <EmptyState
                    icon={ArrowLeftRight}
                    title={
                      hasFilters
                        ? "No movements match these filters"
                        : "No stock movements yet"
                    }
                    description={
                      hasFilters
                        ? "Try widening the date range or clearing some filters."
                        : "Stock-in, stock-out, and adjustment records will appear here."
                    }
                    action={
                      hasFilters ? (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={clearFilters}
                        >
                          Clear filters
                        </Button>
                      ) : undefined
                    }
                  />
                }
              />
              <Pagination
                page={reportQuery.data.page}
                pages={reportQuery.data.pages}
                total={reportQuery.data.total}
                pageSize={reportQuery.data.page_size}
                onPageChange={(nextPage) => setParams({ page: String(nextPage) })}
              />
            </div>
          );
        })()
      )}
    </div>
  );
}
