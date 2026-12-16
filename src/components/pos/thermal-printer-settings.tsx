"use client";

/**
 * Configuración de impresión térmica directa (QZ Tray) por estación de caja.
 *
 * La config se persiste por estación en `configuration_data` del módulo POS.
 * QZ Tray es un agente local: se auto-conecta al abrir el panel; solo se pide
 * intervenir si no está instalado/abierto.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { Download, Plug, Printer, Usb } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { type PosThermalConfig } from "@/lib/store/pos-config";
import {
  QZ_OVERRIDE_FILENAME,
  downloadQzOverrideCertificate,
  friendlyQzError,
  listQzPrinters,
  readThermalPrinter,
  testThermalPrint,
  writeThermalPrinter,
  type ThermalTemplate,
} from "@/lib/printing/qz-pos";

type QzStatus = "connecting" | "connected" | "error";

interface ThermalPrinterSettingsProps {
  config: PosThermalConfig;
  onChange: (partial: Partial<PosThermalConfig>) => void;
  disabled?: boolean;
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
      {children}
    </p>
  );
}

function RowSwitch({
  label,
  checked,
  onCheckedChange,
  disabled,
}: {
  label: string;
  checked: boolean;
  onCheckedChange: (value: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <label className="flex items-center justify-between gap-3 py-0.5">
      <span className="text-xs text-muted-foreground">{label}</span>
      <Switch checked={checked} onCheckedChange={onCheckedChange} disabled={disabled} aria-label={label} />
    </label>
  );
}

export function ThermalPrinterSettings({ config, onChange, disabled }: ThermalPrinterSettingsProps) {
  const [status, setStatus] = useState<QzStatus>("connecting");
  const [printers, setPrinters] = useState<string[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);
  const [downloadingCert, setDownloadingCert] = useState(false);
  const [certMessage, setCertMessage] = useState<string | null>(null);
  // Evita el doble auto-conect en StrictMode.
  const autoTriedRef = useRef(false);

  const connect = useCallback(
    async (auto = false) => {
      setStatus("connecting");
      if (!auto) setMessage(null);
      try {
        const found = await listQzPrinters();
        setPrinters(found);
        setStatus("connected");
        if (found.length > 0) {
          // Si la estación no tiene impresora válida, toma la primera detectada.
          if (!config.printer_name || !found.includes(config.printer_name)) {
            const fallback = readThermalPrinter();
            onChange({ printer_name: found.includes(fallback) ? fallback : found[0] });
          }
        } else {
          setMessage("QZ conectado, pero no se detectaron impresoras.");
        }
      } catch (err) {
        setStatus("error");
        // Mensaje guía: en HTTPS (producción) el navegador puede bloquear la red local.
        setMessage(friendlyQzError(err).message);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- se re-evalúa con cada intento
    [config.printer_name],
  );

  // Auto-conexión: si QZ ya está abierto, conecta y lista sin pedir nada.
  useEffect(() => {
    if (autoTriedRef.current) return;
    autoTriedRef.current = true;
    void connect(true);
  }, [connect]);

  const test = useCallback(async () => {
    setTesting(true);
    setMessage(null);
    try {
      const result = await testThermalPrint(config.printer_name, {
        paperWidth: config.paper_width,
        width: config.chars_per_line ?? undefined,
      });
      setStatus("connected");
      setMessage(`Ticket de prueba enviado a ${result.printer}`);
    } catch (err) {
      setStatus("error");
      setMessage(err instanceof Error ? err.message : "No se pudo imprimir la prueba");
    } finally {
      setTesting(false);
    }
  }, [config.printer_name, config.paper_width, config.chars_per_line]);

  const downloadCertificate = useCallback(async () => {
    setDownloadingCert(true);
    setCertMessage(null);
    try {
      await downloadQzOverrideCertificate();
    } catch (err) {
      setCertMessage(err instanceof Error ? err.message : "No se pudo descargar el certificado");
    } finally {
      setDownloadingCert(false);
    }
  }, []);

  const statusBadge = (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px]",
        status === "connected" && "border-emerald-500/40 text-emerald-600",
        status === "error" && "border-red-500/40 text-red-500",
        status === "connecting" && "border-border text-muted-foreground",
      )}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-current" />
      {status === "connected" ? "QZ conectado" : status === "connecting" ? "Conectando…" : "QZ sin conexión"}
    </span>
  );

  return (
    <div className="flex flex-col gap-3">
      {/* Habilitar */}
      <div className="flex items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-2">
          <Usb className="h-4 w-4 shrink-0 text-primary" />
          <div className="min-w-0">
            <p className="text-sm font-medium text-foreground">Impresión térmica directa</p>
            <p className="text-[11px] text-muted-foreground">
              ESC/POS vía QZ Tray · no toca la impresora predeterminada
            </p>
          </div>
        </div>
        <Switch
          checked={config.enabled}
          onCheckedChange={(value) => onChange({ enabled: value })}
          disabled={disabled}
          aria-label="Habilitar impresión térmica"
        />
      </div>

      {config.enabled && (
        <div className="flex flex-col gap-3 rounded-xl border border-border/60 bg-muted/20 p-3">
          {/* Sección: impresora */}
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <SectionTitle>Impresora</SectionTitle>
              {statusBadge}
            </div>
            {status === "connected" ? (
              <>
                {printers.length > 0 ? (
                  <select
                    aria-label="Impresora"
                    className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                    value={config.printer_name}
                    onChange={(event) => {
                      onChange({ printer_name: event.target.value });
                      writeThermalPrinter(event.target.value);
                    }}
                    disabled={disabled}
                  >
                    {!printers.includes(config.printer_name) && (
                      <option value={config.printer_name}>{config.printer_name}</option>
                    )}
                    {printers.map((name) => (
                      <option key={name} value={name}>
                        {name}
                      </option>
                    ))}
                  </select>
                ) : (
                  <Input
                    aria-label="Impresora"
                    value={config.printer_name}
                    onChange={(event) => {
                      onChange({ printer_name: event.target.value });
                      writeThermalPrinter(event.target.value);
                    }}
                    placeholder="Nombre exacto de la impresora (p. ej. POS-80)"
                    disabled={disabled}
                  />
                )}
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={test}
                    isLoading={testing}
                    disabled={disabled || !config.printer_name.trim()}
                  >
                    <Printer className="h-3.5 w-3.5" /> Probar impresión
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => void connect()}
                    disabled={disabled}
                  >
                    <Plug className="h-3.5 w-3.5" /> Reconectar
                  </Button>
                </div>
                {printers.length === 0 && (
                  <p className="text-[11px] text-muted-foreground">
                    QZ conectado, sin impresoras detectadas en esta PC. Escribe el
                    nombre exacto de la impresora cuando la conectes.
                  </p>
                )}
              </>
            ) : (
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void connect()}
                  isLoading={status === "connecting"}
                  disabled={disabled}
                >
                  <Plug className="h-3.5 w-3.5" /> Conectar QZ
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={test}
                  isLoading={testing}
                  disabled={disabled || !config.printer_name.trim()}
                >
                  <Printer className="h-3.5 w-3.5" /> Probar
                </Button>
              </div>
            )}
          </div>

          {/* Sección: formatos */}
          <div className="flex flex-col gap-2 border-t border-border/50 pt-3">
            <SectionTitle>Formatos</SectionTitle>
            <div className="grid gap-2 sm:grid-cols-4">
              <div>
                <label className="mb-1 block text-[11px] text-muted-foreground" htmlFor="thermal-template">
                  Venta
                </label>
                <select
                  id="thermal-template"
                  className="w-full rounded-md border border-input bg-background px-2.5 py-1.5 text-sm"
                  value={config.template}
                  onChange={(event) => onChange({ template: event.target.value as ThermalTemplate })}
                  disabled={disabled}
                >
                  <option value="detailed">Completa</option>
                  <option value="compact">Simple</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] text-muted-foreground" htmlFor="thermal-template-order">
                  Pedido
                </label>
                <select
                  id="thermal-template-order"
                  className="w-full rounded-md border border-input bg-background px-2.5 py-1.5 text-sm"
                  value={config.template_order}
                  onChange={(event) =>
                    onChange({ template_order: event.target.value as ThermalTemplate })
                  }
                  disabled={disabled}
                >
                  <option value="detailed">Completa</option>
                  <option value="compact">Simple</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] text-muted-foreground" htmlFor="thermal-width">
                  Papel
                </label>
                <select
                  id="thermal-width"
                  className="w-full rounded-md border border-input bg-background px-2.5 py-1.5 text-sm"
                  value={config.paper_width}
                  onChange={(event) => onChange({ paper_width: event.target.value === "58" ? "58" : "80" })}
                  disabled={disabled}
                >
                  <option value="80">80 mm</option>
                  <option value="58">58 mm</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] text-muted-foreground" htmlFor="thermal-chars">
                  Ancho (caracteres)
                </label>
                <select
                  id="thermal-chars"
                  className="w-full rounded-md border border-input bg-background px-2.5 py-1.5 text-sm"
                  value={config.chars_per_line == null ? "auto" : String(config.chars_per_line)}
                  onChange={(event) =>
                    onChange({
                      chars_per_line:
                        event.target.value === "auto" ? null : Number(event.target.value),
                    })
                  }
                  disabled={disabled}
                >
                  <option value="auto">Auto</option>
                  <option value="32">32</option>
                  <option value="42">42</option>
                  <option value="44">44</option>
                  <option value="48">48</option>
                  <option value="64">64</option>
                </select>
              </div>
            </div>
            <p className="text-[10px] text-muted-foreground">
              Si los precios salen cortados a la derecha, baja el ancho (prueba 42).
            </p>
          </div>

          {/* Sección: automatización */}
          <div className="flex flex-col gap-1 border-t border-border/50 pt-3">
            <SectionTitle>Automatización</SectionTitle>
            <RowSwitch
              label="Imprimir automáticamente al cobrar"
              checked={config.auto_print}
              onCheckedChange={(value) => onChange({ auto_print: value })}
              disabled={disabled}
            />
            <RowSwitch
              label="Cerrar la ventana al imprimir"
              checked={config.auto_close}
              onCheckedChange={(value) => onChange({ auto_close: value })}
              disabled={disabled}
            />
          </div>

          {message && (
            <p
              className={cn(
                "text-xs",
                status === "error" ? "font-medium text-destructive" : "text-muted-foreground",
              )}
              role="status"
            >
              {message}
            </p>
          )}

          {/* Ayuda colapsada */}
          <details className="border-t border-border/50 pt-2">
            <summary className="cursor-pointer text-[11px] text-muted-foreground hover:text-foreground">
              ¿Primera vez en esta PC?
            </summary>
            <ol className="mt-1.5 list-decimal space-y-1 pl-4 text-[11px] text-muted-foreground">
              <li>
                <a
                  className="text-primary underline-offset-2 hover:underline"
                  href="https://qz.io/download/"
                  target="_blank"
                  rel="noreferrer"
                >
                  Descarga e instala QZ Tray
                </a>
                .
              </li>
              <li>
                Descarga el certificado de Frig:{" "}
                <button
                  type="button"
                  className="inline-flex items-center gap-1 text-primary underline-offset-2 hover:underline disabled:opacity-60"
                  onClick={() => void downloadCertificate()}
                  disabled={downloadingCert}
                >
                  <Download className="h-3 w-3" />
                  {downloadingCert ? "Descargando…" : `Descargar ${QZ_OVERRIDE_FILENAME}`}
                </button>
                {certMessage && (
                  <span className="mt-0.5 block text-destructive" role="status">
                    {certMessage}
                  </span>
                )}
              </li>
              <li>
                Cópialo, con el nombre exacto <code>{QZ_OVERRIDE_FILENAME}</code>, en la carpeta de QZ Tray:
                <span className="mt-0.5 block font-mono text-[10px] text-foreground/80">
                  Windows: C:\Program Files\QZ Tray\
                </span>
                <span className="block font-mono text-[10px] text-foreground/80">
                  Mac: /Applications/QZ Tray.app/Contents/Resources/
                </span>
                <span className="block">Windows pedirá permiso de administrador para pegarlo.</span>
              </li>
              <li>Cierra QZ Tray (clic derecho en su ícono › Exit) y vuelve a abrirlo.</li>
              <li>
                Si antes bloqueaste Frig: en QZ Tray abre Advanced › Site Manager y borra la fila
                bloqueada de Frig.
              </li>
              <li>
                Vuelve aquí, elige tu impresora y pulsa “Probar”. Ya no debería pedir permiso; si lo
                pide, revisa el nombre y la carpeta del paso 3.
              </li>
            </ol>
          </details>
        </div>
      )}
    </div>
  );
}
