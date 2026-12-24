export type AndromedaMaterial = "regular" | "clear";
export type AndromedaShape = "auto" | "rounded" | "pill" | "circle";
export type AndromedaScheme = "auto" | "light" | "dark";
export type AndromedaContentColor = "auto" | "light" | "dark";
export type AndromedaPrefer = "auto" | "live" | "source" | "blur";

export interface AndromedaGlassOptions {
  /** `regular` is Apple's adaptive default; `clear` is more transparent. */
  material?: AndromedaMaterial;
  /** `auto` keeps the element's radius, or rounds it when it has none. */
  shape?: AndromedaShape;
  /** Corner radius in px, or a percentage when given as a string. */
  radius?: number | string | null;
  /** Width of the refracting bezel in px, or a percentage when given as a string. */
  bezel?: number | string | null;
  /** Refraction strength, 0–2.5. */
  refraction?: number;
  /** Blur radius for live/fallback rendering, in px. */
  blur?: number | null;
  /** Blur radius for fallback rendering, in px. */
  fallbackBlur?: number | null;
  /** Specular rim-light opacity, 0–2. */
  specular?: number | null;
  /** Background saturation multiplier, 0.2–4. */
  saturation?: number;
  /** CSS colour. A translucent colour keeps its alpha; an opaque one uses the material alpha. */
  tint?: string | null;
  /** A selector, or an element passed through the JS API, for a known backdrop. */
  backdrop?: string | Element | null;
  scheme?: AndromedaScheme;
  content?: AndromedaContentColor;
  /** `auto` enables press response on native controls; false disables it. */
  interactive?: boolean | "auto";
  prefer?: AndromedaPrefer;
  elevated?: boolean;
}

export interface AndromedaPresenceOptions {
  /** Duración de la animación en milisegundos. */
  duration?: number;
  /** Retardo antes de empezar la animación, en milisegundos. */
  delay?: number;
}

export interface AndromedaGlassEnvironment {
  live: boolean;
  blur: boolean;
  reduceTransparency: boolean;
  contrastMore: boolean;
  reduceMotion: boolean;
  dpr: number;
}

export interface AndromedaGlassInstance {
  readonly el: Element;
  set(options: AndromedaGlassOptions): this;
  clearOverrides(): this;
  refresh(immediate?: boolean): void;
  updateSource(): void;
  materialize(options?: AndromedaPresenceOptions): Promise<this>;
  dematerialize(options?: AndromedaPresenceOptions): Promise<this>;
  destroy(): void;
}

export declare const AndromedaGlass: {
  readonly version: string;
  readonly defaults: Required<AndromedaGlassOptions>;
  readonly environment: AndromedaGlassEnvironment;
  attach(
    element: Element,
    options?: AndromedaGlassOptions,
  ): AndromedaGlassInstance;
  get(element: Element): AndromedaGlassInstance | null;
  detach(element: Element): void;
  enhance(root?: ParentNode): AndromedaGlassInstance[];
  refresh(element: Element): void;
  refreshAll(): void;
  setDefaults(options: Partial<AndromedaGlassOptions>): void;
  getDefaults(): Required<AndromedaGlassOptions>;
  start(): void;
};

export declare function attach(
  element: Element,
  options?: AndromedaGlassOptions,
): AndromedaGlassInstance;
export declare function detach(element: Element): void;
export declare function enhance(root?: ParentNode): AndromedaGlassInstance[];
export declare function getInstance(
  element: Element,
): AndromedaGlassInstance | null;
export declare const get: typeof getInstance;
export declare function refresh(element: Element): void;
export declare function refreshAll(): void;
export declare function setDefaults(
  options: Partial<AndromedaGlassOptions>,
): void;
export declare function getDefaults(): Required<AndromedaGlassOptions>;
export declare const VERSION: string;

declare global {
  interface HTMLElementTagNameMap {
    "andromeda-glass": HTMLElement;
  }
}
