import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { useForm } from "react-hook-form";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { ErrorState } from "@/components/common/ErrorState";
import { FormField } from "@/components/common/FormField";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/hooks/use-auth";
import { ApiError, errorMessage } from "@/lib/api-client";
import { applyServerErrors } from "@/lib/forms";
import { authApi } from "@/services/auth";
import { setupSchema, type SetupValues } from "@/features/auth/schemas";

export function SetupPage() {
  const { setup, status } = useAuth();
  const navigate = useNavigate();

  const setupStatus = useQuery({
    queryKey: ["setup-status"],
    queryFn: authApi.setupStatus,
    enabled: status !== "authenticated",
    retry: 1,
    staleTime: 0,
  });

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<SetupValues>({
    resolver: zodResolver(setupSchema),
    defaultValues: {
      organization_name: "",
      currency: "USD",
      timezone: "UTC",
      full_name: "",
      email: "",
      password: "",
      confirm_password: "",
    },
  });

  const mutation = useMutation({ mutationFn: setup });

  if (status === "authenticated") return <Navigate to="/" replace />;
  if (status === "loading" || setupStatus.isLoading) {
    return (
      <div className="flex items-center justify-center py-16 text-muted-foreground">
        <Loader2 className="size-6 animate-spin text-primary-text" />
      </div>
    );
  }
  if (setupStatus.isError) {
    return (
      <ErrorState
        title="Cannot reach StockFlow"
        message="The API is not responding. Check that the backend is running and try again."
        onRetry={() => void setupStatus.refetch()}
      />
    );
  }
  if (setupStatus.data && !setupStatus.data.requires_setup) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Workspace already configured</CardTitle>
          <CardDescription>
            StockFlow is already set up. Sign in with your account, or ask your administrator for an
            invitation.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button asChild className="w-full">
            <Link to="/login">Go to sign in</Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  const onSubmit = handleSubmit((values) => {
    if (mutation.isPending) return;
    mutation.mutate(
      {
        organization_name: values.organization_name,
        currency: values.currency.toUpperCase(),
        timezone: values.timezone,
        full_name: values.full_name,
        email: values.email,
        password: values.password,
      },
      {
        onSuccess: () => {
          toast.success("Workspace created");
          navigate("/", { replace: true });
        },
        onError: (error) => {
          applyServerErrors(error, setError, [
            "organization_name",
            "currency",
            "timezone",
            "full_name",
            "email",
            "password",
          ]);
          if (error instanceof ApiError && error.code === "setup_completed") {
            void setupStatus.refetch();
          }
          toast.error(errorMessage(error));
        },
      },
    );
  });

  return (
    <div className="space-y-7">
      <div className="space-y-2">
        <p className="text-xs font-semibold tracking-[0.16em] text-primary-text uppercase">First-run setup</p>
        <h1 className="text-2xl font-semibold tracking-tight">Create your workspace</h1>
        <p className="text-sm text-muted-foreground">
          Set up your organization and the first administrator account. You can invite the rest of
          your team afterwards.
        </p>
      </div>

      <form onSubmit={onSubmit} className="space-y-5" noValidate>
        <FormField
          label="Organization name"
          htmlFor="organization_name"
          error={errors.organization_name?.message}
          required
        >
          <Input
            id="organization_name"
            autoComplete="organization"
            placeholder="Acme Retail"
            aria-invalid={Boolean(errors.organization_name)}
            {...register("organization_name")}
          />
        </FormField>

        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label="Currency" htmlFor="currency" error={errors.currency?.message} required>
            <Input
              id="currency"
              placeholder="USD"
              maxLength={3}
              className="uppercase"
              aria-invalid={Boolean(errors.currency)}
              {...register("currency")}
            />
          </FormField>
          <FormField
            label="Timezone"
            htmlFor="timezone"
            error={errors.timezone?.message}
            hint="IANA name, e.g. Europe/Moscow"
            required
          >
            <Input
              id="timezone"
              placeholder="UTC"
              aria-invalid={Boolean(errors.timezone)}
              {...register("timezone")}
            />
          </FormField>
        </div>

        <FormField label="Your name" htmlFor="full_name" error={errors.full_name?.message} required>
          <Input
            id="full_name"
            autoComplete="name"
            placeholder="Alex Morgan"
            aria-invalid={Boolean(errors.full_name)}
            {...register("full_name")}
          />
        </FormField>

        <FormField label="Work email" htmlFor="email" error={errors.email?.message} required>
          <Input
            id="email"
            type="email"
            autoComplete="email"
            placeholder="you@company.com"
            aria-invalid={Boolean(errors.email)}
            {...register("email")}
          />
        </FormField>

        <div className="grid gap-4 sm:grid-cols-2">
          <FormField
            label="Password"
            htmlFor="password"
            error={errors.password?.message}
            hint="10+ characters, one letter and one digit"
            required
          >
            <Input
              id="password"
              type="password"
              autoComplete="new-password"
              aria-invalid={Boolean(errors.password)}
              {...register("password")}
            />
          </FormField>
          <FormField
            label="Confirm password"
            htmlFor="confirm_password"
            error={errors.confirm_password?.message}
            required
          >
            <Input
              id="confirm_password"
              type="password"
              autoComplete="new-password"
              aria-invalid={Boolean(errors.confirm_password)}
              {...register("confirm_password")}
            />
          </FormField>
        </div>

        <Button type="submit" className="w-full" disabled={mutation.isPending}>
          {mutation.isPending ? <Loader2 className="animate-spin" /> : null}
          Create workspace
        </Button>
      </form>

      <p className="text-center text-xs text-muted-foreground">
        Already configured?{" "}
        <Link to="/login" className="font-medium text-primary-text hover:underline">
          Sign in
        </Link>
      </p>
    </div>
  );
}
