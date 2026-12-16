import { act, fireEvent, screen } from "@testing-library/react";
import { useLocation } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { parsePage, pickOption, useUrlParams } from "@/hooks/use-url-params";
import { renderWithProviders } from "@/test/render";

const DEFAULTS = {
  sort: "default",
  page: "1",
  category_id: "",
};

function Probe() {
  const [params, setParams] = useUrlParams(DEFAULTS);
  const location = useLocation();
  return (
    <div>
      <span data-testid="url">{location.search}</span>
      <span data-testid="sort">{params.sort}</span>
      <span data-testid="page">{parsePage(params.page)}</span>
      <span data-testid="category">{params.category_id}</span>
      <button onClick={() => setParams({ sort: "name", page: "2" })}>apply</button>
      <button onClick={() => setParams({ sort: "default", page: "1" })}>reset</button>
    </div>
  );
}

describe("useUrlParams", () => {
  it("reads defaults and URL values", () => {
    renderWithProviders(<Probe />, { route: "/items?sort=name&page=3&category_id=cat-1" });
    expect(screen.getByTestId("sort")).toHaveTextContent("name");
    expect(screen.getByTestId("page")).toHaveTextContent("3");
    expect(screen.getByTestId("category")).toHaveTextContent("cat-1");
  });

  it("writes non-default values and removes defaults", () => {
    renderWithProviders(<Probe />, { route: "/items" });
    fireEvent.click(screen.getByRole("button", { name: "apply" }));
    expect(screen.getByTestId("url")).toHaveTextContent("?sort=name&page=2");
    expect(screen.getByTestId("sort")).toHaveTextContent("name");
    expect(screen.getByTestId("page")).toHaveTextContent("2");

    fireEvent.click(screen.getByRole("button", { name: "reset" }));
    expect(screen.getByTestId("url")).toHaveTextContent("");
    expect(screen.getByTestId("sort")).toHaveTextContent("default");
    expect(screen.getByTestId("page")).toHaveTextContent("1");
  });

  it("preserves unrelated query parameters", () => {
    renderWithProviders(<Probe />, { route: "/items?inventory_q=mouse" });
    fireEvent.click(screen.getByRole("button", { name: "apply" }));
    expect(screen.getByTestId("url").textContent).toContain("inventory_q=mouse");
    expect(screen.getByTestId("url").textContent).toContain("sort=name");
  });

  it("composes updates issued in the same event handler", () => {
    function MultiProbe() {
      const [, setParams] = useUrlParams(DEFAULTS);
      const location = useLocation();
      return (
        <div>
          <span data-testid="url">{location.search}</span>
          <button
            onClick={() => {
              setParams({ sort: "name" });
              setParams({ category_id: "cat-2" });
            }}
          >
            update
          </button>
        </div>
      );
    }

    renderWithProviders(<MultiProbe />, { route: "/items" });
    act(() => {
      fireEvent.click(screen.getByRole("button", { name: "update" }));
    });
    expect(screen.getByTestId("url").textContent).toContain("sort=name");
    expect(screen.getByTestId("url").textContent).toContain("category_id=cat-2");
  });
});

describe("URL value helpers", () => {
  it("parses valid pages and falls back for invalid values", () => {
    expect(parsePage("4")).toBe(4);
    expect(parsePage("0")).toBe(1);
    expect(parsePage("-2")).toBe(1);
    expect(parsePage("abc")).toBe(1);
    expect(parsePage("1.5")).toBe(1);
  });

  it("accepts only known options", () => {
    const options = ["day", "week", "month"] as const;
    expect(pickOption("week", options, "day")).toBe("week");
    expect(pickOption("year", options, "day")).toBe("day");
  });
});

describe("query-string builder", () => {
  it("omits empty values", async () => {
    const { buildQuery } = await import("@/lib/query-string");
    expect(buildQuery({ a: 1, b: "", c: undefined, d: false })).toBe("?a=1&d=false");
    expect(buildQuery({ a: "" })).toBe("");
  });
});
