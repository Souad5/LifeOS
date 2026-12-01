import { BD_DISTRICTS } from "@lifeos/shared";
import { DISTRICT_COUNT, MAP_VIEW, mapSvgMarkup, type MapColors } from "./bd-map";

// Fixed light colours, so the JPG looks the same whatever theme the app is in.
const COLORS: MapColors = {
  visited: "#2f5d50",
  unvisited: "#e4efeb",
  stroke: "#cfc9bd",
  visitedLabel: "#ffffff",
};
const TEXT = "#1c1b19";
const MUTED = "#6b675e";
const BORDER = "#e3dfd7";
const COLUMNS = 3;
const LIST_LINE_H = 36;
const FOOTER_HEAD_H = 70;
// Layout is in these units; the image is drawn at SCALE× so it stays sharp when shared or zoomed.
const CANVAS_W = 1200;
const SCALE = 2;
const PAD = 56;
const MAP_H = 900;
const HEADER_H = 150;
const FONT = '"Helvetica Neue", Helvetica, Arial, sans-serif';

const loadImage = (url: string) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Couldn't draw the map"));
    img.src = url;
  });

/** Builds a JPG of the map (visited districts coloured and named) with a title and the list of visited names. */
export async function renderMapJpg(visited: ReadonlySet<string>, ownerName = ""): Promise<Blob> {
  const title = ownerName ? `${ownerName} er Bangladesh` : "Bangladesh travel map";
  const mapW = Math.round((MAP_H * MAP_VIEW.width) / MAP_VIEW.height);
  // Label size in map units, so names come out about 17px tall on the JPG.
  const labelSize = (17 * MAP_VIEW.height) / MAP_H;
  // Rasterise the map at SCALE× its layout size, so it isn't blurry when drawn into the picture.
  const svg = mapSvgMarkup(visited, COLORS, mapW * SCALE, MAP_H * SCALE, labelSize);
  const svgUrl = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
  let img: HTMLImageElement;
  try {
    img = await loadImage(svgUrl);
  } finally {
    URL.revokeObjectURL(svgUrl);
  }

  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Couldn't draw the map");

  // Visited names in alphabetical order (the district list already is), laid out in columns.
  const names = BD_DISTRICTS.filter((d) => visited.has(d.code)).map((d) => d.name);
  const count = names.length;
  const percent = Math.round((count / DISTRICT_COUNT) * 100);
  const date = new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
  const rows = Math.ceil(names.length / COLUMNS);
  const listH = names.length ? rows * LIST_LINE_H : LIST_LINE_H;
  const footerH = FOOTER_HEAD_H + listH + PAD;
  const height = PAD + HEADER_H + MAP_H + footerH;

  canvas.width = CANVAS_W * SCALE;
  canvas.height = height * SCALE;
  ctx.setTransform(SCALE, 0, 0, SCALE, 0, 0);

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, CANVAS_W, height);

  // Header: title, then one muted line of facts.
  ctx.fillStyle = TEXT;
  ctx.font = `600 50px ${FONT}`;
  ctx.fillText(title, PAD, PAD + 54);
  ctx.fillStyle = MUTED;
  ctx.font = `26px ${FONT}`;
  ctx.fillText(`${count} of ${DISTRICT_COUNT} districts visited  ·  ${percent}%  ·  ${date}`, PAD, PAD + 104);

  ctx.drawImage(img, (CANVAS_W - mapW) / 2, PAD + HEADER_H, mapW, MAP_H);

  // Footer: a divider, a heading, then the names in columns.
  const footerTop = PAD + HEADER_H + MAP_H;
  ctx.strokeStyle = BORDER;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(PAD, footerTop);
  ctx.lineTo(CANVAS_W - PAD, footerTop);
  ctx.stroke();

  ctx.fillStyle = TEXT;
  ctx.font = `600 24px ${FONT}`;
  ctx.fillText(count ? `Visited districts (${count})` : "No districts visited yet", PAD, footerTop + 46);

  ctx.fillStyle = MUTED;
  ctx.font = `22px ${FONT}`;
  const colW = (CANVAS_W - PAD * 2) / COLUMNS;
  names.forEach((name, i) => {
    const col = Math.floor(i / rows);
    const row = i % rows;
    ctx.fillText(name, PAD + col * colW, footerTop + FOOTER_HEAD_H + row * LIST_LINE_H);
  });

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.95));
  if (!blob) throw new Error("Couldn't create the JPG");
  return blob;
}

export const MAP_JPG_NAME = "bangladesh-travel-map.jpg";

/** Saves the JPG to the device. */
export function saveJpg(blob: Blob): void {
  const link = document.createElement("a");
  const url = URL.createObjectURL(blob);
  link.href = url;
  link.download = MAP_JPG_NAME;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const asFile = (blob: Blob) => new File([blob], MAP_JPG_NAME, { type: "image/jpeg" });

/** Whether this device can share the JPG as a file (phones and some desktop browsers). */
export function canShareJpg(blob: Blob): boolean {
  return typeof navigator !== "undefined" && typeof navigator.canShare === "function"
    ? navigator.canShare({ files: [asFile(blob)] })
    : false;
}

/** Opens the system share sheet with the JPG attached. */
export function shareJpg(blob: Blob): Promise<void> {
  return navigator.share({ files: [asFile(blob)], title: "Bangladesh travel map" });
}
