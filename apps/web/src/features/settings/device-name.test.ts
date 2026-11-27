import { describe, expect, it } from "vitest";
import { deviceName } from "./settings-page";

describe("deviceName", () => {
  it("turns user-agent text into a short readable name", () => {
    expect(
      deviceName(
        "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.0.1 Mobile/15E148 Safari/604.1",
      ),
    ).toBe("iPhone · Safari");
    expect(
      deviceName(
        "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/156.0.0.0 Safari/537.36",
      ),
    ).toBe("Linux · Chrome");
    expect(deviceName(null)).toBe("Unknown device");
  });
});
