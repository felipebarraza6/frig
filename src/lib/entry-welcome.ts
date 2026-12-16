/**
 * Primer acceso y saludo de la transición de ingreso.
 *
 * La API no dice si es el primer ingreso: login_complete actualiza
 * last_login antes de responder y no lo devuelve. Reglas, en orden:
 *  1. `first_login` en la respuesta, si algún día el backend lo envía.
 *  2. Canje de magic-link que obliga a definir contraseña: cuenta nueva.
 *  3. Si no, por equipo: la primera vez que este usuario entra desde este
 *     navegador (marca en localStorage `frig.welcome_seen.<userId>`).
 */

const SEEN_PREFIX = "frig.welcome_seen.";

export interface FirstAccessInput {
  userId: string | number | null | undefined;
  /** Campo opcional del backend (no existe hoy). */
  firstLoginFromApi?: unknown;
  /** El usuario acaba de definir su primera contraseña (magic-link). */
  mustSetPassword?: boolean;
  storage?: Pick<Storage, "getItem"> | null;
}

export function welcomeSeenKey(userId: string | number): string {
  return `${SEEN_PREFIX}${userId}`;
}

export function isFirstAccess({
  userId,
  firstLoginFromApi,
  mustSetPassword,
  storage,
}: FirstAccessInput): boolean {
  if (firstLoginFromApi === true) return true;
  if (firstLoginFromApi === false) return false;
  if (mustSetPassword) return true;
  if (userId == null || String(userId) === "") return false;
  const store = storage === undefined ? safeLocalStorage() : storage;
  if (!store) return false;
  try {
    return store.getItem(welcomeSeenKey(userId)) == null;
  } catch {
    return false;
  }
}

export function markWelcomeSeen(
  userId: string | number | null | undefined,
  storage: Pick<Storage, "setItem"> | null = safeLocalStorage(),
): void {
  if (userId == null || String(userId) === "" || !storage) return;
  try {
    storage.setItem(welcomeSeenKey(userId), new Date().toISOString());
  } catch {
    // almacenamiento lleno o bloqueado: la bienvenida puede repetirse
  }
}

/** Nombre corto para "Hola de nuevo, …". */
export function greetingNameFor(
  user:
    | {
        first_name?: string | null;
        full_name?: string | null;
        username?: string | null;
        email?: string | null;
      }
    | null
    | undefined,
): string | null {
  if (!user) return null;
  const first = user.first_name?.trim();
  if (first) return first.split(/\s+/)[0];
  const full = user.full_name?.trim();
  if (full) return full.split(/\s+/)[0];
  const username = user.username?.trim();
  if (username && !username.includes("@")) return username;
  return null;
}

function safeLocalStorage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}
