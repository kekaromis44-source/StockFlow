import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Archive,
  Download,
  Eye,
  MoreHorizontal,
  Package,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Upload,
} from "lucide-react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/common/ConfirmDialog";
import { DataTable, type DataTableColumn } from "@/components/common/DataTable";
import { EmptyState } from "@/components/common/EmptyState";
import { ErrorState } from "@/components/common/ErrorState";
import { Money } from "@/components/common/Money";
import { PageHeader } from "@/components/common/PageHeader";
import { Pagination } from "@/components/common/Pagination";
import { StatusBadge } from "@/components/common/StatusBadge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input, Label } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { CsvImportDialog } from "@/features/products/CsvImportDialog";
import { useAuth } from "@/hooks/use-auth";
import { useCategoryOptions, useSupplierOptions } from "@/hooks/use-options";
import { useSearchQuery } from "@/hooks/use-search-query";
import { parsePage, pickOption, useUrlParams } from "@/hooks/use-url-params";
import { errorMessage, triggerBlobDownload } from "@/lib/api-client";
import { invalidateInventory } from "@/lib/invalidate";
import { canManage } from "@/lib/permissions";
import { productsApi, type ProductListParams } from "@/services/products";
import type { Product, ProductStatus } from "@/types/api";

const PAGE_SIZE = 10;

const PRODUCT_DEFAULTS = {
  category_id: "",
  supplier_id: "",
  status: "",
  archived: "false",
  sort: "name:asc",
  page: "1",
};

const SORT_VALUES = [
  "name:asc",
  "name:desc",
  "quantity:desc",
  "quantity:asc",
  "total_value:desc",
  "updated_at:desc",
  "status:asc",
] as const;

const STATUS_VALUES: readonly (ProductStatus | "")[] = [
  "",
  "in_stock",
  "low_stock",
  "out_of_stock",
];

const SORT_OPTIONS = [
  { value: "name:asc", label: "Name (A–Z)" },
  { value: "name:desc", label: "Name (Z–A)" },
  { value: "quantity:desc", label: "Stock: high to low" },
  { value: "quantity:asc", label: "Stock: low to high" },
  { value: "total_value:desc", label: "Highest stock value" },
  { value: "updated_at:desc", label: "Recently updated" },
  { value: "status:asc", label: "Status (out first)" },
] as const;

type SortValue = (typeof SORT_OPTIONS)[number]["value"];

function splitSort(value: SortValue): {
  sort_by: NonNullable<ProductListParams["sort_by"]>;
  sort_order: "asc" | "desc";
} {
  const [sortBy, sortOrder] = value.split(":") as [
    NonNullable<ProductListParams["sort_by"]>,
    "asc" | "desc",
  ];
  return { sort_by: sortBy, sort_order: sortOrder };
}

export function ProductsPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const manage = canManage(user?.role);
  const { value: q, input: searchInput, setInput: setSearchInput } = useSearchQuery();
  const categoriesQuery = useCategoryOptions();
  const suppliersQuery = useSupplierOptions();
  const [params, setParams] = useUrlParams(PRODUCT_DEFAULTS);

  const page = parsePage(params.page);
  const categoryId = params.category_id;
  const supplierId = params.supplier_id;
  const status = pickOption(params.status, STATUS_VALUES, "");
  const includeArchived = params.archived === "true";
  const sort = pickOption(params.sort, SORT_VALUES, "name:asc");
  const [importOpen, setImportOpen] = useState(false);
  const [archiveTarget, setArchiveTarget] = useState<Product | null>(null);
  const [exporting, setExporting] = useState(false);

  const sortParams = splitSort(sort);
  const filters = {
    q: q || undefined,
    category_id: categoryId || undefined,
    supplier_id: supplierId || undefined,
    status: status || undefined,
    include_archived: includeArchived || undefined,
  };

  const productsQuery = useQuery({
    queryKey: [
      "products",
      { page, ...filters, ...sortParams },
    ],
    queryFn: () =>
      productsApi.list({
        page,
        page_size: PAGE_SIZE,
        ...filters,
        ...sortParams,
      }),
  });

  const archiveMutation = useMutation({
    mutationFn: (productId: string) => productsApi.archive(productId),
    onSuccess: () => {
      toast.success("Product archived");
      invalidateInventory(queryClient);
      setArchiveTarget(null);
    },
    onError: (error) => {
      toast.error(errorMessage(error));
      setArchiveTarget(null);
    },
  });

  const restoreMutation = useMutation({
    mutationFn: (productId: string) => productsApi.restore(productId),
    onSuccess: () => {
      toast.success("Product restored");
      invalidateInventory(queryClient);
    },
    onError: (error) => {
      toast.error(errorMessage(error));
    },
  });

  const handleExport = async () => {
    setExporting(true);
    try {
      const blob = await productsApi.exportBlob({ ...filters, ...sortParams });
      triggerBlobDownload(blob, `products-${new Date().toISOString().slice(0, 10)}.csv`);
      toast.success("Products exported");
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setExporting(false);
    }
  };

  const clearFilters = () => {
    setSearchInput("");
    setParams({ ...PRODUCT_DEFAULTS });
  };

  const columns: DataTableColumn<Product>[] = [
    {
      key: "product",
      header: "Product",
      render: (product) => (
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Link
              to={`/products/${product.id}`}
              className="max-w-56 truncate font-medium text-foreground hover:text-primary-text"
            >
              {product.name}
            </Link>
            {product.archived_at ? <Badge variant="secondary">Archived</Badge> : null}
          </div>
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
      key: "stock",
      header: "On hand",
      render: (product) => (
        <div>
          <p className="font-medium tabular-nums">{product.quantity}</p>
          <p className="text-xs text-muted-foreground">min {product.min_stock}</p>
        </div>
      ),
    },
    {
      key: "status",
      header: "Status",
      render: (product) => <StatusBadge status={product.status} />,
    },
    {
      key: "cost",
      header: "Unit cost",
      render: (product) => <Money value={product.cost_price} className="text-muted-foreground" />,
    },
    {
      key: "selling",
      header: "Selling price",
      render: (product) => <Money value={product.selling_price} className="text-muted-foreground" />,
    },
    {
      key: "value",
      header: "Stock value",
      render: (product) => <Money value={product.total_value} className="font-medium" />,
    },
    {
      key: "supplier",
      header: "Supplier",
      render: (product) => (
        <span className="text-muted-foreground">{product.supplier?.company_name ?? "—"}</span>
      ),
    },
    {
      key: "actions",
      header: <span className="sr-only">Actions</span>,
      headerClassName: "w-12 text-right",
      className: "text-right",
      render: (product) => (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label={`Actions for ${product.name}`}
            >
              <MoreHorizontal />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem asChild>
              <Link to={`/products/${product.id}`}>
                <Eye />
                View details
              </Link>
            </DropdownMenuItem>
            {manage ? (
              <>
                <DropdownMenuItem asChild>
                  <Link to={`/products/${product.id}/edit`}>
                    <Pencil />
                    Edit
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                {product.archived_at ? (
                  <DropdownMenuItem onSelect={() => restoreMutation.mutate(product.id)}>
                    <RotateCcw />
                    Restore
                  </DropdownMenuItem>
                ) : (
                  <DropdownMenuItem variant="destructive" onSelect={() => setArchiveTarget(product)}>
                    <Archive />
                    Archive
                  </DropdownMenuItem>
                )}
              </>
            ) : null}
          </DropdownMenuContent>
        </DropdownMenu>
      ),
    },
  ];

  const hasFilters =
    Boolean(q) ||
    Boolean(categoryId) ||
    Boolean(supplierId) ||
    Boolean(status) ||
    includeArchived ||
    sort !== "name:asc";

  return (
    <div className="space-y-6">
      <PageHeader
        title="Products"
        description="Search, filter, and manage every product in your catalog. Stock levels change only through stock movements."
        actions={
          <>
            <Button
              type="button"
              variant="outline"
              onClick={() => void handleExport()}
              disabled={exporting}
            >
              <Download />
              {exporting ? "Exporting…" : "Export CSV"}
            </Button>
            {manage ? (
              <>
                <Button type="button" variant="outline" onClick={() => setImportOpen(true)}>
                  <Upload />
                  Import CSV
                </Button>
                <Button asChild>
                  <Link to="/products/new">
                    <Plus />
                    New product
                  </Link>
                </Button>
              </>
            ) : null}
          </>
        }
      />

      <div className="space-y-3">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
          <div className="relative w-full lg:max-w-xs">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              placeholder="Search by name, SKU, or barcode…"
              className="pl-9"
              aria-label="Search products"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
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

            <Select
              value={supplierId || "all"}
              onValueChange={(value) =>
                setParams({ supplier_id: value === "all" ? "" : value, page: "1" })
              }
            >
              <SelectTrigger className="w-[160px]" aria-label="Filter by supplier">
                <SelectValue placeholder="Supplier" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All suppliers</SelectItem>
                {(suppliersQuery.data?.items ?? []).map((supplier) => (
                  <SelectItem key={supplier.id} value={supplier.id}>
                    {supplier.company_name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select
              value={status || "all"}
              onValueChange={(value) =>
                setParams({ status: value === "all" ? "" : value, page: "1" })
              }
            >
              <SelectTrigger className="w-[150px]" aria-label="Filter by stock status">
                <SelectValue placeholder="Status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All statuses</SelectItem>
                <SelectItem value="in_stock">In Stock</SelectItem>
                <SelectItem value="low_stock">Low Stock</SelectItem>
                <SelectItem value="out_of_stock">Out of Stock</SelectItem>
              </SelectContent>
            </Select>

            <Select value={sort} onValueChange={(value) => setParams({ sort: value, page: "1" })}>
              <SelectTrigger className="w-[190px]" aria-label="Sort products">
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
          <div className="flex items-center gap-4 lg:ml-auto">
            <div className="flex items-center gap-2">
              <Switch
                id="include-archived"
                checked={includeArchived}
                onCheckedChange={(checked) =>
                  setParams({ archived: checked ? "true" : "false", page: "1" })
                }
              />
              <Label htmlFor="include-archived" className="text-sm font-normal text-muted-foreground">
                Include archived
              </Label>
            </div>
            {hasFilters ? (
              <Button type="button" variant="ghost" size="sm" onClick={clearFilters}>
                Clear filters
              </Button>
            ) : null}
          </div>
        </div>
      </div>

      {productsQuery.isError ? (
        <ErrorState
          title="Products could not be loaded"
          message={errorMessage(productsQuery.error)}
          onRetry={() => void productsQuery.refetch()}
        />
      ) : (
        <>
          <DataTable
            columns={columns}
            data={productsQuery.data?.items ?? []}
            getRowKey={(product) => product.id}
            ariaLabel="Products table"
            loading={productsQuery.isLoading}
            rowClassName={(product) => (product.archived_at ? "opacity-70" : "")}
            empty={
              <EmptyState
                icon={Package}
                title={hasFilters ? "No products match your filters" : "No products yet"}
                description={
                  hasFilters
                    ? "Try adjusting or clearing your filters to see more products."
                    : "Add your first product to start tracking stock, value, and movement history."
                }
                action={
                  hasFilters ? (
                    <Button type="button" variant="outline" size="sm" onClick={clearFilters}>
                      Clear filters
                    </Button>
                  ) : manage ? (
                    <Button asChild size="sm">
                      <Link to="/products/new">
                        <Plus />
                        New product
                      </Link>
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
              onPageChange={(nextPage) => setParams({ page: String(nextPage) })}
            />
          ) : null}
        </>
      )}

      <CsvImportDialog
        open={importOpen}
        onOpenChange={setImportOpen}
        onImported={() => invalidateInventory(queryClient)}
      />

      <ConfirmDialog
        open={Boolean(archiveTarget)}
        onOpenChange={(open) => {
          if (!open) setArchiveTarget(null);
        }}
        title="Archive product?"
        description={
          archiveTarget
            ? `“${archiveTarget.name}” will be hidden from stock operations, alerts, and the default product list. Products can only be archived when their stock is zero. You can restore it later.`
            : ""
        }
        confirmLabel="Archive product"
        isPending={archiveMutation.isPending}
        onConfirm={() => {
          if (archiveTarget) archiveMutation.mutate(archiveTarget.id);
        }}
      />
    </div>
  );
}
