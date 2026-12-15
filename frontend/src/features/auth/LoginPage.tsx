import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { useForm } from "react-hook-form";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { ErrorState } from "@/components/common/ErrorState";
import { FormField } from "@/components/common/FormField";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/hooks/use-auth";
import { errorMessage } from "@/lib/api-client";
import { applyServerErrors } from "@/lib/forms";
import { authApi } from "@/services/auth";
import { loginSchema, type LoginValues } from "@/features/auth/schemas";

export function LoginPage() {
  const { login, status } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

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
  } = useForm<LoginValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: "", password: "" },
  });

  const mutation = useMutation({ mutationFn: login });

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
  if (setupStatus.data?.requires_setup) {
    return <Navigate to="/setup" replace />;
  }

  const onSubmit = handleSubmit((values) => {
    if (mutation.isPending) return;
    mutation.mutate(values, {
      onSuccess: () => {
        toast.success("Welcome back");
        const state = location.state as { from?: { pathname?: string } } | null;
        navigate(state?.from?.pathname ?? "/", { replace: true });
      },
      onError: (error) => {
        applyServerErrors(error, setError, ["email", "password"]);
        toast.error(errorMessage(error));
      },
    });
  });

  return (
    <div className="space-y-7">
      <div className="space-y-2">
        <p className="text-xs font-semibold tracking-[0.16em] text-primary-text uppercase">Welcome back</p>
        <h1 className="text-2xl font-semibold tracking-tight">Sign in to StockFlow</h1>
        <p className="text-sm text-muted-foreground">
          Use your workspace account to manage inventory and review activity.
        </p>
      </div>

      <form onSubmit={onSubmit} className="space-y-5" noValidate>
        <FormField label="Email" htmlFor="email" error={errors.email?.message} required>
          <Input
            id="email"
            type="email"
            autoComplete="email"
            placeholder="you@company.com"
            aria-invalid={Boolean(errors.email)}
            {...register("email")}
          />
        </FormField>

        <FormField label="Password" htmlFor="password" error={errors.password?.message} required>
          <Input
            id="password"
            type="password"
            autoComplete="current-password"
            placeholder="Enter your password"
            aria-invalid={Boolean(errors.password)}
            {...register("password")}
          />
        </FormField>

        <Button type="submit" className="w-full" disabled={mutation.isPending}>
          {mutation.isPending ? <Loader2 className="animate-spin" /> : null}
          Sign in
        </Button>
      </form>

      <p className="text-center text-xs leading-relaxed text-muted-foreground">
        Accounts are created by invitation. Ask your workspace administrator if you need access.
      </p>
    </div>
  );
}
