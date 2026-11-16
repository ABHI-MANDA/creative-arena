import * as fabric from "fabric";

// Register custom metadata property for Fabric v7 serialization
(fabric.FabricObject as unknown as { customProperties?: string[] }).customProperties = ["meta"];

import type { AdTextSection, AssetPayload } from "@/lib/creative/engine";
import type { BrandSettings } from "@/lib/creative/presets";
import {
  DEFAULT_SCRIM_SETTINGS,
  contrastingTextBackground,
  resolveCreativeStyle,
  type ScrimSettings,
} from "@/lib/creative/style-config";

export type FontCategory =
  | "Modern"
  | "Luxury"
  | "Corporate"
  | "Minimal"
  | "Elegant"
  | "Bold"
  | "Display"
  | "Script"
  | "Mono";

export type FontOption = {
  name: string;
  family: string;
  category: FontCategory;
  /** Google Fonts family name. Omit for system-only fonts. */
  googleFamily?: string;
  /** Google Fonts css2 axis declaration, e.g. `ital,wght@0,400;1,400`. */
  weights?: string;
};

/**
 * Curated font library used by the creative editor.
 *
 * Fonts are loaded on demand from Google Fonts the first time they are
 * selected (or when an existing design references them) so the editor does
 * not pay a network cost for 40+ families up front.
 */
export const FONT_LIBRARY: FontOption[] = [
  // ── Modern sans ─────────────────────────────────────────────────────────
  { name: "Inter", family: "'Inter', sans-serif", category: "Modern", googleFamily: "Inter", weights: "ital,wght@0,100..900;1,100..900" },
  { name: "Roboto", family: "'Roboto', sans-serif", category: "Modern", googleFamily: "Roboto", weights: "ital,wght@0,100..900;1,100..900" },
  { name: "Poppins", family: "'Poppins', sans-serif", category: "Modern", googleFamily: "Poppins", weights: "ital,wght@0,100;0,200;0,300;0,400;0,500;0,600;0,700;0,800;0,900;1,100;1,200;1,300;1,400;1,500;1,600;1,700;1,800;1,900" },
  { name: "Montserrat", family: "'Montserrat', sans-serif", category: "Modern", googleFamily: "Montserrat", weights: "ital,wght@0,100..900;1,100..900" },
  { name: "Raleway", family: "'Raleway', sans-serif", category: "Modern", googleFamily: "Raleway", weights: "ital,wght@0,100..900;1,100..900" },
  { name: "Nunito", family: "'Nunito', sans-serif", category: "Modern", googleFamily: "Nunito", weights: "ital,wght@0,200..1000;1,200..1000" },
  { name: "Work Sans", family: "'Work Sans', sans-serif", category: "Modern", googleFamily: "Work Sans", weights: "ital,wght@0,100..900;1,100..900" },
  { name: "DM Sans", family: "'DM Sans', sans-serif", category: "Modern", googleFamily: "DM Sans", weights: "ital,wght@0,100..1000;1,100..1000" },
  { name: "Manrope", family: "'Manrope', sans-serif", category: "Modern", googleFamily: "Manrope", weights: "wght@200..800" },
  { name: "Sora", family: "'Sora', sans-serif", category: "Modern", googleFamily: "Sora", weights: "wght@100..800" },
  { name: "Space Grotesk", family: "'Space Grotesk', sans-serif", category: "Modern", googleFamily: "Space Grotesk", weights: "wght@300..700" },
  { name: "Archivo", family: "'Archivo', sans-serif", category: "Modern", googleFamily: "Archivo", weights: "ital,wght@0,100..900;1,100..900" },

  // ── Minimal / corporate ─────────────────────────────────────────────────
  { name: "Open Sans", family: "'Open Sans', sans-serif", category: "Minimal", googleFamily: "Open Sans", weights: "ital,wght@0,300..800;1,300..800" },
  { name: "Lato", family: "'Lato', sans-serif", category: "Corporate", googleFamily: "Lato", weights: "ital,wght@0,100;0,300;0,400;0,700;0,900;1,100;1,300;1,400;1,700;1,900" },
  { name: "Source Sans 3", family: "'Source Sans 3', sans-serif", category: "Corporate", googleFamily: "Source Sans 3", weights: "ital,wght@0,200..900;1,200..900" },
  { name: "Fira Sans", family: "'Fira Sans', sans-serif", category: "Corporate", googleFamily: "Fira Sans", weights: "ital,wght@0,100;0,200;0,300;0,400;0,500;0,600;0,700;0,800;0,900;1,100;1,200;1,300;1,400;1,500;1,600;1,700;1,800;1,900" },
  { name: "IBM Plex Sans", family: "'IBM Plex Sans', sans-serif", category: "Corporate", googleFamily: "IBM Plex Sans", weights: "ital,wght@0,100;0,200;0,300;0,400;0,500;0,600;0,700;1,100;1,200;1,300;1,400;1,500;1,600;1,700" },
  { name: "Libre Franklin", family: "'Libre Franklin', sans-serif", category: "Corporate", googleFamily: "Libre Franklin", weights: "ital,wght@0,100..900;1,100..900" },
  { name: "Karla", family: "'Karla', sans-serif", category: "Minimal", googleFamily: "Karla", weights: "ital,wght@0,200..800;1,200..800" },

  // ── Bold / display ──────────────────────────────────────────────────────
  { name: "Oswald", family: "'Oswald', sans-serif", category: "Bold", googleFamily: "Oswald", weights: "wght@200..700" },
  { name: "Anton", family: "'Anton', sans-serif", category: "Display", googleFamily: "Anton" },
  { name: "Archivo Black", family: "'Archivo Black', sans-serif", category: "Display", googleFamily: "Archivo Black" },
  { name: "Barlow Condensed", family: "'Barlow Condensed', sans-serif", category: "Bold", googleFamily: "Barlow Condensed", weights: "ital,wght@0,100;0,200;0,300;0,400;0,500;0,600;0,700;0,800;0,900;1,100;1,200;1,300;1,400;1,500;1,600;1,700;1,800;1,900" },
  { name: "Bebas Neue", family: "'Bebas Neue', sans-serif", category: "Elegant", googleFamily: "Bebas Neue" },

  // ── Elegant / luxury ────────────────────────────────────────────────────
  { name: "Playfair Display", family: "'Playfair Display', serif", category: "Luxury", googleFamily: "Playfair Display", weights: "ital,wght@0,400..900;1,400..900" },
  { name: "Cormorant Garamond", family: "'Cormorant Garamond', serif", category: "Luxury", googleFamily: "Cormorant Garamond", weights: "ital,wght@0,300;0,400;0,500;0,600;0,700;1,300;1,400;1,500;1,600;1,700" },
  { name: "Libre Baskerville", family: "'Libre Baskerville', serif", category: "Luxury", googleFamily: "Libre Baskerville", weights: "ital,wght@0,400;0,700;1,400;1,700" },
  { name: "Merriweather", family: "'Merriweather', serif", category: "Luxury", googleFamily: "Merriweather", weights: "ital,wght@0,300..900;1,300..900" },
  { name: "Cinzel", family: "'Cinzel', serif", category: "Luxury", googleFamily: "Cinzel", weights: "wght@400..900" },
  { name: "Marcellus", family: "'Marcellus', serif", category: "Luxury", googleFamily: "Marcellus" },
  { name: "EB Garamond", family: "'EB Garamond', serif", category: "Luxury", googleFamily: "EB Garamond", weights: "ital,wght@0,400..800;1,400..800" },
  { name: "Josefin Sans", family: "'Josefin Sans', sans-serif", category: "Elegant", googleFamily: "Josefin Sans", weights: "ital,wght@0,100..700;1,100..700" },
  { name: "Teko", family: "'Teko', sans-serif", category: "Elegant", googleFamily: "Teko", weights: "wght@300..700" },

  // ── Script / handwritten ────────────────────────────────────────────────
  { name: "Great Vibes", family: "'Great Vibes', cursive", category: "Script", googleFamily: "Great Vibes" },
  { name: "Dancing Script", family: "'Dancing Script', cursive", category: "Script", googleFamily: "Dancing Script", weights: "wght@400..700" },
  { name: "Caveat", family: "'Caveat', cursive", category: "Script", googleFamily: "Caveat", weights: "wght@400..700" },

  // ── Monospace ───────────────────────────────────────────────────────────
  { name: "JetBrains Mono", family: "'JetBrains Mono', monospace", category: "Mono", googleFamily: "JetBrains Mono", weights: "ital,wght@0,100..800;1,100..800" },
  { name: "IBM Plex Mono", family: "'IBM Plex Mono', monospace", category: "Mono", googleFamily: "IBM Plex Mono", weights: "ital,wght@0,100;0,200;0,300;0,400;0,500;0,600;0,700;1,100;1,200;1,300;1,400;1,500;1,600;1,700" },
  { name: "Courier Prime", family: "'Courier Prime', monospace", category: "Mono", googleFamily: "Courier Prime", weights: "ital,wght@0,400;0,700;1,400;1,700" },
];

export const FONT_CATEGORIES: FontCategory[] = [
  "Modern",
  "Minimal",
  "Corporate",
  "Bold",
  "Display",
  "Elegant",
  "Luxury",
  "Script",
  "Mono",
];

const loadedGoogleFonts = new Set<string>();

/** Extract the first family name from a CSS font-family stack. */
export function primaryFontName(fontFamily: string | undefined | null): string {
  if (!fontFamily) return "";
  return fontFamily
    .split(",")[0]
    .replace(/["']/g, "")
    .trim();
}

/**
 * Inject a Google Fonts stylesheet for the given CSS font stack.
 * Safe to call multiple times; only one <link> per family is added.
 * Returns the newly created link so callers can await its load event.
 */
export function ensureGoogleFont(fontFamily: string | undefined | null): HTMLLinkElement | null {
  if (typeof document === "undefined") return null;
  const name = primaryFontName(fontFamily);
  if (!name) return null;

  const option = FONT_LIBRARY.find(
    (font) => font.name.toLowerCase() === name.toLowerCase()
  );
  if (!option?.googleFamily) return null;
  if (loadedGoogleFonts.has(option.name)) return null;

  loadedGoogleFonts.add(option.name);

  const familyParam = `family=${encodeURIComponent(option.googleFamily)}${
    option.weights ? `:${option.weights}` : ""
  }`;
  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = `https://fonts.googleapis.com/css2?${familyParam}&display=swap`;
  link.dataset.editorFont = option.name;
  document.head.appendChild(link);
  return link;
}

/** Resolve once the browser has the requested font ready for canvas use. */
export async function loadEditorFont(fontFamily: string | undefined | null): Promise<void> {
  if (typeof document === "undefined" || !fontFamily) return;

  const link = ensureGoogleFont(fontFamily);

  if (link) {
    await new Promise<void>((resolve) => {
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        resolve();
      };
      link.addEventListener("load", finish, { once: true });
      link.addEventListener("error", finish, { once: true });
      window.setTimeout(finish, 4000);
    });
  }

  if (!("fonts" in document)) return;
  try {
    await Promise.all([
      (document as Document & { fonts: FontFaceSet }).fonts.load(`16px ${fontFamily}`),
      (document as Document & { fonts: FontFaceSet }).fonts.load(`700 16px ${fontFamily}`),
    ]);
  } catch {
    /* Font loading failure is non-fatal — fall back to the generic stack. */
  }
}

export type ObjectMeta = {
  id: string;
  name: string;
  editable: boolean;
  locked: boolean;
  deletable: boolean;
  visible: boolean;
  category: "text" | "image" | "shape" | "brand" | "background";
  aiGenerated: boolean;
  userModified?: boolean;
  textTransform?: "none" | "uppercase" | "lowercase" | "capitalize";
};

export function syncGeneratedImageGradient(
  canvas: fabric.Canvas,
  layout: "poster" | "wide",
  width: number,
  height: number,
  settings: ScrimSettings = DEFAULT_SCRIM_SETTINGS
) {
  const gradientHeight = height * (Math.min(90, Math.max(10, settings.height)) / 100);
  const opacity = Math.min(100, Math.max(0, settings.opacity)) / 100;
  const color = /^#[\da-f]{6}$/i.test(settings.color) ? settings.color : DEFAULT_SCRIM_SETTINGS.color;
  const red = Number.parseInt(color.slice(1, 3), 16);
  const green = Number.parseInt(color.slice(3, 5), 16);
  const blue = Number.parseInt(color.slice(5, 7), 16);
  const gradientIds = new Set(["scrim-poster", "scrim-wide"]);

  for (const object of canvas.getObjects().filter((item) => {
    const meta = (item as unknown as { meta?: ObjectMeta }).meta;
    return meta !== undefined && gradientIds.has(meta.id);
  })) {
    canvas.remove(object);
  }
  const scrim = new fabric.Rect({
    left: 0,
    top: 0,
    width,
    height: gradientHeight,
    fill: new fabric.Gradient({
      type: "linear",
      coords: { x1: 0, y1: 0, x2: 0, y2: gradientHeight },
      colorStops: [
        { offset: 0, color: `rgba(${red}, ${green}, ${blue}, ${opacity})` },
        { offset: 1, color: `rgba(${red}, ${green}, ${blue}, 0)` },
      ],
    }),
    selectable: false,
    evented: false,
  });
  (scrim as unknown as { meta: ObjectMeta }).meta = {
    id: layout === "wide" ? "scrim-wide" : "scrim-poster",
    name: "Image scrim",
    editable: false,
    locked: true,
    deletable: false,
    visible: true,
    category: "shape",
    aiGenerated: true,
  };
  const panelIndex = layout === "wide"
    ? canvas.getObjects().findIndex((item) => {
        const meta = (item as unknown as { meta?: ObjectMeta }).meta;
        return meta?.id === "wide-panel-card";
      })
    : -1;
  const insertIndex = panelIndex >= 0 ? panelIndex + 1 : 1;
  canvas.insertAt(Math.min(insertIndex, canvas.getObjects().length), scrim);
}

function fontScale(payload: AssetPayload, section: AdTextSection): number {
  const value = payload.fontSizes?.[section];
  return typeof value === "number" && Number.isFinite(value)
    ? Math.min(1.4, Math.max(0.75, value / 100))
    : 1;
}

function scaledFontSize(payload: AssetPayload, section: AdTextSection, base: number): number {
  return Math.round(base * fontScale(payload, section));
}

function fontColor(payload: AssetPayload, section: AdTextSection, fallback: string): string {
  const value = payload.fontColors?.[section];
  return typeof value === "string" && /^#[\da-f]{6}$/i.test(value) ? value : fallback;
}

export function getCanvasDimensions(aspect: string): { width: number; height: number } {
  const norm = (aspect || "1:1").trim();
  if (norm === "9:16") return { width: 1080, height: 1920 };
  if (norm === "4:5") return { width: 1080, height: 1350 };
  if (norm === "16:9") return { width: 1920, height: 1080 };

  const [wRatio, hRatio] = norm.split(":").map(Number);
  const width = 1080;
  const height = Math.round((width * (hRatio || 1)) / (wRatio || 1));
  return { width, height };
}

function calcTextHeight(text: string, fontSize: number, boxWidth: number): number {
  if (!text) return 0;
  const charsPerLine = Math.max(1, Math.floor(boxWidth / (fontSize * 0.52)));
  const lines = text.split("\n").reduce((sum, line) => sum + Math.max(1, Math.ceil(line.length / charsPerLine)), 0);
  return lines * fontSize * 1.2;
}

/**
 * Adds editable Fabric objects on top of the locked base image.
 * Positions are calculated from cqw units: 1 cqw = W/100 px where W is canvas width.
 * Objects are transparent-background so they sit invisibly over the base until selected.
 * On export the canvas renders both the locked base + these editable objects.
 */
export function populateEditableOverlays(
  canvas: fabric.Canvas,
  payload: AssetPayload,
  brand: BrandSettings,
  aspect: string,
  kind: string = "hero",
  platform: string = "instagram"
) {
  const style = resolveCreativeStyle(payload.hex, payload.designStyle);
  const { width: W, height: H } = getCanvasDimensions(aspect);
  const cqw = W / 100; // 1 container-query width unit in pixels

  const meta = (
    id: string,
    name: string,
    category: ObjectMeta["category"] = "text"
  ): ObjectMeta => ({
    id,
    name,
    editable: true,
    locked: false,
    deletable: true,
    visible: true,
    category,
    aiGenerated: true,
  });

  const addText = (
    text: string,
    opts: Partial<fabric.TextboxProps> & { metaId: string; metaName: string }
  ) => {
    const { metaId, metaName, ...rest } = opts;
    const tb = new fabric.Textbox(text, {
      ...rest,
      // Transparent bg so the locked base shows through; edit handles appear on click
      backgroundColor: "transparent",
      padding: 4,
    });
    (tb as unknown as { meta: ObjectMeta }).meta = meta(metaId, metaName);
    canvas.add(tb);
    return tb;
  };

  const isWide = payload.layout
    ? payload.layout === "wide"
    : ["linkedin", "portal"].includes(platform);

  const panelW = Math.round(W * (parseFloat(style.layout.widePanelWidth) / 100));

  // ─────────────────────────────────────────────────────────────
  // LUXURY REAL-ESTATE POSTER LAYOUT (PosterBody in ad-creative.tsx)
  // ─────────────────────────────────────────────────────────────
  if (!isWide) {
    syncGeneratedImageGradient(
      canvas,
      "poster",
      W,
      H,
      payload.scrimSettings ?? DEFAULT_SCRIM_SETTINGS
    );
    populatePosterObjects(canvas, payload, brand, W, H);
    return;
  }

  // ─────────────────────────────────────────────────────────────
  // WIDE SPLIT LAYOUT (linkedin / portal / 16:9)
  // ─────────────────────────────────────────────────────────────
  if (isWide) {
    syncGeneratedImageGradient(
      canvas,
      "wide",
      W,
      H,
      payload.scrimSettings ?? DEFAULT_SCRIM_SETTINGS
    );
    const lm = 2.6 * cqw;
    const innerW = panelW - 2 * lm;
    let topY = 1.4 * cqw;

    if (payload.kicker) {
      const fs = scaledFontSize(payload, "developer", 1.5 * cqw);
      addText(payload.kicker.toUpperCase(), {
        metaId: "text-kicker", metaName: "Kicker",
        left: lm, top: topY, width: innerW,
        fontSize: fs, fontFamily: "monospace", fontWeight: "bold",
        fill: fontColor(payload, "developer", style.colors.accent), charSpacing: 320,
      });
      topY += calcTextHeight(payload.kicker, fs, innerW) + 1 * cqw;
    }
    if (payload.headline) {
      const fs = scaledFontSize(payload, "headline", 4.7 * cqw);
      addText(payload.headline, {
        metaId: "text-headline", metaName: "Headline",
        left: lm, top: topY, width: innerW,
        fontSize: fs, fontFamily: "'Playfair Display', serif",
        fill: fontColor(payload, "headline", style.colors.text), lineHeight: 1.06,
      });
      topY += calcTextHeight(payload.headline, fs, innerW) + 1 * cqw;
    }
    if (payload.subline) {
      const fs = scaledFontSize(payload, "location", 2.05 * cqw);
      addText(payload.subline, {
        metaId: "text-subline", metaName: "Subline",
        left: lm, top: topY, width: innerW,
        fontSize: fs, fontFamily: "Inter, sans-serif",
        fill: fontColor(payload, "location", style.colors.mutedText),
      });
      topY += calcTextHeight(payload.subline, fs, innerW) + 1 * cqw;
    }
    (payload.bullets ?? []).slice(0, 3).forEach((b, i) => {
      const fs = scaledFontSize(payload, "amenities", 1.75 * cqw);
      addText(`•  ${b}`, {
        metaId: `text-bullet-${i}`, metaName: `Bullet ${i + 1}`,
        left: lm, top: topY, width: innerW,
        fontSize: fs, fontFamily: "Inter, sans-serif",
        fill: fontColor(payload, "amenities", style.colors.mutedText),
      });
      topY += calcTextHeight(`•  ${b}`, fs, innerW) + 0.7 * cqw;
    });
    if (payload.priceLine) {
      const fs = scaledFontSize(payload, "price", 3.1 * cqw);
      addText(payload.priceLine, {
        metaId: "text-price", metaName: "Price",
        left: lm, top: H - 5 * cqw, width: innerW * 0.7,
        fontSize: fs, fontFamily: "'Playfair Display', serif",
        fill: fontColor(payload, "price", style.colors.light),
      });
    }
    if (payload.cta) {
      const fs = scaledFontSize(payload, "cta", 1.7 * cqw);
      const ctaW = Math.min(panelW * 0.7, payload.cta.length * fs * 0.65 + 4 * cqw);
      const ctaBg = new fabric.Rect({
        left: lm, top: H - 3.5 * cqw - fs - 2 * cqw,
        width: ctaW, height: fs + 2.2 * cqw,
        rx: (fs + 2.2 * cqw) / 2, ry: (fs + 2.2 * cqw) / 2,
        fill: contrastingTextBackground(fontColor(payload, "cta", style.colors.ctaForeground)), backgroundColor: "transparent",
      });
      (ctaBg as unknown as { meta: ObjectMeta }).meta = meta("cta-bg", "CTA Button", "shape");
      canvas.add(ctaBg);
      addText(payload.cta.toUpperCase(), {
        metaId: "text-cta", metaName: "CTA Text",
        left: lm + ctaW / 2, top: H - 3.5 * cqw - fs - 2 * cqw + 1.1 * cqw,
        originX: "center", width: ctaW, textAlign: "center",
        fontSize: fs, fontFamily: "Inter, sans-serif",
        fontWeight: "bold", fill: fontColor(payload, "cta", style.colors.ctaForeground),
      });
    }
    return;
  }

  // ─────────────────────────────────────────────────────────────
  // STANDARD OVERLAY LAYOUT (feature / location / story / offer / lifestyle / reel)
  // ─────────────────────────────────────────────────────────────
  const pad = 4.6 * cqw;
  const innerW = W - 2 * pad;
  let topY = pad + 1.5 * cqw;

  // Kicker
  if (payload.kicker) {
    const fs = scaledFontSize(payload, "developer", kind === "offer" ? 2 * cqw : 2.15 * cqw);
    addText(kind === "offer" ? payload.kicker : payload.kicker.toUpperCase(), {
      metaId: "text-kicker", metaName: "Kicker",
      left: pad, top: topY, width: innerW,
      fontSize: fs, fontFamily: kind === "offer" ? "monospace" : "monospace",
      fontWeight: "bold",
      fill: fontColor(payload, "developer", kind === "offer" ? "#171208" : "#d9ab5e"),
      charSpacing: kind === "offer" ? 240 : 340,
    });
    topY += calcTextHeight(payload.kicker, fs, innerW) + 1.6 * cqw;
  }

  // Headline / Hook
  const headText = payload.headline || payload.hook;
  if (headText) {
    const fs = scaledFontSize(payload, "headline", kind === "offer" ? 6.4 * cqw : 8.6 * cqw);
    addText(headText, {
      metaId: "text-headline", metaName: "Headline",
      left: pad, top: topY, width: innerW,
      fontSize: fs,
      fontFamily: (kind === "lifestyle" || kind === "reel") ? "'Playfair Display', serif" : "'Playfair Display', serif",
      fontWeight: "normal",
      fill: fontColor(payload, "headline", "#fffdf5"),
      lineHeight: 1.04,
    });
    topY += calcTextHeight(headText, fs, innerW) + 1.6 * cqw;
  }

  // Subline
  if (payload.subline && (kind === "hero" || kind === "story" || kind === "lifestyle")) {
    const fs = scaledFontSize(payload, "location", 3.1 * cqw);
    addText(payload.subline, {
      metaId: "text-subline", metaName: "Subline",
      left: pad, top: topY, width: innerW * 0.8,
      fontSize: fs, fontFamily: "Inter, sans-serif",
      fill: fontColor(payload, "location", "rgba(244,238,225,0.86)"),
    });
    topY += calcTextHeight(payload.subline, fs, innerW * 0.8) + 1.4 * cqw;
  }

  // Feature chips
  if (kind === "feature") {
    (payload.bullets ?? []).slice(0, 4).forEach((b, idx) => {
      const chipW = (innerW - 1.4 * cqw) / 2;
      const colIdx = idx % 2;
      const rowIdx = Math.floor(idx / 2);
      const cLeft = pad + colIdx * (chipW + 1.4 * cqw);
      const cTop = topY + rowIdx * (2.5 * cqw * 2 + 1.4 * cqw);
      const chipBg = new fabric.Rect({
        left: cLeft, top: cTop,
        width: chipW, height: 2.5 * cqw * 2,
        rx: 1 * cqw, ry: 1 * cqw,
        fill: "rgba(11,10,8,0.34)",
        stroke: "rgba(244,238,225,.22)", strokeWidth: 1,
        backgroundColor: "transparent",
      });
      (chipBg as unknown as { meta: ObjectMeta }).meta = meta(`chip-bg-${idx}`, `Feature Chip ${idx + 1}`, "shape");
      canvas.add(chipBg);
      addText(`●  ${b}`, {
        metaId: `text-chip-${idx}`, metaName: `Feature ${idx + 1}`,
        left: cLeft + 1.2 * cqw, top: cTop + 1.3 * cqw,
        width: chipW - 1.8 * cqw, fontSize: scaledFontSize(payload, "amenities", 2.5 * cqw),
        fontFamily: "Inter, sans-serif", fill: fontColor(payload, "amenities", "#fffdf5"),
      });
    });
  }

  // Location rows
  if (kind === "location") {
    (payload.rows ?? []).slice(0, 4).forEach((r, i) => {
      const fs = scaledFontSize(payload, "location", 2.9 * cqw);
      addText(
        `${r.label}${r.mins !== undefined ? `   ${r.mins} MIN` : ""}`,
        {
          metaId: `text-row-${i}`, metaName: `Location Row ${i + 1}`,
          left: pad, top: topY, width: innerW,
          fontSize: fs, fontFamily: "Inter, sans-serif",
          fill: fontColor(payload, "location", "rgba(244,238,225,0.92)"),
        }
      );
      topY += fs * 1.15 + 2.3 * cqw;
    });
  }

  // Offer price
  if (kind === "offer" && payload.priceLine) {
    const fs = scaledFontSize(payload, "price", 5.4 * cqw);
    addText(payload.priceLine, {
      metaId: "text-price", metaName: "Price",
      left: pad, top: topY, width: innerW,
      fontSize: fs, fontFamily: "'Playfair Display', serif",
      fontWeight: "500", fill: fontColor(payload, "price", "#ecd9ac"),
    });
    topY += fs * 1.2 + 1.6 * cqw;
  }

  // Bottom section: location label, non-offer price, CTA
  let btmY = H - pad - 1.6 * cqw;

  if (payload.cta && kind !== "reel") {
    const fs = scaledFontSize(payload, "cta", 2.6 * cqw);
    const ctaH = fs + 3 * cqw;
    const ctaW = payload.cta.length * fs * 0.64 + 6.8 * cqw;

    const ctaBg = new fabric.Rect({
      left: pad, top: btmY - ctaH + fs * 0.5,
      width: ctaW, height: ctaH,
      rx: 0, ry: 0,
      fill: contrastingTextBackground(fontColor(payload, "cta", "#171208")),
      backgroundColor: "transparent",
    });
    (ctaBg as unknown as { meta: ObjectMeta }).meta = meta("cta-bg", "CTA Button", "shape");
    canvas.add(ctaBg);
    addText(payload.cta.toUpperCase(), {
      metaId: "text-cta", metaName: "CTA Text",
      left: pad + ctaW / 2, top: btmY - ctaH + fs * 0.5 + ctaH / 2 - fs / 2,
      originX: "center", width: ctaW, textAlign: "center",
      fontSize: fs, fontFamily: "Inter, sans-serif",
      fontWeight: "bold", fill: fontColor(payload, "cta", "#171208"),
    });

    if ((kind === "hero" || kind === "story") && payload.priceLine) {
      addText(payload.priceLine, {
        metaId: "text-price", metaName: "Price",
        left: pad + ctaW + 1.8 * cqw,
        top: btmY - ctaH + fs * 0.5 + ctaH / 2 - fs / 2,
        width: innerW - ctaW - 1.8 * cqw,
        fontSize: fs, fontFamily: "'Playfair Display', serif",
        fill: fontColor(payload, "price", "#ecd9ac"),
      });
    }
    btmY -= ctaH + 0.6 * cqw;
  }

  if (payload.locationLabel) {
    const fs = scaledFontSize(payload, "location", 2 * cqw);
    addText(`📍  ${payload.locationLabel}`, {
      metaId: "text-location", metaName: "Location",
      left: pad, top: btmY - fs * 1.4, width: innerW,
      fontSize: fs, fontFamily: "Inter, sans-serif",
      fill: fontColor(payload, "location", "rgba(244,238,225,0.92)"),
    });
  }
}

function parseBhk(propertyType?: string, subline?: string): string {
  const combined = `${propertyType ?? ""} ${subline ?? ""}`;
  const match = combined.match(/\b(\d+(?:\s*[,/&]\s*\d+)*\s*BHK)\b/i);
  if (match) {
    return match[1].replace(/\s*\/\s*/g, " & ").toUpperCase();
  }
  return "";
}

function parseDeveloperAndProject(
  kicker?: string,
  headline?: string,
  brandName?: string
): { developer: string; project: string } {
  if (kicker !== undefined && !kicker.trim()) {
    return { developer: "", project: (headline || "").toUpperCase() };
  }
  if (kicker && kicker !== "SIGNATURE RESIDENCES") {
    return {
      developer: kicker.toUpperCase(),
      project: (headline || "").toUpperCase(),
    };
  }
  const parts = (headline || "").trim().split(/\s+/);
  if (parts.length >= 2) {
    return {
      developer: parts[0].toUpperCase(),
      project: parts.slice(1).join(" ").toUpperCase(),
    };
  }
  return {
    developer: (brandName || "EXCLUSIVE").toUpperCase(),
    project: (headline || "").toUpperCase(),
  };
}

function populatePosterObjects(
  canvas: fabric.Canvas,
  payload: AssetPayload,
  brand: BrandSettings,
  width: number,
  height: number
) {
  const style = resolveCreativeStyle(payload.hex, payload.designStyle);
  const cqw = width / 100;
  const { developer, project } = parseDeveloperAndProject(payload.kicker, payload.headline, brand.name);
  const bhk = parseBhk(payload.subline, payload.kicker);
  const locationTag = payload.locationLabel
    ? payload.locationLabel.toUpperCase()
    : payload.subline
    ? payload.subline.toUpperCase()
    : "";
  const bullets = (payload.bullets ?? []).slice(0, 3);
  const amenitiesLine = bullets.length >= 2
    ? `${bullets[0]} | ${bullets[1]}`.toUpperCase()
    : bullets.length === 1
    ? bullets[0].toUpperCase()
    : "";
  const tagline = payload.fine?.toUpperCase() ?? "";
  const price = payload.priceLine ?? "";
  const contactText = payload.cta?.toUpperCase() ?? "";

  let currentTop = Math.max(28, 3.8 * cqw);

  // 2. Developer / Brand Name
  const devFs = scaledFontSize(payload, "developer", Math.max(12, Math.round(3.2 * cqw)));
  const devText = new fabric.Textbox(developer, {
    left: width / 2,
    top: currentTop,
    originX: "center",
    width: width * 0.9,
    textAlign: "center",
    fontSize: devFs,
    fontFamily: style.typography.sans,
    fontWeight: "bold",
    fill: fontColor(payload, "developer", style.colors.text),
    charSpacing: 180,
  });
  (devText as unknown as { meta: ObjectMeta }).meta = {
    id: "text-developer",
    name: "Developer Name",
    editable: true,
    locked: false,
    deletable: true,
    visible: true,
    category: "text",
    aiGenerated: true,
  };
  canvas.add(devText);
  currentTop += devFs * 1.2 + 0.8 * cqw;

  // 3. Project Name
  const projFs = scaledFontSize(payload, "headline", Math.max(22, Math.round(6.4 * cqw)));
  const projText = new fabric.Textbox(project, {
    left: width / 2,
    top: currentTop,
    originX: "center",
    width: width * 0.92,
    textAlign: "center",
    fontSize: projFs,
    fontFamily: style.typography.sans,
    fontWeight: "800",
    fill: fontColor(payload, "headline", style.colors.text),
    charSpacing: 60,
    lineHeight: 1.02,
  });
  (projText as unknown as { meta: ObjectMeta }).meta = {
    id: "text-project",
    name: "Project Headline",
    editable: true,
    locked: false,
    deletable: true,
    visible: true,
    category: "text",
    aiGenerated: true,
  };
  canvas.add(projText);
  currentTop += calcTextHeight(project, projFs, width * 0.92) + 1.2 * cqw;

  const tagFs = scaledFontSize(payload, "tagline", Math.max(10, Math.round(2.3 * cqw)));
  const tagText = new fabric.Textbox(tagline, {
    left: width / 2,
    top: currentTop,
    originX: "center",
    width: width * 0.88,
    textAlign: "center",
    fontSize: tagFs,
    fontFamily: style.typography.sans,
    fontWeight: "600",
    fill: fontColor(payload, "tagline", style.colors.mutedText),
    charSpacing: 160,
  });
  (tagText as unknown as { meta: ObjectMeta }).meta = {
    id: "text-tagline",
    name: "Tagline",
    editable: true,
    locked: false,
    deletable: true,
    visible: true,
    category: "text",
    aiGenerated: true,
  };
  canvas.add(tagText);
  currentTop += tagFs * 1.2 + 0.4 * cqw;

  // 5. BHK Highlight
  const bhkFs = scaledFontSize(payload, "bhk", Math.max(26, Math.round(7.6 * cqw)));
  const bhkText = new fabric.Textbox(bhk, {
    left: width / 2,
    top: currentTop,
    originX: "center",
    width: width * 0.88,
    textAlign: "center",
    fontSize: bhkFs,
    fontFamily: style.typography.sans,
    fontWeight: "900",
    fill: fontColor(payload, "bhk", style.colors.text),
    lineHeight: 1.0,
  });
  (bhkText as unknown as { meta: ObjectMeta }).meta = {
    id: "text-bhk",
    name: "Configuration (BHK)",
    editable: true,
    locked: false,
    deletable: true,
    visible: true,
    category: "text",
    aiGenerated: true,
  };
  canvas.add(bhkText);
  currentTop += bhkFs * 1.05 + 1.1 * cqw;

  // 6. Typology & Location Subtitle
  const locFs = scaledFontSize(payload, "location", Math.max(9, Math.round(2.2 * cqw)));
  const locText = new fabric.Textbox(locationTag, {
    left: width / 2,
    top: currentTop,
    originX: "center",
    width: width * 0.88,
    textAlign: "center",
    fontSize: locFs,
    fontFamily: style.typography.sans,
    fontWeight: "600",
    fill: fontColor(payload, "location", style.colors.mutedText),
    charSpacing: 220,
  });
  (locText as unknown as { meta: ObjectMeta }).meta = {
    id: "text-location-sub",
    name: "Typology & Location",
    editable: true,
    locked: false,
    deletable: true,
    visible: true,
    category: "text",
    aiGenerated: true,
  };
  canvas.add(locText);
  currentTop += locFs * 1.2 + 1.1 * cqw;

  // 7. Key Amenities / Open Spaces Line
  const amenFs = scaledFontSize(payload, "amenities", Math.max(9, Math.round(1.95 * cqw)));
  const amenText = new fabric.Textbox(amenitiesLine, {
    left: width / 2,
    top: currentTop,
    originX: "center",
    width: width * 0.92,
    textAlign: "center",
    fontSize: amenFs,
    fontFamily: style.typography.sans,
    fontWeight: "500",
    fill: fontColor(payload, "amenities", style.colors.mutedText),
    charSpacing: 120,
  });
  (amenText as unknown as { meta: ObjectMeta }).meta = {
    id: "text-amenities-line",
    name: "Key Amenities Line",
    editable: true,
    locked: false,
    deletable: true,
    visible: true,
    category: "text",
    aiGenerated: true,
  };
  canvas.add(amenText);
  currentTop += amenFs * 1.2 + 1.8 * cqw;

  // 8. Starting Price Block
  const priceLabelFs = scaledFontSize(payload, "price", Math.max(8, Math.round(1.8 * cqw)));
  const startLabel = new fabric.Textbox(price ? "——  STARTING FROM  ——" : "", {
    left: width / 2,
    top: currentTop,
    originX: "center",
    width: width * 0.8,
    textAlign: "center",
    fontSize: priceLabelFs,
    fontFamily: style.typography.sans,
    fontWeight: "600",
    fill: fontColor(payload, "price", style.colors.mutedText),
    charSpacing: 200,
  });
  (startLabel as unknown as { meta: ObjectMeta }).meta = {
    id: "text-starting-label",
    name: "Starting Label",
    editable: true,
    locked: false,
    deletable: true,
    visible: true,
    category: "text",
    aiGenerated: true,
  };
  canvas.add(startLabel);
  currentTop += priceLabelFs * 1.2 + 0.5 * cqw;

  const priceFs = scaledFontSize(payload, "price", Math.max(20, Math.round(5.6 * cqw)));
  const priceText = new fabric.Textbox(price, {
    left: width / 2,
    top: currentTop,
    originX: "center",
    width: width * 0.8,
    textAlign: "center",
    fontSize: priceFs,
    fontFamily: style.typography.sans,
    fontWeight: "900",
    fill: fontColor(payload, "price", style.colors.text),
    lineHeight: 1.0,
  });
  (priceText as unknown as { meta: ObjectMeta }).meta = {
    id: "text-price",
    name: "Starting Price",
    editable: true,
    locked: false,
    deletable: true,
    visible: true,
    category: "text",
    aiGenerated: true,
  };
  canvas.add(priceText);

  // 9. Bottom Zone: Solid Crisp White Footer Contact Bar across entire width
  const callBarH = Math.max(46, Math.round(6.2 * cqw));
  const callBarTop = height - callBarH;

  const callBarBg = new fabric.Rect({
    left: 0,
    top: callBarTop,
    width,
    height: callBarH,
    fill: contrastingTextBackground(fontColor(payload, "cta", style.colors.ctaForeground)),
    selectable: false,
  });
  (callBarBg as unknown as { meta: ObjectMeta }).meta = {
    id: "call-bar-bg",
    name: "Bottom Call Bar Frame",
    editable: true,
    locked: false,
    deletable: true,
    visible: true,
    category: "shape",
    aiGenerated: true,
  };
  canvas.add(callBarBg);

  const callFs = scaledFontSize(payload, "cta", Math.max(12, Math.round(2.7 * cqw)));
  const callTextObj = new fabric.Textbox(contactText, {
    left: width / 2,
    top: callBarTop + (callBarH - callFs) / 2,
    originX: "center",
    width: width - 20,
    textAlign: "center",
    fontSize: callFs,
    fontFamily: style.typography.sans,
    fontWeight: "bold",
    fill: fontColor(payload, "cta", style.colors.ctaForeground),
    charSpacing: 60,
  });
  (callTextObj as unknown as { meta: ObjectMeta }).meta = {
    id: "text-contact-call",
    name: "Contact Call Bar Text",
    editable: true,
    locked: false,
    deletable: true,
    visible: true,
    category: "text",
    aiGenerated: true,
  };
  canvas.add(callTextObj);
}

export function populateDefaultFabricObjects(
  canvas: fabric.Canvas,
  payload: AssetPayload,
  brand: BrandSettings,
  aspect: string,
  kind: string = "hero",
  platform: string = "instagram"
) {
  const { width, height } = getCanvasDimensions(aspect);
  const style = resolveCreativeStyle(payload.hex, payload.designStyle);

  const isWide = payload.layout
    ? payload.layout === "wide"
    : ["linkedin", "portal"].includes(platform) || aspect === "16:9";

  if (isWide) {
    const panelWidth = Math.round(width * (parseFloat(style.layout.widePanelWidth) / 100));
    const leftMargin = 50;
    const contentWidth = panelWidth - leftMargin - 30;

    // 1. Left Dark Panel Card
    const panelCard = new fabric.Rect({
      left: 0,
      top: 0,
      width: panelWidth,
      height: height,
      fill: style.colors.background,
      stroke: `${style.colors.accent}40`,
      strokeWidth: 1,
      selectable: false,
      evented: false,
    });
    (panelCard as unknown as { meta: ObjectMeta }).meta = {
      id: "wide-panel-card",
      name: "Left Card Panel",
      editable: false,
      locked: true,
      deletable: false,
      visible: true,
      category: "shape",
      aiGenerated: true,
    };
    canvas.add(panelCard);
    syncGeneratedImageGradient(
      canvas,
      "wide",
      width,
      height,
      payload.scrimSettings ?? DEFAULT_SCRIM_SETTINGS
    );

    let currentTop = 60;

    // 2. Kicker
    if (payload.kicker) {
      const kickerFontSize = scaledFontSize(payload, "developer", 20);
      const kicker = new fabric.Textbox(payload.kicker.toUpperCase(), {
        left: leftMargin,
        top: currentTop,
        width: contentWidth,
        fontSize: kickerFontSize,
        fontFamily: "Inter, sans-serif",
        fontWeight: "bold",
        fill: fontColor(payload, "developer", style.colors.text),
        charSpacing: 160,
      });
      (kicker as unknown as { meta: ObjectMeta }).meta = {
        id: "text-kicker",
        name: "Kicker / Tag",
        editable: true,
        locked: false,
        deletable: true,
        visible: true,
        category: "text",
        aiGenerated: true,
      };
      canvas.add(kicker);
      currentTop += calcTextHeight(payload.kicker, kickerFontSize, contentWidth) + 12;
    }

    // 3. Headline
    if (payload.headline) {
      const headlineFontSize = scaledFontSize(payload, "headline", 42);
      const headline = new fabric.Textbox(payload.headline, {
        left: leftMargin,
        top: currentTop,
        width: contentWidth,
        fontSize: headlineFontSize,
        fontFamily: style.typography.display,
        fontWeight: "normal",
        fill: fontColor(payload, "headline", style.colors.text),
        lineHeight: 1.15,
      });
      (headline as unknown as { meta: ObjectMeta }).meta = {
        id: "text-headline",
        name: "Headline",
        editable: true,
        locked: false,
        deletable: true,
        visible: true,
        category: "text",
        aiGenerated: true,
      };
      canvas.add(headline);
      currentTop += calcTextHeight(payload.headline, headlineFontSize, contentWidth) + 15;
    }

    const bhk = parseBhk(payload.subline, payload.kicker);
    const locationText = payload.locationLabel
      ?? payload.subline?.replace(/\b\d+(?:\s*[,/&]\s*\d+)*\s*BHK\b/i, "").replace(/^[\s·,-]+|[\s·,-]+$/g, "").trim();

    if (bhk) {
      const bhkFontSize = scaledFontSize(payload, "bhk", 22);
      const bhkText = new fabric.Textbox(bhk, {
        left: leftMargin,
        top: currentTop,
        width: contentWidth,
        fontSize: bhkFontSize,
        fontFamily: "Inter, sans-serif",
        fontWeight: "bold",
        fill: fontColor(payload, "bhk", style.colors.text),
      });
      (bhkText as unknown as { meta: ObjectMeta }).meta = {
        id: "text-bhk",
        name: "Configuration (BHK)",
        editable: true,
        locked: false,
        deletable: true,
        visible: true,
        category: "text",
        aiGenerated: true,
      };
      canvas.add(bhkText);
      currentTop += calcTextHeight(bhk, bhkFontSize, contentWidth) + 10;
    }

    if (locationText) {
      const locationFontSize = scaledFontSize(payload, "location", 22);
      const location = new fabric.Textbox(locationText, {
        left: leftMargin,
        top: currentTop,
        width: contentWidth,
        fontSize: locationFontSize,
        fontFamily: "Inter, sans-serif",
        fontWeight: "normal",
        fill: fontColor(payload, "location", style.colors.mutedText),
      });
      (location as unknown as { meta: ObjectMeta }).meta = {
        id: "text-location",
        name: "Location",
        editable: true,
        locked: false,
        deletable: true,
        visible: true,
        category: "text",
        aiGenerated: true,
      };
      canvas.add(location);
      currentTop += calcTextHeight(locationText, locationFontSize, contentWidth) + 15;
    }

    // 5. Bullets
    const bullets = (payload.bullets ?? []).slice(0, 3);
    if (bullets.length > 0) {
      bullets.forEach((b, idx) => {
        const bulletFontSize = scaledFontSize(payload, "amenities", 18);
        const bText = new fabric.Textbox(`•  ${b}`, {
          left: leftMargin,
          top: currentTop,
          width: contentWidth,
          fontSize: bulletFontSize,
          fontFamily: "Inter, sans-serif",
          fontWeight: "bold",
          fill: fontColor(payload, "amenities", style.colors.mutedText),
        });
        (bText as unknown as { meta: ObjectMeta }).meta = {
          id: `text-bullet-${idx}`,
          name: `USP Bullet ${idx + 1}`,
          editable: true,
          locked: false,
          deletable: true,
          visible: true,
          category: "text",
          aiGenerated: true,
        };
        canvas.add(bText);
        currentTop += calcTextHeight(`•  ${b}`, bulletFontSize, contentWidth) + 8;
      });
    }

    // 6. Location Rows
    const rows = (payload.rows ?? []).slice(0, 4);
    if (bullets.length === 0 && rows.length > 0) {
      rows.forEach((r, idx) => {
        const rText = new fabric.Textbox(`${r.label}   —   ${r.mins !== undefined ? `${r.mins} MIN` : ""}`, {
          left: leftMargin,
          top: currentTop,
          width: contentWidth,
          fontSize: scaledFontSize(payload, "location", 18),
          fontFamily: "Inter, sans-serif",
          fill: fontColor(payload, "location", style.colors.mutedText),
        });
        (rText as unknown as { meta: ObjectMeta }).meta = {
          id: `text-row-${idx}`,
          name: `Location Row ${idx + 1}`,
          editable: true,
          locked: false,
          deletable: true,
          visible: true,
          category: "text",
          aiGenerated: true,
        };
        canvas.add(rText);
        currentTop += 32;
      });
    }

    // 7. CTA Button Frame & Text
    if (payload.cta) {
      const ctaBg = new fabric.Rect({
        left: leftMargin,
        top: height - 120,
        width: 240,
        height: 52,
        rx: 26,
        ry: 26,
        fill: contrastingTextBackground(fontColor(payload, "cta", style.colors.ctaForeground)),
      });
      (ctaBg as unknown as { meta: ObjectMeta }).meta = {
        id: "cta-bg",
        name: "CTA Button Frame",
        editable: true,
        locked: false,
        deletable: true,
        visible: true,
        category: "shape",
        aiGenerated: true,
      };
      canvas.add(ctaBg);

      const ctaText = new fabric.Textbox(payload.cta.toUpperCase(), {
        left: leftMargin + 120,
        top: height - 104,
        originX: "center",
        width: 220,
        textAlign: "center",
        fontSize: scaledFontSize(payload, "cta", 18),
        fontFamily: "Inter, sans-serif",
        fontWeight: "bold",
        fill: fontColor(payload, "cta", style.colors.ctaForeground),
      });
      (ctaText as unknown as { meta: ObjectMeta }).meta = {
        id: "text-cta",
        name: "CTA Text",
        editable: true,
        locked: false,
        deletable: true,
        visible: true,
        category: "text",
        aiGenerated: true,
      };
      canvas.add(ctaText);
    }

    // 8. Price Tag
    if (payload.priceLine) {
      const price = new fabric.Textbox(payload.priceLine, {
        left: leftMargin + 260,
        top: height - 112,
        width: contentWidth - 260,
        fontSize: scaledFontSize(payload, "price", 28),
        fontFamily: style.typography.display,
        fontWeight: "bold",
        fill: fontColor(payload, "price", style.colors.light),
      });
      (price as unknown as { meta: ObjectMeta }).meta = {
        id: "text-price",
        name: "Price Tag",
        editable: true,
        locked: false,
        deletable: true,
        visible: true,
        category: "text",
        aiGenerated: true,
      };
      canvas.add(price);
    }

    return;
  }

  // All poster ads use the luxury real-estate layout matching reference design
  syncGeneratedImageGradient(
    canvas,
    "poster",
    width,
    height,
    payload.scrimSettings ?? DEFAULT_SCRIM_SETTINGS
  );
  populatePosterObjects(canvas, payload, brand, width, height);
  return;
}
