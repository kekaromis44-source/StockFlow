import { ChevronRight } from "lucide-react";
import { Link, useMatches } from "react-router-dom";
import { cn } from "@/lib/utils";

interface RouteHandle {
  crumb?: string;
  to?: string;
}

export function Breadcrumbs() {
  const matches = useMatches();
  const crumbs = matches
    .map((match) => match.handle as RouteHandle | undefined)
    .filter((handle): handle is RouteHandle => Boolean(handle?.crumb));

  if (crumbs.length === 0) return null;

  return (
    <nav aria-label="Breadcrumb" className="hidden min-w-0 items-center gap-1.5 md:flex">
      {crumbs.map((crumb, index) => {
        const isLast = index === crumbs.length - 1;
        return (
          <span key={`${crumb.crumb}-${index}`} className="flex min-w-0 items-center gap-1.5">
            {index > 0 ? (
              <ChevronRight className="size-3.5 shrink-0 text-muted-foreground/70" />
            ) : null}
            {isLast || !crumb.to ? (
              <span
                className={cn(
                  "truncate text-sm",
                  isLast ? "font-medium text-foreground" : "text-muted-foreground",
                )}
                aria-current={isLast ? "page" : undefined}
              >
                {crumb.crumb}
              </span>
            ) : (
              <Link
                to={crumb.to}
                className="truncate text-sm text-muted-foreground transition-colors hover:text-foreground"
              >
                {crumb.crumb}
              </Link>
            )}
          </span>
        );
      })}
    </nav>
  );
}
