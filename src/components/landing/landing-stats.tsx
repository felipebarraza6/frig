"use client";

/**
 * Cifras públicas de los clientes de Frig: negocios, sucursales, órdenes,
 * comandas y módulos en uso. Vienen de un endpoint de solo agregados (sin
 * nombres ni montos) y se actualizan solas: la landing no se toca a mano.
 * Si el back no tiene suficientes clientes o falla, la franja no aparece.
 */
import { useEffect, useRef, useState } from "react";
import { animate, useInView, useReducedMotion } from "framer-motion";
import { useQuery } from "@tanstack/react-query";
import { fetchLandingStats, type LandingStats } from "@/lib/api/checkout";
import {
  LANDING_CLIENT_WALL,
  formatStatCount,
  formatStatSince,
  formatStatUpdated,
} from "@/content/landing-stats";
import { TicketFeed } from "./ticket-feed";

function CountUp({ value }: { value: number }) {
  const reduceMotion = useReducedMotion() ?? false;
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true, amount: 0.6 });
  const [shown, setShown] = useState(0);

  useEffect(() => {
    if (reduceMotion || !inView) return;
    const controls = animate(0, value, {
      duration: 1.4,
      ease: [0.16, 1, 0.3, 1],
      onUpdate: (v) => setShown(v),
    });
    return () => controls.stop();
  }, [inView, reduceMotion, value]);

  return (
    <span ref={ref} className="tabular-nums">
      {formatStatCount(reduceMotion ? value : shown)}
    </span>
  );
}

function StatsBand({ stats }: { stats: LandingStats }) {
  const since = formatStatSince(stats.since);
  const updated = formatStatUpdated(stats.updated_at);
  const figures = [
    { value: stats.businesses, label: "negocios" },
    { value: stats.branches, label: "locales" },
    { value: stats.orders_processed, label: "pedidos procesados" },
    { value: stats.kitchen_tickets, label: "comandas a cocina" },
  ];
  const topBranches = Math.max(1, ...stats.modules.map((m) => m.branches));

  return (
    <section id="clientes" className="relative z-10 scroll-mt-20 py-12 sm:py-16" aria-labelledby="clientes-title">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <TicketFeed className="max-w-2xl">
          <p className="flex items-center gap-2.5 text-xs font-semibold uppercase tracking-[0.22em] text-[#c67d52]">
            <span className="stats-live-dot" aria-hidden />
            En vivo
          </p>
          <h2 id="clientes-title" className="font-display mt-3 text-2xl font-semibold tracking-tight text-white sm:text-3xl">
            Negocios de comida que ya se gestionan con Frig
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-zinc-400">
            Cifras reales y anónimas de nuestros clientes{since ? `, desde ${since}` : ""}.
            {stats.orders_last_30_days > 0
              ? ` En los últimos 30 días pasaron ${formatStatCount(stats.orders_last_30_days)} pedidos.`
              : ""}
          </p>
        </TicketFeed>

        <dl className="stats-board mt-8 grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-white/10 lg:grid-cols-4">
          {figures.map((f) => (
            <div key={f.label} className="stats-cell">
              <dt className="text-xs text-zinc-400">{f.label}</dt>
              <dd className="stats-figure font-display mt-1 text-3xl font-semibold text-white sm:text-4xl">
                <CountUp value={f.value} />
              </dd>
            </div>
          ))}
        </dl>

        {stats.modules.length > 0 ? (
          <div className="mt-6">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-zinc-500">Módulos que más usan</p>
            <ul className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
              {stats.modules.map((m) => (
                <li key={m.module} className="stats-module">
                  <span className="flex items-baseline justify-between gap-2 text-sm">
                    <span className="truncate text-zinc-200">{m.label}</span>
                    <span className="shrink-0 text-xs tabular-nums text-zinc-500">
                      {m.branches} {m.branches === 1 ? "local" : "locales"}
                    </span>
                  </span>
                  <span className="stats-module-bar" aria-hidden>
                    <span style={{ width: `${Math.round((m.branches / topBranches) * 100)}%` }} />
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        {LANDING_CLIENT_WALL.enabled && LANDING_CLIENT_WALL.items.length > 0 ? (
          <ul className="mt-8 flex flex-wrap items-center gap-6 opacity-70">
            {LANDING_CLIENT_WALL.items.map((c) => (
              <li key={c.name} className="text-sm text-zinc-300">
                {c.logo ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={c.logo} alt={c.name} className="h-8 w-auto" />
                ) : (
                  c.name
                )}
              </li>
            ))}
          </ul>
        ) : null}

        {updated ? <p className="mt-4 text-[11px] text-zinc-600">{updated}</p> : null}
      </div>
    </section>
  );
}

export function LandingStatsSection({ group, enabled }: { group?: string; enabled: boolean }) {
  const query = useQuery({
    queryKey: ["landing-stats", group],
    queryFn: () => fetchLandingStats(group),
    staleTime: 10 * 60 * 1000,
    retry: 0,
    enabled,
  });
  if (!query.data?.available) return null;
  return <StatsBand stats={query.data} />;
}
