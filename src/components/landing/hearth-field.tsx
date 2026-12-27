"use client";

import { useEffect, useRef } from "react";
import { subscribeHeat } from "@/components/landing/shift-clock";

/**
 * El fogón de la landing: brasas que suben desde la plancha y vapor que se
 * abre arriba, como la cocina en pleno turno. Reemplaza a la grilla de datos
 * en la landing: el fondo deja de ser "tecnología" y pasa a ser fuego de
 * cocina, el mismo de la llama del logo y del hogar de Frigg.
 *
 * - El calor lo pone el reloj del turno (shift-clock): con el scroll el
 *   servicio avanza, y en la hora punta salen más brasas y más vapor.
 * - Mover el cursor sopla las brasas: suben un poco más y brillan más.
 * - Con prefers-reduced-motion no anima: queda solo el resplandor del CSS.
 * - Se detiene cuando la pestaña no está visible.
 */

type Ember = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  size: number;
  phase: number;
  hot: boolean;
};

type Steam = {
  x: number;
  y: number;
  r: number;
  vy: number;
  life: number;
  max: number;
  drift: number;
};

const MAX_EMBERS = 160;
const MAX_STEAM = 14;

/** Color de una brasa según su edad: blanco caliente → naranja → rojo apagado. */
function emberColor(age: number, hot: boolean): [number, number, number] {
  if (hot && age < 0.25) return [255, 236, 200];
  if (age < 0.35) return [255, 196, 120];
  if (age < 0.7) return [240, 140, 60];
  return [198, 84, 42];
}

export function HearthField({
  className,
  intensity = 1,
}: {
  className?: string;
  /** Escala del fuego (1 = hero; el pie de página usa menos). */
  intensity?: number;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const intensityRef = useRef(intensity);

  useEffect(() => {
    intensityRef.current = intensity;
  }, [intensity]);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    let w = 0;
    let h = 0;
    let raf = 0;
    let last = performance.now();
    let heat = 0.35;
    let fan = 0; // soplido del cursor, decae solo
    let spawnAcc = 0;
    let steamAcc = 0;
    const embers: Ember[] = [];
    const steam: Steam[] = [];
    let lastPointer = { x: 0, y: 0, t: 0 };

    function resize() {
      const rect = canvas!.getBoundingClientRect();
      w = Math.max(1, rect.width);
      h = Math.max(1, rect.height);
      canvas!.width = Math.round(w * dpr);
      canvas!.height = Math.round(h * dpr);
      ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    function spawnEmber() {
      // Nacen sobre todo en el centro, como sobre una plancha ancha.
      const spread = (Math.random() + Math.random() + Math.random()) / 3;
      const max = 3.5 + Math.random() * 4.5;
      embers.push({
        x: spread * w,
        y: h + 6,
        vx: (Math.random() - 0.5) * 14,
        vy: -(26 + Math.random() * 46),
        life: 0,
        max,
        size: 0.8 + Math.random() * 2.2,
        phase: Math.random() * Math.PI * 2,
        hot: Math.random() < 0.18,
      });
    }

    function spawnSteam() {
      steam.push({
        x: w * (0.3 + Math.random() * 0.4),
        y: h * (0.55 + Math.random() * 0.25),
        r: 60 + Math.random() * 90,
        vy: -(8 + Math.random() * 10),
        life: 0,
        max: 9 + Math.random() * 6,
        drift: (Math.random() - 0.5) * 10,
      });
    }

    function frame(now: number) {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      fan = Math.max(0, fan - dt * 0.9);
      const k = intensityRef.current;
      const fire = Math.min(1.4, heat + fan * 0.5) * k;

      ctx!.clearRect(0, 0, w, h);

      // Vapor: manchas blancas muy tenues que se abren al subir.
      steamAcc += dt * (0.35 + fire * 0.9);
      while (steamAcc > 1 && steam.length < MAX_STEAM) {
        steamAcc -= 1;
        spawnSteam();
      }
      ctx!.globalCompositeOperation = "source-over";
      for (let i = steam.length - 1; i >= 0; i--) {
        const s = steam[i];
        s.life += dt;
        if (s.life >= s.max) {
          steam.splice(i, 1);
          continue;
        }
        const age = s.life / s.max;
        s.y += s.vy * dt;
        s.x += s.drift * dt;
        const r = s.r * (1 + age * 1.6);
        const a = Math.sin(age * Math.PI) * 0.035 * Math.min(1, fire + 0.2);
        const g = ctx!.createRadialGradient(s.x, s.y, 0, s.x, s.y, r);
        g.addColorStop(0, `rgba(255,244,230,${a})`);
        g.addColorStop(1, "rgba(255,244,230,0)");
        ctx!.fillStyle = g;
        ctx!.beginPath();
        ctx!.arc(s.x, s.y, r, 0, Math.PI * 2);
        ctx!.fill();
      }

      // Brasas: suben serpenteando, se enfrían y se apagan.
      spawnAcc += dt * (10 + fire * 52) * Math.min(1.6, w / 1200 + 0.4);
      while (spawnAcc > 1 && embers.length < MAX_EMBERS) {
        spawnAcc -= 1;
        spawnEmber();
      }
      ctx!.globalCompositeOperation = "lighter";
      for (let i = embers.length - 1; i >= 0; i--) {
        const e = embers[i];
        e.life += dt;
        if (e.life >= e.max || e.y < -10) {
          embers.splice(i, 1);
          continue;
        }
        const age = e.life / e.max;
        e.phase += dt * 2.4;
        e.x += (e.vx + Math.sin(e.phase) * 18) * dt;
        e.y += e.vy * (1 + fan * 0.8) * dt;
        e.vy *= 1 - dt * 0.08;
        const flicker = 0.75 + Math.sin(e.phase * 3.1) * 0.25;
        const alpha = Math.min(1, (1 - age) * 1.4) * flicker * Math.min(1, 0.45 + fire);
        const [r, g, b] = emberColor(age, e.hot);
        const size = e.size * (1 - age * 0.55);
        ctx!.fillStyle = `rgba(${r},${g},${b},${alpha * 0.18})`;
        ctx!.beginPath();
        ctx!.arc(e.x, e.y, size * 4, 0, Math.PI * 2);
        ctx!.fill();
        ctx!.fillStyle = `rgba(${r},${g},${b},${alpha})`;
        ctx!.beginPath();
        ctx!.arc(e.x, e.y, size, 0, Math.PI * 2);
        ctx!.fill();
      }
      ctx!.globalCompositeOperation = "source-over";

      raf = requestAnimationFrame(frame);
    }

    function onPointer(ev: PointerEvent) {
      const t = performance.now();
      const dx = ev.clientX - lastPointer.x;
      const dy = ev.clientY - lastPointer.y;
      const dtp = Math.max(16, t - lastPointer.t);
      const speed = Math.hypot(dx, dy) / dtp; // px/ms
      lastPointer = { x: ev.clientX, y: ev.clientY, t };
      fan = Math.min(1, fan + speed * 0.05);
    }

    function onVisibility() {
      cancelAnimationFrame(raf);
      if (!document.hidden) {
        last = performance.now();
        raf = requestAnimationFrame(frame);
      }
    }

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);
    const unsubscribe = subscribeHeat((value) => {
      heat = value;
    });
    window.addEventListener("pointermove", onPointer, { passive: true });
    document.addEventListener("visibilitychange", onVisibility);
    raf = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      unsubscribe();
      window.removeEventListener("pointermove", onPointer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  return <canvas ref={ref} aria-hidden className={className} />;
}
