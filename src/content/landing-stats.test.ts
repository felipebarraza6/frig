import { describe, expect, it } from "vitest";
import {
  LANDING_CLIENT_WALL,
  formatStatCount,
  formatStatSince,
  formatStatUpdated,
} from "./landing-stats";

describe("formatStatCount", () => {
  it("usa separador de miles chileno bajo diez mil", () => {
    expect(formatStatCount(0)).toBe("0");
    expect(formatStatCount(1234)).toBe("1.234");
  });

  it("abrevia miles y millones sin redondear hacia arriba", () => {
    expect(formatStatCount(15_490)).toBe("15,4 mil");
    expect(formatStatCount(1_000_000)).toBe("1 millón");
    expect(formatStatCount(2_390_000)).toBe("2,3 millones");
  });

  it("nunca muestra negativos", () => {
    expect(formatStatCount(-5)).toBe("0");
  });
});

describe("formatStatSince", () => {
  it("convierte la fecha en mes y año", () => {
    expect(formatStatSince("2025-03-01")).toBe("marzo de 2025");
  });

  it("devuelve vacío sin fecha válida", () => {
    expect(formatStatSince(null)).toBe("");
    expect(formatStatSince("ayer")).toBe("");
  });
});

describe("formatStatUpdated", () => {
  const now = new Date("2026-12-15T12:00:00Z");

  it("dice hace cuánto se actualizó", () => {
    expect(formatStatUpdated("2026-12-15T11:59:30Z", now)).toBe("actualizado recién");
    expect(formatStatUpdated("2026-12-15T11:20:00Z", now)).toBe("actualizado hace 40 min");
    expect(formatStatUpdated("2026-12-15T09:00:00Z", now)).toBe("actualizado hace 3 h");
    expect(formatStatUpdated("2026-12-14T12:00:00Z", now)).toBe("actualizado hace 1 día");
  });

  it("devuelve vacío con fecha inválida", () => {
    expect(formatStatUpdated("", now)).toBe("");
  });
});

describe("LANDING_CLIENT_WALL", () => {
  it("parte apagado: mostrar clientes necesita su permiso", () => {
    expect(LANDING_CLIENT_WALL.enabled).toBe(false);
    expect(LANDING_CLIENT_WALL.items).toHaveLength(0);
  });
});
