import { act, fireEvent, screen } from "@testing-library/react";
import { useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useSearchQuery } from "@/hooks/use-search-query";
import { renderWithProviders } from "@/test/render";

function SearchProbe({ onCommit }: { onCommit?: () => void }) {
  const { value, input, setInput } = useSearchQuery("q", onCommit);
  const location = useLocation();
  return (
    <div>
      <input aria-label="Search" value={input} onChange={(e) => setInput(e.target.value)} />
      <span data-testid="value">{value}</span>
      <span data-testid="url">{location.search}</span>
    </div>
  );
}

describe("useSearchQuery", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("debounces input into the URL and removes the page parameter", () => {
    const onCommit = vi.fn();
    renderWithProviders(<SearchProbe onCommit={onCommit} />, { route: "/products?page=3&status=low" });

    fireEvent.change(screen.getByLabelText("Search"), { target: { value: "mouse" } });
    expect(screen.getByTestId("url")).toHaveTextContent("page=3");

    act(() => {
      vi.advanceTimersByTime(300);
    });

    expect(screen.getByTestId("value")).toHaveTextContent("mouse");
    expect(screen.getByTestId("url").textContent).toContain("q=mouse");
    expect(screen.getByTestId("url").textContent).toContain("status=low");
    expect(screen.getByTestId("url").textContent).not.toContain("page=");
    expect(onCommit).toHaveBeenCalledTimes(1);
  });

  it("does not navigate when the trimmed query is unchanged", () => {
    renderWithProviders(<SearchProbe />, { route: "/products?q=mouse" });
    fireEvent.change(screen.getByLabelText("Search"), { target: { value: "mouse  " } });
    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(screen.getByTestId("url")).toHaveTextContent("?q=mouse");
  });
});
