import { useMemo } from "react";
import districts from "./bd-districts.geo.json";

type Ring = number[][];
type Feature = { properties: { code: string; name: string }; geometry: { type: string; coordinates: unknown } };

const FEATURES = (districts as { features: Feature[] }).features;

/** Polygons (or multipolygons) as lists of rings, each ring a list of [lon, lat]. */
function ringsOf(f: Feature): Ring[] {
  const g = f.geometry;
  return g.type === "MultiPolygon" ? (g.coordinates as Ring[][]).flat() : (g.coordinates as Ring[]);
}

const ALL_RINGS = FEATURES.flatMap(ringsOf);
const LON = ALL_RINGS.flatMap((r) => r.map((p) => p[0]!));
const LAT = ALL_RINGS.flatMap((r) => r.map((p) => p[1]!));
const MIN_LON = Math.min(...LON);
const MAX_LON = Math.max(...LON);
const MIN_LAT = Math.min(...LAT);
const MAX_LAT = Math.max(...LAT);

const WIDTH = 400;
const PAD = 8;
/** Flat-map projection with longitude scaled by cos(latitude), so districts keep their real shape. */
const COS = Math.cos(((MIN_LAT + MAX_LAT) / 2) * (Math.PI / 180));
const SCALE = (WIDTH - PAD * 2) / ((MAX_LON - MIN_LON) * COS);
const HEIGHT = Math.ceil((MAX_LAT - MIN_LAT) * SCALE + PAD * 2);
const project = ([lon, lat]: number[]): [number, number] => [
  PAD + (lon! - MIN_LON) * COS * SCALE,
  PAD + (MAX_LAT - lat!) * SCALE,
];
const pathOf = (rings: Ring[]) =>
  rings
    .map((ring) => {
      const pts = ring.map(project);
      return `M${pts.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join("L")}Z`;
    })
    .join("");

/** Label position: the middle of the district's largest outer ring (by bounding-box area). */
function labelPointOf(rings: Ring[]): [number, number] {
  let best = rings[0]!;
  let bestArea = -1;
  for (const r of rings) {
    const xs = r.map((p) => p[0]!);
    const ys = r.map((p) => p[1]!);
    const area = (Math.max(...xs) - Math.min(...xs)) * (Math.max(...ys) - Math.min(...ys));
    if (area > bestArea) {
      bestArea = area;
      best = r;
    }
  }
  const lon = (Math.min(...best.map((p) => p[0]!)) + Math.max(...best.map((p) => p[0]!))) / 2;
  const lat = (Math.min(...best.map((p) => p[1]!)) + Math.max(...best.map((p) => p[1]!))) / 2;
  return project([lon, lat]);
}

const SHAPES = FEATURES.map((f) => {
  const rings = ringsOf(f);
  const [x, y] = labelPointOf(rings);
  const pts = rings.flat();
  const lons = pts.map((p) => p[0]!);
  const lats = pts.map((p) => p[1]!);
  const area = (Math.max(...lons) - Math.min(...lons)) * (Math.max(...lats) - Math.min(...lats));
  return { code: f.properties.code, name: f.properties.name, d: pathOf(rings), x, y, area };
});

export const DISTRICT_COUNT = FEATURES.length;

export const MAP_VIEW = { width: WIDTH, height: HEIGHT };

export type MapColors = { visited: string; unvisited: string; stroke: string; visitedLabel: string };

/**
 * Decides which visited districts get a name on the picture. Bigger districts are placed first;
 * a name that would overlap one already placed is left off (it still appears in the list).
 */
function labelsThatFit(visited: ReadonlySet<string>, labelSize: number): Set<string> {
  const charW = labelSize * 0.62;
  const h = labelSize * 1.25;
  const placed: { x0: number; y0: number; x1: number; y1: number }[] = [];
  const fits = new Set<string>();
  const candidates = SHAPES.filter((s) => visited.has(s.code)).sort((a, b) => b.area - a.area);
  for (const s of candidates) {
    const w = s.name.length * charW;
    const box = { x0: s.x - w / 2, x1: s.x + w / 2, y0: s.y - h / 2, y1: s.y + h / 2 };
    const clash = placed.some((b) => box.x0 < b.x1 && b.x0 < box.x1 && box.y0 < b.y1 && b.y0 < box.y1);
    if (!clash) {
      placed.push(box);
      fits.add(s.code);
    }
  }
  return fits;
}

const xmlEscape =(s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/**
 * Standalone SVG of the map with real colour values (no CSS variables), so it can be drawn to an image.
 * Only visited districts get a name, to keep the picture readable.
 */
export function mapSvgMarkup(
  visited: ReadonlySet<string>,
  colors: MapColors,
  pxWidth: number,
  pxHeight: number,
  labelSize: number,
): string {
  const named = labelsThatFit(visited, labelSize);
  // All shapes first, then all names, so a neighbour's shape never covers a name.
  const paths: string[] = [];
  const labels: string[] = [];
  SHAPES.forEach((p) => {
    const on = visited.has(p.code);
    const label = on && named.has(p.code)
      ? `<text x="${p.x.toFixed(1)}" y="${p.y.toFixed(1)}" text-anchor="middle" dominant-baseline="central" font-family="Arial, Helvetica, sans-serif" font-size="${labelSize.toFixed(2)}" font-weight="700" fill="${colors.visitedLabel}" stroke="${colors.visited}" stroke-width="${(labelSize / 4).toFixed(2)}" paint-order="stroke">${xmlEscape(p.name)}</text>`
      : "";
    paths.push(
      `<path d="${p.d}" fill-rule="evenodd" fill="${on ? colors.visited : colors.unvisited}" stroke="${colors.stroke}" stroke-width="0.6"/>`,
    );
    labels.push(label);
  });
  const body = paths.join("") + labels.join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${pxWidth}" height="${pxHeight}" viewBox="0 0 ${WIDTH} ${HEIGHT}">${body}</svg>`;
}

export function BdMap({
  visited,
  onToggle,
  focus,
}: {
  visited: ReadonlySet<string>;
  onToggle: (code: string, name: string) => void;
  /** Codes to keep bright (the selected division); everything else is dimmed. Omit to show all. */
  focus?: ReadonlySet<string>;
}) {
  const shapes = useMemo(() => SHAPES, []);

  return (
    <svg
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      role="group"
      aria-label="Map of Bangladesh's 64 districts"
      className="mx-auto block h-[470px] w-auto max-w-full md:h-[620px]"
    >
      {shapes.map((p) => {
        const on = visited.has(p.code);
        const dim = focus !== undefined && !focus.has(p.code);
        return (
          <g key={p.code} style={{ opacity: dim ? 0.25 : 1, transition: "opacity 200ms ease" }}>
            <path
              d={p.d}
              fillRule="evenodd"
              role="button"
              tabIndex={0}
              aria-pressed={on}
              aria-label={`${p.name}: ${on ? "visited" : "not visited"}`}
              onClick={() => onToggle(p.code, p.name)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  onToggle(p.code, p.name);
                }
              }}
              style={{
                fill: on ? "var(--accent)" : "var(--accent-soft)",
                stroke: "var(--border-strong)",
                strokeWidth: 0.6,
                cursor: "pointer",
                transition: "fill 150ms ease",
              }}
              className="outline-none focus-visible:[stroke:var(--foreground)] focus-visible:[stroke-width:1.6px] hover:opacity-80"
            >
              <title>{`${p.name} · ${on ? "visited" : "not visited"}`}</title>
            </path>
            {(on || (focus?.has(p.code) ?? false)) && (
            <text
              x={p.x}
              y={p.y}
              textAnchor="middle"
              dominantBaseline="central"
              aria-hidden
              pointerEvents="none"
              style={{
                fontSize: 8,
                fontWeight: 600,
                fill: on ? "var(--accent-fg)" : "var(--foreground)",
                stroke: on ? "var(--accent)" : "var(--accent-soft)",
                strokeWidth: 2,
                paintOrder: "stroke",
              }}
            >
              {p.name}
            </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}
