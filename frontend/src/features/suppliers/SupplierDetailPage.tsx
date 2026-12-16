import { useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  ArrowLeftRight,
  FileText,
  Mail,
  MapPin,
  Package,
  Pencil,
  Phone,
  UserRound,
  Wallet,
} from "lucide-react";
import { Link, useParams } from "react-router-dom";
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
import { SupplierFormDialog } from "@/features/suppliers/SupplierFormDialog";
import { useAuth } from "@/hooks/use-auth";
import { parsePage, useUrlParams } from "@/hooks/use-url-params";
import { errorMessage } from "@/lib/api-client";
import { formatDateTime, formatMoney, formatNumber } from "@/lib/format";
import { invalidateInventory } from "@/lib/invalidate";
import { canManage } from "@/lib/permissions";
import { productsApi } from "@/services/products";
import { suppliersApi } from "@/services/suppliers";
import type { Product, StockMovement } from "@/types/api";

const PAGE_SIZE = 5;
const SUPPLIER_DETAIL_DEFAULTS = { products_page: "1", stock_ins_page: "1" };

export function SupplierDetailPage() {
  const { supplierId } = useParams<{ supplierId: string }>();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const manage = canManage(user?.role);
  const timezone = user?.timezone;
  const currency = user?.currency ?? "USD";

  const [editOpen, setEditOpen] = useState(false);
  const [params, setParams] = useUrlParams(SUPPLIER_DETAIL_DEFAULTS);
  const productPage = parsePage(params.products_page);
  const stockInPage = parsePage(params.stock_ins_page);

  const supplierQuery = useQuery({
    queryKey: ["supplier", supplierId],
    queryFn: () => suppliersApi.get(supplierId as string),
    enabled: Boolean(supplierId),
  });
  const supplier = supplierQuery.data;

  const productsQuery = useQuery({
    queryKey: [
      "products",
      { supplier_id: supplierId, page: productPage, page_size: PAGE_SIZE, sort_by: "name", sort_order: "asc" },
    ],
    queryFn: () =>
      productsApi.list({
        supplier_id: supplierId,
        page: productPage,
        page_size: PAGE_SIZE,
        sort_by: "name",
        sort_order: "asc",
      }),
    enabled: Boolean(supplierId) && supplierQuery.isSuccess,
  });

  const stockInsQuery = useQuery({
    queryKey: ["supplier-stock-ins", supplierId, { page: stockInPage, page_size: PAGE_SIZE }],
    queryFn: () =>
      suppliersApi.stockIns(supplierId as string, {
        page: stockInPage,
        page_size: PAGE_SIZE,
      }),
    enabled: Boolean(supplierId) && supplierQuery.isSuccess,
  });

  if (!supplierId) {
    return <ErrorState title="Supplier not found" message="The supplier link is invalid." />;
  }

  if (supplierQuery.isLoading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-9 w-64" />
        <Skeleton className="h-4 w-80" />
        <div className="grid gap-4 sm:grid-cols-3">
          {Array.from({ length: 3 }).map((_, index) => (
            <Skeleton key={index} className="h-[104px] rounded-xl" />
          ))}
        </div>
        <Skeleton className="h-56 rounded-xl" />
        <Skeleton className="h-72 rounded-xl" />
      </div>
    );
  }

  if (supplierQuery.isError || !supplier) {
    return (
      <div className="space-y-6">
        <PageHeader title="Supplier" description="Supplier details could not be loaded." />
        <ErrorState
          title="Supplier not found"
          message={errorMessage(supplierQuery.error)}
          onRetry={() => void supplierQuery.refetch()}
        />
        <Button asChild variant="outline">
          <Link to="/suppliers">
            <ArrowLeft />
            Back to suppliers
          </Link>
        </Button>
      </div>
    );
  }

  const productColumns: DataTableColumn<Product>[] = [
    {
      key: "product",
      header: "Product",
      render: (product) => (
        <div className="min-w-0">
          <Link
            to={`/products/${product.id}`}
            className="font-medium text-foreground hover:text-primary-text"
          >
            {product.name}
          </Link>
          <p className="text-xs text-muted-foreground">{product.sku}</p>
        </div>
      ),
    },
    {
      key: "quantity",
      header: "On hand",
      render: (product) => <span className="tabular-nums">{formatNumber(product.quantity)}</span>,
    },
    {
      key: "min",
      header: "Min",
      render: (product) => <span className="tabular-nums text-muted-foreground">{product.min_stock}</span>,
    },
    {
      key: "cost",
      header: "Unit cost",
      render: (product) => <Money value={product.cost_price} className="text-muted-foreground" />,
    },
    {
      key: "value",
      header: "Stock value",
      render: (product) => <Money value={product.total_value} className="font-medium" />,
    },
    {
      key: "status",
      header: "Status",
      render: (product) => <StatusBadge status={product.status} />,
    },
  ];

  const stockInColumns: DataTableColumn<StockMovement>[] = [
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
            className="font-medium text-foreground hover:text-primary-text"
          >
            {movement.product.name}
          </Link>
          <p className="text-xs text-muted-foreground">{movement.product.sku}</p>
        </div>
      ),
    },
    {
      key: "quantity",
      header: "Received",
      render: (movement) => <Badge variant="success">+{movement.quantity}</Badge>,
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

  return (
    <div className="space-y-6">
      <PageHeader
        title={supplier.company_name}
        description={
          supplier.contact_person
            ? `${supplier.contact_person} · supplier since ${formatDateTime(supplier.created_at, timezone)}`
            : `Supplier since ${formatDateTime(supplier.created_at, timezone)}`
        }
        actions={
          <>
            <Button asChild variant="outline">
              <Link to="/suppliers">
                <ArrowLeft />
                All suppliers
              </Link>
            </Button>
            {manage ? (
              <Button type="button" onClick={() => setEditOpen(true)}>
                <Pencil />
                Edit supplier
              </Button>
            ) : null}
          </>
        }
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <KpiCard
          title="Active Products"
          value={formatNumber(supplier.product_count)}
          hint="Linked to this supplier"
          icon={Package}
        />
        <KpiCard
          title="Stock-In Operations"
          value={formatNumber(supplier.stock_in_count)}
          hint="Attributed to this supplier"
          icon={ArrowLeftRight}
          tone="success"
        />
        <KpiCard
          title="Product Stock Value"
          value={formatMoney(supplier.total_stock_value, currency)}
          hint="At cost price"
          icon={Wallet}
        />
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Contact details</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 text-sm sm:grid-cols-2">
          <DetailRow icon={UserRound} label="Contact person" value={supplier.contact_person} />
          <DetailRow
            icon={Mail}
            label="Email"
            value={
              supplier.email ? (
                <a href={`mailto:${supplier.email}`} className="text-primary-text hover:underline">
                  {supplier.email}
                </a>
              ) : null
            }
          />
          <DetailRow icon={Phone} label="Phone" value={supplier.phone} />
          <DetailRow icon={MapPin} label="Address" value={supplier.address} />
          <div className="sm:col-span-2">
            <DetailRow icon={FileText} label="Notes" value={supplier.notes} />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Supplier products</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {productsQuery.isError ? (
            <ErrorState
              message={errorMessage(productsQuery.error)}
              onRetry={() => void productsQuery.refetch()}
            />
          ) : (
            <>
              <DataTable
                columns={productColumns}
                data={productsQuery.data?.items ?? []}
                getRowKey={(product) => product.id}
                ariaLabel="Supplier products table"
                loading={productsQuery.isLoading}
                empty={
                  <EmptyState
                    icon={Package}
                    title="No products linked to this supplier"
                    description="Assign this supplier to a product to see it here."
                    action={
                      manage ? (
                        <Button asChild size="sm" variant="outline">
                          <Link to="/products/new">Add product</Link>
                        </Button>
                      ) : undefined
                    }
                  />
                }
              />
              {productsQuery.data ? (
                <Pagination
                  page={productsQuery.data.page}
                  pages={productsQuery.data.pages}
                  total={productsQuery.data.total}
                  pageSize={productsQuery.data.page_size}
                  onPageChange={(nextPage) =>
                    setParams({ products_page: String(nextPage) })
                  }
                />
              ) : null}
            </>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Stock-in history</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {stockInsQuery.isError ? (
            <ErrorState
              message={errorMessage(stockInsQuery.error)}
              onRetry={() => void stockInsQuery.refetch()}
            />
          ) : (
            <>
              <DataTable
                columns={stockInColumns}
                data={stockInsQuery.data?.items ?? []}
                getRowKey={(movement) => movement.id}
                ariaLabel="Supplier stock-in history table"
                loading={stockInsQuery.isLoading}
                empty={
                  <EmptyState
                    icon={ArrowLeftRight}
                    title="No stock-in history yet"
                    description="Stock-in operations for products from this supplier will appear here."
                  />
                }
              />
              {stockInsQuery.data ? (
                <Pagination
                  page={stockInsQuery.data.page}
                  pages={stockInsQuery.data.pages}
                  total={stockInsQuery.data.total}
                  pageSize={stockInsQuery.data.page_size}
                  onPageChange={(nextPage) =>
                    setParams({ stock_ins_page: String(nextPage) })
                  }
                />
              ) : null}
            </>
          )}
        </CardContent>
      </Card>

      <SupplierFormDialog
        open={editOpen}
        onOpenChange={setEditOpen}
        editing={supplier}
        onSaved={() => {
          invalidateInventory(queryClient);
          setEditOpen(false);
        }}
      />
    </div>
  );
}

interface DetailRowProps {
  icon: typeof UserRound;
  label: string;
  value: ReactNode;
}

function DetailRow({ icon: Icon, label, value }: DetailRowProps) {
  return (
    <div className="flex gap-3">
      <div className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
        <Icon className="size-4" />
      </div>
      <div className="min-w-0 space-y-0.5">
        <p className="text-xs text-muted-foreground">{label}</p>
        <div className="break-words text-foreground">{value || "—"}</div>
      </div>
    </div>
  );
}
