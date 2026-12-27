"use client";

import { useRef } from "react";
import { motion, useReducedMotion, useScroll, useTransform } from "framer-motion";
import { PASS_RAILS, passRailTickets, type PassRailKey, type PassTicket } from "@/content/landing-pass";
import { cn } from "@/lib/utils";

/* Inclinación fija por posición: el papel nunca cuelga derecho. */
const TILTS = [-2.2, 1.4, -0.8] as const;

function Ticket({ ticket, index }: { ticket: PassTicket; index: number }) {
  return (
    <>
      <span className="pass-ticket-clip" aria-hidden />
      <div className="pass-ticket-paper" style={{ "--sway-delay": `${index * -1.7}s` } as React.CSSProperties}>
        <p className="pass-ticket-head">{ticket.head}</p>
        <div className="pass-ticket-rule" aria-hidden />
        {ticket.lines.map((line) => (
          <p key={line} className="pass-ticket-line">
            {line}
          </p>
        ))}
        <p className="pass-ticket-stamp">{ticket.stamp}</p>
      </div>
    </>
  );
}

/**
 * Separador de sección con forma de pase de cocina: un riel con comandas
 * colgadas. Al entrar en pantalla las comandas caen al riel y, con el scroll,
 * avanzan por él como un pedido que pasa de estación. Es decorativo: el
 * contenido real de cada sección no depende de esto.
 *
 * Las comandas siguen al rubro encendido en el letrero (caseSlug): una
 * heladería cuelga conos, un pub cuelga pintas. Al cambiar de rubro las
 * comandas vuelven a caer.
 *
 * Con prefers-reduced-motion queda quieto (sin caída, sin deslizamiento).
 */
export function PassRail({
  rail,
  caseSlug,
  className,
}: {
  rail: PassRailKey;
  caseSlug?: string | null;
  className?: string;
}) {
  const { station } = PASS_RAILS[rail];
  const tickets = passRailTickets(rail, caseSlug);
  const ref = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start end", "end start"] });
  // Avance corto (unos 60 px): se lee como empuje de comandas, no como carrusel.
  const x = useTransform(scrollYProgress, [0, 1], [-28, 32]);

  return (
    <div
      ref={ref}
      aria-hidden
      data-station={station}
      className={cn("pass-rail relative z-10 mx-auto max-w-6xl px-4 sm:px-6", className)}
    >
      <div className="pass-lamp-glow" />
      <div className="pass-rail-bar" />
      <motion.div
        className="flex items-start gap-4 pl-4 sm:gap-6 sm:pl-10"
        style={reduce ? undefined : { x }}
      >
        {tickets.map((ticket, i) => (
          <motion.div
            key={`${caseSlug ?? "base"}-${ticket.head}`}
            className={cn("pass-ticket", i === 2 && "hidden sm:block")}
            style={{ rotate: TILTS[i % TILTS.length] }}
            initial={reduce ? false : { y: -22, opacity: 0, rotate: TILTS[i % TILTS.length] * 3 }}
            whileInView={reduce ? undefined : { y: 0, opacity: 1, rotate: TILTS[i % TILTS.length] }}
            viewport={{ once: true, margin: "0px 0px -10% 0px" }}
            transition={{ type: "spring", stiffness: 210, damping: 14, mass: 0.7, delay: i * 0.14 }}
          >
            <Ticket ticket={ticket} index={i} />
          </motion.div>
        ))}
      </motion.div>
    </div>
  );
}
