import { describe, expect, it } from "vitest";
import {
  formatCompactMoney,
  formatDate,
  formatDateTime,
  formatMoney,
  formatNumber,
  formatShortDate,
  initials,
  movementTypeLabel,
  movementTypeTone,
  roleLabel,
  statusLabel,
} from "@/lib/format";

describe("formatMoney", () => {
  it("formats numeric and string amounts with two decimals", () => {
    expect(formatMoney(1234.5, "USD")).toBe("$1,234.50");
    expect(formatMoney("40.00", "USD")).toBe("$40.00");
  });

  it("falls back to USD for invalid currency codes", () => {
    expect(formatMoney(10, "not-a-currency")).toBe("$10.00");
  });

  it("returns an em dash for non-finite input", () => {
    expect(formatMoney("nope")).toBe("—");
    expect(formatMoney(Number.NaN)).toBe("—");
  });

  it("formats compact currency", () => {
    expect(formatCompactMoney(12_500, "USD")).toBe("$12.5K");
  });
});

describe("formatNumber", () => {
  it("groups thousands and rejects non-finite values", () => {
    expect(formatNumber(1234567)).toBe("1,234,567");
    expect(formatNumber(Number.POSITIVE_INFINITY)).toBe("—");
  });
});

describe("date formatting", () => {
  it("formats dates in the requested timezone", () => {
    expect(formatDate("2026-01-01T00:30:00Z", "America/New_York")).toBe("Dec 31, 2025");
    expect(formatDateTime("2026-01-01T00:30:00Z", "UTC")).toContain("Jan 1, 2026");
  });

  it("falls back to the runtime timezone when the timezone is invalid", () => {
    expect(formatDate("2026-01-01T12:00:00Z", "Not/AZone")).not.toBe("—");
  });

  it("returns an em dash for missing or invalid dates", () => {
    expect(formatDate(null)).toBe("—");
    expect(formatDate("not-a-date")).toBe("—");
  });

  it("formats short dates from calendar dates", () => {
    expect(formatShortDate("2026-12-16")).toBe("Dec 16");
    expect(formatShortDate("invalid")).toBe("invalid");
  });
});

describe("label helpers", () => {
  it("builds initials", () => {
    expect(initials("Alex Morgan")).toBe("AM");
    expect(initials("Cher")).toBe("CH");
    expect(initials("   ")).toBe("?");
  });

  it("maps roles, statuses, and movement types", () => {
    expect(roleLabel("admin")).toBe("Admin");
    expect(roleLabel("manager")).toBe("Manager");
    expect(roleLabel("viewer")).toBe("Viewer");
    expect(statusLabel("in_stock")).toBe("In Stock");
    expect(statusLabel("low_stock")).toBe("Low Stock");
    expect(statusLabel("out_of_stock")).toBe("Out of Stock");
    expect(movementTypeLabel("in")).toBe("Stock In");
    expect(movementTypeLabel("out")).toBe("Stock Out");
    expect(movementTypeLabel("adjustment")).toBe("Adjustment");
    expect(movementTypeTone("in")).toBe("success");
    expect(movementTypeTone("out")).toBe("danger");
    expect(movementTypeTone("adjustment")).toBe("warning");
  });
});
