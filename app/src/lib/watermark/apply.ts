import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import sharp, { type OverlayOptions } from "sharp";
import { PREVIEW_JPEG_QUALITY, PREVIEW_MAX_EDGE, type WatermarkSettings } from "./types";

function defaultLogoPath() {
  const here = typeof __dirname === "string" ? __dirname : dirname(fileURLToPath(import.meta.url));
  const names = [
    join(process.cwd(), "src/lib/watermark/assets/javier-rosa-photography-logo.png"),
    join(here, "assets/javier-rosa-photography-logo.png"),
    join(here, "../watermark/assets/javier-rosa-photography-logo.png"),
  ];
  return names.find((p) => existsSync(p)) ?? null;
}

let defaultLogo: Buffer | null | undefined;
export function loadDefaultLogo(): Buffer | null {
  if (defaultLogo !== undefined) return defaultLogo;
  const path = defaultLogoPath();
  defaultLogo = path ? readFileSync(path) : null;
  return defaultLogo;
}

const GRAVITY: Record<string, string> = {
  center: "center",
  "top-left": "northwest",
  "top-right": "northeast",
  "bottom-left": "southwest",
  "bottom-right": "southeast",
};

function escapeXml(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** Make a bitmap (logo or text tile) semi-transparent. */
async function withOpacity(input: Buffer, opacity: number): Promise<Buffer> {
  const img = sharp(input).ensureAlpha();
  const alpha = Buffer.from([255, 255, 255, Math.round(opacity * 255)]);
  return img
    .composite([{ input: alpha, raw: { width: 1, height: 1, channels: 4 }, tile: true, blend: "dest-in" }])
    .png()
    .toBuffer();
}

async function logoMark(logo: Buffer, shortEdge: number, scale: number, opacity: number): Promise<Buffer> {
  const width = Math.max(48, Math.round(shortEdge * scale));
  const resized = await sharp(logo).rotate().resize({ width, withoutEnlargement: false }).png().toBuffer();
  return withOpacity(resized, opacity);
}

function textMark(text: string, shortEdge: number, scale: number, opacity: number, tiled: boolean): Buffer {
  const font = Math.max(18, Math.round(shortEdge * scale * (tiled ? 0.28 : 0.22)));
  const label = escapeXml(text);
  if (tiled) {
    const w = Math.max(220, Math.round(font * Math.min(22, label.length) * 0.62));
    const h = Math.max(160, Math.round(font * 4));
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">
      <g transform="rotate(-28 ${w / 2} ${h / 2})" fill="#ffffff" fill-opacity="${opacity}"
         font-family="Georgia, 'Times New Roman', serif" font-size="${font}" font-weight="700"
         text-anchor="middle" dominant-baseline="middle">
        <text x="${w / 2}" y="${h / 2}" stroke="#0d1b36" stroke-opacity="${Math.min(0.35, opacity)}" stroke-width="${Math.max(1, font / 28)}">${label}</text>
      </g>
    </svg>`;
    return Buffer.from(svg);
  }
  // Measure a reasonably wide box; sharp will place it by gravity.
  const w = Math.max(80, Math.round(font * Math.min(40, label.length) * 0.62 + font));
  const h = Math.round(font * 1.8);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">
    <text x="50%" y="50%" text-anchor="middle" dominant-baseline="middle"
          font-family="Georgia, 'Times New Roman', serif" font-size="${font}" font-weight="700"
          fill="#ffffff" fill-opacity="${opacity}"
          stroke="#0d1b36" stroke-opacity="${Math.min(0.4, opacity)}" stroke-width="${Math.max(1, font / 28)}">${label}</text>
  </svg>`;
  return Buffer.from(svg);
}

/**
 * Resize to a max long edge of 1200px and stamp the watermark. Returns a
 * JPEG buffer. The caller's original buffer is never modified.
 */
export async function applyWatermark(original: Buffer, settings: WatermarkSettings, logo?: Buffer | null): Promise<Buffer> {
  const base = sharp(original, { failOn: "error", limitInputPixels: 80_000_000 }).rotate().resize({
    width: PREVIEW_MAX_EDGE,
    height: PREVIEW_MAX_EDGE,
    fit: "inside",
    withoutEnlargement: true,
  });
  const meta = await base.metadata();
  const width = meta.width ?? PREVIEW_MAX_EDGE;
  const height = meta.height ?? PREVIEW_MAX_EDGE;
  const shortEdge = Math.min(width, height);
  const margin = Math.max(12, Math.round(shortEdge * 0.04));

  const tiled = settings.position === "tiled";
  let mark: Buffer;
  if (settings.mode === "text") {
    mark = textMark(settings.text, shortEdge, settings.scale, settings.opacity, tiled);
  } else {
    const logoBuf = logo && logo.length ? logo : loadDefaultLogo();
    mark = logoBuf
      ? await logoMark(logoBuf, shortEdge, tiled ? Math.min(settings.scale, 0.28) : settings.scale, settings.opacity)
      : textMark(settings.text || "Javier Rosa Photography", shortEdge, settings.scale, settings.opacity, tiled);
  }

  type Overlay = OverlayOptions;
  let overlay: Overlay = tiled
    ? { input: mark, tile: true, blend: "over" }
    : { input: mark, gravity: (GRAVITY[settings.position] ?? "center"), blend: "over" };

  // Corners get a margin by extending the mark onto a transparent canvas.
  if (!tiled && settings.position !== "center") {
    const m = await sharp(mark).metadata();
    const mw = (m.width ?? 1) + margin;
    const mh = (m.height ?? 1) + margin;
    const grav = (GRAVITY[settings.position] ?? "southeast");
    const padded = await sharp({ create: { width: mw, height: mh, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
      .composite([{ input: mark, gravity: grav }])
      .png()
      .toBuffer();
    overlay = { input: padded, gravity: grav, blend: "over" };
  }

  return base.composite([overlay]).jpeg({ quality: PREVIEW_JPEG_QUALITY, mozjpeg: true, chromaSubsampling: "4:2:0" }).toBuffer();
}

/** A navy-to-tan stand-in photo, used for the live settings preview. */
export async function sampleBackground(): Promise<Buffer> {
  const w = 1200;
  const h = 800;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">
    <defs>
      <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="#0d1b36"/>
        <stop offset="0.55" stop-color="#173b58"/>
        <stop offset="1" stop-color="#b18c49"/>
      </linearGradient>
    </defs>
    <rect width="100%" height="100%" fill="url(#g)"/>
    <rect x="80" y="80" width="${w - 160}" height="${h - 160}" fill="none" stroke="#f4f1ea" stroke-opacity="0.35" stroke-width="2"/>
    <text x="50%" y="48%" text-anchor="middle" font-family="Georgia, serif" font-size="42" fill="#f4f1ea" fill-opacity="0.9">Sample photograph</text>
    <text x="50%" y="56%" text-anchor="middle" font-family="Georgia, serif" font-size="22" fill="#f4f1ea" fill-opacity="0.7">Watermark preview — not a client photo</text>
  </svg>`;
  return sharp(Buffer.from(svg)).jpeg({ quality: 85 }).toBuffer();
}
