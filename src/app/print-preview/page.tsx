"use client";

/**
 * Vista previa de tickets térmicos (standalone, sin auth ni API).
 *
 * Sirve para revisar el diseño de los formatos `detailed` y `compact` y probar
 * QZ Tray en la PC del POS sin hacer una venta real.
 * Ruta: http://localhost:3000/print-preview
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { Download, Plug, Printer, RefreshCw, Usb } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  DEFAULT_POS_PRINTER,
  QZ_SECURITY_ENDPOINTS,
  buildTicketLines,
  formatTicketMoney,
  isQzConnected,
  listQzPrinters,
  printThermalTicket,
  readThermalPrinter,
  renderTicketText,
  testThermalPrint,
  writeThermalPrinter,
  type ThermalTemplate,
  type ThermalTicketData,
} from "@/lib/printing/qz-pos";

const SAMPLE: ThermalTicketData = {
  businessName: "Frig",
  branchName: "Sucursal Centro",
  branchTaxId: "76.123.456-7",
  branchAddress: "Av. Providencia 1234, Local 5",
  branchPhone: "+56 9 8765 4321",
  documentLabel: "Boleta",
  orderLabel: "#001234",
  date: new Date().toLocaleString("es-CL", { dateStyle: "short", timeStyle: "short" }),
  stationName: "Caja 1",
  cashierName: "Ana Pérez",
  orderType: "Salón",
  tableLabel: "Mesa 4",
  customerName: "Juan Soto",
  items: [
    {
      quantity: 2,
      name: "Hamburguesa clásica",
      unitPrice: 6990,
      totalPrice: 13980,
      modifiers: [{ name: "Queso extra", price: 800 }, { name: "Sin cebolla" }],
      notes: "Término medio",
    },
    { quantity: 1, name: "Papas fritas grandes", totalPrice: 3490 },
    { quantity: 2, name: "Bebida lata", totalPrice: 3000, discountAmount: 500 },
  ],
  subtotal: 20470,
  discount: 1500,
  deliveryCost: 2000,
  total: 20970,
  payments: [
    { method: "Efectivo", amount: 25000 },
  ],
  change: 4030,
  sponsorLine: "Con el apoyo de Sercotec",
};

type QzStatus = "idle" | "connecting" | "connected" | "error";

export default function PrintPreviewPage() {
  const [template, setTemplate] = useState<ThermalTemplate>("detailed");
  const [printer, setPrinter] = useState(DEFAULT_POS_PRINTER);
  const [status, setStatus] = useState<QzStatus>("idle");
  const [printers, setPrinters] = useState<string[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- lectura de localStorage al montar (solo cliente)
    setPrinter(readThermalPrinter());
  }, []);

  const text = useMemo(() => renderTicketText(SAMPLE, template), [template]);
  const lines = useMemo(() => buildTicketLines(SAMPLE, template), [template]);

  const connect = useCallback(async () => {
    setStatus("connecting");
    setMessage(null);
    try {
      const found = await listQzPrinters();
      setPrinters(found);
      setStatus("connected");
      setMessage(found.length > 0 ? `${found.length} impresora(s) detectada(s)` : "QZ conectado, sin impresoras");
      if (found.length > 0 && !found.includes(printer)) setPrinter(found[0]);
    } catch (err) {
      setStatus("error");
      setMessage(err instanceof Error ? err.message : "No se pudo conectar con QZ Tray");
    }
  }, [printer]);

  const refreshStatus = useCallback(async () => {
    const connected = await isQzConnected();
    setStatus(connected ? "connected" : "idle");
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- sondeo inicial del estado de QZ al montar
    refreshStatus();
  }, [refreshStatus]);

  const print = useCallback(
    async (mode: "ticket" | "test") => {
      setBusy(true);
      setMessage(null);
      try {
        writeThermalPrinter(printer);
        const result =
          mode === "test"
            ? await testThermalPrint(printer)
            : await printThermalTicket(SAMPLE, printer, { template });
        setStatus("connected");
        setMessage(`Ticket enviado a ${result.printer} (${result.template})`);
      } catch (err) {
        setStatus("error");
        setMessage(err instanceof Error ? err.message : "No se pudo imprimir");
      } finally {
        setBusy(false);
      }
    },
    [printer, template],
  );

  const download = useCallback(() => {
    const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `ticket-preview-${template}.txt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.URL.revokeObjectURL(url);
  }, [text, template]);

  const statusLabel =
    status === "connected"
      ? "QZ conectado"
      : status === "connecting"
        ? "Conectando…"
        : status === "error"
          ? "QZ no disponible"
          : "QZ sin conectar";

  return (
    <div className="min-h-dvh bg-background p-4 text-foreground sm:p-8">
      <div className="mx-auto flex max-w-5xl flex-col gap-6">
        <header className="flex flex-col gap-2">
          <h1 className="text-xl font-semibold">Vista previa de impresión térmica</h1>
          <p className="text-sm text-muted-foreground">
            Página de desarrollo: no requiere sesión ni backend. Muestra el ticket tal como se
            imprime en 80 mm (48 caracteres, Font A).
          </p>
        </header>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-border p-1">
            {(["detailed", "compact"] as ThermalTemplate[]).map((option) => (
              <button
                key={option}
                type="button"
                onClick={() => setTemplate(option)}
                className={cn(
                  "rounded-md px-3 py-1.5 text-sm transition-colors",
                  template === option
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:bg-primary/10 hover:text-primary",
                )}
              >
                {option === "detailed" ? "Detallada" : "Compacta"}
              </button>
            ))}
          </div>

          <span
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs",
              status === "connected" && "border-emerald-500/40 text-emerald-500",
              status === "error" && "border-red-500/40 text-red-500",
              (status === "idle" || status === "connecting") && "border-border text-muted-foreground",
            )}
          >
            <span className="h-1.5 w-1.5 rounded-full bg-current" />
            {statusLabel}
          </span>
        </div>

        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
          <section className="overflow-hidden rounded-xl border border-border bg-white text-black shadow-sm">
            <div className="border-b border-black/10 bg-black/5 px-3 py-2 text-xs font-medium text-black/60">
              {lines.length} líneas · ancho 32
            </div>
            <pre className="overflow-x-auto whitespace-pre px-4 py-4 font-mono text-[13px] leading-[1.45]">
              {text}
            </pre>
          </section>

          <aside className="flex flex-col gap-4">
            <div className="rounded-xl border border-border p-4">
              <div className="mb-3 flex items-center gap-2 text-sm font-medium">
                <Usb className="h-4 w-4 text-primary" /> QZ Tray
              </div>
              <p className="mb-3 text-xs text-muted-foreground">
                Requiere QZ Tray instalado y abierto en esta PC. No cambia la impresora
                predeterminada de Windows.
              </p>

              <label className="mb-1 block text-xs text-muted-foreground" htmlFor="printer">
                Impresora
              </label>
              {printers.length > 0 ? (
                <select
                  id="printer"
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                  value={printer}
                  onChange={(event) => setPrinter(event.target.value)}
                >
                  {printers.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  id="printer"
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                  value={printer}
                  onChange={(event) => setPrinter(event.target.value)}
                  placeholder={DEFAULT_POS_PRINTER}
                />
              )}

              <div className="mt-3 flex flex-col gap-2">
                <Button variant="outline" onClick={connect} isLoading={status === "connecting"}>
                  <Plug className="h-4 w-4" /> Conectar QZ y listar impresoras
                </Button>
                <Button onClick={() => print("ticket")} isLoading={busy}>
                  <Printer className="h-4 w-4" /> Imprimir ticket
                </Button>
                <Button variant="secondary" onClick={() => print("test")} isLoading={busy}>
                  <RefreshCw className="h-4 w-4" /> Imprimir prueba
                </Button>
                <Button variant="ghost" onClick={download}>
                  <Download className="h-4 w-4" /> Descargar texto
                </Button>
              </div>

              <a
                className="mt-3 inline-block text-xs text-primary underline-offset-4 hover:underline"
                href="https://qz.io/download/"
                target="_blank"
                rel="noreferrer"
              >
                Descargar QZ Tray
              </a>
            </div>

            <div className="rounded-xl border border-border p-4 text-xs text-muted-foreground">
              <p className="mb-2 font-medium text-foreground">Seguridad QZ</p>
              <p className="mb-2">
                Modo actual: sin firma (QZ pedirá autorización la primera vez).
              </p>
              <p className="break-all">Certificado: {QZ_SECURITY_ENDPOINTS.certificate}</p>
              <p className="break-all">Firma: {QZ_SECURITY_ENDPOINTS.sign}</p>
            </div>

            {message && (
              <div
                className={cn(
                  "rounded-lg border px-3 py-2 text-xs",
                  status === "error"
                    ? "border-red-500/40 bg-red-500/10 text-red-500"
                    : "border-emerald-500/40 bg-emerald-500/10 text-emerald-600",
                )}
              >
                {message}
              </div>
            )}

            <div className="rounded-xl border border-border p-4 text-xs text-muted-foreground">
              <p className="mb-2 font-medium text-foreground">Totales del ejemplo</p>
              <div className="flex justify-between">
                <span>Subtotal</span>
                <span>{formatTicketMoney(SAMPLE.subtotal)}</span>
              </div>
              <div className="flex justify-between">
                <span>Descuento</span>
                <span>-{formatTicketMoney(SAMPLE.discount)}</span>
              </div>
              <div className="flex justify-between">
                <span>Delivery</span>
                <span>{formatTicketMoney(SAMPLE.deliveryCost)}</span>
              </div>
              <div className="mt-1 flex justify-between font-semibold text-foreground">
                <span>Total</span>
                <span>{formatTicketMoney(SAMPLE.total)}</span>
              </div>
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}
