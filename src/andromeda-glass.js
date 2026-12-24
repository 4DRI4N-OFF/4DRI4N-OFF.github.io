/*!
 * Andromeda Glass v0.3.0
 * Liquid Glass for any web stack. Zero dependencies.
 *
 * The material model follows Apple's WWDC25 Liquid Glass principles:
 * a convex squircle bezel that refracts its backdrop toward the centre,
 * spectral dispersion at the rim, adaptive tinting, content-tinted
 * specular rim light, Regular and Clear variants, and a fluid response
 * to interaction.
 */
const VERSION = "0.3.0";
const SVG_NS = "http://www.w3.org/2000/svg";
const isBrowser =
  typeof window !== "undefined" && typeof document !== "undefined";

const OPTION_KEYS = [
  "material",
  "shape",
  "radius",
  "bezel",
  "refraction",
  "blur",
  "fallbackBlur",
  "specular",
  "saturation",
  "tint",
  "backdrop",
  "scheme",
  "content",
  "interactive",
  "prefer",
  "elevated",
];

const kebab = (key) => key.replace(/[A-Z]/g, (m) => "-" + m.toLowerCase());
const ATTR_NAMES = OPTION_KEYS.map((key) => "data-ag-" + kebab(key));

const DEFAULTS = {
  material: "regular",
  shape: "auto",
  radius: null,
  bezel: null,
  refraction: 1,
  blur: null,
  fallbackBlur: null,
  specular: null,
  saturation: 1.6,
  tint: null,
  backdrop: null,
  scheme: "auto",
  content: "auto",
  interactive: "auto",
  prefer: "auto",
  elevated: true,
};

/* ------------------------------------------------------------------ */
/* Small utilities                                                     */
/* ------------------------------------------------------------------ */

const clamp = (v, min, max) => (v < min ? min : v > max ? max : v);
const lerp = (a, b, t) => a + (b - a) * t;
const smoothstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

function parseNumeric(value, base = 1, fallback = null) {
  if (value == null) return fallback;
  if (typeof value === "number") return Number.isFinite(value) ? value : fallback;
  const str = String(value).trim();
  if (!str) return fallback;
  const n = parseFloat(str);
  if (!Number.isFinite(n)) return fallback;
  if (str.endsWith("%")) return (n / 100) * base;
  if (str.endsWith("rem")) return n * 16;
  if (str.endsWith("em")) return n * 16;
  return n;
}

function parseBoolish(value, fallback) {
  if (value == null) return fallback;
  const v = String(value).trim().toLowerCase();
  if (v === "" || v === "true" || v === "1" || v === "yes" || v === "on")
    return true;
  if (v === "false" || v === "0" || v === "no" || v === "off") return false;
  if (v === "auto") return "auto";
  return fallback;
}

function splitTopLevel(input) {
  const out = [];
  let depth = 0;
  let quote = null;
  let start = 0;
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (quote) {
      if (ch === quote && input[i - 1] !== "\\") quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (ch === "(") depth++;
    else if (ch === ")") depth = Math.max(0, depth - 1);
    else if (ch === "," && depth === 0) {
      out.push(input.slice(start, i).trim());
      start = i + 1;
    }
  }
  out.push(input.slice(start).trim());
  return out.filter(Boolean);
}

/* ------------------------------------------------------------------ */
/* Colour                                                              */
/* ------------------------------------------------------------------ */

let colorProbe = null;

function getColorProbe() {
  if (!isBrowser) return null;
  if (!colorProbe) {
    const canvas = document.createElement("canvas");
    canvas.width = 1;
    canvas.height = 1;
    colorProbe = canvas.getContext("2d", { willReadFrequently: true });
  }
  return colorProbe;
}

function parseColor(value) {
  if (value == null || value === "" || value === "none" || value === "transparent")
    return null;
  if (!isBrowser) return null;
  const str = String(value).trim();
  if (typeof CSS !== "undefined" && CSS.supports && !CSS.supports("color", str))
    return null;
  const ctx = getColorProbe();
  if (!ctx) return null;
  ctx.clearRect(0, 0, 1, 1);
  ctx.fillStyle = "#010203";
  ctx.fillStyle = str;
  ctx.fillRect(0, 0, 1, 1);
  const d = ctx.getImageData(0, 0, 1, 1).data;
  if (d[0] === 1 && d[1] === 2 && d[2] === 3) {
    // The colour was invalid (or literally #010203, which is harmless).
    if (str.toLowerCase() !== "#010203") return null;
  }
  return { r: d[0], g: d[1], b: d[2], a: d[3] / 255 };
}

const rgba = (c, alpha = c.a) =>
  `rgba(${Math.round(c.r)}, ${Math.round(c.g)}, ${Math.round(c.b)}, ${clamp(
    alpha,
    0,
    1,
  ).toFixed(3)})`;

function mixColor(a, b, t) {
  return {
    r: lerp(a.r, b.r, t),
    g: lerp(a.g, b.g, t),
    b: lerp(a.b, b.b, t),
    a: lerp(a.a, b.a, t),
  };
}

function relativeLuminance(c) {
  const channel = (v) => {
    const s = v / 255;
    return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return (
    0.2126 * channel(c.r) +
    0.7152 * channel(c.g) +
    0.0722 * channel(c.b)
  );
}

function averageLuminance(data) {
  let r = 0;
  let g = 0;
  let b = 0;
  let n = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 16) continue;
    r += data[i];
    g += data[i + 1];
    b += data[i + 2];
    n++;
  }
  if (!n) return null;
  return relativeLuminance({ r: r / n, g: g / n, b: b / n });
}

/* ------------------------------------------------------------------ */
/* Environment and capability detection                                */
/* ------------------------------------------------------------------ */

const mq =
  isBrowser && window.matchMedia
    ? {
        reduceTransparency: window.matchMedia(
          "(prefers-reduced-transparency: reduce)",
        ),
        contrastMore: window.matchMedia("(prefers-contrast: more)"),
        reducedMotion: window.matchMedia("(prefers-reduced-motion: reduce)"),
        colorScheme: window.matchMedia("(prefers-color-scheme: dark)"),
      }
    : null;

let envFlags = null;

function getEnv() {
  if (!isBrowser) {
    return {
      live: false,
      blur: false,
      reduceTransparency: false,
      contrastMore: false,
      reduceMotion: false,
      dpr: 1,
    };
  }
  if (!envFlags) {
    const ua = navigator.userAgent || "";
    const isIOS =
      /iPad|iPhone|iPod/.test(ua) ||
      (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    const isFirefox = /Firefox|FxiOS/i.test(ua);
    const isChromium =
      /Chrome|Chromium|Edg|OPR|Brave/i.test(ua) && !isFirefox && !isIOS;
    const supportsCss =
      typeof CSS !== "undefined" && typeof CSS.supports === "function";
    const supportsUrl =
      supportsCss &&
      (CSS.supports("backdrop-filter", "url(#ag)") ||
        CSS.supports("-webkit-backdrop-filter", "url(#ag)"));
    const supportsBlur =
      supportsCss &&
      (CSS.supports("backdrop-filter", "blur(1px)") ||
        CSS.supports("-webkit-backdrop-filter", "blur(1px)"));
    envFlags = {
      live: isChromium && supportsUrl,
      blur: supportsBlur,
      isChromium,
      isIOS,
      isFirefox,
      reduceTransparency: false,
      contrastMore: false,
      reduceMotion: false,
      dpr: window.devicePixelRatio || 1,
    };
  }
  envFlags.reduceTransparency = mq ? mq.reduceTransparency.matches : false;
  envFlags.contrastMore = mq ? mq.contrastMore.matches : false;
  envFlags.reduceMotion = mq ? mq.reducedMotion.matches : false;
  envFlags.dpr = window.devicePixelRatio || 1;
  return envFlags;
}

/* ------------------------------------------------------------------ */
/* Global styles, SVG filter registry                                  */
/* ------------------------------------------------------------------ */

let stylesInjected = false;

const GLOBAL_CSS = `
    :where(andromeda-glass:not([hidden])) {
      display: inline-block;
      vertical-align: middle;
    }
    :where(
      [data-andromeda-glass][data-ag-mode="source"],
      andromeda-glass[data-ag-mode="source"],
      [data-andromeda-glass][data-ag-css-layer],
      andromeda-glass[data-ag-css-layer]
    ) {
      position: relative;
    }
    :where(
      span[data-andromeda-glass]:not([hidden]),
      a[data-andromeda-glass]:not([hidden]),
      label[data-andromeda-glass]:not([hidden]),
      small[data-andromeda-glass]:not([hidden]),
      strong[data-andromeda-glass]:not([hidden]),
      em[data-andromeda-glass]:not([hidden]),
      b[data-andromeda-glass]:not([hidden]),
      i[data-andromeda-glass]:not([hidden]),
      code[data-andromeda-glass]:not([hidden]),
      time[data-andromeda-glass]:not([hidden]),
      mark[data-andromeda-glass]:not([hidden]),
      abbr[data-andromeda-glass]:not([hidden]),
      cite[data-andromeda-glass]:not([hidden]),
      kbd[data-andromeda-glass]:not([hidden]),
      q[data-andromeda-glass]:not([hidden]),
      s[data-andromeda-glass]:not([hidden]),
      samp[data-andromeda-glass]:not([hidden]),
      sub[data-andromeda-glass]:not([hidden]),
      sup[data-andromeda-glass]:not([hidden]),
      var[data-andromeda-glass]:not([hidden]),
      u[data-andromeda-glass]:not([hidden]),
      ins[data-andromeda-glass]:not([hidden]),
      del[data-andromeda-glass]:not([hidden])
    ) {
      display: inline-block;
    }
  `;

function ensureGlobalStyles() {
  if (!isBrowser || stylesInjected) return;
  stylesInjected = true;

  // Constructed stylesheets are preferred: they are not affected by a strict
  // style-src policy and work throughout the document.
  try {
    if (
      typeof CSSStyleSheet !== "undefined" &&
      "replaceSync" in CSSStyleSheet.prototype &&
      "adoptedStyleSheets" in document
    ) {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(GLOBAL_CSS);
      document.adoptedStyleSheets = [
        ...document.adoptedStyleSheets,
        sheet,
      ];
      return;
    }
  } catch {
    // Fall through to a normal style element.
  }

  const style = document.createElement("style");
  style.setAttribute("data-andromeda-style", "");
  style.textContent = GLOBAL_CSS;
  (document.head || document.documentElement).appendChild(style);
}

let filterSeq = 0;
let filterHost = null;

function getFilterDefs() {
  if (!isBrowser) return null;
  if (filterHost) return filterHost;
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  svg.setAttribute("data-andromeda-glass-filters", "");
  svg.style.position = "absolute";
  svg.style.width = "0px";
  svg.style.height = "0px";
  svg.style.overflow = "hidden";
  svg.style.pointerEvents = "none";
  const defs = document.createElementNS(SVG_NS, "defs");
  svg.appendChild(defs);
  (document.body || document.documentElement).appendChild(svg);
  filterHost = defs;
  return defs;
}

function createSvgFilter(
  mapUrl,
  width,
  height,
  scale,
  blur,
  saturation,
  brightness,
) {
  const defs = getFilterDefs();
  if (!defs) return null;
  const id = `ag-filter-${++filterSeq}`;
  const filter = document.createElementNS(SVG_NS, "filter");
  filter.setAttribute("id", id);
  filter.setAttribute("color-interpolation-filters", "sRGB");

  const blurNode = document.createElementNS(SVG_NS, "feGaussianBlur");
  blurNode.setAttribute("in", "SourceGraphic");
  blurNode.setAttribute("stdDeviation", String(Math.max(blur || 0, 0)));
  blurNode.setAttribute("result", "ag-blurred");

  const image = document.createElementNS(SVG_NS, "feImage");
  image.setAttribute("href", mapUrl);
  image.setAttribute("x", "0");
  image.setAttribute("y", "0");
  image.setAttribute("width", String(width));
  image.setAttribute("height", String(height));
  image.setAttribute("preserveAspectRatio", "none");
  image.setAttribute("result", "ag-map");

  const displacement = document.createElementNS(SVG_NS, "feDisplacementMap");
  displacement.setAttribute("in", "ag-blurred");
  displacement.setAttribute("in2", "ag-map");
  displacement.setAttribute("scale", String(scale));
  displacement.setAttribute("xChannelSelector", "R");
  displacement.setAttribute("yChannelSelector", "G");
  displacement.setAttribute("result", "ag-refracted");

  const saturate = document.createElementNS(SVG_NS, "feColorMatrix");
  saturate.setAttribute("in", "ag-refracted");
  saturate.setAttribute("type", "saturate");
  saturate.setAttribute("values", String(saturation));
  saturate.setAttribute("result", "ag-saturated");

  const transfer = document.createElementNS(SVG_NS, "feComponentTransfer");
  transfer.setAttribute("in", "ag-saturated");
  for (const channel of ["R", "G", "B"]) {
    const fn = document.createElementNS(SVG_NS, "feFunc" + channel);
    fn.setAttribute("type", "linear");
    fn.setAttribute("slope", String(brightness));
    fn.setAttribute("intercept", "0");
    transfer.appendChild(fn);
  }

  filter.appendChild(blurNode);
  filter.appendChild(image);
  filter.appendChild(displacement);
  filter.appendChild(saturate);
  filter.appendChild(transfer);
  defs.appendChild(filter);
  return {
    id,
    filter,
    displacement,
    blurNode,
    saturate,
    transfer,
    mapUrl,
    blur,
    saturation,
    brightness,
  };
}

/* ------------------------------------------------------------------ */
/* Material optics: squircle surface, displacement and specular maps    */
/* ------------------------------------------------------------------ */

const SURFACE_SQUIRCLE = (x) =>
  Math.pow(clamp(1 - Math.pow(1 - x, 4), 0, 1), 0.25);

const PROFILE_SAMPLES = 192;

function calculateProfile(thickness, bezel) {
  const eta = 1 / 1.5;
  const values = new Float32Array(PROFILE_SAMPLES);
  let max = 0;

  for (let i = 0; i < PROFILE_SAMPLES; i++) {
    const x = i / PROFILE_SAMPLES;
    const y = SURFACE_SQUIRCLE(x);
    const dx = x < 1 ? 0.0001 : -0.0001;
    const y2 = SURFACE_SQUIRCLE(clamp(x + dx, 0, 1));
    const derivative = (y2 - y) / dx;
    const magnitude = Math.hypot(derivative, 1);
    const nx = -derivative / magnitude;
    const ny = -1 / magnitude;

    // Snell–Descartes, incident ray perpendicular to the background plane.
    const dot = ny;
    const k = 1 - eta * eta * (1 - dot * dot);
    if (k < 0) {
      values[i] = 0;
      continue;
    }
    const kSqrt = Math.sqrt(k);
    const rx = -(eta * dot + kSqrt) * nx;
    const ry = eta - (eta * dot + kSqrt) * ny;
    const remainingHeight = y * bezel + thickness;
    const distance = ry !== 0 ? rx * (remainingHeight / ry) : 0;
    const magnitude2 = Math.abs(distance);
    if (magnitude2 > max) max = magnitude2;
    values[i] = magnitude2;
  }

  if (max > 0) {
    for (let i = 0; i < PROFILE_SAMPLES; i++) values[i] /= max;
  }
  return values;
}

function sampleProfile(values, t) {
  const p = clamp(t, 0, 1) * (PROFILE_SAMPLES - 1);
  const i = Math.floor(p);
  const f = p - i;
  const a = values[i] ?? 0;
  const b = values[i + 1] ?? a;
  return a + (b - a) * f;
}

function roundedRectSDF(px, py, w, h, r) {
  const qx = Math.abs(px - w / 2) - (w / 2 - r);
  const qy = Math.abs(py - h / 2) - (h / 2 - r);
  const ax = Math.max(qx, 0);
  const ay = Math.max(qy, 0);
  return Math.hypot(ax, ay) + Math.min(Math.max(qx, qy), 0) - r;
}

const mapCache = new Map();
const MAP_CACHE_LIMIT = 64;

function getMapScale(w, h, dpr) {
  const maxSide = Math.max(w, h, 1);
  const base = Math.min(Math.max(dpr || 1, 1), 1.5);
  const cap = 900 / maxSide;
  return clamp(Math.min(base, cap), 0.4, 1.5);
}

function generateMaps(geom, specStrength, env) {
  const qw = Math.max(1, Math.round(geom.w * 2) / 2);
  const qh = Math.max(1, Math.round(geom.h * 2) / 2);
  const radius = clamp(geom.radius, 0, Math.min(qw, qh) / 2);
  const bezel = clamp(geom.bezel, 0, Math.min(radius, Math.min(qw, qh) / 2));
  const mapScale = getMapScale(qw, qh, env.dpr);
  const cacheKey = [
    qw,
    qh,
    radius.toFixed(2),
    bezel.toFixed(2),
    geom.thickness.toFixed(1),
    mapScale.toFixed(3),
    specStrength.toFixed(2),
  ].join("|");

  const cached = mapCache.get(cacheKey);
  if (cached) {
    mapCache.delete(cacheKey);
    mapCache.set(cacheKey, cached);
    return cached;
  }

  const mw = Math.max(2, Math.round(qw * mapScale));
  const mh = Math.max(2, Math.round(qh * mapScale));

  const dispCanvas = document.createElement("canvas");
  dispCanvas.width = mw;
  dispCanvas.height = mh;
  const dispCtx = dispCanvas.getContext("2d");
  const dispImage = dispCtx.createImageData(mw, mh);
  const disp32 = new Uint32Array(dispImage.data.buffer);
  disp32.fill(0xff008080); // opaque neutral displacement

  const specCanvas = document.createElement("canvas");
  specCanvas.width = mw;
  specCanvas.height = mh;
  const specCtx = specCanvas.getContext("2d");
  const specImage = specCtx.createImageData(mw, mh);
  // Transparent by default; the buffer is already zeroed.

  const profile = calculateProfile(geom.thickness, bezel);
  const hasDisplacement = geom.peak > 0.05 && bezel > 0.25 && radius > 0.5;
  const hasSpecular = specStrength > 0.01 && bezel > 0.25;

  const lightAngle = Math.PI / 3;
  const lightX = Math.cos(lightAngle);
  const lightY = Math.sin(lightAngle);
  // The specular band scales with the lens so small pills and large cards
  // keep the same rim-light proportions.
  const specBand = clamp(Math.min(qw, qh) * 0.07, 1.6, 10); // CSS px of rim light

  if (hasDisplacement || hasSpecular) {
    const e = 0.75;
    for (let y1 = 0; y1 < mh; y1++) {
      const py = (y1 + 0.5) / mapScale;
      for (let x1 = 0; x1 < mw; x1++) {
        const px = (x1 + 0.5) / mapScale;
        const sdf = roundedRectSDF(px, py, qw, qh, radius);
        if (sdf > 0) continue; // outside the rounded shape
        const inset = -sdf;
        if (inset > bezel) continue;

        // Outward normal is the SDF gradient; invert it for the inward
        // direction in which the convex lens samples.
        const gx =
          roundedRectSDF(px + e, py, qw, qh, radius) -
          roundedRectSDF(px - e, py, qw, qh, radius);
        const gy =
          roundedRectSDF(px, py + e, qw, qh, radius) -
          roundedRectSDF(px, py - e, qw, qh, radius);
        const glen = Math.hypot(gx, gy) || 1;
        const inwardX = -gx / glen;
        const inwardY = -gy / glen;
        const idx = (y1 * mw + x1) * 4;

        if (hasDisplacement) {
          const t = bezel > 0 ? inset / bezel : 0;
          const m = sampleProfile(profile, t);
          dispImage.data[idx] = clamp(
            Math.round(127.5 + inwardX * m * 127),
            0,
            255,
          );
          dispImage.data[idx + 1] = clamp(
            Math.round(127.5 + inwardY * m * 127),
            0,
            255,
          );
          dispImage.data[idx + 2] = 128;
          dispImage.data[idx + 3] = 255;
        }

        if (hasSpecular && inset <= specBand) {
          const rim = Math.pow(clamp(1 - inset / specBand, 0, 1), 1.65);
          if (rim > 0.002) {
            const outwardX = -inwardX;
            const outwardY = -inwardY;
            // y is inverted here so that the light vector points down-right
            // in screen space, matching the reference rim-light model.
            const cos = outwardX;
            const sin = -outwardY;
            const dot = cos * lightX + sin * lightY;
            if (dot >= 0) {
              const lit = smoothstep(0.04, 0.82, dot);
              const alpha = clamp(
                (lit + 0.06) * rim * specStrength,
                0,
                1,
              );
              if (alpha > 0.002) {
                specImage.data[idx] = 255;
                specImage.data[idx + 1] = 255;
                specImage.data[idx + 2] = 255;
                specImage.data[idx + 3] = Math.round(alpha * 255);
              }
            } else {
              const shade = smoothstep(0.04, 0.82, -dot);
              const alpha = clamp(shade * rim * specStrength * 0.55, 0, 1);
              if (alpha > 0.002) {
                specImage.data[idx] = 0;
                specImage.data[idx + 1] = 0;
                specImage.data[idx + 2] = 0;
                specImage.data[idx + 3] = Math.round(alpha * 255);
              }
            }
          }
        }
      }
    }
  }

  dispCtx.putImageData(dispImage, 0, 0);
  specCtx.putImageData(specImage, 0, 0);

  const entry = {
    qw,
    qh,
    radius,
    bezel,
    mapScale,
    mw,
    mh,
    dispCanvas,
    dispUrl: dispCanvas.toDataURL("image/png"),
    specUrl:
      hasSpecular && specStrength > 0.01
        ? specCanvas.toDataURL("image/png")
        : null,
    specCanvas,
  };
  mapCache.set(cacheKey, entry);
  if (mapCache.size > MAP_CACHE_LIMIT) {
    const first = mapCache.keys().next().value;
    mapCache.delete(first);
  }
  return entry;
}

/* ------------------------------------------------------------------ */
/* Style ownership                                                     */
/* ------------------------------------------------------------------ */

class StyleBook {
  constructor(el) {
    this.el = el;
    this.saved = new Map();
  }

  set(prop, value) {
    if (!this.saved.has(prop)) {
      this.saved.set(prop, {
        value: this.el.style.getPropertyValue(prop),
        priority: this.el.style.getPropertyPriority(prop),
      });
    }
    this.el.style.setProperty(prop, String(value));
  }

  unset(prop) {
    if (!this.saved.has(prop)) return;
    const prev = this.saved.get(prop);
    if (prev.value) this.el.style.setProperty(prop, prev.value, prev.priority);
    else this.el.style.removeProperty(prop);
    this.saved.delete(prop);
  }

  reset(prop) {
    if (!this.saved.has(prop)) return;
    const prev = this.saved.get(prop);
    if (prev.value) this.el.style.setProperty(prop, prev.value, prev.priority);
    else this.el.style.removeProperty(prop);
  }

  restore() {
    for (const prop of Array.from(this.saved.keys())) this.unset(prop);
  }
}

/* ------------------------------------------------------------------ */
/* Backdrop source loading and mapping                                 */
/* ------------------------------------------------------------------ */

const imagePromises = new Map();
const resolvedImages = new Map();

function loadImage(url) {
  if (resolvedImages.has(url)) return Promise.resolve(resolvedImages.get(url));
  if (imagePromises.has(url)) return imagePromises.get(url);
  const p = new Promise((resolve, reject) => {
    const img = new Image();
    if (img.decoding) img.decoding = "async";
    let cross = false;
    const isInlineUrl = url.startsWith("data:") || url.startsWith("blob:");
    if (!isInlineUrl) {
      try {
        cross = new URL(url, location.href).origin !== location.origin;
      } catch {
        cross = false;
      }
    }
    if (cross) img.crossOrigin = "anonymous";
    img.onload = () => {
      if (img.naturalWidth > 0) resolve(img);
      else reject(new Error("Image has no intrinsic size"));
    };
    img.onerror = () => reject(new Error("Image failed to load"));
    img.src = url;
  });
  imagePromises.set(url, p);
  p.catch(() => imagePromises.delete(url));
  return p;
}

function firstBackgroundUrl(value, allowData = false) {
  if (!value || value === "none") return null;
  const match = /url\((['"]?)(.*?)\1\)/i.exec(value);
  if (!match) return null;
  const url = match[2].trim();
  if (!url) return null;
  if (!allowData && url.startsWith("data:")) return null;
  return url;
}

function backgroundSizePart(style) {
  const raw = style.backgroundSize || "auto";
  return splitTopLevel(raw)[0] || "auto";
}

function backgroundPositionPart(style, axis) {
  const longhand =
    axis === "x" ? style.backgroundPositionX : style.backgroundPositionY;
  if (longhand) return splitTopLevel(longhand)[0] || "50%";
  const first = splitTopLevel(style.backgroundPosition || "50% 50%")[0] || "";
  const tokens = first.trim().split(/\s+/).filter(Boolean);
  if (!tokens.length) return "50%";
  if (axis === "x") return tokens[0];
  return tokens[1] || "50%";
}

function objectPositionPart(style, axis) {
  const raw = style.objectPosition || "50% 50%";
  const parts = raw.trim().split(/\s+/);
  return axis === "x" ? parts[0] : parts[1] || "50%";
}

function parsePositionOffset(part, freeSpace) {
  const p = String(part || "50%").trim().toLowerCase();
  if (p === "center") return freeSpace * 0.5;
  if (p === "left" || p === "top") return 0;
  if (p === "right" || p === "bottom") return freeSpace;
  if (p.endsWith("%")) {
    const n = parseFloat(p);
    return Number.isFinite(n) ? freeSpace * (n / 100) : freeSpace * 0.5;
  }
  const n = parseFloat(p);
  return Number.isFinite(n) ? n : 0;
}

function contentBoxFromFit(
  fit,
  boxW,
  boxH,
  natW,
  natH,
  posXPart,
  posYPart,
) {
  let cw = natW;
  let ch = natH;
  const f = (fit || "fill").toLowerCase();
  if (f === "fill") {
    cw = boxW;
    ch = boxH;
  } else if (f === "cover") {
    const s = Math.max(boxW / natW, boxH / natH);
    cw = natW * s;
    ch = natH * s;
  } else if (f === "contain") {
    const s = Math.min(boxW / natW, boxH / natH);
    cw = natW * s;
    ch = natH * s;
  } else if (f === "none") {
    cw = natW;
    ch = natH;
  } else if (f === "scale-down") {
    const s = Math.min(1, boxW / natW, boxH / natH);
    cw = natW * s;
    ch = natH * s;
  }
  const ox = parsePositionOffset(posXPart, boxW - cw);
  const oy = parsePositionOffset(posYPart, boxH - ch);
  return { cw, ch, ox, oy };
}

function parseSizeToken(token, base) {
  const p = String(token || "auto").trim().toLowerCase();
  if (p === "auto") return null;
  if (p.endsWith("%")) {
    const n = parseFloat(p);
    return Number.isFinite(n) ? (n / 100) * base : null;
  }
  const n = parseFloat(p);
  return Number.isFinite(n) ? n : null;
}

function backgroundContentBox(style, boxW, boxH, natW, natH) {
  const size = backgroundSizePart(style).toLowerCase();
  let cw;
  let ch;

  if (size === "cover") {
    const s = Math.max(boxW / natW, boxH / natH);
    cw = natW * s;
    ch = natH * s;
  } else if (size === "contain") {
    const s = Math.min(boxW / natW, boxH / natH);
    cw = natW * s;
    ch = natH * s;
  } else {
    const tokens = size.split(/\s+/).filter(Boolean);
    const a = parseSizeToken(tokens[0], boxW);
    const b = parseSizeToken(tokens[1] || "auto", boxH);
    if (a != null && b != null) {
      cw = a;
      ch = b;
    } else if (a != null) {
      cw = a;
      ch = (a * natH) / natW;
    } else if (b != null) {
      ch = b;
      cw = (b * natW) / natH;
    } else {
      cw = natW;
      ch = natH;
    }
  }

  const px = parsePositionOffset(
    backgroundPositionPart(style, "x"),
    boxW - cw,
  );
  const py = parsePositionOffset(
    backgroundPositionPart(style, "y"),
    boxH - ch,
  );
  return { cw, ch, ox: px, oy: py };
}

/**
 * Maps the glass element's viewport rectangle to a crop of the source image.
 * Returns pixel coordinates in the source image plus normalized UVs.
 */
function computeSourceCrop(sourceInfo, glassRect) {
  if (!sourceInfo || !sourceInfo.drawable || !sourceInfo.imgW || !sourceInfo.imgH)
    return null;
  const { imgW, imgH } = sourceInfo;
  const rect = glassRect;
  if (rect.width <= 0 || rect.height <= 0) return null;

  let contentLeft;
  let contentTop;
  let contentW;
  let contentH;
  let clipLeft;
  let clipTop;
  let clipRight;
  let clipBottom;

  if (sourceInfo.kind === "background") {
    const sourceEl = sourceInfo.sourceEl;
    const style = getComputedStyle(sourceEl);
    const attachment = splitTopLevel(style.backgroundAttachment || "scroll")[0];
    const sourceRect =
      attachment === "fixed"
        ? { left: 0, top: 0, width: innerWidth, height: innerHeight }
        : sourceEl.getBoundingClientRect();

    const box = backgroundContentBox(
      style,
      sourceRect.width,
      sourceRect.height,
      imgW,
      imgH,
    );
    contentW = box.cw;
    contentH = box.ch;
    contentLeft = sourceRect.left + box.ox;
    contentTop = sourceRect.top + box.oy;
    clipLeft = sourceRect.left;
    clipTop = sourceRect.top;
    clipRight = sourceRect.right;
    clipBottom = sourceRect.bottom;
  } else {
    const sourceEl = sourceInfo.sourceEl;
    const sourceRect = sourceEl.getBoundingClientRect();
    const style = getComputedStyle(sourceEl);
    const fit = style.objectFit || "fill";
    const box = contentBoxFromFit(
      fit,
      sourceRect.width,
      sourceRect.height,
      imgW,
      imgH,
      objectPositionPart(style, "x"),
      objectPositionPart(style, "y"),
    );
    contentW = box.cw;
    contentH = box.ch;
    contentLeft = sourceRect.left + box.ox;
    contentTop = sourceRect.top + box.oy;
    clipLeft = sourceRect.left;
    clipTop = sourceRect.top;
    clipRight = sourceRect.right;
    clipBottom = sourceRect.bottom;
  }

  if (contentW <= 0 || contentH <= 0) return null;

  // Only the part of the source that is actually visible can be sampled.
  const visibleLeft = Math.max(contentLeft, clipLeft);
  const visibleTop = Math.max(contentTop, clipTop);
  const visibleRight = Math.min(contentLeft + contentW, clipRight);
  const visibleBottom = Math.min(contentTop + contentH, clipBottom);

  const interLeft = Math.max(rect.left, visibleLeft);
  const interTop = Math.max(rect.top, visibleTop);
  const interRight = Math.min(rect.right, visibleRight);
  const interBottom = Math.min(rect.bottom, visibleBottom);
  if (interRight <= interLeft || interBottom <= interTop) return null;

  const sxPerPx = imgW / contentW;
  const syPerPx = imgH / contentH;
  const sx = (rect.left - contentLeft) * sxPerPx;
  const sy = (rect.top - contentTop) * syPerPx;
  const sw = rect.width * sxPerPx;
  const sh = rect.height * syPerPx;
  if (!Number.isFinite(sx) || !Number.isFinite(sy) || sw <= 0 || sh <= 0)
    return null;

  return {
    sx,
    sy,
    sw,
    sh,
    u0: sx / imgW,
    v0: sy / imgH,
    u1: (sx + sw) / imgW,
    v1: (sy + sh) / imgH,
    visible: true,
  };
}

let ambientCanvas = null;

function sampleDrawableLuminance(drawable, imgW, imgH, sx, sy, sw, sh) {
  if (!isBrowser) return null;
  try {
    const cx = Math.max(0, Math.min(imgW, sx));
    const cy = Math.max(0, Math.min(imgH, sy));
    const cw = Math.max(1, Math.min(imgW - cx, sw));
    const ch = Math.max(1, Math.min(imgH - cy, sh));
    if (!ambientCanvas) {
      ambientCanvas = document.createElement("canvas");
      ambientCanvas.width = 4;
      ambientCanvas.height = 4;
    }
    const ctx = ambientCanvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return null;
    ctx.clearRect(0, 0, 4, 4);
    ctx.drawImage(drawable, cx, cy, cw, ch, 0, 0, 4, 4);
    const data = ctx.getImageData(0, 0, 4, 4).data;
    return averageLuminance(data);
  } catch {
    return null;
  }
}

/* ------------------------------------------------------------------ */
/* WebGL source-refraction renderer (works in Safari, Firefox, Chromium) */
/* ------------------------------------------------------------------ */

const VERT_SRC = `
attribute vec2 aPos;
varying vec2 vUv;
void main() {
  vUv = vec2(aPos.x * 0.5 + 0.5, 0.5 - aPos.y * 0.5);
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

// Chromatic dispersion of the lens, as a fraction of the refracted offset.
const SPECTRAL_DISPERSION = 0.08;

const FRAG_SRC = `
precision highp float;
precision highp sampler2D;
varying vec2 vUv;

uniform sampler2D uSource;
uniform sampler2D uMap;
uniform sampler2D uSpec;
uniform vec4 uCrop;        // u0, v0, u1, v1 in source UV
uniform vec2 uPeak;        // peak displacement / element size (UV)
uniform vec2 uBlurUv;      // blur radius in source UV
uniform float uDispersion; // spectral dispersion, 0 disables it
uniform float uSpecStrength;
uniform vec4 uTint;        // material tint (alpha = opacity)
uniform float uDim;        // neutral dimming under the tint

vec3 src(vec2 uv) {
  return texture2D(uSource, clamp(uv, 0.0, 1.0)).rgb;
}

vec3 blurAt(vec2 uv) {
  vec2 b = uBlurUv;
  if (b.x > 0.000001 || b.y > 0.000001) {
    vec3 col  = src(uv) * 0.2500;
    col += src(uv + vec2(b.x, 0.0)) * 0.1250;
    col += src(uv - vec2(b.x, 0.0)) * 0.1250;
    col += src(uv + vec2(0.0, b.y)) * 0.1250;
    col += src(uv - vec2(0.0, b.y)) * 0.1250;
    col += src(uv + b) * 0.0625;
    col += src(uv - b) * 0.0625;
    col += src(uv + vec2(b.x, -b.y)) * 0.0625;
    col += src(uv + vec2(-b.x, b.y)) * 0.0625;
    return col;
  }
  return src(uv);
}

void main() {
  vec2 m = texture2D(uMap, vUv).rg;
  vec2 disp = (m - 0.5) * 2.0;
  vec2 cropSize = uCrop.zw - uCrop.xy;
  vec2 refr = disp * uPeak;
  vec2 uv = uCrop.xy + (vUv + refr) * cropSize;

  // Chromatic dispersion: red and blue sample slightly apart along the
  // refraction direction. It grows toward the rim, where the lens bends the
  // light the most, and fades out across the flat centre.
  float mag = length(disp);
  float fringe = smoothstep(0.02, 0.30, mag) * uDispersion * 3.0;
  vec2 split = refr * (uDispersion * 0.5 + fringe * 0.35) * cropSize;

  vec3 col = blurAt(uv);
  if (split.x * split.x + split.y * split.y > 0.00000001) {
    col.r = blurAt(uv + split).r;
    col.b = blurAt(uv - split).b;
  }

  // Base tint and Clear dimming live inside the lens, under the rim light.
  col *= 1.0 - uDim;
  col = mix(col, uTint.rgb, uTint.a);

  // Content-tinted specular light: highlights brighten the refracted colour
  // instead of painting white, and the opposite rim darkens for depth.
  vec4 spec = texture2D(uSpec, vUv);
  float highlight = spec.r * spec.a * uSpecStrength;
  float shade = (1.0 - spec.r) * spec.a * uSpecStrength;
  vec3 glare = clamp(col * 1.65 + vec3(0.085), 0.0, 1.0);
  col = mix(col, glare, clamp(highlight * 0.62, 0.0, 1.0));
  col *= 1.0 - clamp(shade * 0.50, 0.0, 1.0);

  gl_FragColor = vec4(col, 1.0);
}
`;

function compileShader(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(shader);
    gl.deleteShader(shader);
    throw new Error("Andromeda Glass shader: " + log);
  }
  return shader;
}

function createProgram(gl) {
  const vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
  const program = gl.createProgram();
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(program);
    gl.deleteProgram(program);
    throw new Error("Andromeda Glass program: " + log);
  }
  return program;
}

/* ------------------------------------------------------------------ */
/* Presence: materialize / dematerialize optics                        */
/* ------------------------------------------------------------------ */

const MATERIALIZE_MS = 460;
const DEMATERIALIZE_MS = 320;

const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);
const easeInOutCubic = (t) =>
  t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

function themeOuterShadow(theme, presence) {
  const p = clamp(presence, 0, 1);
  if (p <= 0.0005) return "none";
  if (!theme.elevated) {
    return `0 1px 2px rgba(0, 0, 0, ${(0.1 * p).toFixed(3)})`;
  }
  const alpha = (theme.dark ? 0.3 : 0.2) * p;
  return `0 ${theme.lift.toFixed(1)}px ${theme.outerBlur.toFixed(1)}px rgba(0, 0, 0, ${alpha.toFixed(3)}), 0 2px 6px rgba(0, 0, 0, ${(0.12 * p).toFixed(3)})`;
}

function themeInnerShadow(theme, presence) {
  const p = clamp(presence, 0, 1);
  if (p <= 0.0005) return "none";
  const dark = theme.dark;
  const contrastMore = theme.contrastMore;
  const rimColor = contrastMore && !dark ? "0, 0, 0" : "255, 255, 255";
  const topRim = (contrastMore ? 0.95 : dark ? 0.38 : 0.8) * p;
  const bottomRim = (contrastMore ? 0.35 : 0.1) * p;
  const hairline = (contrastMore ? 0.9 : 0.09) * p;
  const softLight = (dark ? 0.035 : 0.055) * p;
  const softDark = (theme.clear ? 0.16 : 0.1) * p;
  return [
    `inset 0 1px 0 rgba(${rimColor}, ${topRim.toFixed(3)})`,
    `inset 0 -1px 0 rgba(${rimColor}, ${bottomRim.toFixed(3)})`,
    `inset 0 0 0 ${contrastMore ? "1.5px" : "1px"} rgba(${rimColor}, ${hairline.toFixed(3)})`,
    `inset 0 14px 22px rgba(255, 255, 255, ${softLight.toFixed(3)})`,
    `inset 0 -14px 24px rgba(0, 0, 0, ${softDark.toFixed(3)})`,
  ].join(", ");
}

// Background layers at a given presence. The tint, blur, refraction and rim
// light all scale together, so no optical layer is left at full strength while
// the rest is flattening.
function themeLayers(theme, presence, includeSpec, includeDim) {
  const p = clamp(presence, 0, 1);
  const layers = [];
  const sizes = [];
  const positions = [];
  const repeats = [];
  if (p > 0.0005) {
    const add = (layer, size, position) => {
      layers.push(layer);
      sizes.push(size);
      positions.push(position);
      repeats.push("no-repeat");
    };
    add(
      `radial-gradient(150px circle at var(--ag-px, 30%) var(--ag-py, 0%), rgb(255 255 255 / var(--ag-glow-alpha, ${theme.glowBase * p})) 0%, rgb(255 255 255 / 0) 68%)`,
      "auto",
      "0 0",
    );
    if (includeSpec && theme.specUrl && !theme.contrastMore) {
      add(`url("${theme.specUrl}")`, "100% 100%", "center");
    }
    add(
      `linear-gradient(180deg, rgba(255, 255, 255, ${theme.sheenTop * p}) 0%, rgb(255 255 255 / 0) 38%, rgba(0, 0, 0, ${theme.sheenBottom * p}) 100%)`,
      "auto",
      "0 0",
    );
    if (includeDim && theme.dim > 0.0005) {
      const d = theme.dim * p;
      add(
        `linear-gradient(0deg, rgba(0, 0, 0, ${d}), rgba(0, 0, 0, ${d}))`,
        "auto",
        "0 0",
      );
    }
  }
  return { layers, sizes, positions, repeats };
}

/* ------------------------------------------------------------------ */
/* Instance                                                            */
/* ------------------------------------------------------------------ */

const instances = new Set();
const byElement = new WeakMap();
const pendingDestroy = new Map();

class GlassInstance {
  constructor(el, options = {}) {
    this.el = el;
    this.custom = !!options.custom;
    this.manual = options.manual ? { ...options.manual } : {};
    this.styles = new StyleBook(el);
    this.connected = false;
    this.destroyed = false;

    this.resizeObserver = null;
    this.intersectionObserver = null;
    this.abort = null;
    this.visible = true;

    this.refreshTimer = 0;
    this.resizeRefreshTimer = 0;
    this.pointerRaf = 0;
    this.pendingPointerEvent = null;
    this.pressed = false;
    this.hovering = false;
    this.pressedPointerId = null;
    this.pointerResetTimer = 0;
    this.pressAnim = null;
    this.presence = 1;
    this.presenceAnim = null;

    this.geom = null;
    this.map = null;
    this.theme = null;
    this.mode = null;
    this.scheme = "dark";
    this.env = getEnv();

    this.filterEntry = null;

    this.wrapper = null;
    this.canvas = null;
    this.overlay = null;
    this.cssOverlay = null;
    this.gl = null;
    this.program = null;
    this.vertexBuffer = null;
    this.aPos = -1;
    this.uSource = null;
    this.uMap = null;
    this.uSpec = null;
    this.uCrop = null;
    this.uPeak = null;
    this.uBlurUv = null;
    this.uDispersion = null;
    this.uSpecStrength = null;
    this.uTint = null;
    this.uDim = null;
    this.glSourceTex = null;
    this.glMapTex = null;
    this.glSpecTex = null;
    this.glSourceDrawable = null;
    this.glMapCanvas = null;
    this.glSpecCanvas = null;
    this.glFailed = false;
    this.canvasWidth = 0;
    this.canvasHeight = 0;
    this.dynamicRaf = 0;
    this.lastDynamicFrame = 0;
    this.lastCrop = null;

    this.sourceKey = null;
    this.sourcePendingUrl = null;
    this.sourceFailedUrl = null;
    this.sourcePendingMedia = null;
    this.sourceInfo = null;
    this.sourceInfoKey = null;

    this.lastObsW = -1;
    this.lastObsH = -1;

    this._onPointerMove = this._onPointerMove.bind(this);
    this._onPointerDown = this._onPointerDown.bind(this);
    this._onPointerUp = this._onPointerUp.bind(this);
    this._onPointerEnter = this._onPointerEnter.bind(this);
    this._onPointerLeave = this._onPointerLeave.bind(this);
    this._onWindowScroll = this._onWindowScroll.bind(this);
    this._onWindowResize = this._onWindowResize.bind(this);
  }

  /* ----------------------------- lifecycle ------------------------- */

  connect() {
    if (this.destroyed || !isBrowser) return;
    ensureGlobalStyles();
    this.env = getEnv();
    if (pendingDestroy.has(this.el)) {
      clearTimeout(pendingDestroy.get(this.el));
      pendingDestroy.delete(this.el);
    }
    if (this.connected) {
      this.refresh(true);
      return;
    }
    this.connected = true;
    instances.add(this);
    byElement.set(this.el, this);

    this.abort = new AbortController();
    const signal = this.abort.signal;

    this.el.addEventListener("pointerenter", this._onPointerEnter, {
      signal,
      passive: true,
    });
    this.el.addEventListener("pointermove", this._onPointerMove, {
      signal,
      passive: true,
    });
    this.el.addEventListener("pointerleave", this._onPointerLeave, {
      signal,
      passive: true,
    });
    this.el.addEventListener("pointerdown", this._onPointerDown, {
      signal,
      passive: true,
    });
    this.el.addEventListener("pointerup", this._onPointerUp, {
      signal,
      passive: true,
    });
    this.el.addEventListener("pointercancel", this._onPointerUp, {
      signal,
      passive: true,
    });

    if (typeof ResizeObserver !== "undefined") {
      this.resizeObserver = new ResizeObserver((entries) => {
        const entry = entries[entries.length - 1];
        if (!entry) return;
        let w;
        let h;
        const box = entry.borderBoxSize && entry.borderBoxSize[0];
        if (box) {
          w = box.inlineSize;
          h = box.blockSize;
        } else {
          const cs = getComputedStyle(this.el);
          const padX =
            (parseFloat(cs.paddingLeft) || 0) +
            (parseFloat(cs.paddingRight) || 0);
          const padY =
            (parseFloat(cs.paddingTop) || 0) +
            (parseFloat(cs.paddingBottom) || 0);
          const borderX =
            (parseFloat(cs.borderLeftWidth) || 0) +
            (parseFloat(cs.borderRightWidth) || 0);
          const borderY =
            (parseFloat(cs.borderTopWidth) || 0) +
            (parseFloat(cs.borderBottomWidth) || 0);
          w = entry.contentRect.width + padX + borderX;
          h = entry.contentRect.height + padY + borderY;
        }
        if (!Number.isFinite(w) || !Number.isFinite(h)) return;
        if (Math.abs(w - this.lastObsW) < 0.25 && Math.abs(h - this.lastObsH) < 0.25)
          return;
        this.lastObsW = w;
        this.lastObsH = h;
        this.scheduleRefresh(70);
      });
      try {
        this.resizeObserver.observe(this.el, { box: "border-box" });
      } catch {
        this.resizeObserver.observe(this.el);
      }
    }

    if (typeof IntersectionObserver !== "undefined") {
      this.intersectionObserver = new IntersectionObserver(
        (entries) => {
          const entry = entries[entries.length - 1];
          if (!entry) return;
          this.visible = entry.isIntersecting;
          if (this.visible) {
            this.updateSource();
            this.startDynamicLoop();
          } else {
            this.stopDynamicLoop();
          }
        },
        { rootMargin: "120px" },
      );
      this.intersectionObserver.observe(this.el);
    }

    // A default light position. Real pointer coordinates replace these.
    this.styles.set("--ag-px", "30%");
    this.styles.set("--ag-py", "0%");
    this.styles.set("--ag-glow-alpha", "0.06");

    this.refresh(true);
  }

  disconnect() {
    if (this.abort) {
      this.abort.abort();
      this.abort = null;
    }
    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
      this.resizeObserver = null;
    }
    if (this.intersectionObserver) {
      this.intersectionObserver.disconnect();
      this.intersectionObserver = null;
    }
    clearTimeout(this.refreshTimer);
    clearTimeout(this.resizeRefreshTimer);
    clearTimeout(this.pointerResetTimer);
    if (this.pointerRaf) cancelAnimationFrame(this.pointerRaf);
    this.pointerRaf = 0;
    this.stopDynamicLoop();
    if (this.pressAnim) {
      this.pressAnim.cancel();
      this.pressAnim = null;
    }
    this._stopPresenceAnim(true);
    this.removeCssOverlay();
    this.connected = false;
    instances.delete(this);
  }

  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    this.disconnect();
    this.removeFilter();
    this.deactivateSource();
    this.removeCssOverlay();
    this.styles.restore();
    this.el.removeAttribute("data-ag-mode");
    this.el.removeAttribute("data-ag-render");
    if (this.custom && this.el._instance === this) this.el._instance = null;
    byElement.delete(this.el);
  }

  /* ----------------------------- options --------------------------- */

  readOptions() {
    const opts = { ...DEFAULTS };
    const attrGlass = this.el.getAttribute("data-andromeda-glass");
    if (attrGlass != null) {
      const v = attrGlass.trim().toLowerCase();
      if (v === "clear" || v === "regular") opts.material = v;
      else if (v === "true" || v === "" || v === "auto") opts.material = "regular";
    }

    const read = (name) => {
      if (this.custom) {
        const direct = this.el.getAttribute(name);
        if (direct != null) return direct;
        if (kebab(name) !== name) {
          const directKebab = this.el.getAttribute(kebab(name));
          if (directKebab != null) return directKebab;
        }
      }
      return this.el.getAttribute("data-ag-" + kebab(name));
    };

    const mat = read("material");
    if (mat != null) {
      const m = mat.trim().toLowerCase();
      if (m === "regular" || m === "clear") opts.material = m;
    }
    const shape = read("shape");
    if (shape != null) {
      const s = shape.trim().toLowerCase();
      if (["auto", "rounded", "pill", "circle"].includes(s)) opts.shape = s;
    }
    const scheme = read("scheme");
    if (scheme != null) {
      const s = scheme.trim().toLowerCase();
      if (["auto", "light", "dark"].includes(s)) opts.scheme = s;
    }
    const content = read("content");
    if (content != null) {
      const s = content.trim().toLowerCase();
      if (["auto", "light", "dark"].includes(s)) opts.content = s;
    }
    const prefer = read("prefer");
    if (prefer != null) {
      const s = prefer.trim().toLowerCase();
      if (["auto", "live", "source", "blur"].includes(s)) opts.prefer = s;
    }
    const radius = read("radius");
    if (radius != null) opts.radius = parseNumeric(radius, 1, null);
    const bezel = read("bezel");
    if (bezel != null) opts.bezel = parseNumeric(bezel, 1, null);
    const refraction = read("refraction");
    if (refraction != null) opts.refraction = parseNumeric(refraction, 1, 1);
    const blur = read("blur");
    if (blur != null) opts.blur = parseNumeric(blur, 1, null);
    const fallbackBlur = read("fallbackBlur");
    if (fallbackBlur != null)
      opts.fallbackBlur = parseNumeric(fallbackBlur, 1, null);
    const specular = read("specular");
    if (specular != null) opts.specular = parseNumeric(specular, 1, null);
    const saturation = read("saturation");
    if (saturation != null) opts.saturation = parseNumeric(saturation, 1, null);
    const tint = read("tint");
    if (tint != null) opts.tint = tint.trim() || null;
    const backdrop = read("backdrop");
    if (backdrop != null) opts.backdrop = backdrop.trim() || null;

    const interactive = read("interactive");
    if (interactive != null) {
      const v = interactive.trim().toLowerCase();
      if (v === "auto") opts.interactive = "auto";
      else if (["", "true", "1", "yes", "on"].includes(v))
        opts.interactive = true;
      else if (["false", "0", "no", "off"].includes(v))
        opts.interactive = false;
    }
    const elevated = read("elevated");
    if (elevated != null) {
      const v = elevated.trim().toLowerCase();
      opts.elevated = !["false", "0", "no", "off"].includes(v);
    }

    Object.assign(opts, this.manual);

    const toNumber = (value, fallback) => {
      if (value == null || value === "") return fallback;
      const num = Number(value);
      return Number.isFinite(num) ? num : fallback;
    };
    const normalizeLength = (value) => {
      if (value == null) return null;
      const raw = String(value).trim();
      if (!raw) return null;
      // Preserve a percentage so resolveRadius can resolve it against the
      // element's smallest side instead of against a neutral base.
      if (raw.endsWith("%")) return raw;
      return parseNumeric(raw, 1, null);
    };

    opts.material = opts.material === "clear" ? "clear" : "regular";
    opts.refraction = clamp(toNumber(opts.refraction, 1), 0, 2.5);
    opts.saturation = clamp(toNumber(opts.saturation, 1.6), 0.2, 4);
    if (opts.specular != null)
      opts.specular = clamp(toNumber(opts.specular, 0), 0, 2);
    if (opts.blur != null)
      opts.blur = clamp(toNumber(opts.blur, 0), 0, 40);
    if (opts.fallbackBlur != null)
      opts.fallbackBlur = clamp(toNumber(opts.fallbackBlur, 0), 0, 60);
    if (opts.radius != null) opts.radius = normalizeLength(opts.radius);
    if (opts.bezel != null) opts.bezel = normalizeLength(opts.bezel);
    return opts;
  }

  set(options = {}) {
    this.manual = { ...this.manual, ...options };
    this.refresh(true);
    return this;
  }

  clearOverrides() {
    this.manual = {};
    this.refresh(true);
    return this;
  }

  refresh(immediate = false) {
    if (this.destroyed || !this.connected) return;
    clearTimeout(this.refreshTimer);
    if (immediate) {
      this._refreshNow();
    } else {
      this.refreshTimer = setTimeout(() => {
        this.refreshTimer = 0;
        this._refreshNow();
      }, 40);
    }
  }

  scheduleRefresh(delay = 60) {
    if (this.destroyed || !this.connected) return;
    clearTimeout(this.refreshTimer);
    this.refreshTimer = setTimeout(() => {
      this.refreshTimer = 0;
      this._refreshNow();
    }, delay);
  }

  /* --------------------- materialize / dematerialize ----------------- */

  materialize(options = {}) {
    return this._animatePresence(1, options, MATERIALIZE_MS);
  }

  dematerialize(options = {}) {
    return this._animatePresence(0, options, DEMATERIALIZE_MS);
  }

  _animatePresence(target, options, defaultDuration) {
    const goal = target ? 1 : 0;
    const opts = options && typeof options === "object" ? options : {};
    const rawDuration = Number(opts.duration);
    const duration = Number.isFinite(rawDuration)
      ? clamp(rawDuration, 0, 10000)
      : defaultDuration;
    const rawDelay = Number(opts.delay);
    const delay = Number.isFinite(rawDelay) ? clamp(rawDelay, 0, 10000) : 0;

    this._stopPresenceAnim(false);
    if (this.destroyed) return Promise.resolve(this);
    this.env = getEnv();

    const applyTarget = () => {
      this.presence = goal;
      this._applyPresence();
    };

    // Static fallback: nothing moves when the user asks for less motion.
    if (!this.connected || this.env.reduceMotion) {
      applyTarget();
      return Promise.resolve(this);
    }
    if (Math.abs(this.presence - goal) < 0.0005) {
      applyTarget();
      return Promise.resolve(this);
    }
    if (duration <= 0 && delay <= 0) {
      applyTarget();
      return Promise.resolve(this);
    }

    return new Promise((resolve) => {
      const from = clamp(this.presence, 0, 1);
      const startedAt = performance.now() + delay;
      const easing = goal === 1 ? easeOutCubic : easeInOutCubic;
      const anim = { raf: 0, resolve, goal };
      this.presenceAnim = anim;

      const finish = () => {
        if (this.presenceAnim !== anim) return;
        this.presenceAnim = null;
        this.presence = goal;
        this._applyPresence();
        resolve(this);
      };

      const step = (now) => {
        if (this.presenceAnim !== anim) return;
        if (this.destroyed || !this.connected) {
          finish();
          return;
        }
        if (getEnv().reduceMotion) {
          finish();
          return;
        }
        if (now < startedAt) {
          anim.raf = requestAnimationFrame(step);
          return;
        }
        const t =
          duration > 0 ? clamp((now - startedAt) / duration, 0, 1) : 1;
        const eased = easing(t);
        this.presence = from + (goal - from) * eased;
        this._applyPresence();
        if (t >= 1) {
          finish();
        } else {
          anim.raf = requestAnimationFrame(step);
        }
      };
      anim.raf = requestAnimationFrame(step);
    });
  }

  _stopPresenceAnim(complete = false) {
    const anim = this.presenceAnim;
    if (!anim) return;
    this.presenceAnim = null;
    if (anim.raf) cancelAnimationFrame(anim.raf);
    if (complete) {
      this.presence = anim.goal;
      if (!this.destroyed) this._applyPresence();
    }
    if (anim.resolve) anim.resolve(this);
  }

  _applyPresence() {
    if (this.destroyed) return;
    this.setBaseGlow();
    if (!this.theme || !this.geom) return;
    const mode = this.mode;
    if (mode === "source") {
      this.styles.set("box-shadow", themeOuterShadow(this.theme, this.presence));
      this.setOverlayTheme(this.theme);
      this.updateSource();
    } else if (mode === "live" || mode === "blur") {
      this.applyCssPresence();
    }
  }

  /* ----------------------------- geometry -------------------------- */

  measure() {
    const rect = this.el.getBoundingClientRect();
    let w = rect.width;
    let h = rect.height;
    // getBoundingClientRect is affected by transforms; ResizeObserver values
    // are more stable during press animations. Prefer offset sizes when close.
    const ow = this.el.offsetWidth;
    const oh = this.el.offsetHeight;
    if (ow > 0 && oh > 0) {
      const scaleX = rect.width / ow;
      const scaleY = rect.height / oh;
      if (Math.abs(scaleX - 1) > 0.002 || Math.abs(scaleY - 1) > 0.002) {
        w = ow;
        h = oh;
      }
    }
    return { x: rect.left, y: rect.top, width: w, height: h };
  }

  resolveRadius(opts, w, h) {
    const minSide = Math.min(w, h);
    if (opts.shape === "pill" || opts.shape === "circle")
      return minSide / 2;
    if (opts.radius != null) {
      return clamp(parseNumeric(opts.radius, minSide, 0), 0, minSide / 2);
    }
    const style = getComputedStyle(this.el);
    const raw = style.borderTopLeftRadius || "0px";
    const first = String(raw).split(" ")[0];
    const computed = parseNumeric(first, minSide, 0);
    if (computed > 0.5) return clamp(computed, 0, minSide / 2);
    return Math.min(minSide * 0.24, minSide / 2);
  }

  computeGeometry(opts, w, h) {
    const minSide = Math.min(w, h);
    const radius = this.resolveRadius(opts, w, h);
    let bezel;
    if (opts.bezel != null) {
      bezel = parseNumeric(opts.bezel, minSide, 0);
    } else {
      bezel = radius > 0 ? Math.max(6, radius * 0.55) : 0;
    }
    bezel = clamp(bezel, 0, Math.min(radius, minSide / 2));
    const thickness = Math.max(
      48,
      Math.min(240, Math.max(bezel * 4, minSide * 0.7)),
    );
    const materialBoost = opts.material === "clear" ? 1.12 : 1;
    let peak =
      Math.min(bezel * 1.05, minSide * 0.26, 64) *
      opts.refraction *
      materialBoost;
    if (bezel <= 0.25 || radius <= 0.5 || peak <= 0.05) peak = 0;
    return {
      w,
      h,
      minSide,
      radius,
      bezel,
      thickness,
      peak,
      material: opts.material,
      shape: opts.shape,
    };
  }

  /* ----------------------------- ambient --------------------------- */

  resolveBackdropElement(selector) {
    if (selector) {
      if (selector.nodeType === 1) return selector;
      let el = null;
      try {
        el = document.querySelector(selector);
      } catch {
        el = null;
      }
      return el;
    }
    // No explicit source: look for a CSS background image on an ancestor.
    let node = this.el.parentElement;
    while (node && node !== document.documentElement) {
      const style = getComputedStyle(node);
      const isGlass =
        node.matches &&
        node.matches("[data-andromeda-glass], andromeda-glass");
      // Data URLs are allowed on ordinary ancestors (a scene painted with an
      // inline image) but skipped on a glass ancestor, whose own background
      // images are generated specular maps.
      const url = firstBackgroundUrl(style.backgroundImage, !isGlass);
      if (url) return node;
      node = node.parentElement;
    }
    return null;
  }

  prepareSource(opts) {
    const selector = opts.backdrop || "";
    const key =
      selector && selector.nodeType === 1
        ? `el:${elementKey(selector)}`
        : selector
          ? `sel:${selector}`
          : "auto";
    if (this.sourceKey !== key) {
      this.sourceKey = key;
      this.sourcePendingUrl = null;
      this.sourceFailedUrl = null;
      this.sourcePendingMedia = null;
      this.sourceInfo = null;
      this.sourceInfoKey = null;
    }

    const sourceEl = this.resolveBackdropElement(selector);
    if (!sourceEl) return null;

    const tag = sourceEl.tagName;
    if (tag === "IMG" || tag === "VIDEO" || tag === "CANVAS") {
      let w = 0;
      let h = 0;
      let ready = true;
      if (tag === "IMG") {
        w = sourceEl.naturalWidth || 0;
        h = sourceEl.naturalHeight || 0;
        ready = sourceEl.complete && w > 0 && h > 0;
        if (!ready && this.sourcePendingMedia !== sourceEl) {
          this.sourcePendingMedia = sourceEl;
          const retry = () => {
            this.sourcePendingMedia = null;
            this.refresh(true);
          };
          sourceEl.addEventListener("load", retry, { once: true });
          sourceEl.addEventListener("error", retry, { once: true });
        }
      } else if (tag === "VIDEO") {
        w = sourceEl.videoWidth || 0;
        h = sourceEl.videoHeight || 0;
        ready = sourceEl.readyState >= 2 && w > 0 && h > 0;
        if (!ready && this.sourcePendingMedia !== sourceEl) {
          this.sourcePendingMedia = sourceEl;
          const retry = () => {
            this.sourcePendingMedia = null;
            this.refresh(true);
          };
          sourceEl.addEventListener("loadeddata", retry, { once: true });
          sourceEl.addEventListener("error", retry, { once: true });
        }
      } else {
        w = sourceEl.width || 0;
        h = sourceEl.height || 0;
        ready = w > 0 && h > 0;
      }
      if (!ready) return null;
      return {
        kind: "media",
        sourceEl,
        drawable: sourceEl,
        imgW: w,
        imgH: h,
        key: `${key}|media|${absKey(sourceEl)}`,
      };
    }

    const style = getComputedStyle(sourceEl);
    const url = firstBackgroundUrl(style.backgroundImage, !!selector);
    if (!url) return null;
    let abs;
    try {
      abs = new URL(url, location.href).href;
    } catch {
      return null;
    }
    if (this.sourceFailedUrl === abs) return null;
    const cached = resolvedImages.get(abs);
    if (cached && cached.naturalWidth > 0) {
      return {
        kind: "background",
        sourceEl,
        drawable: cached,
        imgW: cached.naturalWidth,
        imgH: cached.naturalHeight,
        url: abs,
        key: `${key}|bg|${abs}`,
      };
    }
    if (this.sourcePendingUrl !== abs) {
      this.sourcePendingUrl = abs;
      loadImage(abs)
        .then((img) => {
          resolvedImages.set(abs, img);
          if (!this.destroyed && this.sourceKey === key) {
            this.sourcePendingUrl = null;
            this.refresh(true);
          }
        })
        .catch(() => {
          if (!this.destroyed && this.sourceKey === key) {
            this.sourcePendingUrl = null;
            this.sourceFailedUrl = abs;
            this.refresh(true);
          }
        });
    }
    return null;
  }

  sampleAmbientScheme(opts, rect, sourceInfo) {
    if (opts.scheme === "light" || opts.scheme === "dark") return opts.scheme;
    if (rect && sourceInfo) {
      const crop = computeSourceCrop(sourceInfo, rect);
      if (crop) {
        const lum = sampleDrawableLuminance(
          sourceInfo.drawable,
          sourceInfo.imgW,
          sourceInfo.imgH,
          crop.sx,
          crop.sy,
          crop.sw,
          crop.sh,
        );
        if (lum != null) return lum > 0.5 ? "light" : "dark";
      }
    }
    const lum = this.sampleUnderlyingLuminance(rect);
    if (lum != null) return lum > 0.5 ? "light" : "dark";
    if (mq && mq.reduceTransparency.matches) return "light";
    return window.matchMedia &&
      window.matchMedia("(prefers-color-scheme: dark)").matches
      ? "dark"
      : "light";
  }

  sampleUnderlyingLuminance(rect) {
    if (!document.elementsFromPoint) return null;
    const x = rect.x + rect.width / 2;
    const y = rect.y + rect.height / 2;
    let stack;
    try {
      stack = document.elementsFromPoint(x, y);
    } catch {
      return null;
    }

    // elementsFromPoint is ordered from the topmost element down. Collect
    // everything in front of the page canvas, then composite from the bottom up.
    const layers = [];
    for (const node of stack) {
      if (node === this.el || this.el.contains(node)) continue;
      const tag = node.tagName;
      if (tag === "IMG" || tag === "VIDEO" || tag === "CANVAS") {
        const w = node.naturalWidth || node.videoWidth || node.width || 0;
        const h = node.naturalHeight || node.videoHeight || node.height || 0;
        if (w > 0 && h > 0) {
          const lum = sampleDrawableLuminance(node, w, h, 0, 0, w, h);
          if (lum != null) {
            layers.push({ kind: "opaque", lum });
            break; // A media element is opaque; nothing below it is visible.
          }
        }
      }
      const style = getComputedStyle(node);
      const bg = parseColor(style.backgroundColor);
      if (bg && bg.a > 0.04) {
        layers.push({ kind: "color", color: bg });
        if (bg.a >= 0.94) break;
      }
      const bgImage = style.backgroundImage;
      if (bgImage && bgImage !== "none") {
        const tokens = bgImage.match(/rgba?\([^)]*\)|hsla?\([^)]*\)|#[0-9a-f]{3,8}/gi);
        if (tokens && tokens.length) {
          const colors = tokens
            .map((t) => parseColor(t))
            .filter((c) => c && c.a > 0.15);
          if (colors.length) {
            const avg = colors.reduce(
              (a, c) => {
                a.r += c.r;
                a.g += c.g;
                a.b += c.b;
                a.a += c.a;
                return a;
              },
              { r: 0, g: 0, b: 0, a: 0 },
            );
            const color = {
              r: avg.r / colors.length,
              g: avg.g / colors.length,
              b: avg.b / colors.length,
              a: clamp((avg.a / colors.length) * 0.9, 0.1, 0.8),
            };
            layers.push({ kind: "color", color });
            if (color.a >= 0.8) break;
          }
        }
      }
      if (tag === "HTML") break;
    }

    if (!layers.length) {
      const dark = window.matchMedia
        ? window.matchMedia("(prefers-color-scheme: dark)").matches
        : false;
      return dark ? 0.08 : 0.9;
    }

    let acc = { r: 9, g: 8, b: 18, a: 1 };
    for (let i = layers.length - 1; i >= 0; i--) {
      const layer = layers[i];
      if (layer.kind === "opaque") {
        const v = Math.round(clamp(layer.lum, 0, 1) * 255);
        acc = { r: v, g: v, b: v, a: 1 };
      } else {
        const c = layer.color;
        acc = {
          r: c.r * c.a + acc.r * (1 - c.a),
          g: c.g * c.a + acc.g * (1 - c.a),
          b: c.b * c.a + acc.b * (1 - c.a),
          a: c.a + acc.a * (1 - c.a),
        };
      }
    }
    return relativeLuminance(acc);
  }

  /* ----------------------------- styling --------------------------- */

  buildTheme(opts, env, geom, scheme, specUrl) {
    const dark = scheme === "dark";
    const clear = opts.material === "clear";
    const tintColor = opts.tint ? parseColor(opts.tint) : null;
    const contrastMore = env.contrastMore;
    const reduceTrans = env.reduceTransparency;

    let baseColor;
    if (tintColor) {
      if (clear) {
        // Clear stays more transparent than Regular: the tint opacity is
        // reduced and capped, while the dimming layer keeps content readable.
        baseColor = {
          ...tintColor,
          a: clamp(tintColor.a * 0.45, 0.04, 0.26),
        };
      } else {
        const alpha =
          tintColor.a < 0.995
            ? clamp(tintColor.a, 0.04, 0.8)
            : 0.44;
        baseColor = { ...tintColor, a: alpha };
      }
    } else if (clear) {
      baseColor = { r: 6, g: 6, b: 12, a: 0.16 };
    } else if (dark) {
      baseColor = { r: 18, g: 18, b: 24, a: 0.42 };
    } else {
      baseColor = { r: 255, g: 255, b: 255, a: 0.28 };
    }

    if (contrastMore) {
      baseColor = dark
        ? { r: 0, g: 0, b: 0, a: 0.94 }
        : { r: 255, g: 255, b: 255, a: 0.95 };
    } else if (reduceTrans) {
      const target = dark
        ? { r: 18, g: 18, b: 24, a: 1 }
        : { r: 246, g: 246, b: 250, a: 1 };
      baseColor = mixColor(baseColor, target, 0.78);
      baseColor.a = Math.max(baseColor.a, 0.86);
    } else if (!env.blur) {
      const target = dark
        ? { r: 18, g: 18, b: 24, a: 1 }
        : { r: 246, g: 246, b: 250, a: 1 };
      baseColor = mixColor(baseColor, target, 0.7);
      baseColor.a = Math.max(baseColor.a, 0.88);
    }

    let contentMode = opts.content;
    if (contentMode === "auto") {
      if (contrastMore) contentMode = dark ? "light" : "dark";
      else if (tintColor) {
        contentMode = relativeLuminance(tintColor) < 0.56 ? "light" : "dark";
      } else if (clear) contentMode = "light";
      else contentMode = dark ? "light" : "dark";
    }
    const contentColor = contentMode === "light" ? "#ffffff" : "#07070a";

    const blurScale = clamp(geom.minSide / 48, 0.6, 1.8);
    const blurPx =
      opts.blur != null
        ? opts.blur
        : clear
          ? 2.0 * blurScale
          : 5.5 * blurScale;
    const fallbackBlurPx =
      opts.fallbackBlur != null
        ? opts.fallbackBlur
        : clear
          ? 4
          : clamp(geom.minSide * 0.22, 8, 22);
    const saturation = opts.saturation;
    const brightness = clear ? 1.0 : 1.03;
    const specStrength =
      opts.specular != null
        ? opts.specular
        : contrastMore
          ? 0.25
          : clear
            ? 0.7
            : 0.92;

    const glowBase = contrastMore ? 0.04 : dark ? 0.07 : 0.09;
    const sheenTop = dark ? 0.075 : 0.16;
    const sheenBottom = dark ? 0.12 : 0.055;
    const lift = clamp(geom.minSide * 0.08, 4, 18);
    const outerBlur = clamp(geom.minSide * 0.26, 12, 48);

    const theme = {
      dark,
      clear,
      baseColor,
      contentColor,
      glowBase,
      sheenTop,
      sheenBottom,
      specStrength,
      specUrl: specUrl || null,
      contrastMore,
      elevated: opts.elevated !== false,
      lift,
      outerBlur,
      blurPx,
      fallbackBlurPx,
      saturation,
      brightness,
      dim: clear && !contrastMore ? 0.16 : 0,
    };

    // Full-strength values stay cached on the theme; presence animations read
    // the same numbers and scale them instead of regenerating maps.
    const cssLayers = themeLayers(theme, 1, true, true);
    const sourceLayers = themeLayers(theme, 1, false, false);
    const outerShadow = themeOuterShadow(theme, 1);
    const innerShadow = themeInnerShadow(theme, 1);
    theme.layers = cssLayers.layers;
    theme.sizes = cssLayers.sizes;
    theme.positions = cssLayers.positions;
    theme.repeats = cssLayers.repeats;
    theme.sourceLayers = sourceLayers.layers;
    theme.sourceSizes = sourceLayers.sizes;
    theme.sourcePositions = sourceLayers.positions;
    theme.sourceRepeats = sourceLayers.repeats;
    theme.outerShadow = outerShadow;
    theme.innerShadow = innerShadow;
    theme.shadowCss = `${outerShadow}, ${innerShadow}`;
    theme.sourceOverlayShadow = innerShadow;
    theme.sourceOuterShadow = outerShadow;
    return theme;
  }

  applyCssMode(mode, theme, geom, map, env) {
    this.deactivateSource();
    this.removeCssOverlay();
    this.styles.unset("position");
    this.styles.unset("isolation");
    this.styles.set("border-radius", `${geom.radius}px`);
    this.styles.set("border-color", "transparent");
    this.styles.set("color", theme.contentColor);
    this.setModeAttributes(mode === "live" ? "live" : "blur");
    this.applyCssPresence();
  }

  canHostLayer() {
    return !/^(INPUT|IMG|HR|BR|TEXTAREA|SELECT|PROGRESS|METER|IFRAME|VIDEO|CANVAS|AUDIO|EMBED|OBJECT)$/.test(
      this.el.tagName,
    );
  }

  ensureCssOverlay() {
    if (this.cssOverlay) return this.cssOverlay;
    if (!this.canHostLayer()) return null;
    const overlay = document.createElement("span");
    overlay.setAttribute("aria-hidden", "true");
    overlay.setAttribute("data-andromeda-layer", "");
    overlay.style.position = "absolute";
    overlay.style.top = "0";
    overlay.style.left = "0";
    overlay.style.width = "100%";
    overlay.style.height = "100%";
    overlay.style.borderRadius = "inherit";
    overlay.style.pointerEvents = "none";
    overlay.style.zIndex = "-1";
    overlay.style.display = "block";
    overlay.style.backgroundSize = "100% 100%";
    overlay.style.backgroundPosition = "center";
    overlay.style.backgroundRepeat = "no-repeat";
    this.el.appendChild(overlay);
    this.cssOverlay = overlay;
    return overlay;
  }

  removeCssOverlay() {
    try {
      this.el.removeAttribute("data-ag-css-layer");
    } catch {}
    if (!this.cssOverlay) return;
    if (this.cssOverlay.parentNode) {
      this.cssOverlay.parentNode.removeChild(this.cssOverlay);
    }
    this.cssOverlay = null;
  }

  applyCssPresence() {
    const theme = this.theme;
    const geom = this.geom;
    const map = this.map;
    const env = this.env;
    const mode = this.mode;
    if (!theme || !geom || (mode !== "live" && mode !== "blur")) return;
    const p = clamp(this.presence, 0, 1);

    this.styles.set("border-radius", `${geom.radius}px`);
    this.styles.set(
      "background-color",
      p <= 0.0005
        ? "transparent"
        : rgba(theme.baseColor, theme.baseColor.a * p),
    );

    // In CSS modes the generated specular map is a background layer, which
    // cannot scale its own alpha. While the material is between states it
    // moves to a transient overlay so the rim light can grow and flatten.
    const hasSpec = !!theme.specUrl && !theme.contrastMore;
    const useOverlay =
      hasSpec && this.canHostLayer() && p > 0.0005 && p < 0.9995;
    if (useOverlay) {
      const overlay = this.ensureCssOverlay();
      if (overlay) {
        overlay.style.backgroundImage = `url("${theme.specUrl}")`;
        overlay.style.opacity = String(p);
        try {
          this.el.setAttribute("data-ag-css-layer", "");
        } catch {}
        this.styles.set("isolation", "isolate");
      }
    } else {
      this.removeCssOverlay();
      this.styles.unset("isolation");
    }

    const layerSet = themeLayers(theme, p, hasSpec && !useOverlay, true);
    const hasLayers = layerSet.layers.length > 0;
    this.styles.set(
      "background-image",
      hasLayers ? layerSet.layers.join(", ") : "none",
    );
    this.styles.set(
      "background-size",
      hasLayers ? layerSet.sizes.join(", ") : "auto",
    );
    this.styles.set(
      "background-position",
      hasLayers ? layerSet.positions.join(", ") : "0 0",
    );
    this.styles.set(
      "background-repeat",
      hasLayers ? layerSet.repeats.join(", ") : "no-repeat",
    );
    const outer = themeOuterShadow(theme, p);
    const inner = themeInnerShadow(theme, p);
    this.styles.set(
      "box-shadow",
      p <= 0.0005 ? "none" : `${outer}, ${inner}`,
    );

    const saturation = 1 + (theme.saturation - 1) * p;
    const brightness = 1 + (theme.brightness - 1) * p;
    const liveFilter =
      mode === "live" && env.live && env.blur && map && map.peak > 0.05;
    let filterValue = "none";
    if (liveFilter) {
      const id = this.ensureFilter(map, geom, theme);
      if (id) {
        this.applyFilterPresence(p);
        if (p > 0.0005) filterValue = `url(#${id})`;
      }
    } else if (p > 0.0005 && env.blur && !env.contrastMore) {
      const blurPx =
        mode === "live" && env.live && env.blur
          ? theme.blurPx
          : theme.fallbackBlurPx;
      filterValue = `blur(${blurPx * p}px) saturate(${saturation}) brightness(${brightness})`;
    }
    this.styles.set("backdrop-filter", filterValue);
    this.styles.set("-webkit-backdrop-filter", filterValue);
    if (!liveFilter) this.removeFilter();
  }

  applyFilterPresence(presence) {
    const entry = this.filterEntry;
    const theme = this.theme;
    const map = this.map;
    if (!entry || !theme || !map) return;
    const p = clamp(presence, 0, 1);
    const peak = Math.max(map.peak || 0, 0.001);
    entry.displacement.setAttribute("scale", String(peak * p));
    entry.blurNode.setAttribute(
      "stdDeviation",
      String(Math.max(theme.blurPx || 0, 0) * p),
    );
    entry.saturate.setAttribute(
      "values",
      String(1 + (theme.saturation - 1) * p),
    );
    const funcs = entry.transfer.children;
    const slope = String(1 + (theme.brightness - 1) * p);
    for (let i = 0; i < funcs.length; i++) {
      funcs[i].setAttribute("slope", slope);
    }
  }

  applySourceMode(theme, geom, map, srcInfo, env) {
    this.removeCssOverlay();
    this.ensureWrapper();
    if (!this.initGL()) return false;

    // Host carries layout, type colour and the outer elevation. The wrapper
    // underneath the content carries the refracted image and inner rim light.
    // The source-mode position comes from a zero-specificity global rule so
    // page classes can still make the host sticky, fixed or absolute.
    this.styles.set("isolation", "isolate");
    this.styles.set("border-radius", `${geom.radius}px`);
    this.styles.set("border-color", "transparent");
    this.styles.set("color", theme.contentColor);
    this.styles.set("background-color", "transparent");
    this.styles.set("background-image", "none");
    this.styles.set("box-shadow", themeOuterShadow(theme, this.presence));
    this.styles.set("backdrop-filter", "none");
    this.styles.set("-webkit-backdrop-filter", "none");

    this.setOverlayTheme(theme);
    this.removeFilter();

    if (!this.paintSource(theme, geom, map, srcInfo, false)) {
      this.deactivateSource();
      return false;
    }
    this.setModeAttributes("source");
    if (srcInfo.kind === "media") {
      const tag = srcInfo.sourceEl && srcInfo.sourceEl.tagName;
      if (tag === "VIDEO" || tag === "CANVAS") this.startDynamicLoop();
    }
    return true;
  }

  setOverlayTheme(theme) {
    if (!this.overlay) return;
    const p = clamp(this.presence, 0, 1);
    if (this.canvas) {
      const saturation = 1 + (theme.saturation - 1) * p;
      const brightness = 1 + (theme.brightness - 1) * p;
      this.canvas.style.filter = `saturate(${saturation}) brightness(${brightness})`;
    }
    const layerSet = themeLayers(theme, p, false, false);
    const hasLayers = layerSet.layers.length > 0;
    this.overlay.style.visibility = p <= 0.0005 ? "hidden" : "visible";
    this.overlay.style.backgroundColor = "transparent";
    this.overlay.style.backgroundImage = hasLayers
      ? layerSet.layers.join(", ")
      : "none";
    this.overlay.style.backgroundSize = hasLayers
      ? layerSet.sizes.join(", ")
      : "auto";
    this.overlay.style.backgroundPosition = hasLayers
      ? layerSet.positions.join(", ")
      : "0 0";
    this.overlay.style.backgroundRepeat = hasLayers
      ? layerSet.repeats.join(", ")
      : "no-repeat";
    this.overlay.style.boxShadow = themeInnerShadow(theme, p);
  }

  setModeAttributes(mode) {
    if (this.mode === mode) return;
    this.mode = mode;
    try {
      this.el.setAttribute("data-ag-mode", mode);
    } catch {}
  }

  setBaseGlow() {
    const theme = this.theme;
    if (!theme) return;
    const p = clamp(this.presence, 0, 1);
    const base = this.pressed ? 0.62 : this.hovering ? 0.27 : theme.glowBase;
    this.styles.set("--ag-glow-alpha", String(base * p));
  }

  ensureFilter(map, geom, theme) {
    if (!map || !map.dispUrl) {
      this.removeFilter();
      return null;
    }
    const scale = Math.max(map.peak || 0, 0.001);
    const blur = theme.blurPx;
    const saturation = theme.saturation;
    const brightness = theme.brightness;
    if (
      this.filterEntry &&
      this.filterEntry.mapUrl === map.dispUrl &&
      Math.abs(this.filterEntry.blur - blur) < 0.001 &&
      Math.abs(this.filterEntry.saturation - saturation) < 0.001 &&
      Math.abs(this.filterEntry.brightness - brightness) < 0.001
    ) {
      this.filterEntry.displacement.setAttribute("scale", String(scale));
      return this.filterEntry.id;
    }
    this.removeFilter();
    const entry = createSvgFilter(
      map.dispUrl,
      geom.w,
      geom.h,
      scale,
      blur,
      saturation,
      brightness,
    );
    if (!entry) return null;
    this.filterEntry = entry;
    return entry.id;
  }

  removeFilter() {
    if (!this.filterEntry) return;
    if (this.filterEntry.filter && this.filterEntry.filter.parentNode) {
      this.filterEntry.filter.parentNode.removeChild(this.filterEntry.filter);
    }
    this.filterEntry = null;
  }

  /* ----------------------------- source layer ---------------------- */

  ensureWrapper() {
    if (this.wrapper) return;
    const wrap = document.createElement("span");
    wrap.setAttribute("aria-hidden", "true");
    wrap.setAttribute("data-andromeda-layer", "");
    wrap.style.position = "absolute";
    wrap.style.top = "0";
    wrap.style.left = "0";
    wrap.style.width = "100%";
    wrap.style.height = "100%";
    wrap.style.borderRadius = "inherit";
    wrap.style.overflow = "hidden";
    wrap.style.pointerEvents = "none";
    wrap.style.zIndex = "-1";
    wrap.style.display = "block";
    wrap.style.contain = "paint";

    const canvas = document.createElement("canvas");
    canvas.setAttribute("aria-hidden", "true");
    canvas.style.position = "absolute";
    canvas.style.top = "0";
    canvas.style.left = "0";
    canvas.style.width = "100%";
    canvas.style.height = "100%";
    canvas.style.display = "block";
    canvas.style.borderRadius = "inherit";
    canvas.style.visibility = "hidden";

    const overlay = document.createElement("span");
    overlay.setAttribute("aria-hidden", "true");
    overlay.style.position = "absolute";
    overlay.style.top = "0";
    overlay.style.left = "0";
    overlay.style.width = "100%";
    overlay.style.height = "100%";
    overlay.style.display = "block";
    overlay.style.borderRadius = "inherit";
    overlay.style.pointerEvents = "none";

    wrap.appendChild(canvas);
    wrap.appendChild(overlay);
    this.el.appendChild(wrap);
    this.wrapper = wrap;
    this.canvas = canvas;
    this.overlay = overlay;
  }

  deactivateSource() {
    this.stopDynamicLoop();
    this.lastCrop = null;
    if (this.gl) {
      try {
        if (this.glSourceTex) this.gl.deleteTexture(this.glSourceTex);
        if (this.glMapTex) this.gl.deleteTexture(this.glMapTex);
        if (this.glSpecTex) this.gl.deleteTexture(this.glSpecTex);
        if (this.vertexBuffer) this.gl.deleteBuffer(this.vertexBuffer);
        if (this.program) this.gl.deleteProgram(this.program);
        const lose = this.gl.getExtension("WEBGL_lose_context");
        if (lose) lose.loseContext();
      } catch {}
    }
    this.gl = null;
    this.program = null;
    this.vertexBuffer = null;
    this.uSource = null;
    this.uMap = null;
    this.uSpec = null;
    this.uCrop = null;
    this.uPeak = null;
    this.uBlurUv = null;
    this.uDispersion = null;
    this.uSpecStrength = null;
    this.uTint = null;
    this.uDim = null;
    this.glSourceTex = null;
    this.glMapTex = null;
    this.glSpecTex = null;
    this.glSourceDrawable = null;
    this.glMapCanvas = null;
    this.glSpecCanvas = null;
    this.canvasWidth = 0;
    this.canvasHeight = 0;
    if (this.wrapper) {
      if (this.wrapper.parentNode)
        this.wrapper.parentNode.removeChild(this.wrapper);
    }
    this.wrapper = null;
    this.canvas = null;
    this.overlay = null;
    if (this.mode === "source") this.mode = null;
  }

  initGL() {
    if (this.gl) return true;
    if (this.glFailed || !this.canvas) return false;
    try {
      const gl = this.canvas.getContext("webgl", {
        alpha: false,
        antialias: false,
        depth: false,
        stencil: false,
        premultipliedAlpha: false,
        preserveDrawingBuffer: false,
        powerPreference: "high-performance",
      });
      if (!gl) throw new Error("WebGL unavailable");
      const program = createProgram(gl);
      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(
        gl.ARRAY_BUFFER,
        new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
        gl.STATIC_DRAW,
      );
      const aPos = gl.getAttribLocation(program, "aPos");
      gl.enableVertexAttribArray(aPos);
      gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

      const makeTex = () => {
        const tex = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        return tex;
      };

      this.gl = gl;
      this.program = program;
      this.vertexBuffer = buf;
      this.aPos = aPos;
      this.uSource = gl.getUniformLocation(program, "uSource");
      this.uMap = gl.getUniformLocation(program, "uMap");
      this.uSpec = gl.getUniformLocation(program, "uSpec");
      this.uCrop = gl.getUniformLocation(program, "uCrop");
      this.uPeak = gl.getUniformLocation(program, "uPeak");
      this.uBlurUv = gl.getUniformLocation(program, "uBlurUv");
      this.uDispersion = gl.getUniformLocation(program, "uDispersion");
      this.uSpecStrength = gl.getUniformLocation(program, "uSpecStrength");
      this.uTint = gl.getUniformLocation(program, "uTint");
      this.uDim = gl.getUniformLocation(program, "uDim");
      this.glSourceTex = makeTex();
      this.glMapTex = makeTex();
      this.glSpecTex = makeTex();
      this.glSourceDrawable = null;
      this.glMapCanvas = null;
      this.glSpecCanvas = null;
      this.glFailed = false;
      return true;
    } catch (err) {
      this.gl = null;
      this.glFailed = true;
      return false;
    }
  }

  ensureCanvasSize(w, h) {
    if (!this.canvas) return false;
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    const cap = 1500 / Math.max(w, h, 1);
    const scale = clamp(Math.min(dpr, cap), 0.5, 2.5);
    const cw = Math.max(2, Math.round(w * scale));
    const ch = Math.max(1, Math.round(h * scale));
    if (this.canvasWidth !== cw || this.canvasHeight !== ch) {
      this.canvas.width = cw;
      this.canvas.height = ch;
      this.canvasWidth = cw;
      this.canvasHeight = ch;
      return true;
    }
    return false;
  }

  uploadSourceTexture(drawable) {
    const gl = this.gl;
    if (!gl) return false;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.glSourceTex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      drawable,
    );
    gl.uniform1i(this.uSource, 0);
    this.glSourceDrawable = drawable;
    return true;
  }

  uploadMapTexture(canvas) {
    const gl = this.gl;
    if (!gl) return false;
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.glMapTex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      canvas,
    );
    gl.uniform1i(this.uMap, 1);
    this.glMapCanvas = canvas;
    return true;
  }

  uploadSpecTexture(canvas) {
    const gl = this.gl;
    if (!gl) return false;
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, this.glSpecTex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      canvas,
    );
    gl.uniform1i(this.uSpec, 2);
    this.glSpecCanvas = canvas;
    return true;
  }

  paintSource(theme, geom, map, srcInfo, forceUpload = false) {
    const gl = this.gl;
    if (!gl || !this.canvas) return false;
    if (!map || !srcInfo || !srcInfo.drawable) return false;
    const rect = this.el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return false;
    const crop = computeSourceCrop(srcInfo, rect);
    if (!crop) return false;
    this.lastCrop = crop;

    try {
      this.ensureCanvasSize(rect.width, rect.height);
      gl.viewport(0, 0, this.canvas.width, this.canvas.height);
      gl.useProgram(this.program);

      const dynamic =
        srcInfo.kind === "media" &&
        (srcInfo.sourceEl.tagName === "VIDEO" ||
          srcInfo.sourceEl.tagName === "CANVAS");
      if (
        forceUpload ||
        this.glSourceDrawable !== srcInfo.drawable ||
        dynamic
      ) {
        this.uploadSourceTexture(srcInfo.drawable);
      }
      if (forceUpload || this.glMapCanvas !== map.dispCanvas) {
        this.uploadMapTexture(map.dispCanvas);
      }
      if (forceUpload || this.glSpecCanvas !== map.specCanvas) {
        this.uploadSpecTexture(map.specCanvas);
      }

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.glSourceTex);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, this.glMapTex);
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, this.glSpecTex);

      gl.uniform4f(this.uCrop, crop.u0, crop.v0, crop.u1, crop.v1);
      const presence = clamp(this.presence, 0, 1);
      gl.uniform2f(
        this.uPeak,
        ((map.peak || 0) * presence) / Math.max(geom.w, 1),
        ((map.peak || 0) * presence) / Math.max(geom.h, 1),
      );
      const cropW = Math.max(crop.u1 - crop.u0, 0.000001);
      const cropH = Math.max(crop.v1 - crop.v0, 0.000001);
      const blurPx = Math.max(theme.blurPx || 0, 0) * presence;
      gl.uniform2f(
        this.uBlurUv,
        (cropW * blurPx) / Math.max(geom.w, 1),
        (cropH * blurPx) / Math.max(geom.h, 1),
      );
      gl.uniform1f(this.uDispersion, SPECTRAL_DISPERSION);
      gl.uniform1f(
        this.uSpecStrength,
        clamp(theme.specStrength * presence, 0, 2),
      );
      gl.uniform4f(
        this.uTint,
        theme.baseColor.r / 255,
        theme.baseColor.g / 255,
        theme.baseColor.b / 255,
        clamp(theme.baseColor.a * presence, 0, 1),
      );
      gl.uniform1f(this.uDim, clamp((theme.dim || 0) * presence, 0, 1));

      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      this.canvas.style.visibility =
        presence <= 0.0005 ? "hidden" : "visible";
      return true;
    } catch (err) {
      return false;
    }
  }

  updateSource() {
    if (this.mode !== "source") return;
    if (!this.map || !this.sourceInfo || !this.gl || !this.geom) return;
    if (!this.theme) return;
    this.paintSource(this.theme, this.geom, this.map, this.sourceInfo, false);
  }

  startDynamicLoop() {
    if (this.dynamicRaf) return;
    if (
      this.mode !== "source" ||
      !this.sourceInfo ||
      this.sourceInfo.kind !== "media"
    )
      return;
    const tag = this.sourceInfo.sourceEl && this.sourceInfo.sourceEl.tagName;
    if (tag !== "VIDEO" && tag !== "CANVAS") return;
    if (!this.visible) return;
    const tick = (ts) => {
      this.dynamicRaf = 0;
      if (this.destroyed || !this.connected || this.mode !== "source") return;
      if (document.hidden || !this.visible) {
        this.startDynamicLoop();
        return;
      }
      const minGap = tag === "VIDEO" ? 30 : 14;
      if (!this.lastDynamicFrame || ts - this.lastDynamicFrame >= minGap) {
        this.lastDynamicFrame = ts;
        if (tag !== "VIDEO" || this.sourceInfo.sourceEl.readyState >= 2) {
          this.paintSource(
            this.theme,
            this.geom,
            this.map,
            this.sourceInfo,
            false,
          );
        }
      }
      this.startDynamicLoop();
    };
    this.dynamicRaf = requestAnimationFrame(tick);
  }

  stopDynamicLoop() {
    if (!this.dynamicRaf) return;
    cancelAnimationFrame(this.dynamicRaf);
    this.dynamicRaf = 0;
  }

  /* ----------------------------- master refresh -------------------- */

  _refreshNow() {
    if (this.destroyed || !this.connected || !isBrowser) return;
    this.env = getEnv();

    const rect = this.measure();
    if (rect.width < 1 || rect.height < 1) {
      this.setModeAttributes("hidden");
      return;
    }

    const opts = this.readOptions();
    const geom = this.computeGeometry(opts, rect.width, rect.height);
    const sourceInfo = this.prepareSource(opts);
    this.sourceInfo = sourceInfo;

    const env = this.env;
    const accessibilityBlur = env.reduceTransparency || env.contrastMore;

    let desired = opts.prefer;
    if (accessibilityBlur) desired = "blur";
    else if (desired === "auto") {
      if (opts.backdrop) desired = "source";
      else desired = env.live ? "live" : "source";
    } else if (desired === "live") {
      if (!env.live) desired = env.blur ? "blur" : "blur";
    } else if (desired === "source") {
      // stay source
    } else if (desired === "blur") {
      // stay blur
    }

    let mode = desired;
    if (desired === "source" && !sourceInfo) {
      // While a source image loads, use the best available live material.
      mode = env.live && !opts.backdrop ? "live" : "blur";
    }
    if (desired === "live" && !env.live) mode = "blur";

    const scheme = this.sampleAmbientScheme(opts, rect, sourceInfo);
    this.scheme = scheme;

    // A preliminary theme is needed for specular strength (map generation).
    let theme = this.buildTheme(opts, env, geom, scheme, null);
    const specStrength = theme.specStrength;
    const mapEntry = geom.peak > 0.05 || specStrength > 0.01
      ? generateMaps(geom, specStrength, env)
      : null;
    const map = mapEntry ? { ...mapEntry, peak: geom.peak } : null;

    theme = this.buildTheme(opts, env, geom, scheme, map ? map.specUrl : null);
    this.geom = geom;
    this.map = map;
    this.theme = theme;

    this.styles.set("border-radius", `${geom.radius}px`);
    this.styles.set("border-color", "transparent");
    this.styles.set("color", theme.contentColor);
    this.setBaseGlow();

    if (mode === "source") {
      // If WebGL or a CORS-clean texture is unavailable, fall back cleanly.
      const ok = this.applySourceMode(theme, geom, map, sourceInfo, env);
      if (ok) {
        this.mode = "source";
        return;
      }
      mode = env.live ? "live" : "blur";
    }

    if (mode === "live" && env.live) {
      this.applyCssMode("live", theme, geom, map, env);
    } else {
      this.applyCssMode("blur", theme, geom, map, env);
    }
  }

  /* ----------------------------- pointer --------------------------- */

  isInteractive(opts) {
    if (opts.interactive === true || opts.interactive === false)
      return opts.interactive;
    if (this.custom) return false;
    return isInteractiveElement(this.el);
  }

  _onPointerEnter(e) {
    if (this.env.reduceMotion) return;
    this.hovering = true;
    if (this.pointerResetTimer) {
      clearTimeout(this.pointerResetTimer);
      this.pointerResetTimer = 0;
    }
    this.setBaseGlow();
    this._queuePointer(e);
  }

  _onPointerMove(e) {
    if (this.env.reduceMotion) return;
    if (!this.hovering && e.pointerType === "mouse") this.hovering = true;
    this._queuePointer(e);
  }

  _onPointerLeave() {
    this.hovering = false;
    if (this.pointerResetTimer) clearTimeout(this.pointerResetTimer);
    this.pointerResetTimer = setTimeout(() => {
      this.pointerResetTimer = 0;
      if (!this.pressed) {
        this.styles.set("--ag-px", "30%");
        this.styles.set("--ag-py", "0%");
        this.setBaseGlow();
      }
    }, 80);
    this.setBaseGlow();
  }

  _onPointerDown(e) {
    this.pressed = true;
    this.pressedPointerId = e.pointerId ?? null;
    this.hovering = true;
    if (this.pointerResetTimer) {
      clearTimeout(this.pointerResetTimer);
      this.pointerResetTimer = 0;
    }
    this.setBaseGlow();
    this._queuePointer(e);
    const opts = this.readOptions();
    if (this.isInteractive(opts)) this.animatePress(true);
  }

  _onPointerUp(e) {
    if (!this.pressed && this.pressedPointerId == null) return;
    if (
      this.pressedPointerId != null &&
      e &&
      e.pointerId != null &&
      this.pressedPointerId !== e.pointerId
    ) {
      return;
    }
    this.pressed = false;
    this.pressedPointerId = null;
    if (e && e.pointerType && e.pointerType !== "mouse") this.hovering = false;
    this.setBaseGlow();
    if (e) this._queuePointer(e);
    const opts = this.readOptions();
    if (this.isInteractive(opts)) this.animatePress(false);
  }

  _queuePointer(e) {
    this.pendingPointerEvent = e;
    if (this.pointerRaf) return;
    this.pointerRaf = requestAnimationFrame(() => {
      this.pointerRaf = 0;
      const ev = this.pendingPointerEvent;
      this.pendingPointerEvent = null;
      if (!ev || this.env.reduceMotion) return;
      const rect = this.el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const x = clamp(((ev.clientX - rect.left) / rect.width) * 100, 0, 100);
      const y = clamp(((ev.clientY - rect.top) / rect.height) * 100, 0, 100);
      this.styles.set("--ag-px", `${x.toFixed(2)}%`);
      this.styles.set("--ag-py", `${y.toFixed(2)}%`);
    });
  }

  animatePress(pressed) {
    if (this.env.reduceMotion) return;
    if (!this.el.animate) return;
    try {
      if (this.pressAnim) this.pressAnim.cancel();
      const computedScale = getComputedStyle(this.el).scale;
      let base = 1;
      if (computedScale && computedScale !== "none") {
        const first = parseFloat(String(computedScale).split(" ")[0]);
        if (Number.isFinite(first)) base = first;
      }
      const from = pressed ? base : base * 0.97;
      const to = pressed ? base * 0.97 : base;
      this.pressAnim = this.el.animate(
        [{ scale: String(from) }, { scale: String(to) }],
        {
          duration: pressed ? 170 : 260,
          easing: pressed
            ? "cubic-bezier(0.2, 0.8, 0.2, 1)"
            : "cubic-bezier(0.34, 1.56, 0.64, 1)",
          fill: "both",
        },
      );
      if (!pressed) {
        this.pressAnim.onfinish = () => {
          if (this.pressAnim) {
            this.pressAnim.cancel();
            this.pressAnim = null;
          }
        };
      }
    } catch {
      // WAAPI individual transforms are an enhancement, not a requirement.
    }
  }

  /* ----------------------------- global viewport ------------------- */

  _onWindowScroll() {
    if (this.mode === "source" && this.sourceInfo) this.updateSource();
  }

  _onWindowResize() {
    if (this.mode === "source" && this.sourceInfo) this.updateSource();
  }
}

const elementKeys = new WeakMap();
let elementKeySeq = 0;

function elementKey(el) {
  if (el.id) return "#" + el.id;
  let key = elementKeys.get(el);
  if (!key) {
    key = "el-" + ++elementKeySeq;
    elementKeys.set(el, key);
  }
  return key;
}

function absKey(value) {
  if (!value) return "";
  if (value.id) return "#" + value.id;
  try {
    const r = value.getBoundingClientRect();
    return `el:${Math.round(r.left)}:${Math.round(r.top)}:${Math.round(r.width)}:${Math.round(r.height)}`;
  } catch {
    return "media";
  }
}

function isInteractiveElement(el) {
  try {
    if (
      el.matches(
        'button,a[href],input,select,textarea,summary,label,[role="button"],[role="tab"],[role="switch"],[role="slider"],[role="menuitem"],[tabindex]:not([tabindex="-1"])',
      )
    )
      return true;
  } catch {}
  return !!el.isContentEditable;
}

/* ------------------------------------------------------------------ */
/* Shared viewport listeners                                           */
/* ------------------------------------------------------------------ */

let globalListenersBound = false;

function bindGlobalListeners() {
  if (!isBrowser || globalListenersBound) return;
  globalListenersBound = true;

  let scrollRaf = 0;
  let scrollSchemeTimer = 0;
  window.addEventListener(
    "scroll",
    () => {
      if (!scrollRaf) {
        scrollRaf = requestAnimationFrame(() => {
          scrollRaf = 0;
          for (const inst of instances) {
            if (inst.mode === "source") inst.updateSource();
          }
        });
      }
      // Small elements and glyphs adapt when different content comes to rest
      // underneath a translucent control. Re-sample once scrolling settles.
      clearTimeout(scrollSchemeTimer);
      scrollSchemeTimer = setTimeout(() => {
        for (const inst of Array.from(instances)) {
          if (inst.destroyed || !inst.connected) continue;
          const opts = inst.readOptions();
          if (opts.scheme === "auto") inst.refresh();
        }
      }, 180);
    },
    { capture: true, passive: true },
  );

  let resizeTimer = 0;
  window.addEventListener(
    "resize",
    () => {
      for (const inst of instances) {
        if (inst.mode === "source") inst.updateSource();
      }
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        // A media query may have swapped a background image, and DPR may
        // have changed when moving between displays.
        refreshAll();
      }, 180);
    },
    { passive: true },
  );

  // In source mode the refracted canvas moves with its host, but the crop of
  // the known backdrop still has to follow if a menu, sheet or tab slides in
  // via CSS transitions or animations. Track only while motion is happening.
  let sourceMotionUntil = 0;
  let sourceMotionRaf = 0;
  const tickSourceMotion = (now) => {
    sourceMotionRaf = 0;
    for (const inst of instances) {
      if (inst.mode === "source") inst.updateSource();
    }
    if (!document.hidden && now < sourceMotionUntil) {
      sourceMotionRaf = requestAnimationFrame(tickSourceMotion);
    }
  };
  const kickSourceMotion = (ms = 900) => {
    sourceMotionUntil = Math.max(
      sourceMotionUntil,
      performance.now() + ms,
    );
    if (!sourceMotionRaf) {
      sourceMotionRaf = requestAnimationFrame(tickSourceMotion);
    }
  };
  const movesGlass = (target) => {
    if (!(target instanceof Element)) return false;
    for (const inst of instances) {
      if (inst.mode !== "source") continue;
      if (target === inst.el || target.contains(inst.el)) return true;
    }
    return false;
  };
  const onTransition = (event) => {
    if (event && event.propertyName && !/(transform|translate|scale|top|left|right|bottom|width|height|margin|inset)/i.test(event.propertyName)) {
      return;
    }
    if (event && event.target && !movesGlass(event.target)) return;
    kickSourceMotion(900);
  };
  window.addEventListener("transitionrun", onTransition, {
    capture: true,
    passive: true,
  });
  window.addEventListener("transitionstart", onTransition, {
    capture: true,
    passive: true,
  });
  window.addEventListener(
    "animationstart",
    (event) => {
      if (movesGlass(event.target)) kickSourceMotion(1200);
    },
    { capture: true, passive: true },
  );
  document.addEventListener(
    "visibilitychange",
    () => {
      if (!document.hidden) kickSourceMotion(600);
    },
    { passive: true },
  );

  if (mq) {
    const onChange = () => refreshAll();
    for (const m of Object.values(mq)) {
      if (m.addEventListener) m.addEventListener("change", onChange);
      else if (m.addListener) m.addListener(onChange);
    }
  }

  // A theme switch on the page (a class on html/body, data-theme, or an inline
  // background) changes what sits under the material. Re-sample after the page
  // settles its own change.
  if (typeof MutationObserver !== "undefined") {
    let themeRefreshTimer = 0;
    const onThemeChange = () => {
      clearTimeout(themeRefreshTimer);
      themeRefreshTimer = setTimeout(() => {
        themeRefreshTimer = 0;
        refreshAll();
      }, 90);
    };
    const themeObserver = new MutationObserver(onThemeChange);
    const attrs = {
      attributes: true,
      attributeFilter: [
        "class",
        "style",
        "data-theme",
        "data-mode",
        "data-color-scheme",
        "data-mui-color-scheme",
        "data-bs-theme",
        "data-kb-theme",
        "color-scheme",
      ],
    };
    if (document.documentElement) themeObserver.observe(document.documentElement, attrs);
    if (document.body) themeObserver.observe(document.body, attrs);
    else {
      document.addEventListener(
        "DOMContentLoaded",
        () => {
          if (document.body) themeObserver.observe(document.body, attrs);
        },
        { once: true },
      );
    }
  }

  // A pointer released outside an element would otherwise leave an interactive
  // surface visually pressed. Capture the release at the window level.
  const releaseAll = (event) => {
    for (const inst of Array.from(instances)) {
      if (inst.pressed) inst._onPointerUp(event);
    }
  };
  window.addEventListener("pointerup", releaseAll, {
    capture: true,
    passive: true,
  });
  window.addEventListener("pointercancel", releaseAll, {
    capture: true,
    passive: true,
  });
  window.addEventListener(
    "blur",
    () => {
      for (const inst of Array.from(instances)) {
        if (inst.pressed || inst.hovering) {
          inst.pressed = false;
          inst.hovering = false;
          inst.pressedPointerId = null;
          inst.setBaseGlow();
          const opts = inst.readOptions();
          if (inst.isInteractive(opts)) inst.animatePress(false);
        }
      }
    },
    { passive: true },
  );
}

/* ------------------------------------------------------------------ */
/* Public API                                                          */
/* ------------------------------------------------------------------ */

function enhance(root = document) {
  if (!isBrowser || !root) return [];
  const selector = "[data-andromeda-glass]";
  const found = [];
  if (root.nodeType === 1 && root.matches(selector)) found.push(root);
  if (root.querySelectorAll) {
    root.querySelectorAll(selector).forEach((el) => found.push(el));
  }
  const created = [];
  for (const el of found) {
    const existing = byElement.get(el);
    if (existing) {
      if (!existing.destroyed && !existing.connected) existing.connect();
      else if (!existing.destroyed) existing.refresh();
      continue;
    }
    const inst = new GlassInstance(el, { custom: false });
    byElement.set(el, inst);
    inst.connect();
    created.push(inst);
  }
  return created;
}

function attach(el, options = {}) {
  if (!isBrowser || !el || el.nodeType !== 1) return null;
  let inst = byElement.get(el);
  if (inst) {
    if (!inst.connected && !inst.destroyed) inst.connect();
    if (inst.custom) el._instance = inst;
    if (options && Object.keys(options).length) inst.set(options);
    return inst;
  }
  const custom = el.tagName === "ANDROMEDA-GLASS";
  inst = new GlassInstance(el, {
    custom,
    manual: options,
  });
  byElement.set(el, inst);
  if (custom) el._instance = inst;
  inst.connect();
  return inst;
}

function detach(el) {
  if (!isBrowser || !el) return;
  const inst = byElement.get(el);
  if (inst) inst.destroy();
  if (el.tagName === "ANDROMEDA-GLASS" && el._instance) el._instance = null;
  if (pendingDestroy.has(el)) {
    clearTimeout(pendingDestroy.get(el));
    pendingDestroy.delete(el);
  }
}

function getInstance(el) {
  if (!isBrowser) return null;
  return byElement.get(el) || null;
}

function refresh(el) {
  const inst = getInstance(el);
  if (inst) inst.refresh(true);
}

function refreshAll() {
  for (const inst of Array.from(instances)) inst.refresh(true);
}

function setDefaults(partial = {}) {
  Object.assign(DEFAULTS, partial);
  refreshAll();
}

function getDefaults() {
  return { ...DEFAULTS };
}

/* ------------------------------------------------------------------ */
/* Custom element + auto enhancer                                      */
/* ------------------------------------------------------------------ */

function defineCustomElement() {
  if (!isBrowser || customElements.get("andromeda-glass")) return;
  class AndromedaGlassElement extends HTMLElement {
    static get observedAttributes() {
      return [
        ...OPTION_KEYS,
        ...ATTR_NAMES,
        "data-andromeda-glass",
        "material",
        "fallback-blur",
      ];
    }

    constructor() {
      super();
      this._instance = null;
      this._destroyTimer = 0;
    }

    connectedCallback() {
      if (this._destroyTimer) {
        clearTimeout(this._destroyTimer);
        this._destroyTimer = 0;
      }
      if (!this._instance) {
        const existing = byElement.get(this);
        if (existing && !existing.destroyed) {
          this._instance = existing;
        } else {
          this._instance = new GlassInstance(this, { custom: true });
          byElement.set(this, this._instance);
        }
      }
      this._instance.connect();
    }

    disconnectedCallback() {
      if (this._instance) this._instance.disconnect();
      if (this._destroyTimer) clearTimeout(this._destroyTimer);
      this._destroyTimer = setTimeout(() => {
        this._destroyTimer = 0;
        if (!this.isConnected && this._instance) {
          this._instance.destroy();
          this._instance = null;
        }
      }, 500);
    }

    attributeChangedCallback() {
      if (this._instance && this._instance.connected) this._instance.refresh();
    }
  }
  customElements.define("andromeda-glass", AndromedaGlassElement);
}

let autoObserver = null;
let autoStarted = false;

function scheduleRemoveCleanup(el) {
  if (pendingDestroy.has(el)) clearTimeout(pendingDestroy.get(el));
  const timer = setTimeout(() => {
    pendingDestroy.delete(el);
    if (el.isConnected) return;
    const inst = byElement.get(el);
    if (inst) inst.destroy();
  }, 450);
  pendingDestroy.set(el, timer);
}

function startAutoEnhancer() {
  if (!isBrowser || autoStarted) return;
  autoStarted = true;
  defineCustomElement();
  bindGlobalListeners();

  const initial = () => {
    enhance(document);
  };
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initial, { once: true });
  } else {
    initial();
  }

  if (typeof MutationObserver === "undefined") return;
  autoObserver = new MutationObserver((mutations) => {
    for (const mutation of mutations) {
      if (mutation.type === "attributes") {
        const target = mutation.target;
        if (!(target instanceof Element)) continue;
        if (mutation.attributeName === "data-andromeda-glass") {
          if (!target.hasAttribute("data-andromeda-glass")) {
            const inst = byElement.get(target);
            if (inst) inst.destroy();
          } else {
            const inst = byElement.get(target);
            if (inst) inst.refresh();
            else enhance(target);
          }
          continue;
        }
        const glass = target.matches("[data-andromeda-glass]")
          ? target
          : target.closest("[data-andromeda-glass]");
        if (glass) {
          const inst = byElement.get(glass);
          if (inst) inst.refresh();
          else enhance(glass);
        }
      } else if (mutation.type === "childList") {
        mutation.addedNodes.forEach((node) => {
          if (node.nodeType === 1) {
            enhance(node);
            // An added ancestor with the attribute may newly contain glass.
            if (node.isConnected && node.closest) {
              const outer = node.closest("[data-andromeda-glass]");
              if (outer && !node.closest("[data-andromeda-layer]")) {
                const inst = byElement.get(outer);
                if (inst) inst.refresh();
                else enhance(outer);
              }
            }
          }
        });
        mutation.removedNodes.forEach((node) => {
          if (node.nodeType !== 1) return;
          if (node.matches && node.matches("[data-andromeda-glass]"))
            scheduleRemoveCleanup(node);
          if (node.querySelectorAll) {
            node.querySelectorAll("[data-andromeda-glass]").forEach((el) => {
              if (!el.isConnected) scheduleRemoveCleanup(el);
            });
          }
        });
      }
    }
  });
  autoObserver.observe(document.documentElement, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: [...ATTR_NAMES, "data-andromeda-glass"],
  });
}

const AndromedaGlass = {
  version: VERSION,
  attach,
  detach,
  enhance,
  get: getInstance,
  refresh,
  refreshAll,
  setDefaults,
  getDefaults,
  start: startAutoEnhancer,
  defaults: DEFAULTS,
  get environment() {
    return getEnv();
  },
};

if (isBrowser) {
  window.AndromedaGlass = AndromedaGlass;
  startAutoEnhancer();
}

export {
  AndromedaGlass,
  attach,
  detach,
  enhance,
  getInstance,
  getInstance as get,
  refresh,
  refreshAll,
  setDefaults,
  getDefaults,
  VERSION,
};
