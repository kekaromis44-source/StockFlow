import { createContext, useContext } from "react";

export interface FormFieldContextValue {
  describedBy?: string;
  invalid: boolean;
}

export const FormFieldContext = createContext<FormFieldContextValue | null>(null);

export function useFormField(): FormFieldContextValue | null {
  return useContext(FormFieldContext);
}
