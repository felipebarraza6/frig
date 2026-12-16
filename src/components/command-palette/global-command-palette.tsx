"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Keyboard, LogOut, Store } from "lucide-react";
import { useCanSwitchBranch, useSessionStore } from "@/lib/store/session";
import { useCommandPaletteStore } from "@/lib/store/command-palette";
import { useVisibleMenuGroups } from "@/lib/hooks/useVisibleMenuGroups";
import { isCommandPaletteShortcut, isShortcutsHelpKey, isTypingTarget } from "@/lib/keyboard";
import { logout } from "@/lib/api/auth";
import { logoutLocal } from "@/lib/logout-local";
import { loginRedirectUrl } from "@/lib/login-slug";
import { BranchSwitcherModal } from "@/components/branch-switcher-modal";
import { CommandPalette } from "./command-palette";
import { ShortcutsDialog } from "./shortcuts-dialog";
import { menuGroupsToPaletteItems, type CommandPaletteItem } from "./palette-items";

/**
 * Paleta de comandos y guía de atajos para toda la app con sesión.
 *
 * Se monta en el layout de la app (no dentro del sidebar), así Cmd/Ctrl+K y
 * "?" también funcionan en las pantallas sin menú lateral, como el terminal
 * de venta o la cocina. Las pantallas que muestra son las mismas que el menú
 * deja ver al rol actual.
 */
export function GlobalCommandPalette() {
  const queryClient = useQueryClient();
  const paletteOpen = useCommandPaletteStore((s) => s.paletteOpen);
  const shortcutsOpen = useCommandPaletteStore((s) => s.shortcutsOpen);
  const togglePalette = useCommandPaletteStore((s) => s.togglePalette);
  const closePalette = useCommandPaletteStore((s) => s.closePalette);
  const openShortcuts = useCommandPaletteStore((s) => s.openShortcuts);
  const closeShortcuts = useCommandPaletteStore((s) => s.closeShortcuts);
  const [branchSwitcherOpen, setBranchSwitcherOpen] = useState(false);

  const visibleMenuGroups = useVisibleMenuGroups();
  const branches = useSessionStore((s) => s.branches);
  const canSwitchBranch = useCanSwitchBranch() && branches.length > 1;

  const handleLogout = useCallback(async () => {
    try {
      await logout();
    } catch {
      // ignora errores de red en logout
    }
    await logoutLocal(queryClient);
    window.location.assign(loginRedirectUrl(window.location.origin));
  }, [queryClient]);

  const items = useMemo<CommandPaletteItem[]>(() => {
    const actions: CommandPaletteItem[] = [
      {
        href: "",
        label: "Ver atajos de teclado",
        group: "Acciones",
        icon: Keyboard,
        description: "Lista de atajos disponibles",
        keywords: ["ayuda", "teclado", "accesos rápidos", "shortcuts"],
        action: openShortcuts,
      },
    ];
    if (canSwitchBranch) {
      actions.push({
        href: "",
        label: "Cambiar de sucursal",
        group: "Acciones",
        icon: Store,
        keywords: ["local", "sucursal", "tienda"],
        action: () => setBranchSwitcherOpen(true),
      });
    }
    actions.push({
      href: "",
      label: "Cerrar sesión",
      group: "Acciones",
      icon: LogOut,
      keywords: ["salir", "logout"],
      action: handleLogout,
    });
    return [...menuGroupsToPaletteItems(visibleMenuGroups), ...actions];
  }, [visibleMenuGroups, canSwitchBranch, handleLogout, openShortcuts]);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.defaultPrevented) return;
      if (isCommandPaletteShortcut(e)) {
        e.preventDefault();
        togglePalette();
        return;
      }
      if (isShortcutsHelpKey(e) && !isTypingTarget(e.target)) {
        // Con la paleta abierta el foco está en su buscador (campo de texto),
        // así que "?" se escribe ahí y no abre la guía.
        e.preventDefault();
        openShortcuts();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [togglePalette, openShortcuts]);

  return (
    <>
      <CommandPalette items={items} open={paletteOpen} onClose={closePalette} />
      <ShortcutsDialog open={shortcutsOpen} onClose={closeShortcuts} />
      {canSwitchBranch && (
        <BranchSwitcherModal open={branchSwitcherOpen} onClose={() => setBranchSwitcherOpen(false)} />
      )}
    </>
  );
}
