import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ColumnDef } from "@tanstack/react-table";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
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
    expect(screen.getByText("Showing 1–2 of 5")).toBeInTheDocument();
    expect(names()).toHaveLength(2);
    await userEvent.click(screen.getByRole("button", { name: "Next page" }));
    expect(screen.getByText("Showing 3–4 of 5")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Last page" }));
    expect(screen.getByText("Showing 5–5 of 5")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Next page" })).toBeDisabled();
    await userEvent.click(screen.getByRole("button", { name: "First page" }));
    expect(screen.getByRole("button", { name: "Previous page" })).toBeDisabled();
    rerender(<DataTable data={data.slice(0, 2)} columns={columns} label="Things" pageSize={2} />);
    expect(screen.queryByRole("navigation", { name: "Pagination" })).not.toBeInTheDocument();
  });

  describe("rows per page", () => {
    const many = Array.from({ length: 60 }, (_, i) => ({ name: `r${i}`, n: i }));
    afterEach(() => window.localStorage.clear());

    it("starts at 25 rows and lets you choose 10, 25, 50 or 100, going back to the first page", async () => {
      render(<DataTable data={many} columns={columns} label="Things" />);
      expect(names()).toHaveLength(25);
      expect(screen.getByText("Showing 1–25 of 60")).toBeInTheDocument();
      await userEvent.click(screen.getByRole("button", { name: "Page 2" }));
      expect(screen.getByText("Showing 26–50 of 60")).toBeInTheDocument();
      await userEvent.click(screen.getByRole("combobox", { name: "Rows per page" }));
      expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual(["10", "25", "50", "100"]);
      await userEvent.click(screen.getByRole("option", { name: "10" }));
      expect(names()).toHaveLength(10);
      expect(screen.getByText("Showing 1–10 of 60")).toBeInTheDocument();
    });

    it("remembers the choice for this table on this device", async () => {
      const { unmount } = render(<DataTable data={many} columns={columns} label="Things" />);
      await userEvent.click(screen.getByRole("combobox", { name: "Rows per page" }));
      await userEvent.click(screen.getByRole("option", { name: "50" }));
      unmount();
      render(<DataTable data={many} columns={columns} label="Things" />);
      expect(names()).toHaveLength(50);
    });

    it("counts only the rows that match the search", () => {
      render(<DataTable data={many} columns={columns} label="Things" search="r1" />);
      // r1, r10-r19 = 11 rows
      expect(screen.getByText("Showing 1–11 of 11")).toBeInTheDocument();
    });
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
