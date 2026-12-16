import { useEffect, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, MoreHorizontal, Pencil, Plus, Search, Tags, Trash2 } from "lucide-react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { ConfirmDialog } from "@/components/common/ConfirmDialog";
import { DataTable, type DataTableColumn } from "@/components/common/DataTable";
import { EmptyState } from "@/components/common/EmptyState";
import { ErrorState } from "@/components/common/ErrorState";
import { FormField } from "@/components/common/FormField";
import { Money } from "@/components/common/Money";
import { PageHeader } from "@/components/common/PageHeader";
import { Pagination } from "@/components/common/Pagination";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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
import { useAuth } from "@/hooks/use-auth";
import { useSearchQuery } from "@/hooks/use-search-query";
import { parsePage, pickOption, useUrlParams } from "@/hooks/use-url-params";
import { errorMessage } from "@/lib/api-client";
import { formatDate, formatDateTime, formatNumber } from "@/lib/format";
import { applyServerErrors } from "@/lib/forms";
import { invalidateInventory } from "@/lib/invalidate";
import { canManage } from "@/lib/permissions";
import { categoriesApi } from "@/services/categories";
import type { Category } from "@/types/api";

const PAGE_SIZE = 10;

const SORT_OPTIONS = [
  { value: "name:asc", label: "Name (A–Z)" },
  { value: "name:desc", label: "Name (Z–A)" },
  { value: "product_count:desc", label: "Most products" },
  { value: "total_stock_value:desc", label: "Highest stock value" },
  { value: "created_at:desc", label: "Newest first" },
] as const;

type SortValue = (typeof SORT_OPTIONS)[number]["value"];
const SORT_VALUES = SORT_OPTIONS.map((option) => option.value) as readonly SortValue[];
const CATEGORY_DEFAULTS = { sort: "name:asc", page: "1" };

const categorySchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(80, "Use at most 80 characters"),
  color: z.string().trim().regex(/^#[0-9A-Fa-f]{6}$/, "Use a hex color like #8B5CF6"),
});
type CategoryValues = z.infer<typeof categorySchema>;

function splitSort(value: SortValue): {
  sort_by: "name" | "product_count" | "total_stock_value" | "created_at";
  sort_order: "asc" | "desc";
} {
  const [sortBy, sortOrder] = value.split(":") as [
    "name" | "product_count" | "total_stock_value" | "created_at",
    "asc" | "desc",
  ];
  return { sort_by: sortBy, sort_order: sortOrder };
}

export function CategoriesPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const manage = canManage(user?.role);
  const { value: q, input: searchInput, setInput: setSearchInput } = useSearchQuery();

  const [params, setParams] = useUrlParams(CATEGORY_DEFAULTS);
  const page = parsePage(params.page);
  const sort = pickOption(params.sort, SORT_VALUES, "name:asc");
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Category | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Category | null>(null);

  const sortParams = splitSort(sort);
  const categoriesQuery = useQuery({
    queryKey: ["categories", { page, q, ...sortParams }],
    queryFn: () =>
      categoriesApi.list({
        page,
        page_size: PAGE_SIZE,
        q: q || undefined,
        ...sortParams,
      }),
  });

  const deleteMutation = useMutation({
    mutationFn: (categoryId: string) => categoriesApi.remove(categoryId),
    onSuccess: () => {
      toast.success("Category deleted");
      invalidateInventory(queryClient);
      setDeleteTarget(null);
    },
    onError: (error) => {
      toast.error(errorMessage(error));
      setDeleteTarget(null);
    },
  });

  const openCreate = () => {
    setEditing(null);
    setFormOpen(true);
  };

  const openEdit = (category: Category) => {
    setEditing(category);
    setFormOpen(true);
  };

  const columns: DataTableColumn<Category>[] = [
    {
      key: "name",
      header: "Category",
      render: (category) => (
        <div className="flex items-center gap-3">
          <span
            className="size-3 shrink-0 rounded-full ring-2 ring-background"
            style={{ backgroundColor: category.color }}
          />
          <span className="font-medium text-foreground">{category.name}</span>
        </div>
      ),
    },
    {
      key: "products",
      header: "Products",
      render: (category) => <span className="tabular-nums">{formatNumber(category.product_count)}</span>,
    },
    {
      key: "value",
      header: "Stock value",
      render: (category) => <Money value={category.total_stock_value} className="font-medium" />,
    },
    {
      key: "updated",
      header: "Updated",
      render: (category) => (
        <span className="text-muted-foreground" title={formatDateTime(category.updated_at, user?.timezone)}>
          {formatDate(category.updated_at, user?.timezone)}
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
      render: (category) => (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button type="button" variant="ghost" size="icon-sm" aria-label={`Actions for ${category.name}`}>
              <MoreHorizontal />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={() => openEdit(category)}>
              <Pencil />
              Edit
            </DropdownMenuItem>
            <DropdownMenuItem variant="destructive" onSelect={() => setDeleteTarget(category)}>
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
        title="Categories"
        description="Group products into clear categories and see the stock value each one holds."
        actions={
          manage ? (
            <Button type="button" onClick={openCreate}>
              <Plus />
              New category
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
            placeholder="Search categories…"
            className="pl-9"
            aria-label="Search categories"
          />
        </div>
        <div className="sm:ml-auto">
          <Select
            value={sort}
            onValueChange={(value) => setParams({ sort: value, page: "1" })}
          >
            <SelectTrigger className="w-full sm:w-[210px]" aria-label="Sort categories">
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

      {categoriesQuery.isError ? (
        <ErrorState
          title="Categories could not be loaded"
          message={errorMessage(categoriesQuery.error)}
          onRetry={() => void categoriesQuery.refetch()}
        />
      ) : (
        <>
          <DataTable
            columns={columns}
            data={categoriesQuery.data?.items ?? []}
            getRowKey={(category) => category.id}
            ariaLabel="Categories table"
            loading={categoriesQuery.isLoading}
            empty={
              <EmptyState
                icon={Tags}
                title={hasFilters ? "No categories match your search" : "No categories yet"}
                description={
                  hasFilters
                    ? "Try a different search term or clear the search."
                    : "Create categories to organize your products and track stock value by group."
                }
                action={
                  hasFilters ? (
                    <Button type="button" variant="outline" size="sm" onClick={() => setSearchInput("")}>
                      Clear search
                    </Button>
                  ) : manage ? (
                    <Button type="button" size="sm" onClick={openCreate}>
                      <Plus />
                      New category
                    </Button>
                  ) : undefined
                }
              />
            }
          />
          {categoriesQuery.data ? (
            <Pagination
              page={categoriesQuery.data.page}
              pages={categoriesQuery.data.pages}
              total={categoriesQuery.data.total}
              pageSize={categoriesQuery.data.page_size}
              onPageChange={(nextPage) => setParams({ page: String(nextPage) })}
            />
          ) : null}
        </>
      )}

      <CategoryFormDialog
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
        title="Delete category?"
        description={
          deleteTarget
            ? `“${deleteTarget.name}” can only be deleted when no products reference it. This action cannot be undone.`
            : ""
        }
        confirmLabel="Delete category"
        isPending={deleteMutation.isPending}
        onConfirm={() => {
          if (deleteTarget) deleteMutation.mutate(deleteTarget.id);
        }}
      />
    </div>
  );
}

interface CategoryFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editing: Category | null;
  onSaved: () => void;
}

function CategoryFormDialog({ open, onOpenChange, editing, onSaved }: CategoryFormDialogProps) {
  const {
    register,
    handleSubmit,
    reset,
    setError,
    setValue,
    watch,
    formState: { errors },
  } = useForm<CategoryValues>({
    resolver: zodResolver(categorySchema),
    defaultValues: { name: "", color: "#8B5CF6" },
  });
  const colorValue = watch("color");

  useEffect(() => {
    if (!open) return;
    reset(
      editing
        ? { name: editing.name, color: editing.color }
        : { name: "", color: "#8B5CF6" },
    );
  }, [open, editing, reset]);

  const mutation = useMutation({
    mutationFn: (values: CategoryValues) =>
      editing
        ? categoriesApi.update(editing.id, values)
        : categoriesApi.create(values),
  });

  const onSubmit = handleSubmit((values) => {
    if (mutation.isPending) return;
    mutation.mutate(values, {
      onSuccess: () => {
        toast.success(editing ? "Category updated" : "Category created");
        onSaved();
      },
      onError: (error) => {
        applyServerErrors(error, setError, ["name", "color"]);
        toast.error(errorMessage(error));
      },
    });
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{editing ? "Edit category" : "New category"}</DialogTitle>
          <DialogDescription>
            Give the category a clear name and a color label used in charts and lists.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} className="space-y-5" noValidate>
          <FormField label="Name" htmlFor="category-name" error={errors.name?.message} required>
            <Input
              id="category-name"
              placeholder="Electronics"
              autoFocus
              aria-invalid={Boolean(errors.name)}
              {...register("name")}
            />
          </FormField>
          <FormField
            label="Color label"
            htmlFor="category-color"
            error={errors.color?.message}
            hint="Pick a color; it appears next to the category in lists and charts."
            required
          >
            <div className="flex items-center gap-3">
              <Input
                id="category-color"
                type="color"
                className="h-9 w-14 p-1"
                value={colorValue}
                aria-invalid={Boolean(errors.color)}
                onChange={(event) =>
                  setValue("color", event.target.value, { shouldValidate: true, shouldDirty: true })
                }
              />
              <Input
                aria-label="Hex color value"
                className="w-32 font-mono text-xs uppercase"
                value={colorValue}
                onChange={(event) =>
                  setValue("color", event.target.value.toUpperCase(), {
                    shouldValidate: true,
                    shouldDirty: true,
                  })
                }
              />
            </div>
          </FormField>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={mutation.isPending}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={mutation.isPending}>
              {mutation.isPending ? <Loader2 className="animate-spin" /> : null}
              {editing ? "Save changes" : "Create category"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
