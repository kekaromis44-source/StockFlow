import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { MoreHorizontal, Pencil, Plus, Search, Trash2, Truck } from "lucide-react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/common/ConfirmDialog";
import { DataTable, type DataTableColumn } from "@/components/common/DataTable";
import { EmptyState } from "@/components/common/EmptyState";
import { ErrorState } from "@/components/common/ErrorState";
import { PageHeader } from "@/components/common/PageHeader";
import { Pagination } from "@/components/common/Pagination";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { SupplierFormDialog } from "@/features/suppliers/SupplierFormDialog";
import { useAuth } from "@/hooks/use-auth";
import { useSearchQuery } from "@/hooks/use-search-query";
import { parsePage, pickOption, useUrlParams } from "@/hooks/use-url-params";
import { errorMessage } from "@/lib/api-client";
import { formatDate, formatDateTime } from "@/lib/format";
import { invalidateInventory } from "@/lib/invalidate";
import { canManage } from "@/lib/permissions";
import { suppliersApi } from "@/services/suppliers";
import type { Supplier } from "@/types/api";

const PAGE_SIZE = 10;

const SORT_OPTIONS = [
  { value: "company_name:asc", label: "Company (A–Z)" },
  { value: "company_name:desc", label: "Company (Z–A)" },
  { value: "product_count:desc", label: "Most products" },
  { value: "created_at:desc", label: "Newest first" },
] as const;

type SortValue = (typeof SORT_OPTIONS)[number]["value"];
const SORT_VALUES = SORT_OPTIONS.map((option) => option.value) as readonly SortValue[];
const SUPPLIER_DEFAULTS = { sort: "company_name:asc", page: "1" };

function splitSort(value: SortValue): {
  sort_by: "company_name" | "product_count" | "created_at";
  sort_order: "asc" | "desc";
} {
  const [sortBy, sortOrder] = value.split(":") as [
    "company_name" | "product_count" | "created_at",
    "asc" | "desc",
  ];
  return { sort_by: sortBy, sort_order: sortOrder };
}

export function SuppliersPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const manage = canManage(user?.role);
  const { value: q, input: searchInput, setInput: setSearchInput } = useSearchQuery();

  const [params, setParams] = useUrlParams(SUPPLIER_DEFAULTS);
  const page = parsePage(params.page);
  const sort = pickOption(params.sort, SORT_VALUES, "company_name:asc");
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Supplier | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Supplier | null>(null);

  const sortParams = splitSort(sort);
  const suppliersQuery = useQuery({
    queryKey: ["suppliers", { page, q, ...sortParams }],
    queryFn: () =>
      suppliersApi.list({
        page,
        page_size: PAGE_SIZE,
        q: q || undefined,
        ...sortParams,
      }),
  });

  const deleteMutation = useMutation({
    mutationFn: (supplierId: string) => suppliersApi.remove(supplierId),
    onSuccess: () => {
      toast.success("Supplier deleted");
      invalidateInventory(queryClient);
      setDeleteTarget(null);
    },
    onError: (error) => {
      toast.error(errorMessage(error));
      setDeleteTarget(null);
    },
  });

  const columns: DataTableColumn<Supplier>[] = [
    {
      key: "company",
      header: "Company",
      render: (supplier) => (
        <div className="min-w-0">
          <Link
            to={`/suppliers/${supplier.id}`}
            className="font-medium text-foreground hover:text-primary-text"
          >
            {supplier.company_name}
          </Link>
          {supplier.contact_person ? (
            <p className="truncate text-xs text-muted-foreground">{supplier.contact_person}</p>
          ) : null}
        </div>
      ),
    },
    {
      key: "email",
      header: "Email",
      render: (supplier) => (
        <span className="text-muted-foreground">{supplier.email ?? "—"}</span>
      ),
    },
    {
      key: "phone",
      header: "Phone",
      render: (supplier) => (
        <span className="text-muted-foreground">{supplier.phone ?? "—"}</span>
      ),
    },
    {
      key: "products",
      header: "Products",
      render: (supplier) => <span className="tabular-nums">{supplier.product_count}</span>,
    },
    {
      key: "created",
      header: "Added",
      render: (supplier) => (
        <span className="text-muted-foreground" title={formatDateTime(supplier.created_at, user?.timezone)}>
          {formatDate(supplier.created_at, user?.timezone)}
        </span>
      ),
    },
  ];

  if (manage) {
    columns.push({
      key: "actions",
      header: <span className="sr-only">Actions</span>,
      headerClassName: "w-12 text-right",
      className: "text-right",
      render: (supplier) => (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label={`Actions for ${supplier.company_name}`}
            >
              <MoreHorizontal />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={() => { setEditing(supplier); setFormOpen(true); }}>
              <Pencil />
              Edit
            </DropdownMenuItem>
            <DropdownMenuItem variant="destructive" onSelect={() => setDeleteTarget(supplier)}>
              <Trash2 />
              Delete
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      ),
    });
  }

  const hasFilters = Boolean(q);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Suppliers"
        description="Keep vendor contacts, linked products, and stock-in history in one place."
        actions={
          manage ? (
            <Button
              type="button"
              onClick={() => {
                setEditing(null);
                setFormOpen(true);
              }}
            >
              <Plus />
              New supplier
            </Button>
          ) : null
        }
      />

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative w-full sm:max-w-xs">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={searchInput}
            onChange={(event) => setSearchInput(event.target.value)}
            placeholder="Search suppliers…"
            className="pl-9"
            aria-label="Search suppliers"
          />
        </div>
        <div className="sm:ml-auto">
          <Select
            value={sort}
            onValueChange={(value) => setParams({ sort: value, page: "1" })}
          >
            <SelectTrigger className="w-full sm:w-[200px]" aria-label="Sort suppliers">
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
      </div>

      {suppliersQuery.isError ? (
        <ErrorState
          title="Suppliers could not be loaded"
          message={errorMessage(suppliersQuery.error)}
          onRetry={() => void suppliersQuery.refetch()}
        />
      ) : (
        <>
          <DataTable
            columns={columns}
            data={suppliersQuery.data?.items ?? []}
            getRowKey={(supplier) => supplier.id}
            ariaLabel="Suppliers table"
            loading={suppliersQuery.isLoading}
            empty={
              <EmptyState
                icon={Truck}
                title={hasFilters ? "No suppliers match your search" : "No suppliers yet"}
                description={
                  hasFilters
                    ? "Try a different search term or clear the search."
                    : "Add suppliers to track who provides your products and review stock-in history."
                }
                action={
                  hasFilters ? (
                    <Button type="button" variant="outline" size="sm" onClick={() => setSearchInput("")}>
                      Clear search
                    </Button>
                  ) : manage ? (
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => {
                        setEditing(null);
                        setFormOpen(true);
                      }}
                    >
                      <Plus />
                      New supplier
                    </Button>
                  ) : undefined
                }
              />
            }
          />
          {suppliersQuery.data ? (
            <Pagination
              page={suppliersQuery.data.page}
              pages={suppliersQuery.data.pages}
              total={suppliersQuery.data.total}
              pageSize={suppliersQuery.data.page_size}
              onPageChange={(nextPage) => setParams({ page: String(nextPage) })}
            />
          ) : null}
        </>
      )}

      <SupplierFormDialog
        open={formOpen}
        onOpenChange={setFormOpen}
        editing={editing}
        onSaved={() => {
          invalidateInventory(queryClient);
          setFormOpen(false);
        }}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title="Delete supplier?"
        description={
          deleteTarget
            ? `“${deleteTarget.company_name}” can only be deleted when no products or stock movements reference it. This action cannot be undone.`
            : ""
        }
        confirmLabel="Delete supplier"
        isPending={deleteMutation.isPending}
        onConfirm={() => {
          if (deleteTarget) deleteMutation.mutate(deleteTarget.id);
        }}
      />
    </div>
  );
}
