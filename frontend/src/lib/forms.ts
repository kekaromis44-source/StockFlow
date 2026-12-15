import type { FieldValues, Path, UseFormSetError } from "react-hook-form";
import { getFieldErrors } from "@/lib/api-client";

export function applyServerErrors<T extends FieldValues>(
  error: unknown,
  setError: UseFormSetError<T>,
  fields: readonly Path<T>[],
): void {
  const fieldErrors = getFieldErrors(error);
  for (const field of fields) {
    const message = fieldErrors[field];
    if (message) {
      setError(field, { type: "server", message });
    }
  }
}
