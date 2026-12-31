/**
 * Atajos de teclado globales de Frig.
 *
 * Fuente única para:
 * - la paleta de comandos (Cmd+K en Mac, Ctrl+K en Windows/Linux),
 * - la guía de atajos que se abre con "?",
 * - la documentación (docs/ATAJOS.md y la guía en Ayuda).
 *
 * Si agregas un atajo en una pantalla, súmalo aquí para que aparezca en la guía.
 */

/** True en Mac/iPad: el modificador es ⌘ en vez de Ctrl. */
export function isMacPlatform(nav?: { platform?: string; userAgent?: string }): boolean {
  const n = nav ?? (typeof navigator !== "undefined" ? navigator : undefined);
  if (!n) return false;
  const source = `${n.platform ?? ""} ${n.userAgent ?? ""}`;
  return /Mac|iPhone|iPad|iPod/i.test(source);
}

/** Etiqueta del modificador principal según la plataforma. */
export function modKeyLabel(mac = isMacPlatform()): string {
  return mac ? "⌘" : "Ctrl";
}

/** True si el foco está en un campo donde el usuario escribe. */
export function isTypingTarget(target: EventTarget | null): boolean {
  if (!target || typeof (target as HTMLElement).tagName !== "string") return false;
  const el = target as HTMLElement;
  const tag = el.tagName;
  if (tag === "TEXTAREA" || tag === "SELECT") return true;
  if (tag === "INPUT") {
    const type = ((el as HTMLInputElement).type || "text").toLowerCase();
    return !["button", "checkbox", "radio", "submit", "reset", "range", "color", "file"].includes(type);
  }
  return el.isContentEditable === true || el.getAttribute?.("contenteditable") === "true";
}

/** Cmd+K (Mac) o Ctrl+K (resto). Acepta ambos en cualquier plataforma. */
export function isCommandPaletteShortcut(e: Pick<KeyboardEvent, "key" | "metaKey" | "ctrlKey" | "altKey" | "shiftKey">): boolean {
  return (e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "k";
}

/** "?" (Shift+/ en teclado inglés, Shift+' en teclado latino). */
export function isShortcutsHelpKey(e: Pick<KeyboardEvent, "key" | "metaKey" | "ctrlKey" | "altKey">): boolean {
  return e.key === "?" && !e.metaKey && !e.ctrlKey && !e.altKey;
}

/** "mod" se reemplaza por ⌘ o Ctrl al mostrarse. */
export type ShortcutKey = string;

export interface KeyboardShortcut {
  keys: ShortcutKey[];
  description: string;
}

export interface KeyboardShortcutGroup {
  title: string;
  /** Dónde funciona el grupo. */
  scope: string;
  shortcuts: KeyboardShortcut[];
}

export const KEYBOARD_SHORTCUTS: KeyboardShortcutGroup[] = [
  {
    title: "En toda la app",
    scope: "Cualquier pantalla con sesión iniciada",
    shortcuts: [
      { keys: ["mod", "K"], description: "Abrir o cerrar la paleta de comandos" },
      { keys: ["?"], description: "Ver esta guía de atajos (fuera de un campo de texto)" },
      { keys: ["Esc"], description: "Cerrar la ventana, panel o menú abierto" },
      { keys: ["Tab"], description: "Ir al siguiente control; Shift+Tab vuelve al anterior" },
    ],
  },
  {
    title: "Paleta de comandos",
    scope: "Con la paleta abierta",
    shortcuts: [
      { keys: ["↑", "↓"], description: "Moverse entre resultados" },
      { keys: ["Enter"], description: "Abrir la pantalla o ejecutar la acción" },
      { keys: ["mod", "1–5"], description: "Abrir directo uno de los primeros cinco resultados" },
    ],
  },
  {
    title: "Punto de venta",
    scope: "Terminal de venta (POS)",
    shortcuts: [
      { keys: ["Enter"], description: "En el buscador del catálogo, agrega el producto encontrado" },
      { keys: ["mod", "Enter"], description: "Guardar la nota de un ítem del carrito" },
      { keys: ["F2"], description: "Cobrar la cuenta (abre la pantalla de cobro)" },
      { keys: ["/"], description: "Ir al buscador del catálogo (fuera de un campo de texto)" },
    ],
  },
  {
    title: "Salón 3D",
    scope: "Vista de salón del terminal de venta",
    shortcuts: [
      { keys: ["G"], description: "Vista general del salón" },
      { keys: ["P"], description: "Vista a la altura de una persona" },
      { keys: ["V"], description: "Alternar entre las dos vistas" },
      { keys: ["Esc"], description: "Salir de pantalla completa o cancelar la edición" },
    ],
  },
];

/** Reemplaza "mod" por la tecla de la plataforma. */
export function formatShortcutKey(key: ShortcutKey, mac = isMacPlatform()): string {
  return key === "mod" ? modKeyLabel(mac) : key;
}

/** Texto plano del atajo, para lectores de pantalla y aria-keyshortcuts. */
export function shortcutAriaKeys(keys: ShortcutKey[], mac = isMacPlatform()): string {
  return keys
    .map((k) => (k === "mod" ? (mac ? "Meta" : "Control") : k))
    .join("+");
}

/** Normaliza texto para búsqueda: minúsculas y sin tildes ("Configuración" → "configuracion"). */
export function normalizeSearchText(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();
}
