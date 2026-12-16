import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  Bell,
  CheckCircle2,
  PackagePlus,
  PackageX,
  RefreshCw,
  Search,
} from "lucide-react";
import { Link } from "react-router-dom";
import { DataTable, type DataTableColumn } from "@/components/common/DataTable";
import { EmptyState } from "@/components/common/EmptyState";
import { ErrorState } from "@/components/common/ErrorState";
import { KpiCard } from "@/components/common/KpiCard";
import { Money } from "@/components/common/Money";
import { PageHeader } from "@/components/common/PageHeader";
import { Pagination } from "@/components/common/Pagination";
import { StatusBadge } from "@/components/common/StatusBadge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { StockMovementSheet } from "@/features/movements/components/StockMovementSheet";
import { useAuth } from "@/hooks/use-auth";
import { useCategoryOptions } from "@/hooks/use-options";
import { useSearchQuery } from "@/hooks/use-search-query";
import { parsePage, pickOption, useUrlParams } from "@/hooks/use-url-params";
import { errorMessage } from "@/lib/api-client";
import { formatNumber } from "@/lib/format";
import { canManage } from "@/lib/permissions";
import { alertsApi, type AlertListParams } from "@/services/alerts";
import type { Product } from "@/types/api";

const PAGE_SIZE = 10;

const SORT_OPTIONS = [
  { value: "status:asc", label: "Most urgent first" },
  { value: "quantity:asc", label: "Lowest quantity" },
  { value: "name:asc", label: "Name (A–Z)" },
  { value: "updated_at:desc", label: "Recently updated" },
] as const;

type SortValue = (typeof SORT_OPTIONS)[number]["value"];
const SORT_VALUES = SORT_OPTIONS.map((option) => option.value) as readonly SortValue[];
const ALERT_DEFAULTS = {
  status: "",
  category_id: "",
  sort: "status:asc",
  page: "1",
};

function splitSort(value: SortValue): {
  sort_by: NonNullable<AlertListParams["sort_by"]>;
  sort_order: "asc" | "desc";
} {
  const [sortBy, sortOrder] = value.split(":") as [
    NonNullable<AlertListParams["sort_by"]>,
    "asc" | "desc",
  ];
  return { sort_by: sortBy, sort_order: sortOrder };
}

export function AlertsPage() {
  const { user } = useAuth();
  const manage = canManage(user?.role);
  const { value: q, input: searchInput, setInput: setSearchInput } = useSearchQuery();
  const categoriesQuery = useCategoryOptions();

  const [params, setParams] = useUrlParams(ALERT_DEFAULTS);
  const page = parsePage(params.page);
  const status = pickOption(params.status, ["", "low_stock", "out_of_stock"] as const, "");
  const categoryId = params.category_id;
  const sort = pickOption(params.sort, SORT_VALUES, "status:asc");
  const [restockProduct, setRestockProduct] = useState<Product | null>(null);

  const summaryQuery = useQuery({
    queryKey: ["alerts-summary"],
    queryFn: alertsApi.summary,
    refetchInterval: 60_000,
  });

  const sortParams = splitSort(sort);
  const alertsQuery = useQuery({
    queryKey: ["alerts", { page, q, status, categoryId, ...sortParams }],
    queryFn: () =>
      alertsApi.list({
        page,
        page_size: PAGE_SIZE,
        q: q || undefined,
        status: status || undefined,
        category_id: categoryId || undefined,
        ...sortParams,
      }),
  });

  const hasFilters = Boolean(q) || Boolean(status) || Boolean(categoryId);

  const clearFilters = () => {
    setSearchInput("");
    setParams({ ...ALERT_DEFAULTS });
  };

  const refreshAll = () => {
    void summaryQuery.refetch();
    void alertsQuery.refetch();
  };

  const columns: DataTableColumn<Product>[] = [
    {
      key: "product",
      header: "Product",
      render: (product) => (
        <div className="min-w-0">
          <Link
            to={`/products/${product.id}`}
            className="block max-w-56 truncate font-medium text-foreground hover:text-primary-text"
          >
            {product.name}
          </Link>
          <p className="font-mono text-xs text-muted-foreground">{product.sku}</p>
        </div>
      ),
    },
    {
      key: "category",
      header: "Category",
      render: (product) => (
        <span className="flex items-center gap-2">
          <span
            className="size-2.5 shrink-0 rounded-full"
            style={{ backgroundColor: product.category.color }}
          />
          <span>{product.category.name}</span>
        </span>
      ),
    },
    {
      key: "status",
      header: "Status",
      render: (product) => <StatusBadge status={product.status} />,
    },
    {
      key: "quantity",
      header: "On hand",
      render: (product) => (
        <span className="font-medium tabular-nums">{formatNumber(product.quantity)}</span>
      ),
    },
    {
      key: "min",
      header: "Minimum",
      render: (product) => (
        <span className="text-muted-foreground tabular-nums">{formatNumber(product.min_stock)}</span>
      ),
    },
    {
      key: "value",
      header: "Stock value",
      render: (product) => <Money value={product.total_value} className="font-medium" />,
    },
    {
      key: "actions",
      header: <span className="sr-only">Actions</span>,
      headerClassName: "text-right",
      className: "text-right",
      render: (product) => (
        <div className="flex justify-end gap-2">
          <Button asChild variant="ghost" size="sm">
            <Link to={`/products/${product.id}`}>View</Link>
          </Button>
          {manage ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setRestockProduct(product)}
            >
              <PackagePlus />
              Restock
            </Button>
          ) : null}
        </div>
      ),
    },
  ];

  const summary = summaryQuery.data;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Alerts"
        description="Products that have reached their minimum stock level or are completely out of stock."
        actions={
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={refreshAll}
            disabled={summaryQuery.isFetching || alertsQuery.isFetching}
          >
            <RefreshCw
              className={summaryQuery.isFetching || alertsQuery.isFetching ? "animate-spin" : undefined}
            />
            Refresh
          </Button>
        }
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <KpiCard
          title="Low Stock Items"
          value={summary ? formatNumber(summary.low_stock) : "—"}
          hint="At or below minimum level"
          icon={AlertTriangle}
          tone="warning"
          loading={summaryQuery.isLoading}
        />
        <KpiCard
          title="Out of Stock"
          value={summary ? formatNumber(summary.out_of_stock) : "—"}
          hint="Needs immediate replenishment"
          icon={PackageX}
          tone="danger"
          loading={summaryQuery.isLoading}
        />
        <KpiCard
          title="Total Alerts"
          value={summary ? formatNumber(summary.total) : "—"}
          hint="Low stock and out of stock combined"
          icon={Bell}
          loading={summaryQuery.isLoading}
        />
      </div>

      <div className="space-y-3">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
          <Tabs
            value={status || "all"}
            onValueChange={(value) =>
              setParams({ status: value === "all" ? "" : value, page: "1" })
            }
          >
            <TabsList>
              <TabsTrigger value="all">All alerts</TabsTrigger>
              <TabsTrigger value="low_stock">Low stock</TabsTrigger>
              <TabsTrigger value="out_of_stock">Out of stock</TabsTrigger>
            </TabsList>
          </Tabs>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative w-full sm:max-w-xs">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              placeholder="Search products…"
              className="pl-9"
              aria-label="Search alerts"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Select
              value={categoryId || "all"}
              onValueChange={(value) =>
                setParams({ category_id: value === "all" ? "" : value, page: "1" })
              }
            >
              <SelectTrigger className="w-[160px]" aria-label="Filter alerts by category">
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
            <Select
              value={sort}
              onValueChange={(value) => setParams({ sort: value, page: "1" })}
            >
              <SelectTrigger className="w-[190px]" aria-label="Sort alerts">
                <SelectValue placeholder="Sort" />
              </SelectTrigger>
              <SelectContent>
                {SORT_OPTIONS.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {hasFilters ? (
            <Button type="button" variant="ghost" size="sm" onClick={clearFilters} className="sm:ml-auto">
              Clear filters
            </Button>
          ) : null}
        </div>
      </div>

      {alertsQuery.isError ? (
        <ErrorState
          title="Alerts could not be loaded"
          message={errorMessage(alertsQuery.error)}
          onRetry={() => void alertsQuery.refetch()}
        />
      ) : (
        <>
          <DataTable
            columns={columns}
            data={alertsQuery.data?.items ?? []}
            getRowKey={(product) => product.id}
            ariaLabel="Stock alerts table"
            loading={alertsQuery.isLoading}
            empty={
              <EmptyState
                icon={hasFilters ? AlertTriangle : CheckCircle2}
                title={
                  hasFilters
                    ? "No alerts match your filters"
                    : "No stock alerts — everything is healthy"
                }
                description={
                  hasFilters
                    ? "Try a different filter or clear the filters to see all alerts."
                    : "Products appear here when stock reaches the minimum level or drops to zero."
                }
                action={
                  hasFilters ? (
                    <Button type="button" variant="outline" size="sm" onClick={clearFilters}>
                      Clear filters
                    </Button>
                  ) : undefined
                }
              />
            }
          />
          {alertsQuery.data ? (
            <Pagination
              page={alertsQuery.data.page}
              pages={alertsQuery.data.pages}
              total={alertsQuery.data.total}
              pageSize={alertsQuery.data.page_size}
              onPageChange={(nextPage) => setParams({ page: String(nextPage) })}
            />
          ) : null}
        </>
      )}

      <StockMovementSheet
        open={Boolean(restockProduct)}
        onOpenChange={(open) => {
          if (!open) setRestockProduct(null);
        }}
        defaultProductId={restockProduct?.id ?? null}
        defaultType="in"
      />
    </div>
  );
}
