import { describe, expect, it } from "vitest";
import {
  SCAN_MAX_LENGTH,
  createScanDetector,
  isEditableTarget,
} from "./scanner-burst";

/** Alimenta el detector con una secuencia de teclas separadas por `gap` ms. */
function type(
  detector: ReturnType<typeof createScanDetector>,
  text: string,
  start: number,
  gap: number,
) {
  let t = start;
  let last: ReturnType<typeof detector.feed> = { type: "ignore" };
  for (const ch of text) {
    last = detector.feed(ch, t);
    t += gap;
  }
  return { last, next: t };
}

describe("createScanDetector", () => {
  it("detecta una ráfaga rápida terminada en Enter", () => {
    const d = createScanDetector();
    const { next } = type(d, "7804945063570", 1000, 10);
    expect(d.feed("Enter", next)).toEqual({ type: "scan", code: "7804945063570" });
  });

  it("acepta teclas separadas exactamente por 50 ms", () => {
    const d = createScanDetector();
    const { next } = type(d, "ABC123", 1000, 50);
    expect(d.feed("Enter", next - 50 + 50)).toEqual({ type: "scan", code: "ABC123" });
  });

  it("ignora la escritura humana (teclas lentas)", () => {
    const d = createScanDetector();
    const { next } = type(d, "7804945063570", 1000, 120);
    expect(d.feed("Enter", next)).toEqual({ type: "ignore" });
  });

  it("ignora Enter sin teclas previas y ráfagas demasiado cortas", () => {
    const d = createScanDetector();
    expect(d.feed("Enter", 100)).toEqual({ type: "ignore" });
    const { next } = type(d, "12", 200, 5);
    expect(d.feed("Enter", next)).toEqual({ type: "ignore" });
  });

  it("ignora si el Enter llega tarde tras la última tecla", () => {
    const d = createScanDetector();
    const { next } = type(d, "123456", 1000, 5);
    expect(d.feed("Enter", next + 200)).toEqual({ type: "ignore" });
  });

  it("una pausa larga descarta lo anterior y toma solo la ráfaga nueva", () => {
    const d = createScanDetector();
    type(d, "99", 1000, 100);
    const { next } = type(d, "5551234", 5000, 8);
    expect(d.feed("Enter", next)).toEqual({ type: "scan", code: "5551234" });
  });

  it("marca burst desde la 2.ª tecla rápida", () => {
    const d = createScanDetector();
    expect(d.feed("1", 100)).toEqual({ type: "buffering", burst: false });
    expect(d.feed("2", 110)).toEqual({ type: "buffering", burst: true });
  });

  it("no cuenta Shift ni otras teclas no imprimibles", () => {
    const d = createScanDetector();
    d.feed("A", 100);
    expect(d.feed("Shift", 105)).toEqual({ type: "ignore" });
    d.feed("B", 110);
    d.feed("C", 115);
    expect(d.feed("Enter", 120)).toEqual({ type: "scan", code: "ABC" });
  });

  it("acepta códigos de hasta 100 caracteres", () => {
    const d = createScanDetector();
    const code = "9".repeat(SCAN_MAX_LENGTH);
    const { next } = type(d, code, 1000, 3);
    expect(d.feed("Enter", next)).toEqual({ type: "scan", code });
  });

  it("descarta ráfagas de más de 100 caracteres", () => {
    const d = createScanDetector();
    const { next } = type(d, "9".repeat(SCAN_MAX_LENGTH + 1), 1000, 3);
    expect(d.feed("Enter", next)).toEqual({ type: "ignore" });
    // y se recupera en la lectura siguiente
    const second = type(d, "123456", next + 500, 3);
    expect(d.feed("Enter", second.next)).toEqual({ type: "scan", code: "123456" });
  });

  it("reset() limpia el estado", () => {
    const d = createScanDetector();
    type(d, "123456", 100, 3);
    d.reset();
    expect(d.feed("Enter", 130)).toEqual({ type: "ignore" });
  });
});

describe("isEditableTarget", () => {
  it("true para campos de texto, número, textarea y select", () => {
    for (const html of [
      "<input />",
      '<input type="number" />',
      '<input type="search" />',
      "<textarea></textarea>",
      "<select></select>",
    ]) {
      const host = document.createElement("div");
      host.innerHTML = html;
      expect(isEditableTarget(host.firstElementChild)).toBe(true);
    }
  });

  it("false para botones, checkboxes y el body", () => {
    for (const html of ["<button></button>", '<input type="checkbox" />', "<div></div>"]) {
      const host = document.createElement("div");
      host.innerHTML = html;
      expect(isEditableTarget(host.firstElementChild)).toBe(false);
    }
    expect(isEditableTarget(document.body)).toBe(false);
    expect(isEditableTarget(null)).toBe(false);
  });
});
