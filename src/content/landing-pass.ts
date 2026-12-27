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

/**
 * Comandas según el rubro encendido en el letrero del hero. Cuando el letrero
 * cambia de caso, el pedido #0184 que recorre la página también cambia: en la
 * heladería viaja un cono doble, en el pub un schop. Lo que cambia es la
 * comanda y su cobro; bodega y cierre son iguales para todos.
 *
 * La clave es el slug del caso de uso. Un slug sin entrada usa las comandas
 * por defecto de PASS_RAILS.
 */
export interface CasePass {
  comanda: readonly [PassTicket, PassTicket, PassTicket];
  /** Primera comanda del riel de cobro: el mismo pedido, ya pagado. */
  cobro: PassTicket;
}

export const CASE_PASS: Record<string, CasePass> = {
  pos: {
    comanda: [
      { head: "#0184 · Caja 1", lines: ["1 Bebida 500 cc", "2 Chocolate"], stamp: "Tomado 19:40" },
      { head: "#0185 · Caja 1", lines: ["1 Café de máquina", "1 Sándwich"], stamp: "Preparando 19:42" },
      { head: "#0186 · Caja 2", lines: ["3 Helado de agua"], stamp: "Listo 19:47" },
    ],
    cobro: { head: "#0184 · Caja 1", lines: ["Total $3.400", "Efectivo"], stamp: "Pagado 19:41" },
  },
  minimarket: {
    comanda: [
      { head: "#0184 · Caja 2", lines: ["1 Pan amasado 1 kg", "1 Leche 1 L"], stamp: "Tomado 19:40" },
      { head: "#0185 · Caja 1", lines: ["2 Palta Hass", "1 Tomate 1 kg"], stamp: "Pesado 19:42" },
      { head: "#0186 · Retiro", lines: ["Pedido web", "8 productos"], stamp: "Armado 19:47" },
    ],
    cobro: { head: "#0184 · Caja 2", lines: ["Total $7.450", "Débito"], stamp: "Pagado 19:41" },
  },
  comida: {
    comanda: [
      { head: "#0184 · Mostrador", lines: ["1 Chacarero", "1 Barros Luco"], stamp: "Tomado 19:40" },
      { head: "#0185 · Delivery", lines: ["2 Italiano", "1 Papas medianas"], stamp: "En plancha 19:42" },
      { head: "#0186 · Retiro", lines: ["1 Churrasco palta", "1 Bebida"], stamp: "Listo 19:47" },
    ],
    cobro: { head: "#0184 · Mostrador", lines: ["Total $12.900", "Crédito"], stamp: "Pagado 19:58" },
  },
  bistro: {
    comanda: [
      { head: "#0184 · Mesa 4", lines: ["1 Pastel de choclo", "1 Copa carmenere"], stamp: "Tomado 19:40" },
      { head: "#0185 · Mesa 7", lines: ["2 Reineta plancha"], stamp: "En cocina 19:42" },
      { head: "#0186 · Mesa 2", lines: ["1 Leche asada", "2 Cortado"], stamp: "Listo 19:47" },
    ],
    cobro: { head: "#0184 · Mesa 4", lines: ["Total $18.600", "Débito"], stamp: "Pagado 20:31" },
  },
  grande: {
    comanda: [
      { head: "#0184 · Mesa 12", lines: ["4 Lomo a lo pobre", "2 Pisco sour"], stamp: "Tomado 19:40" },
      { head: "#0185 · Terraza 3", lines: ["1 Paila marina", "1 Ensalada chilena"], stamp: "En cocina 19:42" },
      { head: "#0186 · Salón 2", lines: ["6 Menú del día"], stamp: "Listo 19:47" },
    ],
    cobro: { head: "#0184 · Mesa 12", lines: ["Total $64.800", "Crédito"], stamp: "Pagado 21:05" },
  },
  heladeria: {
    comanda: [
      { head: "#0184 · Vitrina", lines: ["1 Cono doble", "Lúcuma y chocolate"], stamp: "Tomado 19:40" },
      { head: "#0185 · Vitrina", lines: ["1 Litro", "Frambuesa y manjar"], stamp: "Envasando 19:42" },
      { head: "#0186 · Retiro", lines: ["2 Copa de helado"], stamp: "Listo 19:47" },
    ],
    cobro: { head: "#0184 · Vitrina", lines: ["Total $6.900", "Débito"], stamp: "Pagado 19:41" },
  },
  pub: {
    comanda: [
      { head: "#0184 · Barra", lines: ["2 Schop artesanal", "1 Tabla de quesos"], stamp: "Tomado 19:40" },
      { head: "#0185 · Mesa 3", lines: ["1 Piscola", "1 Papas bravas"], stamp: "En barra 19:42" },
      { head: "#0186 · Terraza", lines: ["3 Michelada"], stamp: "Listo 19:47" },
    ],
    cobro: { head: "#0184 · Barra", lines: ["Total $21.500", "Crédito"], stamp: "Pagado 22:10" },
  },
  cafeteria: {
    comanda: [
      { head: "#0184 · Mesa 2", lines: ["1 Cappuccino", "1 Kuchen de nuez"], stamp: "Tomado 19:40" },
      { head: "#0185 · Para llevar", lines: ["2 Latte", "1 Medialuna"], stamp: "En barra 19:42" },
      { head: "#0186 · Encargo", lines: ["1 Torta mil hojas", "20 porciones"], stamp: "Lista 19:47" },
    ],
    cobro: { head: "#0184 · Mesa 2", lines: ["Total $7.800", "Débito"], stamp: "Pagado 20:05" },
  },
  gestion: {
    comanda: [
      { head: "#0184 · Mayorista", lines: ["12 Cajas de vino", "Despacho martes"], stamp: "Ingresada 19:40" },
      { head: "Compra 0391", lines: ["Proveedor Sur", "Factura recibida"], stamp: "Registrada 19:42" },
      { head: "Gasto 0057", lines: ["Arriendo bodega"], stamp: "Pagado 19:47" },
    ],
    cobro: { head: "#0184 · Mayorista", lines: ["Total $356.000", "Transferencia"], stamp: "Pagado 20:31" },
  },
};

/** Comandas de un riel para el caso encendido; sin caso, las por defecto. */
export function passRailTickets(rail: PassRailKey, caseSlug?: string | null): readonly PassTicket[] {
  const base = PASS_RAILS[rail].tickets;
  const pass = caseSlug ? CASE_PASS[caseSlug] : undefined;
  if (!pass) return base;
  if (rail === "comanda") return pass.comanda;
  if (rail === "cobro") return [pass.cobro, ...base.slice(1)];
  return base;
}
