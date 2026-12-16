"use client";

import { useEffect, useRef } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { BrandLogo } from "@/components/brand-logo";
import { useEntryTransition } from "@/lib/store/entry-transition";

/** Saludo mínimo visible antes de revelar la app (usuario recurrente). */
const RETURNING_MIN_MS = 900;
/** Bienvenida de primer acceso: se cierra sola si nadie toca "Comenzar". */
const FIRST_ACCESS_AUTO_MS = 6000;
/** Red de seguridad: la capa nunca queda puesta más que esto. */
const HARD_TIMEOUT_MS = 12000;

const BASE = process.env.NEXT_PUBLIC_BASE_PATH || "";

/**
 * Capa continua login → app: aparece cuando la API acepta las credenciales,
 * se mantiene mientras se carga la sucursal y la ruta destino, saluda, y se
 * abre revelando la app ya pintada. Se renderiza fuera del provider que se
 * remonta al cambiar de sesión, así nunca se ve el login vacío en medio.
 */
export function EntryTransition() {
  const phase = useEntryTransition((s) => s.phase);
  const brand = useEntryTransition((s) => s.brand);
  const greetingName = useEntryTransition((s) => s.greetingName);
  const firstAccess = useEntryTransition((s) => s.firstAccess);
  const appReady = useEntryTransition((s) => s.appReady);
  const arrivedAt = useEntryTransition((s) => s.arrivedAt);
  const finish = useEntryTransition((s) => s.finish);
  const reduceMotion = useReducedMotion();
  const visible = phase !== "idle";

  // Cierre automático cuando la app ya está pintada y el saludo se leyó.
  useEffect(() => {
    if (phase !== "arrived" || !appReady || arrivedAt == null) return;
    const wait = firstAccess
      ? FIRST_ACCESS_AUTO_MS
      : Math.max(0, RETURNING_MIN_MS - (Date.now() - arrivedAt));
    const t = window.setTimeout(finish, wait);
    return () => window.clearTimeout(t);
  }, [phase, appReady, arrivedAt, firstAccess, finish]);

  // Red de seguridad: nunca bloquear la pantalla indefinidamente.
  useEffect(() => {
    if (!visible) return;
    const t = window.setTimeout(finish, HARD_TIMEOUT_MS);
    return () => window.clearTimeout(t);
  }, [visible, finish]);

  const welcomeReady = phase === "arrived" && firstAccess;

  // Escape cierra la bienvenida de primer acceso.
  useEffect(() => {
    if (!welcomeReady || !appReady) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") finish();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [welcomeReady, appReady, finish]);

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          key="entry-transition"
          className="fixed inset-0 z-[100] flex items-center justify-center overflow-hidden bg-[#0a0a0a] text-white"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1, scale: 1, filter: "blur(0px)" }}
          exit={
            reduceMotion
              ? { opacity: 0, transition: { duration: 0.2 } }
              : {
                  opacity: 0,
                  scale: 1.06,
                  filter: "blur(8px)",
                  transition: { duration: 0.6, ease: [0.22, 0.61, 0.36, 1] },
                }
          }
          transition={{ duration: reduceMotion ? 0.15 : 0.3, ease: "easeOut" }}
          role={welcomeReady ? "dialog" : "status"}
          aria-modal={welcomeReady ? true : undefined}
          aria-labelledby={welcomeReady ? "entry-welcome-title" : undefined}
          aria-live={welcomeReady ? undefined : "polite"}
          aria-busy={phase === "preparing"}
        >
          <Horizon reduceMotion={!!reduceMotion} rising={phase === "arrived"} />
          <div className="relative flex w-full max-w-md flex-col items-center gap-7 px-6 text-center">
            <EntryMark brand={brand} reduceMotion={!!reduceMotion} />
            <AnimatePresence mode="wait" initial={false}>
              {phase === "preparing" ? (
                <motion.div
                  key="preparing"
                  className="flex flex-col items-center gap-4"
                  initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: -8 }}
                  transition={{ duration: 0.25 }}
                >
                  <EnergyLine reduceMotion={!!reduceMotion} />
                  <p className="text-sm text-zinc-400">Preparando tu espacio…</p>
                </motion.div>
              ) : firstAccess ? (
                <FirstAccessWelcome
                  key="welcome"
                  name={greetingName}
                  brandName={brand.name}
                  canStart={appReady}
                  onStart={finish}
                  reduceMotion={!!reduceMotion}
                />
              ) : (
                <motion.div
                  key="greeting"
                  className="flex flex-col items-center gap-4"
                  initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 10, filter: "blur(6px)" }}
                  animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                  transition={{ duration: 0.4, ease: "easeOut" }}
                >
                  <p className="font-display text-2xl font-semibold tracking-tight sm:text-3xl">
                    {greetingName ? `Hola de nuevo, ${greetingName}` : "Hola de nuevo"}
                  </p>
                  {!appReady && <EnergyLine reduceMotion={!!reduceMotion} />}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function Horizon({ reduceMotion, rising }: { reduceMotion: boolean; rising: boolean }) {
  return (
    <motion.div
      aria-hidden
      className="pointer-events-none absolute inset-x-0 bottom-0 h-2/3"
      initial={false}
      animate={
        reduceMotion
          ? { opacity: 1 }
          : { opacity: rising ? 1 : 0.75, scaleY: rising ? 1.15 : 1 }
      }
      transition={{ duration: 0.9, ease: "easeOut" }}
      style={{
        transformOrigin: "50% 100%",
        background:
          "radial-gradient(120% 90% at 50% 115%, rgba(240,162,106,0.5) 0%, rgba(240,162,106,0.14) 45%, transparent 70%)",
      }}
    />
  );
}

function EntryMark({ brand, reduceMotion }: { brand: { name: string | null; logo: string | null }; reduceMotion: boolean }) {
  if (brand.logo) {
    return (
      <BrandLogo
        src={brand.logo}
        alt={brand.name ?? "Logo"}
        name={brand.name}
        containerClassName="h-20 w-20 rounded-2xl"
        className="h-20 w-20 rounded-2xl object-contain"
      />
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={`${BASE}/brand/frig-wordmark.png`}
      alt={brand.name ?? "Frig"}
      className={reduceMotion ? "h-14 w-auto sm:h-20" : "frig-dimension-loop h-14 w-auto sm:h-20"}
    />
  );
}

function EnergyLine({ reduceMotion }: { reduceMotion: boolean }) {
  return (
    <div className="h-0.5 w-40 overflow-hidden rounded-full bg-white/10">
      {reduceMotion ? (
        <div className="h-full w-1/2 rounded-full bg-[#c67d52]/70" />
      ) : (
        <motion.div
          className="h-full w-1/3 rounded-full bg-[#c67d52]"
          animate={{ x: ["-100%", "300%"] }}
          transition={{ duration: 1.1, repeat: Infinity, ease: "easeInOut" }}
        />
      )}
    </div>
  );
}

function FirstAccessWelcome({
  name,
  brandName,
  canStart,
  onStart,
  reduceMotion,
}: {
  name: string | null;
  brandName: string | null;
  canStart: boolean;
  onStart: () => void;
  reduceMotion: boolean;
}) {
  const buttonRef = useRef<HTMLButtonElement>(null);
  const focusedRef = useRef(false);
  useEffect(() => {
    if (canStart && !focusedRef.current) {
      buttonRef.current?.focus();
      focusedRef.current = true;
    }
  }, [canStart]);

  const place = brandName ?? "Frig";
  return (
    <motion.div
      className="flex flex-col items-center gap-4"
      initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 12, filter: "blur(6px)" }}
      animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
      transition={{ duration: 0.5, ease: "easeOut" }}
    >
      <h2 id="entry-welcome-title" className="font-display text-2xl font-semibold tracking-tight sm:text-3xl">
        {name ? `¡Bienvenido a ${place}, ${name}!` : `¡Bienvenido a ${place}!`}
      </h2>
      <p className="max-w-sm text-sm leading-relaxed text-zinc-400">
        Tu cuenta ya está lista. Si necesitas una mano, la Ayuda está siempre en el menú.
      </p>
      <button
        ref={buttonRef}
        type="button"
        onClick={onStart}
        disabled={!canStart}
        className="mt-2 inline-flex min-w-40 cursor-pointer items-center justify-center rounded-lg bg-[#c67d52] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#b56c43] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e8b08a] disabled:cursor-wait disabled:opacity-60"
      >
        {canStart ? "Comenzar" : "Cargando…"}
      </button>
    </motion.div>
  );
}
