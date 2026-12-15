import { describe, expect, it } from "vitest";
import { findExactCodeMatch, matchesPosProductQuery } from "./product-search";

const trencito = { id: 1, name: "Trencito", code: "0780223007001" };

describe("matchesPosProductQuery", () => {
  it("coincide por código aunque el nombre no contenga el query", () => {
    expect(matchesPosProductQuery(trencito, "0780223007001")).toBe(true);
  });

  it("coincide por nombre sin distinguir mayúsculas ni espacios", () => {
    expect(matchesPosProductQuery(trencito, "  trencito ")).toBe(true);
  });

  it("tolera sufijo de control CR en el código escaneado", () => {
    expect(matchesPosProductQuery(trencito, "0780223007001\r")).toBe(true);
  });

  it("query vacío coincide siempre", () => {
    expect(matchesPosProductQuery(trencito, "   ")).toBe(true);
  });

  it("no coincide si ni nombre ni código contienen el query", () => {
    expect(matchesPosProductQuery(trencito, "galleta")).toBe(false);
  });
});

describe("findExactCodeMatch", () => {
  const products = [
    trencito,
    { id: 2, name: "Galleta", code: "ABC-123" },
    { id: 3, name: "Sin código", code: null },
  ];

  it("devuelve el producto cuyo código coincide exactamente", () => {
    expect(findExactCodeMatch(products, "0780223007001")).toBe(trencito);
  });

  it("devuelve null si el código no existe", () => {
    expect(findExactCodeMatch(products, "999999")).toBeNull();
  });

  it("es case-insensitive", () => {
    expect(findExactCodeMatch(products, "abc-123")).toEqual(products[1]);
  });

  it("funciona con sufijo de control CR", () => {
    expect(findExactCodeMatch(products, "0780223007001\r")).toBe(trencito);
  });

  it("query vacío devuelve null", () => {
    expect(findExactCodeMatch(products, "  \r")).toBeNull();
  });

  it("códigos duplicados devuelven null", () => {
    expect(
      findExactCodeMatch(
        [trencito, { id: 4, name: "Otro Trencito", code: "0780223007001" }],
        "0780223007001",
      ),
    ).toBeNull();
  });

  it("no devuelve match parcial", () => {
    expect(findExactCodeMatch(products, "0780223")).toBeNull();
  });
});
