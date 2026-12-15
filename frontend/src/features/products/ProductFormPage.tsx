import { useEffect } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Loader2 } from "lucide-react";
import { Controller, useForm } from "react-hook-form";
import { Link, useNavigate, useParams } from "react-router-dom";
import { toast } from "sonner";
import { z } from "zod";
import { ErrorState } from "@/components/common/ErrorState";
import { FormField } from "@/components/common/FormField";
import { PageHeader } from "@/components/common/PageHeader";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Textarea } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { useCategoryOptions, useSupplierOptions } from "@/hooks/use-options";
import { errorMessage } from "@/lib/api-client";
import { applyServerErrors } from "@/lib/forms";
import { invalidateInventory } from "@/lib/invalidate";
import { productsApi } from "@/services/products";
import type {
  ProductCreatePayload,
  ProductUpdatePayload,
} from "@/types/api";

const MAX_QUANTITY = 1_000_000_000;
const MAX_MONEY = 9_999_999_999.99;

const productSchema = z
  .object({
    name: z.string().trim().min(1, "Name is required").max(200, "Use at most 200 characters"),
    sku: z.string().trim().min(1, "SKU is required").max(64, "Use at most 64 characters"),
    barcode: z.string().trim().max(64, "Use at most 64 characters").optional(),
    description: z.string().trim().max(5000, "Use at most 5000 characters").optional(),
    category_id: z.string().min(1, "Select a category"),
    supplier_id: z.string().optional(),
    initial_quantity: z.string().trim().regex(/^\d+$/, "Enter a whole number (0 or more)"),
    min_stock: z.string().trim().regex(/^\d+$/, "Enter a whole number (0 or more)"),
    cost_price: z.string().trim().regex(/^\d+(\.\d{1,2})?$/, "Enter a price like 10.00"),
    selling_price: z.string().trim().regex(/^\d+(\.\d{1,2})?$/, "Enter a price like 15.00"),
  })
  .superRefine((values, ctx) => {
    if (Number(values.initial_quantity) > MAX_QUANTITY) {
      ctx.addIssue({
        code: "custom",
        path: ["initial_quantity"],
        message: "Quantity is too large",
      });
    }
    if (Number(values.min_stock) > MAX_QUANTITY) {
      ctx.addIssue({ code: "custom", path: ["min_stock"], message: "Value is too large" });
    }
    if (Number(values.cost_price) > MAX_MONEY) {
      ctx.addIssue({ code: "custom", path: ["cost_price"], message: "Price is too large" });
    }
    if (Number(values.selling_price) > MAX_MONEY) {
      ctx.addIssue({ code: "custom", path: ["selling_price"], message: "Price is too large" });
    }
  });

type ProductValues = z.infer<typeof productSchema>;

function normalizeMoney(value: string): string {
  const [whole = "0", fraction = ""] = value.split(".");
  return `${whole}.${(fraction + "00").slice(0, 2)}`;
}

export function ProductFormPage() {
  const { productId } = useParams<{ productId: string }>();
  const isEdit = Boolean(productId);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const categoriesQuery = useCategoryOptions();
  const suppliersQuery = useSupplierOptions();

  const productQuery = useQuery({
    queryKey: ["product", productId],
    queryFn: () => productsApi.get(productId as string),
    enabled: isEdit,
  });
  const product = productQuery.data;

  const {
    register,
    handleSubmit,
    control,
    reset,
    setError,
    formState: { errors },
  } = useForm<ProductValues>({
    resolver: zodResolver(productSchema),
    defaultValues: {
      name: "",
      sku: "",
      barcode: "",
      description: "",
      category_id: "",
      supplier_id: "none",
      initial_quantity: "0",
      min_stock: "0",
      cost_price: "0.00",
      selling_price: "0.00",
    },
  });

  useEffect(() => {
    if (!isEdit || !product) return;
    reset({
      name: product.name,
      sku: product.sku,
      barcode: product.barcode ?? "",
      description: product.description ?? "",
      category_id: product.category.id,
      supplier_id: product.supplier?.id ?? "none",
      initial_quantity: "0",
      min_stock: String(product.min_stock),
      cost_price: product.cost_price,
      selling_price: product.selling_price,
    });
  }, [isEdit, product, reset]);

  const mutation = useMutation({
    mutationFn: (payload: ProductCreatePayload | ProductUpdatePayload) =>
      isEdit
        ? productsApi.update(productId as string, payload as ProductUpdatePayload)
        : productsApi.create(payload as ProductCreatePayload),
  });

  const onSubmit = handleSubmit((values) => {
    if (mutation.isPending) return;
    const base: ProductUpdatePayload = {
      name: values.name,
      sku: values.sku,
      barcode: values.barcode?.trim() || null,
      description: values.description?.trim() || null,
      category_id: values.category_id,
      supplier_id:
        values.supplier_id && values.supplier_id !== "none" ? values.supplier_id : null,
      min_stock: Number(values.min_stock),
      cost_price: normalizeMoney(values.cost_price),
      selling_price: normalizeMoney(values.selling_price),
    };
    const payload: ProductCreatePayload | ProductUpdatePayload = isEdit
      ? base
      : { ...base, initial_quantity: Number(values.initial_quantity) };

    mutation.mutate(payload, {
      onSuccess: (saved) => {
        toast.success(isEdit ? "Product updated" : "Product created");
        invalidateInventory(queryClient);
        navigate(`/products/${saved.id}`);
      },
      onError: (error) => {
        applyServerErrors(error, setError, [
          "name",
          "sku",
          "barcode",
          "description",
          "category_id",
          "supplier_id",
          "initial_quantity",
          "min_stock",
          "cost_price",
          "selling_price",
        ]);
        toast.error(errorMessage(error));
      },
    });
  });

  const backTo = isEdit ? `/products/${productId}` : "/products";

  if (isEdit && productQuery.isLoading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-9 w-56" />
        <Skeleton className="h-4 w-80" />
        <Skeleton className="h-64 rounded-xl" />
        <Skeleton className="h-44 rounded-xl" />
      </div>
    );
  }

  if (isEdit && (productQuery.isError || !product)) {
    return (
      <div className="space-y-6">
        <PageHeader title="Edit product" description="Product details could not be loaded." />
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

  const categories = categoriesQuery.data?.items ?? [];
  const suppliers = suppliersQuery.data?.items ?? [];

  return (
    <div className="space-y-6">
      <PageHeader
        title={isEdit ? "Edit product" : "New product"}
        description={
          isEdit
            ? "Update product details. Stock levels are never changed from this form."
            : "Add a product to your catalog. An initial quantity creates a stock-in movement automatically."
        }
        actions={
          <Button asChild variant="outline">
            <Link to={backTo}>
              <ArrowLeft />
              Cancel
            </Link>
          </Button>
        }
      />

      <form onSubmit={onSubmit} className="space-y-6" noValidate>
        <Card>
          <CardHeader>
            <CardTitle>Basic information</CardTitle>
            <CardDescription>The name and identifiers used across StockFlow.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-5 sm:grid-cols-2">
            <FormField
              label="Product name"
              htmlFor="product-name"
              error={errors.name?.message}
              className="sm:col-span-2"
              required
            >
              <Input
                id="product-name"
                placeholder="Wireless Mouse"
                autoFocus={!isEdit}
                aria-invalid={Boolean(errors.name)}
                {...register("name")}
              />
            </FormField>
            <FormField label="SKU" htmlFor="product-sku" error={errors.sku?.message} required>
              <Input
                id="product-sku"
                placeholder="WM-001"
                className="font-mono"
                aria-invalid={Boolean(errors.sku)}
                {...register("sku")}
              />
            </FormField>
            <FormField
              label="Barcode"
              htmlFor="product-barcode"
              error={errors.barcode?.message}
              hint="Optional. Must be unique within your organization."
            >
              <Input
                id="product-barcode"
                placeholder="1234567890123"
                className="font-mono"
                aria-invalid={Boolean(errors.barcode)}
                {...register("barcode")}
              />
            </FormField>
            <FormField
              label="Description"
              htmlFor="product-description"
              error={errors.description?.message}
              className="sm:col-span-2"
              hint="Optional details such as specifications, packaging, or storage notes."
            >
              <Textarea
                id="product-description"
                placeholder="Ergonomic wireless mouse with USB receiver"
                className="min-h-24"
                aria-invalid={Boolean(errors.description)}
                {...register("description")}
              />
            </FormField>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Classification</CardTitle>
            <CardDescription>Choose where this product belongs and who supplies it.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-5 sm:grid-cols-2">
            <FormField
              label="Category"
              htmlFor="product-category"
              error={errors.category_id?.message}
              hint={
                !categoriesQuery.isLoading && categories.length === 0
                  ? "No categories yet — create one first."
                  : undefined
              }
              required
            >
              <Controller
                control={control}
                name="category_id"
                render={({ field }) => (
                  <Select
                    value={field.value}
                    onValueChange={field.onChange}
                    disabled={categoriesQuery.isLoading || categories.length === 0}
                  >
                    <SelectTrigger
                      id="product-category"
                      aria-invalid={Boolean(errors.category_id)}
                    >
                      <SelectValue
                        placeholder={
                          categoriesQuery.isLoading ? "Loading categories…" : "Select a category"
                        }
                      />
                    </SelectTrigger>
                    <SelectContent>
                      {categories.map((category) => (
                        <SelectItem key={category.id} value={category.id}>
                          {category.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
              {!categoriesQuery.isLoading && categories.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  <Link to="/categories" className="font-medium text-primary-text hover:underline">
                    Create a category
                  </Link>{" "}
                  before adding products.
                </p>
              ) : null}
            </FormField>

            <FormField
              label="Supplier"
              htmlFor="product-supplier"
              error={errors.supplier_id?.message}
              hint="Optional. Link a supplier to track stock-in history."
            >
              <Controller
                control={control}
                name="supplier_id"
                render={({ field }) => (
                  <Select
                    value={field.value || "none"}
                    onValueChange={field.onChange}
                    disabled={suppliersQuery.isLoading}
                  >
                    <SelectTrigger id="product-supplier" aria-invalid={Boolean(errors.supplier_id)}>
                      <SelectValue placeholder="No supplier" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">No supplier</SelectItem>
                      {suppliers.map((supplier) => (
                        <SelectItem key={supplier.id} value={supplier.id}>
                          {supplier.company_name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
            </FormField>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Pricing</CardTitle>
            <CardDescription>
              Cost price is used to value stock; selling price powers margin calculations.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-5 sm:grid-cols-2">
            <FormField
              label="Cost price"
              htmlFor="product-cost"
              error={errors.cost_price?.message}
              hint="Purchase cost per unit."
              required
            >
              <Input
                id="product-cost"
                inputMode="decimal"
                placeholder="10.00"
                aria-invalid={Boolean(errors.cost_price)}
                {...register("cost_price")}
              />
            </FormField>
            <FormField
              label="Selling price"
              htmlFor="product-selling"
              error={errors.selling_price?.message}
              hint="Price charged to customers per unit."
              required
            >
              <Input
                id="product-selling"
                inputMode="decimal"
                placeholder="15.00"
                aria-invalid={Boolean(errors.selling_price)}
                {...register("selling_price")}
              />
            </FormField>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Stock settings</CardTitle>
            <CardDescription>
              {isEdit
                ? "Stock on hand is managed exclusively through stock movements."
                : "Set a minimum level for low-stock alerts and optionally add starting stock."}
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-5 sm:grid-cols-2">
            {isEdit ? (
              <FormField
                label="Current stock"
                htmlFor="product-current-stock"
                hint="Use Adjust stock on the product page to change this."
              >
                <Input
                  id="product-current-stock"
                  value={product?.quantity ?? 0}
                  readOnly
                  disabled
                  className="font-medium"
                />
              </FormField>
            ) : (
              <FormField
                label="Initial quantity"
                htmlFor="product-initial"
                error={errors.initial_quantity?.message}
                hint="Recorded as an initial stock-in movement if greater than zero."
              >
                <Input
                  id="product-initial"
                  inputMode="numeric"
                  placeholder="0"
                  aria-invalid={Boolean(errors.initial_quantity)}
                  {...register("initial_quantity")}
                />
              </FormField>
            )}

            <FormField
              label="Minimum stock level"
              htmlFor="product-min-stock"
              error={errors.min_stock?.message}
              hint="The product is flagged as Low Stock at or below this level."
              required
            >
              <Input
                id="product-min-stock"
                inputMode="numeric"
                placeholder="0"
                aria-invalid={Boolean(errors.min_stock)}
                {...register("min_stock")}
              />
            </FormField>
          </CardContent>
        </Card>

        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button asChild type="button" variant="outline">
            <Link to={backTo}>Cancel</Link>
          </Button>
          <Button type="submit" disabled={mutation.isPending}>
            {mutation.isPending ? <Loader2 className="animate-spin" /> : null}
            {isEdit ? "Save changes" : "Create product"}
          </Button>
        </div>
      </form>
    </div>
  );
}
