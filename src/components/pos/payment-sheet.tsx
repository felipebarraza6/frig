"use client";

import { useEffect, useMemo, useState } from "react";
import { Banknote, CreditCard, Delete, Landmark, Plus, Smartphone, Wallet, X } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn, formatCLP, paymentTypeLabel } from "@/lib/utils";
import type { YggdraPaymentMethod } from "@/lib/api/payments";

/** Línea de pago que entrega la hoja de cobro al carrito. */
export interface SheetPaymentLine {
  payment_method_id: string;
  amount: string;
  cash_received?: string;
}

/** Resumen para la pantalla "Venta lista": qué se cobró y cuánto vuelto entregar. */
export interface PaymentSummary {
  methodLabel: string;
  received: number | null;
  change: number;
}

const LAST_METHOD_KEY = "frig.pos.last-payment-method";

/** Montos sugeridos de efectivo: los billetes (o montos redondos) mayores al total. */
export function quickCashAmounts(total: number, max = 3): number[] {
  const candidates = [1000, 2000, 5000, 10000, 20000, 30000, 40000, 50000, 100000];
  return candidates.filter((amount) => amount > total).slice(0, max);
}

/** Nombre corto del método para botones grandes. */
export function methodLabel(method: Pick<YggdraPaymentMethod, "payment_type" | "name">): string {
  switch (method.payment_type) {
    case "CASH":
      return "Efectivo";
    case "DEBIT_CARD":
      return "Débito";
    case "CREDIT_CARD":
      return "Crédito";
    case "BANK_TRANSFER":
      return "Transferencia";
    default:
      return method.name || paymentTypeLabel(method.payment_type);
  }
}

function MethodIcon({ type, className }: { type?: string | null; className?: string }) {
  switch (type) {
    case "CASH":
      return <Banknote className={className} aria-hidden />;
    case "DEBIT_CARD":
    case "CREDIT_CARD":
      return <CreditCard className={className} aria-hidden />;
    case "BANK_TRANSFER":
      return <Landmark className={className} aria-hidden />;
    case "DIGITAL_WALLET":
      return <Smartphone className={className} aria-hidden />;
    default:
      return <Wallet className={className} aria-hidden />;
  }
}

function readLastMethod(): string | null {
  try {
    return window.localStorage.getItem(LAST_METHOD_KEY);
  } catch {
    return null;
  }
}

function writeLastMethod(id: string) {
  try {
    window.localStorage.setItem(LAST_METHOD_KEY, id);
  } catch {
    // Sin almacenamiento (modo privado): solo se pierde el recordatorio.
  }
}

/** Método que la hoja deja elegido al abrir: el último usado, o Efectivo, o el primero. */
export function defaultMethodId(methods: YggdraPaymentMethod[], lastUsed: string | null): string {
  if (lastUsed && methods.some((m) => m.id === lastUsed)) return lastUsed;
  return methods.find((m) => m.payment_type === "CASH")?.id ?? methods[0]?.id ?? "";
}

interface SplitLine {
  id: string;
  methodId: string;
  amount: string;
  received: string;
}

interface PaymentSheetProps {
  open: boolean;
  onClose: () => void;
  total: number;
  methods: YggdraPaymentMethod[];
  /** Si hay motivo, no se puede confirmar (p. ej. caja cerrada) y se muestra el aviso. */
  blockedReason?: string | null;
  /** Caja donde quedará el cobro, para mostrarla bajo el total. */
  chargeLabel?: string | null;
  busy?: boolean;
  onConfirm: (lines: SheetPaymentLine[], summary: PaymentSummary) => void;
}

const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "00", "0", "del"] as const;

export function PaymentSheet({
  open,
  onClose,
  total,
  methods,
  blockedReason,
  chargeLabel,
  busy = false,
  onConfirm,
}: PaymentSheetProps) {
  const [methodId, setMethodId] = useState("");
  const [received, setReceived] = useState("");
  const [split, setSplit] = useState(false);
  const [lines, setLines] = useState<SplitLine[]>([]);
  const [lastUsed, setLastUsed] = useState<string | null>(null);

  // Cada vez que se abre, parte limpia con el último método usado.
  useEffect(() => {
    if (!open) return;
    const last = readLastMethod();
    /* eslint-disable react-hooks/set-state-in-effect -- reinicio intencional al abrir la hoja */
    setLastUsed(last);
    setMethodId(defaultMethodId(methods, last));
    setReceived("");
    setSplit(false);
    setLines([]);
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [open, methods]);

  const method = methods.find((m) => m.id === methodId);
  const isCash = method?.payment_type === "CASH";
  const receivedNumber = parseInt(received || "0", 10) || 0;
  const missing = isCash && receivedNumber > 0 ? Math.max(0, total - receivedNumber) : 0;
  const change = isCash && receivedNumber > total ? receivedNumber - total : 0;

  const splitPaid = lines.reduce((sum, l) => sum + (parseFloat(l.amount) || 0), 0);
  const splitRemaining = Math.max(0, total - splitPaid);
  const splitChange = lines.reduce((sum, l) => {
    const m = methods.find((x) => x.id === l.methodId);
    if (m?.payment_type !== "CASH") return sum;
    const amount = parseFloat(l.amount) || 0;
    const got = parseInt(l.received || "0", 10) || 0;
    return sum + Math.max(0, got - amount);
  }, 0);

  const canConfirm =
    !busy &&
    !blockedReason &&
    total > 0 &&
    (split
      ? lines.length > 0 && lines.every((l) => l.methodId) && splitPaid >= total
      : Boolean(methodId) && missing === 0);

  const quickAmounts = useMemo(() => quickCashAmounts(total), [total]);

  function confirm() {
    if (!canConfirm) return;
    if (split) {
      const payload: SheetPaymentLine[] = lines.map((l) => ({
        payment_method_id: l.methodId,
        amount: String(parseFloat(l.amount) || 0),
        cash_received: l.received || undefined,
      }));
      const labels = Array.from(
        new Set(
          lines.map((l) => {
            const m = methods.find((x) => x.id === l.methodId);
            return m ? methodLabel(m) : "Pago";
          }),
        ),
      );
      writeLastMethod(lines[0].methodId);
      onConfirm(payload, { methodLabel: labels.join(" + "), received: null, change: splitChange });
      return;
    }
    writeLastMethod(methodId);
    onConfirm(
      [
        {
          payment_method_id: methodId,
          amount: String(total),
          cash_received: isCash && receivedNumber > 0 ? String(receivedNumber) : undefined,
        },
      ],
      {
        methodLabel: method ? methodLabel(method) : "Pago",
        received: isCash ? (receivedNumber > 0 ? receivedNumber : total) : null,
        change,
      },
    );
  }

  function pressKey(key: (typeof KEYS)[number]) {
    setReceived((prev) => {
      if (key === "del") return prev.slice(0, -1);
      const next = `${prev}${key}`.replace(/^0+/, "");
      return next.length > 9 ? prev : next;
    });
  }

  function startSplit() {
    setSplit(true);
    setLines([
      {
        id: `${Date.now()}`,
        methodId: methodId || defaultMethodId(methods, lastUsed),
        amount: String(total),
        received: "",
      },
    ]);
  }

  function addLine() {
    setLines((prev) => [
      ...prev,
      {
        id: `${Date.now()}-${prev.length}`,
        methodId: methods[0]?.id ?? "",
        amount: String(splitRemaining),
        received: "",
      },
    ]);
  }

  function updateLine(id: string, patch: Partial<SplitLine>) {
    setLines((prev) => prev.map((l) => (l.id === id ? { ...l, ...patch } : l)));
  }

  const confirmLabel = busy
    ? "Cobrando…"
    : split
      ? splitRemaining > 0
        ? `Faltan ${formatCLP(splitRemaining)}`
        : `Confirmar ${formatCLP(total)}`
      : missing > 0
        ? `Faltan ${formatCLP(missing)}`
        : isCash
          ? change > 0
            ? `Confirmar · vuelto ${formatCLP(change)}`
            : `Confirmar ${formatCLP(total)} exacto`
          : `Cobrar ${formatCLP(total)}${method ? ` con ${methodLabel(method)}` : ""}`;

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!busy) onClose();
      }}
      ariaLabel="Cobrar"
      hideCloseButton
      size="lg"
      containerClassName="z-[70] items-stretch sm:items-center"
      className="border-0 sm:border"
    >
      <div
        className="flex min-h-0 flex-1 flex-col"
        data-testid="pos-payment-sheet"
        onKeyDown={(e) => {
          if (split || !isCash) {
            if (e.key === "Enter" && canConfirm) {
              e.preventDefault();
              confirm();
            }
            return;
          }
          const target = e.target as HTMLElement;
          if (target.tagName === "INPUT" || target.tagName === "SELECT") return;
          if (/^[0-9]$/.test(e.key)) {
            e.preventDefault();
            pressKey(e.key as (typeof KEYS)[number]);
          } else if (e.key === "Backspace") {
            e.preventDefault();
            pressKey("del");
          } else if (e.key === "Enter" && canConfirm) {
            e.preventDefault();
            confirm();
          }
        }}
      >
        {/* Total */}
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-border/60 px-4 pb-4 pt-[max(1rem,env(safe-area-inset-top))] sm:px-6">
          <div className="min-w-0">
            <p className="text-sm font-medium text-muted-foreground">Total a pagar</p>
            <p className="text-4xl font-bold tabular-nums leading-tight text-foreground sm:text-5xl" data-testid="pos-payment-total">
              {formatCLP(total)}
            </p>
            {chargeLabel && (
              <p className="mt-1 truncate text-xs text-muted-foreground">Se cobra en {chargeLabel}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            aria-label="Volver a la cuenta"
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 py-4 sm:px-6">
          {blockedReason && (
            <p className="rounded-lg border border-warning/30 bg-warning/10 px-3 py-2 text-sm font-medium text-warning" role="alert">
              {blockedReason}
            </p>
          )}

          {methods.length === 0 ? (
            <p className="rounded-lg border border-dashed border-border p-4 text-sm text-muted-foreground">
              No hay métodos de pago activos para el POS. Actívalos en Configuración de pagos.
            </p>
          ) : !split ? (
            <>
              <div role="radiogroup" aria-label="Método de pago" className="grid grid-cols-2 gap-2 sm:grid-cols-[repeat(auto-fit,minmax(150px,1fr))]">
                {methods.map((m) => {
                  const selected = m.id === methodId;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => {
                        setMethodId(m.id);
                        setReceived("");
                      }}
                      className={cn(
                        "relative flex min-h-16 items-center gap-2.5 rounded-xl border-2 px-3 text-left text-base font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        selected
                          ? "border-primary bg-primary/10 text-foreground"
                          : "border-border/60 bg-background text-foreground hover:border-primary/40 hover:bg-muted/50",
                      )}
                    >
                      <MethodIcon type={m.payment_type} className={cn("h-6 w-6 shrink-0", selected ? "text-primary" : "text-muted-foreground")} />
                      <span className="min-w-0 break-words leading-tight">{methodLabel(m)}</span>
                      {lastUsed === m.id && (
                        <span className="absolute right-2 top-1.5 text-[11px] font-medium text-muted-foreground">Último</span>
                      )}
                    </button>
                  );
                })}
              </div>

              {isCash && (
                <div className="flex flex-col gap-3">
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    <button
                      type="button"
                      onClick={() => setReceived(String(total))}
                      className={cn(
                        "min-h-14 rounded-xl border px-3 text-base font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        receivedNumber === total ? "border-primary bg-primary/10" : "border-border/60 hover:bg-muted/50",
                      )}
                    >
                      Exacto
                    </button>
                    {quickAmounts.map((amount) => (
                      <button
                        key={amount}
                        type="button"
                        onClick={() => setReceived(String(amount))}
                        className={cn(
                          "min-h-14 rounded-xl border px-3 text-base font-semibold tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                          receivedNumber === amount ? "border-primary bg-primary/10" : "border-border/60 hover:bg-muted/50",
                        )}
                      >
                        {formatCLP(amount)}
                      </button>
                    ))}
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2 sm:items-stretch">
                    <div className="flex flex-col justify-center gap-2 rounded-xl border border-border/60 bg-muted/20 p-4">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-sm text-muted-foreground">Recibido</span>
                        <span className="text-2xl font-bold tabular-nums" data-testid="pos-payment-received">
                          {receivedNumber > 0 ? formatCLP(receivedNumber) : "Exacto"}
                        </span>
                      </div>
                      <div
                        className={cn(
                          "flex items-baseline justify-between gap-2 border-t border-border/60 pt-2",
                          missing > 0 ? "text-warning" : "text-success",
                        )}
                        aria-live="polite"
                      >
                        <span className="text-base font-semibold">{missing > 0 ? "Faltan" : "Vuelto"}</span>
                        <span className="text-4xl font-bold tabular-nums" data-testid="pos-payment-change">
                          {formatCLP(missing > 0 ? missing : change)}
                        </span>
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-1.5" aria-label="Teclado numérico">
                      {KEYS.map((key) => (
                        <button
                          key={key}
                          type="button"
                          onClick={() => pressKey(key)}
                          aria-label={key === "del" ? "Borrar un dígito" : key}
                          className="flex min-h-12 items-center justify-center rounded-lg border border-border/60 bg-background text-lg font-semibold tabular-nums transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:bg-muted"
                        >
                          {key === "del" ? <Delete className="h-5 w-5" /> : key}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {methods.length > 1 && (
                <button
                  type="button"
                  onClick={startSplit}
                  className="inline-flex min-h-11 items-center gap-1.5 self-start rounded-lg px-2 text-sm font-medium text-primary hover:bg-primary/10"
                >
                  <Plus className="h-4 w-4" />
                  Dividir pago
                </button>
              )}
            </>
          ) : (
            <div className="flex flex-col gap-3">
              <p className="text-sm font-medium text-muted-foreground">Pagos</p>
              {lines.map((line) => {
                const m = methods.find((x) => x.id === line.methodId);
                const lineIsCash = m?.payment_type === "CASH";
                return (
                  <div key={line.id} className="flex flex-col gap-2 rounded-xl border border-border/60 p-3">
                    <div className="flex items-end gap-2">
                      <label className="flex min-w-0 flex-1 flex-col gap-1 text-xs font-medium text-muted-foreground">
                        Método
                        <select
                          value={line.methodId}
                          onChange={(e) => updateLine(line.id, { methodId: e.target.value, received: "" })}
                          className="h-11 w-full rounded-lg border border-border/60 bg-background px-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          {methods.map((opt) => (
                            <option key={opt.id} value={opt.id}>
                              {methodLabel(opt)}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="flex w-28 flex-col gap-1 text-xs font-medium text-muted-foreground">
                        Monto
                        <Input
                          inputMode="numeric"
                          value={line.amount}
                          onChange={(e) => updateLine(line.id, { amount: e.target.value.replace(/[^0-9]/g, "") })}
                          className="h-11 text-base tabular-nums"
                        />
                      </label>
                      <button
                        type="button"
                        onClick={() => setLines((prev) => prev.filter((l) => l.id !== line.id))}
                        aria-label="Quitar pago"
                        className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-danger"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                    {lineIsCash && (
                      <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
                        Efectivo recibido (opcional)
                        <Input
                          inputMode="numeric"
                          value={line.received}
                          onChange={(e) => updateLine(line.id, { received: e.target.value.replace(/[^0-9]/g, "") })}
                          placeholder="Para calcular el vuelto"
                          className="h-11 text-base tabular-nums"
                        />
                      </label>
                    )}
                  </div>
                );
              })}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={addLine}
                  disabled={splitRemaining <= 0}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-sm font-medium text-primary hover:bg-primary/10 disabled:opacity-50"
                >
                  <Plus className="h-4 w-4" />
                  Otro pago
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSplit(false);
                    setLines([]);
                  }}
                  className="inline-flex min-h-11 items-center rounded-lg px-2 text-sm font-medium text-muted-foreground hover:bg-muted"
                >
                  Pagar con un solo método
                </button>
              </div>
              <div className="flex flex-col gap-1 rounded-xl bg-muted/30 p-3 text-sm">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Pagado</span>
                  <span className="font-semibold tabular-nums">{formatCLP(splitPaid)}</span>
                </div>
                {splitRemaining > 0 && (
                  <div className="flex justify-between text-warning">
                    <span className="font-medium">Falta</span>
                    <span className="font-semibold tabular-nums">{formatCLP(splitRemaining)}</span>
                  </div>
                )}
                {splitChange > 0 && (
                  <div className="flex justify-between text-success">
                    <span className="font-medium">Vuelto</span>
                    <span className="text-xl font-bold tabular-nums">{formatCLP(splitChange)}</span>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        <div className="shrink-0 border-t border-border/60 bg-background px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-6">
          <Button
            size="lg"
            onClick={confirm}
            disabled={!canConfirm}
            isLoading={busy}
            data-testid="pos-payment-confirm"
            className="h-14 w-full text-base font-semibold"
          >
            {confirmLabel}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
