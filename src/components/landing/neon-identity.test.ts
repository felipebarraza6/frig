import { describe, expect, it } from "vitest";
import { LANDING_USE_CASES } from "@/content/landing";
import { safeNeonColor, stepIdentity } from "./neon-identity";

describe("stepIdentity", () => {
  it("avanza y da la vuelta al final", () => {
    expect(stepIdentity(0, 1, 9)).toBe(1);
    expect(stepIdentity(8, 1, 9)).toBe(0);
  });

  it("retrocede y da la vuelta al inicio", () => {
    expect(stepIdentity(0, -1, 9)).toBe(8);
  });

  it("no rompe con una lista vacía", () => {
    expect(stepIdentity(3, 1, 0)).toBe(0);
  });
});

describe("safeNeonColor", () => {
  it("acepta hex y cae al cobre con cualquier otra cosa", () => {
    expect(safeNeonColor("#dc2626")).toBe("#dc2626");
    expect(safeNeonColor("#abc")).toBe("#abc");
    expect(safeNeonColor("red; background: url(x)")).toBe("#c67d52");
    expect(safeNeonColor(null)).toBe("#c67d52");
  });

  it("los 9 casos de respaldo tienen un color válido y propio", () => {
    expect(LANDING_USE_CASES).toHaveLength(9);
    const colors = LANDING_USE_CASES.map((c) => safeNeonColor(c.brandColor).toLowerCase());
    expect(colors.every((c) => c !== "#c67d52")).toBe(true);
    expect(new Set(colors).size).toBe(9);
  });
});
