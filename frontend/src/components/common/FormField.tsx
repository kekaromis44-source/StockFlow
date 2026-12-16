import { useId, type ReactNode } from "react";
import { FormFieldContext } from "@/components/common/form-field-context";
import { Label } from "@/components/ui/input";
import { cn } from "@/lib/utils";

interface FormFieldProps {
  label: string;
  htmlFor?: string;
  error?: string;
  hint?: string;
  required?: boolean;
  className?: string;
  children: ReactNode;
}

export function FormField({
  label,
  htmlFor,
  error,
  hint,
  required = false,
  className,
  children,
}: FormFieldProps) {
  const generatedId = useId();
  const errorId = `${generatedId}-error`;
  const hintId = `${generatedId}-hint`;
  const describedBy = error ? errorId : hint ? hintId : undefined;

  return (
    <FormFieldContext.Provider value={{ describedBy, invalid: Boolean(error) }}>
      <div className={cn("space-y-2", className)}>
        <Label htmlFor={htmlFor}>
          {label}
          {required ? (
            <>
              <span aria-hidden="true" className="text-destructive-text">
                *
              </span>
              <span className="sr-only"> (required)</span>
            </>
          ) : null}
        </Label>
        {children}
        {error ? (
          <p id={errorId} className="text-xs font-medium text-destructive-text" role="alert">
            {error}
          </p>
        ) : hint ? (
          <p id={hintId} className="text-xs text-muted-foreground">
            {hint}
          </p>
        ) : null}
      </div>
    </FormFieldContext.Provider>
  );
}
