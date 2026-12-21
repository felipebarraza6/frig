"use client";

import { useMemo, useRef, useState, useEffect } from "react";
import { FileText, Printer, Receipt, Settings2, Usb } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Modal, ModalBody, ModalFooter } from "@/components/ui/modal";
import { downloadOrderThermalPdf } from "@/lib/api/orders";
import {
  readThermalPdfFormat,
  thermalDownloadSuffix,
  withThermalFilename,
  writeThermalPdfFormat,
  type ThermalPdfFormat,
} from "@/lib/pdf-format";
import { cn, formatCLP } from "@/lib/utils";
import { useToast } from "@/lib/store/toast";
import type { CartItem } from "@/lib/store/cart";
import type { YggdraSchemas } from "@/lib/api/types";
import { AssignDriverControl } from "@/components/sales/assign-driver-control";
import { SponsorBadge } from "@/components/sponsor-badge";
import { resolveActiveLoginSlug, sponsorTicketLine } from "@/lib/sponsors";
import { useCurrentBranch } from "@/lib/store/session";
import {
  printThermalTicket,
  readThermalPrinter,
  type ThermalTemplate,
} from "@/lib/printing/qz-pos";
import { buildOrderTicketData } from "@/lib/printing/order-ticket";
import { usePosConfig } from "@/lib/store/pos-config";
import type { PaymentSummary } from "@/components/pos/payment-sheet";

type Order = YggdraSchemas["Order"] & {
  order_number?: string | null;
  delivery_address?: string | null;
  delivery_cost?: string | number | null;
  driver_fee?: string | number | null;
  delivered_by_id?: number | null;
  delivered_by_name?: string | null;
};

interface PostSaleModalProps {
  order: Order;
  items?: CartItem[];
  /** Lo que se cobró en la hoja de cobro: método, recibido y vuelto a entregar. */
  payment?: PaymentSummary;
  branchName?: string;
  stationId?: string | number | null;
  onClose: () => void;
}

type TicketLineItem = {
  quantity: number;
  name: string;
  modifiers?: { name: string }[];
  notes?: string | null;
};

function buildSimpleTicket(
  order: Order,
  items: CartItem[] | undefined,
  branchName?: string,
  sponsorLine?: string | null,
): string {
  const now = new Date().toLocaleString("es-CL", {
    dateStyle: "short",
    timeStyle: "short",
  });

  // Si no vienen items del carrito, armamos líneas desde los productos de la orden.
  const lineItems: TicketLineItem[] =
    items && items.length > 0
      ? items.map((item) => ({
          quantity: item.quantity,
          name: item.product.name,
          modifiers: item.modifiers.map((m) => ({ name: m.name })),
          notes: item.notes,
        }))
      : (order.products ?? []).map((p) => ({
          quantity: p.quantity ?? 1,
          name: p.product_name ?? "Producto",
          modifiers: [],
          notes: null,
        }));

  const lines: string[] = [];
  lines.push(branchName || "TICKET");
  lines.push("================");
  lines.push(`Orden: ${order.order_number || order.id.slice(0, 8)}`);
  lines.push(`Fecha: ${now}`);
  lines.push("");
  lines.push("CONTENIDO:");
  lines.push("----------------");
  for (const item of lineItems) {
    lines.push(`${item.quantity}x ${item.name}`);
    for (const modifier of item.modifiers ?? []) {
      lines.push(`   - ${modifier.name}`);
    }
    if (item.notes?.trim()) {
      lines.push(`   Nota: ${item.notes.trim()}`);
    }
  }
  lines.push("");
  const deliveryCost = Number((order as { delivery_cost?: string | number | null }).delivery_cost ?? 0);
  if (deliveryCost > 0) {
    const zoneName = (order as { delivery_zone?: string | null }).delivery_zone;
    const label = zoneName?.trim() ? `Despacho (${zoneName.trim()})` : "Despacho";
    lines.push(`${label}: ${formatCLP(deliveryCost)}`);
  }
  const total = Number(order.total_amount ?? 0);
  if (total > 0) {
    lines.push(`TOTAL: ${formatCLP(total)}`);
  }
  lines.push("================");
  lines.push("Gracias por su compra");
  if (sponsorLine) {
    lines.push(sponsorLine);
  }
  return lines.join("\n");
}

function downloadBlob(content: string, filename: string, type: string) {
  const blob = new Blob([content], { type });
  const url = window.URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.URL.revokeObjectURL(url);
}

export function PostSaleModal({ order, items, payment, branchName, stationId, onClose }: PostSaleModalProps) {
  const branch = useCurrentBranch();
  const sponsorSlug = resolveActiveLoginSlug(branch);
  const sponsorLine = sponsorTicketLine(sponsorSlug);
  const [currentOrder, setCurrentOrder] = useState<Order>(order);
  const [pickedFormat, setPickedFormat] = useState<{
    branchId?: string | number;
    format: ThermalPdfFormat;
  } | null>(null);
  const pdfFormat =
    pickedFormat && pickedFormat.branchId === branch?.id
      ? pickedFormat.format
      : readThermalPdfFormat(branch?.id);
  const [downloadingPdf, setDownloadingPdf] = useState<ThermalPdfFormat | null>(null);
  const [downloadingTxt, setDownloadingTxt] = useState(false);
  const [printingTicket, setPrintingTicket] = useState(false);
  const [showPreview, setShowPreview] = useState(true);
  const [printingThermal, setPrintingThermal] = useState(false);
  const [thermalError, setThermalError] = useState<string | null>(null);
  const autoPrintedRef = useRef(false);
  const [pickedTemplate, setPickedTemplate] = useState<ThermalTemplate | null>(null);
  const toast = useToast();

  // Config de impresión térmica de la estación (persistida en configuration_data).
  const { thermal } = usePosConfig(stationId ?? undefined);

  // Plantilla por tipo de comprobante (venta → template, pedido → template_order).
  const isOrderDoc = currentOrder.order_type === "ORDER" || currentOrder.order_type === "AGREEMENT";
  const defaultTemplate: ThermalTemplate = isOrderDoc ? thermal.template_order : thermal.template;
  const template: ThermalTemplate = pickedTemplate ?? defaultTemplate;

  const orderLabel = useMemo(
    () => order.order_number || `#${order.id.slice(0, 8)}`,
    [order],
  );

  // Previsualización del ticket: precios reales desde la orden; si no hay
  // productos cargados, cae a los ítems del carrito (sin precio).
  const previewItems = useMemo(() => {
    const fromOrder = (order.products ?? []).map((p) => ({
      quantity: p.quantity ?? 1,
      name: p.product_name ?? "Producto",
      notes: null as string | null,
      total: p.total_price ?? 0,
    }));
    if (fromOrder.length > 0) return fromOrder;
    return (items ?? []).map((item) => ({
      quantity: item.quantity,
      name: item.product.name,
      notes: item.notes?.trim() ? item.notes.trim() : null,
      total: null as number | null,
    }));
  }, [order, items]);

  const previewTotal = useMemo(() => {
    const sum = previewItems.reduce((acc, i) => acc + (i.total ?? 0), 0);
    return sum > 0 ? sum : Number(order.total_amount ?? 0);
  }, [previewItems, order]);

  const previewDate = useMemo(
    () =>
      new Date().toLocaleString("es-CL", { dateStyle: "short", timeStyle: "short" }),
    [],
  );

  // Datos del ticket térmico desde la orden confirmada (fuente de verdad backend).
  // Si la orden llega sin productos (checkout), se completa con el carrito.
  const thermalData = useMemo(() => {
    const data = buildOrderTicketData(currentOrder, {
      businessName: branch?.business_name ?? null,
      branchName: branch?.branch_name ?? branchName ?? null,
      branchTaxId: branch?.dni ?? null,
      branchAddress: branch?.address ?? null,
      branchPhone: branch?.phone ?? null,
      stationName: branch?.station_name ?? null,
      date: previewDate,
      orderLabel,
      sponsorLine,
    });
    if (data.items.length === 0 && items && items.length > 0) {
      data.items = items.map((item) => ({
        quantity: item.quantity,
        name: item.product.name,
        unitPrice: null,
        totalPrice: null,
        discountAmount: null,
        modifiers: (item.modifiers ?? []).map((m) => ({
          name: m.name,
          price: m.surcharge ?? null,
        })),
        notes: item.notes?.trim() ? item.notes.trim() : null,
      }));
    }
    return data;
  }, [branch, branchName, currentOrder, items, orderLabel, previewDate, sponsorLine]);

  async function handleDownloadBoleta(format: ThermalPdfFormat = pdfFormat) {
    writeThermalPdfFormat(format, branch?.id);
    setPickedFormat({ branchId: branch?.id, format });
    setDownloadingPdf(format);
    try {
      const { blob, filename } = await downloadOrderThermalPdf(order.id, format);
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      const fallback = `boleta_${order.order_number || order.id.slice(0, 8)}${thermalDownloadSuffix(format)}.pdf`;
      a.download = withThermalFilename(filename, format, fallback);
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Error al descargar la boleta";
      toast.error(message);
    } finally {
      setDownloadingPdf(null);
    }
  }

  function handleDownloadTicket() {
    setDownloadingTxt(true);
    try {
      const content = buildSimpleTicket(order, items, branchName, sponsorLine);
      const filename = `ticket_${order.order_number || order.id.slice(0, 8)}.txt`;
      downloadBlob(content, filename, "text/plain;charset=utf-8");
    } finally {
      // Breve retardo para que el usuario vea el feedback visual del botón.
      setTimeout(() => setDownloadingTxt(false), 300);
    }
  }

  function handlePrintTicket() {
    setPrintingTicket(true);
    try {
      const content = buildSimpleTicket(order, items, branchName, sponsorLine);
      const printWindow = window.open("", "_blank", "width=320,height=600");
      if (!printWindow) {
        toast.error("No se pudo abrir la ventana de impresión");
        return;
      }
      printWindow.document.write(
        `<html>
          <head>
            <title>Ticket ${orderLabel.replace(/</g, "&lt;")}</title>
            <style>
              body { font-family: monospace; font-size: 14px; padding: 16px; margin: 0; }
              pre { white-space: pre-wrap; word-break: break-word; }
              @media print { body { padding: 0; } }
            </style>
          </head>
          <body onload="window.print();">
            <pre>${content.replace(/</g, "&lt;")}</pre>
          </body>
        </html>`
      );
      printWindow.document.close();
    } finally {
      // Breve retardo para que el usuario vea el feedback visual del botón.
      setTimeout(() => setPrintingTicket(false), 300);
    }
  }

  async function handlePrintThermal(templateOverride?: ThermalTemplate) {
    setPrintingThermal(true);
    setThermalError(null);
    try {
      const printerName = thermal.printer_name || readThermalPrinter();
      const result = await printThermalTicket(thermalData, printerName, {
        template: templateOverride ?? template,
        paperWidth: thermal.paper_width,
        width: thermal.chars_per_line ?? undefined,
      });
      toast.success(`Ticket impreso en ${result.printer}`);
      // Con vuelto por entregar no se cierra sola: el cajero tiene que verlo.
      if (thermal.auto_close && !(payment && payment.change > 0)) onClose();
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "No se pudo imprimir en la térmica";
      setThermalError(message);
      toast.error(message);
    } finally {
      setPrintingThermal(false);
    }
  }

  // Autoimpresión al cobrar si la estación lo tiene activo (una sola vez por modal).
  // Se difiere para no hacer setState sincrónico dentro del effect.
  useEffect(() => {
    if (autoPrintedRef.current) return;
    if (!thermal.enabled || !thermal.auto_print) return;
    autoPrintedRef.current = true;
    const timer = setTimeout(() => void handlePrintThermal(), 0);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- solo al montar/cambiar el flag de autoimpresión
  }, [thermal.enabled, thermal.auto_print]);

  return (
    <Modal
      open
      onClose={onClose}
      title="Venta lista"
      description={`Orden ${orderLabel}`}
      size="sm"
      hideCloseButton
    >
      <ModalBody className="flex min-h-0 flex-col gap-3 [&>*]:shrink-0">
        {payment && (
          <div
            className="flex flex-col gap-2 rounded-xl border border-success/30 bg-success/10 p-4"
            data-testid="post-sale-change"
          >
            <div className="flex items-baseline justify-between gap-3">
              <span className="text-base font-semibold text-success">
                {payment.change > 0 ? "Vuelto a entregar" : "Sin vuelto"}
              </span>
              <span className="text-4xl font-bold tabular-nums text-success">
                {formatCLP(payment.change)}
              </span>
            </div>
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 border-t border-success/20 pt-2 text-sm text-foreground">
              <span>
                {payment.methodLabel}
                {payment.received != null && ` · recibido ${formatCLP(payment.received)}`}
              </span>
              <span className="font-semibold tabular-nums">
                Total {formatCLP(Number(currentOrder.total_amount ?? 0))}
              </span>
            </div>
          </div>
        )}
        {/* Previsualización del ticket cobrado */}
        <div className="overflow-hidden rounded-lg border border-border">
          <button
            type="button"
            onClick={() => setShowPreview((v) => !v)}
            className="flex w-full items-center justify-between bg-background px-3 py-2 text-xs font-medium transition-colors hover:bg-primary/10 hover:text-primary"
          >
            <span className="flex items-center gap-1.5">
              <Receipt className="h-3.5 w-3.5" /> Vista previa del ticket
            </span>
            <span className="text-[10px] text-muted-foreground">
              {showPreview ? "Ocultar" : "Mostrar"}
            </span>
          </button>
          {showPreview && (
            <div className="max-h-56 overflow-y-auto bg-background px-3 py-2">
              <p className="text-center text-xs font-semibold">{branchName || "Ticket"}</p>
              <p className="text-center text-[10px] text-muted-foreground">
                {orderLabel} · {previewDate}
              </p>
              <div className="my-2 border-t border-dashed border-border" />
              <ul className="space-y-1">
                {previewItems.map((item, idx) => (
                  <li key={idx} className="text-xs">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="min-w-0 flex-1 truncate">
                        <span className="font-medium">{item.quantity}×</span> {item.name}
                      </span>
                      {item.total != null && (
                        <span className="shrink-0 tabular-nums text-muted-foreground">
                          {formatCLP(item.total)}
                        </span>
                      )}
                    </div>
                    {item.notes && (
                      <p className="pl-4 text-[10px] text-muted-foreground">Nota: {item.notes}</p>
                    )}
                  </li>
                ))}
              </ul>
              <div className="my-2 border-t border-dashed border-border" />
              {Number((currentOrder as { delivery_cost?: string | number | null }).delivery_cost ?? 0) > 0 && (
                <div className="flex items-baseline justify-between text-xs text-muted-foreground">
                  <span>
                    {(currentOrder as { delivery_zone?: string | null }).delivery_zone?.trim()
                      ? `Despacho (${(currentOrder as { delivery_zone?: string | null }).delivery_zone?.trim()})`
                      : "Despacho"}
                  </span>
                  <span className="tabular-nums">
                    {formatCLP(Number((currentOrder as { delivery_cost?: string | number | null }).delivery_cost))}
                  </span>
                </div>
              )}
              {Number(currentOrder.driver_fee ?? 0) > 0 && (
                <div className="flex items-baseline justify-between text-xs text-muted-foreground">
                  <span>Tarifa conductor</span>
                  <span className="tabular-nums">{formatCLP(Number(currentOrder.driver_fee))}</span>
                </div>
              )}
              <div className="flex items-baseline justify-between">
                <span className="text-xs font-semibold">Total</span>
                <span className="text-sm font-bold tabular-nums text-primary">
                  {formatCLP(Number(currentOrder.total_amount ?? previewTotal))}
                </span>
              </div>
              {sponsorSlug && (
                <SponsorBadge slug={sponsorSlug} className="mt-2" />
              )}
              <AssignDriverControl
                order={currentOrder}
                onAssigned={(updated) =>
                  setCurrentOrder((prev) => ({ ...prev, ...updated }))
                }
              />
            </div>
          )}
        </div>

        {/* Impresión directa en térmica (QZ Tray) */}
        {thermal.enabled ? (
          <div className="space-y-2">
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] text-muted-foreground">Comprobante:</span>
              {(["detailed", "compact"] as const).map((option) => (
                <button
                  key={option}
                  type="button"
                  onClick={() => setPickedTemplate(option)}
                  className={cn(
                    "rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors",
                    template === option
                      ? "border-primary bg-primary/10 text-primary"
                      : "border-border text-muted-foreground hover:bg-muted",
                  )}
                >
                  {option === "detailed" ? "Completa" : "Simple"}
                </button>
              ))}
            </div>
            <Button
              variant="outline"
              className="h-auto w-full justify-start gap-3 whitespace-normal py-3 text-left"
              onClick={() => void handlePrintThermal()}
              isLoading={printingThermal}
            >
              <Usb className="h-5 w-5 text-primary" />
              <div className="text-left">
                <p className="text-sm font-medium">Imprimir en térmica</p>
                <p className="text-xs text-muted-foreground">
                  {thermal.printer_name} ·{" "}
                  {template === "compact" ? "Formato simple" : "Formato completa"}
                  {thermal.auto_close ? " · se cierra sola" : ""}
                </p>
              </div>
            </Button>
            {thermalError ? (
              <p className="text-xs text-destructive">
                {thermalError} — reintenta o revisa la conexión de QZ Tray.
              </p>
            ) : (
              <p className="text-[10px] text-muted-foreground">
                Requiere QZ Tray abierto en este PC.{" "}
                <a
                  href="https://qz.io/download/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline hover:text-primary"
                >
                  Descargar QZ Tray
                </a>
              </p>
            )}
          </div>
        ) : (
          <>
            <p className="flex items-start gap-1.5 text-[11px] text-muted-foreground">
              <Settings2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>
                Impresión térmica desactivada en esta estación. Actívala en{" "}
                <span className="font-medium">Ajustes de la estación → Impresión</span>.
              </span>
            </p>

            <Button
              variant="outline"
              className="h-auto justify-start gap-3 whitespace-normal py-3 text-left"
              onClick={() => handleDownloadBoleta(pdfFormat)}
              isLoading={downloadingPdf === pdfFormat}
            >
              <Receipt className="h-5 w-5 text-primary" />
              <div className="text-left">
                <p className="text-sm font-medium">
                  Boleta (PDF {pdfFormat === "thermal_58" ? "58mm" : "80mm"})
                </p>
                <p className="text-xs text-muted-foreground">
                  {pdfFormat === "thermal_58"
                    ? "Último formato elegido: rollo 58 mm"
                    : "Comprobante bonito para impresora térmica"}
                </p>
              </div>
            </Button>

            <Button
              variant="ghost"
              className="h-auto justify-start gap-3 py-2"
              onClick={() => handleDownloadBoleta(pdfFormat === "thermal_58" ? "thermal" : "thermal_58")}
              isLoading={downloadingPdf != null && downloadingPdf !== pdfFormat}
            >
              <Receipt className="h-4 w-4 text-muted-foreground" />
              <span className="text-sm">
                {pdfFormat === "thermal_58" ? "Boleta 80 mm" : "Boleta 58 mm"}
              </span>
            </Button>

            <Button
              variant="outline"
              className="h-auto justify-start gap-3 whitespace-normal py-3 text-left"
              onClick={handleDownloadTicket}
              isLoading={downloadingTxt}
            >
              <FileText className="h-5 w-5 text-primary" />
              <div className="text-left">
                <p className="text-sm font-medium">Ticket simple (TXT)</p>
                <p className="text-xs text-muted-foreground">Solo contenido, sin precios</p>
              </div>
            </Button>

            <Button
              variant="outline"
              className="h-auto justify-start gap-3 whitespace-normal py-3 text-left"
              onClick={handlePrintTicket}
              isLoading={printingTicket}
            >
              <Printer className="h-5 w-5 text-primary" />
              <div className="text-left">
                <p className="text-sm font-medium">Imprimir ticket simple</p>
                <p className="text-xs text-muted-foreground">
                  Por diálogo del navegador (no usar con térmica directa)
                </p>
              </div>
            </Button>
          </>
        )}
      </ModalBody>
      <ModalFooter>
        <Button size="lg" onClick={onClose} className="h-12 w-full text-base font-semibold" data-testid="post-sale-new">
          Nueva venta
        </Button>
      </ModalFooter>
    </Modal>
  );
}
