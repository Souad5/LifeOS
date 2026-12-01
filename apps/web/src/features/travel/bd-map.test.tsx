import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { BdMap, DISTRICT_COUNT } from "./bd-map";

describe("BdMap", () => {
  it("draws all 64 districts with their visited state", () => {
    render(<BdMap visited={new Set(["dhaka"])} onToggle={() => {}} />);
    const shapes = screen.getAllByRole("button");
    expect(DISTRICT_COUNT).toBe(64);
    expect(shapes).toHaveLength(64);
    expect(screen.getByRole("button", { name: "Dhaka: visited" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Sylhet: not visited" })).toHaveAttribute("aria-pressed", "false");
  });

  it("reports the tapped district by code and name", () => {
    const onToggle = vi.fn();
    render(<BdMap visited={new Set()} onToggle={onToggle} />);
    fireEvent.click(screen.getByRole("button", { name: "Sylhet: not visited" }));
    expect(onToggle).toHaveBeenCalledWith("sylhet", "Sylhet");
  });

  it("responds to the keyboard", () => {
    const onToggle = vi.fn();
    render(<BdMap visited={new Set()} onToggle={onToggle} />);
    fireEvent.keyDown(screen.getByRole("button", { name: "Dhaka: not visited" }), { key: "Enter" });
    expect(onToggle).toHaveBeenCalledWith("dhaka", "Dhaka");
  });
});
