"use client";

/**
 * Entrada de los títulos de sección como papel que sale de la impresora de
 * comandas: el bloque se destapa de arriba hacia abajo, con un leve avance,
 * y una línea de corte cobre cruza al terminar. Una sola vez por visita.
 *
 * Con prefers-reduced-motion se muestra el contenido tal cual.
 */

import type { ReactNode } from "react";
import { motion, useReducedMotion } from "framer-motion";

const FEED_EASE: [number, number, number, number] = [0.33, 0, 0.2, 1];
/* Los márgenes negativos dejan respirar sombras y la línea de corte. El borde
   inferior pasa de 150 % (todo tapado) a -50 % (todo a la vista): mismas
   unidades en ambos extremos para que framer-motion interpole. */
const CLIP_HIDDEN = "inset(-50% -5% 150% -5%)";
const CLIP_SHOWN = "inset(-50% -5% -50% -5%)";

export function TicketFeed({
  children,
  className,
  delay = 0,
}: {
  children: ReactNode;
  className?: string;
  delay?: number;
}) {
  const reduce = useReducedMotion();
  if (reduce) {
    return <div className={className}>{children}</div>;
  }
  return (
    <motion.div
      className={className}
      style={{ position: "relative" }}
      initial={{ clipPath: CLIP_HIDDEN, y: -6 }}
      whileInView={{ clipPath: CLIP_SHOWN, y: 0 }}
      viewport={{ once: true, margin: "0px 0px -8% 0px" }}
      transition={{ duration: 0.9, delay, ease: FEED_EASE }}
    >
      {children}
      <motion.span
        aria-hidden
        className="ticket-feed-cut"
        initial={{ scaleX: 0, opacity: 0 }}
        whileInView={{ scaleX: [0, 1, 1], opacity: [0, 0.9, 0] }}
        viewport={{ once: true, margin: "0px 0px -8% 0px" }}
        transition={{ duration: 1.1, delay: delay + 0.7, times: [0, 0.45, 1], ease: "easeOut" }}
      />
    </motion.div>
  );
}
