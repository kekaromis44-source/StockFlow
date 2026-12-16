import { useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Archive,
  ArrowLeft,
  ArrowLeftRight,
  Calendar,
  FileText,
  Layers,
  Package,
  Pencil,
  RotateCcw,
  Tag,
  Truck,
  Wallet,
} from "lucide-react";
import { Link, useParams } from "react-router-dom";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/common/ConfirmDialog";
import { DataTable, type DataTableColumn } from "@/components/common/DataTable";
import { EmptyState } from "@/components/common/EmptyState";
import { ErrorState } from "@/components/common/ErrorState";
import { KpiCard } from "@/components/common/KpiCard";
import { Money } from "@/components/common/Money";
import { PageHeader } from "@/components/common/PageHeader";
import { Pagination } from "@/components/common/Pagination";
import { StatusBadge } from "@/components/common/StatusBadge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { StockMovementSheet } from "@/features/movements/components/StockMovementSheet";
import { useAuth } from "@/hooks/use-auth";
import { errorMessage } from "@/lib/api-client";
import {
  formatDateTime,
  formatMoney,
  formatNumber,
  movementTypeLabel,
  movementTypeTone,
  statusLabel,
} from "@/lib/format";
import { invalidateInventory } from "@/lib/invalidate";
import { canManage } from "@/lib/permissions";
import { movementsApi } from "@/services/movements";
import { productsApi } from "@/services/products";
import type { StockMovement } from "@/types/api";

const HISTORY_PAGE_SIZE = 6;

const STATUS_TONE = {
  in_stock: "success",
  low_stock: "warning",
  out_of_stock: "danger",
} as const;

export function ProductDetailPage() {
  const { productId } = useParams<{ productId: string }>();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const manage = canManage(user?.role);
  const timezone = user?.timezone;
  const currency = user?.currency ?? "USD";

  const [historyPage, setHistoryPage] = useState(1);
  const [movementOpen, setMovementOpen] = useState(false);
  const [archiveOpen, setArchiveOpen] = useState(false);

  const productQuery = useQuery({
    queryKey: ["product", productId],
    queryFn: () => productsApi.get(productId as string),
    enabled: Boolean(productId),
  });
  const product = productQuery.data;

  const historyQuery = useQuery({
    queryKey: ["movements", { product_id: productId, page: historyPage, page_size: HISTORY_PAGE_SIZE }],
    queryFn: () =>
      movementsApi.list({
        product_id: productId,
        page: historyPage,
        page_size: HISTORY_PAGE_SIZE,
      }),
    enabled: Boolean(productId) && productQuery.isSuccess,
  });

  const archiveMutation = useMutation({
    mutationFn: (id: string) => productsApi.archive(id),
    onSuccess: () => {
      toast.success("Product archived");
      invalidateInventory(queryClient);
      setArchiveOpen(false);
    },
    onError: (error) => {
      toast.error(errorMessage(error));
      setArchiveOpen(false);
    },
  });

  const restoreMutation = useMutation({
    mutationFn: (id: string) => productsApi.restore(id),
    onSuccess: () => {
      toast.success("Product restored");
      invalidateInventory(queryClient);
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  if (!productId) {
    return <ErrorState title="Product not found" message="The product link is invalid." />;
  }

  if (productQuery.isLoading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-9 w-72" />
        <Skeleton className="h-4 w-96" />
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 4 }).map((_, index) => (
            <Skeleton key={index} className="h-[104px] rounded-xl" />
          ))}
        </div>
        <div className="grid gap-4 lg:grid-cols-3">
          <Skeleton className="h-64 rounded-xl lg:col-span-2" />
          <Skeleton className="h-64 rounded-xl" />
        </div>
        <Skeleton className="h-80 rounded-xl" />
      </div>
    );
  }

  if (productQuery.isError || !product) {
    return (
      <div className="space-y-6">
        <PageHeader title="Product" description="Product details could not be loaded." />
        <ErrorState
          title="Product not found"
          message={errorMessage(productQuery.error)}
          onRetry={() => void productQuery.refetch()}
        />
        <Button asChild variant="outline">
          <Link to="/products">
            <ArrowLeft />
            Back to products
          </Link>
        </Button>
      </div>
    );
  }

  const historyColumns: DataTableColumn<StockMovement>[] = [
    {
      key: "date",
      header: "Date",
      render: (movement) => (
        <span className="text-muted-foreground">{formatDateTime(movement.created_at, timezone)}</span>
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
      render: (movement) => <span>{movement.reason}</span>,
    },
    {
      key: "user",
      header: "Recorded by",
      render: (movement) => (
        <span className="text-muted-foreground">{movement.created_by.full_name}</span>
      ),
    },
  ];

  const margin = Number(product.selling_price) - Number(product.cost_price);
  const isArchived = Boolean(product.archived_at);

  return (
    <div className="space-y-6">
      <PageHeader
        title={product.name}
        description={`${product.sku} · ${product.category.name}${product.supplier ? ` · ${product.supplier.company_name}` : ""}`}
        actions={
          <>
            <Button asChild variant="outline">
              <Link to="/products">
                <ArrowLeft />
                All products
              </Link>
            </Button>
            {manage ? (
              <>
                <Button asChild variant="outline">
                  <Link to={`/products/${product.id}/edit`}>
                    <Pencil />
                    Edit
                  </Link>
                </Button>
                <Button type="button" onClick={() => setMovementOpen(true)} disabled={isArchived}>
                  <ArrowLeftRight />
                  Adjust stock
                </Button>
                {isArchived ? (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => restoreMutation.mutate(product.id)}
                    disabled={restoreMutation.isPending}
                  >
                    <RotateCcw />
                    Restore
                  </Button>
                ) : (
                  <Button type="button" variant="outline" onClick={() => setArchiveOpen(true)}>
                    <Archive />
                    Archive
                  </Button>
                )}
              </>
            ) : null}
          </>
        }
      />

      {isArchived ? (
        <div className="flex items-start gap-3 rounded-xl border border-warning/30 bg-warning/8 px-4 py-3 text-sm">
          <Archive className="mt-0.5 size-4 shrink-0 text-warning" />
          <div>
            <p className="font-medium text-foreground">This product is archived</p>
            <p className="text-muted-foreground">
              It is hidden from stock operations, alerts, and the default product list. Archived since{" "}
              {formatDateTime(product.archived_at, timezone)}. Restore it to start moving stock again.
            </p>
          </div>
        </div>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          title="On Hand"
          value={formatNumber(product.quantity)}
          hint={statusLabel(product.status)}
          icon={Package}
          tone={STATUS_TONE[product.status]}
        />
        <KpiCard
          title="Minimum Stock"
          value={formatNumber(product.min_stock)}
          hint={product.quantity <= product.min_stock ? "Reorder point reached" : "Healthy buffer"}
          icon={Layers}
          tone={product.status === "in_stock" ? "default" : "warning"}
        />
        <KpiCard
          title="Unit Cost"
          value={formatMoney(product.cost_price, currency)}
          hint="Used for stock valuation"
          icon={Tag}
        />
        <KpiCard
          title="Stock Value"
          value={formatMoney(product.total_value, currency)}
          hint="Quantity × unit cost"
          icon={Wallet}
          tone="success"
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Product details</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-4 text-sm sm:grid-cols-2">
              <InfoRow icon={Tag} label="Category">
                <span className="flex items-center gap-2">
                  <span
                    className="size-2.5 rounded-full"
                    style={{ backgroundColor: product.category.color }}
                  />
                  {product.category.name}
                </span>
              </InfoRow>
              <InfoRow icon={Truck} label="Supplier">
                {product.supplier ? (
                  <Link
                    to={`/suppliers/${product.supplier.id}`}
                    className="text-primary-text hover:underline"
                  >
                    {product.supplier.company_name}
                  </Link>
                ) : (
                  "—"
                )}
              </InfoRow>
              <InfoRow icon={FileText} label="Barcode">
                {product.barcode ? <span className="font-mono text-xs">{product.barcode}</span> : "—"}
              </InfoRow>
              <InfoRow icon={Calendar} label="Last updated">
                {formatDateTime(product.updated_at, timezone)}
              </InfoRow>
            </div>
            <div className="border-t border-border pt-4">
              <p className="mb-1.5 text-xs text-muted-foreground">Description</p>
              <p className="text-sm leading-relaxed whitespace-pre-wrap text-foreground">
                {product.description || "No description provided."}
              </p>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Pricing & status</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div className="flex items-center justify-between gap-3">
              <span className="text-muted-foreground">Status</span>
              <StatusBadge status={product.status} />
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-muted-foreground">Cost price</span>
              <Money value={product.cost_price} className="font-medium" />
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-muted-foreground">Selling price</span>
              <Money value={product.selling_price} className="font-medium" />
            </div>
            <div className="flex items-center justify-between gap-3 border-t border-border pt-3">
              <span className="text-muted-foreground">Margin per unit</span>
              <span
                className={
                  margin >= 0
                    ? "font-medium text-success tabular-nums"
                    : "font-medium text-destructive-text tabular-nums"
                }
              >
                {formatMoney(margin, currency)}
              </span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-muted-foreground">Created</span>
              <span className="text-right text-muted-foreground">
                {formatDateTime(product.created_at, timezone)}
              </span>
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Stock history</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {historyQuery.isError ? (
            <ErrorState
              message={errorMessage(historyQuery.error)}
              onRetry={() => void historyQuery.refetch()}
            />
          ) : (
            <>
              <DataTable
                columns={historyColumns}
                data={historyQuery.data?.items ?? []}
                getRowKey={(movement) => movement.id}
                ariaLabel="Product movement history table"
                loading={historyQuery.isLoading}
                empty={
                  <EmptyState
                    icon={ArrowLeftRight}
                    title="No stock movements yet"
                    description={
                      manage
                        ? "Receive stock or record an adjustment to start the movement history."
                        : "Stock movements for this product will appear here."
                    }
                    action={
                      manage && !isArchived ? (
                        <Button type="button" size="sm" onClick={() => setMovementOpen(true)}>
                          <ArrowLeftRight />
                          Adjust stock
                        </Button>
                      ) : undefined
                    }
                  />
                }
              />
              {historyQuery.data ? (
                <Pagination
                  page={historyQuery.data.page}
                  pages={historyQuery.data.pages}
                  total={historyQuery.data.total}
                  pageSize={historyQuery.data.page_size}
                  onPageChange={setHistoryPage}
                />
              ) : null}
            </>
          )}
        </CardContent>
      </Card>

      <StockMovementSheet
        open={movementOpen}
        onOpenChange={setMovementOpen}
        defaultProductId={product.id}
        defaultType="in"
      />

      <ConfirmDialog
        open={archiveOpen}
        onOpenChange={setArchiveOpen}
        title="Archive product?"
        description={`“${product.name}” will be hidden from stock operations, alerts, and the default product list. Products can only be archived when stock is zero. You can restore it later.`}
        confirmLabel="Archive product"
        isPending={archiveMutation.isPending}
        onConfirm={() => archiveMutation.mutate(product.id)}
      />
    </div>
  );
}

interface InfoRowProps {
  icon: typeof Tag;
  label: string;
  children: ReactNode;
}

function InfoRow({ icon: Icon, label, children }: InfoRowProps) {
  return (
    <div className="flex gap-3">
      <div className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
        <Icon className="size-4" />
      </div>
      <div className="min-w-0 space-y-0.5">
        <p className="text-xs text-muted-foreground">{label}</p>
        <div className="break-words text-foreground">{children}</div>
      </div>
    </div>
  );
}
