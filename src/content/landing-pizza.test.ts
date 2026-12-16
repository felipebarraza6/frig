import { describe, expect, it } from "vitest";
import { LANDING_CYCLE, LANDING_FEATURES, LANDING_MODULE_DOSSIERS } from "@/content/landing";
import {
  PIZZA_CHART_SLICES,
  PIZZA_MODULE_STEP,
  PIZZA_SCENES,
  PIZZA_STEP_COUNT,
  pizzaStepOf,
} from "@/content/landing-pizza";

/* Las tarjetas del dibujo miden ~130 px: etiqueta + valor caben en una fila. */
const MAX_ROW_CHARS = 21;

describe("recorrido de la pizza", () => {
  it("hay una escena por tramo del recorrido", () => {
    expect(LANDING_CYCLE).toHaveLength(PIZZA_STEP_COUNT);
    expect(PIZZA_SCENES).toHaveLength(PIZZA_STEP_COUNT);
  });

  it("cada módulo de la landing tiene su tramo", () => {
    for (const feature of LANDING_FEATURES) {
      expect(PIZZA_MODULE_STEP[feature.title], feature.title).toBeDefined();
    }
    for (const title of Object.keys(LANDING_MODULE_DOSSIERS)) {
      expect(PIZZA_MODULE_STEP[title], title).toBeDefined();
    }
  });

  it("el módulo que abre cada tramo cae en ese tramo", () => {
    LANDING_CYCLE.forEach((stage, index) => {
      expect(pizzaStepOf(stage.module), stage.module).toBe(index);
    });
  });

  it("ningún tramo queda sin módulos", () => {
    const steps = new Set(Object.values(PIZZA_MODULE_STEP));
    expect(steps.size).toBe(PIZZA_STEP_COUNT);
  });

  it("un módulo nuevo que el mapa no conoce se lee en el cierre", () => {
    expect(pizzaStepOf("Módulo que todavía no existe")).toBe(PIZZA_STEP_COUNT - 1);
  });

  it("las filas de cada escena caben en la tarjeta", () => {
    for (const scene of PIZZA_SCENES) {
      expect(scene.caption.trim()).not.toBe("");
      for (const [label, value] of scene.rows) {
        expect(`${label}${value}`.length, `${label} ${value}`).toBeLessThanOrEqual(MAX_ROW_CHARS);
      }
    }
  });

  it("el gráfico del cierre pinta las 8 porciones con las categorías de la leyenda", () => {
    const legend = PIZZA_SCENES[PIZZA_STEP_COUNT - 1]?.rows ?? [];
    expect(PIZZA_CHART_SLICES).toHaveLength(8);
    for (const category of PIZZA_CHART_SLICES) {
      expect(legend[category]).toBeDefined();
    }
    // Los porcentajes de la leyenda salen de cuántas porciones pinta cada una.
    legend.forEach(([, pct], category) => {
      const slices = PIZZA_CHART_SLICES.filter((c) => c === category).length;
      expect(Math.abs(parseInt(pct, 10) - (slices / 8) * 100)).toBeLessThan(1);
    });
  });
});
