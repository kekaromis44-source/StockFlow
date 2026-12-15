import { ShieldAlert } from "lucide-react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";

export function ForbiddenPage() {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-4 text-center">
      <div className="flex size-14 items-center justify-center rounded-2xl border border-border bg-card text-destructive-text">
        <ShieldAlert className="size-6" />
      </div>
      <div className="space-y-1.5">
        <p className="text-xs font-semibold tracking-[0.16em] text-primary-text uppercase">403</p>
        <h1 className="text-2xl font-semibold tracking-tight">You don’t have access to this page</h1>
        <p className="mx-auto max-w-md text-sm text-muted-foreground">
          Your role does not allow this action. If you believe this is a mistake, ask a workspace
          administrator to review your permissions.
        </p>
      </div>
      <Button asChild>
        <Link to="/">Back to dashboard</Link>
      </Button>
    </div>
  );
}
