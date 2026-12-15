import {
  fetchPurchaseOrder,
  markPurchaseOrderCompleted,
  receivePurchaseOrderItem,
  updatePurchaseOrderReceivedQuantities,
  type PurchaseOrder,
} from "./suppliers";

/** Fila del modal de recepción: cantidad pedida, ya recibida y a recibir ahora. */
export interface ReceiveRow {
  id: number;
  supplier_product: number | null;
  name: string;
  ordered: number;
  received: number;
  delta: string;
}

export interface ReceivePurchaseOrderResult {
  order: PurchaseOrder;
  /** Ítems recibidos sin producto de inventario vinculado: no suman stock. */
  warnings: string[];
}

/**
 * Recibir una OC: registrar cantidades (totales por ítem) y cerrar la orden si
 * quedó todo recibido.
 *
 * El backend carga stock al recibir: update_received_quantities crea un
 * movimiento IN/PURCHASE por la diferencia de cada ítem con producto de
 * inventario vinculado (referencia a la OC, usuario y auditoría de recepción).
 * Acá NO se crea otro movimiento, o la mercadería entra dos veces. Los ítems
 * sin producto vinculado se devuelven como aviso.
 *
 * Sin transiciones de estado por PATCH: el backend solo permite editar
 * órdenes en DRAFT. El cierre a RECEIVED usa mark_completed
 * (CONFIRMED/PARTIAL_RECEIVED) o receive del ítem (DRAFT/SENT).
 */
export async function receivePurchaseOrder(
  orderId: string,
  rows: ReceiveRow[],
  productBySupplierProduct: ReadonlyMap<number, unknown>,
): Promise<ReceivePurchaseOrderResult> {
  const warnings: string[] = [];
  const updates: Record<string, number> = {};

  for (const row of rows) {
    const maxDelta = Math.max(0, row.ordered - row.received);
    const delta = Math.min(Math.max(0, Math.floor(Number(row.delta) || 0)), maxDelta);
    if (delta <= 0) continue;
    updates[String(row.id)] = row.received + delta;
    const productId =
      row.supplier_product !== null ? productBySupplierProduct.get(row.supplier_product) : null;
    if (!productId) warnings.push(row.name);
  }
  if (Object.keys(updates).length === 0) {
    throw new Error("Ingresa al menos una cantidad mayor que 0.");
  }

  // 1) Cantidades recibidas (el backend registra aquí la entrada a bodega).
  let result = await updatePurchaseOrderReceivedQuantities(orderId, updates);

  // 2) Cierre a RECEIVED si ya no queda nada pendiente.
  const allReceived = result.items.every(
    (it) => Number(it.quantity_received ?? 0) >= Number(it.quantity_ordered),
  );
  if (allReceived && result.status !== "RECEIVED" && result.status !== "COMPLETED") {
    if (result.status === "CONFIRMED" || result.status === "PARTIAL_RECEIVED") {
      result = await markPurchaseOrderCompleted(orderId);
    } else {
      const first = result.items.find((it) => Number(it.quantity_ordered) > 0);
      if (first) {
        await receivePurchaseOrderItem(first.id, Number(first.quantity_ordered));
        result = await fetchPurchaseOrder(orderId);
      }
    }
  }

  return { order: result, warnings };
}
