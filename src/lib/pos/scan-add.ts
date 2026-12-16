import { findExactCodeMatch } from "@/lib/pos/product-search";

export type ScanResolution<T> =
  | { status: "found"; product: T }
  | { status: "not_found"; code: string };

/** Resuelve un código leído: un único producto con ese código exacto, o no encontrado. */
export function resolveScan<T extends { code?: string | null }>(
  candidates: T[],
  code: string,
): ScanResolution<T> {
  const product = findExactCodeMatch(candidates, code);
  return product ? { status: "found", product } : { status: "not_found", code };
}

/** Cantidad total de un producto en el carrito (todas sus líneas). */
export function cartQuantityOf(
  items: { product: { id: number }; quantity: number }[],
  productId: number,
): number {
  return items.reduce((sum, i) => (i.product.id === productId ? sum + i.quantity : sum), 0);
}

/** URL para crear un producto con el código ya cargado. */
export function createProductUrl(code: string): string {
  return `/products?new_code=${encodeURIComponent(code)}`;
}
