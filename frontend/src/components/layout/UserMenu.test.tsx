import { fireEvent, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { UserMenu } from "@/components/layout/UserMenu";
import type { CurrentUser } from "@/types/api";
import { renderWithProviders } from "@/test/render";

const authState = vi.hoisted(() => ({
  user: null as CurrentUser | null,
  logout: vi.fn(),
}));

vi.mock("@/hooks/use-auth", () => ({
  useAuth: () => ({
    user: authState.user,
    logout: authState.logout,
  }),
}));

const baseUser: CurrentUser = {
  id: "user-1",
  email: "admin@example.com",
  full_name: "Alex Morgan",
  role: "admin",
  organization_id: "org-1",
  organization_name: "Acme Inc",
  currency: "USD",
  timezone: "UTC",
};

function openUserMenu() {
  const trigger = screen.getByRole("button", { name: "Open user menu" });
  fireEvent.pointerDown(trigger, { button: 0, ctrlKey: false });
  fireEvent.click(trigger);
}

describe("UserMenu", () => {
  beforeEach(() => {
    authState.user = baseUser;
    authState.logout.mockReset();
  });

  it("links settings menu entries to the matching settings tabs", async () => {
    renderWithProviders(<UserMenu />);

    openUserMenu();

    const profile = await screen.findByRole("menuitem", { name: /Profile & settings/ });
    expect(profile).toHaveAttribute("href", "/settings?tab=profile");
    expect(screen.getByRole("menuitem", { name: /Appearance/ })).toHaveAttribute(
      "href",
      "/settings?tab=appearance",
    );
    expect(screen.getByRole("menuitem", { name: /Workspace settings/ })).toHaveAttribute(
      "href",
      "/settings?tab=organization",
    );
  });

  it("hides admin-only workspace settings from viewers", async () => {
    authState.user = { ...baseUser, role: "viewer", email: "viewer@example.com" };
    renderWithProviders(<UserMenu />);

    openUserMenu();

    await screen.findByRole("menuitem", { name: /Profile & settings/ });
    expect(screen.queryByRole("menuitem", { name: /Workspace settings/ })).toBeNull();
  });

  it("signs out from the menu", async () => {
    authState.logout.mockResolvedValue(undefined);
    renderWithProviders(<UserMenu />);

    openUserMenu();
    fireEvent.click(await screen.findByRole("menuitem", { name: /Sign out/ }));

    expect(authState.logout).toHaveBeenCalledTimes(1);
  });
});
