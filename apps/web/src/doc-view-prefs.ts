/** How a document opened in its own tab is laid out; a preference of this browser (localStorage). */
export type DocWidth = "narrow" | "wide" | "full";
export type DocDensity = "compact" | "medium" | "expanded";

export interface DocViewPrefs {
  width: DocWidth;
  density: DocDensity;
  /** Index into `DOC_SCALES`. */
  scale: number;
}

export const DOC_WIDTHS: readonly DocWidth[] = ["narrow", "wide", "full"];
export const DOC_DENSITIES: readonly DocDensity[] = ["compact", "medium", "expanded"];
export const DOC_SCALES: readonly number[] = [0.8, 0.9, 1, 1.1, 1.25, 1.4, 1.6, 1.8, 2];
export const DEFAULT_DOC_VIEW: DocViewPrefs = { width: "narrow", density: "medium", scale: 2 };

const STORAGE_KEY = "sessionboxer.docView";

/** Stored preferences with anything unknown replaced by the default. */
export function parseDocViewPrefs(raw: string | null): DocViewPrefs {
  let v: Partial<Record<keyof DocViewPrefs, unknown>> = {};
  try {
    const parsed: unknown = JSON.parse(raw ?? "{}");
    if (parsed && typeof parsed === "object") v = parsed;
  } catch {
    // keep the defaults
  }
  return {
    width: DOC_WIDTHS.find((w) => w === v.width) ?? DEFAULT_DOC_VIEW.width,
    density: DOC_DENSITIES.find((d) => d === v.density) ?? DEFAULT_DOC_VIEW.density,
    scale: typeof v.scale === "number" && Number.isInteger(v.scale) && v.scale >= 0 && v.scale < DOC_SCALES.length ? v.scale : DEFAULT_DOC_VIEW.scale,
  };
}

export function loadDocViewPrefs(): DocViewPrefs {
  return parseDocViewPrefs(localStorage.getItem(STORAGE_KEY));
}

export function saveDocViewPrefs(prefs: DocViewPrefs): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
}
