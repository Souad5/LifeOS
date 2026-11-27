import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { DataExport } from "./settings-page";

describe("DataExport", () => {
  it("offers a full JSON backup and a transactions CSV as downloads", () => {
    render(<DataExport />);
    const backup = screen.getByRole("link", { name: /Download full backup/ });
    expect(backup).toHaveAttribute("href", "/api/v1/export");
    expect(backup).toHaveAttribute("download");
    expect(screen.getByRole("link", { name: /Download transactions/ })).toHaveAttribute(
      "href",
      "/api/v1/export/transactions.csv",
    );
  });
});
