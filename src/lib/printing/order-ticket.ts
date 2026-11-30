/**
 * Convierte una orden confirmada por el backend en datos de ticket térmico.
 *
 * Fuente de verdad: la orden persistida (nunca el carrito stale). Todos los
 * campos opcionales degradan sin imprimir "null" en el ticket.
 */

import type { ThermalTicketData, ThermalTicketItem } from "./qz-pos";

/** Ítem de producto tal como viene en la orden (tolerante a variantes de tipo). */
export interface OrderTicketProductSource {
  product_name?: string | null;
  quantity?: number | null;
  unit_price?: number | string | null;
  total_price?: number | string | null;
  discount_amount?: number | string | null;
  notes?: string | null;
  readonly modifiers?: ReadonlyArray<{
    modifier_option_name: string;
    surcharge_applied?: number | string | null;
  }> | null;
}

/** Orden con la forma mínima necesaria para armar el ticket. */
export interface OrderTicketSource {
  order_number?: string | null;
  order_type?: string | null;
  table?: number | null;
  total_amount?: number | string | null;
  discount_amount?: number | string | null;
  delivery_cost?: number | string | null;
  driver_fee?: number | string | null;
  delivery_address?: string | null;
  address?: string | null;
  delivery_zone?: string | null;
  observation?: string | null;
  client?: { name?: string | null } | null;
  readonly products?: ReadonlyArray<OrderTicketProductSource> | null;
}

export interface OrderTicketOptions {
  branchName?: string | null;
  /** Nombre comercial/organización. Si coincide con branchName solo se imprime uno. */
  businessName?: string | null;
  branchTaxId?: string | null;
  branchAddress?: string | null;
  branchPhone?: string | null;
  stationName?: string | null;
  sponsorLine?: string | null;
  /** Fecha a imprimir; por defecto la actual (momento de la impresión). */
  date?: string;
  documentLabel?: string | null;
  /** Etiqueta de la orden (folio legible); por defecto `order_number`. */
  orderLabel?: string;
}

function toNumber(value: number | string | null | undefined): number {
  return Number(value ?? 0) || 0;
}

/** Convierte a número preservando el 0; solo lo ausente/inválido degrada a null. */
function numOrNull(value: number | string | null | undefined): number | null {
  if (value == null || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function hasText(value: string | null | undefined): value is string {
  return Boolean(value && value.trim());
}

const ORDER_TYPE_LABELS: Record<string, string> = {
  SALE: "Venta",
  ORDER: "Pedido",
  AGREEMENT: "Convenio",
};

export function orderTypeLabel(orderType: string | null | undefined): string {
  if (!orderType) return "Venta";
  return ORDER_TYPE_LABELS[orderType] ?? orderType;
}

/** Etiqueta del documento según el tipo: no todo es "Boleta". */
const DOCUMENT_LABELS: Record<string, string> = {
  SALE: "Boleta",
  ORDER: "Orden",
  AGREEMENT: "Convenio",
};

export function documentLabelFor(orderType: string | null | undefined): string {
  if (!orderType) return "Boleta";
  return DOCUMENT_LABELS[orderType] ?? "Boleta";
}

/** Ítems del ticket desde los productos de la orden (con modificadores). */
export function buildOrderTicketItems(
  products: ReadonlyArray<OrderTicketProductSource> | null | undefined,
): ThermalTicketItem[] {
  return (products ?? []).map((p) => ({
    quantity: p.quantity ?? 1,
    name: p.product_name ?? "Producto",
    unitPrice: numOrNull(p.unit_price),
    totalPrice: numOrNull(p.total_price),
    discountAmount: numOrNull(p.discount_amount),
    modifiers: (p.modifiers ?? []).map((m) => ({
      name: m.modifier_option_name,
      price: numOrNull(m.surcharge_applied),
    })),
    notes: hasText(p.notes) ? p.notes.trim() : null,
  }));
}

/**
 * Arma los datos del ticket térmico desde una orden confirmada.
 * Úsalo tanto para la impresión post-venta como para reimpresiones.
 */
export function buildOrderTicketData(
  order: OrderTicketSource,
  options: OrderTicketOptions = {},
): ThermalTicketData {
  const deliveryCost = toNumber(order.delivery_cost);
  const driverFee = toNumber(order.driver_fee);
  const discount = toNumber(order.discount_amount);
  const total = toNumber(order.total_amount);
  const zone = hasText(order.delivery_zone) ? order.delivery_zone.trim() : null;
  const address = order.delivery_address ?? order.address ?? null;
  // La zona de despacho completa la dirección cuando existe.
  const deliveryAddress = zone
    ? hasText(address)
      ? `${address.trim()} (${zone})`
      : `Despacho (${zone})`
    : address;

  return {
    businessName: options.businessName ?? null,
    branchName: options.branchName ?? null,
    branchTaxId: options.branchTaxId ?? null,
    branchAddress: options.branchAddress ?? null,
    branchPhone: options.branchPhone ?? null,
    documentLabel: options.documentLabel ?? documentLabelFor(order.order_type),
    orderLabel: options.orderLabel ?? order.order_number ?? "",
    date:
      options.date ??
      new Date().toLocaleString("es-CL", { dateStyle: "short", timeStyle: "short" }),
    stationName: options.stationName ?? null,
    orderType: orderTypeLabel(order.order_type),
    customerName: order.client?.name ?? null,
    tableLabel: order.table ? `Mesa ${order.table}` : null,
    deliveryAddress,
    items: buildOrderTicketItems(order.products),
    discount: discount || null,
    deliveryCost: deliveryCost || null,
    driverFee: driverFee || null,
    total,
    sponsorLine: options.sponsorLine ?? null,
    footerNote: hasText(order.observation) ? order.observation.trim() : null,
  };
}
