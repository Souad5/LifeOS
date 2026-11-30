import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { OtpInput } from "./otp-input";

function Harness({ onCode }: { onCode: (c: string) => void }) {
  const [code, setCode] = useState("");
  return (
    <OtpInput
      value={code}
      onChange={(c) => {
        setCode(c);
        onCode(c);
      }}
    />
  );
}

describe("OtpInput", () => {
  it("has six boxes, moves on after each digit, and reports the full code", async () => {
    const user = userEvent.setup();
    const codes: string[] = [];
    render(<Harness onCode={(c) => codes.push(c)} />);
    const boxes = screen.getAllByRole("textbox");
    expect(boxes).toHaveLength(6);
    await user.type(boxes[0]!, "4");
    expect(boxes[1]).toHaveFocus();
    await user.type(boxes[1]!, "8");
    await user.type(boxes[2]!, "2");
    await user.type(boxes[3]!, "1");
    await user.type(boxes[4]!, "3");
    await user.type(boxes[5]!, "7");
    expect(codes.at(-1)).toBe("482137");
  });

  it("spreads a pasted code across the boxes", async () => {
    const user = userEvent.setup();
    const codes: string[] = [];
    render(<Harness onCode={(c) => codes.push(c)} />);
    const boxes = screen.getAllByRole("textbox");
    await user.click(boxes[0]!);
    await user.paste("09 12-3");
    expect(codes.at(-1)).toBe("09123");
    expect(boxes[0]).toHaveValue("0");
    expect(boxes[4]).toHaveValue("3");
  });

  it("Backspace steps back and clears the box before", async () => {
    const user = userEvent.setup();
    const codes: string[] = [];
    render(<Harness onCode={(c) => codes.push(c)} />);
    const boxes = screen.getAllByRole("textbox");
    await user.type(boxes[0]!, "5");
    await user.type(boxes[1]!, "6");
    await user.keyboard("{Backspace}");
    expect(boxes[1]).toHaveValue("");
    expect(codes.at(-1)).toBe("5");
  });
});
