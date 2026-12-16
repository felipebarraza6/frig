/**
 * La pizza que recorre los módulos de la landing.
 *
 * Es siempre la misma pizza, partida en 8 porciones. Al cambiar de tramo no
 * se cambia de dibujo: se mueven y tiñen las piezas. Se arma (con borde de
 * queso), se pincha la bandera de la mesa, entra al horno y se dora, se corta
 * y sale una porción hacia el pago, se achica junto a la boleta, descuenta
 * insumos y termina como el gráfico de torta del cierre.
 *
 * Componente puro, sin estado: cada tramo es un juego de estilos en línea y
 * las transiciones viven en pizza-journey.css. Con prefers-reduced-motion
 * esas transiciones se apagan y el dibujo salta al estado del tramo.
 */

import type { CSSProperties, ReactNode } from "react";
import {
  PIZZA_CHART_SLICES,
  PIZZA_SCENES,
  type PizzaStep,
} from "@/content/landing-pizza";

const R = 120;
const SLICES = 8;
const COPPER = "#c67d52";
const EMBER = "#f0a26a";
const INK = "#2b241f";
const MONO = "var(--font-geist-mono), ui-monospace, monospace";
const SANS = "var(--font-geist-sans), ui-sans-serif, system-ui, sans-serif";

/** Colores del cierre, en el orden de PIZZA_SCENES[6].rows. */
const CHART_COLORS = [COPPER, EMBER, "#9db68f", "#e9d8b8"] as const;

/** Dónde y de qué tamaño está la pizza en cada tramo (viewBox 440 × 360). */
const POSES: Record<PizzaStep, { x: number; y: number; s: number }> = {
  0: { x: 150, y: 184, s: 0.94 },
  1: { x: 150, y: 192, s: 0.86 },
  2: { x: 150, y: 214, s: 0.72 },
  3: { x: 138, y: 186, s: 0.88 },
  4: { x: 118, y: 206, s: 0.62 },
  5: { x: 112, y: 196, s: 0.58 },
  6: { x: 150, y: 184, s: 0.92 },
};

const f = (n: number) => Number(n.toFixed(2));

function polar(r: number, deg: number): [number, number] {
  const a = (deg * Math.PI) / 180;
  return [f(r * Math.cos(a)), f(r * Math.sin(a))];
}

function sliceStart(i: number) {
  return -90 + i * (360 / SLICES);
}

function wedge(i: number, r: number) {
  const a0 = sliceStart(i);
  const [x0, y0] = polar(r, a0);
  const [x1, y1] = polar(r, a0 + 360 / SLICES);
  return `M0 0L${x0} ${y0}A${r} ${r} 0 0 1 ${x1} ${y1}Z`;
}

function move(x: number, y: number, s = 1): string {
  return `translate(${f(x)}px, ${f(y)}px) scale(${s})`;
}

/** Objeto que entra al tramo: aparece y sube un poco. */
function shown(on: boolean, dy = 10): CSSProperties {
  return { opacity: on ? 1 : 0, transform: on ? move(0, 0) : move(0, dy) };
}

/** Escala desde su propio centro (mesa, horno). */
function grown(on: boolean, origin = "50% 50%"): CSSProperties {
  return {
    opacity: on ? 1 : 0,
    transform: on ? "scale(1)" : "scale(0.94)",
    transformBox: "fill-box",
    transformOrigin: origin,
  };
}

function popAt(on: boolean, delay: number): { className: string; style: CSSProperties } {
  return {
    className: on ? "pz-pop" : "",
    style: { animationDelay: `${delay}s`, transformBox: "fill-box", transformOrigin: "50% 50%" },
  };
}

function Slice({ i, step }: { i: number; step: PizzaStep }) {
  const mid = sliceStart(i) + 180 / SLICES;
  const chart = step === 6;
  const baked = step >= 2;
  const cut = step >= 3 && step < 6;
  const out = step === 3 && i === 1 ? 24 : chart ? 7 : 0;
  const [ox, oy] = polar(out, mid);
  const building = step === 0;
  const [pepX, pepY] = polar(i % 2 ? 70 : 60, mid + (i % 2 ? -8 : 7));
  const [basX, basY] = polar(92, mid + (i % 2 ? 9 : -9));
  const [olvX, olvY] = polar(34, mid + 14);
  const [b1x, b1y] = polar(48, mid - 15);
  const [b2x, b2y] = polar(84, mid + 16);
  const [cutX, cutY] = polar(R - 2, sliceStart(i));
  const toppings = chart ? 0 : 1;

  return (
    <g className="pz-t pz-slow" style={{ transform: move(ox, oy) }}>
      <path d={wedge(i, R)} fill="#c98a4b" />
      <path d={wedge(i, R - 4)} fill="#dda463" />
      {/* Borde de queso: el modificador del pedido */}
      <path
        d={`M${polar(R - 9, sliceStart(i)).join(" ")}A${R - 9} ${R - 9} 0 0 1 ${polar(R - 9, sliceStart(i) + 45).join(" ")}`}
        fill="none"
        stroke="#f7dc8f"
        strokeWidth={5}
        {...popAt(building, 0.95 + i * 0.03)}
      />
      <path d={wedge(i, R - 14)} fill="#b8452c" />
      <path
        d={wedge(i, R - 19)}
        strokeWidth={0.8}
        className="pz-t pz-bake"
        style={{ fill: baked ? "#eeb55a" : "#f5df9f", stroke: baked ? "#eeb55a" : "#f5df9f" }}
      />
      <g className="pz-t" style={{ opacity: baked && !chart ? 0.85 : 0 }}>
        <circle cx={b1x} cy={b1y} r={3.4} fill="#d5873a" />
        <circle cx={b2x} cy={b2y} r={2.6} fill="#d5873a" />
      </g>
      <g className="pz-t" style={{ opacity: toppings }}>
        <g {...popAt(building, 0.3 + i * 0.06)}>
          <circle cx={pepX} cy={pepY} r={12.5} fill="#9f3220" />
          <circle cx={pepX} cy={pepY} r={9.5} fill="#bd4529" />
          <circle cx={f(pepX - 3)} cy={f(pepY - 2)} r={1.6} fill="#e9946a" />
          <circle cx={f(pepX + 3)} cy={f(pepY + 3)} r={1.3} fill="#e9946a" />
        </g>
        {i % 2 === 0 ? (
          <circle
            cx={olvX}
            cy={olvY}
            r={4.6}
            fill="none"
            stroke="#2a211c"
            strokeWidth={3}
            {...popAt(building, 0.55 + i * 0.05)}
          />
        ) : (
          <g {...popAt(building, 0.55 + i * 0.05)}>
            <ellipse
              cx={basX}
              cy={basY}
              rx={9}
              ry={4.4}
              fill="#4d7a39"
              transform={`rotate(${f(mid + 60)} ${basX} ${basY})`}
            />
          </g>
        )}
      </g>
      <line
        x1={0}
        y1={0}
        x2={cutX}
        y2={cutY}
        stroke="#3b1d10"
        strokeWidth={2.4}
        strokeLinecap="round"
        strokeDasharray={R}
        className="pz-t pz-slow"
        style={{ strokeDashoffset: cut ? 0 : R, opacity: cut ? 0.85 : 0 }}
      />
      <path
        d={wedge(i, R)}
        className="pz-t"
        fill={CHART_COLORS[PIZZA_CHART_SLICES[i] ?? 0]}
        style={{ opacity: chart ? 1 : 0 }}
      />
    </g>
  );
}

function Rows({
  rows,
  x,
  y,
  width,
  gap = 24,
  size = 11.5,
  ink = "#e4e4e7",
  muted = "#a1a1aa",
  stagger,
}: {
  rows: readonly (readonly [string, string])[];
  x: number;
  y: number;
  width: number;
  gap?: number;
  size?: number;
  ink?: string;
  muted?: string;
  stagger?: boolean;
}) {
  return (
    <>
      {rows.map(([label, value], i) => (
        <g key={label} {...popAt(Boolean(stagger), 0.2 + i * 0.38)}>
          <text x={x} y={y + i * gap} fontFamily={SANS} fontSize={size} fill={muted}>
            {label}
          </text>
          <text
            x={x + width}
            y={y + i * gap}
            fontFamily={MONO}
            fontSize={size}
            fill={ink}
            textAnchor="end"
          >
            {value}
          </text>
        </g>
      ))}
    </>
  );
}

function Card({
  x,
  y,
  w,
  h,
  head,
  children,
}: {
  x: number;
  y: number;
  w: number;
  h: number;
  head: string;
  children: ReactNode;
}) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <rect width={w} height={h} rx={12} fill="#141110" stroke={COPPER} strokeOpacity={0.45} />
      <text x={14} y={22} fontFamily={MONO} fontSize={9} letterSpacing={1.4} fill={COPPER}>
        {head}
      </text>
      <line x1={14} x2={w - 14} y1={32} y2={32} stroke="#ffffff" strokeOpacity={0.08} />
      {children}
    </g>
  );
}

export function PizzaScene({ step, className }: { step: PizzaStep; className?: string }) {
  const pose = POSES[step];
  const scene = PIZZA_SCENES[step];
  const at = (k: PizzaStep) => step === k;

  return (
    <svg
      viewBox="0 0 440 360"
      role="img"
      aria-label={scene?.caption ?? "Pizza"}
      className={className}
      data-step={step}
    >
      <defs>
        <filter id="pz-glow" x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="4" result="b" />
          <feMerge>
            <feMergeNode in="b" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
        <filter id="pz-shadow" x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="9" />
        </filter>
        <radialGradient id="pz-fire" cx="50%" cy="70%" r="60%">
          <stop offset="0%" stopColor="#ffb36b" stopOpacity="0.75" />
          <stop offset="45%" stopColor="#e2672f" stopOpacity="0.35" />
          <stop offset="100%" stopColor="#e2672f" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="pz-oven" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#2a1c15" />
          <stop offset="100%" stopColor="#120c09" />
        </linearGradient>
        <clipPath id="pz-paper-clip">
          <rect x={262} y={96} width={168} height={262} />
        </clipPath>
      </defs>

      {/* ── Detrás de la pizza ─────────────────────────────────────────── */}
      {/* Atender: la mesa y el plato */}
      <g className="pz-t" style={grown(at(1))}>
        <circle cx={150} cy={192} r={140} fill="#1d1510" stroke="#3a2a1f" strokeWidth={2} />
        <circle cx={150} cy={192} r={118} fill="none" stroke="#ffffff" strokeOpacity={0.04} />
        <circle cx={150} cy={192} r={112} fill="#232325" stroke="#3f3f43" />
      </g>
      {/* Preparar: horno de barro con fuego */}
      <g className="pz-t" style={grown(at(2), "50% 100%")}>
        <path
          d="M26 318L26 200A124 124 0 0 1 274 200L274 318Z"
          fill="url(#pz-oven)"
          stroke={COPPER}
          strokeOpacity={0.6}
          strokeWidth={1.5}
        />
        <path d="M46 318L46 206A104 104 0 0 1 254 206L254 318Z" fill="#0c0807" />
        <ellipse cx={150} cy={262} rx={122} ry={78} fill="url(#pz-fire)" className={at(2) ? "pz-flicker" : ""} />
        <line x1={14} x2={286} y1={318} y2={318} stroke={COPPER} strokeOpacity={0.5} strokeWidth={2} />
        <circle cx={150} cy={214} r={98} fill="none" stroke="#ffffff" strokeOpacity={0.07} strokeWidth={3} />
        <circle
          cx={150}
          cy={214}
          r={98}
          fill="none"
          stroke={EMBER}
          strokeWidth={3}
          strokeLinecap="round"
          strokeDasharray={616}
          strokeDashoffset={616}
          transform="rotate(-90 150 214)"
          className={at(2) ? "pz-timer" : ""}
          filter="url(#pz-glow)"
        />
        <g className={at(2) ? "pz-steam" : ""} fill="none" stroke="#ffffff" strokeOpacity={0.22} strokeWidth={2.5} strokeLinecap="round">
          <path d="M132 64c-8-10 8-16 0-28" />
          <path d="M152 58c-8-10 8-16 0-28" />
          <path d="M172 64c-8-10 8-16 0-28" />
        </g>
      </g>
      {/* Abastecer: la receta baja a la bodega */}
      <g
        className={at(5) ? "pz-t pz-flow" : "pz-t"}
        style={{ opacity: at(5) ? 1 : 0 }}
        fill="none"
        stroke={COPPER}
        strokeOpacity={0.55}
        strokeWidth={1.5}
        strokeDasharray="3 6"
      >
        <path d="M178 182C220 182 226 128 256 128" />
        <path d="M182 196C224 196 226 190 256 190" />
        <path d="M178 210C220 210 226 252 256 252" />
      </g>

      {/* ── La pizza ──────────────────────────────────────────────────── */}
      <g className="pz-t pz-slow" style={{ transform: move(pose.x, pose.y, pose.s) }}>
        <ellipse cx={0} cy={10} rx={124} ry={118} fill="#000000" opacity={0.5} filter="url(#pz-shadow)" />
        <circle
          r={R + 1}
          fill="none"
          stroke={EMBER}
          strokeWidth={1.5}
          className="pz-t"
          style={{ opacity: at(6) ? 0 : 0.35 }}
          filter="url(#pz-glow)"
        />
        {Array.from({ length: SLICES }, (_, i) => (
          <Slice key={i} i={i} step={step} />
        ))}
        <g className="pz-t" style={{ opacity: at(6) ? 1 : 0 }}>
          <circle r={44} fill="#121110" />
          <text y={-4} textAnchor="middle" fontFamily={MONO} fontSize={8} letterSpacing={1.4} fill={COPPER}>
            VENTAS
          </text>
          <text y={12} textAnchor="middle" fontFamily={MONO} fontSize={11} fill="#fafafa">
            $1.284.300
          </text>
        </g>
      </g>

      {/* ── Delante y al lado ─────────────────────────────────────────── */}
      {/* Vender: el pedido en la pantalla */}
      <g className="pz-t" style={shown(at(0))}>
        <Card x={276} y={104} w={154} h={124} head={PIZZA_SCENES[0]?.head ?? ""}>
          <Rows rows={(PIZZA_SCENES[0]?.rows ?? []).slice(0, 2)} x={14} y={56} width={126} size={11} stagger={at(0)} />
          <line x1={14} x2={140} y1={88} y2={88} stroke="#ffffff" strokeOpacity={0.08} />
          <g {...popAt(at(0), 1.0)}>
            <text x={14} y={110} fontFamily={SANS} fontSize={12} fontWeight={600} fill="#fafafa">
              {PIZZA_SCENES[0]?.rows[2]?.[0]}
            </text>
            <text x={140} y={110} textAnchor="end" fontFamily={MONO} fontSize={13} fontWeight={600} fill={EMBER}>
              {PIZZA_SCENES[0]?.rows[2]?.[1]}
            </text>
          </g>
        </Card>
      </g>

      {/* Atender: bandera de la mesa y su cuenta */}
      <g className="pz-t" style={shown(at(1), -12)}>
        <g className={at(1) ? "pz-wave" : ""} style={{ transformBox: "fill-box", transformOrigin: "0% 100%" }}>
          <line x1={164} y1={180} x2={206} y2={86} stroke="#e2cfae" strokeWidth={2.5} strokeLinecap="round" />
          <path d="M206 64L272 64L264 76L272 88L206 88Z" fill={COPPER} filter="url(#pz-glow)" />
          <text x={214} y={80} fontFamily={MONO} fontSize={10.5} fontWeight={700} fill="#140c08">
            MESA 4
          </text>
        </g>
      </g>
      <g className="pz-t" style={shown(at(1))}>
        <Card x={300} y={150} w={128} h={92} head={PIZZA_SCENES[1]?.head ?? ""}>
          <circle cx={112} cy={19} r={3.5} fill="#9db68f" className={at(1) ? "pz-blink" : ""} />
          <Rows rows={PIZZA_SCENES[1]?.rows ?? []} x={14} y={56} width={100} />
        </Card>
      </g>

      {/* Preparar: la comanda en la pantalla de cocina */}
      <g className="pz-t" style={shown(at(2))}>
        <Card x={296} y={118} w={132} h={92} head={PIZZA_SCENES[2]?.head ?? ""}>
          <Rows rows={PIZZA_SCENES[2]?.rows ?? []} x={14} y={56} width={104} />
        </Card>
      </g>

      {/* Cobrar: la porción va al terminal de pago */}
      <g className="pz-t" style={shown(at(3))}>
        <g transform="translate(300 92)">
          <g className="pz-t pz-slow" style={{ transform: at(3) ? move(0, 0) : move(0, -26) }}>
            <rect x={26} y={-30} width={66} height={42} rx={6} fill={COPPER} />
            <rect x={26} y={-20} width={66} height={7} fill="#5a3522" />
          </g>
          <rect width={118} height={190} rx={18} fill="#19191b" stroke="#3b3b3e" />
          <rect x={20} y={-2} width={78} height={6} rx={3} fill="#050505" />
          <rect x={12} y={18} width={94} height={70} rx={9} fill="#0d0d0e" stroke={COPPER} strokeOpacity={0.4} />
          <text x={22} y={40} fontFamily={MONO} fontSize={8.5} letterSpacing={1.2} fill={COPPER}>
            {(PIZZA_SCENES[3]?.rows[0]?.[0] ?? "").toUpperCase()}
          </text>
          <text x={22} y={70} fontFamily={MONO} fontSize={18} fontWeight={600} fill="#fafafa">
            {PIZZA_SCENES[3]?.rows[0]?.[1]}
          </text>
          {Array.from({ length: 9 }, (_, k) => (
            <rect
              key={k}
              x={14 + (k % 3) * 32}
              y={102 + Math.floor(k / 3) * 24}
              width={26}
              height={16}
              rx={4}
              fill="#2a2a2d"
            />
          ))}
          <g {...popAt(at(3), 0.9)}>
            <circle cx={106} cy={18} r={14} fill="#9db68f" />
            <path d="M99 18l5 5 9-10" fill="none" stroke="#10140e" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" />
          </g>
          <text x={59} y={210} textAnchor="middle" fontFamily={MONO} fontSize={9} letterSpacing={1.2} fill="#a1a1aa">
            {`${PIZZA_SCENES[3]?.rows[1]?.[0] ?? ""} · ${PIZZA_SCENES[3]?.rows[1]?.[1] ?? ""}`.toUpperCase()}
          </text>
        </g>
      </g>

      {/* Documentar: la boleta sale de la impresora */}
      <g className="pz-t" style={{ opacity: at(4) ? 1 : 0 }}>
        <g clipPath="url(#pz-paper-clip)">
          <g className="pz-t pz-feed" style={{ transform: at(4) ? move(0, 0) : move(0, -250) }}>
            <path
              d="M280 92L412 92L412 324L405 330L398 324L391 330L384 324L377 330L370 324L363 330L356 324L349 330L342 324L335 330L328 324L321 330L314 324L307 330L300 324L293 330L286 324L280 330Z"
              fill="#f4eee2"
            />
            <text x={346} y={118} textAnchor="middle" fontFamily={MONO} fontSize={9.5} fontWeight={700} fill={INK}>
              {PIZZA_SCENES[4]?.head}
            </text>
            <line x1={290} x2={402} y1={128} y2={128} stroke={INK} strokeOpacity={0.4} strokeDasharray="2 3" />
            <Rows
              rows={(PIZZA_SCENES[4]?.rows ?? []).slice(0, 3)}
              x={290}
              y={148}
              width={112}
              gap={18}
              size={10}
              ink={INK}
              muted={INK}
            />
            <line x1={290} x2={402} y1={196} y2={196} stroke={INK} strokeOpacity={0.4} strokeDasharray="2 3" />
            <text x={290} y={214} fontFamily={MONO} fontSize={11} fontWeight={700} fill={INK}>
              {PIZZA_SCENES[4]?.rows[3]?.[0]}
            </text>
            <text x={402} y={214} textAnchor="end" fontFamily={MONO} fontSize={11} fontWeight={700} fill={INK}>
              {PIZZA_SCENES[4]?.rows[3]?.[1]}
            </text>
            {/* Timbre electrónico: barras de ancho variable */}
            <g fill={INK}>
              {[3, 1, 2, 1, 4, 1, 1, 3, 2, 1, 3, 1, 2, 4, 1, 2, 1, 3, 1, 2, 2, 1, 3, 1, 1, 2, 3, 1, 2, 1, 4, 1].reduce<{ x: number; els: ReactNode[] }>(
                (acc, w, k) => {
                  if (k % 2 === 0) acc.els.push(<rect key={k} x={acc.x} y={232} width={w * 1.4} height={34} />);
                  acc.x += w * 1.4;
                  return acc;
                },
                { x: 296, els: [] },
              ).els}
            </g>
            <text x={346} y={282} textAnchor="middle" fontFamily={MONO} fontSize={7.5} fill={INK}>
              Timbre electrónico SII
            </text>
          </g>
        </g>
        <rect x={264} y={70} width={164} height={34} rx={9} fill="#202022" stroke="#3a3a3d" />
        <rect x={278} y={92} width={136} height={5} rx={2} fill="#050505" />
        <circle cx={412} cy={81} r={3} fill={EMBER} className={at(4) ? "pz-blink" : ""} />
      </g>

      {/* Abastecer: insumos que baja la receta */}
      <g className="pz-t" style={shown(at(5))}>
        {(PIZZA_SCENES[5]?.rows ?? []).map(([label, delta], k) => {
          const before = [0.9, 0.82, 0.76][k] ?? 0.8;
          const after = [0.64, 0.5, 0.58][k] ?? 0.6;
          return (
            <g key={label} transform={`translate(262 ${120 + k * 62})`}>
              <text x={0} y={0} fontFamily={SANS} fontSize={12} fill="#e4e4e7">
                {label}
              </text>
              <text x={164} y={0} textAnchor="end" fontFamily={MONO} fontSize={11.5} fill={EMBER}>
                {delta}
              </text>
              <rect x={0} y={10} width={164} height={10} rx={5} fill="#262626" />
              <rect
                x={0}
                y={10}
                width={164}
                height={10}
                rx={5}
                fill={k === 1 ? EMBER : COPPER}
                className="pz-t pz-level"
                style={{
                  transform: `scaleX(${at(5) ? after : before})`,
                  transformBox: "fill-box",
                  transformOrigin: "0% 50%",
                  transitionDelay: at(5) ? `${0.45 + k * 0.18}s` : "0s",
                }}
              />
            </g>
          );
        })}
      </g>

      {/* Cerrar: la leyenda del gráfico */}
      <g className="pz-t" style={shown(at(6))}>
        <g transform="translate(300 106)">
          <text x={0} y={0} fontFamily={MONO} fontSize={9} letterSpacing={1.4} fill={COPPER}>
            {PIZZA_SCENES[6]?.head}
          </text>
          {(PIZZA_SCENES[6]?.rows ?? []).map(([label, pct], k) => (
            <g key={label} transform={`translate(0 ${30 + k * 30})`}>
              <rect x={0} y={-10} width={11} height={11} rx={2.5} fill={CHART_COLORS[k]} />
              <text x={20} y={0} fontFamily={SANS} fontSize={12.5} fill="#e4e4e7">
                {label}
              </text>
              <text x={128} y={0} textAnchor="end" fontFamily={MONO} fontSize={12} fill="#a1a1aa">
                {pct}
              </text>
            </g>
          ))}
        </g>
      </g>
    </svg>
  );
}
