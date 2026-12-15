import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowLeftRight,
  ArrowRight,
  BarChart3,
  CheckCircle2,
  Package,
  PackagePlus,
  PackageX,
  RefreshCw,
  Tags,
  TrendingDown,
  TrendingUp,
  Wallet,
} from "lucide-react";
import { Link } from "react-router-dom";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { EmptyState } from "@/components/common/EmptyState";
import { ErrorState } from "@/components/common/ErrorState";
import { KpiCard } from "@/components/common/KpiCard";
import { Money } from "@/components/common/Money";
import { PageHeader } from "@/components/common/PageHeader";
import { StatusBadge } from "@/components/common/StatusBadge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { StockMovementSheet } from "@/features/movements/components/StockMovementSheet";
import { useAuth } from "@/hooks/use-auth";
import {
  formatCompactMoney,
  formatDateTime,
  formatMoney,
  formatNumber,
  formatShortDate,
  movementTypeLabel,
  movementTypeTone,
} from "@/lib/format";
import { canManage } from "@/lib/permissions";
import { dashboardApi } from "@/services/dashboard";
import type { MovementType } from "@/types/api";

const TOOLTIP_STYLE = {
  backgroundColor: "var(--popover)",
  border: "1px solid var(--border)",
  borderRadius: "8px",
  color: "var(--popover-foreground)",
  fontSize: "12px",
};

const AXIS_TICK = { fill: "var(--muted-foreground)", fontSize: 12 };

export function DashboardPage() {
  const { user } = useAuth();
  const currency = user?.currency ?? "USD";
  const [movementOpen, setMovementOpen] = useState(false);
  const [movementType, setMovementType] = useState<MovementType>("in");

  const dashboardQuery = useQuery({
    queryKey: ["dashboard", 30],
    queryFn: () => dashboardApi.get(30),
  });

  const openMovement = (type: MovementType) => {
    setMovementType(type);
    setMovementOpen(true);
  };

  if (dashboardQuery.isLoading) {
    return <DashboardSkeleton />;
  }
  if (dashboardQuery.isError || !dashboardQuery.data) {
    return (
      <div className="space-y-6">
        <PageHeader title="Dashboard" description="Inventory health at a glance." />
        <ErrorState
          title="Dashboard could not be loaded"
          message="The inventory summary is unavailable right now."
          onRetry={() => void dashboardQuery.refetch()}
        />
      </div>
    );
  }

  const { kpis, charts, recent_transactions, low_stock_products, recently_added_products } =
    dashboardQuery.data;
  const manage = canManage(user?.role);
  const movementTotals = charts.movement_overview.reduce(
    (totals, point) => ({
      stockIn: totals.stockIn + point.in_count,
      stockOut: totals.stockOut + point.out_count,
      adjustments: totals.adjustments + point.adjustment_count,
    }),
    { stockIn: 0, stockOut: 0, adjustments: 0 },
  );
  const hasMovementOverview =
    movementTotals.stockIn + movementTotals.stockOut + movementTotals.adjustments > 0;
  const flowTotals = charts.stock_in_vs_out.reduce(
    (totals, point) => ({
      stockIn: totals.stockIn + point.in_quantity,
      stockOut: totals.stockOut + point.out_quantity,
    }),
    { stockIn: 0, stockOut: 0 },
  );
  const hasFlowActivity = flowTotals.stockIn + flowTotals.stockOut > 0;
  const categoryMixLabel = charts.products_by_category
    .map((entry) => `${entry.category_name}: ${entry.product_count}`)
    .join(", ");
  const categoryValueLabel = charts.inventory_value_by_category
    .map(
      (entry) =>
        `${entry.category_name}: ${formatMoney(entry.stock_value, currency)}`,
    )
    .join(", ");

  return (
    <div className="space-y-6">
      <PageHeader
        title="Dashboard"
        description={`Inventory health for ${user?.organization_name ?? "your workspace"} — updated from live stock data.`}
        actions={
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void dashboardQuery.refetch()}
            disabled={dashboardQuery.isFetching}
          >
            <RefreshCw className={dashboardQuery.isFetching ? "animate-spin" : undefined} />
            Refresh
          </Button>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <KpiCard
          title="Total Products"
          value={formatNumber(kpis.total_products)}
          hint="Active in catalog"
          icon={Package}
        />
        <KpiCard
          title="Stock Value"
          value={formatMoney(kpis.total_stock_value, currency)}
          hint="At cost price"
          icon={Wallet}
          tone="success"
        />
        <KpiCard
          title="Low Stock Items"
          value={formatNumber(kpis.low_stock_items)}
          hint="At or below minimum"
          icon={AlertTriangle}
          tone="warning"
        />
        <KpiCard
          title="Out of Stock"
          value={formatNumber(kpis.out_of_stock)}
          hint="Needs replenishment"
          icon={PackageX}
          tone="danger"
        />
        <KpiCard
          title="Total Categories"
          value={formatNumber(kpis.total_categories)}
          hint="Used to organize stock"
          icon={Tags}
        />
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <Card className="min-w-0 xl:col-span-2">
          <CardHeader>
            <CardTitle>Stock Movement Overview</CardTitle>
            <CardDescription>
              Number of stock operations per day over the last 30 days.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {!hasMovementOverview ? (
              <EmptyState
                icon={ArrowLeftRight}
                title="No stock activity yet"
                description="Stock-in, stock-out, and adjustment movements will appear here."
              />
            ) : (
              <div
                className="h-[280px] w-full"
                role="img"
                aria-label={`Stock movement overview over the last 30 days: ${movementTotals.stockIn} stock-in operations, ${movementTotals.stockOut} stock-out operations, ${movementTotals.adjustments} adjustments.`}
              >
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={charts.movement_overview} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                    <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 3" />
                    <XAxis
                      dataKey="date"
                      tickFormatter={formatShortDate}
                      tick={AXIS_TICK}
                      axisLine={false}
                      tickLine={false}
                      minTickGap={28}
                    />
                    <YAxis allowDecimals={false} tick={AXIS_TICK} axisLine={false} tickLine={false} />
                    <Tooltip
                      contentStyle={TOOLTIP_STYLE}
                      labelFormatter={(label) => formatShortDate(String(label))}
                    />
                    <Legend wrapperStyle={{ fontSize: 12 }} iconType="circle" iconSize={8} />
                    <Area
                      type="monotone"
                      dataKey="in_count"
                      name="Stock In"
                      stroke="var(--chart-2)"
                      fill="var(--chart-2)"
                      fillOpacity={0.14}
                      strokeWidth={2}
                      isAnimationActive={false}
                    />
                    <Area
                      type="monotone"
                      dataKey="out_count"
                      name="Stock Out"
                      stroke="var(--chart-4)"
                      fill="var(--chart-4)"
                      fillOpacity={0.12}
                      strokeWidth={2}
                      strokeDasharray="6 3"
                      isAnimationActive={false}
                    />
                    <Area
                      type="monotone"
                      dataKey="adjustment_count"
                      name="Adjustments"
                      stroke="var(--chart-3)"
                      fill="var(--chart-3)"
                      fillOpacity={0.1}
                      strokeWidth={2}
                      strokeDasharray="2 3"
                      isAnimationActive={false}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="min-w-0">
          <CardHeader>
            <CardTitle>Products by Category</CardTitle>
            <CardDescription>Active product mix across categories.</CardDescription>
          </CardHeader>
          <CardContent>
            {charts.products_by_category.length === 0 ? (
              <EmptyState
                icon={Tags}
                title="No categories yet"
                description="Create categories and products to see the distribution."
              />
            ) : (
              <div
                className="h-[280px] w-full"
                role="img"
                aria-label={`Products by category: ${categoryMixLabel}.`}
              >
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={charts.products_by_category}
                      dataKey="product_count"
                      nameKey="category_name"
                      innerRadius={62}
                      outerRadius={92}
                      paddingAngle={2}
                      stroke="var(--card)"
                      strokeWidth={2}
                      isAnimationActive={false}
                    >
                      {charts.products_by_category.map((entry) => (
                        <Cell key={entry.category_id} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={TOOLTIP_STYLE}
                      formatter={(value, name) => [`${String(value)} products`, String(name)]}
                    />
                    <Legend wrapperStyle={{ fontSize: 12 }} iconType="circle" iconSize={8} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <Card className="min-w-0 xl:col-span-2">
          <CardHeader>
            <CardTitle>Stock In vs Stock Out</CardTitle>
            <CardDescription>Units received and written off per day.</CardDescription>
          </CardHeader>
          <CardContent>
            {!hasFlowActivity ? (
              <EmptyState
                icon={ArrowLeftRight}
                title="No stock in or out yet"
                description="Units received and written off will appear here."
              />
            ) : (
              <div
                className="h-[280px] w-full"
                role="img"
                aria-label={`Stock in versus stock out over the last 30 days: ${flowTotals.stockIn} units in, ${flowTotals.stockOut} units out.`}
              >
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={charts.stock_in_vs_out} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                    <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 3" />
                    <XAxis
                      dataKey="date"
                      tickFormatter={formatShortDate}
                      tick={AXIS_TICK}
                      axisLine={false}
                      tickLine={false}
                      minTickGap={28}
                    />
                    <YAxis allowDecimals={false} tick={AXIS_TICK} axisLine={false} tickLine={false} />
                    <Tooltip
                      contentStyle={TOOLTIP_STYLE}
                      labelFormatter={(label) => formatShortDate(String(label))}
                      cursor={{ fill: "var(--muted)", opacity: 0.4 }}
                    />
                    <Legend wrapperStyle={{ fontSize: 12 }} iconType="circle" iconSize={8} />
                    <Bar dataKey="in_quantity" name="Stock In" fill="var(--chart-2)" radius={[4, 4, 0, 0]} maxBarSize={14} isAnimationActive={false} />
                    <Bar dataKey="out_quantity" name="Stock Out" fill="var(--chart-4)" radius={[4, 4, 0, 0]} maxBarSize={14} isAnimationActive={false} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="min-w-0">
          <CardHeader>
            <CardTitle>Inventory Value</CardTitle>
            <CardDescription>Stock value at cost, grouped by category.</CardDescription>
          </CardHeader>
          <CardContent>
            {charts.inventory_value_by_category.length === 0 ? (
              <EmptyState
                icon={Wallet}
                title="No inventory value yet"
                description="Add products with stock to see value by category."
              />
            ) : (
              <div
                className="h-[280px] w-full"
                role="img"
                aria-label={`Inventory value by category: ${categoryValueLabel}.`}
              >
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={charts.inventory_value_by_category}
                    layout="vertical"
                    margin={{ top: 4, right: 12, left: 0, bottom: 4 }}
                  >
                    <CartesianGrid horizontal={false} stroke="var(--border)" strokeDasharray="3 3" />
                    <XAxis
                      type="number"
                      tickFormatter={(value) => formatCompactMoney(Number(value), currency)}
                      tick={AXIS_TICK}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      type="category"
                      dataKey="category_name"
                      width={92}
                      tick={AXIS_TICK}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      contentStyle={TOOLTIP_STYLE}
                      cursor={{ fill: "var(--muted)", opacity: 0.4 }}
                      formatter={(value) => [formatMoney(Number(value), currency), "Stock value"]}
                    />
                    <Bar dataKey="stock_value" name="Stock value" radius={[0, 4, 4, 0]} barSize={18} isAnimationActive={false}>
                      {charts.inventory_value_by_category.map((entry) => (
                        <Cell key={entry.category_id} fill={entry.color} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader className="flex-row items-center justify-between">
            <div className="space-y-1">
              <CardTitle>Recent Transactions</CardTitle>
              <CardDescription>The latest stock movements across your workspace.</CardDescription>
            </div>
            <Button asChild variant="ghost" size="sm">
              <Link to="/stock-movements">
                View all
                <ArrowRight />
              </Link>
            </Button>
          </CardHeader>
          <CardContent>
            {recent_transactions.length === 0 ? (
              <EmptyState
                icon={ArrowLeftRight}
                title="No stock movements yet"
                description="Record your first stock-in or create a product with initial stock."
                action={
                  manage ? (
                    <Button type="button" size="sm" onClick={() => openMovement("in")}>
                      <PackagePlus />
                      Receive stock
                    </Button>
                  ) : undefined
                }
              />
            ) : (
              <ul className="divide-y divide-border/70">
                {recent_transactions.map((movement) => (
                  <li key={movement.id} className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                    <div className="flex min-w-0 items-center gap-3">
                      <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                        <ArrowLeftRight className="size-4" />
                      </div>
                      <div className="min-w-0">
                        <Link
                          to={`/products/${movement.product.id}`}
                          className="block truncate text-sm font-medium text-foreground hover:text-primary-text"
                        >
                          {movement.product.name}
                        </Link>
                        <p className="truncate text-xs text-muted-foreground">
                          {movement.product.sku} · {movement.reason} · {movement.created_by.full_name}
                        </p>
                      </div>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1">
                      <Badge variant={movementTypeTone(movement.movement_type)}>
                        {movementTypeLabel(movement.movement_type)}
                      </Badge>
                      <p className="text-xs text-muted-foreground tabular-nums">
                        {movement.previous_quantity} → {movement.new_quantity} ·{" "}
                        {formatDateTime(movement.created_at, user?.timezone)}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Quick Actions</CardTitle>
            <CardDescription>Jump straight into common inventory tasks.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {manage ? (
              <>
                <Button asChild variant="outline" className="w-full justify-start">
                  <Link to="/products/new">
                    <PackagePlus />
                    Add product
                  </Link>
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  className="w-full justify-start"
                  onClick={() => openMovement("in")}
                >
                  <TrendingUp className="text-success" />
                  Receive stock
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  className="w-full justify-start"
                  onClick={() => openMovement("out")}
                >
                  <TrendingDown className="text-destructive-text" />
                  Write off stock
                </Button>
              </>
            ) : null}
            <Button asChild variant="outline" className="w-full justify-start">
              <Link to="/alerts">
                <AlertTriangle className="text-warning" />
                Review stock alerts
              </Link>
            </Button>
            <Button asChild variant="outline" className="w-full justify-start">
              <Link to="/stock-movements">
                <ArrowLeftRight />
                Browse stock history
              </Link>
            </Button>
            <Button asChild variant="outline" className="w-full justify-start">
              <Link to="/reports">
                <BarChart3 />
                Open reports
              </Link>
            </Button>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader className="flex-row items-center justify-between">
            <div className="space-y-1">
              <CardTitle>Low Stock Products</CardTitle>
              <CardDescription>Products at or below their minimum stock level.</CardDescription>
            </div>
            <Button asChild variant="ghost" size="sm">
              <Link to="/alerts">
                View alerts
                <ArrowRight />
              </Link>
            </Button>
          </CardHeader>
          <CardContent>
            {low_stock_products.length === 0 ? (
              <div className="flex flex-col items-center gap-2 py-8 text-center">
                <div className="flex size-10 items-center justify-center rounded-lg bg-success/10 text-success">
                  <CheckCircle2 className="size-5" />
                </div>
                <p className="text-sm font-medium">All products are above their minimum levels</p>
                <p className="text-xs text-muted-foreground">You are good to go.</p>
              </div>
            ) : (
              <ul className="divide-y divide-border/70">
                {low_stock_products.map((product) => (
                  <li key={product.id} className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                    <div className="min-w-0">
                      <Link
                        to={`/products/${product.id}`}
                        className="block truncate text-sm font-medium hover:text-primary-text"
                      >
                        {product.name}
                      </Link>
                      <p className="truncate text-xs text-muted-foreground">
                        {product.sku} · {product.quantity} on hand · min {product.min_stock}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-3">
                      <span className="text-xs text-muted-foreground tabular-nums">
                        <Money value={product.total_value} />
                      </span>
                      <StatusBadge status={product.status} />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex-row items-center justify-between">
            <div className="space-y-1">
              <CardTitle>Recently Added Products</CardTitle>
              <CardDescription>The newest additions to your catalog.</CardDescription>
            </div>
            <Button asChild variant="ghost" size="sm">
              <Link to="/products">
                View all
                <ArrowRight />
              </Link>
            </Button>
          </CardHeader>
          <CardContent>
            {recently_added_products.length === 0 ? (
              <EmptyState
                icon={Package}
                title="No products yet"
                description="Create your first product to start tracking stock."
                action={
                  manage ? (
                    <Button asChild size="sm">
                      <Link to="/products/new">
                        <PackagePlus />
                        Add product
                      </Link>
                    </Button>
                  ) : undefined
                }
              />
            ) : (
              <ul className="divide-y divide-border/70">
                {recently_added_products.map((product) => (
                  <li key={product.id} className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                    <div className="min-w-0">
                      <Link
                        to={`/products/${product.id}`}
                        className="block truncate text-sm font-medium hover:text-primary-text"
                      >
                        {product.name}
                      </Link>
                      <p className="truncate text-xs text-muted-foreground">
                        {product.sku} · {product.category.name}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-3">
                      <span className="text-sm font-medium tabular-nums">{product.quantity}</span>
                      <StatusBadge status={product.status} />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      <StockMovementSheet
        open={movementOpen}
        onOpenChange={setMovementOpen}
        defaultType={movementType}
      />
    </div>
  );
}

function DashboardSkeleton() {
  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-4 w-80" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        {Array.from({ length: 5 }).map((_, index) => (
          <Skeleton key={index} className="h-[104px] rounded-xl" />
        ))}
      </div>
      <div className="grid gap-4 xl:grid-cols-3">
        <Skeleton className="h-[380px] rounded-xl xl:col-span-2" />
        <Skeleton className="h-[380px] rounded-xl" />
      </div>
      <div className="grid gap-4 xl:grid-cols-3">
        <Skeleton className="h-[380px] rounded-xl xl:col-span-2" />
        <Skeleton className="h-[380px] rounded-xl" />
      </div>
    </div>
  );
}
