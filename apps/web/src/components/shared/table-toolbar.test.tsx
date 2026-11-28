import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { TableToolbar } from "./table-toolbar";

function Harness({ onClear = vi.fn(), active = 0 }: { onClear?: () => void; active?: number }) {
  const [search, setSearch] = useState("");
  return (
    <TableToolbar
      search={search}
      onSearch={setSearch}
      label="Search things"
      placeholder="Search things"
      activeFilters={active}
      onClearFilters={onClear}
      filters={<p>Pick a thing</p>}
    />
  );
}

describe("TableToolbar", () => {
  it("has search on the left and the filters beside it, always visible", () => {
    render(<Harness />);
    const search = screen.getByRole("searchbox", { name: "Search things" });
    const filters = screen.getByText("Pick a thing");
    // Search comes first in the page, so it sits on the left; the filters follow on the right.
    expect(search.compareDocumentPosition(filters) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("types into search and clears it with the X", async () => {
    render(<Harness />);
    await userEvent.type(screen.getByRole("searchbox"), "bike");
    expect(screen.getByRole("searchbox")).toHaveValue("bike");
    await userEvent.click(screen.getByRole("button", { name: "Clear search" }));
    expect(screen.getByRole("searchbox")).toHaveValue("");
  });

  it("offers 'Clear filters' only while filters are narrowing the table", async () => {
    const onClear = vi.fn();
    const { rerender } = render(<Harness active={0} onClear={onClear} />);
    expect(screen.queryByRole("button", { name: "Clear filters" })).not.toBeInTheDocument();
    rerender(<Harness active={2} onClear={onClear} />);
    await userEvent.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(onClear).toHaveBeenCalled();
  });

  it("is just a search box when the page has no filters", () => {
    render(<TableToolbar search="" onSearch={() => {}} label="Search" placeholder="Search" />);
    expect(screen.getByRole("searchbox")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Filter/ })).not.toBeInTheDocument();
  });
});
