import { create } from "zustand";

/**
 * Transición de ingreso login → app.
 *
 * Vive fuera del árbol de la página de login a propósito: al guardar la
 * sesión cambia la clave del PersistQueryClientProvider (usuario+sucursal) y
 * todo lo que cuelga de él se remonta. Si el overlay viviera en el estado del
 * login, ese remonte lo borraba y el usuario veía el formulario vacío hasta
 * que la navegación terminaba. Por eso el estado está en un store global y el
 * overlay se renderiza por encima del provider (ver Providers).
 */
export type EntryPhase =
  /** Sin transición. */
  | "idle"
  /** Credenciales aceptadas: cargando config/tema y navegando. */
  | "preparing"
  /** Sesión lista y navegación lanzada: saludo / bienvenida. */
  | "arrived";

export interface EntryBrand {
  name: string | null;
  logo: string | null;
}

export interface EntryTransitionState {
  phase: EntryPhase;
  brand: EntryBrand;
  /** Nombre corto para el saludo. */
  greetingName: string | null;
  /** Primer acceso: bienvenida larga con botón "Comenzar". */
  firstAccess: boolean;
  /** El layout autenticado ya pintó el contenido de la ruta. */
  appReady: boolean;
  /** Marca de tiempo (ms) en que se llegó a "arrived". */
  arrivedAt: number | null;
  begin: (brand: EntryBrand) => void;
  arrive: (info: { greetingName: string | null; firstAccess: boolean }) => void;
  markAppReady: () => void;
  finish: () => void;
}

const INITIAL = {
  phase: "idle" as EntryPhase,
  brand: { name: null, logo: null } as EntryBrand,
  greetingName: null,
  firstAccess: false,
  appReady: false,
  arrivedAt: null,
};

export const useEntryTransition = create<EntryTransitionState>()((set, get) => ({
  ...INITIAL,
  begin: (brand) => set({ ...INITIAL, phase: "preparing", brand }),
  arrive: ({ greetingName, firstAccess }) => {
    if (get().phase === "idle") return;
    set({ phase: "arrived", greetingName, firstAccess, arrivedAt: Date.now() });
  },
  markAppReady: () => {
    if (get().phase === "idle" || get().appReady) return;
    set({ appReady: true });
  },
  finish: () => set({ ...INITIAL }),
}));
