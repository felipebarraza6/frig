"use client";

/**
 * Letrero neón del hero: la identidad de la landing va cambiando con los
 * casos de uso (kiosco, minimarket, sanguchería, bistró…). Cada caso trae
 * su nombre, su rubro y su color, y el letrero se "enciende" con ese color
 * para mostrar que Frig arma una marca a la medida de cada negocio.
 *
 * Accesibilidad (WCAG 2.2.2): la rotación se puede pausar, se detiene sola
 * cuando el hero sale de pantalla y, con prefers-reduced-motion, no rota ni
 * parpadea: se cambia de caso con los botones.
 */
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useInView, useReducedMotion } from "framer-motion";
import { ArrowRight, ChevronLeft, ChevronRight, Pause, Play } from "lucide-react";

export interface NeonIdentityCase {
  slug: string;
  name: string;
  rubro: string;
  brandColor: string;
  highlight: string;
}

/** Tiempo que cada caso queda encendido. */
export const NEON_IDENTITY_INTERVAL_MS = 3200;

/** Índice siguiente o anterior, siempre dentro de la lista. */
export function stepIdentity(index: number, delta: number, total: number): number {
  if (total <= 0) return 0;
  return (((index + delta) % total) + total) % total;
}

/** Color seguro para CSS: solo hex de 3 o 6 dígitos; si no, el cobre de Frig. */
export function safeNeonColor(color: string | null | undefined): string {
  return color && /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(color) ? color : "#c67d52";
}

export function NeonIdentity({
  cases,
  onColorChange,
  onCaseChange,
}: {
  cases: NeonIdentityCase[];
  onColorChange?: (color: string) => void;
  /** Avisa qué rubro quedó encendido, para que el resto de la página lo siga. */
  onCaseChange?: (slug: string) => void;
}) {
  const reduceMotion = useReducedMotion() ?? false;
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { amount: 0.4 });
  const total = cases.length;
  const current = cases[stepIdentity(index, 0, total)];
  const color = safeNeonColor(current?.brandColor);
  const rotating = !reduceMotion && !paused && inView && total > 1;

  useEffect(() => {
    if (!rotating) return;
    const id = window.setInterval(() => {
      setIndex((i) => stepIdentity(i, 1, total));
    }, NEON_IDENTITY_INTERVAL_MS);
    return () => window.clearInterval(id);
  }, [rotating, total]);

  useEffect(() => {
    onColorChange?.(color);
  }, [color, onColorChange]);

  const slug = current?.slug;
  useEffect(() => {
    if (slug) onCaseChange?.(slug);
  }, [slug, onCaseChange]);

  if (!current) return null;

  return (
    <div
      ref={ref}
      className="neon-identity"
      style={{ "--neon": color } as React.CSSProperties}
    >
      <p className="neon-identity-kicker">Una marca a la medida de</p>
      <Link
        href={`/login/${current.slug}`}
        target="_blank"
        rel="noreferrer"
        className="neon-identity-sign group"
        aria-label={`${current.name}, ${current.rubro}. Abrir la demo`}
      >
        {/* key: cada caso nuevo vuelve a "encender" el tubo. */}
        <span key={current.slug} className="neon-identity-tube" aria-hidden>
          {current.rubro}
        </span>
        <span className="neon-identity-name" aria-hidden>
          {current.name}
          <span className="text-white/30"> · </span>
          {current.highlight}
          <ArrowRight className="ml-1 inline h-3 w-3 transition-transform group-hover:translate-x-0.5" />
        </span>
      </Link>
      {total > 1 ? (
        <div className="neon-identity-controls">
          <button
            type="button"
            onClick={() => setIndex((i) => stepIdentity(i, -1, total))}
            aria-label="Caso anterior"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
          </button>
          <span className="neon-identity-dots" aria-hidden>
            {cases.map((c, i) => (
              <span
                key={c.slug}
                data-active={i === stepIdentity(index, 0, total) || undefined}
                style={{ "--dot": safeNeonColor(c.brandColor) } as React.CSSProperties}
              />
            ))}
          </span>
          <button
            type="button"
            onClick={() => setIndex((i) => stepIdentity(i, 1, total))}
            aria-label="Caso siguiente"
          >
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
          {!reduceMotion ? (
            <button
              type="button"
              onClick={() => setPaused((p) => !p)}
              aria-label={paused ? "Reanudar los casos" : "Pausar los casos"}
              aria-pressed={paused}
            >
              {paused ? <Play className="h-3 w-3" /> : <Pause className="h-3 w-3" />}
            </button>
          ) : null}
        </div>
      ) : null}
      <p className="sr-only" aria-live={rotating ? "off" : "polite"}>
        {current.name}, {current.rubro}: {current.highlight}
      </p>
    </div>
  );
}
