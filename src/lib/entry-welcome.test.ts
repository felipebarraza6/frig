import { beforeEach, describe, expect, it } from "vitest";
import {
  greetingNameFor,
  isFirstAccess,
  markWelcomeSeen,
  welcomeSeenKey,
} from "./entry-welcome";
import { useEntryTransition } from "./store/entry-transition";

function memoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => (map.has(k) ? map.get(k)! : null),
    setItem: (k: string, v: string) => void map.set(k, v),
  };
}

describe("isFirstAccess", () => {
  it("usa first_login del backend cuando viene", () => {
    const storage = memoryStorage();
    storage.setItem(welcomeSeenKey(7), "x");
    expect(isFirstAccess({ userId: 7, firstLoginFromApi: true, storage })).toBe(true);
    expect(isFirstAccess({ userId: 7, firstLoginFromApi: false, mustSetPassword: true, storage })).toBe(false);
  });

  it("magic-link con contraseña nueva cuenta como primer acceso", () => {
    const storage = memoryStorage();
    storage.setItem(welcomeSeenKey(7), "x");
    expect(isFirstAccess({ userId: 7, mustSetPassword: true, storage })).toBe(true);
  });

  it("por equipo: primera vez sí, después no", () => {
    const storage = memoryStorage();
    expect(isFirstAccess({ userId: 7, storage })).toBe(true);
    markWelcomeSeen(7, storage);
    expect(isFirstAccess({ userId: 7, storage })).toBe(false);
    expect(isFirstAccess({ userId: 8, storage })).toBe(true);
  });

  it("sin usuario o sin almacenamiento no muestra bienvenida", () => {
    expect(isFirstAccess({ userId: null, storage: memoryStorage() })).toBe(false);
    expect(isFirstAccess({ userId: 7, storage: null })).toBe(false);
  });
});

describe("greetingNameFor", () => {
  it("prefiere el primer nombre", () => {
    expect(greetingNameFor({ first_name: "Felipe Andrés", full_name: "X Y" })).toBe("Felipe");
    expect(greetingNameFor({ full_name: "Manuel Rojas" })).toBe("Manuel");
    expect(greetingNameFor({ username: "manu" })).toBe("manu");
  });

  it("no saluda con un correo", () => {
    expect(greetingNameFor({ username: "a@b.cl" })).toBeNull();
    expect(greetingNameFor(null)).toBeNull();
  });
});

describe("useEntryTransition", () => {
  beforeEach(() => useEntryTransition.getState().finish());

  it("recorre preparing → arrived → idle", () => {
    const s = useEntryTransition.getState();
    s.begin({ name: "Michillan", logo: null });
    expect(useEntryTransition.getState().phase).toBe("preparing");
    useEntryTransition.getState().arrive({ greetingName: "Felipe", firstAccess: false });
    expect(useEntryTransition.getState().phase).toBe("arrived");
    expect(useEntryTransition.getState().arrivedAt).not.toBeNull();
    useEntryTransition.getState().markAppReady();
    expect(useEntryTransition.getState().appReady).toBe(true);
    useEntryTransition.getState().finish();
    expect(useEntryTransition.getState().phase).toBe("idle");
  });

  it("sin transición activa, arrive y markAppReady no hacen nada", () => {
    useEntryTransition.getState().arrive({ greetingName: "x", firstAccess: true });
    useEntryTransition.getState().markAppReady();
    const st = useEntryTransition.getState();
    expect(st.phase).toBe("idle");
    expect(st.appReady).toBe(false);
  });
});
