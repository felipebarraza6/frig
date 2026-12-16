import { describe, expect, it } from "vitest";
import {
  SHIFT_END,
  SHIFT_START,
  formatClock,
  publishHeat,
  shiftHeat,
  shiftMinutes,
  shiftStage,
  subscribeHeat,
} from "./shift-clock";

describe("reloj del turno", () => {
  it("lleva el scroll de la apertura al cierre", () => {
    expect(shiftMinutes(0)).toBe(SHIFT_START);
    expect(shiftMinutes(1)).toBe(SHIFT_END);
    expect(shiftMinutes(-3)).toBe(SHIFT_START);
    expect(shiftMinutes(9)).toBe(SHIFT_END);
    expect(shiftMinutes(Number.NaN)).toBe(SHIFT_START);
  });

  it("nombra la etapa del turno", () => {
    expect(shiftStage(SHIFT_START)).toBe("Apertura");
    expect(shiftStage(13 * 60)).toBe("Almuerzo");
    expect(shiftStage(17 * 60)).toBe("Tarde");
    expect(shiftStage(20 * 60)).toBe("Cena");
    expect(shiftStage(SHIFT_END)).toBe("Cierre");
  });

  it("calienta en la hora punta y enfría al cierre", () => {
    const lunch = shiftHeat(13 * 60 + 30);
    const afternoon = shiftHeat(17 * 60);
    const closing = shiftHeat(SHIFT_END);
    expect(lunch).toBeGreaterThan(0.9);
    expect(afternoon).toBeLessThan(0.5);
    expect(closing).toBeLessThan(afternoon);
    for (let m = SHIFT_START; m <= SHIFT_END; m += 7) {
      const h = shiftHeat(m);
      expect(h).toBeGreaterThanOrEqual(0);
      expect(h).toBeLessThanOrEqual(1);
    }
  });

  it("formatea la hora como un reloj de cocina", () => {
    expect(formatClock(630)).toBe("10:30");
    expect(formatClock(9 * 60 + 5)).toBe("09:05");
    expect(formatClock(SHIFT_END)).toBe("23:50");
  });

  it("reparte el calor a quien escucha", () => {
    const seen: number[] = [];
    const off = subscribeHeat((h) => seen.push(h));
    publishHeat(0.8);
    publishHeat(4);
    off();
    publishHeat(0.1);
    expect(seen.slice(1)).toEqual([0.8, 1]);
  });
});
