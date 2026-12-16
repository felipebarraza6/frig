/**
 * Una pizza recorre la sección de módulos de la landing.
 *
 * Cada tramo de LANDING_CYCLE le hace algo a la misma pizza: se arma en la
 * caja, queda a nombre de una mesa, entra al horno, se cobra, sale con su
 * boleta, descuenta insumos y termina como el gráfico del cierre. Los montos
 * y nombres son de ejemplo (ilustración, no métricas).
 */

/** Índice del tramo dentro de LANDING_CYCLE (0 = Vender … 6 = Cerrar). */
export type PizzaStep = 0 | 1 | 2 | 3 | 4 | 5 | 6;

export const PIZZA_STEP_COUNT = 7;

/**
 * Tramo del recorrido donde trabaja cada módulo. Los siete módulos que abren
 * un tramo de LANDING_CYCLE caen en el suyo; el resto, donde aporta.
 */
export const PIZZA_MODULE_STEP: Record<string, PizzaStep> = {
  "Punto de venta táctil": 0,
  "Menú QR y pedidos": 0,
  "Mesas y salón": 1,
  "Salón digital 3D": 1,
  "Cocina y KDS": 2,
  "Delivery y retiro": 2,
  "Caja y arqueo": 3,
  "Medios de pago": 3,
  "Facturación electrónica": 4,
  "Inventario y recetas": 5,
  "Etiquetas nutricionales": 5,
  "Bodegas visuales": 5,
  "Proveedores y compras": 5,
  "Informes y finanzas": 6,
  "CRM comercial": 6,
  "Multi-sucursal": 6,
  "Roles y permisos": 6,
};

/** Un módulo nuevo que el mapa aún no conoce se lee en el cierre. */
export function pizzaStepOf(moduleTitle: string): PizzaStep {
  return PIZZA_MODULE_STEP[moduleTitle.trim()] ?? 6;
}

export interface PizzaScene {
  /** Qué le pasa a la pizza, en una línea. También es la etiqueta del dibujo. */
  caption: string;
  /** Encabezado del objeto que acompaña a la pizza en ese tramo. */
  head: string;
  /** Filas del objeto: etiqueta y valor. */
  rows: readonly (readonly [string, string])[];
}

export const PIZZA_SCENES: readonly PizzaScene[] = [
  {
    caption: "La pizza se arma en la pantalla de venta",
    head: "PEDIDO · CAJA 1",
    rows: [
      ["Pepperoni", "$11.900"],
      ["+ Borde queso", "$1.000"],
      ["Total", "$12.900"],
    ],
  },
  {
    caption: "Queda a nombre de la mesa 4",
    head: "SALÓN",
    rows: [
      ["Mesa 4", "abierta"],
      ["Personas", "2"],
    ],
  },
  {
    caption: "Cocina la ve entrar y le toma el tiempo",
    head: "COCINA · HORNO",
    rows: [
      ["Mesa 4", "08:00"],
      ["Estado", "en horno"],
    ],
  },
  {
    caption: "Se cobra y entra a la caja del turno",
    head: "COBRO",
    rows: [
      ["Débito", "$12.900"],
      ["Caja", "turno 1"],
    ],
  },
  {
    caption: "La boleta sale al SII",
    head: "BOLETA ELECTRÓNICA",
    rows: [
      ["Folio", "004218"],
      ["Pepperoni", "$11.900"],
      ["Borde queso", "$1.000"],
      ["TOTAL", "$12.900"],
    ],
  },
  {
    caption: "La receta descuenta lo que se usó",
    head: "BODEGA",
    rows: [
      ["Harina", "−250 g"],
      ["Queso", "−180 g"],
      ["Salsa", "−120 g"],
    ],
  },
  {
    caption: "El día cierra como un gráfico de ventas",
    head: "CIERRE DEL DÍA",
    rows: [
      ["Pizzas", "38 %"],
      ["Bebidas", "25 %"],
      ["Entradas", "25 %"],
      ["Postres", "12 %"],
    ],
  },
];

/**
 * Porción de la pizza que pinta cada categoría del cierre (8 porciones):
 * 3 + 2 + 2 + 1, igual que los porcentajes de PIZZA_SCENES[6].
 */
export const PIZZA_CHART_SLICES = [0, 0, 0, 1, 1, 2, 2, 3] as const;
