/** Normaliza un código de producto: quita caracteres de control y recorta espacios. */
export function normalizeProductCode(value: string): string {
  // Elimina controles ASCII (< 0x20 y 0x7F), como los que agregan lectores de código.
  return value.replace(/[\x00-\x1F\x7F]/g, "").trim();
}
