import { Compass } from "lucide-react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";

export function NotFoundPage() {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-4 text-center">
      <div className="flex size-14 items-center justify-center rounded-2xl border border-border bg-card text-muted-foreground">
        <Compass className="size-6" />
      </div>
      <div className="space-y-1.5">
        <p className="text-xs font-semibold tracking-[0.16em] text-primary-text uppercase">404</p>
        <h1 className="text-2xl font-semibold tracking-tight">This page could not be found</h1>
        <p className="mx-auto max-w-md text-sm text-muted-foreground">
          The page may have been moved, or the link may be incorrect. Head back to the dashboard to
          continue working.
        </p>
      </div>
      <Button asChild>
        <Link to="/">Back to dashboard</Link>
      </Button>
    </div>
  );
}
