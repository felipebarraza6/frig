import { describe, expect, it } from "vitest";
import {
  KEYBOARD_SHORTCUTS,
  formatShortcutKey,
  isCommandPaletteShortcut,
  isMacPlatform,
  isShortcutsHelpKey,
  isTypingTarget,
  normalizeSearchText,
  shortcutAriaKeys,
} from "./keyboard";

const key = (k: string, mods: Partial<KeyboardEvent> = {}) =>
  ({ key: k, metaKey: false, ctrlKey: false, altKey: false, shiftKey: false, ...mods }) as KeyboardEvent;

describe("atajos de teclado", () => {
  it("detecta Mac por plataforma o user agent", () => {
    expect(isMacPlatform({ platform: "MacIntel" })).toBe(true);
    expect(isMacPlatform({ platform: "", userAgent: "Mozilla/5.0 (iPad; CPU OS 17_0)" })).toBe(true);
    expect(isMacPlatform({ platform: "Win32", userAgent: "Windows NT 10.0" })).toBe(false);
    expect(isMacPlatform({ platform: "Linux x86_64" })).toBe(false);
  });

  it("muestra ⌘ en Mac y Ctrl en el resto", () => {
    expect(formatShortcutKey("mod", true)).toBe("⌘");
    expect(formatShortcutKey("mod", false)).toBe("Ctrl");
    expect(formatShortcutKey("K", false)).toBe("K");
    expect(shortcutAriaKeys(["mod", "K"], true)).toBe("Meta+K");
    expect(shortcutAriaKeys(["mod", "K"], false)).toBe("Control+K");
  });

  it("Cmd+K y Ctrl+K abren la paleta; K sola o con Shift no", () => {
    expect(isCommandPaletteShortcut(key("k", { metaKey: true }))).toBe(true);
    expect(isCommandPaletteShortcut(key("K", { ctrlKey: true }))).toBe(true);
    expect(isCommandPaletteShortcut(key("k"))).toBe(false);
    expect(isCommandPaletteShortcut(key("k", { ctrlKey: true, shiftKey: true }))).toBe(false);
  });

  it("? abre la guía solo sin modificadores", () => {
    expect(isShortcutsHelpKey(key("?", { shiftKey: true }))).toBe(true);
    expect(isShortcutsHelpKey(key("?", { ctrlKey: true }))).toBe(false);
  });

  it("no roba teclas mientras se escribe", () => {
    const input = document.createElement("input");
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    const div = document.createElement("div");
    const editable = document.createElement("div");
    editable.setAttribute("contenteditable", "true");
    expect(isTypingTarget(input)).toBe(true);
    expect(isTypingTarget(document.createElement("textarea"))).toBe(true);
    expect(isTypingTarget(checkbox)).toBe(false);
    expect(isTypingTarget(div)).toBe(false);
    expect(isTypingTarget(editable)).toBe(true);
    expect(isTypingTarget(null)).toBe(false);
  });

  it("normaliza tildes para buscar", () => {
    expect(normalizeSearchText("Configuración")).toBe("configuracion");
  });

  it("la guía documenta Cmd/Ctrl+K y ?", () => {
    const all = KEYBOARD_SHORTCUTS.flatMap((g) => g.shortcuts.map((s) => s.keys.join("+")));
    expect(all).toContain("mod+K");
    expect(all).toContain("?");
  });
});
