import { History, PackageCheck, ShieldCheck } from "lucide-react";
import { Outlet } from "react-router-dom";
import { Brand } from "@/components/layout/Brand";

const FEATURES = [
  {
    icon: PackageCheck,
    title: "Accurate stock, always",
    description: "Every receipt, sale, and adjustment updates one source of truth.",
  },
  {
    icon: History,
    title: "A complete audit trail",
    description: "Immutable movement history shows who changed what, when, and why.",
  },
  {
    icon: ShieldCheck,
    title: "Access that fits your team",
    description: "Admins, managers, and viewers each see only the right actions.",
  },
];

export function AuthLayout() {
  return (
    <div className="grid min-h-screen bg-background lg:grid-cols-[1.05fr_1fr]">
      <aside className="hidden flex-col justify-between border-r border-border bg-[#0d1014] p-10 text-zinc-100 lg:flex xl:p-14">
        <Brand className="[&_span]:text-white" />

        <div className="space-y-10">
          <div className="space-y-5">
            <span className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs font-medium text-zinc-300">
              <span className="size-1.5 rounded-full bg-primary" />
              Inventory control for growing shops
            </span>
            <h1 className="max-w-lg text-4xl leading-[1.08] font-semibold tracking-tight text-white xl:text-5xl">
              Stock you can trust. Decisions you can defend.
            </h1>
            <p className="max-w-md text-sm leading-relaxed text-zinc-400">
              StockFlow keeps products, suppliers, and every stock movement in one calm,
              auditable workspace — built for small shops and local businesses.
            </p>
          </div>

          <ul className="space-y-5">
            {FEATURES.map((feature) => (
              <li key={feature.title} className="flex gap-3.5">
                <div className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-primary-text">
                  <feature.icon className="size-4" />
                </div>
                <div className="space-y-0.5">
                  <p className="text-sm font-medium text-zinc-100">{feature.title}</p>
                  <p className="max-w-sm text-xs leading-relaxed text-zinc-400">
                    {feature.description}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </div>

        <p className="text-xs text-zinc-500">© 2026 StockFlow. Inventory management, simplified.</p>
      </aside>

      <main className="flex min-h-screen items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-md space-y-8">
          <Brand className="lg:hidden" />
          <Outlet />
        </div>
      </main>
    </div>
  );
}
