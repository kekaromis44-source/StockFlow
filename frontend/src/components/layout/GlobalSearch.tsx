import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Loader2, Package, Search, Tags, Truck } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import {
  Command,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@/components/ui/command";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { useDebounce } from "@/hooks/use-debounce";
import { globalSearch } from "@/services/search";

const IS_MAC =
  typeof navigator !== "undefined" && /Mac|iPhone|iPad|iPod/.test(navigator.userAgent);
const SHORTCUT_LABEL = IS_MAC ? "⌘K" : "Ctrl K";

export function GlobalSearch() {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const debouncedQuery = useDebounce(query, 250);
  const trimmedQuery = debouncedQuery.trim();

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOpen((current) => !current);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const searchQuery = useQuery({
    queryKey: ["search", trimmedQuery],
    queryFn: () => globalSearch(trimmedQuery),
    enabled: open && trimmedQuery.length >= 2,
    staleTime: 30_000,
  });

  const closeAndGo = (to: string) => {
    setOpen(false);
    setQuery("");
    navigate(to);
  };

  const results = searchQuery.data;
  const hasResults =
    Boolean(results) &&
    ((results?.products.length ?? 0) > 0 ||
      (results?.categories.length ?? 0) > 0 ||
      (results?.suppliers.length ?? 0) > 0);

  return (
    <>
      <Button
        type="button"
        variant="outline"
        onClick={() => setOpen(true)}
        className="h-9 w-9 justify-center px-0 text-muted-foreground sm:w-56 sm:justify-between sm:px-3"
        aria-label="Search products, categories, and suppliers"
      >
        <span className="flex items-center gap-2">
          <Search className="size-4" />
          <span className="hidden text-sm font-normal sm:inline">Search…</span>
        </span>
        <kbd className="hidden rounded border border-border bg-muted px-1.5 py-0.5 font-sans text-[10px] font-medium text-muted-foreground sm:inline-flex">
          {SHORTCUT_LABEL}
        </kbd>
      </Button>

      <Dialog
        open={open}
        onOpenChange={(nextOpen) => {
          setOpen(nextOpen);
          if (!nextOpen) setQuery("");
        }}
      >
        <DialogContent
          className="top-[14%] translate-y-0 gap-0 overflow-hidden p-0 sm:max-w-xl"
          showCloseButton={false}
        >
          <DialogTitle className="sr-only">Global search</DialogTitle>
          <DialogDescription className="sr-only">
            Search for products, categories, and suppliers across your workspace.
          </DialogDescription>
          <Command shouldFilter={false} className="rounded-xl">
            <CommandInput
              value={query}
              onValueChange={setQuery}
              placeholder="Search products, categories, suppliers…"
            />
            <CommandList>
              {trimmedQuery.length < 2 ? (
                <div className="px-4 py-8 text-center text-sm text-muted-foreground">
                  Type at least 2 characters to search your workspace.
                </div>
              ) : searchQuery.isLoading ? (
                <div className="flex items-center justify-center gap-2 px-4 py-8 text-sm text-muted-foreground">
                  <Loader2 className="size-4 animate-spin" />
                  Searching…
                </div>
              ) : searchQuery.isError ? (
                <div className="space-y-2 px-4 py-8 text-center text-sm text-muted-foreground">
                  <p>Search is unavailable right now.</p>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => void searchQuery.refetch()}
                  >
                    Try again
                  </Button>
                </div>
              ) : !hasResults ? (
                <div className="px-4 py-8 text-center text-sm text-muted-foreground">
                  No products, categories, or suppliers match “{trimmedQuery}”.
                </div>
              ) : (
                <>
                  {results && results.products.length > 0 ? (
                    <CommandGroup heading="Products">
                      {results.products.map((product) => (
                        <CommandItem
                          key={product.id}
                          value={`product-${product.id}`}
                          onSelect={() => closeAndGo(`/products/${product.id}`)}
                        >
                          <Package className="text-muted-foreground" />
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-medium">{product.name}</p>
                            <p className="truncate text-xs text-muted-foreground">
                              {product.sku} · {product.category.name}
                            </p>
                          </div>
                          <span className="text-xs text-muted-foreground">
                            {product.quantity} in stock
                          </span>
                        </CommandItem>
                      ))}
                    </CommandGroup>
                  ) : null}

                  {results && results.categories.length > 0 ? (
                    <>
                      {results.products.length > 0 ? <CommandSeparator /> : null}
                      <CommandGroup heading="Categories">
                        {results.categories.map((category) => (
                          <CommandItem
                            key={category.id}
                            value={`category-${category.id}`}
                            onSelect={() =>
                              closeAndGo(`/categories?q=${encodeURIComponent(category.name)}`)
                            }
                          >
                            <Tags className="text-muted-foreground" />
                            <span className="flex-1 text-sm">{category.name}</span>
                            <span className="text-xs text-muted-foreground">
                              {category.product_count} product{category.product_count === 1 ? "" : "s"}
                            </span>
                          </CommandItem>
                        ))}
                      </CommandGroup>
                    </>
                  ) : null}

                  {results && results.suppliers.length > 0 ? (
                    <>
                      {results.products.length > 0 || results.categories.length > 0 ? (
                        <CommandSeparator />
                      ) : null}
                      <CommandGroup heading="Suppliers">
                        {results.suppliers.map((supplier) => (
                          <CommandItem
                            key={supplier.id}
                            value={`supplier-${supplier.id}`}
                            onSelect={() => closeAndGo(`/suppliers/${supplier.id}`)}
                          >
                            <Truck className="text-muted-foreground" />
                            <span className="flex-1 text-sm">{supplier.company_name}</span>
                            <span className="text-xs text-muted-foreground">
                              {supplier.product_count} product{supplier.product_count === 1 ? "" : "s"}
                            </span>
                          </CommandItem>
                        ))}
                      </CommandGroup>
                    </>
                  ) : null}
                </>
              )}
            </CommandList>
          </Command>
          <div className="flex items-center justify-between border-t border-border px-3 py-2 text-[11px] text-muted-foreground">
            <span>Navigate with ↑ ↓, select with Enter</span>
            <span>Esc to close</span>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
