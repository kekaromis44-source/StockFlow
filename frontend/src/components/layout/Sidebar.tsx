import { useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowLeftRight,
  BarChart3,
  LayoutDashboard,
  Package,
  Settings,
  Tags,
  Truck,
} from "lucide-react";
import { NavLink } from "react-router-dom";
import { Brand } from "@/components/layout/Brand";
import { useAuth } from "@/hooks/use-auth";
import { roleLabel } from "@/lib/format";
import { cn } from "@/lib/utils";
import { alertsApi } from "@/services/alerts";

const NAV_SECTIONS = [
  {
    label: "Overview",
    items: [
      { to: "/", label: "Dashboard", icon: LayoutDashboard, end: true },
      { to: "/reports", label: "Reports", icon: BarChart3 },
    ],
  },
  {
    label: "Inventory",
    items: [
      { to: "/products", label: "Products", icon: Package },
      { to: "/categories", label: "Categories", icon: Tags },
      { to: "/stock-movements", label: "Stock Movements", icon: ArrowLeftRight },
      { to: "/suppliers", label: "Suppliers", icon: Truck },
      { to: "/alerts", label: "Alerts", icon: AlertTriangle, alertBadge: true },
    ],
  },
  {
    label: "System",
    items: [{ to: "/settings", label: "Settings", icon: Settings }],
  },
] as const;

interface SidebarProps {
  onNavigate?: () => void;
  className?: string;
}

export function Sidebar({ onNavigate, className }: SidebarProps) {
  const { user } = useAuth();
  const summaryQuery = useQuery({
    queryKey: ["alerts-summary"],
    queryFn: alertsApi.summary,
    refetchInterval: 60_000,
  });
  const alertCount = summaryQuery.data?.total ?? 0;

  return (
    <div className={cn("flex h-full flex-col bg-sidebar text-sidebar-foreground", className)}>
      <div className="flex h-16 items-center px-5">
        <Brand />
      </div>

      <nav className="flex-1 space-y-6 overflow-y-auto px-3 py-4" aria-label="Primary navigation">
        {NAV_SECTIONS.map((section) => (
          <div key={section.label} className="space-y-1">
            <p className="px-3 pb-1.5 text-[11px] font-semibold tracking-[0.14em] text-muted-foreground uppercase">
              {section.label}
            </p>
            {section.items.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={"end" in item ? item.end : false}
                onClick={onNavigate}
                className={({ isActive }) =>
                  cn(
                    "flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors",
                    isActive
                      ? "bg-sidebar-accent font-medium text-sidebar-accent-foreground"
                      : "text-sidebar-foreground hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground",
                  )
                }
              >
                <item.icon className="size-4 shrink-0" />
                <span className="truncate">{item.label}</span>
                {"alertBadge" in item && item.alertBadge && alertCount > 0 ? (
                  <span className="ml-auto rounded-full bg-destructive/15 px-2 py-0.5 text-[11px] font-semibold text-destructive-text">
                    {alertCount}
                  </span>
                ) : null}
              </NavLink>
            ))}
          </div>
        ))}
      </nav>

      <div className="border-t border-border p-4">
        <div className="rounded-lg border border-border bg-background/40 p-3">
          <p className="truncate text-sm font-medium text-foreground">
            {user?.organization_name}
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {user ? `${roleLabel(user.role)} workspace` : "Workspace"}
          </p>
        </div>
      </div>
    </div>
  );
}
