import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { SelectField } from "./select-field";

const MANY = Array.from({ length: 12 }, (_, i) => ({
  value: `v${i}`,
  label: i === 5 ? "Asia/Dhaka" : `Place ${i}`,
}));

function Harness({ options }: { options: { value: string; label: string }[] }) {
  const [v, setV] = useState("v0");
  return <SelectField aria-label="Place" options={options} value={v} onValueChange={setV} />;
}

describe("SelectField with many options", () => {
  it("lets you type to filter, then pick", async () => {
    render(<Harness options={MANY} />);
    await userEvent.click(screen.getByRole("combobox", { name: "Place" }));
    await userEvent.type(await screen.findByPlaceholderText("Search…"), "dha");
    expect(screen.getAllByRole("option")).toHaveLength(1);
    await userEvent.click(screen.getByRole("option", { name: "Asia/Dhaka" }));
    expect(screen.getByRole("combobox", { name: "Place" })).toHaveTextContent("Asia/Dhaka");
  });

  it("picks with the keyboard and says when nothing matches", async () => {
    render(<Harness options={MANY} />);
    await userEvent.click(screen.getByRole("combobox", { name: "Place" }));
    const search = await screen.findByPlaceholderText("Search…");
    await userEvent.type(search, "zzz");
    expect(screen.getByText(/Nothing matches/)).toBeInTheDocument();
    await userEvent.clear(search);
    await userEvent.type(search, "Place 3{Enter}");
    expect(screen.getByRole("combobox", { name: "Place" })).toHaveTextContent("Place 3");
  });

  it("keeps the plain dropdown for short lists", () => {
    render(<Harness options={MANY.slice(0, 4)} />);
    expect(screen.queryByPlaceholderText("Search…")).not.toBeInTheDocument();
  });
});
