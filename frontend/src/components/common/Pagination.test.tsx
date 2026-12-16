import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Pagination } from "@/components/common/Pagination";

describe("Pagination", () => {
  it("renders nothing when there are no records", () => {
    const { container } = render(
      <Pagination page={1} pages={0} total={0} pageSize={10} onPageChange={vi.fn()} />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("shows the visible range and current page", () => {
    render(<Pagination page={2} pages={4} total={35} pageSize={10} onPageChange={vi.fn()} />);
    expect(screen.getByText(/Showing/)).toHaveTextContent("Showing 11–20 of 35");
    expect(screen.getByText("Page 2 of 4")).toBeInTheDocument();
  });

  it("disables previous on the first page and next on the last page", () => {
    const { rerender } = render(
      <Pagination page={1} pages={1} total={3} pageSize={10} onPageChange={vi.fn()} />,
    );
    expect(screen.getByRole("button", { name: "Previous page" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Next page" })).toBeDisabled();

    rerender(<Pagination page={2} pages={3} total={25} pageSize={10} onPageChange={vi.fn()} />);
    expect(screen.getByRole("button", { name: "Previous page" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Next page" })).toBeEnabled();
  });

  it("requests the adjacent pages", () => {
    const onPageChange = vi.fn();
    render(<Pagination page={2} pages={3} total={25} pageSize={10} onPageChange={onPageChange} />);
    fireEvent.click(screen.getByRole("button", { name: "Previous page" }));
    fireEvent.click(screen.getByRole("button", { name: "Next page" }));
    expect(onPageChange).toHaveBeenNthCalledWith(1, 1);
    expect(onPageChange).toHaveBeenNthCalledWith(2, 3);
  });
});
