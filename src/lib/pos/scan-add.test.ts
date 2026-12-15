import { beforeEach, describe, expect, it } from "vitest";
import { cartQuantityOf, createProductUrl, resolveScan } from "./scan-add";
import { useCartStore } from "@/lib/store/cart";
import type { PosProduct } from "@/lib/api/types";

const catalog = [
  { id: 1, name: "Acondicionador", code: "7804945063570" },
  { id: 2, name: "Trencito", code: "0780223007001" },
  { id: 3, name: "Sin código", code: null },
];

describe("resolveScan", () => {
  it("encuentra el producto por código exacto", () => {
    expect(resolveScan(catalog, "7804945063570")).toEqual({
      status: "found",
      product: catalog[0],
    });
  });

  it("tolera el sufijo de control del lector", () => {
    expect(resolveScan(catalog, "7804945063570\r").status).toBe("found");
  });

  it("no coincide por código parcial", () => {
    expect(resolveScan(catalog, "780494506")).toEqual({ status: "not_found", code: "780494506" });
  });

  it("devuelve not_found si el código está repetido (ambiguo)", () => {
    const dup = [...catalog, { id: 9, name: "Otro", code: "7804945063570" }];
    expect(resolveScan(dup, "7804945063570").status).toBe("not_found");
  });
});

describe("createProductUrl", () => {
  it("codifica el código para la URL", () => {
    expect(createProductUrl("AB 12/3")).toBe("/products?new_code=AB%2012%2F3");
  });
});

describe("carrito con lecturas repetidas", () => {
  const product = { id: 1, name: "Acondicionador", code: "7804945063570", price: 3100 } as unknown as PosProduct;

  beforeEach(() => {
    useCartStore.getState().clear();
  });

  it("la primera lectura agrega la línea y la segunda suma 1 a la cantidad", () => {
    const { addItem } = useCartStore.getState();
    addItem(product);
    expect(cartQuantityOf(useCartStore.getState().items, 1)).toBe(1);
    addItem(product);
    const items = useCartStore.getState().items;
    expect(items).toHaveLength(1);
    expect(cartQuantityOf(items, 1)).toBe(2);
  });

  it("cartQuantityOf es 0 para un producto ausente", () => {
    expect(cartQuantityOf(useCartStore.getState().items, 99)).toBe(0);
  });
});
