import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { PageActions, PageHeader } from "./page";

describe("PageHeader and PageActions", () => {
  it("puts the title first and the action buttons after it, then the description", () => {
    render(<PageHeader title="Habits" description="Track things" actions={<button>New habit</button>} />);
    const header = screen.getByRole("banner");
    const parts = [
      screen.getByRole("heading", { name: "Habits" }),
      screen.getByRole("button", { name: "New habit" }),
      screen.getByText("Track things"),
    ];
    parts.forEach((el, i) => {
      if (i > 0)
        expect(parts[i - 1]!.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });
    expect(header).toContainElement(parts[1]!);
  });

  it("lets a page under a shared header put its buttons in the header's actions area", () => {
    render(
      <>
        <PageHeader title="Finance" />
        <main>
          <PageActions>
            <button>Add transaction</button>
          </PageActions>
          <p>Page body</p>
        </main>
      </>,
    );
    // The button is rendered inside the header, not in the page body.
    expect(
      within(screen.getByRole("banner")).getByRole("button", { name: "Add transaction" }),
    ).toBeInTheDocument();
    expect(within(screen.getByRole("main")).queryByRole("button")).not.toBeInTheDocument();
  });

  it("renders the buttons in place when there is no header to put them in", () => {
    render(
      <main>
        <PageActions>
          <button>Add transaction</button>
        </PageActions>
      </main>,
    );
    expect(
      within(screen.getByRole("main")).getByRole("button", { name: "Add transaction" }),
    ).toBeInTheDocument();
  });
});
