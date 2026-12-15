"use client";

import { useEffect, useRef } from "react";
import { createScanDetector, isEditableTarget } from "@/lib/pos/scanner-burst";

interface Options {
  enabled: boolean;
  onScan: (code: string) => void;
}

/**
 * Escucha ráfagas de un lector en toda la pantalla (donde esté el foco).
 * No actúa dentro de campos de texto (cantidad, precio, pago, buscador) ni con
 * un diálogo abierto, para no secuestrar la escritura normal.
 */
export function useScannerListener({ enabled, onScan }: Options) {
  const onScanRef = useRef(onScan);
  useEffect(() => {
    onScanRef.current = onScan;
  }, [onScan]);

  useEffect(() => {
    if (!enabled) return;
    const detector = createScanDetector();
    function handler(e: KeyboardEvent) {
      if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
      if (isEditableTarget(e.target) || document.querySelector('[role="dialog"]')) {
        detector.reset();
        return;
      }
      const result = detector.feed(e.key, e.timeStamp);
      if (result.type === "buffering" && result.burst) {
        // Dentro de una ráfaga: que las teclas no activen botones enfocados.
        e.preventDefault();
      } else if (result.type === "scan") {
        // Evita que el Enter del lector "haga clic" en el botón enfocado.
        e.preventDefault();
        onScanRef.current(result.code);
      }
    }
    window.addEventListener("keydown", handler, true);
    return () => window.removeEventListener("keydown", handler, true);
  }, [enabled]);
}
