/**
 * Comandas del "pase" de la landing: los separadores entre secciones son un
 * riel de cocina con comandas colgadas. Cuentan el recorrido de un pedido
 * (se toma, se cocina, se cobra, se documenta, descuenta bodega y se cierra)
 * con platos y montos de ejemplo. Son ilustración, no métricas.
 */

export interface PassTicket {
  /** Encabezado corto: número de comanda, mesa o canal. */
  head: string;
  /** Una o dos líneas del cuerpo, como en el papel térmico. */
  lines: readonly string[];
  /** Pie: estado y hora, el "sello" de la estación. */
  stamp: string;
}

export interface PassRailContent {
  /** Estación del recorrido; da nombre al riel para lectores de pantalla. */
  station: string;
  tickets: readonly PassTicket[];
}

export const PASS_RAILS = {
  /** Del inicio al producto: el pedido se toma y entra a cocina. */
  comanda: {
    station: "Pedido y cocina",
    tickets: [
      { head: "#0184 · Mesa 4", lines: ["2 Completo italiano", "1 Cortado"], stamp: "Tomado 19:40" },
      { head: "#0185 · Barra", lines: ["1 Empanada de pino", "1 Mote con huesillo"], stamp: "En cocina 19:42" },
      { head: "#0186 · Retiro", lines: ["3 Sopaipillas", "1 Té con leche"], stamp: "Listo 19:47" },
    ],
  },
  /** Del producto a los casos de uso: se cobra y se documenta. */
  cobro: {
    station: "Cobro y boleta",
    tickets: [
      { head: "#0184 · Mesa 4", lines: ["Total $9.800", "Débito"], stamp: "Pagado 20:31" },
      { head: "Boleta 000412", lines: ["Electrónica", "Enviada al SII"], stamp: "Emitida 20:31" },
      { head: "Caja · Turno tarde", lines: ["Entradas y salidas", "anotadas"], stamp: "Abierta 15:00" },
    ],
  },
  /** De los casos de uso a los módulos: bodega descuenta y se cierra el día. */
  cierre: {
    station: "Bodega y cierre",
    tickets: [
      { head: "Receta · Completo", lines: ["Pan −2", "Palta −0,3 kg"], stamp: "Descontado 19:40" },
      { head: "Bodega", lines: ["Palta bajo mínimo", "Pedir al proveedor"], stamp: "Alerta 21:05" },
      { head: "Cierre del día", lines: ["Arqueo cuadrado", "Ventas en informes"], stamp: "Cerrado 23:50" },
    ],
  },
} as const satisfies Record<string, PassRailContent>;

export type PassRailKey = keyof typeof PASS_RAILS;
