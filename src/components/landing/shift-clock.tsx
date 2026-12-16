"use client";

/**
 * Reloj del turno: recorrer la landing es pasar un turno de cocina. Arriba
 * se abre la caja y abajo se cierra el día; en medio vienen el almuerzo, la
 * tarde y la cena. El reloj avanza con el scroll y marca la etapa, como el
 * reloj de un KDS en la pared de la cocina.
 *
 * Además publica el "calor" del turno (0 a 1): sube en la hora punta del
 * almuerzo y de la cena y baja al cierre. El fogón del fondo lo usa para
 * decidir cuántas brasas y cuánto vapor saca.
 */
import { useEffect, useState } from "react";

/** Apertura 10:30 y cierre 23:50, en minutos desde medianoche. */
export const SHIFT_START = 10 * 60 + 30;
export const SHIFT_END = 23 * 60 + 50;

export const SHIFT_STAGES = [
  { from: SHIFT_START, label: "Apertura" },
  { from: 12 * 60, label: "Almuerzo" },
  { from: 15 * 60 + 30, label: "Tarde" },
  { from: 19 * 60, label: "Cena" },
  { from: 22 * 60 + 30, label: "Cierre" },
] as const;

function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.min(1, Math.max(0, v));
}

/** Avance del scroll (0 a 1) → minuto del turno. */
export function shiftMinutes(progress: number): number {
  return Math.round(SHIFT_START + clamp01(progress) * (SHIFT_END - SHIFT_START));
}

/** Etapa del turno para un minuto dado. */
export function shiftStage(minutes: number): string {
  let label: string = SHIFT_STAGES[0].label;
  for (const stage of SHIFT_STAGES) {
    if (minutes >= stage.from) label = stage.label;
  }
  return label;
}

/** Calor del turno: base tibia, punta al almuerzo (13:30) y a la cena (20:45). */
export function shiftHeat(minutes: number): number {
  const peak = (center: number, width: number) =>
    Math.exp(-((minutes - center) ** 2) / (2 * width * width));
  const lunch = peak(13 * 60 + 30, 55);
  const dinner = peak(20 * 60 + 45, 65);
  const closing = minutes > 22 * 60 + 30 ? 0.15 : 0.3;
  return clamp01(closing + 0.7 * Math.max(lunch, dinner));
}

/** 630 → "10:30". */
export function formatClock(minutes: number): string {
  const m = Math.max(0, Math.round(minutes));
  const hh = Math.floor(m / 60) % 24;
  const mm = m % 60;
  return `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
}

/* ── Calor compartido: el reloj lo publica, el fogón lo escucha ─────────── */

type HeatListener = (heat: number) => void;
const listeners = new Set<HeatListener>();
let currentHeat = shiftHeat(SHIFT_START);

export function publishHeat(heat: number): void {
  currentHeat = clamp01(heat);
  for (const fn of listeners) fn(currentHeat);
}

export function subscribeHeat(fn: HeatListener): () => void {
  listeners.add(fn);
  fn(currentHeat);
  return () => {
    listeners.delete(fn);
  };
}

function readProgress(): number {
  const max = document.documentElement.scrollHeight - window.innerHeight;
  return max > 0 ? window.scrollY / max : 0;
}

export function ShiftClock() {
  const [minutes, setMinutes] = useState(SHIFT_START);

  useEffect(() => {
    let raf = 0;
    function update() {
      raf = 0;
      const m = shiftMinutes(readProgress());
      setMinutes(m);
      publishHeat(shiftHeat(m));
    }
    function onScroll() {
      if (!raf) raf = requestAnimationFrame(update);
    }
    raf = requestAnimationFrame(update);
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      if (raf) cancelAnimationFrame(raf);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, []);

  const heat = shiftHeat(minutes);

  return (
    <div className="shift-clock" aria-hidden style={{ "--heat": heat } as React.CSSProperties}>
      <span className="shift-clock-dot" />
      <span className="shift-clock-time">{formatClock(minutes)}</span>
      <span className="shift-clock-stage">{shiftStage(minutes)}</span>
      <span className="shift-clock-bar">
        <span />
      </span>
    </div>
  );
}
