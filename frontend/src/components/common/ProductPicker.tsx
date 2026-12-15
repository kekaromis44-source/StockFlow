import { useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Check, ChevronsUpDown, PackageSearch } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Skeleton } from "@/components/ui/skeleton";
import { useDebounce } from "@/hooks/use-debounce";
import { cn } from "@/lib/utils";
import { productsApi } from "@/services/products";
import type { Product } from "@/types/api";

interface ProductPickerProps {
  value: string | null;
  onChange: (product: Product) => void;
  disabled?: boolean;
  invalid?: boolean;
  placeholder?: string;
  className?: string;
  id?: string;
}

const QUANTITY_TONE = {
  in_stock: "success",
  low_stock: "warning",
  out_of_stock: "danger",
} as const;

export function ProductPicker({
  value,
  onChange,
  disabled = false,
  invalid = false,
  placeholder = "Select a product…",
  className,
  id,
}: ProductPickerProps) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebounce(search, 250);

  const selectedQuery = useQuery({
    queryKey: ["product", value],
    queryFn: () => productsApi.get(value as string),
    enabled: Boolean(value),
  });

  const resultsQuery = useQuery({
    queryKey: ["products", "picker", debouncedSearch],
    queryFn: () =>
      productsApi.list({
        q: debouncedSearch || undefined,
        page_size: 20,
        sort_by: "name",
        sort_order: "asc",
      }),
    enabled: open,
    placeholderData: keepPreviousData,
  });

  const selected = selectedQuery.data;
  const results = resultsQuery.data?.items ?? [];

  return (
    <Popover
      open={open}
      onOpenChange={(nextOpen) => {
        setOpen(nextOpen);
        if (!nextOpen) setSearch("");
      }}
    >
      <PopoverTrigger asChild>
        <Button
          id={id}
          type="button"
          variant="outline"
          role="combobox"
          aria-expanded={open}
          aria-invalid={invalid || undefined}
          disabled={disabled}
          className={cn(
            "h-9 w-full justify-between px-3 font-normal",
            !selected && "text-muted-foreground",
            invalid && "border-destructive",
            className,
          )}
        >
          <span className="truncate">
            {selected ? `${selected.name} · ${selected.sku}` : placeholder}
          </span>
          <ChevronsUpDown className="opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[min(440px,calc(100vw-2rem))] p-0" align="start">
        <div className="border-b border-border p-2">
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search by name, SKU, or barcode…"
            className="h-8"
            autoFocus
          />
        </div>
        <div className="max-h-72 overflow-y-auto p-1">
          {resultsQuery.isLoading ? (
            <div className="space-y-2 p-2">
              {Array.from({ length: 4 }).map((_, index) => (
                <div key={index} className="flex items-center justify-between gap-3">
                  <div className="flex-1 space-y-1.5">
                    <Skeleton className="h-4 w-36" />
                    <Skeleton className="h-3 w-24" />
                  </div>
                  <Skeleton className="h-5 w-14 rounded-full" />
                </div>
              ))}
            </div>
          ) : resultsQuery.isError ? (
            <div className="space-y-2 p-3 text-center text-sm text-muted-foreground">
              <p>Could not load products.</p>
              <Button type="button" size="sm" variant="outline" onClick={() => void resultsQuery.refetch()}>
                Try again
              </Button>
            </div>
          ) : results.length === 0 ? (
            <div className="flex flex-col items-center gap-2 px-3 py-8 text-center text-sm text-muted-foreground">
              <PackageSearch className="size-5" />
              No products match “{debouncedSearch}”.
            </div>
          ) : (
            results.map((product) => {
              const isSelected = product.id === value;
              return (
                <button
                  key={product.id}
                  type="button"
                  onClick={() => {
                    onChange(product);
                    setOpen(false);
                    setSearch("");
                  }}
                  className={cn(
                    "flex w-full items-center justify-between gap-3 rounded-sm px-2 py-2 text-left transition-colors hover:bg-accent focus-visible:bg-accent focus-visible:outline-none",
                    isSelected && "bg-accent/70",
                  )}
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-foreground">{product.name}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      {product.sku} · {product.category.name}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <Badge variant={QUANTITY_TONE[product.status]}>{product.quantity} in stock</Badge>
                    {isSelected ? <Check className="size-4 text-primary" /> : null}
                  </div>
                </button>
              );
            })
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
