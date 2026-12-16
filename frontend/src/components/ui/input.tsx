import * as React from "react";
import * as LabelPrimitive from "@radix-ui/react-label";
import { useFormField } from "@/components/common/form-field-context";
import { cn } from "@/lib/utils";

function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  const field = useFormField();
  const describedBy = props["aria-describedby"] ?? field?.describedBy;
  const invalid = props["aria-invalid"] ?? (field?.invalid ? true : undefined);
  return (
    <input
      type={type}
      className={cn(
        "flex h-9 w-full min-w-0 rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs transition-colors outline-none placeholder:text-muted-foreground file:border-0 file:bg-transparent file:text-sm file:font-medium focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-destructive/20 pointer-coarse:h-11",
        className,
      )}
      {...props}
      aria-describedby={describedBy}
      aria-invalid={invalid}
    />
  );
}

function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  const field = useFormField();
  const describedBy = props["aria-describedby"] ?? field?.describedBy;
  const invalid = props["aria-invalid"] ?? (field?.invalid ? true : undefined);
  return (
    <textarea
      className={cn(
        "flex min-h-20 w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-xs transition-colors outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-destructive/20",
        className,
      )}
      {...props}
      aria-describedby={describedBy}
      aria-invalid={invalid}
    />
  );
}

function Label({ className, ...props }: React.ComponentProps<typeof LabelPrimitive.Root>) {
  return (
    <LabelPrimitive.Root
      className={cn(
        "flex items-center gap-2 text-sm leading-none font-medium select-none peer-disabled:cursor-not-allowed peer-disabled:opacity-50",
        className,
      )}
      {...props}
    />
  );
}

export { Input, Label, Textarea };
