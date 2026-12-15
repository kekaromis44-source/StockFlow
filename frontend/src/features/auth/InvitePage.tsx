import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";
import { Loader2, Link2Off } from "lucide-react";
import { useForm } from "react-hook-form";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";
import { toast } from "sonner";
import { FormField } from "@/components/common/FormField";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/hooks/use-auth";
import { errorMessage } from "@/lib/api-client";
import { applyServerErrors } from "@/lib/forms";
import { inviteSchema, type InviteValues } from "@/features/auth/schemas";

export function InvitePage() {
  const { token } = useParams<{ token: string }>();
  const { acceptInvitation, status } = useAuth();
  const navigate = useNavigate();

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<InviteValues>({
    resolver: zodResolver(inviteSchema),
    defaultValues: { full_name: "", password: "", confirm_password: "" },
  });

  const mutation = useMutation({ mutationFn: acceptInvitation });

  if (status === "authenticated") return <Navigate to="/" replace />;
  if (status === "loading") {
    return (
      <div className="flex items-center justify-center py-16 text-muted-foreground">
        <Loader2 className="size-6 animate-spin text-primary-text" />
      </div>
    );
  }
  if (!token) {
    return (
      <div className="space-y-5 text-center">
        <div className="mx-auto flex size-12 items-center justify-center rounded-xl bg-destructive/10 text-destructive-text">
          <Link2Off className="size-5" />
        </div>
        <div className="space-y-1.5">
          <h1 className="text-xl font-semibold">This invitation link is incomplete</h1>
          <p className="text-sm text-muted-foreground">
            Ask your administrator to create a new invitation and share the full link with you.
          </p>
        </div>
        <Button asChild variant="outline">
          <Link to="/login">Go to sign in</Link>
        </Button>
      </div>
    );
  }

  const onSubmit = handleSubmit((values) => {
    if (mutation.isPending) return;
    mutation.mutate(
      { token, full_name: values.full_name, password: values.password },
      {
        onSuccess: () => {
          toast.success("Welcome to StockFlow");
          navigate("/", { replace: true });
        },
        onError: (error) => {
          applyServerErrors(error, setError, ["full_name", "password"]);
          toast.error(errorMessage(error));
        },
      },
    );
  });

  return (
    <div className="space-y-7">
      <div className="space-y-2">
        <p className="text-xs font-semibold tracking-[0.16em] text-primary-text uppercase">Invitation</p>
        <h1 className="text-2xl font-semibold tracking-tight">Join your team on StockFlow</h1>
        <p className="text-sm text-muted-foreground">
          Choose your name and a password to activate your account.
        </p>
      </div>

      <form onSubmit={onSubmit} className="space-y-5" noValidate>
        <FormField label="Your name" htmlFor="full_name" error={errors.full_name?.message} required>
          <Input
            id="full_name"
            autoComplete="name"
            placeholder="Alex Morgan"
            aria-invalid={Boolean(errors.full_name)}
            {...register("full_name")}
          />
        </FormField>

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

        <Button type="submit" className="w-full" disabled={mutation.isPending}>
          {mutation.isPending ? <Loader2 className="animate-spin" /> : null}
          Accept invitation
        </Button>
      </form>

      <p className="text-center text-xs text-muted-foreground">
        Already have an account?{" "}
        <Link to="/login" className="font-medium text-primary-text hover:underline">
          Sign in
        </Link>
      </p>
    </div>
  );
}
