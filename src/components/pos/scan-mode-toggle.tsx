"use client";

import { ScanBarcode, Volume2, VolumeX } from "lucide-react";
import { cn } from "@/lib/utils";

interface ScanModeToggleProps {
  scanMode: boolean;
  onScanModeChange: (value: boolean) => void;
  scanBeep: boolean;
  onScanBeepChange: (value: boolean) => void;
}

/** Interruptor visible del modo escáner (preferencia por dispositivo). */
export function ScanModeToggle({
  scanMode,
  onScanModeChange,
  scanBeep,
  onScanBeepChange,
}: ScanModeToggleProps) {
  return (
    <div className="inline-flex items-center gap-1">
      <button
        type="button"
        role="switch"
        aria-checked={scanMode}
        aria-label="Modo escáner"
        id="pos-scan-mode-toggle"
        onClick={() => onScanModeChange(!scanMode)}
        title={
          scanMode
            ? "Modo escáner activado: escanea un código y se agrega al carrito. Toca para desactivar."
            : "Modo escáner desactivado. Toca para activarlo."
        }
        className={cn(
          "inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors",
          scanMode
            ? "border-emerald-500/50 bg-emerald-500/10 text-emerald-700 hover:bg-emerald-500/20 dark:text-emerald-300"
            : "border-border/60 bg-muted/40 text-muted-foreground hover:bg-muted",
        )}
      >
        <ScanBarcode className="h-3.5 w-3.5" />
        <span className="hidden sm:inline">Modo escáner</span>
        <span
          className={cn(
            "rounded px-1 text-[10px] font-semibold uppercase",
            scanMode ? "bg-emerald-600 text-white" : "bg-muted-foreground/20",
          )}
        >
          {scanMode ? "On" : "Off"}
        </span>
      </button>
      {scanMode && (
        <button
          type="button"
          onClick={() => onScanBeepChange(!scanBeep)}
          aria-pressed={scanBeep}
          aria-label={scanBeep ? "Silenciar pitido del escáner" : "Activar pitido del escáner"}
          title={scanBeep ? "Pitido activado" : "Pitido silenciado"}
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border/60 bg-muted/40 text-muted-foreground transition-colors hover:bg-muted"
        >
          {scanBeep ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
        </button>
      )}
    </div>
  );
}
