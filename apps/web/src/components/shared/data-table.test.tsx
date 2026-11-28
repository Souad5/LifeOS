import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ColumnDef } from "@tanstack/react-table";
import { beforeEach, describe, expect, it } from "vitest";
import { DataTable } from "./data-table";

interface Row {
  name: string;
  n: number;
}
const columns: ColumnDef<Row, unknown>[] = [
  { id: "name", header: "Name", accessorFn: (r) => r.name },
  { id: "n", header: "Number", accessorFn: (r) => r.n },
];
const names = () =>
  within(screen.getByRole("table"))
    .getAllByRole("row")
    .slice(1)
    .map((r) => r.textContent);

describe("DataTable", () => {
  it("sorts a column when its header is pressed, and says which way", async () => {
    const data = [
      { name: "b", n: 2 },
      { name: "a", n: 3 },
      { name: "c", n: 1 },
    ];
    render(<DataTable data={data} columns={columns} label="Things" />);
    expect(names()).toEqual(["b2", "a3", "c1"]);
    await userEvent.click(screen.getByRole("button", { name: "Number" }));
    // Numbers sort biggest-first on the first press, then flip.
    expect(names()).toEqual(["a3", "b2", "c1"]);
    expect(screen.getByRole("columnheader", { name: "Number" })).toHaveAttribute("aria-sort", "descending");
    await userEvent.click(screen.getByRole("button", { name: "Number" }));
    expect(names()).toEqual(["c1", "b2", "a3"]);
    expect(screen.getByRole("columnheader", { name: "Number" })).toHaveAttribute("aria-sort", "ascending");
  });

  it("pages long lists and hides the pager for short ones", async () => {
    const data = Array.from({ length: 5 }, (_, i) => ({ name: `r${i}`, n: i }));
    const { rerender } = render(<DataTable data={data} columns={columns} label="Things" pageSize={2} />);
    expect(screen.getByText("Page 1 of 3")).toBeInTheDocument();
    expect(names()).toHaveLength(2);
    await userEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(screen.getByText("Page 2 of 3")).toBeInTheDocument();
    rerender(<DataTable data={data.slice(0, 2)} columns={columns} label="Things" pageSize={2} />);
    expect(screen.queryByText(/Page \d/)).not.toBeInTheDocument();
  });

  describe("search", () => {
    const data = [
      { name: "Rent", n: 5000 },
      { name: "Bike cost", n: 3300 },
      { name: "Meal", n: 1160 },
    ];

    it("keeps only rows containing every search word, in any order and case, and says how many", () => {
      const { rerender } = render(<DataTable data={data} columns={columns} label="Things" search="bike" />);
      expect(names()).toEqual(["Bike cost3300"]);
      expect(screen.getByText("1 of 3 shown")).toBeInTheDocument();
      rerender(<DataTable data={data} columns={columns} label="Things" search="COST bike" />);
      expect(names()).toEqual(["Bike cost3300"]);
      rerender(<DataTable data={data} columns={columns} label="Things" search="1160" />);
      expect(names()).toEqual(["Meal1160"]);
      rerender(<DataTable data={data} columns={columns} label="Things" search="" />);
      expect(names()).toHaveLength(3);
      expect(screen.queryByText(/shown/)).not.toBeInTheDocument();
    });

    it("uses searchText when given, and says when nothing matches", () => {
      const searchText = (r: Row) => `${r.name} ৳${r.n / 100}`;
      const { rerender } = render(
        <DataTable data={data} columns={columns} label="Things" searchText={searchText} search="৳33" />,
      );
      expect(names()).toEqual(["Bike cost3300"]);
      rerender(
        <DataTable data={data} columns={columns} label="Things" searchText={searchText} search="zzz" />,
      );
      expect(screen.getByText(/Nothing matches “zzz”/)).toBeInTheDocument();
    });
  });

  describe("column order", () => {
    beforeEach(() => window.localStorage.clear());
    const headers = () => screen.getAllByRole("columnheader").map((h) => h.textContent?.trim());

    it("puts columns in the order remembered on this device", () => {
      window.localStorage.setItem("datatable-order:Things", JSON.stringify(["n", "name"]));
      render(<DataTable data={[{ name: "a", n: 1 }]} columns={columns} label="Things" />);
      expect(headers()).toEqual(["Number", "Name"]);
    });

    it("ignores a remembered order that no longer matches the columns", () => {
      window.localStorage.setItem("datatable-order:Things", JSON.stringify(["gone", "name"]));
      render(<DataTable data={[{ name: "a", n: 1 }]} columns={columns} label="Things" />);
      expect(headers()).toEqual(["Name", "Number"]);
    });

    it("gives every movable column a handle, and none to a fixed one", () => {
      const withActions: ColumnDef<Row, unknown>[] = [
        ...columns,
        { id: "actions", header: "Actions", enableSorting: false, meta: { fixed: true } },
      ];
      render(<DataTable data={[{ name: "a", n: 1 }]} columns={withActions} label="Things" />);
      expect(screen.getByRole("button", { name: "Move name column" })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Move n column" })).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Move actions column" })).not.toBeInTheDocument();
    });
  });
});
