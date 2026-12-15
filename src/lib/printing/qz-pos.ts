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
/** Caracteres por línea en 80 mm con Font A (12x24) — ancho por defecto. */
export const DEFAULT_TICKET_WIDTH = 48;

export const DEFAULT_POS_PRINTER = "POS-80C";

/** Comandos ESC/POS validados en la impresora de referencia. */
const ESC = {
  init: "\x1B\x40",
  alignLeft: "\x1B\x61\x00",
  alignCenter: "\x1B\x61\x01",
  /** Fija Font A (12x24): define el ancho en caracteres de forma determinista. */
  fontA: "\x1D\x21\x00",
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
  // Font A (12x24) sobre el ancho imprimible del rollo:
  // 80 mm ≈ 576 puntos → 48 caracteres; 58 mm ≈ 384 puntos → 32 caracteres.
  return options.paperWidth === "58" ? 32 : 48;
}

/** Ítem sin columnas de dinero: qty x nombre, modificadores y notas. */
function itemLinesPlain(item: ThermalTicketItem, width: number): string[] {
  const qty = item.quantity || 1;
  const lines: string[] = wrapText(`${qty}x ${item.name}`, width);
  for (const modifier of item.modifiers ?? []) {
    if (!hasText(modifier.name)) continue;
    lines.push(...wrapText(`  + ${modifier.name.trim()}`, width));
  }
  if (hasText(item.notes)) {
    lines.push(...wrapText(`  Nota: ${item.notes.trim()}`, width));
  }
  return lines;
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

  // Encabezado: comercio/sucursal sin repetir el mismo nombre dos veces.
  const headerNames = [data.businessName, data.branchName]
    .filter((v): v is string => hasText(v))
    .map((v) => v.trim())
    .filter((v, i, arr) => arr.findIndex((x) => x.toLowerCase() === v.toLowerCase()) === i);
  for (const name of headerNames) lines.push(centerLine(name, width));
  if (hasText(data.branchTaxId)) lines.push(centerLine(`RUT ${data.branchTaxId.trim()}`, width));
  if (hasText(data.branchAddress)) lines.push(...wrapText(data.branchAddress.trim(), width).map((l) => centerLine(l, width)));
  if (hasText(data.branchPhone)) lines.push(centerLine(`Tel ${data.branchPhone.trim()}`, width));

  // Tipo de documento y folio centrados, como un comprobante de verdad.
  if (hasText(data.documentLabel)) {
    lines.push(centerLine(data.documentLabel.toUpperCase(), width));
    if (hasText(data.orderLabel)) lines.push(centerLine(data.orderLabel.trim(), width));
  } else if (hasText(data.orderLabel)) {
    lines.push(centerLine(data.orderLabel.trim(), width));
  }

  lines.push(separator(width));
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

  // Sin montos por ítem (formato simple del PDF): solo lo comprado.
  for (const item of data.items) lines.push(...itemLinesPlain(item, width));

  lines.push(separator(width));
  if (data.deliveryCost != null && data.deliveryCost > 0) {
    lines.push(...columnsLine("Delivery", formatTicketMoney(data.deliveryCost), width));
  }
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
 * Ticket ESC/POS completo: init + Font A, layout resuelto con espacios
 * (centrado y columnas), total en negrita, feed y corte parcial.
 */
export function buildEscPosTicket(
  data: ThermalTicketData,
  template: ThermalTemplate = "detailed",
  options: ThermalPrintOptions = {},
): string {
  const lines = buildTicketLines(data, template, options);
  const totalLineIndex = lines.findIndex((line) => line.trimStart().startsWith("TOTAL"));

  // Font A + alineación a la izquierda: el layout lo dan los espacios de cada
  // línea (centerLine/columnsLine). Mezclar alignCenter con padding manual hace
  // que la impresora centre otra vez y el título se corra.
  let out = ESC.init + ESC.fontA + ESC.alignLeft;
  lines.forEach((line, index) => {
    if (index === totalLineIndex) {
      out += `${ESC.boldOn}${line}${ESC.boldOff}\n`;
      return;
    }
    out += `${line}\n`;
  });
  out += ESC.feedBeforeCut + ESC.cutPartial;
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
 * Seguridad QZ.
 *
 * Por defecto se usan los endpoints del backend (`QZ_SECURITY_ENDPOINTS`): si
 * responden, la confianza es silenciosa (producción). Si fallan (p. ej. aún no
 * existen en dev), se degrada al diálogo manual de QZ — el usuario acepta y
 * marca "Recordar esta decisión".
 */
export interface QzSecurityOptions {
  /** URL que devuelve el certificado público. `null` fuerza el diálogo manual. */
  certificateUrl?: string | null;
  /** URL que firma `toSign` con SHA512. `null` fuerza el modo sin firma. */
  signUrl?: string | null;
}

export const QZ_SECURITY_ENDPOINTS = {
  certificate: `${API_BASE}/printing/qz/certificate`,
  sign: `${API_BASE}/printing/qz/sign`,
} as const;

/** Nombre que QZ Tray busca en su carpeta de instalación para confiar en el sitio. */
export const QZ_OVERRIDE_FILENAME = "override.crt";

/**
 * Devuelve el PEM limpio solo si es un certificado público (un único bloque
 * CERTIFICATE y nada más). Cualquier otra cosa devuelve `null`, para no
 * ofrecer jamás una descarga con material privado aunque el backend se
 * configure mal.
 */
export function publicCertificatePem(text: string | null | undefined): string | null {
  const pem = (text ?? "").trim();
  if (!pem) return null;
  if (/PRIVATE KEY/i.test(pem)) return null;
  const blocks = pem.match(/-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/g);
  if (!blocks || blocks.length !== 1 || pem !== blocks[0]) return null;
  return `${pem}\n`;
}

/**
 * Descarga el certificado público de Frig como `override.crt`, el archivo que
 * cada PC copia en la carpeta de QZ Tray para que deje de pedir permiso.
 */
export async function downloadQzOverrideCertificate(): Promise<void> {
  if (typeof window === "undefined") {
    throw new Error("La descarga del certificado solo funciona en el navegador.");
  }
  const response = await fetch(QZ_SECURITY_ENDPOINTS.certificate, { credentials: "include" });
  if (!response.ok) {
    throw new Error(`No se pudo obtener el certificado (HTTP ${response.status}).`);
  }
  const pem = publicCertificatePem(await response.text());
  if (!pem) {
    throw new Error("El servidor no devolvió un certificado válido.");
  }
  const url = URL.createObjectURL(new Blob([pem], { type: "application/x-x509-ca-cert" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = QZ_OVERRIDE_FILENAME;
  document.body.appendChild(link);
  link.click();
  link.remove();
  // Firefox cancela la descarga si se revoca en el mismo tick.
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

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

  // Por defecto: endpoints del backend. `null` explícito fuerza modo manual.
  const certificateUrl =
    options.certificateUrl !== undefined
      ? options.certificateUrl?.trim() || null
      : QZ_SECURITY_ENDPOINTS.certificate;
  const signUrl =
    options.signUrl !== undefined
      ? options.signUrl?.trim() || null
      : QZ_SECURITY_ENDPOINTS.sign;

  qz.security.setCertificatePromise((resolve) => {
    if (!certificateUrl) {
      // Modo manual: QZ pide autorización al usuario.
      resolve(null);
      return;
    }
    fetch(certificateUrl, { credentials: "include" })
      .then(async (response) => {
        if (!response.ok) throw new Error(`Certificado QZ: HTTP ${response.status}`);
        resolve(await response.text());
      })
      .catch(() => {
        // Sin backend de firma (dev): degrada al diálogo manual de QZ.
        resolve(null);
      });
  });

  qz.security.setSignaturePromise((toSign) => (resolve) => {
    if (!signUrl) {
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
      .catch(() => {
        // Sin backend de firma: modo no firmado (diálogo de confianza de QZ).
        resolve(undefined);
      });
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

/**
 * Nombres de impresoras instaladas en la PC (según QZ).
 *
 * Una lista vacía NO es error: la conexión con QZ está viva aunque no haya
 * impresoras (p. ej. recién instalado o sin rollo conectado). Solo falla si
 * QZ no se puede contactar.
 */
export async function listQzPrinters(options: QzSecurityOptions = {}): Promise<string[]> {
  const qz = await connectQz(options);
  try {
    const found = await qz.printers.find();
    if (Array.isArray(found)) return found.map(String);
    return found ? [String(found)] : [];
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err ?? "");
    // QZ lanza "No printers found" cuando no hay dispositivos: no es error de conexión.
    if (/no printers|no .*found|empty|not found/i.test(message)) return [];
    throw err;
  }
}

export interface ThermalPrintResult {
  printer: string;
  template: ThermalTemplate;
}

export function friendlyQzError(err: unknown): Error {
  const message = err instanceof Error ? err.message : String(err ?? "");
  if (/websocket|connect|ECONNREFUSED|refused/i.test(message)) {
    return new Error(
      "No se pudo conectar con QZ Tray. Verifica que esté instalado y abierto en esta PC. " +
        "Si la página es HTTPS (producción), el navegador también puede estar bloqueando el " +
        "acceso a la red local: revisa el icono a la izquierda de la barra de direcciones y " +
        "permite el acceso a dispositivos locales.",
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
        { quantity: 1, name: "Ancho 48 caracteres (80mm)", totalPrice: 0 },
      ],
      total: 0,
      footerNote: "Feed y corte configurados",
    },
    printerName,
    { template: "compact", ...options },
  );
}
