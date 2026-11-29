"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { FileText, Printer, Receipt, Usb } from "lucide-react";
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
import { formatCLP } from "@/lib/utils";
import { useToast } from "@/lib/store/toast";
import type { CartItem } from "@/lib/store/cart";
import type { YggdraSchemas } from "@/lib/api/types";
import { AssignDriverControl } from "@/components/sales/assign-driver-control";
import { SponsorBadge } from "@/components/sponsor-badge";
import { resolveActiveLoginSlug, sponsorTicketLine } from "@/lib/sponsors";
import { useCurrentBranch } from "@/lib/store/session";
import {
  printThermalTicket,
  readPosThermalPrinter,
  readPosThermalAutoPrint,
  writePosThermalPrinter,
  writePosThermalAutoPrint,
  DEFAULT_POS_PRINTER,
} from "@/lib/printing/qz-pos";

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
  branchName?: string;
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

  // Si no vienen items del carrito, armamos lÃ­neas desde los productos de la orden.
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

export function PostSaleModal({ order, items, branchName, onClose }: PostSaleModalProps) {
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
  const [printingThermal, setPrintingThermal] = useState(false);
  const [showPreview, setShowPreview] = useState(true);
  const [thermalPrinter, setThermalPrinter] = useState(DEFAULT_POS_PRINTER);
  const [autoPrintThermal, setAutoPrintThermal] = useState(false);
  const autoPrintedRef = useRef(false);
  const toast = useToast();

  useEffect(() => {
    setThermalPrinter(readPosThermalPrinter());
    setAutoPrintThermal(readPosThermalAutoPrint());
  }, []);

  const thermalData = useMemo(() => ({
    branchName: branchName || "TICKET",
    orderLabel,
    date: previewDate,
    items: previewItems.map((i) => ({
      quantity: i.quantity,
      name: i.name,
      notes: i.notes,
      totalPrice: i.total ?? undefined,
    })),
    total: Number(currentOrder.total_amount ?? previewTotal),
    sponsorLine,
  }), [branchName, orderLabel, previewDate, previewItems, currentOrder.total_amount, previewTotal, sponsorLine]);

  useEffect(() => {
    if (!autoPrintThermal || autoPrintedRef.current) return;
    autoPrintedRef.current = true;
    handlePrintThermal(true).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoPrintThermal]);

  const orderLabel = useMemo(
    () => order.order_number || `#${order.id.slice(0, 8)}`,
    [order],
  );

  // PrevisualizaciÃ³n del ticket: precios reales desde la orden; si no hay
  // productos cargados, cae a los Ã­tems del carrito (sin precio).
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
      // Breve retardo para que el usuario vea el feedback visual del botÃ³n.
      setTimeout(() => setDownloadingTxt(false), 300);
    }
  }

  async function handlePrintThermal(silent = false) {
    setPrintingThermal(true);
    try {
      await printThermalTicket(thermalData, thermalPrinter);
      if (!silent) toast.success(`Ticket enviado a ${thermalPrinter}`);
    } catch (err) {
      const message = err instanceof Error ? err.message : "No se pudo imprimir en la térmica";
      if (!silent) toast.error(`${message}. Revisa que QZ Tray esté abierto.`);
    } finally {
      setPrintingThermal(false);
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
      setTimeout(() => setPrintingTicket(false), 300);
    }
  }
  return (
    <Modal
      open
      onClose={onClose}
      title="Pago registrado"
      description={`Orden ${orderLabel}`}
      size="sm"
      hideCloseButton
    >
      <ModalBody className="flex flex-col gap-3">
        {/* PrevisualizaciÃ³n del ticket cobrado */}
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
                {orderLabel} Â· {previewDate}
              </p>
              <div className="my-2 border-t border-dashed border-border" />
              <ul className="space-y-1">
                {previewItems.map((item, idx) => (
                  <li key={idx} className="text-xs">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="min-w-0 flex-1 truncate">
                        <span className="font-medium">{item.quantity}Ã—</span> {item.name}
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

        <div className="rounded-lg border border-border p-3 space-y-2">
          <div className="flex items-center gap-2 text-sm font-medium"><Usb className="h-4 w-4 text-primary" /> Impresión directa térmica</div>
          <p className="text-xs text-muted-foreground">Usa QZ Tray instalado en esta PC. No cambia la impresora predeterminada ni afecta Fudo.</p>
          <label className="text-xs text-muted-foreground">Nombre de impresora (punto de venta)</label>
          <input className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm" value={thermalPrinter} onChange={(e) => { setThermalPrinter(e.target.value); writePosThermalPrinter(e.target.value); }} placeholder={DEFAULT_POS_PRINTER} />
          <label className="flex items-center gap-2 text-xs text-muted-foreground">
            <input type="checkbox" checked={autoPrintThermal} onChange={(e) => { setAutoPrintThermal(e.target.checked); writePosThermalAutoPrint(e.target.checked); }} />
            Imprimir automáticamente al abrir este modal
          </label>
          <Button variant="default" className="w-full justify-start gap-3" onClick={() => handlePrintThermal(false)} isLoading={printingThermal}>
            <Printer className="h-5 w-5" />
            <div className="text-left">
              <p className="text-sm font-medium">Imprimir en térmica (QZ)</p>
              <p className="text-xs opacity-80">ESC/POS directo a {thermalPrinter || DEFAULT_POS_PRINTER}</p>
            </div>
          </Button>
        </div>

        <details className="rounded-lg border border-border p-3">
          <summary className="cursor-pointer text-sm font-medium">Comprobantes digitales / fallback</summary>
          <div className="mt-3 flex flex-col gap-2">
            <Button variant="outline" className="h-auto justify-start gap-3 py-3" onClick={handleDownloadTicket} isLoading={downloadingTxt}>
              <FileText className="h-5 w-5 text-primary" />
              <div className="text-left"><p className="text-sm font-medium">Ticket simple (TXT)</p><p className="text-xs text-muted-foreground">Comprobante digital simple</p></div>
            </Button>
            <Button variant="outline" className="h-auto justify-start gap-3 py-3" onClick={handlePrintTicket} isLoading={printingTicket}>
              <Printer className="h-5 w-5 text-primary" />
              <div className="text-left"><p className="text-sm font-medium">Imprimir por diálogo del navegador</p><p className="text-xs text-muted-foreground">Fallback si QZ no está disponible</p></div>
            </Button>
          </div>
        </details>
      </ModalBody>
      <ModalFooter>
        <Button onClick={onClose} className="w-full sm:w-auto">
          Cerrar y seguir
        </Button>
      </ModalFooter>
    </Modal>
  );
}




