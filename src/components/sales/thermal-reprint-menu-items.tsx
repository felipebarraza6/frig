"use client";

import { useState } from "react";
import { Usb } from "lucide-react";
import {
  printThermalTicket,
  readThermalPrinter,
  type ThermalTemplate,
} from "@/lib/printing/qz-pos";
import { buildOrderTicketData, type OrderTicketSource } from "@/lib/printing/order-ticket";
import { useToast } from "@/lib/store/toast";

interface ThermalReprintMenuItemsProps {
  order: OrderTicketSource;
  disabled?: boolean;
  /** Se llama tras elegir una opción (para cerrar el menú contenedor). */
  onDone?: () => void;
}

/**
 * Opciones de reimpresión térmica directa (QZ Tray) para menús de órdenes.
 *
 * Usa la impresora configurada en este dispositivo (localStorage) y los datos
 * confirmados de la orden; nunca datos stale del carrito.
 */
export function ThermalReprintMenuItems({
  order,
  disabled,
  onDone,
}: ThermalReprintMenuItemsProps) {
  const [printing, setPrinting] = useState<ThermalTemplate | null>(null);
  const toast = useToast();

  async function print(template: ThermalTemplate) {
    onDone?.();
    setPrinting(template);
    try {
      const data = buildOrderTicketData(order);
      const result = await printThermalTicket(data, readThermalPrinter(), {
        template,
        paperWidth: "80",
      });
      toast.success(`Reimpreso en ${result.printer}`);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "No se pudo reimprimir en la térmica",
      );
    } finally {
      setPrinting(null);
    }
  }

  return (
    <>
      <button
        type="button"
        role="menuitem"
        disabled={disabled || printing !== null}
        onClick={() => void print("detailed")}
        className="flex w-full items-center gap-3 px-4 py-3 text-left text-sm font-medium transition-colors hover:bg-muted disabled:opacity-50 sm:px-3 sm:py-2 sm:text-xs"
      >
        <Usb className="h-5 w-5 shrink-0 sm:h-3.5 sm:w-3.5 text-muted-foreground" />
        <span>{printing === "detailed" ? "Imprimiendo…" : "Térmica directa"}</span>
      </button>
      <button
        type="button"
        role="menuitem"
        disabled={disabled || printing !== null}
        onClick={() => void print("compact")}
        className="flex w-full items-center gap-3 px-4 py-3 text-left text-sm font-medium transition-colors hover:bg-muted disabled:opacity-50 sm:px-3 sm:py-2 sm:text-xs"
      >
        <Usb className="h-5 w-5 shrink-0 sm:h-3.5 sm:w-3.5 text-muted-foreground" />
        <span>{printing === "compact" ? "Imprimiendo…" : "Térmica compacta"}</span>
      </button>
    </>
  );
}
