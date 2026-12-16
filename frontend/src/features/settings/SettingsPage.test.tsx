import { fireEvent, screen, waitFor } from "@testing-library/react";
import { useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SettingsPage } from "@/features/settings/SettingsPage";
import { ThemeProvider } from "@/hooks/use-theme";
import type { CurrentUser, Invitation } from "@/types/api";
import { renderWithProviders } from "@/test/render";

const mocks = vi.hoisted(() => ({
  user: null as CurrentUser | null,
  usersList: vi.fn(),
  usersUpdate: vi.fn(),
  invitationsList: vi.fn(),
  invitationsCreate: vi.fn(),
  invitationsRevoke: vi.fn(),
}));

vi.mock("@/hooks/use-auth", () => ({
  useAuth: () => ({
    user: mocks.user,
    logout: vi.fn(),
    login: vi.fn(),
    setup: vi.fn(),
    acceptInvitation: vi.fn(),
    changePassword: vi.fn(),
    refreshUser: vi.fn().mockResolvedValue(undefined),
  }),
}));

vi.mock("@/services/users", () => ({
  usersApi: {
    list: mocks.usersList,
    update: mocks.usersUpdate,
  },
}));

vi.mock("@/services/invitations", () => ({
  invitationsApi: {
    list: mocks.invitationsList,
    create: mocks.invitationsCreate,
    revoke: mocks.invitationsRevoke,
  },
}));

const admin: CurrentUser = {
  id: "user-1",
  email: "admin@example.com",
  full_name: "Alex Morgan",
  role: "admin",
  organization_id: "org-1",
  organization_name: "Acme Inc",
  currency: "USD",
  timezone: "UTC",
};

const invitation: Invitation = {
  id: "invite-1",
  email: "new.hire@example.com",
  role: "viewer",
  expires_at: "2026-12-23T00:00:00Z",
  created_at: "2026-12-16T00:00:00Z",
  accept_url: "http://localhost:5173/accept-invitation/token",
};

function LocationProbe() {
  const location = useLocation();
  return <span data-testid="url">{location.search}</span>;
}

function renderSettings(route: string) {
  return renderWithProviders(
    <ThemeProvider>
      <SettingsPage />
      <LocationProbe />
    </ThemeProvider>,
    { route },
  );
}

describe("SettingsPage URL tabs and team flows", () => {
  beforeEach(() => {
    mocks.user = admin;
    mocks.usersList.mockReset().mockResolvedValue({
      items: [
        {
          id: admin.id,
          email: admin.email,
          full_name: admin.full_name,
          role: "admin",
          is_active: true,
          last_login_at: null,
          created_at: "2026-01-01T00:00:00Z",
        },
      ],
      total: 1,
      page: 1,
      pages: 1,
      page_size: 8,
    });
    mocks.usersUpdate.mockReset();
    mocks.invitationsList.mockReset().mockResolvedValue({
      items: [invitation],
      total: 1,
      page: 1,
      pages: 1,
      page_size: 50,
    });
    mocks.invitationsCreate.mockReset();
    mocks.invitationsRevoke.mockReset().mockResolvedValue(undefined);
  });

  it("opens the team tab from the URL and keeps the tab in the URL on change", async () => {
    renderSettings("/settings?tab=team");

    expect(await screen.findByText("Pending invitations")).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Team" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByTestId("url")).toHaveTextContent("?tab=team");

    fireEvent.mouseDown(screen.getByRole("tab", { name: "Appearance" }), { button: 0 });
    await waitFor(() => {
      expect(screen.getByTestId("url")).toHaveTextContent("?tab=appearance");
    });
  });

  it("falls back to the profile tab when a viewer requests the team tab", async () => {
    mocks.user = { ...admin, role: "viewer", email: "viewer@example.com" };
    renderSettings("/settings?tab=team");

    expect(screen.queryByRole("tab", { name: "Team" })).toBeNull();
    expect(screen.getByRole("tab", { name: "Profile" })).toHaveAttribute("aria-selected", "true");
    await waitFor(() => {
      expect(screen.getByTestId("url")).toHaveTextContent("");
    });
    expect(mocks.usersList).not.toHaveBeenCalled();
    expect(mocks.invitationsList).not.toHaveBeenCalled();
  });

  it("asks for confirmation before revoking an invitation", async () => {
    renderSettings("/settings?tab=team");

    const revokeButton = await screen.findByRole("button", { name: "Revoke" });
    fireEvent.click(revokeButton);

    const dialog = await screen.findByRole("alertdialog", { name: "Revoke invitation?" });
    expect(dialog).toHaveTextContent("new.hire@example.com");
    expect(mocks.invitationsRevoke).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => {
      expect(screen.queryByRole("alertdialog")).toBeNull();
    });
    expect(mocks.invitationsRevoke).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Revoke" }));
    fireEvent.click(await screen.findByRole("button", { name: "Revoke invitation" }));

    await waitFor(() => {
      expect(mocks.invitationsRevoke).toHaveBeenCalledWith("invite-1");
    });
  });
});
