import { useEffect } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Loader2 } from "lucide-react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { FormField } from "@/components/common/FormField";
import { ProductPicker } from "@/components/common/ProductPicker";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { errorMessage } from "@/lib/api-client";
import { applyServerErrors } from "@/lib/forms";
import { invalidateInventory } from "@/lib/invalidate";
import { cn } from "@/lib/utils";
import { movementsApi } from "@/services/movements";
import { productsApi } from "@/services/products";
import type { MovementType, StockMovement, StockMovementCreatePayload } from "@/types/api";

const MAX_QUANTITY = 1_000_000_000;

export const REASON_PRESETS: Record<MovementType, string[]> = {
  in: ["Purchase", "Return", "Initial stock", "Transfer in"],
  out: ["Sale", "Damaged", "Lost", "Transfer out"],
  adjustment: ["Stock count", "Data correction"],
};

const TYPE_OPTIONS: { value: MovementType; label: string }[] = [
  { value: "in", label: "Stock In" },
  { value: "out", label: "Stock Out" },
  { value: "adjustment", label: "Adjustment" },
];

function parseWholeNumber(value: string | undefined): number | null {
  const trimmed = (value ?? "").trim();
  if (!trimmed || !/^\d+$/.test(trimmed)) return null;
  const parsed = Number(trimmed);
  return Number.isSafeInteger(parsed) ? parsed : null;
}

const movementSchema = z
  .object({
    movement_type: z.enum(["in", "out", "adjustment"]),
    product_id: z.string().min(1, "Select a product"),
    quantity: z.string().optional(),
    new_quantity: z.string().optional(),
    reason: z.string().trim().min(1, "Reason is required").max(160, "Use at most 160 characters"),
    notes: z.string().trim().max(2000, "Use at most 2000 characters").optional(),
  })
  .superRefine((values, ctx) => {
    if (values.movement_type === "in" || values.movement_type === "out") {
      const quantity = parseWholeNumber(values.quantity);
      if (quantity === null || quantity <= 0) {
        ctx.addIssue({
          code: "custom",
          path: ["quantity"],
          message: "Enter a whole number greater than 0",
        });
      } else if (quantity > MAX_QUANTITY) {
        ctx.addIssue({ code: "custom", path: ["quantity"], message: "Quantity is too large" });
      }
    } else {
      const newQuantity = parseWholeNumber(values.new_quantity);
      if (newQuantity === null) {
        ctx.addIssue({
          code: "custom",
          path: ["new_quantity"],
          message: "Enter a whole number (0 or more)",
        });
      } else if (newQuantity > MAX_QUANTITY) {
        ctx.addIssue({ code: "custom", path: ["new_quantity"], message: "Quantity is too large" });
      }
    }
  });

type MovementValues = z.infer<typeof movementSchema>;

interface StockMovementSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultProductId?: string | null;
  defaultType?: MovementType;
  onCreated?: (movement: StockMovement) => void;
}

export function StockMovementSheet({
  open,
  onOpenChange,
  defaultProductId = null,
  defaultType = "in",
  onCreated,
}: StockMovementSheetProps) {
  const queryClient = useQueryClient();
  const {
    register,
    handleSubmit,
    reset,
    setValue,
    setError,
    clearErrors,
    watch,
    formState: { errors },
  } = useForm<MovementValues>({
    resolver: zodResolver(movementSchema),
    defaultValues: {
      movement_type: defaultType,
      product_id: defaultProductId ?? "",
      quantity: "",
      new_quantity: "",
      reason: REASON_PRESETS[defaultType][0],
      notes: "",
    },
  });

  useEffect(() => {
    if (!open) return;
    reset({
      movement_type: defaultType,
      product_id: defaultProductId ?? "",
      quantity: "",
      new_quantity: "",
      reason: REASON_PRESETS[defaultType][0],
      notes: "",
    });
  }, [open, defaultProductId, defaultType, reset]);

  const movementType = watch("movement_type");
  const productId = watch("product_id");
  const quantityRaw = watch("quantity");
  const newQuantityRaw = watch("new_quantity");

  const productQuery = useQuery({
    queryKey: ["product", productId],
    queryFn: () => productsApi.get(productId),
    enabled: Boolean(productId),
  });
  const product = productQuery.data;

  const mutation = useMutation({ mutationFn: movementsApi.create });

  const isCount = movementType === "in" || movementType === "out";
  const currentStock = product?.quantity;
  let preview: number | null = null;
  let previewError: string | null = null;

  if (currentStock !== undefined) {
    if (movementType === "in") {
      const quantity = parseWholeNumber(quantityRaw);
      if (quantity !== null && quantity > 0) preview = currentStock + quantity;
    } else if (movementType === "out") {
      const quantity = parseWholeNumber(quantityRaw);
      if (quantity !== null && quantity > 0) {
        if (quantity > currentStock) {
          previewError = `Only ${currentStock} units are available`;
        } else {
          preview = currentStock - quantity;
        }
      }
    } else {
      const counted = parseWholeNumber(newQuantityRaw);
      if (counted !== null) {
        if (counted === currentStock) {
          previewError = "Counted quantity must differ from the current stock";
        } else {
          preview = counted;
        }
      }
    }
  }

  const quantityFieldError =
    movementType === "adjustment"
      ? undefined
      : (errors.quantity?.message ?? previewError ?? undefined);
  const newQuantityFieldError =
    movementType === "adjustment"
      ? (errors.new_quantity?.message ?? previewError ?? undefined)
      : undefined;

  const changeType = (nextType: MovementType) => {
    setValue("movement_type", nextType, { shouldValidate: true });
    setValue("reason", REASON_PRESETS[nextType][0], { shouldValidate: true });
    clearErrors(["quantity", "new_quantity"]);
  };

  const onSubmit = handleSubmit((values) => {
    if (mutation.isPending) return;
    const base = {
      product_id: values.product_id,
      reason: values.reason.trim(),
      notes: values.notes?.trim() || undefined,
    };
    const payload: StockMovementCreatePayload =
      values.movement_type === "adjustment"
        ? {
            ...base,
            movement_type: "adjustment",
            new_quantity: Number(values.new_quantity),
          }
        : {
            ...base,
            movement_type: values.movement_type,
            quantity: Number(values.quantity),
          };

    mutation.mutate(payload, {
      onSuccess: (movement) => {
        toast.success(
          values.movement_type === "in"
            ? "Stock received"
            : values.movement_type === "out"
              ? "Stock written off"
              : "Stock adjusted",
        );
        invalidateInventory(queryClient);
        onOpenChange(false);
        onCreated?.(movement);
      },
      onError: (error) => {
        applyServerErrors(error, setError, [
          "product_id",
          "quantity",
          "new_quantity",
          "reason",
          "notes",
        ]);
        toast.error(errorMessage(error));
      },
    });
  });

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="sm:max-w-md">
        <SheetHeader>
          <SheetTitle>Record stock movement</SheetTitle>
          <SheetDescription>
            Every stock change is recorded in the audit history with your user and timestamp.
          </SheetDescription>
        </SheetHeader>

        <form onSubmit={onSubmit} className="flex min-h-0 flex-1 flex-col" noValidate>
          <div className="flex-1 space-y-5 overflow-y-auto p-6">
            <div>
              <p className="mb-2 text-sm font-medium">Movement type</p>
              <div className="grid grid-cols-3 gap-1 rounded-lg bg-muted p-1">
                {TYPE_OPTIONS.map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    onClick={() => changeType(option.value)}
                    className={cn(
                      "rounded-md px-2 py-1.5 text-sm font-medium transition-colors",
                      movementType === option.value
                        ? "bg-background text-foreground shadow-sm"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                    aria-pressed={movementType === option.value}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </div>

            <FormField
              label="Product"
              htmlFor="movement-product"
              error={errors.product_id?.message}
              required
            >
              <ProductPicker
                id="movement-product"
                value={productId || null}
                invalid={Boolean(errors.product_id)}
                onChange={(selected) => {
                  setValue("product_id", selected.id, { shouldValidate: true });
                }}
              />
            </FormField>

            {isCount ? (
              <FormField
                label="Quantity"
                htmlFor="movement-quantity"
                error={quantityFieldError}
                hint={
                  movementType === "out"
                    ? "Cannot exceed the current stock on hand."
                    : "Number of units to add."
                }
                required
              >
                <Input
                  id="movement-quantity"
                  inputMode="numeric"
                  autoComplete="off"
                  placeholder="0"
                  aria-invalid={Boolean(quantityFieldError)}
                  {...register("quantity")}
                />
              </FormField>
            ) : (
              <FormField
                label="Counted quantity"
                htmlFor="movement-new-quantity"
                error={newQuantityFieldError}
                hint="The actual quantity on hand after counting. The difference is recorded as an adjustment."
                required
              >
                <Input
                  id="movement-new-quantity"
                  inputMode="numeric"
                  autoComplete="off"
                  placeholder="0"
                  aria-invalid={Boolean(newQuantityFieldError)}
                  {...register("new_quantity")}
                />
              </FormField>
            )}

            <div className="rounded-xl border border-border bg-muted/30 p-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-xs text-muted-foreground">Current stock</p>
                  <p className="text-xl font-semibold tabular-nums">
                    {currentStock ?? "—"}
                  </p>
                </div>
                <ArrowRight className="size-4 shrink-0 text-muted-foreground" />
                <div className="text-right">
                  <p className="text-xs text-muted-foreground">New stock</p>
                  <p
                    className={cn(
                      "text-xl font-semibold tabular-nums",
                      previewError && "text-destructive-text",
                    )}
                  >
                    {previewError ? "—" : (preview ?? "—")}
                  </p>
                </div>
              </div>
              {product ? (
                <p className="mt-3 truncate text-xs text-muted-foreground">
                  {product.name} · {product.sku} · {product.category.name}
                </p>
              ) : (
                <p className="mt-3 text-xs text-muted-foreground">
                  Select a product to preview the resulting stock level.
                </p>
              )}
            </div>

            <FormField label="Reason" htmlFor="movement-reason" error={errors.reason?.message} required>
              <Input
                id="movement-reason"
                list="movement-reason-presets"
                placeholder="Why is stock changing?"
                aria-invalid={Boolean(errors.reason)}
                {...register("reason")}
              />
              <datalist id="movement-reason-presets">
                {REASON_PRESETS[movementType].map((reason) => (
                  <option key={reason} value={reason} />
                ))}
              </datalist>
            </FormField>

            <FormField label="Notes" htmlFor="movement-notes" error={errors.notes?.message}>
              <Textarea
                id="movement-notes"
                placeholder="Optional reference, document number, or comment"
                aria-invalid={Boolean(errors.notes)}
                {...register("notes")}
              />
            </FormField>
          </div>

          <SheetFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={mutation.isPending}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={mutation.isPending || Boolean(previewError)}>
              {mutation.isPending ? <Loader2 className="animate-spin" /> : null}
              {movementType === "in"
                ? "Receive stock"
                : movementType === "out"
                  ? "Write off stock"
                  : "Apply adjustment"}
            </Button>
          </SheetFooter>
        </form>
      </SheetContent>
    </Sheet>
  );
}
