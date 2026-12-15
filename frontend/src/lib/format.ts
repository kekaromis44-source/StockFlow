import type { MovementType, ProductStatus, Role } from "@/types/api";

const EMPTY = "—";

function safeCurrency(currency: string): string {
  try {
    new Intl.NumberFormat("en-US", { style: "currency", currency }).format(0);
    return currency;
  } catch {
    return "USD";
  }
}

export function formatMoney(
  value: string | number,
  currency = "USD",
  options: Intl.NumberFormatOptions = {},
): string {
  const numeric = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(numeric)) return EMPTY;
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: safeCurrency(currency),
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
    ...options,
  }).format(numeric);
}

export function formatCompactMoney(value: string | number, currency = "USD"): string {
  const numeric = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(numeric)) return EMPTY;
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: safeCurrency(currency),
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(numeric);
}

export function formatNumber(value: number): string {
  if (!Number.isFinite(value)) return EMPTY;
  return new Intl.NumberFormat("en-US").format(value);
}

function formatWithTimezone(
  value: string | null | undefined,
  timezone: string | undefined,
  options: Intl.DateTimeFormatOptions,
): string {
  if (!value) return EMPTY;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return EMPTY;
  try {
    return new Intl.DateTimeFormat("en-US", {
      ...options,
      timeZone: timezone,
    }).format(date);
  } catch {
    return new Intl.DateTimeFormat("en-US", options).format(date);
  }
}

export function formatDateTime(value: string | null | undefined, timezone?: string): string {
  return formatWithTimezone(value, timezone, {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

export function formatDate(value: string | null | undefined, timezone?: string): string {
  return formatWithTimezone(value, timezone, { dateStyle: "medium" });
}

export function formatShortDate(value: string): string {
  const date = new Date(`${value}T00:00:00`);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" }).format(date);
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function roleLabel(role: Role): string {
  if (role === "admin") return "Admin";
  if (role === "manager") return "Manager";
  return "Viewer";
}

export function statusLabel(status: ProductStatus): string {
  if (status === "in_stock") return "In Stock";
  if (status === "low_stock") return "Low Stock";
  return "Out of Stock";
}

export function movementTypeLabel(type: MovementType): string {
  if (type === "in") return "Stock In";
  if (type === "out") return "Stock Out";
  return "Adjustment";
}

export function movementTypeTone(type: MovementType): "success" | "danger" | "warning" {
  if (type === "in") return "success";
  if (type === "out") return "danger";
  return "warning";
}
