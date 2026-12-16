"use client";

import Link from "next/link";
import { Modal, ModalBody } from "@/components/ui/modal";
import { KEYBOARD_SHORTCUTS, formatShortcutKey, isMacPlatform } from "@/lib/keyboard";

interface ShortcutsDialogProps {
  open: boolean;
  onClose: () => void;
}

/** Guía de atajos de teclado. Se abre con "?" o desde la paleta de comandos. */
export function ShortcutsDialog({ open, onClose }: ShortcutsDialogProps) {
  const mac = isMacPlatform();
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Atajos de teclado"
      description={
        mac
          ? "En Mac el modificador es ⌘ (Command)."
          : "En Windows y Linux el modificador es Ctrl."
      }
      size="md"
      containerClassName="z-[90]"
    >
      <ModalBody className="flex flex-col gap-5">
        {KEYBOARD_SHORTCUTS.map((group, gi) => (
          <section key={group.title} aria-labelledby={`atajos-grupo-${gi}`}>
            <h3 id={`atajos-grupo-${gi}`} className="text-sm font-semibold text-foreground">
              {group.title}
            </h3>
            <p className="mb-2 text-xs text-muted-foreground">{group.scope}</p>
            <dl className="divide-y divide-border rounded-xl border border-border">
              {group.shortcuts.map((s) => (
                <div key={s.description} className="flex items-center justify-between gap-4 px-3 py-2">
                  <dt className="text-sm text-foreground">{s.description}</dt>
                  <dd className="flex shrink-0 items-center gap-1">
                    {s.keys.map((k, i) => (
                      <span key={`${k}-${i}`} className="flex items-center gap-1">
                        {i > 0 && (
                          <span aria-hidden className="text-xs text-muted-foreground">
                            +
                          </span>
                        )}
                        <kbd className="min-w-[1.75rem] rounded-md border border-border bg-muted px-1.5 py-0.5 text-center font-mono text-xs text-foreground">
                          {formatShortcutKey(k, mac)}
                        </kbd>
                      </span>
                    ))}
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
        <p className="text-xs text-muted-foreground">
          Más detalle en{" "}
          <Link href="/help/guides?slug=atajos-y-accesibilidad" onClick={onClose} className="font-medium text-primary underline underline-offset-2">
            Ayuda → Atajos y accesibilidad
          </Link>
          .
        </p>
      </ModalBody>
    </Modal>
  );
}
