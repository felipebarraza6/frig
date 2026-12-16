"use client";

import { create } from "zustand";

/**
 * Estado global de la paleta de comandos y de la guía de atajos.
 * Vive aparte del sidebar para que Cmd/Ctrl+K funcione también en las
 * pantallas que ocultan el menú lateral (terminal de venta, cocina).
 */
interface CommandPaletteState {
  paletteOpen: boolean;
  shortcutsOpen: boolean;
  openPalette: () => void;
  closePalette: () => void;
  togglePalette: () => void;
  openShortcuts: () => void;
  closeShortcuts: () => void;
}

export const useCommandPaletteStore = create<CommandPaletteState>()((set) => ({
  paletteOpen: false,
  shortcutsOpen: false,
  openPalette: () => set({ paletteOpen: true, shortcutsOpen: false }),
  closePalette: () => set({ paletteOpen: false }),
  togglePalette: () => set((s) => ({ paletteOpen: !s.paletteOpen, shortcutsOpen: false })),
  openShortcuts: () => set({ shortcutsOpen: true, paletteOpen: false }),
  closeShortcuts: () => set({ shortcutsOpen: false }),
}));
