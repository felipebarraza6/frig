"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { AnimatePresence, m, LazyMotion, domAnimation } from "framer-motion";
import { Search, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { modKeyLabel } from "@/lib/keyboard";
import { searchPaletteItems, type CommandPaletteItem } from "./palette-items";

export type { CommandPaletteItem } from "./palette-items";

const RECENT_KEY = "frig.cmdk.recent";
const MAX_RECENT = 5;
const MAX_RESULTS = 20;
/** Cuántos resultados se pueden abrir directo con ⌘/Ctrl + número. */
const QUICK_PICK = 5;

interface CommandPaletteProps {
  items: CommandPaletteItem[];
  open: boolean;
  onClose: () => void;
}

function getRecentPaths(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(RECENT_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(parsed) ? parsed.filter((p): p is string => typeof p === "string") : [];
  } catch {
    return [];
  }
}

function addRecentPath(href: string) {
  if (typeof window === "undefined" || !href) return;
  try {
    const current = getRecentPaths().filter((p) => p !== href);
    const next = [href, ...current].slice(0, MAX_RECENT);
    localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {
    // localStorage bloqueado: la paleta funciona sin recientes.
  }
}

interface Section {
  label: string;
  items: CommandPaletteItem[];
}

/**
 * Paleta de comandos (Cmd+K en Mac, Ctrl+K en Windows/Linux).
 *
 * Accesibilidad: sigue el patrón combobox + listbox de WAI-ARIA. El foco se
 * queda en el buscador y `aria-activedescendant` indica el resultado activo,
 * así el lector de pantalla lo anuncia sin mover el foco. Al cerrar, el foco
 * vuelve al control que abrió la paleta.
 */
export function CommandPalette({ items, open, onClose }: CommandPaletteProps) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [recentPaths, setRecentPaths] = useState<string[]>([]);
  const listRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const previouslyFocused = useRef<HTMLElement | null>(null);
  const baseId = useId();
  const titleId = `${baseId}-title`;
  const listId = `${baseId}-list`;
  const optionId = (index: number) => `${baseId}-opt-${index}`;
  const mod = modKeyLabel();

  // Al abrir: limpiar búsqueda, leer recientes y recordar el foco previo.
  // Al cerrar: devolver el foco a donde estaba.
  const wasOpen = useRef(false);
  useEffect(() => {
    if (open && !wasOpen.current) {
      previouslyFocused.current =
        document.activeElement instanceof HTMLElement ? document.activeElement : null;
      setQuery("");
      setSelectedIndex(0);
      setRecentPaths(getRecentPaths());
    }
    if (!open && wasOpen.current) {
      const target = previouslyFocused.current;
      previouslyFocused.current = null;
      if (target && document.contains(target)) window.setTimeout(() => target.focus(), 0);
    }
    wasOpen.current = open;
  }, [open]);

  const sections = useMemo<Section[]>(() => {
    const trimmed = query.trim();
    if (trimmed) {
      return [{ label: "Resultados", items: searchPaletteItems(items, trimmed, MAX_RESULTS) }];
    }
    const recentItems = recentPaths
      .map((href) => items.find((i) => i.href === href))
      .filter((i): i is CommandPaletteItem => !!i);
    const recentHrefs = new Set(recentItems.map((i) => i.href));
    const groups = new Map<string, CommandPaletteItem[]>();
    for (const item of items) {
      if (item.href && recentHrefs.has(item.href)) continue;
      const g = item.group ?? "Otros";
      if (!groups.has(g)) groups.set(g, []);
      groups.get(g)!.push(item);
    }
    const result: Section[] = [];
    if (recentItems.length > 0) result.push({ label: "Recientes", items: recentItems });
    for (const [label, groupItems] of groups) result.push({ label, items: groupItems });
    return result;
  }, [query, items, recentPaths]);

  const flatList = useMemo(() => sections.flatMap((s) => s.items), [sections]);
  const activeIndex = flatList.length === 0 ? -1 : Math.min(selectedIndex, flatList.length - 1);

  useEffect(() => {
    if (!listRef.current || activeIndex < 0) return;
    const selected = listRef.current.querySelector("[data-selected]");
    selected?.scrollIntoView?.({ block: "nearest" });
  }, [activeIndex]);

  const executeItem = useCallback(
    (item: CommandPaletteItem) => {
      onClose();
      if (item.action) {
        item.action();
      } else if (item.href) {
        addRecentPath(item.href);
        router.push(item.href);
      }
    },
    [router, onClose],
  );

  function handleKeyDown(e: ReactKeyboardEvent<HTMLDivElement>) {
    if (e.key === "Escape") {
      // Que no cierre también un modal que esté debajo.
      e.stopPropagation();
      e.preventDefault();
      onClose();
      return;
    }
    if (e.key === "Tab") {
      // Trampa de foco: solo el buscador y el botón cerrar son tabulables.
      const focusables = panelRef.current?.querySelectorAll<HTMLElement>("input, button");
      if (!focusables || focusables.length === 0) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
      return;
    }
    if (flatList.length === 0) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setSelectedIndex((activeIndex + 1) % flatList.length);
      return;
    }
    if (e.key === "ArrowUp") {
      e.preventDefault();
      setSelectedIndex((activeIndex - 1 + flatList.length) % flatList.length);
      return;
    }
    if (e.key === "Enter" && activeIndex >= 0) {
      e.preventDefault();
      executeItem(flatList[activeIndex]);
      return;
    }
    if ((e.metaKey || e.ctrlKey) && e.key >= "1" && e.key <= String(QUICK_PICK)) {
      const target = flatList[Number(e.key) - 1];
      if (target) {
        e.preventDefault();
        executeItem(target);
      }
    }
  }

  if (typeof window === "undefined") return null;

  const resultCount = flatList.length;
  const searching = !!query.trim();
  let runningIndex = 0;

  return createPortal(
    <LazyMotion features={domAnimation} strict>
      <AnimatePresence>
        {open && (
          <div
            className="fixed inset-0 z-50 flex items-start justify-center p-4 pt-[15vh]"
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            onKeyDown={handleKeyDown}
          >
            <m.div
              key="cp-overlay"
              aria-hidden
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18 }}
              onClick={onClose}
              className="absolute inset-0 bg-black/40 backdrop-blur-sm"
            />
            <m.div
              key="cp-panel"
              ref={panelRef}
              initial={{ opacity: 0, y: 16, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 10, scale: 0.97 }}
              transition={{ type: "spring", stiffness: 420, damping: 32 }}
              className="neon-border relative z-10 w-full max-w-lg rounded-2xl p-px"
            >
              {/* Halo neón difuso detrás del panel */}
              <div aria-hidden className="neon-border-glow absolute -inset-1.5 -z-10 rounded-3xl" />
              <div className="overflow-hidden rounded-[calc(1rem-1px)] bg-background/95 backdrop-blur-2xl">
                <h2 id={titleId} className="sr-only">
                  Paleta de comandos
                </h2>
                <div className="flex items-center gap-2.5 px-4 py-3.5">
                  <Search aria-hidden className="h-4 w-4 shrink-0 text-primary" />
                  <input
                    value={query}
                    onChange={(e) => {
                      setQuery(e.target.value);
                      setSelectedIndex(0);
                    }}
                    placeholder="Buscar pantallas y acciones…"
                    aria-label="Buscar pantallas y acciones"
                    role="combobox"
                    aria-expanded="true"
                    aria-controls={listId}
                    aria-autocomplete="list"
                    aria-activedescendant={activeIndex >= 0 ? optionId(activeIndex) : undefined}
                    autoComplete="off"
                    spellCheck={false}
                    className="h-8 flex-1 bg-transparent text-sm text-foreground caret-primary outline-none placeholder:text-muted-foreground"
                    autoFocus
                  />
                  <kbd
                    aria-hidden
                    className="rounded-md border border-border bg-background px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground"
                  >
                    esc
                  </kbd>
                  <button
                    type="button"
                    onClick={onClose}
                    aria-label="Cerrar paleta de comandos"
                    className="rounded-lg p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <X aria-hidden className="h-4 w-4" />
                  </button>
                </div>

                <div aria-hidden className="h-px bg-gradient-to-r from-transparent via-border to-transparent" />

                <p role="status" aria-live="polite" className="sr-only">
                  {resultCount === 0
                    ? "Sin resultados"
                    : `${resultCount} ${resultCount === 1 ? "resultado" : "resultados"}`}
                </p>

                <div
                  ref={listRef}
                  id={listId}
                  role="listbox"
                  aria-label="Resultados"
                  className="max-h-[60vh] overflow-y-auto p-2"
                >
                  {resultCount === 0 ? (
                    <div className="flex flex-col items-center gap-2 py-10">
                      <Search aria-hidden className="h-8 w-8 text-muted-foreground/50" />
                      <p className="text-sm text-muted-foreground">No se encontraron resultados</p>
                      <p className="text-xs text-muted-foreground">
                        Prueba con otra palabra, por ejemplo &quot;caja&quot; o &quot;stock&quot;
                      </p>
                    </div>
                  ) : (
                    sections.map((section, sectionIndex) => {
                      const headingId = `${baseId}-g-${sectionIndex}`;
                      return (
                        <div key={section.label} role="group" aria-labelledby={headingId} className="mb-1">
                          <p
                            id={headingId}
                            className={cn(
                              "px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground",
                              searching && "sr-only",
                            )}
                          >
                            {section.label}
                          </p>
                          {section.items.map((item) => {
                            const index = runningIndex++;
                            return (
                              <PaletteItem
                                key={`${section.label}-${item.href}-${item.label}`}
                                id={optionId(index)}
                                item={item}
                                index={index}
                                selected={index === activeIndex}
                                onSelect={() => executeItem(item)}
                                onHover={() => setSelectedIndex(index)}
                                shortcutHint={index < QUICK_PICK ? `${mod}${index + 1}` : undefined}
                                showGroupBadge={section.label === "Recientes" || searching}
                              />
                            );
                          })}
                        </div>
                      );
                    })
                  )}
                </div>

                <div
                  aria-hidden
                  className="flex flex-wrap items-center gap-3 border-t border-border/70 px-4 py-2 text-[11px] text-muted-foreground"
                >
                  <span className="flex items-center gap-1">
                    <kbd className="rounded border border-border bg-background px-1 py-px font-mono">↑↓</kbd>
                    navegar
                  </span>
                  <span className="flex items-center gap-1">
                    <kbd className="rounded border border-border bg-background px-1 py-px font-mono">↵</kbd>
                    abrir
                  </span>
                  <span className="flex items-center gap-1">
                    <kbd className="rounded border border-border bg-background px-1 py-px font-mono">esc</kbd>
                    cerrar
                  </span>
                  <span className="ml-auto">escribe &quot;atajos&quot; para verlos todos</span>
                </div>
              </div>
            </m.div>
          </div>
        )}
      </AnimatePresence>
    </LazyMotion>,
    document.body,
  );
}

function PaletteItem({
  id,
  item,
  selected,
  onSelect,
  onHover,
  shortcutHint,
  showGroupBadge,
  index,
}: {
  id: string;
  item: CommandPaletteItem;
  index: number;
  selected: boolean;
  onSelect: () => void;
  onHover: () => void;
  shortcutHint?: string;
  showGroupBadge?: boolean;
}) {
  const Icon = item.icon;

  return (
    <m.div
      id={id}
      role="option"
      aria-selected={selected}
      onClick={onSelect}
      onMouseMove={selected ? undefined : onHover}
      data-selected={selected || undefined}
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.15, delay: Math.min(index * 0.02, 0.15), ease: "easeOut" }}
      className={cn(
        "relative flex w-full cursor-pointer items-center gap-3 overflow-hidden rounded-xl px-3 py-2 text-left text-sm",
        selected ? "text-primary-foreground" : "text-foreground",
      )}
    >
      {selected && (
        <m.span
          aria-hidden
          layoutId="palette-active"
          transition={{ type: "spring", stiffness: 480, damping: 38 }}
          className="absolute inset-0 rounded-xl bg-primary shadow-sm shadow-primary/40"
        />
      )}
      <span
        aria-hidden
        className={cn(
          "relative flex h-7 w-7 shrink-0 items-center justify-center rounded-lg",
          selected ? "bg-primary-foreground/15" : "bg-primary/[0.08]",
        )}
      >
        {Icon && <Icon className={cn("h-3.5 w-3.5", selected ? "text-primary-foreground" : "text-primary")} />}
      </span>
      <span className="relative min-w-0 flex-1">
        <span className="block truncate font-medium">{item.label}</span>
        {item.description && (
          <span
            className={cn("block truncate text-xs", selected ? "text-primary-foreground/90" : "text-muted-foreground")}
          >
            {item.description}
          </span>
        )}
      </span>
      {showGroupBadge && item.group && (
        <span
          className={cn(
            "relative shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-medium",
            selected ? "bg-primary-foreground/20 text-primary-foreground" : "bg-muted text-muted-foreground",
          )}
        >
          {item.group}
        </span>
      )}
      {shortcutHint !== undefined && (
        <span
          aria-hidden
          className={cn("relative shrink-0 font-mono text-[11px]", selected ? "text-primary-foreground/90" : "text-muted-foreground")}
        >
          {shortcutHint}
        </span>
      )}
    </m.div>
  );
}
