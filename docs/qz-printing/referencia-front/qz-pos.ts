import qz from "qz-tray";

export const DEFAULT_POS_PRINTER = "POS-80C";
const PRINTER_STORAGE_KEY = "frig.pos-thermal-printer";
const AUTO_PRINT_STORAGE_KEY = "frig.pos-thermal-autoprint";

export type ThermalTicketItem = {
  quantity: number;
  name: string;
  modifiers?: { name: string }[];
  notes?: string | null;
  unitPrice?: number;
  totalPrice?: number;
};

export type ThermalTicketData = {
  branchName?: string;
  orderLabel: string;
  date: string;
  items: ThermalTicketItem[];
  total?: number;
  sponsorLine?: string | null;
};

export function readPosThermalPrinter(): string {
  if (typeof window === "undefined") return DEFAULT_POS_PRINTER;
  try { return window.localStorage.getItem(PRINTER_STORAGE_KEY) || DEFAULT_POS_PRINTER; } catch { return DEFAULT_POS_PRINTER; }
}

export function writePosThermalPrinter(name: string): void {
  if (typeof window === "undefined") return;
  try { window.localStorage.setItem(PRINTER_STORAGE_KEY, name || DEFAULT_POS_PRINTER); } catch {}
}

export function readPosThermalAutoPrint(): boolean {
  if (typeof window === "undefined") return false;
  try { return window.localStorage.getItem(AUTO_PRINT_STORAGE_KEY) === "1"; } catch { return false; }
}

export function writePosThermalAutoPrint(enabled: boolean): void {
  if (typeof window === "undefined") return;
  try { window.localStorage.setItem(AUTO_PRINT_STORAGE_KEY, enabled ? "1" : "0"); } catch {}
}

let securityConfigured = false;
function ensureQzSecurity() {
  if (securityConfigured) return;
  qz.security.setCertificatePromise((resolve: (v: string | null) => void) => resolve(null));
  qz.security.setSignatureAlgorithm("SHA512");
  qz.security.setSignaturePromise((_toSign: string) => (resolve: (v?: string) => void) => resolve());
  securityConfigured = true;
}

export async function connectQz(): Promise<void> {
  ensureQzSecurity();
  if (!qz.websocket.isActive()) await qz.websocket.connect();
}

function formatMoney(value?: number): string {
  if (value == null || Number.isNaN(value)) return "";
  return `$${Math.round(value).toLocaleString("es-CL")}`;
}

function normalizeText(text: string): string {
  return text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^\x20-\x7E\n]/g, "");
}

function wrapLine(text: string, width = 32): string[] {
  const clean = normalizeText(text);
  if (clean.length <= width) return [clean];
  const words = clean.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    if (!current) current = word;
    else if ((current + " " + word).length <= width) current += " " + word;
    else { lines.push(current); current = word; }
  }
  if (current) lines.push(current);
  return lines.length ? lines : [clean.slice(0, width)];
}

function lineItem(name: string, right = "", width = 32): string {
  const left = normalizeText(name);
  const r = normalizeText(right);
  if (!r) return wrapLine(left, width).join("\n") + "\n";
  const space = width - r.length - 1;
  if (space <= 8) return wrapLine(left, width).join("\n") + "\n" + " ".repeat(Math.max(0, width - r.length)) + r + "\n";
  const leftLines = wrapLine(left, space);
  const first = leftLines[0] ?? "";
  let out = first + " ".repeat(Math.max(1, width - first.length - r.length)) + r + "\n";
  for (const extra of leftLines.slice(1)) out += extra + "\n";
  return out;
}

export function buildEscPosTicket(data: ThermalTicketData): string {
  const width = 32;
  const sep = "-".repeat(width) + "\n";
  let out = "\x1B\x40\x1B\x61\x01";
  out += normalizeText(data.branchName || "TICKET").slice(0, width) + "\n";
  out += "\x1B\x61\x00" + sep;
  out += lineItem(`Orden: ${data.orderLabel}`, "", width);
  out += lineItem(`Fecha: ${data.date}`, "", width);
  out += sep;
  for (const item of data.items) {
    const qty = item.quantity || 1;
    const right = item.totalPrice != null ? formatMoney(item.totalPrice) : "";
    out += lineItem(`${qty}x ${item.name}`, right, width);
    for (const mod of item.modifiers ?? []) out += wrapLine(`  + ${mod.name}`, width).join("\n") + "\n";
    if (item.notes) out += wrapLine(`  Nota: ${item.notes}`, width).join("\n") + "\n";
  }
  out += sep;
  if (data.total != null) {
    out += "\x1B\x45\x01" + lineItem("TOTAL", formatMoney(data.total), width) + "\x1B\x45\x00";
  }
  if (data.sponsorLine) {
    out += "\n\x1B\x61\x01" + wrapLine(data.sponsorLine, width).join("\n") + "\n\x1B\x61\x00";
  }
  out += "\n\x1B\x64\x05\x1D\x56\x42\x10";
  return out;
}

export async function printThermalTicket(data: ThermalTicketData, printerName?: string): Promise<void> {
  const printer = printerName || readPosThermalPrinter() || DEFAULT_POS_PRINTER;
  await connectQz();
  const config = qz.configs.create(printer, { encoding: "CP858" });
  const ticket = buildEscPosTicket(data);
  await qz.print(config, [{ type: "raw", format: "plain", data: ticket }]);
}
