"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as fabric from "fabric";

// Register custom metadata property for Fabric v7 serialization
(fabric.FabricObject as unknown as { customProperties?: string[] }).customProperties = ["meta"];
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  ArrowLeft,
  ArrowRightLeft,
  Bold,
  Check,
  ChevronDown,
  Copy,
  Download,
  Eraser,
  Eye,
  EyeOff,
  Image as ImageIcon,
  Italic,
  Layers,
  Layout,
  Loader2,
  Lock,
  LockOpen,
  Maximize2,
  Move,
  MoveHorizontal,
  Palette,
  PaintBucket,
  Plus,
  Redo,
  RefreshCw,
  RotateCcw,
  Save,
  Shield,
  SlidersHorizontal,
  Sparkles,
  Square,
  Strikethrough,
  Type,
  Trash2,
  Underline,
  Undo,
  Upload,
  X,
  Zap,
} from "lucide-react";
import type { AssetPayload } from "@/lib/creative/engine";
import type { BrandSettings } from "@/lib/creative/presets";
import {
  FONT_CATEGORIES,
  FONT_LIBRARY,
  getCanvasDimensions,
  loadEditorFont,
  populateDefaultFabricObjects,
  syncGeneratedImageGradient,
  type ObjectMeta,
} from "@/lib/editor/fabric-adapter";
import { cx } from "@/lib/utils";
import {
  DEFAULT_SCRIM_SETTINGS,
  SCRIM_PRESETS,
  type ScrimSettings,
} from "@/lib/creative/style-config";

export type AdAssetLike = {
  id: string;
  kind: string;
  platform: string;
  aspect: string;
  title?: string;
  payload: AssetPayload;
  score?: number;
  status?: string;
  approved?: boolean;
};

type Props = {
  asset: AdAssetLike;
  brand: BrandSettings;
  onClose: () => void;
  onSaveSuccess: (updatedPayload: AssetPayload) => void;
};

function safeClear(canvas: fabric.Canvas | null) {
  if (!canvas) return;
  try {
    const ctx = (canvas as unknown as { contextContainer?: CanvasRenderingContext2D | null }).contextContainer;
    if (ctx && typeof ctx.clearRect === "function") {
      canvas.clear();
    } else {
      const objs = canvas.getObjects ? canvas.getObjects() : [];
      if (objs && objs.length > 0) {
        canvas.remove(...objs);
      }
    }
  } catch (err) {
    console.warn("safeClear prevented error:", err);
  }
}

function formatColorValue(val: unknown): string {
  if (typeof val === "string") return val;
  if (val && typeof val === "object") {
    if ("colorStops" in val || ("type" in val && ((val as { type: string }).type === "linear" || (val as { type: string }).type === "radial"))) {
      return "Gradient";
    }
    return "Custom Fill";
  }
  return "";
}

function toHexColor(val: unknown, fallback: string = "#d9ab5e"): string {
  if (typeof val === "string") {
    if (/^#[0-9a-f]{6}$/i.test(val)) return val;
    if (/^#[0-9a-f]{3}$/i.test(val)) {
      return `#${val[1]}${val[1]}${val[2]}${val[2]}${val[3]}${val[3]}`;
    }
  }
  return fallback;
}

type TextTransform = "none" | "uppercase" | "lowercase" | "capitalize";

type TextShadowState = {
  shadowEnabled: boolean;
  shadowColor: string;
  shadowBlur: number;
  shadowOffsetX: number;
  shadowOffsetY: number;
};

const FONT_WEIGHT_OPTIONS = [
  { value: "100", label: "100 · Thin" },
  { value: "200", label: "200 · Extra Light" },
  { value: "300", label: "300 · Light" },
  { value: "400", label: "400 · Regular" },
  { value: "500", label: "500 · Medium" },
  { value: "600", label: "600 · Semi Bold" },
  { value: "700", label: "700 · Bold" },
  { value: "800", label: "800 · Extra Bold" },
  { value: "900", label: "900 · Black" },
];

const TEXT_ALIGN_OPTIONS = [
  { value: "left", label: "Left" },
  { value: "center", label: "Center" },
  { value: "right", label: "Right" },
  { value: "justify", label: "Justify (both edges)" },
  { value: "justify-left", label: "Justify · last line left" },
  { value: "justify-center", label: "Justify · last line centered" },
  { value: "justify-right", label: "Justify · last line right" },
];

const TEXT_STYLE_KEYS = [
  "fontFamily",
  "fontSize",
  "fontWeight",
  "fontStyle",
  "underline",
  "linethrough",
  "overline",
  "fill",
  "charSpacing",
  "lineHeight",
  "textAlign",
  "textBackgroundColor",
  "stroke",
  "strokeWidth",
  "opacity",
  "direction",
  "shadow",
] as const;

/** Fabric accepts "bold"/"normal" or a number, so normalise to a 100-900 string. */
function normalizeFontWeight(weight: unknown): string {
  const raw = String(weight ?? "400").trim().toLowerCase();
  if (raw === "bold" || raw === "bolder") return "700";
  if (raw === "normal" || raw === "regular") return "400";
  if (raw === "lighter") return "300";
  const numeric = Number(raw);
  if (Number.isFinite(numeric)) {
    const rounded = Math.min(900, Math.max(100, Math.round(numeric / 100) * 100));
    return String(rounded);
  }
  return "400";
}

function transformText(text: string, transform: TextTransform): string {
  if (transform === "uppercase") return text.toUpperCase();
  if (transform === "lowercase") return text.toLowerCase();
  if (transform === "capitalize") {
    return text.replace(/\b([a-z])/g, (match) => match.toUpperCase());
  }
  return text;
}

/** Collapse Fabric's justify variants down to the matching quick-align button. */
function textAlignBase(align: string): "left" | "center" | "right" | "justify" {
  if (align.startsWith("justify")) return "justify";
  if (align === "center") return "center";
  if (align === "right") return "right";
  return "left";
}

/** Map any CSS font stack back to the canonical family stack from the library. */
function normalizeFontFamily(fontFamily: string | undefined | null): string {
  if (!fontFamily) return "'Inter', sans-serif";
  const primary = fontFamily.split(",")[0].replace(/["']/g, "").trim().toLowerCase();
  const match = FONT_LIBRARY.find((font) => font.name.toLowerCase() === primary);
  return match ? match.family : fontFamily;
}

/** Make sure every font family used by a canvas layer is available before rendering. */
async function warmCanvasFonts(canvas: fabric.Canvas): Promise<void> {
  const families = new Set<string>();
  canvas.getObjects().forEach((obj) => {
    if (obj instanceof fabric.Textbox) {
      const family = obj.fontFamily;
      if (family) families.add(family);
    }
  });
  if (families.size === 0) return;
  await Promise.all([...families].map((family) => loadEditorFont(family)));
}

export function CreativeEditorModal({ asset, brand, onClose, onSaveSuccess }: Props) {
  const assetRef = useRef(asset);
  assetRef.current = asset;
  const brandRef = useRef(brand);
  brandRef.current = brand;
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fabricCanvasRef = useRef<fabric.Canvas | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const { width: targetWidth, height: targetHeight } = getCanvasDimensions(asset.aspect);

  /* Editor Mode */
  const [activeTab, setActiveTab] = useState<"text" | "shapes" | "images" | "brand" | "scrim" | "layers">("layers");
  const [scrimSettings, setScrimSettings] = useState<ScrimSettings>(
    asset.payload.scrimSettings ?? DEFAULT_SCRIM_SETTINGS
  );
  const [previewMode, setPreviewMode] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [isSaving, setIsSaving] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string>("");
  /* Responsive Auto-Fitting Canvas Measurement */
  const [containerSize, setContainerSize] = useState({ width: 900, height: 600 });

  useEffect(() => {
    const measure = () => {
      if (containerRef.current) {
        setContainerSize({
          width: containerRef.current.clientWidth,
          height: containerRef.current.clientHeight,
        });
      }
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);

  const fitScale = useMemo(() => {
    const padX = 64;
    const padY = 64;
    const availW = Math.max(200, containerSize.width - padX);
    const availH = Math.max(200, containerSize.height - padY);
    return Math.min(availW / targetWidth, availH / targetHeight, 1);
  }, [containerSize, targetWidth, targetHeight]);

  const effectiveScale = fitScale * zoom;
  const effectiveScaleRef = useRef(effectiveScale);
  effectiveScaleRef.current = effectiveScale;

  /* Selection state */
  const [selectedObject, setSelectedObject] = useState<fabric.FabricObject | null>(null);
  const [layersList, setLayersList] = useState<fabric.FabricObject[]>([]);

  /* History Stack */
  const historyRef = useRef<string[]>([]);
  const historyIndexRef = useRef<number>(-1);
  const isUndoRedoRef = useRef(false);
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);

  /* Form / Properties State */
  const [textProps, setTextProps] = useState({
    text: "",
    fontFamily: "'Inter', sans-serif",
    fontSize: 32,
    fontWeight: "400",
    fontStyle: "normal",
    underline: false,
    linethrough: false,
    overline: false,
    fill: "#ffffff",
    textAlign: "left",
    charSpacing: 0,
    lineHeight: 1.2,
    opacity: 1,
    textBackgroundColor: "",
    stroke: "#000000",
    strokeWidth: 0,
    direction: "ltr" as "ltr" | "rtl",
    width: 400,
    splitByGrapheme: false,
    textTransform: "none" as TextTransform,
    shadowEnabled: false,
    shadowColor: "#000000",
    shadowBlur: 8,
    shadowOffsetX: 0,
    shadowOffsetY: 4,
  });

  const [shapeProps, setShapeProps] = useState({
    fill: "#d9ab5e",
    stroke: "#ffffff",
    strokeWidth: 0,
    rx: 0,
    ry: 0,
    opacity: 1,
  });

  const pushHistory = useCallback(() => {
    if (isUndoRedoRef.current || !fabricCanvasRef.current) return;
    try {
      const jsonStr = JSON.stringify(fabricCanvasRef.current.toJSON());
      const idx = historyIndexRef.current;
      const history = historyRef.current.slice(0, idx + 1);
      history.push(jsonStr);
      if (history.length > 30) history.shift();
      historyRef.current = history;
      historyIndexRef.current = history.length - 1;
      setCanUndo(historyIndexRef.current > 0);
      setCanRedo(false);
    } catch {}
  }, []);

  const updateScrim = useCallback((settings: ScrimSettings, recordHistory = false) => {
    setScrimSettings(settings);
    const canvas = fabricCanvasRef.current;
    if (!canvas) return;

    const currentAsset = assetRef.current;
    const isWide = currentAsset.payload.layout
      ? currentAsset.payload.layout === "wide"
      : ["linkedin", "portal"].includes(currentAsset.platform) || currentAsset.aspect === "16:9";
    syncGeneratedImageGradient(
      canvas,
      isWide ? "wide" : "poster",
      targetWidth,
      targetHeight,
      settings
    );
    canvas.renderAll();
    if (recordHistory) pushHistory();
  }, [pushHistory, targetHeight, targetWidth]);

  const updateLayersList = useCallback(() => {
    if (!fabricCanvasRef.current) return;
    const objs = fabricCanvasRef.current.getObjects().slice().reverse();
    setLayersList(objs);
  }, []);

  const constrainObjectToCanvas = useCallback((obj: fabric.FabricObject) => {
    const meta = (obj as unknown as { meta?: ObjectMeta }).meta;
    if (meta?.category === "background" || meta?.id === "bg-image") return;

    obj.setCoords();
    let bounds = obj.getBoundingRect();
    const fitScale = Math.min(
      1,
      targetWidth / Math.max(bounds.width, 1),
      targetHeight / Math.max(bounds.height, 1)
    );

    if (fitScale < 1) {
      obj.set({
        scaleX: (obj.scaleX || 1) * fitScale,
        scaleY: (obj.scaleY || 1) * fitScale,
      });
      obj.setCoords();
      bounds = obj.getBoundingRect();
    }

    const dx = bounds.left < 0
      ? -bounds.left
      : bounds.left + bounds.width > targetWidth
        ? targetWidth - bounds.left - bounds.width
        : 0;
    const dy = bounds.top < 0
      ? -bounds.top
      : bounds.top + bounds.height > targetHeight
        ? targetHeight - bounds.top - bounds.height
        : 0;

    if (dx || dy) {
      obj.set({
        left: (obj.left || 0) + dx,
        top: (obj.top || 0) + dy,
      });
      obj.setCoords();
    }
  }, [targetHeight, targetWidth]);

  const constrainCanvasObjects = useCallback((canvas: fabric.Canvas) => {
    canvas.getObjects().forEach(constrainObjectToCanvas);
  }, [constrainObjectToCanvas]);

  /* Helper to ensure cross-origin and local images load into Fabric cleanly */
  const loadFabricImage = useCallback(async (url: string): Promise<fabric.FabricImage> => {
    if (!url) throw new Error("Missing image URL");

    let target = url;
    if (url.startsWith("/")) {
      target = `${window.location.origin}${url}`;
    } else if (url.startsWith("http://") || url.startsWith("https://")) {
      target = url;
    }

    return new Promise((resolve, reject) => {
      const imgEl = new Image();
      imgEl.crossOrigin = "anonymous";
      imgEl.onload = () => resolve(new fabric.FabricImage(imgEl));
      imgEl.onerror = () => {
        if (url.startsWith("http://") || url.startsWith("https://")) {
          const proxyEl = new Image();
          proxyEl.crossOrigin = "anonymous";
          proxyEl.onload = () => resolve(new fabric.FabricImage(proxyEl));
          proxyEl.onerror = () => {
            const rawEl = new Image();
            rawEl.onload = () => resolve(new fabric.FabricImage(rawEl));
            rawEl.onerror = reject;
            rawEl.src = url;
          };
          proxyEl.src = `/api/proxy-image?url=${encodeURIComponent(url)}`;
        } else {
          const rawEl = new Image();
          rawEl.onload = () => resolve(new fabric.FabricImage(rawEl));
          rawEl.onerror = reject;
          rawEl.src = target;
        }
      };
      imgEl.src = target;
    });
  }, []);

  /* ---------------- Initialize Canvas ---------------- */
  useEffect(() => {
    if (!canvasRef.current) return;
    let isCancelled = false;

    const initialScale = effectiveScaleRef.current;
    const initialW = Math.max(10, Math.round(targetWidth * initialScale));
    const initialH = Math.max(10, Math.round(targetHeight * initialScale));

    const canvas = new fabric.Canvas(canvasRef.current, {
      width: initialW,
      height: initialH,
      backgroundColor: "#12100c",
      preserveObjectStacking: true,
      selection: true,
    });
    canvas.setZoom(initialScale);

    fabricCanvasRef.current = canvas;

    /* Selection Listeners */
    const handleSelection = () => {
      const active = canvas.getActiveObject();
      setSelectedObject(active ?? null);

      if (active && (active instanceof fabric.Textbox || active instanceof fabric.IText || active instanceof fabric.Text)) {
        const textObj = active as fabric.Textbox;
        const fillVal = typeof active.fill === "string" ? active.fill : formatColorValue(active.fill);
        const shadow = active.shadow as fabric.Shadow | null | undefined;
        const meta = (active as unknown as { meta?: ObjectMeta }).meta;
        setTextProps({
          text: textObj.text || "",
          fontFamily: normalizeFontFamily(textObj.fontFamily),
          fontSize: textObj.fontSize || 32,
          fontWeight: normalizeFontWeight(textObj.fontWeight),
          fontStyle: textObj.fontStyle || "normal",
          underline: Boolean(textObj.underline),
          linethrough: Boolean(textObj.linethrough),
          overline: Boolean(textObj.overline),
          fill: fillVal || "#ffffff",
          textAlign: textObj.textAlign || "left",
          charSpacing: textObj.charSpacing || 0,
          lineHeight: textObj.lineHeight || 1.2,
          opacity: active.opacity ?? 1,
          textBackgroundColor:
            typeof textObj.textBackgroundColor === "string" ? textObj.textBackgroundColor : "",
          stroke: typeof textObj.stroke === "string" ? textObj.stroke : "#000000",
          strokeWidth: textObj.strokeWidth || 0,
          direction: textObj.direction === "rtl" ? "rtl" : "ltr",
          width: Math.round((textObj.width || 400) * (textObj.scaleX || 1)),
          splitByGrapheme: Boolean(textObj.splitByGrapheme),
          textTransform: meta?.textTransform ?? "none",
          shadowEnabled: Boolean(shadow),
          shadowColor: toHexColor(shadow?.color, "#000000"),
          shadowBlur: shadow?.blur ?? 8,
          shadowOffsetX: shadow?.offsetX ?? 0,
          shadowOffsetY: shadow?.offsetY ?? 4,
        });
      } else if (active && (active instanceof fabric.Rect || active instanceof fabric.Circle)) {
        const fillVal = typeof active.fill === "string" ? active.fill : formatColorValue(active.fill);
        setShapeProps({
          fill: fillVal || "#d9ab5e",
          stroke: typeof active.stroke === "string" ? active.stroke : "",
          strokeWidth: active.strokeWidth || 0,
          rx: (active as fabric.Rect).rx || 0,
          ry: (active as fabric.Rect).ry || 0,
          opacity: active.opacity ?? 1,
        });
      }
    };

    canvas.on("selection:created", handleSelection);
    canvas.on("selection:updated", handleSelection);
    canvas.on("selection:cleared", () => {
      setSelectedObject(null);
    });

    /* Keep every editable layer inside the exported image while it is transformed. */
    const constrainTarget = (e: { target?: fabric.FabricObject }) => {
      if (!e.target) return;
      constrainObjectToCanvas(e.target);
      canvas.requestRenderAll();
    };
    canvas.on("object:moving", constrainTarget);
    canvas.on("object:scaling", constrainTarget);
    canvas.on("object:rotating", constrainTarget);
    canvas.on("text:changed", constrainTarget);

    canvas.on("object:modified", () => {
      const active = canvas.getActiveObject();
      if (active) constrainObjectToCanvas(active);
      pushHistory();
      updateLayersList();
    });

    canvas.on("object:added", () => {
      if (!isUndoRedoRef.current) {
        pushHistory();
        updateLayersList();
      }
    });

    canvas.on("object:removed", () => {
      if (!isUndoRedoRef.current) {
        pushHistory();
        updateLayersList();
      }
    });

    /* Load initial design */
    const initDesign = async () => {
      try {
        /* ═══════════════════════════════════════════════════════════════
         * PATH A — Saved draft: fetch & restore from DB
         * ───────────────────────────────────────────────────────────────
         * If the user already customized and saved a draft for this asset,
         * restore their exact saved work!
         * ═══════════════════════════════════════════════════════════════*/
        try {
          const res = await fetch(`/api/assets/${asset.id}`);
          if (isCancelled || !fabricCanvasRef.current) return;
          if (res.ok) {
            const data = await res.json();
            const dj = data?.payload?.designJson;
            if (dj) {
              const designData = typeof dj === "string" ? JSON.parse(dj) : dj;
              safeClear(canvas);
              if (isCancelled || !fabricCanvasRef.current) return;
              await canvas.loadFromJSON(designData);
              if (isCancelled || !fabricCanvasRef.current) return;
              const currentAsset = assetRef.current;
              const isWide = currentAsset.payload.layout
                ? currentAsset.payload.layout === "wide"
                : ["linkedin", "portal"].includes(currentAsset.platform) || currentAsset.aspect === "16:9";
              syncGeneratedImageGradient(
                canvas,
                isWide ? "wide" : "poster",
                targetWidth,
                targetHeight,
                currentAsset.payload.scrimSettings ?? DEFAULT_SCRIM_SETTINGS
              );
              constrainCanvasObjects(canvas);
              void warmCanvasFonts(canvas).then(() => canvas.requestRenderAll());
              const curScale = effectiveScaleRef.current;
              canvas.setDimensions({
                width: Math.max(10, Math.round(targetWidth * curScale)),
                height: Math.max(10, Math.round(targetHeight * curScale)),
              });
              canvas.setZoom(curScale);
              canvas.renderAll();
              historyRef.current = [JSON.stringify(canvas.toJSON())];
              historyIndexRef.current = 0;
              setCanUndo(false);
              setCanRedo(false);
              updateLayersList();
              return;
            }
          }
        } catch {
          // no saved draft — proceed to fresh build
        }
        if (isCancelled || !fabricCanvasRef.current) return;

        /* ═══════════════════════════════════════════════════════════════
         * PATH B — Fresh build from payload
         * ───────────────────────────────────────────────────────────────
         * Reconstruct every layer as a live, fully editable Fabric object:
         * 1. Clean background photo at Layer 0 (selectable, moveable)
         * 2. All text, headline, kicker, subline, price, CTA, shapes
         *    from populateDefaultFabricObjects.
         * Every element can be clicked, double-clicked to edit, dragged,
         * recolored, and formatted!
         * ═══════════════════════════════════════════════════════════════*/
        safeClear(canvas);

        const currentAsset = assetRef.current;
        const currentBrand = brandRef.current;

        // 1. Populate all editable textboxes, shapes, cards, and CTA buttons
        populateDefaultFabricObjects(
          canvas,
          currentAsset.payload,
          currentBrand,
          currentAsset.aspect,
          currentAsset.kind,
          currentAsset.platform
        );
        constrainCanvasObjects(canvas);

        // 2. Load clean background property photo at layer 0 (behind scrim and text)
        const bgUrl = currentAsset.payload.image;
        if (bgUrl) {
          try {
            const bgImg = await loadFabricImage(bgUrl);
            if (isCancelled || !fabricCanvasRef.current) return;
            const imgW = bgImg.width || 800;
            const imgH = bgImg.height || 600;

            const isWide =
              currentAsset.payload.layout === "wide" ||
              ["linkedin", "portal"].includes(currentAsset.platform) ||
              currentAsset.aspect === "16:9";

            if (isWide) {
              const panelW = Math.round(targetWidth * 0.46);
              const imgWAvail = targetWidth - panelW;
              const scale = Math.max(imgWAvail / imgW, targetHeight / imgH);
              bgImg.set({
                originX: "center",
                originY: "center",
                left: panelW + imgWAvail / 2,
                top: targetHeight / 2,
                scaleX: scale,
                scaleY: scale,
                selectable: true,
                evented: true,
              });
            } else {
              const scale = Math.max(targetWidth / imgW, targetHeight / imgH);
              bgImg.set({
                originX: "center",
                originY: "center",
                left: targetWidth / 2,
                top: targetHeight / 2,
                scaleX: scale,
                scaleY: scale,
                selectable: true,
                evented: true,
              });
            }

            (bgImg as unknown as { meta: ObjectMeta }).meta = {
              id: "bg-image",
              name: "🖼 Background Photo",
              editable: true,
              locked: false,
              deletable: false,
              visible: true,
              category: "background",
              aiGenerated: true,
            };

            canvas.insertAt(0, bgImg);
          } catch (e) {
            console.warn("Could not load background photo:", e);
          }
        }

        if (isCancelled || !fabricCanvasRef.current) return;
        constrainCanvasObjects(canvas);
        void warmCanvasFonts(canvas).then(() => canvas.requestRenderAll());
        const curScale = effectiveScaleRef.current;
        canvas.setDimensions({
          width: Math.max(10, Math.round(targetWidth * curScale)),
          height: Math.max(10, Math.round(targetHeight * curScale)),
        });
        canvas.setZoom(curScale);
        canvas.renderAll();
        historyRef.current = [JSON.stringify(canvas.toJSON())];
        historyIndexRef.current = 0;
        setCanUndo(false);
        setCanRedo(false);
        updateLayersList();
      } catch (err) {
        console.error("Error building fabric design:", err);
      }
    };

    initDesign();

    return () => {
      isCancelled = true;
      try {
        canvas.dispose();
      } catch {}
      fabricCanvasRef.current = null;
    };
  }, [asset.id, targetWidth, targetHeight, loadFabricImage, pushHistory, updateLayersList, constrainCanvasObjects, constrainObjectToCanvas]);

  /* Synchronize canvas dimensions and zoom when effectiveScale changes */
  useEffect(() => {
    const canvas = fabricCanvasRef.current;
    if (!canvas) return;

    const scaledW = Math.max(10, Math.round(targetWidth * effectiveScale));
    const scaledH = Math.max(10, Math.round(targetHeight * effectiveScale));

    canvas.setDimensions({
      width: scaledW,
      height: scaledH,
    });
    canvas.setZoom(effectiveScale);
    canvas.renderAll();
  }, [effectiveScale, targetWidth, targetHeight]);


  /* Keyboard Shortcuts */
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        document.activeElement?.tagName === "INPUT" ||
        document.activeElement?.tagName === "TEXTAREA"
      ) {
        return;
      }

      const canvas = fabricCanvasRef.current;
      if (!canvas) return;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if (e.key === "Delete" || e.key === "Backspace") {
        const active = canvas.getActiveObject();
        const isEditing = Boolean((active as unknown as { isEditing?: boolean })?.isEditing);
        if (active && !isEditing) {
          e.preventDefault();
          canvas.remove(active);
          canvas.discardActiveObject();
          canvas.renderAll();
        }
      } else if (e.key === "Escape") {
        canvas.discardActiveObject();
        canvas.renderAll();
      } else if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.key)) {
        const active = canvas.getActiveObject();
        const isEditing = Boolean((active as unknown as { isEditing?: boolean })?.isEditing);
        if (active && !isEditing) {
          e.preventDefault();
          const step = e.shiftKey ? 10 : 1;
          if (e.key === "ArrowUp") active.top = (active.top || 0) - step;
          if (e.key === "ArrowDown") active.top = (active.top || 0) + step;
          if (e.key === "ArrowLeft") active.left = (active.left || 0) - step;
          if (e.key === "ArrowRight") active.left = (active.left || 0) + step;
          constrainObjectToCanvas(active);
          active.setCoords();
          canvas.renderAll();
          pushHistory();
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [pushHistory, constrainObjectToCanvas]);

  /* ---------------- Undo / Redo ---------------- */
  const handleUndo = async () => {
    const canvas = fabricCanvasRef.current;
    if (!canvas || historyIndexRef.current <= 0) return;

    isUndoRedoRef.current = true;
    historyIndexRef.current -= 1;
    const jsonStr = historyRef.current[historyIndexRef.current];
    if (jsonStr) {
      await canvas.loadFromJSON(JSON.parse(jsonStr));
      canvas.renderAll();
      updateLayersList();
    }
    setCanUndo(historyIndexRef.current > 0);
    setCanRedo(historyIndexRef.current < historyRef.current.length - 1);
    isUndoRedoRef.current = false;
  };

  const handleRedo = async () => {
    const canvas = fabricCanvasRef.current;
    if (!canvas || historyIndexRef.current >= historyRef.current.length - 1) return;

    isUndoRedoRef.current = true;
    historyIndexRef.current += 1;
    const jsonStr = historyRef.current[historyIndexRef.current];
    if (jsonStr) {
      await canvas.loadFromJSON(JSON.parse(jsonStr));
      canvas.renderAll();
      updateLayersList();
    }
    setCanUndo(historyIndexRef.current > 0);
    setCanRedo(historyIndexRef.current < historyRef.current.length - 1);
    isUndoRedoRef.current = false;
  };

  /* ---------------- Text Adding & Modification ---------------- */
  const addTextbox = (text: string, options: Partial<fabric.TextboxProps> = {}) => {
    const canvas = fabricCanvasRef.current;
    if (!canvas) return;

    const textbox = new fabric.Textbox(text, {
      left: targetWidth / 2 - 200,
      top: targetHeight / 2 - 30,
      width: 400,
      fontSize: 36,
      fontFamily: "'Inter', sans-serif",
      fill: "#ffffff",
      textAlign: "center",
      ...options,
    });

    (textbox as unknown as { meta: ObjectMeta }).meta = {
      id: `text-${Date.now()}`,
      name: text.slice(0, 18) || "Custom Text",
      editable: true,
      locked: false,
      deletable: true,
      visible: true,
      category: "text",
      aiGenerated: false,
      userModified: true,
    };

    canvas.add(textbox);
    canvas.setActiveObject(textbox);
    canvas.renderAll();
    void loadEditorFont(textbox.fontFamily).then(() => {
      if (!fabricCanvasRef.current) return;
      textbox.initDimensions();
      textbox.setCoords();
      canvas.requestRenderAll();
    });
  };

  const updateSelectedText = (key: string, value: unknown, recordHistory = true) => {
    const canvas = fabricCanvasRef.current;
    if (!canvas) return;

    const active = canvas.getActiveObject();
    if (!(active instanceof fabric.Textbox)) return;

    const fontPromise = key === "fontFamily" && typeof value === "string"
      ? loadEditorFont(value)
      : null;

    if (key === "width" && typeof value === "number") {
      /* Width is expressed in design pixels — normalise any interactive scaling. */
      active.set({ width: value, scaleX: 1 });
    } else {
      active.set(key as keyof fabric.TextboxProps, value);
    }

    /* Font metrics, wrapping and box sizing all need a reflow. */
    if (
      key === "width" ||
      key === "fontSize" ||
      key === "fontFamily" ||
      key === "fontWeight" ||
      key === "charSpacing" ||
      key === "lineHeight" ||
      key === "splitByGrapheme" ||
      key === "strokeWidth"
    ) {
      active.initDimensions();
      active.setCoords();
    }

    constrainObjectToCanvas(active);
    canvas.renderAll();
    setTextProps((prev) => ({ ...prev, [key]: value }));
    if (recordHistory) pushHistory();

    if (fontPromise) {
      void fontPromise.then(() => {
        const currentCanvas = fabricCanvasRef.current;
        if (!currentCanvas) return;
        active.initDimensions();
        active.setCoords();
        constrainObjectToCanvas(active);
        currentCanvas.requestRenderAll();
      });
    }
  };

  const setTextTransform = (transform: TextTransform) => {
    const canvas = fabricCanvasRef.current;
    if (!canvas) return;
    const active = canvas.getActiveObject();
    if (!(active instanceof fabric.Textbox)) return;

    const nextText = transformText(active.text || "", transform);
    active.set("text", nextText);

    const meta = (active as unknown as { meta?: ObjectMeta }).meta;
    if (meta) meta.textTransform = transform;

    active.initDimensions();
    active.setCoords();
    constrainObjectToCanvas(active);
    canvas.renderAll();
    setTextProps((prev) => ({ ...prev, text: nextText, textTransform: transform }));
    pushHistory();
  };

  const updateTextShadow = (patch: Partial<TextShadowState>, recordHistory = true) => {
    const canvas = fabricCanvasRef.current;
    if (!canvas) return;
    const active = canvas.getActiveObject();
    if (!(active instanceof fabric.Textbox)) return;

    const next: TextShadowState = {
      shadowEnabled: textProps.shadowEnabled,
      shadowColor: textProps.shadowColor,
      shadowBlur: textProps.shadowBlur,
      shadowOffsetX: textProps.shadowOffsetX,
      shadowOffsetY: textProps.shadowOffsetY,
      ...patch,
    };

    active.set(
      "shadow",
      next.shadowEnabled
        ? new fabric.Shadow({
            color: next.shadowColor,
            blur: next.shadowBlur,
            offsetX: next.shadowOffsetX,
            offsetY: next.shadowOffsetY,
          })
        : null
    );
    canvas.renderAll();
    setTextProps((prev) => ({ ...prev, ...next }));
    if (recordHistory) pushHistory();
  };

  /** Shrink the text box horizontally until it snugly wraps its current content. */
  const fitTextBoxWidth = () => {
    const canvas = fabricCanvasRef.current;
    if (!canvas) return;
    const active = canvas.getActiveObject();
    if (!(active instanceof fabric.Textbox)) return;

    const contentWidth = Math.max(
      Math.ceil(active.getMinWidth?.() || 0),
      Math.ceil(active.calcTextWidth() + 2)
    );
    active.set({ width: Math.max(20, contentWidth), scaleX: 1 });
    active.initDimensions();
    active.setCoords();
    constrainObjectToCanvas(active);
    canvas.renderAll();
    setTextProps((prev) => ({ ...prev, width: Math.round(active.width) }));
    pushHistory();
  };

  const resetTextFormatting = () => {
    const canvas = fabricCanvasRef.current;
    if (!canvas) return;
    const active = canvas.getActiveObject();
    if (!(active instanceof fabric.Textbox)) return;

    active.set({
      fontFamily: "'Inter', sans-serif",
      fontSize: 32,
      fontWeight: "400",
      fontStyle: "normal",
      underline: false,
      linethrough: false,
      overline: false,
      charSpacing: 0,
      lineHeight: 1.2,
      textAlign: "left",
      fill: "#fffdf5",
      textBackgroundColor: "",
      stroke: "#000000",
      strokeWidth: 0,
      opacity: 1,
      direction: "ltr",
      shadow: null,
    });
    active.initDimensions();
    active.setCoords();
    constrainObjectToCanvas(active);

    const meta = (active as unknown as { meta?: ObjectMeta }).meta;
    if (meta) meta.textTransform = "none";

    canvas.renderAll();
    setTextProps((prev) => ({
      ...prev,
      fontFamily: "'Inter', sans-serif",
      fontSize: 32,
      fontWeight: "400",
      fontStyle: "normal",
      underline: false,
      linethrough: false,
      overline: false,
      charSpacing: 0,
      lineHeight: 1.2,
      textAlign: "left",
      fill: "#fffdf5",
      textBackgroundColor: "",
      stroke: "#000000",
      strokeWidth: 0,
      opacity: 1,
      direction: "ltr",
      textTransform: "none",
      shadowEnabled: false,
      width: Math.round(active.width),
    }));
    pushHistory();
  };

  /** Broadcast the selected text's complete style set to every other text layer. */
  const applyTextStyleToAll = () => {
    const canvas = fabricCanvasRef.current;
    if (!canvas) return;
    const source = canvas.getActiveObject();
    if (!(source instanceof fabric.Textbox)) return;

    const styleSnapshot: Record<string, unknown> = {};
    TEXT_STYLE_KEYS.forEach((key) => {
      styleSnapshot[key] = (source as unknown as Record<string, unknown>)[key];
    });

    let count = 0;
    canvas.getObjects().forEach((obj) => {
      if (!(obj instanceof fabric.Textbox) || obj === source) return;
      TEXT_STYLE_KEYS.forEach((key) => {
        obj.set(key as keyof fabric.TextboxProps, styleSnapshot[key]);
      });
      obj.initDimensions();
      obj.setCoords();
      constrainObjectToCanvas(obj);
      count += 1;
    });

    canvas.renderAll();
    pushHistory();
    setSaveMessage(`Style copied to ${count} text layer${count === 1 ? "" : "s"}`);
    window.setTimeout(() => setSaveMessage(""), 2200);
  };

  const duplicateSelected = async () => {
    const canvas = fabricCanvasRef.current;
    if (!canvas) return;
    const active = canvas.getActiveObject();
    if (!active) return;

    try {
      const cloned = await active.clone();
      const meta = (active as unknown as { meta?: ObjectMeta }).meta;
      if (meta) {
        (cloned as unknown as { meta: ObjectMeta }).meta = {
          ...meta,
          id: `${meta.id}-copy-${Date.now()}`,
          name: `${meta.name} Copy`,
          aiGenerated: false,
          userModified: true,
        };
      }
      cloned.set({
        left: (active.left || 0) + 24,
        top: (active.top || 0) + 24,
        evented: true,
        selectable: true,
      });
      canvas.add(cloned);
      constrainObjectToCanvas(cloned);
      cloned.setCoords();
      canvas.setActiveObject(cloned);
      canvas.renderAll();
      updateLayersList();
    } catch (err) {
      console.warn("Could not duplicate layer:", err);
    }
  };


  /* ---------------- Shape Adding & Modification ---------------- */
  const addShape = (type: "rect" | "rounded" | "circle" | "line") => {
    const canvas = fabricCanvasRef.current;
    if (!canvas) return;

    let shape: fabric.FabricObject;

    if (type === "rect") {
      shape = new fabric.Rect({
        left: targetWidth / 2 - 100,
        top: targetHeight / 2 - 50,
        width: 200,
        height: 100,
        fill: "#d9ab5e",
        strokeWidth: 0,
      });
    } else if (type === "rounded") {
      shape = new fabric.Rect({
        left: targetWidth / 2 - 120,
        top: targetHeight / 2 - 30,
        width: 240,
        height: 60,
        rx: 30,
        ry: 30,
        fill: "#d9ab5e",
        strokeWidth: 0,
      });
    } else if (type === "circle") {
      shape = new fabric.Circle({
        left: targetWidth / 2 - 75,
        top: targetHeight / 2 - 75,
        radius: 75,
        fill: "#d9ab5e",
        strokeWidth: 0,
      });
    } else {
      shape = new fabric.Line([50, 50, 300, 50], {
        left: targetWidth / 2 - 125,
        top: targetHeight / 2,
        stroke: "#d9ab5e",
        strokeWidth: 4,
      });
    }

    (shape as unknown as { meta: ObjectMeta }).meta = {
      id: `shape-${Date.now()}`,
      name: `${type.toUpperCase()} Shape`,
      editable: true,
      locked: false,
      deletable: true,
      visible: true,
      category: "shape",
      aiGenerated: false,
    };

    canvas.add(shape);
    canvas.setActiveObject(shape);
    canvas.renderAll();
  };

  const updateSelectedShape = (key: string, value: unknown) => {
    const canvas = fabricCanvasRef.current;
    if (!canvas) return;

    const active = canvas.getActiveObject();
    if (active) {
      (active as unknown as { set: (k: string, v: unknown) => void }).set(key, value);
      canvas.renderAll();
      const safeVal = (key === "fill" || key === "stroke") ? (typeof value === "string" ? value : formatColorValue(value)) : value;
      setShapeProps((prev) => ({ ...prev, [key]: safeVal }));
      pushHistory();
    }
  };

  /* ---------------- Image Handling ---------------- */
  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const dataUrl = event.target?.result as string;
      if (!dataUrl) return;

      const imgEl = new Image();
      imgEl.onload = () => {
        const canvas = fabricCanvasRef.current;
        if (!canvas) return;

        const fabImg = new fabric.FabricImage(imgEl);
        const maxDim = Math.min(targetWidth, targetHeight) * 0.4;
        const scale = Math.min(maxDim / fabImg.width!, maxDim / fabImg.height!);

        fabImg.set({
          left: targetWidth / 2 - (fabImg.width! * scale) / 2,
          top: targetHeight / 2 - (fabImg.height! * scale) / 2,
          scaleX: scale,
          scaleY: scale,
        });

        (fabImg as unknown as { meta: ObjectMeta }).meta = {
          id: `img-${Date.now()}`,
          name: file.name.slice(0, 18) || "Uploaded Image",
          editable: true,
          locked: false,
          deletable: true,
          visible: true,
          category: "image",
          aiGenerated: false,
        };

        canvas.add(fabImg);
        canvas.setActiveObject(fabImg);
        canvas.renderAll();
      };
      imgEl.src = dataUrl;
    };
    reader.readAsDataURL(file);
  };

  /* ---------------- Object Alignment ---------------- */
  const alignObject = (position: "left" | "center" | "right" | "top" | "middle" | "bottom") => {
    const canvas = fabricCanvasRef.current;
    if (!canvas) return;

    const active = canvas.getActiveObject();
    if (!active) return;

    const bounds = active.getBoundingRect();
    const left = position === "left"
      ? 40
      : position === "center"
        ? (targetWidth - bounds.width) / 2
        : position === "right"
          ? targetWidth - bounds.width - 40
          : bounds.left;
    const top = position === "top"
      ? 40
      : position === "middle"
        ? (targetHeight - bounds.height) / 2
        : position === "bottom"
          ? targetHeight - bounds.height - 40
          : bounds.top;
    active.set({
      left: (active.left || 0) + left - bounds.left,
      top: (active.top || 0) + top - bounds.top,
    });
    constrainObjectToCanvas(active);
    active.setCoords();
    canvas.renderAll();
    pushHistory();
  };

  /* ---------------- Layer Controls ---------------- */
  const toggleLock = (obj: fabric.FabricObject) => {
    const canvas = fabricCanvasRef.current;
    if (!canvas) return;

    const isLocked = Boolean(obj.lockMovementX);
    obj.set({
      lockMovementX: !isLocked,
      lockMovementY: !isLocked,
      lockRotation: !isLocked,
      lockScalingX: !isLocked,
      lockScalingY: !isLocked,
    });
    canvas.renderAll();
    updateLayersList();
  };

  const toggleVisibility = (obj: fabric.FabricObject) => {
    const canvas = fabricCanvasRef.current;
    if (!canvas) return;

    obj.set("visible", !obj.visible);
    canvas.renderAll();
    updateLayersList();
  };

  const deleteObject = (obj?: fabric.FabricObject) => {
    const canvas = fabricCanvasRef.current;
    if (!canvas) return;

    const target = obj || canvas.getActiveObject();
    if (target) {
      canvas.remove(target);
      canvas.discardActiveObject();
      canvas.renderAll();
      pushHistory();
    }
  };

  const bringForward = () => {
    const canvas = fabricCanvasRef.current;
    const active = canvas?.getActiveObject();
    if (canvas && active) {
      canvas.bringObjectForward(active);
      canvas.renderAll();
      updateLayersList();
    }
  };

  const sendBackward = () => {
    const canvas = fabricCanvasRef.current;
    const active = canvas?.getActiveObject();
    if (canvas && active) {
      canvas.sendObjectBackwards(active);
      canvas.renderAll();
      updateLayersList();
    }
  };

  /* ---------------- Reset to Original ---------------- */
  const resetToOriginal = async () => {
    if (!window.confirm("Are you sure you want to reset all modifications to the original design?")) return;
    const canvas = fabricCanvasRef.current;
    if (!canvas) return;

    safeClear(canvas);

    const currentAsset = assetRef.current;
    const currentBrand = brandRef.current;
    setScrimSettings(currentAsset.payload.scrimSettings ?? DEFAULT_SCRIM_SETTINGS);

    populateDefaultFabricObjects(
      canvas,
      currentAsset.payload,
      currentBrand,
      currentAsset.aspect,
      currentAsset.kind,
      currentAsset.platform
    );

    if (currentAsset.payload.image) {
      try {
        const bgImage = await loadFabricImage(currentAsset.payload.image);
        const imgW = bgImage.width || 800;
        const imgH = bgImage.height || 600;

        const isWide =
          currentAsset.payload.layout === "wide" ||
          ["linkedin", "portal"].includes(currentAsset.platform) ||
          currentAsset.aspect === "16:9";

        if (isWide) {
          const panelW = Math.round(targetWidth * 0.46);
          const imgWAvail = targetWidth - panelW;
          const scale = Math.max(imgWAvail / imgW, targetHeight / imgH);
          bgImage.set({
            originX: "center",
            originY: "center",
            left: panelW + imgWAvail / 2,
            top: targetHeight / 2,
            scaleX: scale,
            scaleY: scale,
            selectable: true,
            evented: true,
          });
        } else {
          const scale = Math.max(targetWidth / imgW, targetHeight / imgH);
          bgImage.set({
            originX: "center",
            originY: "center",
            left: targetWidth / 2,
            top: targetHeight / 2,
            scaleX: scale,
            scaleY: scale,
            selectable: true,
            evented: true,
          });
        }

        (bgImage as unknown as { meta: ObjectMeta }).meta = {
          id: "bg-image",
          name: "🖼 Background Photo",
          editable: true,
          locked: false,
          deletable: false,
          visible: true,
          category: "background",
          aiGenerated: true,
        };

        canvas.insertAt(0, bgImage);
      } catch {}
    }

    constrainCanvasObjects(canvas);
    void warmCanvasFonts(canvas).then(() => canvas.requestRenderAll());
    const curScale = effectiveScaleRef.current;
    canvas.setDimensions({
      width: Math.max(10, Math.round(targetWidth * curScale)),
      height: Math.max(10, Math.round(targetHeight * curScale)),
    });
    canvas.setZoom(curScale);
    canvas.renderAll();
    historyRef.current = [JSON.stringify(canvas.toJSON())];
    historyIndexRef.current = 0;
    setCanUndo(false);
    setCanRedo(false);
    updateLayersList();
  };

  /* ---------------- Save & Export Handlers ---------------- */
  const handleSaveDraft = async () => {
    const canvas = fabricCanvasRef.current;
    if (!canvas) return;

    setIsSaving(true);
    setSaveMessage("Saving design draft...");

    try {
      // Always send designJson as a string, not a plain object.
      // If it's stored as a raw object in the DB payload it gets passed back
      // as a React prop and causes "Objects are not valid as React child" errors.
      const designJson = JSON.stringify(canvas.toJSON());

      const res = await fetch(`/api/assets/${asset.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "save_design",
          designJson,
          payload: { scrimSettings },
        }),
      });

      if (!res.ok) throw new Error("Could not save design to database");

      const data = await res.json();
      setSaveMessage("Saved successfully!");
      if (data.payload) onSaveSuccess(data.payload);
      setTimeout(() => setSaveMessage(""), 2000);
    } catch (err) {
      console.error(err);
      setSaveMessage("Failed to save design");
    } finally {
      setIsSaving(false);
    }
  };

  const handleExportFinal = async (format: "png" | "jpeg") => {
    const canvas = fabricCanvasRef.current;
    if (!canvas) return;

    setIsExporting(true);
    try {
      /* Deselect active object for clean export render */
      canvas.discardActiveObject();

      const prevZoom = canvas.getZoom();
      const prevW = canvas.getWidth();
      const prevH = canvas.getHeight();

      // Temporarily restore full 1:1 resolution for clean rasterization
      canvas.setZoom(1);
      canvas.setDimensions({ width: targetWidth, height: targetHeight });
      canvas.renderAll();

      const mime = format === "jpeg" ? "image/jpeg" : "image/png";
      const dataUrl = canvas.toDataURL({
        format: format === "jpeg" ? "jpeg" : "png",
        quality: 0.96,
        multiplier: 1,
      });

      // Immediately restore editor viewport dimensions and zoom
      canvas.setZoom(prevZoom);
      canvas.setDimensions({ width: prevW, height: prevH });
      canvas.renderAll();

      /* Convert to Blob */
      const parts = dataUrl.split(",");
      const bstr = atob(parts[1]);
      let n = bstr.length;
      const u8arr = new Uint8Array(n);
      while (n--) u8arr[n] = bstr.charCodeAt(n);
      const blob = new Blob([u8arr], { type: mime });

      /* Trigger browser download */
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = `${asset.title ? asset.title.replace(/[^a-z0-9]+/gi, "-").toLowerCase() : "creative"}-custom.${format}`;
      document.body.appendChild(link);
      link.click();
      link.remove();

      /* Persist final design JSON as a string (not a raw object) */
      const designJson = JSON.stringify(canvas.toJSON());
      await fetch(`/api/assets/${asset.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "save_design",
          designJson,
          payload: { scrimSettings },
        }),
      });

      onClose();
    } catch (err) {
      console.error("Export error:", err);
      alert("Could not export final creative image.");
    } finally {
      setIsExporting(false);
    }
  };

  const activeMeta = selectedObject ? ((selectedObject as unknown as { meta?: ObjectMeta }).meta ?? null) : null;
  const isTextbox = selectedObject instanceof fabric.Textbox;
  const isShape = selectedObject instanceof fabric.Rect || selectedObject instanceof fabric.Circle;

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-[#0b0a08] text-cream select-none overflow-hidden">
      {/* ---------------- TOP BAR ---------------- */}
      <header className="flex h-14 shrink-0 items-center justify-between border-b border-line bg-coal/90 px-5 backdrop-blur">
        <div className="flex items-center gap-3">
          <button
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-line text-mute hover:border-gold/50 hover:text-gold"
            title="Exit Editor"
          >
            <ArrowLeft size={16} />
          </button>
          <div>
            <h2 className="text-[13.5px] font-medium leading-none">{asset.title || "Custom Creative Editor"}</h2>
            <p className="mt-1 font-mono text-[9.5px] uppercase tracking-widest text-faint">
              Fabric.js Creative Studio · {asset.aspect} · {targetWidth}x{targetHeight}
            </p>
          </div>
        </div>

        {/* Center: Undo / Redo & Zoom Controls */}
        <div className="flex items-center gap-2">
          <div className="flex items-center rounded-lg border border-line bg-panel p-1">
            <button
              onClick={handleUndo}
              disabled={!canUndo}
              className="flex h-7 w-7 items-center justify-center rounded text-mute hover:text-gold disabled:opacity-30"
              title="Undo (Ctrl+Z)"
            >
              <Undo size={14} />
            </button>
            <button
              onClick={handleRedo}
              disabled={!canRedo}
              className="flex h-7 w-7 items-center justify-center rounded text-mute hover:text-gold disabled:opacity-30"
              title="Redo (Ctrl+Shift+Z)"
            >
              <Redo size={14} />
            </button>
          </div>

          <div className="h-4 w-px bg-line" />

          {/* Zoom controls */}
          <div className="flex items-center gap-1 rounded-lg border border-line bg-panel px-2 py-1 font-mono text-[11px] text-mute">
            <button onClick={() => setZoom((z) => Math.max(0.4, z - 0.15))} className="hover:text-gold">-</button>
            <button onClick={() => setZoom(1)} className="px-1 hover:text-gold" title="Reset Zoom">
              {Math.round(zoom * 100)}%
            </button>
            <button onClick={() => setZoom((z) => Math.min(2.5, z + 0.15))} className="hover:text-gold">+</button>
          </div>

          <button
            onClick={() => setPreviewMode(!previewMode)}
            className={cx(
              "flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-[11.5px] font-medium transition-all",
              previewMode ? "border-gold bg-gold/15 text-gold" : "border-line text-mute hover:text-gold"
            )}
          >
            <Eye size={13} /> {previewMode ? "Back to Editor" : "Preview"}
          </button>
        </div>

        {/* Right: Actions */}
        <div className="flex items-center gap-2">
          {saveMessage && <span className="font-mono text-[11px] text-gold">{saveMessage}</span>}
          <button
            onClick={resetToOriginal}
            className="flex items-center gap-1.5 rounded-lg border border-line px-3 py-1.5 text-[11.5px] text-mute hover:border-rust/50 hover:text-rust"
            title="Reset changes to initial generated asset"
          >
            <RotateCcw size={13} /> Reset
          </button>
          <button
            onClick={handleSaveDraft}
            disabled={isSaving}
            className="flex items-center gap-1.5 rounded-lg border border-line bg-panel px-3.5 py-1.5 text-[12px] font-medium text-cream hover:border-gold/50 hover:text-gold disabled:opacity-50"
          >
            {isSaving ? <Loader2 size={13} className="spin-slow" /> : <Save size={13} />}
            Save Draft
          </button>
          <button
            onClick={() => handleExportFinal("png")}
            disabled={isExporting}
            className="btn-gold flex items-center gap-1.5 rounded-lg px-4 py-1.5 text-[12px] font-semibold disabled:opacity-50"
          >
            {isExporting ? <Loader2 size={13} className="spin-slow" /> : <Download size={13} />}
            Confirm & Export
          </button>
        </div>
      </header>

      {/* ---------------- MAIN EDITOR BODY ---------------- */}
      <div className="relative flex flex-1 overflow-hidden">
        {/* ---------------- LEFT NAVIGATION SIDEBAR ---------------- */}
        {!previewMode && (
          <aside className="flex w-16 shrink-0 flex-col items-center gap-4 border-r border-line bg-coal/80 py-5">
            {[
              { id: "text", label: "Text", icon: Type },
              { id: "shapes", label: "Shapes", icon: Square },
              { id: "images", label: "Images", icon: ImageIcon },
              { id: "brand", label: "Brand", icon: Palette },
              { id: "scrim", label: "Scrim", icon: SlidersHorizontal },
              { id: "layers", label: "Layers", icon: Layers },
            ].map((tab) => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id as typeof activeTab)}
                className={cx(
                  "flex flex-col items-center gap-1 rounded-xl p-2.5 transition-all",
                  activeTab === tab.id
                    ? "bg-gold/15 text-gold border border-gold/40"
                    : "text-faint hover:text-mute hover:bg-panel"
                )}
              >
                <tab.icon size={18} />
                <span className="font-mono text-[9px] uppercase tracking-wider">{tab.label}</span>
              </button>
            ))}
          </aside>
        )}

        {/* ---------------- LEFT SUB-PANEL ---------------- */}
        {!previewMode && (
          <aside className="w-72 shrink-0 border-r border-line bg-panel/70 p-5 overflow-y-auto">
            {activeTab === "text" && (
              <div className="space-y-5">
                <div>
                  <h3 className="font-mono text-[10px] uppercase tracking-[0.2em] text-gold">Typography</h3>
                  <p className="mt-2 text-[11px] leading-relaxed text-faint">
                    Select any text layer on the canvas to unlock the full typography, alignment,
                    spacing and effects panel on the right.
                  </p>
                </div>

                {isTextbox ? (
                  <div className="space-y-3 rounded-xl border border-gold/35 bg-gold/[0.06] p-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[9px] uppercase tracking-widest text-gold">Selected Text</span>
                      <span className="max-w-[110px] truncate font-mono text-[9px] text-faint">
                        {String(activeMeta?.name ?? "Text layer")}
                      </span>
                    </div>

                    <div>
                      <span className="mb-1.5 block font-mono text-[8.5px] uppercase tracking-widest text-faint">
                        Align inside box
                      </span>
                      <div className="grid grid-cols-4 gap-1 rounded-lg border border-line bg-coal p-1">
                        {[
                          { value: "left", icon: AlignLeft, label: "Align left" },
                          { value: "center", icon: AlignCenter, label: "Align center" },
                          { value: "right", icon: AlignRight, label: "Align right" },
                          { value: "justify", icon: AlignJustify, label: "Justify" },
                        ].map((option) => (
                          <button
                            key={option.value}
                            onClick={() => updateSelectedText("textAlign", option.value)}
                            title={option.label}
                            className={cx(
                              "flex items-center justify-center rounded p-2 transition-colors",
                              textProps.textAlign === option.value
                                ? "bg-gold/20 text-gold"
                                : "text-faint hover:text-gold"
                            )}
                          >
                            <option.icon size={14} />
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[8.5px] uppercase tracking-widest text-faint">Size</span>
                      <div className="flex flex-1 items-center rounded-lg border border-line bg-coal">
                        <button
                          onClick={() => updateSelectedText("fontSize", Math.max(6, textProps.fontSize - 1))}
                          className="px-2.5 py-1 text-mute hover:text-gold"
                        >
                          -
                        </button>
                        <span className="flex-1 text-center font-mono text-[11px] text-cream">{Math.round(textProps.fontSize)}</span>
                        <button
                          onClick={() => updateSelectedText("fontSize", Math.min(400, textProps.fontSize + 1))}
                          className="px-2.5 py-1 text-mute hover:text-gold"
                        >
                          +
                        </button>
                      </div>
                      <button
                        onClick={fitTextBoxWidth}
                        className="rounded-lg border border-line bg-coal px-2 py-1.5 font-mono text-[9px] uppercase text-mute hover:border-gold/50 hover:text-gold"
                        title="Fit the text box width to its content"
                      >
                        Fit
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="rounded-xl border border-dashed border-line bg-coal/50 p-3 text-[10.5px] leading-relaxed text-faint">
                    Tip: click a text layer on the canvas (or in Layers) to edit its copy and see all font styling options.
                  </div>
                )}

                <div>
                  <h3 className="mb-2.5 font-mono text-[10px] uppercase tracking-[0.2em] text-gold">Text Presets</h3>
                  <div className="space-y-2.5">
                    <button
                      onClick={() => addTextbox("HEADER TEXT", { fontSize: 52, fontWeight: "700", fontFamily: "'Playfair Display', serif" })}
                      className="w-full rounded-xl border border-line bg-coal p-3.5 text-left transition-all hover:border-gold/50"
                    >
                      <div className="font-serif text-[20px] font-bold text-cream">Add Headline</div>
                      <div className="font-mono text-[9px] text-faint">Playfair Display · 52px</div>
                    </button>

                    <button
                      onClick={() => addTextbox("Subheading text line", { fontSize: 30, fontWeight: "500", fontFamily: "'Inter', sans-serif" })}
                      className="w-full rounded-xl border border-line bg-coal p-3.5 text-left transition-all hover:border-gold/50"
                    >
                      <div className="font-sans text-[15px] font-medium text-cream">Add Subheading</div>
                      <div className="font-mono text-[9px] text-faint">Inter · 30px</div>
                    </button>

                    <button
                      onClick={() => addTextbox("Body paragraph text for property specifications.", { fontSize: 22, fontFamily: "'Inter', sans-serif" })}
                      className="w-full rounded-xl border border-line bg-coal p-3.5 text-left transition-all hover:border-gold/50"
                    >
                      <div className="font-sans text-[12px] text-mute">Add Body Text</div>
                      <div className="font-mono text-[9px] text-faint">Inter · 22px</div>
                    </button>

                    <div className="grid grid-cols-2 gap-2.5">
                      <button
                        onClick={() => addTextbox("A beautiful place to call home.", { fontSize: 32, fontStyle: "italic", fill: "#f4eee1", fontFamily: "'Playfair Display', serif" })}
                        className="rounded-xl border border-line bg-coal p-3 text-left transition-all hover:border-gold/50"
                      >
                        <div className="font-serif text-[15px] italic text-cream">Add Quote</div>
                        <div className="mt-0.5 font-mono text-[8.5px] text-faint">Serif italic</div>
                      </button>
                      <button
                        onClick={() => addTextbox("LUXURY LIVING", { fontSize: 16, fontWeight: "700", charSpacing: 220, fontFamily: "'Montserrat', sans-serif" })}
                        className="rounded-xl border border-line bg-coal p-3 text-left transition-all hover:border-gold/50"
                      >
                        <div className="font-sans text-[11px] font-bold tracking-[0.18em] text-cream">Kicker</div>
                        <div className="mt-0.5 font-mono text-[8.5px] text-faint">Spaced caps</div>
                      </button>
                      <button
                        onClick={() => addTextbox("₹ 4.5 Cr", { fontSize: 58, fontFamily: "'Bebas Neue', sans-serif", fill: "#d9ab5e" })}
                        className="rounded-xl border border-line bg-coal p-3 text-left transition-all hover:border-gold/50"
                      >
                        <div className="font-sans text-[16px] font-semibold text-cream">Price</div>
                        <div className="mt-0.5 font-mono text-[8.5px] text-faint">Bebas Neue</div>
                      </button>
                      <button
                        onClick={() => addTextbox("BOOK A SITE VISIT", { fontSize: 20, fontWeight: "600", charSpacing: 100, fontFamily: "'Oswald', sans-serif", fill: "#ffffff" })}
                        className="rounded-xl border border-line bg-coal p-3 text-left transition-all hover:border-gold/50"
                      >
                        <div className="font-sans text-[11px] font-semibold tracking-wide text-cream">CTA Label</div>
                        <div className="mt-0.5 font-mono text-[8.5px] text-faint">Oswald</div>
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {activeTab === "shapes" && (
              <div className="space-y-5">
                <h3 className="font-mono text-[10px] uppercase tracking-[0.2em] text-gold">Add Vector Shapes</h3>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    onClick={() => addShape("rect")}
                    className="flex flex-col items-center justify-center gap-2 rounded-xl border border-line bg-coal p-4 hover:border-gold/50"
                  >
                    <Square size={24} className="text-gold" />
                    <span className="text-[11px]">Rectangle</span>
                  </button>
                  <button
                    onClick={() => addShape("rounded")}
                    className="flex flex-col items-center justify-center gap-2 rounded-xl border border-line bg-coal p-4 hover:border-gold/50"
                  >
                    <div className="h-6 w-10 rounded-full border-2 border-gold" />
                    <span className="text-[11px]">Pill Button</span>
                  </button>
                  <button
                    onClick={() => addShape("circle")}
                    className="flex flex-col items-center justify-center gap-2 rounded-xl border border-line bg-coal p-4 hover:border-gold/50"
                  >
                    <div className="h-6 w-6 rounded-full bg-gold" />
                    <span className="text-[11px]">Circle</span>
                  </button>
                  <button
                    onClick={() => addShape("line")}
                    className="flex flex-col items-center justify-center gap-2 rounded-xl border border-line bg-coal p-4 hover:border-gold/50"
                  >
                    <div className="h-0.5 w-10 bg-gold" />
                    <span className="text-[11px]">Divider Line</span>
                  </button>
                </div>
              </div>
            )}

            {activeTab === "images" && (
              <div className="space-y-5">
                <h3 className="font-mono text-[10px] uppercase tracking-[0.2em] text-gold">Media & Assets</h3>
                <label className="flex cursor-pointer flex-col items-center justify-center gap-2.5 rounded-xl border border-dashed border-line bg-coal/60 p-6 text-center transition-all hover:border-gold/50">
                  <Upload size={22} className="text-gold" />
                  <span className="text-[12px] font-medium text-cream">Upload Custom Logo or Photo</span>
                  <span className="font-mono text-[9px] text-faint">PNG, JPG, SVG up to 10MB</span>
                  <input type="file" accept="image/*" className="hidden" onChange={handleImageUpload} />
                </label>
              </div>
            )}

            {activeTab === "brand" && (
              <div className="space-y-5">
                <h3 className="font-mono text-[10px] uppercase tracking-[0.2em] text-gold">Brand Palette</h3>
                <div className="grid grid-cols-2 gap-2.5">
                  {[
                    { label: "Primary Gold", hex: "#d9ab5e" },
                    { label: "Deep Coal", hex: "#12100c" },
                    { label: "Alabaster White", hex: "#fffdf5" },
                    { label: "Sage Accent", hex: "#a3b18a" },
                    { label: "Warm Bronze", hex: "#b08b5e" },
                  ].map((c) => (
                    <button
                      key={c.hex}
                      onClick={() => {
                        if (isTextbox) updateSelectedText("fill", c.hex);
                        else if (isShape) updateSelectedShape("fill", c.hex);
                      }}
                      className="flex items-center gap-2.5 rounded-xl border border-line bg-coal p-2.5 text-left hover:border-gold/50"
                    >
                      <span className="h-6 w-6 shrink-0 rounded-lg border border-line" style={{ background: c.hex }} />
                      <div className="min-w-0">
                        <div className="truncate text-[11px] font-medium">{c.label}</div>
                        <div className="font-mono text-[9px] text-faint">{c.hex}</div>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {activeTab === "scrim" && (
              <div className="space-y-5">
                <div>
                  <h3 className="font-mono text-[10px] uppercase tracking-[0.2em] text-gold">Image Scrim</h3>
                  <p className="mt-2 text-[11px] leading-relaxed text-faint">
                    Tune the gradient over the photo to improve text contrast. Changes update on the canvas immediately.
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  {SCRIM_PRESETS.map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => updateScrim(preset.settings, true)}
                      className="rounded-lg border border-line bg-coal px-2.5 py-2 text-[10.5px] text-mute transition-colors hover:border-gold/50 hover:text-cream"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>

                <label className="block">
                  <span className="mb-2 flex items-center justify-between text-[11px]">
                    <span className="text-cream/85">Opacity</span>
                    <span className="font-mono text-gold">{scrimSettings.opacity}%</span>
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={scrimSettings.opacity}
                    onChange={(event) => updateScrim({ ...scrimSettings, opacity: Number(event.target.value) })}
                    onPointerUp={() => updateScrim(scrimSettings, true)}
                    onKeyUp={() => updateScrim(scrimSettings, true)}
                    className="w-full accent-[var(--gold)]"
                    aria-label="Scrim opacity"
                  />
                </label>

                <label className="block">
                  <span className="mb-2 flex items-center justify-between text-[11px]">
                    <span className="text-cream/85">Height coverage</span>
                    <span className="font-mono text-gold">{scrimSettings.height}%</span>
                  </span>
                  <input
                    type="range"
                    min={10}
                    max={90}
                    value={scrimSettings.height}
                    onChange={(event) => updateScrim({ ...scrimSettings, height: Number(event.target.value) })}
                    onPointerUp={() => updateScrim(scrimSettings, true)}
                    onKeyUp={() => updateScrim(scrimSettings, true)}
                    className="w-full accent-[var(--gold)]"
                    aria-label="Scrim height coverage"
                  />
                </label>

                <label className="flex items-center justify-between rounded-lg border border-line bg-coal px-3 py-2.5">
                  <span className="text-[11px] text-cream/85">Scrim color</span>
                  <span className="flex items-center gap-2 font-mono text-[10px] text-mute">
                    {scrimSettings.color}
                    <input
                      type="color"
                      value={scrimSettings.color}
                      onChange={(event) => updateScrim({ ...scrimSettings, color: event.target.value })}
                      onBlur={() => updateScrim(scrimSettings, true)}
                      aria-label="Scrim color"
                      className="h-7 w-8 cursor-pointer rounded border border-line bg-panel"
                    />
                  </span>
                </label>
              </div>
            )}

            {activeTab === "layers" && (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="font-mono text-[10px] uppercase tracking-[0.2em] text-gold">Canvas Layers</h3>
                  <span className="font-mono text-[10px] text-faint">{layersList.length} items</span>
                </div>
                <p className="text-[11px] leading-relaxed text-faint">
                  Select a text layer to edit its content, style, or position. Changes stay inside the image.
                </p>
                <div className="space-y-1.5">
                  {layersList.map((obj, i) => {
                    const meta = (obj as unknown as { meta?: ObjectMeta }).meta;
                    const isSelected = selectedObject === obj;
                    return (
                      <div
                        key={i}
                        onClick={() => {
                          fabricCanvasRef.current?.setActiveObject(obj);
                          fabricCanvasRef.current?.renderAll();
                        }}
                        className={cx(
                          "flex items-center justify-between rounded-lg border px-3 py-2 text-[11.5px] cursor-pointer transition-all",
                          isSelected ? "border-gold bg-gold/15 text-gold" : "border-line bg-coal text-mute hover:text-cream"
                        )}
                      >
                        <span className="truncate max-w-[140px] font-medium">
                          {meta?.name ? String(meta.name) : String(obj.type || "Layer")}
                        </span>
                        <div className="flex items-center gap-1">
                          <button
                            onClick={(e) => { e.stopPropagation(); toggleVisibility(obj); }}
                            className="p-1 text-faint hover:text-gold"
                          >
                            {obj.visible !== false ? <Eye size={12} /> : <EyeOff size={12} />}
                          </button>
                          <button
                            onClick={(e) => { e.stopPropagation(); toggleLock(obj); }}
                            className="p-1 text-faint hover:text-gold"
                          >
                            {obj.lockMovementX ? <Lock size={12} /> : <LockOpen size={12} />}
                          </button>
                          <button
                            onClick={(e) => { e.stopPropagation(); deleteObject(obj); }}
                            className="p-1 text-faint hover:text-rust"
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </aside>
        )}

        {/* ---------------- CENTER CANVAS VIEWPORT ---------------- */}
        <main
          ref={containerRef}
          className="relative flex flex-1 items-center justify-center overflow-hidden bg-[#070605] p-6 select-none"
        >
          <div
            style={{
              width: `${Math.round(targetWidth * effectiveScale)}px`,
              height: `${Math.round(targetHeight * effectiveScale)}px`,
              position: "relative",
              boxShadow: "0 30px 100px rgba(0,0,0,0.85)",
              transition: "width 0.15s ease-out, height 0.15s ease-out",
            }}
            className="rounded-lg overflow-hidden border border-line/40 flex items-center justify-center bg-[#12100c]"
          >
            <canvas ref={canvasRef} />
          </div>
        </main>

        {/* ---------------- RIGHT PROPERTIES PANEL ---------------- */}
        {!previewMode && selectedObject && (
          <aside className="w-80 shrink-0 border-l border-line bg-panel/70 p-5 overflow-y-auto space-y-6">
            <div className="flex items-center justify-between border-b border-line pb-3">
              <h3 className="font-mono text-[10px] uppercase tracking-[0.2em] text-gold">
                {activeMeta?.name ? String(activeMeta.name) : "Object Properties"}
              </h3>
              <button onClick={() => deleteObject()} className="text-faint hover:text-rust" title="Delete Object">
                <Trash2 size={15} />
              </button>
            </div>

            {/* Alignment Shortcuts */}
            <div className="space-y-2">
              <span className="font-mono text-[9px] uppercase tracking-widest text-faint">Align on Canvas</span>
              <div className="grid grid-cols-3 gap-1.5">
                <button onClick={() => alignObject("left")} className="rounded-lg border border-line bg-coal py-1.5 text-[10px] text-mute hover:text-gold">Left</button>
                <button onClick={() => alignObject("center")} className="rounded-lg border border-line bg-coal py-1.5 text-[10px] text-mute hover:text-gold">Center</button>
                <button onClick={() => alignObject("right")} className="rounded-lg border border-line bg-coal py-1.5 text-[10px] text-mute hover:text-gold">Right</button>
                <button onClick={() => alignObject("top")} className="rounded-lg border border-line bg-coal py-1.5 text-[10px] text-mute hover:text-gold">Top</button>
                <button onClick={() => alignObject("middle")} className="rounded-lg border border-line bg-coal py-1.5 text-[10px] text-mute hover:text-gold">Middle</button>
                <button onClick={() => alignObject("bottom")} className="rounded-lg border border-line bg-coal py-1.5 text-[10px] text-mute hover:text-gold">Bottom</button>
              </div>
            </div>

            {/* Layer Depth */}
            <div className="space-y-2">
              <span className="font-mono text-[9px] uppercase tracking-widest text-faint">Layer Ordering</span>
              <div className="grid grid-cols-2 gap-2">
                <button onClick={bringForward} className="rounded-lg border border-line bg-coal py-1.5 text-[11px] text-mute hover:text-gold">Bring Forward</button>
                <button onClick={sendBackward} className="rounded-lg border border-line bg-coal py-1.5 text-[11px] text-mute hover:text-gold">Send Backward</button>
              </div>
            </div>

            {/* TEXT SPECIFIC CONTROLS */}
            {isTextbox && (
              <div className="space-y-5">
                {/* Content */}
                <div className="space-y-1.5">
                  <label className="font-mono text-[9px] uppercase tracking-widest text-faint">Content</label>
                  <textarea
                    value={textProps.text}
                    onChange={(e) => updateSelectedText("text", e.target.value)}
                    className="w-full rounded-lg border border-line bg-coal p-2.5 text-[12px] text-cream focus:border-gold outline-none"
                    rows={3}
                  />
                  <div className="flex items-center justify-between font-mono text-[9px] text-faint">
                    <span>{textProps.text.length} characters</span>
                    <span>{textProps.text.trim() ? textProps.text.trim().split(/\s+/).length : 0} words</span>
                  </div>
                </div>

                {/* Typeface */}
                <div className="space-y-2">
                  <span className="block font-mono text-[9px] uppercase tracking-widest text-faint">Typeface</span>
                  <select
                    value={textProps.fontFamily}
                    onChange={(e) => updateSelectedText("fontFamily", e.target.value)}
                    className="w-full rounded-lg border border-line bg-coal p-2 text-[12px] text-cream focus:border-gold outline-none"
                  >
                    {FONT_CATEGORIES.map((category) => {
                      const fonts = FONT_LIBRARY.filter((font) => font.category === category);
                      if (fonts.length === 0) return null;
                      return (
                        <optgroup key={category} label={category}>
                          {fonts.map((font) => (
                            <option key={font.name} value={font.family}>
                              {font.name}
                            </option>
                          ))}
                        </optgroup>
                      );
                    })}
                  </select>

                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <label className="font-mono text-[8.5px] uppercase tracking-widest text-faint">Weight</label>
                      <select
                        value={normalizeFontWeight(textProps.fontWeight)}
                        onChange={(e) => updateSelectedText("fontWeight", e.target.value)}
                        className="w-full rounded-lg border border-line bg-coal p-2 text-[11px] text-cream outline-none focus:border-gold"
                      >
                        {FONT_WEIGHT_OPTIONS.map((weight) => (
                          <option key={weight.value} value={weight.value}>
                            {weight.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="space-y-1">
                      <label className="font-mono text-[8.5px] uppercase tracking-widest text-faint">Size (px)</label>
                      <div className="flex items-center rounded-lg border border-line bg-coal">
                        <button
                          type="button"
                          onClick={() => updateSelectedText("fontSize", Math.max(6, textProps.fontSize - 1))}
                          className="px-2 py-2 text-mute hover:text-gold"
                          title="Decrease font size"
                        >
                          -
                        </button>
                        <input
                          type="number"
                          value={Math.round(textProps.fontSize)}
                          onChange={(e) => {
                            const next = Number(e.target.value);
                            if (Number.isFinite(next) && next >= 6) updateSelectedText("fontSize", next);
                          }}
                          className="w-full min-w-0 bg-transparent px-1 py-2 text-center text-[11px] text-cream outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => updateSelectedText("fontSize", Math.min(400, textProps.fontSize + 1))}
                          className="px-2 py-2 text-mute hover:text-gold"
                          title="Increase font size"
                        >
                          +
                        </button>
                      </div>
                    </div>
                  </div>

                  <div
                    className="rounded-lg border border-line bg-coal px-3 py-2"
                    style={{
                      fontFamily: textProps.fontFamily,
                      fontWeight: normalizeFontWeight(textProps.fontWeight),
                      fontStyle: textProps.fontStyle,
                    }}
                  >
                    <span className="mb-0.5 block font-mono text-[8px] uppercase tracking-widest text-faint" style={{ fontFamily: "inherit" }}>
                      Live preview
                    </span>
                    <span className="block truncate text-[17px] leading-tight text-cream/90">
                      {textProps.text.split("\n")[0].slice(0, 28) || "The quick brown fox"}
                    </span>
                  </div>
                </div>

                {/* Font style */}
                <div className="space-y-2">
                  <span className="block font-mono text-[9px] uppercase tracking-widest text-faint">Font Style</span>
                  <div className="grid grid-cols-5 gap-1 rounded-lg border border-line bg-coal p-1">
                    <button
                      onClick={() => updateSelectedText("fontWeight", Number(textProps.fontWeight) >= 600 ? "400" : "700")}
                      className={cx("flex items-center justify-center rounded p-2 text-faint hover:text-gold", Number(textProps.fontWeight) >= 600 && "bg-panel text-gold")}
                      title="Bold"
                    >
                      <Bold size={14} />
                    </button>
                    <button
                      onClick={() => updateSelectedText("fontStyle", textProps.fontStyle === "italic" ? "normal" : "italic")}
                      className={cx("flex items-center justify-center rounded p-2 text-faint hover:text-gold", textProps.fontStyle === "italic" && "bg-panel text-gold")}
                      title="Italic"
                    >
                      <Italic size={14} />
                    </button>
                    <button
                      onClick={() => updateSelectedText("underline", !textProps.underline)}
                      className={cx("flex items-center justify-center rounded p-2 text-faint hover:text-gold", textProps.underline && "bg-panel text-gold")}
                      title="Underline"
                    >
                      <Underline size={14} />
                    </button>
                    <button
                      onClick={() => updateSelectedText("linethrough", !textProps.linethrough)}
                      className={cx("flex items-center justify-center rounded p-2 text-faint hover:text-gold", textProps.linethrough && "bg-panel text-gold")}
                      title="Strikethrough"
                    >
                      <Strikethrough size={14} />
                    </button>
                    <button
                      onClick={() => updateSelectedText("overline", !textProps.overline)}
                      className={cx("flex items-center justify-center rounded p-2 text-faint hover:text-gold", textProps.overline && "bg-panel text-gold")}
                      title="Overline"
                    >
                      <span className="border-t border-current px-1.5 text-[10px] leading-none">O</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-4 gap-1.5">
                    {[
                      { value: "none" as TextTransform, label: "Aa", title: "Original case" },
                      { value: "uppercase" as TextTransform, label: "AA", title: "Uppercase" },
                      { value: "lowercase" as TextTransform, label: "aa", title: "Lowercase" },
                      { value: "capitalize" as TextTransform, label: "Abc", title: "Capitalize words" },
                    ].map((option) => (
                      <button
                        key={option.value}
                        onClick={() => setTextTransform(option.value)}
                        title={option.title}
                        className={cx(
                          "rounded-lg border py-1.5 font-mono text-[10px] transition-colors",
                          textProps.textTransform === option.value
                            ? "border-gold/60 bg-gold/15 text-gold"
                            : "border-line bg-coal text-mute hover:text-gold"
                        )}
                      >
                        {option.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Alignment inside the text box */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[9px] uppercase tracking-widest text-faint">Alignment in Box</span>
                    <button
                      onClick={() => updateSelectedText("direction", textProps.direction === "rtl" ? "ltr" : "rtl")}
                      className="flex items-center gap-1 rounded border border-line bg-coal px-1.5 py-1 font-mono text-[8.5px] uppercase text-mute hover:border-gold/50 hover:text-gold"
                      title="Toggle text direction"
                    >
                      <ArrowRightLeft size={11} /> {textProps.direction}
                    </button>
                  </div>

                  <div className="grid grid-cols-4 gap-1 rounded-lg border border-line bg-coal p-1">
                    {[
                      { value: "left", icon: AlignLeft, label: "Align left" },
                      { value: "center", icon: AlignCenter, label: "Align center" },
                      { value: "right", icon: AlignRight, label: "Align right" },
                      { value: "justify", icon: AlignJustify, label: "Justify both edges" },
                    ].map((option) => (
                      <button
                        key={option.value}
                        onClick={() => updateSelectedText("textAlign", option.value)}
                        className={cx(
                          "flex items-center justify-center rounded p-2 transition-colors",
                          textAlignBase(textProps.textAlign) === option.value
                            ? "bg-gold/20 text-gold"
                            : "text-faint hover:text-gold"
                        )}
                        title={option.label}
                      >
                        <option.icon size={14} />
                      </button>
                    ))}
                  </div>

                  <select
                    value={textProps.textAlign}
                    onChange={(e) => updateSelectedText("textAlign", e.target.value)}
                    className="w-full rounded-lg border border-line bg-coal p-2 text-[11px] text-cream outline-none focus:border-gold"
                  >
                    {TEXT_ALIGN_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>

                  <p className="text-[10px] leading-relaxed text-faint">
                    Alignment applies inside the text box width. Resize the box on canvas or use
                    &ldquo;Fit&rdquo; below to control wrapping.
                  </p>
                </div>

                {/* Spacing */}
                <div className="space-y-3">
                  <span className="block font-mono text-[9px] uppercase tracking-widest text-faint">Spacing</span>

                  <label className="block">
                    <span className="mb-1.5 flex items-center justify-between text-[11px]">
                      <span className="text-cream/85">Line height</span>
                      <span className="font-mono text-[10px] text-gold">{textProps.lineHeight.toFixed(2)}</span>
                    </span>
                    <input
                      type="range"
                      min={0.8}
                      max={3}
                      step={0.05}
                      value={textProps.lineHeight}
                      onChange={(e) => updateSelectedText("lineHeight", Number(e.target.value), false)}
                      onPointerUp={() => pushHistory()}
                      onKeyUp={() => pushHistory()}
                      className="w-full accent-[var(--gold)]"
                      aria-label="Line height"
                    />
                  </label>

                  <label className="block">
                    <span className="mb-1.5 flex items-center justify-between text-[11px]">
                      <span className="text-cream/85">Letter spacing</span>
                      <span className="font-mono text-[10px] text-gold">{Math.round(textProps.charSpacing)}</span>
                    </span>
                    <input
                      type="range"
                      min={-200}
                      max={800}
                      step={10}
                      value={textProps.charSpacing}
                      onChange={(e) => updateSelectedText("charSpacing", Number(e.target.value), false)}
                      onPointerUp={() => pushHistory()}
                      onKeyUp={() => pushHistory()}
                      className="w-full accent-[var(--gold)]"
                      aria-label="Letter spacing"
                    />
                  </label>
                </div>

                {/* Text box */}
                <div className="space-y-2">
                  <span className="block font-mono text-[9px] uppercase tracking-widest text-faint">Text Box</span>
                  <div className="grid grid-cols-[1fr_auto_auto] gap-1.5">
                    <input
                      type="number"
                      min={20}
                      value={textProps.width}
                      onChange={(e) => {
                        const next = Number(e.target.value);
                        if (Number.isFinite(next) && next >= 20) updateSelectedText("width", next);
                      }}
                      className="w-full rounded-lg border border-line bg-coal px-2 py-2 text-[11px] text-cream outline-none focus:border-gold"
                      aria-label="Text box width"
                    />
                    <button
                      onClick={fitTextBoxWidth}
                      className="rounded-lg border border-line bg-coal px-2.5 py-2 font-mono text-[9px] uppercase text-mute hover:border-gold/50 hover:text-gold"
                      title="Fit box width to text"
                    >
                      Fit
                    </button>
                    <button
                      onClick={() => updateSelectedText("splitByGrapheme", !textProps.splitByGrapheme)}
                      className={cx(
                        "rounded-lg border px-2.5 py-2 font-mono text-[9px] uppercase transition-colors",
                        textProps.splitByGrapheme
                          ? "border-gold/60 bg-gold/15 text-gold"
                          : "border-line bg-coal text-mute hover:text-gold"
                      )}
                      title="Wrap long words character by character"
                    >
                      Wrap
                    </button>
                  </div>

                  <label className="block">
                    <span className="mb-1.5 flex items-center justify-between text-[11px]">
                      <span className="text-cream/85">Text opacity</span>
                      <span className="font-mono text-[10px] text-gold">{Math.round(textProps.opacity * 100)}%</span>
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={textProps.opacity}
                      onChange={(e) => updateSelectedText("opacity", Number(e.target.value), false)}
                      onPointerUp={() => pushHistory()}
                      onKeyUp={() => pushHistory()}
                      className="w-full accent-[var(--gold)]"
                      aria-label="Text opacity"
                    />
                  </label>
                </div>

                {/* Color & effects */}
                <div className="space-y-3">
                  <span className="block font-mono text-[9px] uppercase tracking-widest text-faint">Color &amp; Effects</span>

                  <div className="flex items-center justify-between rounded-lg border border-line bg-coal px-2.5 py-2">
                    <span className="text-[11px] text-cream/85">Text color</span>
                    <span className="flex items-center gap-2">
                      <input
                        type="color"
                        value={toHexColor(textProps.fill, "#ffffff")}
                        onChange={(e) => updateSelectedText("fill", e.target.value)}
                        className="h-7 w-8 cursor-pointer rounded border border-line bg-panel"
                        aria-label="Text color"
                      />
                      <span className="w-14 truncate font-mono text-[9.5px] text-mute">{formatColorValue(textProps.fill)}</span>
                    </span>
                  </div>

                  <div className="flex items-center justify-between rounded-lg border border-line bg-coal px-2.5 py-2">
                    <span className="flex items-center gap-1.5 text-[11px] text-cream/85">
                      <PaintBucket size={12} className="text-faint" /> Highlight
                    </span>
                    <span className="flex items-center gap-1.5">
                      <input
                        type="color"
                        value={toHexColor(textProps.textBackgroundColor, "#000000")}
                        onChange={(e) => updateSelectedText("textBackgroundColor", e.target.value)}
                        className="h-7 w-8 cursor-pointer rounded border border-line bg-panel"
                        aria-label="Highlight color"
                      />
                      <button
                        onClick={() => updateSelectedText("textBackgroundColor", "")}
                        className="rounded px-1.5 py-1 font-mono text-[8.5px] uppercase text-faint hover:text-gold"
                        title="Remove highlight"
                      >
                        Clear
                      </button>
                    </span>
                  </div>

                  <div className="space-y-2 rounded-lg border border-line bg-coal px-2.5 py-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] text-cream/85">Outline</span>
                      <span className="flex items-center gap-1.5">
                        <input
                          type="color"
                          value={toHexColor(textProps.stroke, "#000000")}
                          onChange={(e) => updateSelectedText("stroke", e.target.value)}
                          className="h-7 w-8 cursor-pointer rounded border border-line bg-panel"
                          aria-label="Outline color"
                        />
                        <span className="w-8 text-right font-mono text-[9.5px] text-gold">{textProps.strokeWidth}</span>
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={20}
                      step={0.5}
                      value={textProps.strokeWidth}
                      onChange={(e) => updateSelectedText("strokeWidth", Number(e.target.value), false)}
                      onPointerUp={() => pushHistory()}
                      onKeyUp={() => pushHistory()}
                      className="w-full accent-[var(--gold)]"
                      aria-label="Outline width"
                    />
                  </div>

                  <div className="space-y-2 rounded-lg border border-line bg-coal px-2.5 py-2">
                    <div className="flex items-center justify-between">
                      <button
                        onClick={() => updateTextShadow({ shadowEnabled: !textProps.shadowEnabled })}
                        className={cx(
                          "flex items-center gap-1.5 text-[11px]",
                          textProps.shadowEnabled ? "text-gold" : "text-cream/85"
                        )}
                      >
                        <Sparkles size={12} /> Drop shadow
                      </button>
                      <button
                        onClick={() => updateTextShadow({ shadowEnabled: !textProps.shadowEnabled })}
                        className={cx(
                          "relative h-4 w-7 rounded-full transition-colors",
                          textProps.shadowEnabled ? "bg-gold/70" : "bg-line"
                        )}
                        aria-label="Toggle drop shadow"
                      >
                        <span
                          className={cx(
                            "absolute top-0.5 h-3 w-3 rounded-full bg-cream transition-all",
                            textProps.shadowEnabled ? "left-3.5" : "left-0.5"
                          )}
                        />
                      </button>
                    </div>

                    {textProps.shadowEnabled && (
                      <div className="space-y-2 pt-1">
                        <div className="flex items-center justify-between">
                          <span className="font-mono text-[8.5px] uppercase tracking-widest text-faint">Shadow color</span>
                          <input
                            type="color"
                            value={toHexColor(textProps.shadowColor, "#000000")}
                            onChange={(e) => updateTextShadow({ shadowColor: e.target.value })}
                            className="h-7 w-8 cursor-pointer rounded border border-line bg-panel"
                            aria-label="Shadow color"
                          />
                        </div>
                        <label className="block">
                          <span className="mb-1 flex items-center justify-between text-[10.5px] text-cream/80">
                            <span>Blur</span>
                            <span className="font-mono text-[9.5px] text-gold">{Math.round(textProps.shadowBlur)}</span>
                          </span>
                          <input
                            type="range"
                            min={0}
                            max={40}
                            step={1}
                            value={textProps.shadowBlur}
                            onChange={(e) => updateTextShadow({ shadowBlur: Number(e.target.value) }, false)}
                            onPointerUp={() => pushHistory()}
                            onKeyUp={() => pushHistory()}
                            className="w-full accent-[var(--gold)]"
                            aria-label="Shadow blur"
                          />
                        </label>
                        <div className="grid grid-cols-2 gap-2">
                          <label className="block">
                            <span className="mb-1 flex items-center justify-between text-[10.5px] text-cream/80">
                              <span>Offset X</span>
                              <span className="font-mono text-[9.5px] text-gold">{Math.round(textProps.shadowOffsetX)}</span>
                            </span>
                            <input
                              type="range"
                              min={-40}
                              max={40}
                              step={1}
                              value={textProps.shadowOffsetX}
                              onChange={(e) => updateTextShadow({ shadowOffsetX: Number(e.target.value) }, false)}
                              onPointerUp={() => pushHistory()}
                              onKeyUp={() => pushHistory()}
                              className="w-full accent-[var(--gold)]"
                              aria-label="Shadow horizontal offset"
                            />
                          </label>
                          <label className="block">
                            <span className="mb-1 flex items-center justify-between text-[10.5px] text-cream/80">
                              <span>Offset Y</span>
                              <span className="font-mono text-[9.5px] text-gold">{Math.round(textProps.shadowOffsetY)}</span>
                            </span>
                            <input
                              type="range"
                              min={-40}
                              max={40}
                              step={1}
                              value={textProps.shadowOffsetY}
                              onChange={(e) => updateTextShadow({ shadowOffsetY: Number(e.target.value) }, false)}
                              onPointerUp={() => pushHistory()}
                              onKeyUp={() => pushHistory()}
                              className="w-full accent-[var(--gold)]"
                              aria-label="Shadow vertical offset"
                            />
                          </label>
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* Bulk actions */}
                <div className="space-y-2">
                  <span className="block font-mono text-[9px] uppercase tracking-widest text-faint">Text Actions</span>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      onClick={() => void duplicateSelected()}
                      className="flex items-center justify-center gap-1.5 rounded-lg border border-line bg-coal py-2 text-[10.5px] text-mute hover:border-gold/50 hover:text-gold"
                    >
                      <Copy size={12} /> Duplicate
                    </button>
                    <button
                      onClick={applyTextStyleToAll}
                      className="flex items-center justify-center gap-1.5 rounded-lg border border-line bg-coal py-2 text-[10.5px] text-mute hover:border-gold/50 hover:text-gold"
                      title="Copy this font style to every text layer"
                    >
                      <MoveHorizontal size={12} /> Style to all
                    </button>
                    <button
                      onClick={resetTextFormatting}
                      className="col-span-2 flex items-center justify-center gap-1.5 rounded-lg border border-line bg-coal py-2 text-[10.5px] text-mute hover:border-rust/50 hover:text-rust"
                    >
                      <Eraser size={12} /> Reset text formatting
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* SHAPE SPECIFIC CONTROLS */}
            {isShape && (
              <div className="space-y-4">
                <div className="space-y-1.5">
                  <label className="font-mono text-[9px] uppercase tracking-widest text-faint">Fill Color</label>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={toHexColor(shapeProps.fill, "#d9ab5e")}
                      onChange={(e) => updateSelectedShape("fill", e.target.value)}
                      className="h-8 w-8 cursor-pointer rounded border-none bg-transparent"
                    />
                    <span className="font-mono text-[11px] text-mute">{formatColorValue(shapeProps.fill)}</span>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="font-mono text-[9px] uppercase tracking-widest text-faint">Opacity</label>
                  <input
                    type="range"
                    min="0"
                    max="1"
                    step="0.05"
                    value={shapeProps.opacity}
                    onChange={(e) => updateSelectedShape("opacity", Number(e.target.value))}
                    className="w-full"
                  />
                </div>
              </div>
            )}
          </aside>
        )}
      </div>
    </div>
  );
}
