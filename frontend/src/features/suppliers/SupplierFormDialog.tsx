import { useEffect } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { FormField } from "@/components/common/FormField";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input, Textarea } from "@/components/ui/input";
import { errorMessage } from "@/lib/api-client";
import { applyServerErrors } from "@/lib/forms";
import { suppliersApi } from "@/services/suppliers";
import type { Supplier, SupplierCreatePayload } from "@/types/api";

const supplierSchema = z.object({
  company_name: z
    .string()
    .trim()
    .min(1, "Company name is required")
    .max(120, "Use at most 120 characters"),
  contact_person: z.string().trim().max(120, "Use at most 120 characters").optional(),
  email: z.union([z.literal(""), z.string().trim().email("Enter a valid email")]).optional(),
  phone: z.string().trim().max(40, "Use at most 40 characters").optional(),
  address: z.string().trim().max(1000, "Use at most 1000 characters").optional(),
  notes: z.string().trim().max(2000, "Use at most 2000 characters").optional(),
});

type SupplierValues = z.infer<typeof supplierSchema>;

interface SupplierFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editing: Supplier | null;
  onSaved: () => void;
}

export function SupplierFormDialog({
  open,
  onOpenChange,
  editing,
  onSaved,
}: SupplierFormDialogProps) {
  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors },
  } = useForm<SupplierValues>({
    resolver: zodResolver(supplierSchema),
    defaultValues: {
      company_name: "",
      contact_person: "",
      email: "",
      phone: "",
      address: "",
      notes: "",
    },
  });

  useEffect(() => {
    if (!open) return;
    reset({
      company_name: editing?.company_name ?? "",
      contact_person: editing?.contact_person ?? "",
      email: editing?.email ?? "",
      phone: editing?.phone ?? "",
      address: editing?.address ?? "",
      notes: editing?.notes ?? "",
    });
  }, [open, editing, reset]);

  const mutation = useMutation({
    mutationFn: (payload: SupplierCreatePayload) =>
      editing ? suppliersApi.update(editing.id, payload) : suppliersApi.create(payload),
  });

  const onSubmit = handleSubmit((values) => {
    if (mutation.isPending) return;
    const payload: SupplierCreatePayload = {
      company_name: values.company_name,
      contact_person: values.contact_person || null,
      email: values.email || null,
      phone: values.phone || null,
      address: values.address || null,
      notes: values.notes || null,
    };
    mutation.mutate(payload, {
      onSuccess: () => {
        toast.success(editing ? "Supplier updated" : "Supplier created");
        onSaved();
      },
      onError: (error) => {
        applyServerErrors(error, setError, [
          "company_name",
          "contact_person",
          "email",
          "phone",
          "address",
          "notes",
        ]);
        toast.error(errorMessage(error));
      },
    });
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{editing ? "Edit supplier" : "New supplier"}</DialogTitle>
          <DialogDescription>
            Keep contact details handy for replenishment and stock-in history.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} className="space-y-5" noValidate>
          <FormField
            label="Company name"
            htmlFor="supplier-company"
            error={errors.company_name?.message}
            required
          >
            <Input
              id="supplier-company"
              placeholder="Acme Supply Co."
              autoFocus
              aria-invalid={Boolean(errors.company_name)}
              {...register("company_name")}
            />
          </FormField>

          <div className="grid gap-4 sm:grid-cols-2">
            <FormField
              label="Contact person"
              htmlFor="supplier-contact"
              error={errors.contact_person?.message}
            >
              <Input
                id="supplier-contact"
                placeholder="Jane Doe"
                aria-invalid={Boolean(errors.contact_person)}
                {...register("contact_person")}
              />
            </FormField>
            <FormField label="Phone" htmlFor="supplier-phone" error={errors.phone?.message}>
              <Input
                id="supplier-phone"
                placeholder="+1 555 0100"
                aria-invalid={Boolean(errors.phone)}
                {...register("phone")}
              />
            </FormField>
          </div>

          <FormField label="Email" htmlFor="supplier-email" error={errors.email?.message}>
            <Input
              id="supplier-email"
              type="email"
              placeholder="orders@supplier.com"
              aria-invalid={Boolean(errors.email)}
              {...register("email")}
            />
          </FormField>

          <FormField label="Address" htmlFor="supplier-address" error={errors.address?.message}>
            <Textarea
              id="supplier-address"
              placeholder="Street, city, postal code"
              className="min-h-16"
              aria-invalid={Boolean(errors.address)}
              {...register("address")}
            />
          </FormField>

          <FormField label="Notes" htmlFor="supplier-notes" error={errors.notes?.message}>
            <Textarea
              id="supplier-notes"
              placeholder="Lead times, payment terms, or other useful details"
              className="min-h-20"
              aria-invalid={Boolean(errors.notes)}
              {...register("notes")}
            />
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
              {editing ? "Save changes" : "Create supplier"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
