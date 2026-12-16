import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ThemeToggle } from "@/components/layout/ThemeToggle";
import { ThemeProvider } from "@/hooks/use-theme";

function openMenu() {
  const trigger = screen.getByRole("button", { name: "Change theme" });
  fireEvent.pointerDown(trigger, { button: 0, ctrlKey: false });
  fireEvent.click(trigger);
  return trigger;
}

describe("ThemeToggle", () => {
  afterEach(() => {
    window.localStorage.clear();
    document.documentElement.classList.remove("dark");
  });

  it("exposes the theme options as a labelled radio group", async () => {
    render(
      <ThemeProvider>
        <ThemeToggle />
      </ThemeProvider>,
    );

    openMenu();

    const group = await screen.findByRole("group", { name: "Theme" });
    expect(group).toBeInTheDocument();

    const options = screen.getAllByRole("menuitemradio");
    expect(options.map((option) => option.textContent)).toEqual(["Light", "Dark", "System"]);
    expect(screen.getByRole("menuitemradio", { name: "Dark" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    expect(screen.getByRole("menuitemradio", { name: "Light" })).toHaveAttribute(
      "aria-checked",
      "false",
    );
  });

  it("updates the selected theme and persists it", async () => {
    render(
      <ThemeProvider>
        <ThemeToggle />
      </ThemeProvider>,
    );

    openMenu();
    const systemOption = await screen.findByRole("menuitemradio", { name: "System" });
    fireEvent.click(systemOption);

    await waitFor(() => {
      expect(window.localStorage.getItem("stockflow-theme")).toBe("system");
    });

    openMenu();
    expect(await screen.findByRole("menuitemradio", { name: "System" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
  });
});
