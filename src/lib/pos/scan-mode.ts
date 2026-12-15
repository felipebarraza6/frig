"use client";

import { useCallback, useSyncExternalStore } from "react";

/** Preferencias del lector por dispositivo (localStorage). Por defecto: activado, con sonido. */
export const SCAN_MODE_STORAGE_KEY = "frig.pos.scanMode";
export const SCAN_BEEP_STORAGE_KEY = "frig.pos.scanBeep";

export function readFlag(key: string, fallback = true): boolean {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (raw === "off") return false;
    if (raw === "on") return true;
    return fallback;
  } catch {
    return fallback;
  }
}

export function writeFlag(key: string, value: boolean): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, value ? "on" : "off");
  } catch {
    // localStorage bloqueado: la preferencia queda solo en memoria.
  }
}

const FLAG_EVENT = "frig:pos-flag";

function subscribeFlags(onChange: () => void) {
  window.addEventListener(FLAG_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(FLAG_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

function usePersistedFlag(key: string): [boolean, (value: boolean) => void] {
  // En el servidor (export estático) el valor por defecto es "activado".
  const value = useSyncExternalStore(
    subscribeFlags,
    () => readFlag(key),
    () => true,
  );
  const update = useCallback(
    (next: boolean) => {
      writeFlag(key, next);
      window.dispatchEvent(new Event(FLAG_EVENT));
    },
    [key],
  );
  return [value, update];
}

export function useScanMode() {
  const [scanMode, setScanMode] = usePersistedFlag(SCAN_MODE_STORAGE_KEY);
  const [scanBeep, setScanBeep] = usePersistedFlag(SCAN_BEEP_STORAGE_KEY);
  return { scanMode, setScanMode, scanBeep, setScanBeep };
}

/** Pitido corto con Web Audio. Falla en silencio si el navegador no lo permite. */
export function playScanBeep(kind: "ok" | "error"): void {
  if (typeof window === "undefined") return;
  try {
    const Ctx =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.value = kind === "ok" ? 1040 : 220;
    gain.gain.value = 0.08;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + (kind === "ok" ? 0.09 : 0.25));
    osc.onended = () => void ctx.close();
  } catch {
    // Sin audio disponible: el aviso visual basta.
  }
}
