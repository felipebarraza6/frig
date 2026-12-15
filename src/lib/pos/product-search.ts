import { normalizeProductCode } from "@/lib/products/code";

/** Alias para normalizar códigos leídos por escáner en el POS. */
export const normalizeScan = normalizeProductCode;

/** Indica si un producto coincide con la búsqueda por nombre o código. */
export function matchesPosProductQuery(
  product: { name: string; code?: string | null },
  query: string,
): boolean {
  const q = normalizeProductCode(query).toLowerCase();
  if (!q) return true;
  if (product.name.toLowerCase().includes(q)) return true;
  const code = normalizeProductCode(product.code ?? "").toLowerCase();
  return code.includes(q);
}

/** Devuelve el producto cuyo código coincide exactamente, solo si hay un único match. */
export function findExactCodeMatch<T extends { code?: string | null }>(
  products: T[],
  query: string,
): T | null {
  const q = normalizeProductCode(query).toLowerCase();
  if (!q) return null;
  const matches = products.filter(
    (p) => normalizeProductCode(p.code ?? "").toLowerCase() === q,
  );
  return matches.length === 1 ? matches[0] : null;
}
