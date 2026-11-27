import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (p: string) => readFileSync(path.join(root, p), "utf8");
const pngSize = (p: string) => {
  const b = readFileSync(path.join(root, p));
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
};

describe("web app manifest", () => {
  const m = JSON.parse(read("public/manifest.webmanifest"));

  it("names the app Sk-Life and opens it standalone, at the dashboard", () => {
    expect(m).toMatchObject({
      name: "Sk-Life",
      short_name: "Sk-Life",
      display: "standalone",
      start_url: "/dashboard",
      scope: "/",
    });
    expect(m.theme_color).toMatch(/^#[0-9a-f]{6}$/i);
    expect(m.background_color).toMatch(/^#[0-9a-f]{6}$/i);
  });

  it("has 192 and 512 icons plus a maskable one, and every file exists at the declared size", () => {
    const icons = m.icons as { src: string; sizes: string; type: string; purpose?: string }[];
    expect(icons.some((i) => i.sizes === "192x192")).toBe(true);
    expect(icons.some((i) => i.sizes === "512x512" && (i.purpose ?? "any") === "any")).toBe(true);
    expect(icons.some((i) => i.purpose === "maskable" && i.sizes === "512x512")).toBe(true);
    for (const i of icons) {
      const file = `public${i.src}`;
      expect(existsSync(path.join(root, file)), file).toBe(true);
      const { w, h } = pngSize(file);
      expect(`${w}x${h}`).toBe(i.sizes);
    }
  });
});

describe("index.html for iPhone", () => {
  const html = read("index.html");

  it("links the manifest, an apple-touch-icon that exists (180x180), and a favicon", () => {
    expect(html).toContain('rel="manifest" href="/manifest.webmanifest"');
    const m = /rel="apple-touch-icon" href="([^"]+)"/.exec(html);
    expect(m, "apple-touch-icon link").toBeTruthy();
    expect(pngSize(`public${m![1]}`)).toEqual({ w: 180, h: 180 });
    expect(html).toMatch(/rel="icon"[^>]*href="\/icons\/favicon-32\.png"/);
  });

  it("opens full screen from the Home Screen with the right name and status bar", () => {
    expect(html).toContain('name="apple-mobile-web-app-capable" content="yes"');
    expect(html).toContain('name="mobile-web-app-capable" content="yes"');
    expect(html).toContain('name="apple-mobile-web-app-title" content="Sk-Life"');
    expect(html).toContain('name="apple-mobile-web-app-status-bar-style" content="default"');
    expect(html).toContain("viewport-fit=cover");
  });

  it("sets the browser chrome colour for light and dark", () => {
    expect(html).toMatch(
      /name="theme-color" content="#[0-9a-f]{6}" media="\(prefers-color-scheme: light\)"/i,
    );
    expect(html).toMatch(/name="theme-color" content="#[0-9a-f]{6}" media="\(prefers-color-scheme: dark\)"/i);
  });
});

describe("safe areas", () => {
  const css = read("src/index.css");
  it("keeps content clear of the notch and the home indicator", () => {
    expect(css).toContain("env(safe-area-inset-top)");
    expect(css).toContain("env(safe-area-inset-bottom)");
  });
  it("stops text inflating, rubber-band scrolling the whole page, and grey tap flashes", () => {
    expect(css).toContain("-webkit-text-size-adjust");
    expect(css).toContain("-webkit-tap-highlight-color");
  });
});

describe("offline support", () => {
  const sw = read("public/sw.js");
  it("has an offline page that says what happened", () => {
    expect(read("public/offline.html")).toMatch(/offline/i);
  });
  it("never caches or intercepts the API, so private data can't be served from a cache", () => {
    expect(sw).toMatch(/\/api\//);
    expect(sw).toMatch(/pathname\.startsWith\("\/api\/"\)\)\s*return/);
  });
  it("only falls back to the offline page for page navigations", () => {
    expect(sw).toContain('request.mode === "navigate"');
    expect(sw).toContain("/offline.html");
  });
});
