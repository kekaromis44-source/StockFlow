import { useEffect, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Building2,
  Check,
  Copy,
  Loader2,
  MailPlus,
  Monitor,
  Moon,
  ShieldCheck,
  Sun,
  UserPlus,
} from "lucide-react";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { ConfirmDialog } from "@/components/common/ConfirmDialog";
import { DataTable, type DataTableColumn } from "@/components/common/DataTable";
import { EmptyState } from "@/components/common/EmptyState";
import { ErrorState } from "@/components/common/ErrorState";
import { FormField } from "@/components/common/FormField";
import { PageHeader } from "@/components/common/PageHeader";
import { Pagination } from "@/components/common/Pagination";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  changePasswordSchema,
  type ChangePasswordValues,
} from "@/features/auth/schemas";
import { useAuth } from "@/hooks/use-auth";
import { useSearchQuery } from "@/hooks/use-search-query";
import { useTheme, type Theme } from "@/hooks/use-theme";
import { parsePage, pickOption, useUrlParams } from "@/hooks/use-url-params";
import { errorMessage } from "@/lib/api-client";
import { formatDateTime, initials, roleLabel } from "@/lib/format";
import { applyServerErrors } from "@/lib/forms";
import { invalidateAdmin } from "@/lib/invalidate";
import { isAdmin } from "@/lib/permissions";
import { cn } from "@/lib/utils";
import { invitationsApi } from "@/services/invitations";
import { organizationApi } from "@/services/organization";
import { usersApi } from "@/services/users";
import type { Invitation, Role, UserSummary } from "@/types/api";

const USERS_PAGE_SIZE = 8;

const SETTINGS_TABS = ["profile", "organization", "team", "appearance"] as const;
const SETTINGS_TAB_DEFAULTS = { tab: "profile" };
const TEAM_PAGE_DEFAULTS = { page: "1" };

function supportedIntlValues(kind: "currency" | "timeZone"): string[] {
  const intl = Intl as unknown as { supportedValuesOf?: (key: string) => string[] };
  try {
    return intl.supportedValuesOf?.(kind) ?? [];
  } catch {
    return [];
  }
}

const CURRENCY_OPTIONS = supportedIntlValues("currency");
const TIMEZONE_OPTIONS = supportedIntlValues("timeZone");

const organizationSchema = z.object({
  name: z.string().trim().min(1, "Organization name is required").max(120),
  currency: z.string().trim().regex(/^[A-Za-z]{3}$/, "Use a 3-letter currency code"),
  timezone: z.string().trim().min(1, "Timezone is required").max(64),
});
type OrganizationValues = z.infer<typeof organizationSchema>;

const inviteSchema = z.object({
  email: z.string().trim().min(1, "Email is required").email("Enter a valid email"),
  role: z.enum(["admin", "manager", "viewer"]),
});
type InviteValues = z.infer<typeof inviteSchema>;

const ROLE_OPTIONS: { value: Role; label: string }[] = [
  { value: "admin", label: "Admin" },
  { value: "manager", label: "Manager" },
  { value: "viewer", label: "Viewer" },
];

const THEME_OPTIONS: {
  value: Theme;
  label: string;
  description: string;
  icon: typeof Sun;
}[] = [
  { value: "light", label: "Light", description: "Bright surfaces for well-lit spaces.", icon: Sun },
  { value: "dark", label: "Dark", description: "Graphite surfaces with a purple accent.", icon: Moon },
  { value: "system", label: "System", description: "Follow your operating system setting.", icon: Monitor },
];

export function SettingsPage() {
  const { user } = useAuth();
  const admin = isAdmin(user?.role);
  const [params, setParams] = useUrlParams(SETTINGS_TAB_DEFAULTS);
  const allowedTabs: readonly string[] = admin ? SETTINGS_TABS : ["profile", "appearance"];
  const requestedTab = pickOption(params.tab, SETTINGS_TABS, "profile");
  const tab = allowedTabs.includes(requestedTab) ? requestedTab : "profile";

  useEffect(() => {
    if (params.tab !== tab) setParams({ tab });
  }, [params.tab, setParams, tab]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Settings"
        description="Manage your account, workspace, team, and appearance."
      />

      <Tabs value={tab} onValueChange={(value) => setParams({ tab: value })}>
        <TabsList className="w-full justify-start overflow-x-auto sm:w-fit">
          <TabsTrigger value="profile">Profile</TabsTrigger>
          {admin ? <TabsTrigger value="organization">Organization</TabsTrigger> : null}
          {admin ? <TabsTrigger value="team">Team</TabsTrigger> : null}
          <TabsTrigger value="appearance">Appearance</TabsTrigger>
        </TabsList>

        <TabsContent value="profile">
          <ProfileSection />
        </TabsContent>
        {admin ? (
          <TabsContent value="organization">
            <OrganizationSection />
          </TabsContent>
        ) : null}
        {admin ? (
          <TabsContent value="team">
            <TeamSection />
          </TabsContent>
        ) : null}
        <TabsContent value="appearance">
          <AppearanceSection />
        </TabsContent>
      </Tabs>
    </div>
  );
}

function ProfileSection() {
  const { user, changePassword } = useAuth();
  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors },
  } = useForm<ChangePasswordValues>({
    resolver: zodResolver(changePasswordSchema),
    defaultValues: { current_password: "", new_password: "", confirm_password: "" },
  });

  const mutation = useMutation({ mutationFn: changePassword });

  if (!user) return null;

  const onSubmit = handleSubmit((values) => {
    if (mutation.isPending) return;
    mutation.mutate(
      { current_password: values.current_password, new_password: values.new_password },
      {
        onSuccess: () => {
          toast.success("Password changed. Other sessions were signed out.");
          reset();
        },
        onError: (error) => {
          applyServerErrors(error, setError, ["current_password", "new_password"]);
          toast.error(errorMessage(error));
        },
      },
    );
  });

  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <Card>
        <CardHeader>
          <CardTitle>Account</CardTitle>
          <CardDescription>Your identity in this workspace.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center gap-3">
            <Avatar className="size-12">
              <AvatarFallback className="text-sm">{initials(user.full_name)}</AvatarFallback>
            </Avatar>
            <div className="min-w-0">
              <p className="truncate font-medium text-foreground">{user.full_name}</p>
              <p className="truncate text-sm text-muted-foreground">{user.email}</p>
            </div>
          </div>
          <div className="space-y-2 border-t border-border pt-4 text-sm">
            <div className="flex items-center justify-between gap-3">
              <span className="text-muted-foreground">Role</span>
              <Badge>{roleLabel(user.role)}</Badge>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-muted-foreground">Workspace</span>
              <span className="truncate font-medium">{user.organization_name}</span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-muted-foreground">Currency</span>
              <span className="font-medium">{user.currency}</span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-muted-foreground">Timezone</span>
              <span className="truncate font-medium">{user.timezone}</span>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card className="lg:col-span-2">
        <CardHeader>
          <CardTitle>Change password</CardTitle>
          <CardDescription>
            Choose a new password with at least 10 characters, one letter, and one digit. Other
            sessions will be signed out.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={onSubmit} className="space-y-5" noValidate>
            <FormField
              label="Current password"
              htmlFor="current-password"
              error={errors.current_password?.message}
              required
            >
              <Input
                id="current-password"
                type="password"
                autoComplete="current-password"
                aria-invalid={Boolean(errors.current_password)}
                {...register("current_password")}
              />
            </FormField>
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField
                label="New password"
                htmlFor="new-password"
                error={errors.new_password?.message}
                required
              >
                <Input
                  id="new-password"
                  type="password"
                  autoComplete="new-password"
                  aria-invalid={Boolean(errors.new_password)}
                  {...register("new_password")}
                />
              </FormField>
              <FormField
                label="Confirm new password"
                htmlFor="confirm-password"
                error={errors.confirm_password?.message}
                required
              >
                <Input
                  id="confirm-password"
                  type="password"
                  autoComplete="new-password"
                  aria-invalid={Boolean(errors.confirm_password)}
                  {...register("confirm_password")}
                />
              </FormField>
            </div>
            <div className="flex justify-end">
              <Button type="submit" disabled={mutation.isPending}>
                {mutation.isPending ? <Loader2 className="animate-spin" /> : null}
                Update password
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}

function OrganizationSection() {
  const { refreshUser } = useAuth();
  const queryClient = useQueryClient();
  const organizationQuery = useQuery({
    queryKey: ["organization"],
    queryFn: organizationApi.get,
  });

  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors },
  } = useForm<OrganizationValues>({
    resolver: zodResolver(organizationSchema),
    defaultValues: { name: "", currency: "USD", timezone: "UTC" },
  });

  useEffect(() => {
    if (!organizationQuery.data) return;
    reset({
      name: organizationQuery.data.name,
      currency: organizationQuery.data.currency,
      timezone: organizationQuery.data.timezone,
    });
  }, [organizationQuery.data, reset]);

  const mutation = useMutation({ mutationFn: organizationApi.update });

  if (organizationQuery.isLoading) {
    return <Skeleton className="h-72 rounded-xl" />;
  }
  if (organizationQuery.isError || !organizationQuery.data) {
    return (
      <ErrorState
        title="Organization settings could not be loaded"
        message={errorMessage(organizationQuery.error)}
        onRetry={() => void organizationQuery.refetch()}
      />
    );
  }

  const onSubmit = handleSubmit((values) => {
    if (mutation.isPending) return;
    mutation.mutate(
      {
        name: values.name,
        currency: values.currency.toUpperCase(),
        timezone: values.timezone,
      },
      {
        onSuccess: async () => {
          toast.success("Organization settings saved");
          invalidateAdmin(queryClient);
          await refreshUser();
        },
        onError: (error) => {
          applyServerErrors(error, setError, ["name", "currency", "timezone"]);
          toast.error(errorMessage(error));
        },
      },
    );
  });

  return (
    <Card className="max-w-2xl">
      <CardHeader>
        <div className="flex items-center gap-2">
          <Building2 className="size-4 text-primary-text" />
          <CardTitle>Organization profile</CardTitle>
        </div>
        <CardDescription>
          These values are used across the workspace for branding, money formatting, and date
          boundaries.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={onSubmit} className="space-y-5" noValidate>
          <FormField
            label="Organization name"
            htmlFor="org-name"
            error={errors.name?.message}
            required
          >
            <Input id="org-name" aria-invalid={Boolean(errors.name)} {...register("name")} />
          </FormField>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField
              label="Currency"
              htmlFor="org-currency"
              error={errors.currency?.message}
              hint="3-letter ISO code. Pick a suggestion or type one."
              required
            >
              <Input
                id="org-currency"
                list="currency-options"
                maxLength={3}
                className="uppercase"
                aria-invalid={Boolean(errors.currency)}
                {...register("currency")}
              />
            </FormField>
            <FormField
              label="Timezone"
              htmlFor="org-timezone"
              error={errors.timezone?.message}
              hint="IANA name. Pick a suggestion or type one."
              required
            >
              <Input
                id="org-timezone"
                list="timezone-options"
                aria-invalid={Boolean(errors.timezone)}
                {...register("timezone")}
              />
            </FormField>
          </div>
          <datalist id="currency-options">
            {CURRENCY_OPTIONS.map((currency) => (
              <option key={currency} value={currency} />
            ))}
          </datalist>
          <datalist id="timezone-options">
            {TIMEZONE_OPTIONS.map((timezone) => (
              <option key={timezone} value={timezone} />
            ))}
          </datalist>
          <div className="flex justify-end">
            <Button type="submit" disabled={mutation.isPending}>
              {mutation.isPending ? <Loader2 className="animate-spin" /> : null}
              Save organization
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

function TeamSection() {
  const { user: currentUser, refreshUser } = useAuth();
  const queryClient = useQueryClient();
  const { value: q, input: searchInput, setInput: setSearchInput } = useSearchQuery();
  const [pageParams, setPageParams] = useUrlParams(TEAM_PAGE_DEFAULTS);
  const page = parsePage(pageParams.page);

  const [deactivateTarget, setDeactivateTarget] = useState<UserSummary | null>(null);
  const [revokeTarget, setRevokeTarget] = useState<Invitation | null>(null);
  const [createdInvitation, setCreatedInvitation] = useState<Invitation | null>(null);

  const usersQuery = useQuery({
    queryKey: ["users", { page, q }],
    queryFn: () =>
      usersApi.list({
        page,
        page_size: USERS_PAGE_SIZE,
        q: q || undefined,
      }),
  });

  const invitationsQuery = useQuery({
    queryKey: ["invitations", { page_size: 50 }],
    queryFn: () => invitationsApi.list({ page: 1, page_size: 50 }),
  });

  const updateUserMutation = useMutation({
    mutationFn: ({
      userId,
      payload,
    }: {
      userId: string;
      payload: { role?: Role; is_active?: boolean };
    }) => usersApi.update(userId, payload),
    onSuccess: async () => {
      toast.success("Team member updated");
      invalidateAdmin(queryClient);
      await refreshUser();
    },
    onError: (error) => {
      toast.error(errorMessage(error));
      // Re-sync the controlled role/status selects with the server state after a rejected change.
      invalidateAdmin(queryClient);
    },
  });

  const revokeMutation = useMutation({
    mutationFn: (invitationId: string) => invitationsApi.revoke(invitationId),
    onSuccess: () => {
      toast.success("Invitation revoked");
      invalidateAdmin(queryClient);
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  const inviteMutation = useMutation({
    mutationFn: invitationsApi.create,
    onSuccess: (invitation) => {
      setCreatedInvitation(invitation);
      toast.success("Invitation link created");
      invalidateAdmin(queryClient);
    },
  });

  const {
    register: registerInvite,
    handleSubmit: handleInviteSubmit,
    control: inviteControl,
    reset: resetInvite,
    setError: setInviteError,
    formState: { errors: inviteErrors },
  } = useForm<InviteValues>({
    resolver: zodResolver(inviteSchema),
    defaultValues: { email: "", role: "viewer" },
  });

  const onInviteSubmit = handleInviteSubmit((values) => {
    if (inviteMutation.isPending) return;
    inviteMutation.mutate(values, {
      onSuccess: () => {
        resetInvite({ email: "", role: "viewer" });
      },
      onError: (error) => {
        applyServerErrors(error, setInviteError, ["email", "role"]);
        toast.error(errorMessage(error));
      },
    });
  });

  const copyInviteLink = async () => {
    if (!createdInvitation?.accept_url) return;
    try {
      await navigator.clipboard.writeText(createdInvitation.accept_url);
      toast.success("Invite link copied");
    } catch {
      toast.error("Could not copy the link. Select and copy it manually.");
    }
  };

  const userColumns: DataTableColumn<UserSummary>[] = [
    {
      key: "member",
      header: "Member",
      render: (member) => (
        <div className="flex items-center gap-3">
          <Avatar className="size-8">
            <AvatarFallback>{initials(member.full_name)}</AvatarFallback>
          </Avatar>
          <div className="min-w-0">
            <p className="truncate font-medium text-foreground">
              {member.full_name}
              {member.id === currentUser?.id ? (
                <span className="ml-1.5 text-xs font-normal text-muted-foreground">(you)</span>
              ) : null}
            </p>
            <p className="truncate text-xs text-muted-foreground">{member.email}</p>
          </div>
        </div>
      ),
    },
    {
      key: "role",
      header: "Role",
      render: (member) => (
        <Select
          value={member.role}
          onValueChange={(value) =>
            updateUserMutation.mutate({ userId: member.id, payload: { role: value as Role } })
          }
          disabled={updateUserMutation.isPending}
        >
          <SelectTrigger className="w-[130px]" aria-label={`Role for ${member.full_name}`}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {ROLE_OPTIONS.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      ),
    },
    {
      key: "status",
      header: "Status",
      render: (member) => (
        <Badge variant={member.is_active ? "success" : "secondary"}>
          {member.is_active ? "Active" : "Inactive"}
        </Badge>
      ),
    },
    {
      key: "last-login",
      header: "Last login",
      render: (member) => (
        <span className="text-muted-foreground">
          {member.last_login_at ? formatDateTime(member.last_login_at, currentUser?.timezone) : "Never"}
        </span>
      ),
    },
    {
      key: "actions",
      header: <span className="sr-only">Actions</span>,
      headerClassName: "text-right",
      className: "text-right",
      render: (member) =>
        member.is_active ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setDeactivateTarget(member)}
            disabled={member.id === currentUser?.id || updateUserMutation.isPending}
          >
            Deactivate
          </Button>
        ) : (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() =>
              updateUserMutation.mutate({ userId: member.id, payload: { is_active: true } })
            }
            disabled={updateUserMutation.isPending}
          >
            Activate
          </Button>
        ),
    },
  ];

  const invitationColumns: DataTableColumn<Invitation>[] = [
    {
      key: "email",
      header: "Email",
      render: (invitation) => <span className="font-medium">{invitation.email}</span>,
    },
    {
      key: "role",
      header: "Role",
      render: (invitation) => <Badge variant="secondary">{roleLabel(invitation.role)}</Badge>,
    },
    {
      key: "expires",
      header: "Expires",
      render: (invitation) => (
        <span className="text-muted-foreground">
          {formatDateTime(invitation.expires_at, currentUser?.timezone)}
        </span>
      ),
    },
    {
      key: "actions",
      header: <span className="sr-only">Actions</span>,
      headerClassName: "text-right",
      className: "text-right",
      render: (invitation) => (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => setRevokeTarget(invitation)}
          disabled={revokeMutation.isPending}
        >
          Revoke
        </Button>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <ShieldCheck className="size-4 text-primary-text" />
            <CardTitle>Team members</CardTitle>
          </div>
          <CardDescription>
            Roles take effect immediately. The workspace always keeps at least one active Admin.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="relative max-w-sm">
            <Input
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              placeholder="Search by name or email…"
              aria-label="Search team members"
            />
          </div>
          {usersQuery.isError ? (
            <ErrorState
              message={errorMessage(usersQuery.error)}
              onRetry={() => void usersQuery.refetch()}
            />
          ) : (
            <>
              <DataTable
                columns={userColumns}
                data={usersQuery.data?.items ?? []}
                getRowKey={(member) => member.id}
                ariaLabel="Team members table"
                loading={usersQuery.isLoading}
                empty={
                  <EmptyState
                    icon={ShieldCheck}
                    title="No team members match your search"
                    description="Try a different name or email address."
                  />
                }
              />
              {usersQuery.data ? (
                <Pagination
                  page={usersQuery.data.page}
                  pages={usersQuery.data.pages}
                  total={usersQuery.data.total}
                  pageSize={usersQuery.data.page_size}
                  onPageChange={(nextPage) => setPageParams({ page: String(nextPage) })}
                />
              ) : null}
            </>
          )}
        </CardContent>
      </Card>

      <div className="grid gap-4 xl:grid-cols-5">
        <Card className="xl:col-span-2">
          <CardHeader>
            <div className="flex items-center gap-2">
              <UserPlus className="size-4 text-primary-text" />
              <CardTitle>Invite a teammate</CardTitle>
            </div>
            <CardDescription>
              Create a one-time invitation link and share it directly. Links expire after 7 days.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <form onSubmit={onInviteSubmit} className="space-y-4" noValidate>
              <FormField
                label="Email"
                htmlFor="invite-email"
                error={inviteErrors.email?.message}
                required
              >
                <Input
                  id="invite-email"
                  type="email"
                  placeholder="teammate@company.com"
                  aria-invalid={Boolean(inviteErrors.email)}
                  {...registerInvite("email")}
                />
              </FormField>
              <FormField label="Role" htmlFor="invite-role" error={inviteErrors.role?.message} required>
                <Controller
                  control={inviteControl}
                  name="role"
                  render={({ field }) => (
                    <Select value={field.value} onValueChange={field.onChange}>
                      <SelectTrigger id="invite-role">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {ROLE_OPTIONS.map((option) => (
                          <SelectItem key={option.value} value={option.value}>
                            {option.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                />
              </FormField>
              <Button type="submit" className="w-full" disabled={inviteMutation.isPending}>
                {inviteMutation.isPending ? <Loader2 className="animate-spin" /> : <MailPlus />}
                Create invite link
              </Button>
            </form>

            {createdInvitation?.accept_url ? (
              <div className="space-y-2 rounded-lg border border-primary/25 bg-primary/5 p-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-medium text-foreground">
                    Invite link for {createdInvitation.email}
                  </p>
                  <Button type="button" variant="outline" size="sm" onClick={() => void copyInviteLink()}>
                    <Copy />
                    Copy
                  </Button>
                </div>
                <p className="rounded-md bg-background/60 p-2 font-mono text-[11px] break-all text-muted-foreground select-all">
                  {createdInvitation.accept_url}
                </p>
                <p className="text-[11px] text-muted-foreground">
                  This link is shown only once. Share it securely.
                </p>
              </div>
            ) : null}
          </CardContent>
        </Card>

        <Card className="xl:col-span-3">
          <CardHeader>
            <CardTitle>Pending invitations</CardTitle>
            <CardDescription>
              Revoke an invitation to invalidate its link immediately.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {invitationsQuery.isError ? (
              <ErrorState
                message={errorMessage(invitationsQuery.error)}
                onRetry={() => void invitationsQuery.refetch()}
              />
            ) : (
              <DataTable
                columns={invitationColumns}
                data={invitationsQuery.data?.items ?? []}
                getRowKey={(invitation) => invitation.id}
                ariaLabel="Pending invitations table"
                loading={invitationsQuery.isLoading}
                empty={
                  <EmptyState
                    icon={MailPlus}
                    title="No pending invitations"
                    description="Create an invite link to add someone to your workspace."
                  />
                }
              />
            )}
          </CardContent>
        </Card>
      </div>

      <ConfirmDialog
        open={Boolean(revokeTarget)}
        onOpenChange={(open) => {
          if (!open) setRevokeTarget(null);
        }}
        title="Revoke invitation?"
        description={
          revokeTarget
            ? `The invite link for ${revokeTarget.email} will stop working immediately. You can create a new invitation later.`
            : ""
        }
        confirmLabel="Revoke invitation"
        isPending={revokeMutation.isPending}
        onConfirm={() => {
          if (!revokeTarget) return;
          revokeMutation.mutate(revokeTarget.id, {
            onSettled: () => setRevokeTarget(null),
          });
        }}
      />

      <ConfirmDialog
        open={Boolean(deactivateTarget)}
        onOpenChange={(open) => {
          if (!open) setDeactivateTarget(null);
        }}
        title="Deactivate team member?"
        description={
          deactivateTarget
            ? `“${deactivateTarget.full_name}” will be signed out immediately and will not be able to sign in until reactivated. Their stock movement history is preserved.`
            : ""
        }
        confirmLabel="Deactivate"
        isPending={updateUserMutation.isPending}
        onConfirm={() => {
          if (!deactivateTarget) return;
          updateUserMutation.mutate(
            { userId: deactivateTarget.id, payload: { is_active: false } },
            { onSettled: () => setDeactivateTarget(null) },
          );
        }}
      />
    </div>
  );
}

function AppearanceSection() {
  const { theme, setTheme } = useTheme();

  return (
    <Card className="max-w-3xl">
      <CardHeader>
        <CardTitle>Appearance</CardTitle>
        <CardDescription>
          Choose how StockFlow looks on this device. The preference is stored in your browser.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-3 sm:grid-cols-3">
        {THEME_OPTIONS.map((option) => {
          const active = theme === option.value;
          const Icon = option.icon;
          return (
            <button
              key={option.value}
              type="button"
              onClick={() => setTheme(option.value)}
              aria-pressed={active}
              className={cn(
                "flex flex-col items-start gap-2 rounded-xl border p-4 text-left transition-colors",
                active
                  ? "border-primary bg-primary/8 ring-1 ring-primary/30"
                  : "border-border hover:bg-muted/40",
              )}
            >
              <div className="flex w-full items-center justify-between">
                <div className="flex size-9 items-center justify-center rounded-lg bg-muted text-foreground">
                  <Icon className="size-4" />
                </div>
                {active ? <Check className="size-4 text-primary-text" /> : null}
              </div>
              <div>
                <p className="text-sm font-medium text-foreground">{option.label}</p>
                <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                  {option.description}
                </p>
              </div>
            </button>
          );
        })}
      </CardContent>
    </Card>
  );
}
