import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ColumnDef } from "@tanstack/react-table";
import { describe, expect, it } from "vitest";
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
});
