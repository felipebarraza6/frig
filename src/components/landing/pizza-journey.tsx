"use client";

/**
 * Sección de módulos de la landing contada con una pizza.
 *
 * Arriba, el riel de los siete tramos de LANDING_CYCLE: una pizza chica
 * viaja por la línea hasta el tramo abierto. Abajo, la estación: el dibujo
 * de la pizza en ese tramo y la ficha del módulo, con los módulos que
 * trabajan ahí como pestañas. Cambiar de tramo o de módulo no reemplaza el
 * dibujo: la misma pizza se mueve al estado siguiente.
 *
 * El recorrido avanza solo mientras está a la vista, hasta que la persona
 * toca algo; tiene botón de pausa (WCAG 2.2.2). Con movimiento reducido no
 * avanza solo y el dibujo salta sin animar.
 */

import { useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ChevronLeft, ChevronRight, Pause, Play } from "lucide-react";
import { LANDING_CYCLE, LANDING_MODULE_DOSSIERS } from "@/content/landing";
import {
  PIZZA_SCENES,
  PIZZA_STEP_COUNT,
  pizzaStepOf,
  type PizzaStep,
} from "@/content/landing-pizza";
import { PizzaScene } from "@/components/landing/pizza-scene";
import { cn } from "@/lib/utils";
import "@/components/landing/pizza-journey.css";

export interface PizzaJourneyModule {
  title: string;
  description: string;
}

const AUTOPLAY_MS = 5600;

function slug(title: string) {
  return title
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

const tabId = (title: string) => `pz-tab-${slug(title)}`;

/** Siguiente (o anterior) tramo que tenga algún módulo. */
function stepFrom(stops: readonly { modules: readonly unknown[] }[], from: number, dir: 1 | -1): number {
  for (let k = 1; k <= PIZZA_STEP_COUNT; k++) {
    const n = (from + dir * k + PIZZA_STEP_COUNT) % PIZZA_STEP_COUNT;
    if (stops[n]?.modules.length) return n;
  }
  return from;
}

/** Pizza chica que viaja por el riel. */
function PizzaToken() {
  return (
    <svg viewBox="-24 -24 48 48" className="h-full w-full" aria-hidden>
      <circle r={22} fill="#c98a4b" />
      <circle r={18} fill="#b8452c" />
      <circle r={16} fill="#eeb55a" />
      <circle cx={-6} cy={-7} r={4} fill="#b03b23" />
      <circle cx={7} cy={-3} r={4} fill="#b03b23" />
      <circle cx={-2} cy={8} r={4} fill="#b03b23" />
      <circle cx={9} cy={9} r={1.6} fill="none" stroke="#2a211c" strokeWidth={1.4} />
      <ellipse cx={-10} cy={4} rx={3} ry={1.5} fill="#4d7a39" transform="rotate(40 -10 4)" />
    </svg>
  );
}

export function PizzaJourney({
  modules,
  scopes,
}: {
  modules: readonly PizzaJourneyModule[];
  scopes: Record<string, string>;
}) {
  const reduce = useReducedMotion();

  // Cada tramo con sus módulos; el que abre el tramo va primero.
  const stops = useMemo(
    () =>
      LANDING_CYCLE.map((stage, index) => ({
        ...stage,
        index: index as PizzaStep,
        modules: modules
          .filter((m) => pizzaStepOf(m.title) === index)
          .sort((a, b) => Number(b.title === stage.module) - Number(a.title === stage.module)),
      })),
    [modules],
  );

  const [activeTitle, setActiveTitle] = useState("");
  const [playing, setPlaying] = useState(true);
  const [inView, setInView] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const railRef = useRef<HTMLDivElement>(null);
  const focusNext = useRef(false);

  const current =
    modules.find((m) => m.title === activeTitle) ??
    stops.find((s) => s.modules.length > 0)?.modules[0] ??
    modules[0];
  const step: PizzaStep = current ? pizzaStepOf(current.title) : 0;
  const stop = stops[step];
  const scene = PIZZA_SCENES[step];
  const dossier = current ? LANDING_MODULE_DOSSIERS[current.title] : undefined;
  const scope = current ? (scopes[current.title] ?? "Frig") : "Frig";
  const auto = playing && inView && !reduce;

  const choose = (title: string) => {
    setPlaying(false);
    setActiveTitle(title);
  };

  const goStep = (n: number) => {
    const first = stops[n]?.modules[0];
    if (!first) return;
    setPlaying(false);
    setActiveTitle(first.title);
  };

  // Avanza solo solo mientras se ve.
  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const obs = new IntersectionObserver(([entry]) => setInView(Boolean(entry?.isIntersecting)), {
      threshold: 0.35,
    });
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  useEffect(() => {
    if (!auto) return;
    const id = window.setTimeout(() => {
      const first = stops[stepFrom(stops, step, 1)]?.modules[0];
      if (first) setActiveTitle(first.title);
    }, AUTOPLAY_MS);
    return () => window.clearTimeout(id);
  }, [auto, step, stops]);

  // En móvil el riel se desliza: el tramo abierto queda al centro, sin mover
  // la página en vertical.
  useEffect(() => {
    const rail = railRef.current;
    const item = rail?.querySelector<HTMLElement>(`[data-stop="${step}"]`);
    if (!rail || !item || rail.scrollWidth <= rail.clientWidth) return;
    rail.scrollTo({
      left: item.offsetLeft - (rail.clientWidth - item.clientWidth) / 2,
      behavior: reduce ? "auto" : "smooth",
    });
  }, [step, reduce]);

  // Con flechas, el foco sigue a la pestaña elegida.
  useEffect(() => {
    if (!focusNext.current || !current) return;
    focusNext.current = false;
    document.getElementById(tabId(current.title))?.focus();
  }, [current]);

  const onTabKey = (event: KeyboardEvent<HTMLButtonElement>) => {
    const list = stop?.modules ?? [];
    const at = list.findIndex((m) => m.title === current?.title);
    let next = -1;
    if (event.key === "ArrowRight" || event.key === "ArrowDown") next = (at + 1) % list.length;
    else if (event.key === "ArrowLeft" || event.key === "ArrowUp") next = (at - 1 + list.length) % list.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = list.length - 1;
    if (next < 0 || !list[next]) return;
    event.preventDefault();
    focusNext.current = true;
    choose(list[next].title);
  };

  if (!current || !stop) return null;

  const prev = stops[stepFrom(stops, step, -1)];
  const next = stops[stepFrom(stops, step, 1)];
  const fill = step / (PIZZA_STEP_COUNT - 1);

  return (
    <div ref={rootRef} className="mt-8">
      {/* ── Riel ───────────────────────────────────────────────────────── */}
      <nav aria-label="Recorrido de un pedido">
        <div ref={railRef} className="pz-rail -mx-4 overflow-x-auto px-4 pt-2 pb-2 lg:mx-0 lg:overflow-visible lg:px-0">
          <div className="relative w-max lg:w-full">
            <div aria-hidden className="pz-line">
              <div className="pz-line-fill" style={{ width: `${fill * 100}%` }} />
            </div>
            <div
              aria-hidden
              className="pz-token"
              style={{ left: `${((step + 0.5) / PIZZA_STEP_COUNT) * 100}%` }}
            >
              <PizzaToken />
            </div>
            <ol className="relative flex lg:grid lg:grid-cols-7">
            {stops.map((s) => {
              const on = s.index === step;
              const empty = s.modules.length === 0;
              return (
                <li key={s.module} data-stop={s.index} className="w-[8.5rem] shrink-0 lg:w-auto">
                  <button
                    type="button"
                    disabled={empty}
                    onClick={() => goStep(s.index)}
                    aria-current={on ? "step" : undefined}
                    className="group flex w-full flex-col items-center rounded-xl px-1.5 pb-2 text-center focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c67d52] disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <span
                      className={cn(
                        "relative grid h-8 w-8 place-items-center rounded-full border text-xs font-semibold transition-colors",
                        on
                          ? "border-transparent bg-transparent text-transparent"
                          : s.index < step
                            ? "border-[#c67d52]/60 bg-[#1a120d] text-[#f0a26a]"
                            : "border-white/15 bg-[#101010] text-zinc-400 group-hover:border-[#c67d52]/60 group-hover:text-white",
                      )}
                    >
                      {s.index + 1}
                    </span>
                    <span
                      className={cn(
                        "mt-2.5 text-sm font-semibold transition-colors",
                        on ? "text-white" : "text-zinc-300 group-hover:text-white",
                      )}
                    >
                      {s.label}
                    </span>
                    <span className="mt-1 text-xs leading-snug text-zinc-500">{s.detail}</span>
                    <span
                      className={cn(
                        "mt-1.5 font-mono text-[10px] uppercase tracking-[0.14em]",
                        on ? "text-[#f0a26a]" : "text-zinc-600",
                      )}
                    >
                      {s.modules.length} {s.modules.length === 1 ? "módulo" : "módulos"}
                    </span>
                  </button>
                </li>
              );
            })}
            </ol>
          </div>
        </div>
      </nav>

      {/* ── Estación ───────────────────────────────────────────────────── */}
      <div className="pz-stage mt-6 grid overflow-hidden rounded-2xl border border-white/10 lg:grid-cols-[minmax(0,1.08fr)_minmax(0,1fr)]">
        <div className="relative flex flex-col">
          <p className="relative z-10 mx-4 mt-4 flex items-center gap-2 self-start rounded-full border border-white/10 bg-black/50 py-1 pl-1 pr-3 text-xs text-zinc-300 backdrop-blur-sm sm:mx-5 sm:mt-5">
            <span className="rounded-full bg-[#c67d52] px-2 py-0.5 font-mono text-[10px] font-semibold text-black">
              {step + 1}/{PIZZA_STEP_COUNT}
            </span>
            <span aria-hidden>{scene?.caption}</span>
          </p>
          <PizzaScene step={step} className="pointer-events-none -mt-4 h-auto w-full select-none" />
          <div className="relative z-10 mx-4 mb-4 flex items-center gap-2 sm:mx-5 sm:mb-5">
            <button
              type="button"
              onClick={() => prev && goStep(prev.index)}
              aria-label={prev ? `Paso anterior: ${prev.label}` : "Paso anterior"}
              className="grid h-9 w-9 place-items-center rounded-full border border-white/15 bg-black/40 text-zinc-300 transition-colors hover:border-[#c67d52]/60 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c67d52]"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden />
            </button>
            {!reduce && (
              <button
                type="button"
                onClick={() => setPlaying((p) => !p)}
                aria-label={playing ? "Pausar el recorrido" : "Seguir el recorrido solo"}
                className="relative grid h-9 w-9 place-items-center overflow-hidden rounded-full border border-white/15 bg-black/40 text-zinc-300 transition-colors hover:border-[#c67d52]/60 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c67d52]"
              >
                {playing ? <Pause className="h-3.5 w-3.5" aria-hidden /> : <Play className="h-3.5 w-3.5" aria-hidden />}
                {auto && (
                  <span
                    key={`${step}-${current.title}`}
                    aria-hidden
                    className="pz-autobar absolute inset-x-0 bottom-0 h-0.5 bg-[#f0a26a]"
                    style={{ "--pz-autoplay": `${AUTOPLAY_MS}ms` } as CSSProperties}
                  />
                )}
              </button>
            )}
            <button
              type="button"
              onClick={() => next && goStep(next.index)}
              className="flex h-9 items-center gap-1.5 rounded-full border border-[#c67d52]/50 bg-[#c67d52]/10 pl-3.5 pr-2.5 text-sm font-medium text-[#f6c39d] transition-colors hover:bg-[#c67d52]/20 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c67d52]"
            >
              {next && next.index > step ? `Sigue: ${next.label}` : `Otra vez: ${next?.label ?? ""}`}
              <ChevronRight className="h-4 w-4" aria-hidden />
            </button>
          </div>
        </div>

        <div className="border-t border-white/10 p-5 sm:p-7 lg:border-l lg:border-t-0">
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#c67d52]">
            Paso {step + 1} · {stop.label}
          </p>
          <div
            role="tablist"
            aria-label={`Módulos del paso ${stop.label}`}
            className="mt-3 flex flex-wrap gap-1.5"
          >
            {stop.modules.map((m) => {
              const selected = m.title === current.title;
              return (
                <button
                  key={m.title}
                  type="button"
                  role="tab"
                  id={tabId(m.title)}
                  aria-selected={selected}
                  aria-controls="pz-panel"
                  tabIndex={selected ? 0 : -1}
                  onClick={() => choose(m.title)}
                  onKeyDown={onTabKey}
                  className={cn(
                    "rounded-full border px-3 py-1.5 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c67d52]",
                    selected
                      ? "border-white bg-white text-black"
                      : "border-white/10 text-zinc-400 hover:border-white/30 hover:text-white",
                  )}
                >
                  {m.title}
                </button>
              );
            })}
          </div>

          <div
            role="tabpanel"
            id="pz-panel"
            aria-labelledby={tabId(current.title)}
            className="mt-6 lg:min-h-[26rem]"
          >
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={current.title}
                initial={reduce ? false : { opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={reduce ? { opacity: 1 } : { opacity: 0, y: -6 }}
                transition={{ duration: reduce ? 0 : 0.22, ease: "easeOut" }}
              >
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <h3 className="font-display text-2xl font-semibold tracking-tight text-white">
                    {current.title}
                  </h3>
                  <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-zinc-500">
                    {scope}
                  </span>
                </div>
                <p className="mt-3 text-sm leading-relaxed text-zinc-300 sm:text-[15px]">
                  {dossier?.role ?? current.description}
                </p>

                {dossier && (
                  <ol className="mt-5 space-y-3">
                    {dossier.steps.map((text, k) => (
                      <li key={text} className="flex gap-3">
                        <span className="mt-0.5 w-[4.75rem] shrink-0 border-r border-dashed border-[#c67d52]/40 pr-2 font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[#f0a26a]">
                          {k + 1}. {dossier.marks[k]}
                        </span>
                        <span className="text-sm leading-relaxed text-zinc-400">{text}</span>
                      </li>
                    ))}
                  </ol>
                )}

                {dossier && (
                  <>
                    <p className="mt-5 text-sm leading-relaxed text-zinc-500">{dossier.method}</p>
                    <ul className="mt-3 flex flex-wrap gap-1.5" aria-label="Lo que trae">
                      {dossier.traits.map((t) => (
                        <li
                          key={t}
                          className="rounded-md border border-white/10 bg-white/[0.03] px-2 py-1 text-xs text-zinc-300"
                        >
                          {t}
                        </li>
                      ))}
                    </ul>
                    {dossier.links.length > 0 && (
                      <p className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
                        <span className="text-zinc-500">Sigue en</span>
                        {dossier.links
                          .filter((name) => modules.some((m) => m.title === name))
                          .map((name) => (
                            <button
                              key={name}
                              type="button"
                              onClick={() => choose(name)}
                              className="text-zinc-200 underline decoration-white/20 underline-offset-4 transition-colors hover:text-white hover:decoration-[#c67d52] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c67d52]"
                            >
                              {name}
                            </button>
                          ))}
                      </p>
                    )}
                  </>
                )}
              </motion.div>
            </AnimatePresence>
          </div>
        </div>
      </div>
    </div>
  );
}
