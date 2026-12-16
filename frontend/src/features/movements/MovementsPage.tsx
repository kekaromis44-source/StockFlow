import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeftRight, Plus, Search } from "lucide-react";
import { Link } from "react-router-dom";
import { DataTable, type DataTableColumn } from "@/components/common/DataTable";
import { EmptyState } from "@/components/common/EmptyState";
import { ErrorState } from "@/components/common/ErrorState";
import { PageHeader } from "@/components/common/PageHeader";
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
import { StockMovementSheet } from "@/features/movements/components/StockMovementSheet";
import { useAuth } from "@/hooks/use-auth";
import { useCategoryOptions } from "@/hooks/use-options";
import { useSearchQuery } from "@/hooks/use-search-query";
import { parsePage, useUrlParams } from "@/hooks/use-url-params";
import { errorMessage } from "@/lib/api-client";
import {
  formatDateTime,
  movementTypeLabel,
  movementTypeTone,
} from "@/lib/format";
import { canManage } from "@/lib/permissions";
import { movementsApi } from "@/services/movements";
import type { MovementType, StockMovement } from "@/types/api";

const PAGE_SIZE = 10;

const MOVEMENTS_PAGE_DEFAULTS = {
  movement_type: "",
  category_id: "",
  date_from: "",
  date_to: "",
  sort_order: "desc",
  page: "1",
};

function parseMovementType(value: string): MovementType | "" {
  return value === "in" || value === "out" || value === "adjustment" ? value : "";
}

export function MovementsPage() {
  const { user } = useAuth();
  const manage = canManage(user?.role);
  const timezone = user?.timezone;
  const { value: q, input: searchInput, setInput: setSearchInput } = useSearchQuery();
  const categoriesQuery = useCategoryOptions();
  const [params, setParams] = useUrlParams(MOVEMENTS_PAGE_DEFAULTS);
  const [sheetOpen, setSheetOpen] = useState(false);

  const page = parsePage(params.page);
  const movementType = parseMovementType(params.movement_type);
  const categoryId = params.category_id;
  const dateFrom = params.date_from;
  const dateTo = params.date_to;
  const sortOrder: "desc" | "asc" = params.sort_order === "asc" ? "asc" : "desc";

  const movementsQuery = useQuery({
    queryKey: [
      "movements",
      { page, q, movementType, categoryId, dateFrom, dateTo, sortOrder },
    ],
    queryFn: () =>
      movementsApi.list({
        page,
        page_size: PAGE_SIZE,
        q: q || undefined,
        movement_type: movementType || undefined,
        category_id: categoryId || undefined,
        date_from: dateFrom || undefined,
        date_to: dateTo || undefined,
        sort_order: sortOrder,
      }),
  });

  const clearFilters = () => {
    setSearchInput("");
    setParams({ ...MOVEMENTS_PAGE_DEFAULTS });
  };

  const hasFilters =
    Boolean(q) ||
    Boolean(movementType) ||
    Boolean(categoryId) ||
    Boolean(dateFrom) ||
    Boolean(dateTo) ||
    sortOrder !== "desc";

  const columns: DataTableColumn<StockMovement>[] = [
    {
      key: "date",
      header: "Date",
      render: (movement) => (
        <span className="text-muted-foreground">{formatDateTime(movement.created_at, timezone)}</span>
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
      key: "quantity",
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
            title={`Movement quantity: ${movement.quantity}`}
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
      key: "supplier",
      header: "Supplier",
      render: (movement) => (
        <span className="text-muted-foreground">{movement.supplier?.company_name ?? "—"}</span>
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
      <PageHeader
        title="Stock Movements"
        description="An immutable audit trail of every stock-in, stock-out, and adjustment. Records cannot be edited or deleted."
        actions={
          manage ? (
            <Button type="button" onClick={() => setSheetOpen(true)}>
              <Plus />
              New movement
            </Button>
          ) : null
        }
      />

      <div className="space-y-3">
        <div className="flex flex-col gap-3 xl:flex-row xl:items-center">
          <div className="relative w-full xl:max-w-xs">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              placeholder="Search product, SKU, reason…"
              className="pl-9"
              aria-label="Search stock movements"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Select
              value={movementType || "all"}
              onValueChange={(value) =>
                setParams({ movement_type: value === "all" ? "" : value, page: "1" })
              }
            >
              <SelectTrigger className="w-[150px]" aria-label="Filter by movement type">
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
              onValueChange={(value) =>
                setParams({ category_id: value === "all" ? "" : value, page: "1" })
              }
            >
              <SelectTrigger className="w-[160px]" aria-label="Filter by category">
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

            <Input
              type="date"
              value={dateFrom}
              max={dateTo || undefined}
              onChange={(event) => setParams({ date_from: event.target.value, page: "1" })}
              aria-label="From date"
              className="w-[150px]"
            />
            <span className="text-xs text-muted-foreground">to</span>
            <Input
              type="date"
              value={dateTo}
              min={dateFrom || undefined}
              onChange={(event) => setParams({ date_to: event.target.value, page: "1" })}
              aria-label="To date"
              className="w-[150px]"
            />

            <Select
              value={sortOrder}
              onValueChange={(value) => setParams({ sort_order: value, page: "1" })}
            >
              <SelectTrigger className="w-[160px]" aria-label="Sort stock movements">
                <SelectValue placeholder="Sort" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="desc">Newest first</SelectItem>
                <SelectItem value="asc">Oldest first</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {hasFilters ? (
            <Button type="button" variant="ghost" size="sm" onClick={clearFilters} className="xl:ml-auto">
              Clear filters
            </Button>
          ) : null}
        </div>
      </div>

      {movementsQuery.isError ? (
        <ErrorState
          title="Stock movements could not be loaded"
          message={errorMessage(movementsQuery.error)}
          onRetry={() => void movementsQuery.refetch()}
        />
      ) : (
        <>
          <DataTable
            columns={columns}
            data={movementsQuery.data?.items ?? []}
            getRowKey={(movement) => movement.id}
            ariaLabel="Stock movements table"
            loading={movementsQuery.isLoading}
            empty={
              <EmptyState
                icon={ArrowLeftRight}
                title={hasFilters ? "No stock movements match your filters" : "No stock movements yet"}
                description={
                  hasFilters
                    ? "Try widening the date range or clearing some filters."
                    : "Record a stock-in, stock-out, or adjustment to start the audit trail."
                }
                action={
                  hasFilters ? (
                    <Button type="button" variant="outline" size="sm" onClick={clearFilters}>
                      Clear filters
                    </Button>
                  ) : manage ? (
                    <Button type="button" size="sm" onClick={() => setSheetOpen(true)}>
                      <Plus />
                      New movement
                    </Button>
                  ) : undefined
                }
              />
            }
          />
          {movementsQuery.data ? (
            <Pagination
              page={movementsQuery.data.page}
              pages={movementsQuery.data.pages}
              total={movementsQuery.data.total}
              pageSize={movementsQuery.data.page_size}
              onPageChange={(nextPage) => setParams({ page: String(nextPage) })}
            />
          ) : null}
        </>
      )}

      <StockMovementSheet open={sheetOpen} onOpenChange={setSheetOpen} defaultType="in" />
    </div>
  );
}
