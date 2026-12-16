import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { DataTable, type DataTableColumn } from "@/components/common/DataTable";

interface Row {
  id: string;
  name: string;
}

const columns: DataTableColumn<Row>[] = [
  { key: "name", header: "Name", render: (row) => row.name },
];

const rows: Row[] = [
  { id: "1", name: "Wireless Mouse" },
  { id: "2", name: "USB Hub" },
];

describe("DataTable", () => {
  it("renders a labelled, keyboard-focusable scroll region", () => {
    render(
      <DataTable
        columns={columns}
        data={rows}
        getRowKey={(row) => row.id}
        ariaLabel="Products table"
      />,
    );

    const region = screen.getByRole("region", { name: "Products table" });
    expect(region).toHaveAttribute("tabindex", "0");
    expect(region).toContainElement(screen.getByText("Wireless Mouse"));
  });

  it("exposes a loading status and skeleton rows", () => {
    render(
      <DataTable
        columns={columns}
        data={[]}
        getRowKey={(row) => row.id}
        loading
        ariaLabel="Products table"
      />,
    );

    expect(screen.getByRole("status")).toHaveTextContent("Loading data…");
    expect(screen.queryByText("Wireless Mouse")).not.toBeInTheDocument();
  });

  it("renders the empty state inside the table", () => {
    render(
      <DataTable
        columns={columns}
        data={[]}
        getRowKey={(row) => row.id}
        ariaLabel="Products table"
        empty={<p>No products yet</p>}
      />,
    );

    expect(screen.getByText("No products yet")).toBeInTheDocument();
  });
});
