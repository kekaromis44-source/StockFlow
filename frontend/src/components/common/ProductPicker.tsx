import { useId, useState, type KeyboardEvent } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Check, ChevronsUpDown, PackageSearch } from "lucide-react";
import { useFormField } from "@/components/common/form-field-context";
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
  const listboxId = useId();
  const field = useFormField();
  const invalidState = invalid || Boolean(field?.invalid);
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [activeIndex, setActiveIndex] = useState(-1);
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
  const activeResultIndex =
    results.length > 0 && activeIndex >= 0 && activeIndex < results.length ? activeIndex : -1;
  const optionId = (index: number) => `${listboxId}-option-${index}`;

  const choose = (product: Product) => {
    onChange(product);
    setOpen(false);
    setSearch("");
    setActiveIndex(-1);
  };

  const moveActive = (delta: number) => {
    if (results.length === 0) return;
    const next =
      activeIndex < 0
        ? delta > 0
          ? 0
          : results.length - 1
        : (activeIndex + delta + results.length) % results.length;
    setActiveIndex(next);
    requestAnimationFrame(() => {
      document
        .getElementById(`${listboxId}-option-${next}`)
        ?.scrollIntoView({ block: "nearest" });
    });
  };

  const handleSearchKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      moveActive(1);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      moveActive(-1);
    } else if (event.key === "Enter") {
      event.preventDefault();
      if (activeResultIndex >= 0 && results[activeResultIndex]) {
        choose(results[activeResultIndex]);
      }
    }
  };

  return (
    <Popover
      open={open}
      onOpenChange={(nextOpen) => {
        setOpen(nextOpen);
        if (!nextOpen) {
          setSearch("");
          setActiveIndex(-1);
        }
      }}
    >
      <PopoverTrigger asChild>
        <Button
          id={id}
          type="button"
          variant="outline"
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-invalid={invalidState || undefined}
          aria-describedby={field?.describedBy}
          disabled={disabled}
          className={cn(
            "h-9 w-full justify-between px-3 font-normal pointer-coarse:h-11",
            !selected && "text-muted-foreground",
            invalidState && "border-destructive",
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
            onChange={(event) => {
              setSearch(event.target.value);
              setActiveIndex(-1);
            }}
            onKeyDown={handleSearchKeyDown}
            placeholder="Search by name, SKU, or barcode…"
            role="combobox"
            aria-label="Search products"
            aria-expanded={open}
            aria-controls={listboxId}
            aria-autocomplete="list"
            aria-activedescendant={
              activeResultIndex >= 0 ? optionId(activeResultIndex) : undefined
            }
            autoComplete="off"
            className="h-9 pointer-coarse:h-11"
            autoFocus
          />
        </div>
        <div
          id={listboxId}
          role={results.length > 0 ? "listbox" : undefined}
          aria-label="Products"
          className="max-h-72 overflow-y-auto p-1"
        >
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
            results.map((product, index) => {
              const isSelected = product.id === value;
              const isActive = index === activeResultIndex;
              return (
                <button
                  key={product.id}
                  id={optionId(index)}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  tabIndex={-1}
                  onMouseEnter={() => setActiveIndex(index)}
                  onClick={() => choose(product)}
                  className={cn(
                    "flex w-full items-center justify-between gap-3 rounded-sm px-2 py-2 text-left transition-colors hover:bg-accent focus-visible:bg-accent focus-visible:outline-none",
                    (isSelected || isActive) && "bg-accent/70",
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
                    {isSelected ? <Check className="size-4 text-primary-text" /> : null}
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
