import { normalizeProductCode } from "@/lib/products/code";

/** Separación máxima entre teclas de un lector de código (una persona tipea mucho más lento). */
export const SCAN_MAX_GAP_MS = 50;
/** Largo mínimo para considerar una ráfaga como lectura (evita falsos positivos). */
export const SCAN_MIN_LENGTH = 3;
/** Largo máximo del código (coincide con Product.code, max_length=100). */
export const SCAN_MAX_LENGTH = 100;

export type ScanKeyResult =
  | { type: "ignore" }
  /** Tecla acumulada; `burst` es true desde la 2.ª tecla rápida seguida. */
  | { type: "buffering"; burst: boolean }
  | { type: "scan"; code: string };

export interface ScanDetectorOptions {
  maxGapMs?: number;
  minLength?: number;
  maxLength?: number;
}

/**
 * Detecta ráfagas de un lector de código: teclas imprimibles separadas por
 * ≤ maxGapMs que terminan en Enter. Es puro: el tiempo llega como argumento.
 */
export function createScanDetector(options: ScanDetectorOptions = {}) {
  const maxGap = options.maxGapMs ?? SCAN_MAX_GAP_MS;
  const minLength = options.minLength ?? SCAN_MIN_LENGTH;
  const maxLength = options.maxLength ?? SCAN_MAX_LENGTH;
  let buffer = "";
  let last = 0;
  let overflow = false;

  function reset() {
    buffer = "";
    last = 0;
    overflow = false;
  }

  function feed(key: string, at: number): ScanKeyResult {
    if (key === "Enter") {
      const fast = buffer !== "" && at - last <= maxGap;
      const code = normalizeProductCode(buffer);
      const tooLong = overflow;
      reset();
      if (!tooLong && fast && code.length >= minLength) return { type: "scan", code };
      return { type: "ignore" };
    }
    // Teclas no imprimibles (Shift, Control, flechas…) no cortan ni suman.
    if (key.length !== 1) return { type: "ignore" };

    if (last !== 0 && at - last > maxGap) {
      buffer = "";
      overflow = false;
    }
    last = at;
    if (overflow) return { type: "ignore" };
    buffer += key;
    if (buffer.length > maxLength) {
      overflow = true;
      buffer = "";
      return { type: "ignore" };
    }
    return { type: "buffering", burst: buffer.length >= 2 };
  }

  return { feed, reset };
}

const NON_TEXT_INPUT_TYPES = new Set([
  "checkbox",
  "radio",
  "button",
  "submit",
  "reset",
  "file",
  "range",
  "color",
  "image",
]);

/** True si el foco está en un campo donde el usuario escribe (no se debe secuestrar). */
export function isEditableTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el || typeof el.tagName !== "string") return false;
  const tag = el.tagName.toUpperCase();
  if (tag === "TEXTAREA" || tag === "SELECT") return true;
  if (tag === "INPUT") {
    const type = ((el as HTMLInputElement).type || "text").toLowerCase();
    return !NON_TEXT_INPUT_TYPES.has(type);
  }
  return Boolean(el.isContentEditable);
}
