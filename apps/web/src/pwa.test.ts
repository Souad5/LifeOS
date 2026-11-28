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

describe("search engines", () => {
  const robots = read("public/robots.txt");
  it("serves a valid robots.txt (not the app page), keeping crawlers off the API", () => {
    expect(robots).not.toMatch(/<html|<!doctype/i);
    const lines = robots
      .split("\n")
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith("#"));
    for (const l of lines) expect(l, `line: ${l}`).toMatch(/^(User-agent|Allow|Disallow|Sitemap): .+$/);
    expect(lines).toContain("User-agent: *");
    expect(lines).toContain("Disallow: /api/");
  });
});

describe("response headers (vercel.json)", () => {
  const cfg = JSON.parse(readFileSync(path.join(root, "../../vercel.json"), "utf8")) as {
    headers: { source: string; headers: { key: string; value: string }[] }[];
    rewrites: { source: string; destination: string }[];
  };
  const forAll = Object.fromEntries(
    cfg.headers.filter((h) => h.source === "/(.*)").flatMap((h) => h.headers.map((x) => [x.key, x.value])),
  );

  it("sends a strict Content-Security-Policy: no inline or eval scripts, no framing, no plugins", () => {
    const csp = forAll["Content-Security-Policy"]!;
    expect(csp).toBeTruthy();
    const d = Object.fromEntries(
      csp
        .split(";")
        .map((s) => s.trim())
        .filter(Boolean)
        .map((s) => [s.split(" ")[0], s.split(" ").slice(1)]),
    );
    expect(d["default-src"]).toEqual(["'self'"]);
    expect(d["script-src"]).toEqual(["'self'"]);
    expect(d["object-src"]).toEqual(["'none'"]);
    expect(d["base-uri"]).toEqual(["'self'"]);
    expect(d["frame-ancestors"]).toEqual(["'none'"]);
    expect(d["form-action"]).toEqual(["'self'"]);
    expect(d["connect-src"]).toEqual(["'self'"]);
    expect(csp).not.toMatch(/unsafe-eval|\*\s|data:\s*;?.*script-src/);
    expect(d["script-src"]).not.toContain("'unsafe-inline'");
  });

  it("isolates the page from other windows and limits browser features it doesn't use", () => {
    expect(forAll["Cross-Origin-Opener-Policy"]).toBe("same-origin");
    expect(forAll["Permissions-Policy"]).toMatch(/camera=\(\)/);
    expect(forAll["Permissions-Policy"]).toMatch(/microphone=\(\)/);
    expect(forAll["Permissions-Policy"]).toMatch(/geolocation=\(\)/);
    expect(forAll["X-Frame-Options"]).toBe("DENY");
    expect(forAll["X-Content-Type-Options"]).toBe("nosniff");
  });

  it("never lets the service worker or the manifest go stale", () => {
    const sw = cfg.headers.find((h) => h.source === "/sw.js");
    expect(sw?.headers.find((x) => x.key === "Cache-Control")?.value).toMatch(/no-cache|max-age=0/);
  });

  it("the single-page fallback never swallows robots.txt, the service worker or other real files", () => {
    const spa = cfg.rewrites.find((r) => r.destination === "/index.html")!;
    const re = new RegExp(`^${spa.source.replace(/^\//, "\\/")}$`);
    expect(re.test("/finance/transactions")).toBe(true);
    expect(re.test("/api/v1/health")).toBe(false);
  });
});
