import { describe, expect, it } from "vitest";
import { menuGroupsToPaletteItems, searchPaletteItems } from "./palette-items";

const groups = [
  {
    title: "Administración",
    items: [
      { href: "/settings", label: "Configuración", description: "Módulos y preferencias" },
      { href: "/users", label: "Usuarios" },
    ],
  },
  {
    title: "Operaciones",
    items: [
      { href: "/pos", label: "Punto de venta" },
      { href: "/inventory", label: "Inventario" },
    ],
  },
];

describe("ítems de la paleta", () => {
  it("pone Operaciones primero y conserva el grupo", () => {
    const items = menuGroupsToPaletteItems(groups);
    expect(items.map((i) => i.href)).toEqual(["/pos", "/inventory", "/settings", "/users"]);
    expect(items[0].group).toBe("Operaciones");
    expect(items[2].group).toBe("Administración");
  });

  it("no duplica una ruta que aparece en dos grupos", () => {
    const dup = [...groups, { title: "Otro", items: [{ href: "/pos", label: "POS" }] }];
    expect(menuGroupsToPaletteItems(dup).filter((i) => i.href === "/pos")).toHaveLength(1);
  });

  it("solo incluye lo que viene en los grupos (permisos ya filtrados)", () => {
    const cashier = [{ title: "Operaciones", items: [{ href: "/pos", label: "Punto de venta" }] }];
    const items = menuGroupsToPaletteItems(cashier);
    expect(items.map((i) => i.href)).toEqual(["/pos"]);
  });
});

describe("búsqueda de la paleta", () => {
  const items = menuGroupsToPaletteItems(groups);

  it("ignora tildes y mayúsculas", () => {
    expect(searchPaletteItems(items, "configuracion")[0].href).toBe("/settings");
    expect(searchPaletteItems(items, "INVENT")[0].href).toBe("/inventory");
  });

  it("encuentra por sinónimo", () => {
    expect(searchPaletteItems(items, "stock")[0].href).toBe("/inventory");
    expect(searchPaletteItems(items, "vender")[0].href).toBe("/pos");
  });

  it("encuentra por descripción literal", () => {
    expect(searchPaletteItems(items, "preferencias").map((i) => i.href)).toContain("/settings");
  });

  it("consulta vacía devuelve todo", () => {
    expect(searchPaletteItems(items, "  ")).toHaveLength(items.length);
  });

  it("sin coincidencias devuelve vacío", () => {
    expect(searchPaletteItems(items, "zzzz")).toHaveLength(0);
  });
});
