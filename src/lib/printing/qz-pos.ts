/**
 * Impresión térmica directa (ESC/POS RAW) vía QZ Tray.
 *
 * Diseño:
 * - Backend = fuente de verdad de la venta; este módulo solo formatea e imprime.
 * - El navegador habla con QZ Tray (agente local en la PC del POS) por WebSocket.
 * - Nunca se usa la impresora predeterminada del sistema: se imprime por nombre.
 * - El ticket se construye como líneas de texto de ancho fijo y luego se
 *   envuelve en comandos ESC/POS (init, alineación, negrita, feed y corte).
 *
 * El módulo es client-only: `qz-tray` se importa dinámicamente para no romper
 * el render en servidor / el export estático.
 */
import { API_BASE } from "@/lib/api/base";

/** Plantillas de ticket soportadas. */
export type ThermalTemplate = "detailed" | "compact";

/** Ancho de papel soportado (58 mm queda preparado para futuro). */
export type ThermalPaperWidth = "80" | "58";

/** Ancho en caracteres por defecto. Validado en POS-80C de 80 mm. */
export const DEFAULT_TICKET_WIDTH = 32;

export const DEFAULT_POS_PRINTER = "POS-80C";

/** Comandos ESC/POS validados en la impresora de referencia. */
const ESC = {
  init: "\x1B\x40",
  alignLeft: "\x1B\x61\x00",
  alignCenter: "\x1B\x61\x01",
  boldOn: "\x1B\x45\x01",
  boldOff: "\x1B\x45\x00",
  feedBeforeCut: "\x1B\x64\x05",
  cutPartial: "\x1D\x56\x42\x10",
} as const;

export interface ThermalTicketModifier {
  name: string;
  price?: number | null;
}

export interface ThermalTicketItem {
  quantity: number;
  name: string;
  unitPrice?: number | null;
  totalPrice?: number | null;
  discountAmount?: number | null;
  modifiers?: ThermalTicketModifier[];
  notes?: string | null;
}

export interface ThermalTicketPayment {
  method: string;
  amount: number;
}

/**
 * Datos del ticket. Todos los campos opcionales degradan sin imprimir
 * "null"/"undefined": la línea simplemente se omite.
 */
export interface ThermalTicketData {
  businessName?: string | null;
  branchName?: string | null;
  branchTaxId?: string | null;
  branchAddress?: string | null;
  branchPhone?: string | null;
  /** Etiqueta del documento: "Boleta", "Ticket", "Comanda"… */
  documentLabel?: string | null;
  orderLabel: string;
  date: string;
  stationName?: string | null;
  cashierName?: string | null;
  orderType?: string | null;
  customerName?: string | null;
  tableLabel?: string | null;
  deliveryAddress?: string | null;
  items: ThermalTicketItem[];
  subtotal?: number | null;
  discount?: number | null;
  deliveryCost?: number | null;
  driverFee?: number | null;
  total?: number | null;
  payments?: ThermalTicketPayment[];
  change?: number | null;
  sponsorLine?: string | null;
  footerNote?: string | null;
}

export interface ThermalPrintOptions {
  template?: ThermalTemplate;
  paperWidth?: ThermalPaperWidth;
  /** Ancho en caracteres; si se omite se deriva del papel. */
  width?: number;
}

/* -------------------------------------------------------------------------- */
/* Texto                                                                      */
/* -------------------------------------------------------------------------- */

function hasText(value: string | null | undefined): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

/** Normaliza a caracteres imprimibles en CP858 (sin tildes ni símbolos raros). */
export function normalizeText(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[“”„]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/[–—]/g, "-")
    .replace(/[×✕]/g, "x")
    .replace(/[^\x20-\x7E\n]/g, "");
}

export function formatTicketMoney(value: number | null | undefined): string {
  if (value == null || Number.isNaN(value)) return "";
  return `$${Math.round(value).toLocaleString("es-CL")}`;
}

function wrapText(text: string, width: number): string[] {
  const clean = normalizeText(text).trim();
  if (!clean) return [];
  if (clean.length <= width) return [clean];
  const words = clean.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    if (!current) {
      current = word;
    } else if (current.length + 1 + word.length <= width) {
      current += ` ${word}`;
    } else {
      lines.push(current);
      current = word;
    }
    // Palabra más larga que el ancho: se corta.
    while (current.length > width) {
      lines.push(current.slice(0, width));
      current = current.slice(width);
    }
  }
  if (current) lines.push(current);
  return lines.length > 0 ? lines : [clean.slice(0, width)];
}

function centerLine(text: string, width: number): string {
  const clean = normalizeText(text).trim().slice(0, width);
  const pad = Math.max(0, Math.floor((width - clean.length) / 2));
  return " ".repeat(pad) + clean;
}

/** Izquierda + derecha en la misma línea; si no cabe, la derecha baja. */
function columnsLine(left: string, right: string, width: number): string[] {
  const l = normalizeText(left).trim();
  const r = normalizeText(right).trim();
  if (!r) return wrapText(l, width);
  if (!l) return [" ".repeat(Math.max(0, width - r.length)) + r.slice(0, width)];
  const spaceForLeft = width - r.length - 1;
  if (spaceForLeft < 10) {
    return [...wrapText(l, width), " ".repeat(Math.max(0, width - r.length)) + r];
  }
  const leftLines = wrapText(l, spaceForLeft);
  const first = leftLines[0] ?? "";
  const padding = " ".repeat(Math.max(1, width - first.length - r.length));
  const rest = leftLines.slice(1).map((line) => line);
  return [`${first}${padding}${r}`, ...rest];
}

function separator(width: number): string {
  return "-".repeat(width);
}

/* -------------------------------------------------------------------------- */
/* Plantillas                                                                 */
/* -------------------------------------------------------------------------- */

export function resolveTicketWidth(options: ThermalPrintOptions = {}): number {
  if (options.width && options.width > 0) return Math.floor(options.width);
  // 80 mm y 58 mm se validaron a 32 caracteres; el parámetro queda abierto.
  return DEFAULT_TICKET_WIDTH;
}

function itemLines(item: ThermalTicketItem, width: number): string[] {
  const qty = item.quantity || 1;
  const right = item.totalPrice != null ? formatTicketMoney(item.totalPrice) : "";
  const lines: string[] = columnsLine(`${qty}x ${item.name}`, right, width);
  for (const modifier of item.modifiers ?? []) {
    if (!hasText(modifier.name)) continue;
    const extra = modifier.price != null && modifier.price > 0 ? ` (${formatTicketMoney(modifier.price)})` : "";
    lines.push(...wrapText(`  + ${modifier.name}${extra}`, width));
  }
  if (hasText(item.notes)) {
    lines.push(...wrapText(`  Nota: ${item.notes.trim()}`, width));
  }
  if (item.discountAmount != null && item.discountAmount > 0) {
    lines.push(...wrapText(`  Desc: -${formatTicketMoney(item.discountAmount)}`, width));
  }
  return lines;
}

/** Ticket detallado: comprobante completo para cliente / registro interno. */
export function buildDetailedLines(data: ThermalTicketData, width = DEFAULT_TICKET_WIDTH): string[] {
  const lines: string[] = [];

  if (hasText(data.businessName)) lines.push(centerLine(data.businessName, width));
  if (hasText(data.branchName)) lines.push(centerLine(data.branchName, width));
  if (hasText(data.branchTaxId)) lines.push(centerLine(`RUT ${data.branchTaxId.trim()}`, width));
  if (hasText(data.branchAddress)) lines.push(...wrapText(data.branchAddress.trim(), width).map((l) => centerLine(l, width)));
  if (hasText(data.branchPhone)) lines.push(centerLine(`Tel ${data.branchPhone.trim()}`, width));

  lines.push(separator(width));
  if (hasText(data.documentLabel)) lines.push(centerLine(data.documentLabel.toUpperCase(), width));

  lines.push(...columnsLine("Folio", data.orderLabel, width));
  lines.push(...columnsLine("Fecha", data.date, width));
  if (hasText(data.stationName)) lines.push(...columnsLine("Caja", data.stationName.trim(), width));
  if (hasText(data.cashierName)) lines.push(...columnsLine("Cajero", data.cashierName.trim(), width));
  if (hasText(data.orderType)) lines.push(...columnsLine("Tipo", data.orderType.trim(), width));
  if (hasText(data.tableLabel)) lines.push(...columnsLine("Mesa", data.tableLabel.trim(), width));
  if (hasText(data.customerName)) lines.push(...columnsLine("Cliente", data.customerName.trim(), width));
  if (hasText(data.deliveryAddress)) lines.push(...wrapText(`Direccion: ${data.deliveryAddress.trim()}`, width));

  lines.push(separator(width));
  for (const item of data.items) lines.push(...itemLines(item, width));
  lines.push(separator(width));

  if (data.subtotal != null && data.subtotal > 0) {
    lines.push(...columnsLine("Subtotal", formatTicketMoney(data.subtotal), width));
  }
  if (data.discount != null && data.discount > 0) {
    lines.push(...columnsLine("Descuento", `-${formatTicketMoney(data.discount)}`, width));
  }
  if (data.deliveryCost != null && data.deliveryCost > 0) {
    lines.push(...columnsLine("Delivery", formatTicketMoney(data.deliveryCost), width));
  }
  if (data.driverFee != null && data.driverFee > 0) {
    lines.push(...columnsLine("Tarifa conductor", formatTicketMoney(data.driverFee), width));
  }
  if (data.total != null) {
    lines.push(...columnsLine("TOTAL", formatTicketMoney(data.total), width));
  }

  if (data.payments && data.payments.length > 0) {
    lines.push(separator(width));
    lines.push(...columnsLine("Pagos", "", width));
    for (const payment of data.payments) {
      if (!hasText(payment.method)) continue;
      lines.push(...columnsLine(payment.method.trim(), formatTicketMoney(payment.amount), width));
    }
    if (data.change != null) {
      lines.push(...columnsLine("Vuelto", formatTicketMoney(data.change), width));
    }
  }

  lines.push(separator(width));
  lines.push(centerLine(data.footerNote?.trim() || "Gracias por su compra", width));
  if (hasText(data.sponsorLine)) lines.push(centerLine(data.sponsorLine.trim(), width));

  return lines;
}

/** Comprobante compacto: operativo, corto, ideal para cocina o ahorro de papel. */
export function buildCompactLines(data: ThermalTicketData, width = DEFAULT_TICKET_WIDTH): string[] {
  const lines: string[] = [];

  const shortName = hasText(data.branchName) ? data.branchName.trim() : hasText(data.businessName) ? data.businessName.trim() : "";
  if (shortName) lines.push(centerLine(shortName, width));
  lines.push(separator(width));
  lines.push(...columnsLine(`Orden ${data.orderLabel}`, data.date, width));
  if (hasText(data.tableLabel)) lines.push(...columnsLine("Mesa", data.tableLabel.trim(), width));
  if (hasText(data.orderType)) lines.push(...columnsLine("Tipo", data.orderType.trim(), width));
  lines.push(separator(width));

  for (const item of data.items) lines.push(...itemLines(item, width));

  lines.push(separator(width));
  if (data.total != null) lines.push(...columnsLine("TOTAL", formatTicketMoney(data.total), width));
  lines.push(separator(width));
  lines.push(centerLine(data.footerNote?.trim() || "Gracias", width));
  if (hasText(data.sponsorLine)) lines.push(centerLine(data.sponsorLine.trim(), width));

  return lines;
}

export function buildTicketLines(
  data: ThermalTicketData,
  template: ThermalTemplate = "detailed",
  options: ThermalPrintOptions = {},
): string[] {
  const width = resolveTicketWidth(options);
  return template === "compact" ? buildCompactLines(data, width) : buildDetailedLines(data, width);
}

/**
 * Texto plano del ticket (sin comandos ESC/POS). Útil para vista previa en
 * pantalla: muestra exactamente lo que se imprimirá en el papel.
 */
export function renderTicketText(
  data: ThermalTicketData,
  template: ThermalTemplate = "detailed",
  options: ThermalPrintOptions = {},
): string {
  return buildTicketLines(data, template, options).join("\n");
}

/**
 * Ticket ESC/POS completo: init, encabezado centrado, cuerpo alineado a la
 * izquierda, total en negrita, feed y corte parcial.
 */
export function buildEscPosTicket(
  data: ThermalTicketData,
  template: ThermalTemplate = "detailed",
  options: ThermalPrintOptions = {},
): string {
  const width = resolveTicketWidth(options);
  const lines = buildTicketLines(data, template, options);
  const totalLineIndex = lines.findIndex((line) => line.startsWith("TOTAL"));

  let out = ESC.init + ESC.alignCenter;
  let bodyStarted = false;
  lines.forEach((line, index) => {
    if (!bodyStarted) {
      out += `${line}\n`;
      // El separador cierra el encabezado centrado.
      if (line === separator(width)) {
        out += ESC.alignLeft;
        bodyStarted = true;
      }
      return;
    }
    if (index === totalLineIndex) {
      out += `${ESC.boldOn}${line}${ESC.boldOff}\n`;
      return;
    }
    out += `${line}\n`;
  });
  out += ESC.alignCenter + "\n" + ESC.feedBeforeCut + ESC.cutPartial;
  return out;
}

/* -------------------------------------------------------------------------- */
/* Configuración local (fallback mientras la estación no tenga config en DB)  */
/* -------------------------------------------------------------------------- */

const STORAGE_KEYS = {
  printer: "frig.pos-thermal-printer",
  autoPrint: "frig.pos-thermal-autoprint",
  template: "frig.pos-thermal-template",
} as const;

function readStorage(key: string): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(key: string, value: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // localStorage bloqueado: la impresión sigue funcionando en memoria.
  }
}

export function readThermalPrinter(): string {
  return readStorage(STORAGE_KEYS.printer) || DEFAULT_POS_PRINTER;
}

export function writeThermalPrinter(name: string): void {
  writeStorage(STORAGE_KEYS.printer, name.trim() || DEFAULT_POS_PRINTER);
}

export function readThermalAutoPrint(): boolean {
  return readStorage(STORAGE_KEYS.autoPrint) === "1";
}

export function writeThermalAutoPrint(enabled: boolean): void {
  writeStorage(STORAGE_KEYS.autoPrint, enabled ? "1" : "0");
}

export function readThermalTemplate(): ThermalTemplate {
  return readStorage(STORAGE_KEYS.template) === "compact" ? "compact" : "detailed";
}

export function writeThermalTemplate(template: ThermalTemplate): void {
  writeStorage(STORAGE_KEYS.template, template);
}

/* -------------------------------------------------------------------------- */
/* QZ Tray                                                                    */
/* -------------------------------------------------------------------------- */

type QzModule = typeof import("qz-tray");
type Qz = QzModule["default"];

let qzPromise: Promise<Qz> | null = null;
let securityConfigured = false;

/**
 * Seguridad QZ. Sin backend de firma, QZ muestra un diálogo y el usuario debe
 * aceptar "Recordar esta decisión" (modo MVP/validación).
 * En producción se configuran los endpoints de certificado y firma.
 */
export interface QzSecurityOptions {
  /** URL que devuelve el certificado público (`digital-certificate.txt`). */
  certificateUrl?: string | null;
  /** URL que firma `toSign` con SHA512 y devuelve `{ signature }`. */
  signUrl?: string | null;
}

export const QZ_SECURITY_ENDPOINTS = {
  certificate: `${API_BASE}/printing/qz/certificate`,
  sign: `${API_BASE}/printing/qz/sign`,
} as const;

async function loadQz(): Promise<Qz> {
  if (typeof window === "undefined") {
    throw new Error("QZ Tray solo está disponible en el navegador.");
  }
  if (!qzPromise) {
    qzPromise = import("qz-tray").then((mod) => {
      const candidate = (mod as { default?: Qz }).default ?? (mod as unknown as Qz);
      if (!candidate?.websocket) throw new Error("No se pudo cargar la librería de QZ Tray.");
      return candidate;
    });
  }
  return qzPromise;
}

function configureSecurity(qz: Qz, options: QzSecurityOptions): void {
  if (securityConfigured) return;
  qz.security.setSignatureAlgorithm("SHA512");

  const certificateUrl = options.certificateUrl?.trim() || null;
  const signUrl = options.signUrl?.trim() || null;

  qz.security.setCertificatePromise((resolve, reject) => {
    if (!certificateUrl) {
      // Sin certificado: QZ pide autorización manual al usuario.
      resolve(null);
      return;
    }
    fetch(certificateUrl, { credentials: "include" })
      .then(async (response) => {
        if (!response.ok) throw new Error(`Certificado QZ: HTTP ${response.status}`);
        resolve(await response.text());
      })
      .catch(reject);
  });

  qz.security.setSignaturePromise((toSign) => (resolve, reject) => {
    if (!signUrl) {
      // Sin firma: QZ acepta el modo no firmado tras el diálogo de confianza.
      resolve(undefined);
      return;
    }
    fetch(signUrl, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ request: toSign }),
    })
      .then(async (response) => {
        if (!response.ok) throw new Error(`Firma QZ: HTTP ${response.status}`);
        const payload = (await response.json()) as { signature?: string };
        resolve(payload.signature);
      })
      .catch(reject);
  });

  securityConfigured = true;
}

/** Carga QZ y deja la conexión lista. Devuelve la instancia para reutilizar. */
export async function connectQz(options: QzSecurityOptions = {}): Promise<Qz> {
  const qz = await loadQz();
  configureSecurity(qz, options);
  if (!qz.websocket.isActive()) {
    await qz.websocket.connect();
  }
  return qz;
}

/** `true` si QZ Tray está abierto y la conexión WebSocket activa. */
export async function isQzConnected(): Promise<boolean> {
  try {
    const qz = await loadQz();
    return qz.websocket.isActive();
  } catch {
    return false;
  }
}

/** Nombres de impresoras instaladas en la PC (según QZ). */
export async function listQzPrinters(options: QzSecurityOptions = {}): Promise<string[]> {
  const qz = await connectQz(options);
  const found = await qz.printers.find();
  if (Array.isArray(found)) return found.map(String);
  return found ? [String(found)] : [];
}

export interface ThermalPrintResult {
  printer: string;
  template: ThermalTemplate;
}

function friendlyQzError(err: unknown): Error {
  const message = err instanceof Error ? err.message : String(err ?? "");
  if (/websocket|connect|ECONNREFUSED|refused/i.test(message)) {
    return new Error(
      "No se pudo conectar con QZ Tray. Verifica que esté instalado y abierto en esta PC.",
    );
  }
  if (/printer|not found|no such/i.test(message)) {
    return new Error("No se encontró la impresora configurada. Revisa el nombre exacto en Windows.");
  }
  return new Error(message || "No se pudo imprimir en la térmica.");
}

/** Imprime el ticket en la impresora indicada (por nombre, sin tocar la predeterminada). */
export async function printThermalTicket(
  data: ThermalTicketData,
  printerName: string,
  options: ThermalPrintOptions & QzSecurityOptions = {},
): Promise<ThermalPrintResult> {
  const printer = printerName?.trim() || readThermalPrinter();
  const template = options.template ?? readThermalTemplate();
  try {
    const qz = await connectQz(options);
    const config = qz.configs.create(printer, { encoding: "CP858" });
    const payload = buildEscPosTicket(data, template, options);
    await qz.print(config, [{ type: "raw", format: "plain", data: payload }]);
    return { printer, template };
  } catch (err) {
    throw friendlyQzError(err);
  }
}

/** Imprime un ticket de prueba con los parámetros validados (feed + corte). */
export async function testThermalPrint(
  printerName: string,
  options: ThermalPrintOptions & QzSecurityOptions = {},
): Promise<ThermalPrintResult> {
  const now = new Date().toLocaleString("es-CL", { dateStyle: "short", timeStyle: "short" });
  return printThermalTicket(
    {
      businessName: "FRIG",
      branchName: "Prueba de impresión",
      documentLabel: "Ticket de prueba",
      orderLabel: "TEST",
      date: now,
      items: [
        { quantity: 1, name: "Impresión térmica OK", totalPrice: 0 },
        { quantity: 1, name: "Ancho 32 caracteres", totalPrice: 0 },
      ],
      total: 0,
      footerNote: "Feed y corte configurados",
    },
    printerName,
    { template: "compact", ...options },
  );
}
