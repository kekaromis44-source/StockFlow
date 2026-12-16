import { useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import {
  Banknote,
  Boxes,
  Download,
  Package,
  Search,
  TrendingUp,
  Wallet,
} from "lucide-react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { DataTable, type DataTableColumn } from "@/components/common/DataTable";
import { EmptyState } from "@/components/common/EmptyState";
import { ErrorState } from "@/components/common/ErrorState";
import { KpiCard } from "@/components/common/KpiCard";
import { Money } from "@/components/common/Money";
import { Pagination } from "@/components/common/Pagination";
import { StatusBadge } from "@/components/common/StatusBadge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  CategoryDot,
  REPORT_AXIS_TICK,
  REPORT_TOOLTIP_STYLE,
  ReportSkeleton,
} from "@/features/reports/shared";
import { useAuth } from "@/hooks/use-auth";
import { useCategoryOptions } from "@/hooks/use-options";
import { useSearchQuery } from "@/hooks/use-search-query";
import { parsePage, pickOption, useUrlParams } from "@/hooks/use-url-params";
import { errorMessage, triggerBlobDownload } from "@/lib/api-client";
import {
  formatCompactMoney,
  formatMoney,
  formatNumber,
} from "@/lib/format";
import { cn } from "@/lib/utils";
import { reportsApi, type InventoryReportSortField } from "@/services/reports";
import type { ReportProductValue } from "@/types/api";

const PAGE_SIZE = 10;

const INVENTORY_DEFAULTS = {
  inventory_q: "",
  category_id: "",
  sort: "cost_value:desc",
  archived: "false",
  page: "1",
};

const SORT_VALUES = [
  "cost_value:desc",
  "cost_value:asc",
  "quantity:desc",
  "quantity:asc",
  "name:asc",
  "status:asc",
] as const;

const SORT_OPTIONS = [
  { value: "cost_value:desc", label: "Highest cost value" },
  { value: "cost_value:asc", label: "Lowest cost value" },
  { value: "quantity:desc", label: "Stock: high to low" },
  { value: "quantity:asc", label: "Stock: low to high" },
  { value: "name:asc", label: "Name (A–Z)" },
  { value: "status:asc", label: "Status (out first)" },
] as const;

type SortValue = (typeof SORT_OPTIONS)[number]["value"];

function splitSort(value: SortValue): {
  sort_by: InventoryReportSortField;
  sort_order: "asc" | "desc";
} {
  const [sortBy, sortOrder] = value.split(":") as [
    InventoryReportSortField,
    "asc" | "desc",
  ];
  return { sort_by: sortBy, sort_order: sortOrder };
}

interface ExtremeListProps {
  title: string;
  items: ReportProductValue[];
}

function ExtremeList({ title, items }: ExtremeListProps) {
  return (
    <div className="space-y-2.5">
      <p className="text-[11px] font-semibold tracking-[0.12em] text-muted-foreground uppercase">
        {title}
      </p>
      {items.length === 0 ? (
        <p className="text-sm text-muted-foreground">No products match the current filters.</p>
      ) : (
        <ul className="space-y-2">
          {items.map((product) => (
            <li key={product.product_id} className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <Link
                  to={`/products/${product.product_id}`}
                  className="block truncate text-sm font-medium text-foreground hover:text-primary-text"
                >
                  {product.name}
                </Link>
                <p className="truncate text-xs text-muted-foreground">
                  {product.sku} · {product.category_name}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <span className="text-sm font-semibold tabular-nums">{product.quantity}</span>
                <StatusBadge status={product.status} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function InventoryReportTab() {
  const { user } = useAuth();
  const currency = user?.currency ?? "USD";
  const [params, setParams] = useUrlParams(INVENTORY_DEFAULTS);
  const { value: q, input: searchInput, setInput: setSearchInput } = useSearchQuery("inventory_q");
  const categoriesQuery = useCategoryOptions();
  const [exporting, setExporting] = useState(false);

  const page = parsePage(params.page);
  const categoryId = params.category_id;
  const sort = pickOption(params.sort, SORT_VALUES, "cost_value:desc");
  const includeArchived = params.archived === "true";

  const sortParams = splitSort(sort);
  const filters = {
    q: q || undefined,
    category_id: categoryId || undefined,
    include_archived: includeArchived || undefined,
    ...sortParams,
  };

  const reportQuery = useQuery({
    queryKey: ["reports", "inventory", { page, ...filters }],
    queryFn: () =>
      reportsApi.inventory({
        page,
        page_size: PAGE_SIZE,
        ...filters,
      }),
    placeholderData: keepPreviousData,
  });

  const clearFilters = () => {
    setSearchInput("");
    setParams({
      inventory_q: "",
      category_id: "",
      sort: "cost_value:desc",
      archived: "false",
      page: "1",
    });
  };

  const handleExport = async () => {
    setExporting(true);
    try {
      const blob = await reportsApi.exportInventory(filters);
      triggerBlobDownload(blob, `inventory-report-${new Date().toISOString().slice(0, 10)}.csv`);
      toast.success("Inventory report exported");
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setExporting(false);
    }
  };

  const hasFilters =
    Boolean(q) ||
    Boolean(categoryId) ||
    sort !== "cost_value:desc" ||
    includeArchived;
  const report = reportQuery.data;
  const by_category = report?.by_category ?? [];
  const most_stocked = report?.most_stocked ?? [];
  const lowest_stocked = report?.lowest_stocked ?? [];
  const items = report?.items ?? [];
  const chartData = by_category.map((category) => ({
    ...category,
    cost: Number(category.cost_value),
    retail: Number(category.retail_value),
  }));
  const totalCost = Number(report?.summary.total_cost_value ?? 0);
  const chartLabel = by_category
    .map(
      (category) =>
        `${category.category_name}: ${formatMoney(category.cost_value, currency)} cost, ${formatMoney(category.retail_value, currency)} retail`,
    )
    .join("; ");

  const columns: DataTableColumn<ReportProductValue>[] = [
    {
      key: "product",
      header: "Product",
      render: (product) => (
        <div className="min-w-0">
          <Link
            to={`/products/${product.product_id}`}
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
        <span className="inline-flex items-center gap-2 text-muted-foreground">
          <CategoryDot color={product.category_color} />
          {product.category_name}
        </span>
      ),
    },
    {
      key: "quantity",
      header: "On hand",
      render: (product) => (
        <div className="tabular-nums">
          <span className="font-medium">{formatNumber(product.quantity)}</span>
          <span className="text-xs text-muted-foreground"> / min {product.min_stock}</span>
        </div>
      ),
    },
    {
      key: "unit_cost",
      header: "Unit cost",
      render: (product) => <Money value={product.cost_price} className="text-muted-foreground" />,
    },
    {
      key: "cost_value",
      header: "Cost value",
      render: (product) => <Money value={product.cost_value} className="font-medium" />,
    },
    {
      key: "retail_value",
      header: "Retail value",
      render: (product) => <Money value={product.retail_value} className="text-muted-foreground" />,
    },
    {
      key: "status",
      header: "Status",
      render: (product) => <StatusBadge status={product.status} />,
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 xl:flex-row xl:items-center">
        <div className="relative w-full xl:max-w-xs">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={searchInput}
            onChange={(event) => setSearchInput(event.target.value)}
            placeholder="Search product, SKU, barcode…"
            className="pl-9"
            aria-label="Search inventory report"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Select
            value={categoryId || "all"}
            onValueChange={(value) => {
              setParams({ category_id: value === "all" ? "" : value, page: "1" });
            }}
          >
            <SelectTrigger className="w-[170px]" aria-label="Filter inventory by category">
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
            onValueChange={(value) => {
              setParams({ sort: value, page: "1" });
            }}
          >
            <SelectTrigger className="w-[190px]" aria-label="Sort inventory report">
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
          <div className="flex min-h-9 items-center gap-2">
            <Switch
              id="inventory-include-archived"
              checked={includeArchived}
              onCheckedChange={(checked) => {
                setParams({ archived: checked ? "true" : "false", page: "1" });
              }}
            />
            <Label
              htmlFor="inventory-include-archived"
              className="text-sm font-normal text-muted-foreground"
            >
              Include archived
            </Label>
          </div>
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
      ) : reportQuery.isError || !report ? (
        <ErrorState
          title="Inventory report could not be loaded"
          message={errorMessage(reportQuery.error)}
          onRetry={() => void reportQuery.refetch()}
        />
      ) : (
        <div
          className={cn(
            "space-y-6 transition-opacity duration-150",
            reportQuery.isFetching && "opacity-60",
          )}
          aria-busy={reportQuery.isFetching || undefined}
        >
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
            <KpiCard
              title="Cost Value"
              value={formatMoney(report.summary.total_cost_value, currency)}
              hint="Stock at cost price"
              icon={Wallet}
            />
            <KpiCard
              title="Retail Value"
              value={formatMoney(report.summary.total_retail_value, currency)}
              hint="Stock at selling price"
              icon={Banknote}
              tone="success"
            />
            <KpiCard
              title="Potential Margin"
              value={formatMoney(report.summary.potential_margin, currency)}
              hint="Retail minus cost"
              icon={TrendingUp}
            />
            <KpiCard
              title="Units on Hand"
              value={formatNumber(report.summary.total_units)}
              hint={`${formatNumber(report.summary.total_products)} ${includeArchived ? "products" : "active products"}`}
              icon={Boxes}
            />
            <KpiCard
              title="Categories"
              value={formatNumber(report.summary.category_count)}
              hint={`${report.summary.low_stock_items} low · ${report.summary.out_of_stock_items} out of stock`}
              icon={Package}
            />
          </div>

          <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <Card className="min-w-0 xl:col-span-2">
          <CardHeader>
            <CardTitle>Inventory Value by Category</CardTitle>
            <CardDescription>
              Cost and retail value of stock currently on hand.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            {by_category.length === 0 ? (
              <EmptyState
                icon={Wallet}
                title="No inventory value yet"
                description="Add products with stock to see value by category."
              />
            ) : (
              <div
                className="h-[300px] w-full"
                role="img"
                aria-label={`Inventory value by category. ${chartLabel}`}
              >
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={chartData}
                    margin={{ top: 8, right: 8, left: -14, bottom: 0 }}
                  >
                    <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 3" />
                    <XAxis
                      dataKey="category_name"
                      tick={REPORT_AXIS_TICK}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      tickFormatter={(value) => formatCompactMoney(Number(value), currency)}
                      tick={REPORT_AXIS_TICK}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      contentStyle={REPORT_TOOLTIP_STYLE}
                      cursor={{ fill: "var(--muted)", opacity: 0.4 }}
                      formatter={(value, name) => [
                        formatMoney(Number(value), currency),
                        name === "cost" ? "Cost value" : "Retail value",
                      ]}
                    />
                    <Legend
                      wrapperStyle={{ fontSize: 12 }}
                      iconType="circle"
                      iconSize={8}
                      formatter={(value) => (value === "cost" ? "Cost value" : "Retail value")}
                    />
                    <Bar
                      dataKey="cost"
                      name="cost"
                      fill="var(--chart-1)"
                      radius={[4, 4, 0, 0]}
                      maxBarSize={28}
                      isAnimationActive={false}
                    />
                    <Bar
                      dataKey="retail"
                      name="retail"
                      fill="var(--chart-2)"
                      radius={[4, 4, 0, 0]}
                      maxBarSize={28}
                      isAnimationActive={false}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}

            {by_category.length > 0 ? (
              <div className="max-h-64 overflow-y-auto rounded-lg border border-border">
                <Table>
                  <TableHeader>
                    <TableRow className="hover:bg-transparent">
                      <TableHead>Category</TableHead>
                      <TableHead className="text-right">Products</TableHead>
                      <TableHead className="text-right">Units</TableHead>
                      <TableHead className="text-right">Cost value</TableHead>
                      <TableHead className="text-right">Share</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {by_category.map((category) => {
                      const share =
                        totalCost > 0 ? (Number(category.cost_value) / totalCost) * 100 : 0;
                      return (
                        <TableRow key={category.category_id}>
                          <TableCell>
                            <span className="inline-flex items-center gap-2 font-medium">
                              <CategoryDot color={category.color} />
                              {category.category_name}
                            </span>
                          </TableCell>
                          <TableCell className="text-right tabular-nums">
                            {formatNumber(category.product_count)}
                          </TableCell>
                          <TableCell className="text-right tabular-nums">
                            {formatNumber(category.total_units)}
                          </TableCell>
                          <TableCell className="text-right tabular-nums">
                            {formatMoney(category.cost_value, currency)}
                          </TableCell>
                          <TableCell className="text-right text-muted-foreground tabular-nums">
                            {share.toFixed(1)}%
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            ) : null}
          </CardContent>
        </Card>

        <Card className="min-w-0">
          <CardHeader>
            <CardTitle>Stock Extremes</CardTitle>
            <CardDescription>Most and least stocked products on hand.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <ExtremeList title="Most stocked" items={most_stocked} />
            <div className="border-t border-border/70" />
            <ExtremeList title="Lowest stocked" items={lowest_stocked} />
          </CardContent>
        </Card>
      </div>

      <div className="space-y-3">
        <DataTable
          columns={columns}
          data={items}
          getRowKey={(product) => product.product_id}
          ariaLabel="Inventory valuation table"
          loading={reportQuery.isLoading}
          empty={
            <EmptyState
              icon={Package}
              title={hasFilters ? "No products match these filters" : "No products yet"}
              description={
                hasFilters
                  ? "Try a different search or clear the category filter."
                  : "Create products and record stock to build the valuation report."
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
        <Pagination
          page={report.page}
          pages={report.pages}
          total={report.total}
          pageSize={report.page_size}
          onPageChange={(nextPage) => setParams({ page: String(nextPage) })}
        />
      </div>
        </div>
      )}
    </div>
  );
}
