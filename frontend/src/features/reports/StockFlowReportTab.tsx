import { useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import {
  ArrowLeftRight,
  Download,
  Scale,
  SlidersHorizontal,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import { toast } from "sonner";
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { EmptyState } from "@/components/common/EmptyState";
import { ErrorState } from "@/components/common/ErrorState";
import { KpiCard } from "@/components/common/KpiCard";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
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
  ClearableProductPicker,
  DateRangeFields,
  REPORT_AXIS_TICK,
  REPORT_TOOLTIP_STYLE,
  ReportSkeleton,
} from "@/features/reports/shared";
import { useAuth } from "@/hooks/use-auth";
import { useCategoryOptions } from "@/hooks/use-options";
import { pickOption, useUrlParams } from "@/hooks/use-url-params";
import { errorMessage, triggerBlobDownload } from "@/lib/api-client";
import {
  formatNumber,
  formatShortDate,
} from "@/lib/format";
import { cn } from "@/lib/utils";
import { reportsApi } from "@/services/reports";
import type { ReportInterval } from "@/types/api";

const STOCK_FLOW_DEFAULTS = {
  date_from: "",
  date_to: "",
  interval: "day",
  category_id: "",
  product_id: "",
};

const INTERVAL_VALUES = ["day", "week", "month"] as const;

function isoDate(date: Date, timezone: string): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const value = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? "";
  return `${value("year")}-${value("month")}-${value("day")}`;
}

function initialRange(days: number, timezone: string): { from: string; to: string } {
  const today = isoDate(new Date(), timezone);
  const [year, month, day] = today.split("-").map(Number);
  const from = new Date(Date.UTC(year, month - 1, day - (days - 1)));
  return { from: from.toISOString().slice(0, 10), to: today };
}

function periodLabel(value: string, interval: ReportInterval): string {
  if (interval === "month") {
    const date = new Date(`${value}T00:00:00Z`);
    if (Number.isNaN(date.getTime())) return value;
    return new Intl.DateTimeFormat("en-US", {
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    }).format(date);
  }
  return formatShortDate(value);
}

export function StockFlowReportTab() {
  const { user } = useAuth();
  const timezone = user?.timezone ?? "UTC";
  const categoriesQuery = useCategoryOptions();
  const [defaultRange] = useState(() => initialRange(30, timezone));
  const [params, setParams] = useUrlParams(STOCK_FLOW_DEFAULTS);
  const [exporting, setExporting] = useState(false);

  const dateFrom = params.date_from || defaultRange.from;
  const dateTo = params.date_to || defaultRange.to;
  const interval: ReportInterval = pickOption(params.interval, INTERVAL_VALUES, "day");
  const categoryId = params.category_id;
  const productId = params.product_id;

  const filters = {
    date_from: dateFrom || undefined,
    date_to: dateTo || undefined,
    interval,
    category_id: categoryId || undefined,
    product_id: productId || undefined,
  };

  const reportQuery = useQuery({
    queryKey: ["reports", "stock-flow", filters],
    queryFn: () => reportsApi.stockFlow(filters),
    placeholderData: keepPreviousData,
  });

  const handleExport = async () => {
    setExporting(true);
    try {
      const blob = await reportsApi.exportStockFlow(filters);
      triggerBlobDownload(blob, `stock-flow-report-${new Date().toISOString().slice(0, 10)}.csv`);
      toast.success("Stock flow report exported");
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setExporting(false);
    }
  };

  const clearFilters = () => {
    setParams({
      date_from: "",
      date_to: "",
      interval: "day",
      category_id: "",
      product_id: "",
    });
  };

  const hasFilters =
    dateFrom !== defaultRange.from ||
    dateTo !== defaultRange.to ||
    interval !== "day" ||
    Boolean(categoryId) ||
    Boolean(productId);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 xl:flex-row xl:items-center">
        <div className="flex flex-wrap items-center gap-2">
          <DateRangeFields
            from={dateFrom}
            to={dateTo}
            onFromChange={(value) => setParams({ date_from: value })}
            onToChange={(value) => setParams({ date_to: value })}
          />
          <Select value={interval} onValueChange={(value) => setParams({ interval: value })}>
            <SelectTrigger className="w-[140px]" aria-label="Group stock flow by">
              <SelectValue placeholder="Interval" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="day">Daily</SelectItem>
              <SelectItem value="week">Weekly</SelectItem>
              <SelectItem value="month">Monthly</SelectItem>
            </SelectContent>
          </Select>
          <Select
            value={categoryId || "all"}
            onValueChange={(value) =>
              setParams({ category_id: value === "all" ? "" : value })
            }
          >
            <SelectTrigger className="w-[170px]" aria-label="Filter stock flow by category">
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
            onChange={(value) => setParams({ product_id: value })}
          />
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
          title="Stock flow report could not be loaded"
          message={errorMessage(reportQuery.error)}
          onRetry={() => void reportQuery.refetch()}
        />
      ) : (
        (() => {
          const { summary, series, by_category, date_from, date_to } = reportQuery.data;
          const chartData = series.map((point) => ({
            ...point,
            period_label: periodLabel(point.period, interval),
          }));
          const empty = summary.total_movements === 0;

          return (
            <div
              className={cn(
                "space-y-6 transition-opacity duration-150",
                reportQuery.isFetching && "opacity-60",
              )}
              aria-busy={reportQuery.isFetching || undefined}
            >
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
                <KpiCard
                  title="Stock In"
                  value={formatNumber(summary.total_in_quantity)}
                  hint={`${summary.in_movements} movements`}
                  icon={TrendingUp}
                  tone="success"
                />
                <KpiCard
                  title="Stock Out"
                  value={formatNumber(summary.total_out_quantity)}
                  hint={`${summary.out_movements} movements`}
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
                <KpiCard
                  title="Adjustments"
                  value={
                    summary.total_adjustment_delta > 0
                      ? `+${formatNumber(summary.total_adjustment_delta)}`
                      : formatNumber(summary.total_adjustment_delta)
                  }
                  hint={`${summary.adjustment_movements} count corrections`}
                  icon={SlidersHorizontal}
                  tone="warning"
                />
                <KpiCard
                  title="Movements"
                  value={formatNumber(summary.total_movements)}
                  hint={`${formatShortDate(date_from)} – ${formatShortDate(date_to)}`}
                  icon={ArrowLeftRight}
                />
              </div>

              <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
                <Card className="min-w-0 xl:col-span-2">
                  <CardHeader>
                    <CardTitle>Stock Flow Over Time</CardTitle>
                    <CardDescription>
                      Units received, written off, and the net change per {interval}.
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    {empty ? (
                      <EmptyState
                        icon={ArrowLeftRight}
                        title="No stock activity in this period"
                        description="Adjust the date range, category, or product filter to see movements."
                      />
                    ) : (
                      <div
                        className="h-[320px] w-full"
                        role="img"
                        aria-label={`Stock flow from ${formatShortDate(date_from)} to ${formatShortDate(date_to)}: ${summary.total_in_quantity} units in, ${summary.total_out_quantity} units out, ${summary.adjustment_movements} adjustments.`}
                      >
                        <ResponsiveContainer width="100%" height="100%">
                          <ComposedChart
                            data={chartData}
                            margin={{ top: 8, right: 8, left: -14, bottom: 0 }}
                          >
                            <CartesianGrid
                              vertical={false}
                              stroke="var(--border)"
                              strokeDasharray="3 3"
                            />
                            <XAxis
                              dataKey="period_label"
                              tick={REPORT_AXIS_TICK}
                              axisLine={false}
                              tickLine={false}
                              minTickGap={24}
                            />
                            <YAxis
                              allowDecimals={false}
                              tick={REPORT_AXIS_TICK}
                              axisLine={false}
                              tickLine={false}
                            />
                            <Tooltip
                              contentStyle={REPORT_TOOLTIP_STYLE}
                              cursor={{ fill: "var(--muted)", opacity: 0.4 }}
                              formatter={(value, name) => {
                                const labels: Record<string, string> = {
                                  stock_in: "Stock In",
                                  stock_out: "Stock Out",
                                  net: "Net Change",
                                };
                                return [
                                  formatNumber(Number(value)),
                                  labels[String(name)] ?? String(name),
                                ];
                              }}
                            />
                            <Legend
                              wrapperStyle={{ fontSize: 12 }}
                              iconType="circle"
                              iconSize={8}
                              formatter={(value) => {
                                const labels: Record<string, string> = {
                                  stock_in: "Stock In",
                                  stock_out: "Stock Out",
                                  net: "Net Change",
                                };
                                return labels[String(value)] ?? String(value);
                              }}
                            />
                            <Bar
                              dataKey="stock_in"
                              name="stock_in"
                              fill="var(--chart-2)"
                              radius={[4, 4, 0, 0]}
                              maxBarSize={16}
                              isAnimationActive={false}
                            />
                            <Bar
                              dataKey="stock_out"
                              name="stock_out"
                              fill="var(--chart-4)"
                              radius={[4, 4, 0, 0]}
                              maxBarSize={16}
                              isAnimationActive={false}
                            />
                            <Line
                              type="monotone"
                              dataKey="net"
                              name="net"
                              stroke="var(--chart-1)"
                              strokeWidth={2}
                              dot={false}
                              isAnimationActive={false}
                            />
                          </ComposedChart>
                        </ResponsiveContainer>
                      </div>
                    )}
                  </CardContent>
                </Card>

                <Card className="min-w-0">
                  <CardHeader>
                    <CardTitle>Flow by Category</CardTitle>
                    <CardDescription>Where stock entered and left.</CardDescription>
                  </CardHeader>
                  <CardContent>
                    {by_category.length === 0 ? (
                      <EmptyState
                        icon={ArrowLeftRight}
                        title="No category activity"
                        description="No stock movements match this period."
                      />
                    ) : (
                      <div className="overflow-x-auto">
                        <Table>
                          <TableHeader>
                            <TableRow className="hover:bg-transparent">
                              <TableHead>Category</TableHead>
                              <TableHead className="text-right">In</TableHead>
                              <TableHead className="text-right">Out</TableHead>
                              <TableHead className="text-right">Adjustment</TableHead>
                              <TableHead className="text-right">Net</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {by_category.map((category) => (
                              <TableRow key={category.category_id}>
                                <TableCell>
                                  <span className="inline-flex items-center gap-2">
                                    <CategoryDot color={category.color} />
                                    <span className="max-w-32 truncate font-medium">
                                      {category.category_name}
                                    </span>
                                  </span>
                                </TableCell>
                                <TableCell className="text-right text-success tabular-nums">
                                  {formatNumber(category.stock_in)}
                                </TableCell>
                                <TableCell className="text-right text-destructive-text tabular-nums">
                                  {formatNumber(category.stock_out)}
                                </TableCell>
                                <TableCell className="text-right tabular-nums">
                                  {category.adjustment_delta > 0
                                    ? `+${formatNumber(category.adjustment_delta)}`
                                    : formatNumber(category.adjustment_delta)}
                                </TableCell>
                                <TableCell className="text-right font-medium tabular-nums">
                                  {category.net > 0
                                    ? `+${formatNumber(category.net)}`
                                    : formatNumber(category.net)}
                                </TableCell>
                              </TableRow>
                            ))}
                          </TableBody>
                        </Table>
                      </div>
                    )}
                  </CardContent>
                </Card>
              </div>

              {!empty ? (
                <Card>
                  <CardHeader>
                    <CardTitle>Period Breakdown</CardTitle>
                    <CardDescription>
                      {series.length} {interval}
                      {series.length === 1 ? "" : "s"} from {formatShortDate(date_from)} to{" "}
                      {formatShortDate(date_to)}.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="px-0">
                    <div className="max-h-80 overflow-y-auto">
                      <Table>
                        <TableHeader>
                          <TableRow className="hover:bg-transparent">
                            <TableHead>Period</TableHead>
                            <TableHead className="text-right">Stock In</TableHead>
                            <TableHead className="text-right">Stock Out</TableHead>
                            <TableHead className="text-right">Adjustment</TableHead>
                            <TableHead className="text-right">Net</TableHead>
                            <TableHead className="text-right">Movements</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {series.map((point) => (
                            <TableRow key={point.period}>
                              <TableCell className="font-medium">
                                {periodLabel(point.period, interval)}
                              </TableCell>
                              <TableCell className="text-right text-success tabular-nums">
                                {formatNumber(point.stock_in)}
                              </TableCell>
                              <TableCell className="text-right text-destructive-text tabular-nums">
                                {formatNumber(point.stock_out)}
                              </TableCell>
                              <TableCell className="text-right tabular-nums">
                                {point.adjustment_delta > 0
                                  ? `+${formatNumber(point.adjustment_delta)}`
                                  : formatNumber(point.adjustment_delta)}
                              </TableCell>
                              <TableCell className="text-right font-medium tabular-nums">
                                {point.net > 0 ? `+${formatNumber(point.net)}` : formatNumber(point.net)}
                              </TableCell>
                              <TableCell className="text-right text-muted-foreground tabular-nums">
                                {formatNumber(
                                  point.in_movements +
                                    point.out_movements +
                                    point.adjustment_movements,
                                )}
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                  </CardContent>
                </Card>
              ) : null}
            </div>
          );
        })()
      )}
    </div>
  );
}
