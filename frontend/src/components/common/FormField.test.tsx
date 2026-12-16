import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { FormField } from "@/components/common/FormField";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

describe("FormField", () => {
  it("connects a hint to the control through aria-describedby", () => {
    render(
      <FormField label="Email" htmlFor="email" hint="We never share your address.">
        <Input id="email" />
      </FormField>,
    );

    expect(screen.getByLabelText(/Email/)).toHaveAccessibleDescription(
      "We never share your address.",
    );
  });

  it("connects an error, marks the control invalid, and announces the error", () => {
    render(
      <FormField label="Email" htmlFor="email" error="Enter a valid email">
        <Input id="email" />
      </FormField>,
    );

    const input = screen.getByLabelText(/Email/);
    expect(input).toHaveAccessibleDescription("Enter a valid email");
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByRole("alert")).toHaveTextContent("Enter a valid email");
  });

  it("describes Radix select triggers as well as text inputs", () => {
    render(
      <FormField label="Role" htmlFor="role" hint="Managers can change inventory.">
        <Select value="manager">
          <SelectTrigger id="role">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="manager">Manager</SelectItem>
          </SelectContent>
        </Select>
      </FormField>,
    );

    expect(screen.getByRole("combobox", { name: /Role/ })).toHaveAccessibleDescription(
      "Managers can change inventory.",
    );
  });

  it("keeps an explicitly provided aria-describedby intact", () => {
    render(
      <>
        <p id="external-help">External help</p>
        <FormField label="SKU" htmlFor="sku" hint="Unique per workspace.">
          <Input id="sku" aria-describedby="external-help" />
        </FormField>
      </>,
    );

    expect(screen.getByLabelText(/SKU/)).toHaveAccessibleDescription("External help");
  });
});
