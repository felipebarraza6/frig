/**
 * Formato de las cifras públicas de la landing. Funciones puras para poder
 * probarlas sin DOM: la landing solo pinta lo que salga de aquí.
 */

/**
 * Muro de clientes con nombre o logo. Apagado: mostrar un negocio en la
 * landing necesita el permiso de ese cliente. La API de cifras no devuelve
 * nombres; cuando haya permisos, se listan aquí a mano y se enciende.
 */
export const LANDING_CLIENT_WALL: {
  enabled: boolean;
  items: { name: string; logo?: string }[];
} = {
  enabled: false,
  items: [],
};

const NUMBER = new Intl.NumberFormat("es-CL");

/** 1234 → "1.234"; 15400 → "15,4 mil"; 2300000 → "2,3 millones". */
export function formatStatCount(value: number): string {
  const n = Math.max(0, Math.round(value));
  if (n >= 1_000_000) {
    const m = Math.floor(n / 100_000) / 10;
    return `${m.toLocaleString("es-CL")} ${m === 1 ? "millón" : "millones"}`;
  }
  if (n >= 10_000) {
    const k = Math.floor(n / 100) / 10;
    return `${k.toLocaleString("es-CL")} mil`;
  }
  return NUMBER.format(n);
}

const MONTHS = [
  "enero", "febrero", "marzo", "abril", "mayo", "junio",
  "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
];

/** "2025-03-01" → "marzo de 2025"; null o inválido → "". */
export function formatStatSince(since: string | null | undefined): string {
  const match = since ? /^(\d{4})-(\d{2})/.exec(since) : null;
  if (!match) return "";
  const month = MONTHS[Number(match[2]) - 1];
  return month ? `${month} de ${match[1]}` : "";
}

/** Hace cuánto se calcularon las cifras, en palabras simples. */
export function formatStatUpdated(updatedAt: string | null | undefined, now: Date = new Date()): string {
  const then = updatedAt ? new Date(updatedAt).getTime() : NaN;
  if (Number.isNaN(then)) return "";
  const minutes = Math.max(0, Math.round((now.getTime() - then) / 60_000));
  if (minutes < 2) return "actualizado recién";
  if (minutes < 60) return `actualizado hace ${minutes} min`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `actualizado hace ${hours} h`;
  const days = Math.round(hours / 24);
  return `actualizado hace ${days} ${days === 1 ? "día" : "días"}`;
}
