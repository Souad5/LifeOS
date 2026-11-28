import "@testing-library/jest-dom/vitest";
import { cleanup, configure } from "@testing-library/react";
import { afterEach } from "vitest";

// Pages load lazily; the first import is slow when the whole suite runs in parallel.
configure({ asyncUtilTimeout: 5000 });

afterEach(cleanup);

// jsdom lacks these browser APIs that Radix primitives (checkbox, radio group, select) rely on.
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};
Element.prototype.hasPointerCapture ??= () => false;
Element.prototype.setPointerCapture ??= () => {};
Element.prototype.releasePointerCapture ??= () => {};
Element.prototype.scrollIntoView ??= () => {};

// jsdom has no matchMedia. This one understands min-width / max-width against window.innerWidth (jsdom: 1024),
// so layout code that asks "is this a wide screen?" gets a realistic answer; other queries don't match.
const widthMatches = (query: string) => {
  const min = /\(min-width:\s*(\d+)px\)/.exec(query);
  const max = /\(max-width:\s*(\d+)px\)/.exec(query);
  if (!min && !max) return false;
  return (!min || window.innerWidth >= Number(min[1])) && (!max || window.innerWidth <= Number(max[1]));
};
window.matchMedia ??= ((query: string) => ({
  get matches() {
    return widthMatches(query);
  },
  media: query,
  onchange: null,
  addEventListener() {},
  removeEventListener() {},
  addListener() {},
  removeListener() {},
  dispatchEvent: () => false,
})) as typeof window.matchMedia;
