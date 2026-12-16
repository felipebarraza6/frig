import type { LucideIcon } from "lucide-react";
import { normalizeSearchText } from "@/lib/keyboard";

export interface CommandPaletteItem {
  /** Ruta a la que navega. Vacío si es una acción. */
  href: string;
  label: string;
  group?: string;
  icon?: LucideIcon;
  description?: string;
  /** Palabras extra para encontrar el ítem (sinónimos, nombres viejos). */
  keywords?: string[];
  action?: () => void;
}

interface MenuGroupLike {
  title: string;
  items: { href: string; label: string; icon?: LucideIcon; description?: string }[];
}

/** Sinónimos por ruta: lo que la gente escribe y no está en la etiqueta. */
const ROUTE_KEYWORDS: Record<string, string[]> = {
  "/dashboard": ["inicio", "resumen", "kpi"],
  "/pos": ["vender", "venta", "terminal", "cobrar"],
  "/cash-register": ["arqueo", "apertura", "cierre", "turno"],
  "/sales": ["boletas", "pedidos", "órdenes", "historial"],
  "/quotations": ["presupuesto", "cotizar"],
  "/kds": ["cocina", "comandas", "pantalla de cocina"],
  "/tables": ["salón", "garzón"],
  "/tables/map": ["plano", "salón 3d", "planta"],
  "/products": ["catálogo", "carta", "artículos"],
  "/inventory": ["stock", "existencias"],
  "/warehouses": ["bodega", "recintos"],
  "/purchase-orders": ["compras", "oc"],
  "/suppliers": ["proveedor"],
  "/customers": ["crm", "cliente"],
  "/reports/sales": ["informe", "reporte", "estadísticas"],
  "/tax-documents": ["boleta electrónica", "factura", "sii"],
  "/users": ["equipo", "personal", "permisos", "roles"],
  "/settings/modules": ["configuración", "ajustes", "activar"],
  "/help": ["ayuda", "documentación", "guías", "manual"],
  "/support": ["problema", "feedback", "ticket"],
  "/profile": ["perfil", "cuenta", "suscripción", "plan"],
};

/**
 * Convierte los grupos visibles del menú en ítems de la paleta.
 * Operaciones primero (lo que más se usa en el local), luego el resto en su orden.
 * Los grupos ya vienen filtrados por rol, así la paleta respeta los mismos permisos.
 */
export function menuGroupsToPaletteItems(groups: MenuGroupLike[]): CommandPaletteItem[] {
  const isOps = (g: MenuGroupLike) => g.title.toLowerCase() === "operaciones";
  const ordered = [...groups.filter(isOps), ...groups.filter((g) => !isOps(g))];
  const seen = new Set<string>();
  const items: CommandPaletteItem[] = [];
  for (const group of ordered) {
    for (const item of group.items) {
      if (seen.has(item.href)) continue;
      seen.add(item.href);
      items.push({
        href: item.href,
        label: item.label,
        group: isOps(group) ? "Operaciones" : group.title,
        icon: item.icon,
        description: item.description,
        keywords: ROUTE_KEYWORDS[item.href],
      });
    }
  }
  return items;
}

/** Puntaje difuso de `query` contra `text` (ambos ya normalizados). 0 = no calza. */
export function fuzzyScore(query: string, text: string): number {
  if (!query) return 0;
  if (text.includes(query)) {
    const wordStart = text.startsWith(query) || text.includes(` ${query}`);
    return 100 + (text.startsWith(query) ? 50 : wordStart ? 25 : 0);
  }

  let qi = 0;
  let score = 0;
  let prevMatch = false;
  let wordStart = true;

  for (let li = 0; li < text.length && qi < query.length; li++) {
    if (text[li] === " ") {
      wordStart = true;
      prevMatch = false;
      continue;
    }
    if (text[li] === query[qi]) {
      score += prevMatch ? 10 : 1;
      if (wordStart) score += 15;
      prevMatch = true;
      qi++;
    } else {
      prevMatch = false;
    }
    wordStart = false;
  }

  return qi === query.length ? score : 0;
}

/**
 * Busca en etiqueta (peso alto), sinónimos, descripción y grupo.
 * Ignora mayúsculas y tildes: "configuracion" encuentra "Configuración".
 */
export function searchPaletteItems(
  items: CommandPaletteItem[],
  query: string,
  limit = 20,
): CommandPaletteItem[] {
  const q = normalizeSearchText(query.trim());
  if (!q) return items;
  return items
    .map((item, index) => {
      const label = fuzzyScore(q, normalizeSearchText(item.label)) * 3;
      const keywords = Math.max(
        0,
        ...(item.keywords ?? []).map((k) => fuzzyScore(q, normalizeSearchText(k)) * 2),
      );
      // En textos largos solo cuenta la coincidencia literal: el difuso
      // encontraría casi cualquier consulta corta dentro de una descripción.
      const rest = normalizeSearchText(`${item.description ?? ""} ${item.group ?? ""}`).includes(q)
        ? 60
        : 0;
      return { item, index, score: Math.max(label, keywords, rest) };
    })
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .slice(0, limit)
    .map((r) => r.item);
}
