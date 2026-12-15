"use client";

import * as React from "react";
import { useMemo, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useLiveRefetchInterval } from "@/lib/hooks/useLiveRefetchInterval";
import Link from "next/link";
import {
  Plus,
  Minus,
  ArrowDownLeft,
  ArrowUpRight,
  FileDown,
  History,
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Banknote,
  TrendingUp,
  Wallet,
  CreditCard,
  Coins,
  Calculator,
  CalendarDays,
  Unlock,
  Lock,
  FileText,
  X,
  User as UserIcon,
  Smartphone,
  Bitcoin,
  Landmark,
  Check,
  Settings,
  Search,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Skeleton, SkeletonText } from "@/components/ui/skeleton";
import { AnimatedOverlay } from "@/components/ui/animated-overlay";
import { PageHeader } from "@/components/page-header";
import { CASH_KEYS } from "@/lib/api/keys";
import {
  getCurrentCashRegister,
  stationScopedOpenRegister,
  staleOpenCount,
  staleOpenRegistersFromCurrent,
  isTodayOpenRegister,
  getLastClosedCashRegister,
  openCashRegister,
  closeCashRegister,
  getDailySummary,
  cashIn,
  cashOut,
  getMovements,
  cancelMovement,
  fetchCashAudit,
  exportCashAudit,
  exportCashAuditSimple,
  exportCashRegisterMovements,
  getCashRegisters,
  type CashRegisterMovement,
  type CashRegister as CashRegisterType,
} from "@/lib/api/cash-register";
import { fetchCashRegisterStations } from "@/lib/api/cash-register-stations";
import { formatCLP, cn, paymentTypeLabel } from "@/lib/utils";
import { useToast } from "@/lib/store/toast";
import { isPositiveAmount } from "@/lib/validation";
import {
  useCurrentBranch,
  useCurrentBranchStation,
  useCanViewCashRegisterHistory,
  useCashierStationOnly,
  useCanManageCashMovements,
  useCanRegisterCashMovements,
  useCanOpenCashRegister,
  useSessionStore,
  useIsOwner,
  useIsSuperAdmin,
  useIsAdminLocal,
} from "@/lib/store/session";
import { useDownloadFile, exportFilename } from "@/lib/hooks/useDownloadFile";
import { formatRegisterDate } from "@/lib/cash-register-labels";

function numberValue(v: string): string {
  const cleaned = v.replace(/[^0-9]/g, "");
  return cleaned ? (parseInt(cleaned, 10) || 0).toString() : "";
}

function toDecimal(v: string): string {
  const n = parseInt(v || "0", 10);
  return n.toFixed(2);
}

function toNum(v: string | number | null | undefined): number {
  return parseFloat(String(v ?? "0")) || 0;
}

function todayLocal(): string {
  return new Date().toLocaleDateString("en-CA");
}

function hasMultipleOpenGaps(items: CashRegisterType[] | undefined): boolean {
  if (!items || items.length === 0) return false;
  const openByStation = new Map<number | string | null, number>();
  for (const item of items) {
    if (item.status !== "OPEN") continue;
    const key = item.station ?? "legacy";
    openByStation.set(key, (openByStation.get(key) ?? 0) + 1);
  }
  return Array.from(openByStation.values()).some((count) => count > 1);
}

export default function CashRegisterPage() {
  const branch = useCurrentBranch();
  const station = useCurrentBranchStation();
  const queryClient = useQueryClient();
  const [openAmount, setOpenAmount] = useState("");
  const [closeAmount, setCloseAmount] = useState("");
  const [movementAmount, setMovementAmount] = useState("");
  const [movementReason, setMovementReason] = useState("");
  const [movementType, setMovementType] = useState<"CASH_IN" | "CASH_OUT">("CASH_IN");
  const toast = useToast();
  const [tab, setTab] = useState<"summary" | "movements" | "audit" | "history">("summary");
  const [auditDate, setAuditDate] = useState(() => todayLocal());
  const [movementsDate, setMovementsDate] = useState(() => todayLocal());
  const { download: downloadFile, isLoading: isDownloading } = useDownloadFile();
  const [downloadingAuditMode, setDownloadingAuditMode] = useState<"simple" | "full" | null>(null);

  const assignedStationId = station?.station_id ?? null;
  const [selectedStationId, setSelectedStationId] = useState<number | null>(
    assignedStationId ? Number(assignedStationId) : null,
  );
  const canChangeStation = !assignedStationId;
  const [showStationModal, setShowStationModal] = useState(false);
  const [stationSearch, setStationSearch] = useState("");

  const canViewHistory = useCanViewCashRegisterHistory();
  const canManageMovements = useCanManageCashMovements();
  const canRegisterMovements = useCanRegisterCashMovements();
  const canOpenRegister = useCanOpenCashRegister();
  const live30s = useLiveRefetchInterval(30_000);
  const cashierStationOnly = useCashierStationOnly();
  const user = useSessionStore((s) => s.user);
  const isOwner = useIsOwner();
  const isSuperAdmin = useIsSuperAdmin();
  const isAdminLocal = useIsAdminLocal();
  const [historyStatus, setHistoryStatus] = useState<"" | "OPEN" | "CLOSED">("");
  const [historyDate, setHistoryDate] = useState("");
  const [historyPage, setHistoryPage] = useState(1);
  const HISTORY_PAGE_SIZE = 20;

  const [historyActionRegisterId, setHistoryActionRegisterId] = useState<number | null>(null);
  const [historyActionType, setHistoryActionType] = useState<"close" | "open" | null>(null);
  const [historyActionAmounts, setHistoryActionAmounts] = useState<Record<number, string>>({});
  const [staleCloseAmounts, setStaleCloseAmounts] = useState<Record<number, string>>({});

  const {
    data: stations = [],
    isLoading: loadingStations,
    isError: stationsError,
    refetch: refetchStations,
  } = useQuery({
    queryKey: CASH_KEYS.stations,
    queryFn: fetchCashRegisterStations,
    enabled: !!branch,
    staleTime: 60_000,
  });

  const { data: openRegistersPage } = useQuery({
    queryKey: CASH_KEYS.openList,
    queryFn: () => getCashRegisters({ status: "OPEN" }),
    enabled: !!branch,
    staleTime: 15_000,
    refetchInterval: live30s,
  });

  const openRegisterByStationId = useMemo(() => {
    const map = new Map<number, CashRegisterType>();
    if (openRegistersPage?.results) {
      for (const reg of openRegistersPage.results) {
        if (reg.station) {
          map.set(Number(reg.station), reg);
        }
      }
    }
    return map;
  }, [openRegistersPage]);

  const filteredStations = useMemo(() => {
    if (!stationSearch.trim()) return stations;
    const q = stationSearch.toLowerCase().trim();
    return stations.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        (s.code && s.code.toLowerCase().includes(q)),
    );
  }, [stations, stationSearch]);

  const activeStationId = useMemo(() => {
    const id = assignedStationId ?? selectedStationId ?? stations[0]?.id ?? null;
    return id ? Number(id) : null;
  }, [assignedStationId, selectedStationId, stations]);

  const activeStation = useMemo(() => {
    if (!activeStationId) return null;
    return stations.find((s) => s.id === Number(activeStationId)) ?? null;
  }, [stations, activeStationId]);

  const {
    data: currentRegister,
    isLoading: loadingRegister,
    isError: registerForbiddenOrError,
    refetch: refetchCurrentRegister,
  } = useQuery({
    queryKey: CASH_KEYS.current(activeStationId),
    queryFn: () => getCurrentCashRegister(activeStationId),
    retry: false,
    enabled: !!branch && !!activeStationId,
    refetchInterval: live30s,
    staleTime: 10_000,
  });
  const scopedRegister = stationScopedOpenRegister(currentRegister, activeStationId);
  const staleOpenRegisters = staleOpenRegistersFromCurrent(currentRegister);
  const cashRegister = isTodayOpenRegister(scopedRegister, todayLocal())
    ? scopedRegister
    : null;

  const { data: lastClosedRegister } = useQuery({
    queryKey: ["cash-register", branch?.branch_id, "last-closed", activeStationId],
    queryFn: () => getLastClosedCashRegister(activeStationId),
    enabled: !cashRegister && !!branch && !!activeStationId,
    retry: false,
    staleTime: 60_000,
  });

  const { data: summary, isLoading: loadingSummary } = useQuery({
    queryKey: [
      "cash-register",
      branch?.branch_id,
      "daily-summary",
      activeStationId,
      cashRegister?.id ?? null,
    ],
    queryFn: () =>
      getDailySummary(activeStationId, { cashRegisterId: cashRegister?.id ?? null }),
    enabled: !!branch && !!activeStationId,
    refetchInterval: live30s,
    staleTime: 10_000,
  });

  const { data: movementsRegisterPage, isLoading: loadingMovementsRegister } = useQuery({
    queryKey: ["cash-register", branch?.branch_id, "by-date", activeStationId, movementsDate],
    queryFn: () =>
      getCashRegisters({
        station: activeStationId,
        date: movementsDate,
        page_size: 1,
      }),
    enabled: !!branch && !!activeStationId && !!movementsDate,
    staleTime: 30_000,
  });

  const movementsCashRegister = movementsRegisterPage?.results[0] ?? null;
  const movementsCashRegisterId = useMemo(() => {
    // Si hay una caja abierta hoy para la estación activa, usarla siempre
    // para movimientos del día, incluso si la fecha guardada difiere por TZ.
    if (movementsDate === todayLocal() && cashRegister?.status === "OPEN") {
      return cashRegister.id;
    }
    if (movementsDate === cashRegister?.date) return cashRegister?.id ?? null;
    return movementsRegisterPage?.results[0]?.id ?? null;
  }, [movementsDate, cashRegister, movementsRegisterPage]);

  const { data: movements = [], isLoading: loadingMovements } = useQuery({
    queryKey: ["cash-register", branch?.branch_id, movementsCashRegisterId, "movements"],
    queryFn: () => getMovements(movementsCashRegisterId!),
    enabled: tab === "movements" && !!movementsCashRegisterId,
    refetchInterval: live30s,
    staleTime: 10_000,
  });

  const { data: audit, isLoading: loadingAudit } = useQuery({
    queryKey: ["cash-register", branch?.branch_id, "audit", activeStationId, auditDate],
    queryFn: () => fetchCashAudit(auditDate, "day", activeStationId),
    enabled: tab === "audit" && !!branch && !!activeStationId && !!auditDate,
  });

  const { data: history, isLoading: loadingHistory } = useQuery({
    queryKey: [
      "cash-register",
      branch?.branch_id,
      "history",
      activeStationId,
      historyStatus,
      historyDate,
      historyPage,
    ],
    queryFn: () =>
      getCashRegisters({
        station: activeStationId,
        status: historyStatus,
        date: historyDate || undefined,
        page: historyPage,
        page_size: HISTORY_PAGE_SIZE,
      }),
    enabled: !!branch && !!activeStationId && (canViewHistory || cashierStationOnly) && tab === "history",
  });

  const openMutation = useMutation({
    mutationFn: openCashRegister,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["cash-register"] });
      queryClient.invalidateQueries({ queryKey: ["cash-registers"] });
      setOpenAmount("");
    },
    onError: (err: Error) => {
      toast.error(err.message || "No se pudo abrir la caja");
    },
  });

  const closeMutation = useMutation({
    mutationFn: (amount: string) =>
      closeCashRegister(cashRegister!.id, { closing_amount: Number(amount) }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["cash-register"] });
      queryClient.invalidateQueries({ queryKey: ["cash-registers"] });
      setCloseAmount("");
    },
    onError: (err: Error) => {
      toast.error(err.message || "No se pudo cerrar la caja");
    },
  });

  const closeHistoryMutation = useMutation({
    mutationFn: ({ id, amount }: { id: number; amount: string }) =>
      closeCashRegister(id, { closing_amount: Number(amount) }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["cash-register"] });
      queryClient.invalidateQueries({ queryKey: ["cash-registers"] });
      setHistoryActionRegisterId(null);
      setHistoryActionType(null);
      setHistoryActionAmounts({});
    },
    onError: (err: Error) => {
      toast.error(err.message || "No se pudo cerrar la caja");
    },
  });

  const closeStaleMutation = useMutation({
    mutationFn: ({ id, amount }: { id: number; amount: string }) =>
      closeCashRegister(id, { closing_amount: Number(amount) }),
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({ queryKey: ["cash-register"] });
      queryClient.invalidateQueries({ queryKey: ["cash-registers"] });
      setStaleCloseAmounts((prev) => {
        const next = { ...prev };
        delete next[variables.id];
        return next;
      });
    },
    onError: (err: Error) => {
      toast.error(err.message || "No se pudo cerrar la caja");
    },
  });

  const openHistoryMutation = useMutation({
    mutationFn: ({ stationId, amount }: { stationId: number; amount: string }) =>
      openCashRegister({
        branch_id: Number(branch?.branch_id ?? 0),
        station_id: stationId,
        opening_amount: Number(toDecimal(amount)),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["cash-register"] });
      setHistoryActionRegisterId(null);
      setHistoryActionType(null);
      setHistoryActionAmounts({});
    },
    onError: (err: Error) => {
      toast.error(err.message || "No se pudo abrir la caja");
    },
  });

  const cancelMovementMutation = useMutation({
    mutationFn: ({ registerId, movementId }: { registerId: number; movementId: number }) =>
      cancelMovement(registerId, { movement_id: movementId }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["cash-register"] });
      queryClient.invalidateQueries({ queryKey: ["expenses"] });
    },
    onError: (err: Error) => {
      toast.error(err.message || "No se pudo anular el movimiento");
    },
  });

  const movementMutation = useMutation({
    mutationFn: async (payload: {
      type: "CASH_IN" | "CASH_OUT";
      amount: string;
      reason: string;
      purchase_order_id?: string | null;
    }) => {
      if (!branch?.branch_id) throw new Error("No hay sucursal seleccionada");
      if (!user?.id) throw new Error("No hay usuario identificado");
      if (!cashRegister || cashRegister.status !== "OPEN") {
        throw new Error("La caja está cerrada, abre un turno para mover dinero");
      }
      if (!isPositiveAmount(Number(payload.amount))) {
        throw new Error("El monto debe ser mayor a 0");
      }

      const base = {
        amount: payload.amount,
        reason: payload.reason,
        purchase_order_id: payload.purchase_order_id || null,
      };
      const result = await (payload.type === "CASH_IN"
        ? cashIn(cashRegister!.id, base)
        : cashOut(cashRegister!.id, base));

      return result;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["cash-register"] });
      queryClient.invalidateQueries({ queryKey: ["expenses"] });
      queryClient.invalidateQueries({ queryKey: ["purchase-orders"] });
      setMovementAmount("");
      setMovementReason("");
    },
    onError: (err: Error) => {
      toast.error(err.message || "No se pudo registrar el movimiento");
    },
  });

  const expected = cashRegister?.expected_amount ?? summary?.expected_amount ?? null;

  const auditPaymentTotals = (() => {
    if (!audit?.ordenes_pagadas_detalle) return [];
    const totals = new Map<string, number>();
    for (const order of audit.ordenes_pagadas_detalle) {
      for (const pm of order.payment_methods ?? []) {
        const key = paymentTypeLabel(pm.type) || pm.name || "Otro";
        totals.set(key, (totals.get(key) ?? 0) + toNum(String(pm.amount)));
      }
    }
    return Array.from(totals.entries()).sort((a, b) => b[1] - a[1]);
  })();
  const auditPaymentTotalAmount = auditPaymentTotals.reduce((sum, [, amount]) => sum + amount, 0);

  // Fallback income/outcome from movements if summary is not yet available.
  const { cashInTotal, cashOutTotal } = useMemo(() => {
    const fromSummary = {
      in: toNum(summary?.cash_in),
      out: toNum(summary?.cash_out),
    };
    if (fromSummary.in || fromSummary.out) {
      return { cashInTotal: fromSummary.in, cashOutTotal: fromSummary.out };
    }
    if (!movements || movements.length === 0) return { cashInTotal: 0, cashOutTotal: 0 };
    return movements.reduce(
      (acc, m) => {
        if (m.movement_type === "CASH_IN") acc.cashInTotal += toNum(m.amount);
        else acc.cashOutTotal += toNum(m.amount);
        return acc;
      },
      { cashInTotal: 0, cashOutTotal: 0 },
    );
  }, [summary, movements]);

  async function handleExportMovements() {
    const id = movementsCashRegisterId;
    if (!id) return;
    try {
      await downloadFile(() => exportCashRegisterMovements(id), {
        filename: exportFilename(`movimientos_caja_${id}`, "xlsx"),
        extension: "xlsx",
      });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo descargar el archivo");
    }
  }

  async function handleExportAudit(mode: "simple" | "full" = "full") {
    setDownloadingAuditMode(mode);
    try {
      const exporter = mode === "simple" ? exportCashAuditSimple : exportCashAudit;
      const label = mode === "simple" ? "registros" : "general";
      await downloadFile(() => exporter(auditDate, "day", activeStationId), {
        filename: exportFilename(`arqueo_${auditDate}_${label}`, "xlsx"),
        extension: "xlsx",
      });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo descargar el arqueo");
    } finally {
      setDownloadingAuditMode(null);
    }
  }

  function renderHistoryActions(cr: CashRegisterType) {
    if (!canManageMovements) return null;
    const isActive = historyActionRegisterId === cr.id;
    const amount = historyActionAmounts[cr.id] ?? "";
    const stationId = cr.station ?? null;

    if (isActive && historyActionType === "close") {
      return (
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-end">
          <Input
            value={amount ? formatCLP(parseFloat(toDecimal(amount))) : ""}
            onChange={(e) =>
              setHistoryActionAmounts((prev) => ({
                ...prev,
                [cr.id]: numberValue(e.target.value),
              }))
            }
            placeholder="Monto contado"
            className="h-8 text-xs tabular-nums sm:w-36"
          />
          <div className="flex items-center justify-end gap-1.5">
            <Button
              size="sm"
              className="h-8"
              disabled={!amount || closeHistoryMutation.isPending}
              isLoading={closeHistoryMutation.isPending}
              onClick={() =>
                closeHistoryMutation.mutate({
                  id: cr.id,
                  amount: toDecimal(amount),
                })
              }
            >
              Cerrar
            </Button>
            <Button
              size="sm"
              variant="ghost"
              className="h-8"
              onClick={() => {
                setHistoryActionRegisterId(null);
                setHistoryActionType(null);
              }}
            >
              Cancelar
            </Button>
          </div>
        </div>
      );
    }

    if (isActive && historyActionType === "open") {
      return (
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-end">
          <Input
            value={amount ? formatCLP(parseFloat(toDecimal(amount))) : ""}
            onChange={(e) =>
              setHistoryActionAmounts((prev) => ({
                ...prev,
                [cr.id]: numberValue(e.target.value),
              }))
            }
            placeholder="Monto apertura"
            className="h-8 text-xs tabular-nums sm:w-36"
          />
          <div className="flex items-center justify-end gap-1.5">
            <Button
              size="sm"
              className="h-8"
              disabled={!stationId || !branch || openHistoryMutation.isPending}
              isLoading={openHistoryMutation.isPending}
              onClick={() =>
                openHistoryMutation.mutate({
                  stationId: stationId!,
                  amount,
                })
              }
            >
              Abrir
            </Button>
            <Button
              size="sm"
              variant="ghost"
              className="h-8"
              onClick={() => {
                setHistoryActionRegisterId(null);
                setHistoryActionType(null);
              }}
            >
              Cancelar
            </Button>
          </div>
        </div>
      );
    }

    if (cr.status === "OPEN") {
      return (
        <Button
          size="sm"
          variant="outline"
          className="h-8"
          onClick={() => {
            setHistoryActionRegisterId(cr.id);
            setHistoryActionType("close");
          }}
        >
          <Lock className="mr-1.5 h-3.5 w-3.5" />
          Cerrar
        </Button>
      );
    }

    return (
      <Button
        size="sm"
        variant="outline"
        className="h-8"
        disabled={!stationId || !branch}
        onClick={() => {
          setHistoryActionRegisterId(cr.id);
          setHistoryActionType("open");
        }}
      >
        <Unlock className="mr-1.5 h-3.5 w-3.5" />
        Abrir
      </Button>
    );
  }

  const isOpen = cashRegister?.status === "OPEN";
  const openingAmount = toNum(cashRegister?.opening_amount ?? summary?.opening_amount);

  // Política: cualquier miembro de sucursal puede cash in/out con caja abierta.
  // Cerrar / anular / histórico = OWNER o ADMIN_LOCAL (canManageMovements).
  const movementsLocked = !isOpen;

  return (
    <div className="mx-auto flex min-h-full w-full min-w-0 max-w-7xl flex-col">
      <PageHeader
        title="Caja"
        subtitle="Apertura, cierre y movimientos de caja"
        icon={<Banknote className="h-5 w-5" />}
      />
      <div className="mx-auto w-full max-w-6xl space-y-6 px-4 py-6 sm:px-6">
        {/* Minimal Station Tab Pills (tags solitos) */}
        {canChangeStation && loadingStations && (
          <div className="flex items-center gap-2 pb-1">
            <Skeleton className="h-9 w-28 rounded-xl" />
            <Skeleton className="h-9 w-28 rounded-xl" />
          </div>
        )}
        {canChangeStation && stationsError && !loadingStations && (
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-800">
            <span>No se pudieron cargar las estaciones.</span>
            <Button type="button" variant="outline" size="sm" className="h-7" onClick={() => refetchStations()}>
              Reintentar
            </Button>
          </div>
        )}
        {canChangeStation && !loadingStations && !stationsError && stations.length > 0 && (
          <div className="flex flex-nowrap items-center gap-2 overflow-x-auto pb-1 scrollbar-none">
            {stations.map((s) => {
              const isSelected = Number(s.id) === activeStationId;
              const openReg = openRegisterByStationId.get(Number(s.id));
              const isStOpen = Boolean(openReg);
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setSelectedStationId(Number(s.id))}
                  className={cn(
                    "flex shrink-0 items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-all select-none cursor-pointer active:scale-95",
                    isSelected
                      ? "border-primary bg-primary text-primary-foreground shadow-xs"
                      : "border-border/70 bg-card text-foreground hover:border-primary/50 hover:bg-muted/50",
                  )}
                >
                  <div
                    className={cn(
                      "h-2 w-2 rounded-full shrink-0",
                      isStOpen
                        ? isSelected
                          ? "bg-emerald-300 animate-pulse"
                          : "bg-emerald-500 animate-pulse"
                        : isSelected
                        ? "bg-amber-300"
                        : "bg-amber-500",
                    )}
                  />
                  <span>{s.name}</span>
                  {s.code && (
                    <span
                      className={cn(
                        "text-[10px] font-mono opacity-80",
                        isSelected ? "text-primary-foreground/90" : "text-muted-foreground",
                      )}
                    >
                      ({s.code})
                    </span>
                  )}
                  {isSelected && (
                    <Check className="ml-0.5 h-3.5 w-3.5 shrink-0" strokeWidth={3} />
                  )}
                </button>
              );
            })}
          </div>
        )}

        {registerForbiddenOrError && !loadingRegister && (
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-800">
            <span>No se pudo consultar la caja (permiso denegado o error de red).</span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7"
              onClick={() => refetchCurrentRegister()}
            >
              Reintentar
            </Button>
          </div>
        )}

        {/* Top POS panel: Cash + Movements */}
        {loadingRegister ? (
          <section className="grid gap-4 lg:grid-cols-3">
            <div className="flex flex-col gap-4 rounded-2xl border border-border bg-background p-5 shadow-sm lg:col-span-2">
              <div className="flex items-center gap-3">
                <Skeleton className="h-10 w-10 rounded-xl" />
                <div className="space-y-2">
                  <Skeleton className="h-4 w-40" />
                  <Skeleton className="h-3 w-28" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {Array.from({ length: 4 }).map((_, i) => (
                  <div key={i} className="space-y-2">
                    <Skeleton className="h-3 w-16" />
                    <Skeleton className="h-6 w-24" />
                  </div>
                ))}
              </div>
            </div>
            <div className="flex flex-col gap-3 rounded-2xl border border-border bg-background p-5 shadow-sm">
              <Skeleton className="h-4 w-32" />
              <Skeleton className="h-9 w-full" />
              <Skeleton className="h-9 w-full" />
            </div>
          </section>
        ) : (
          <section className={cn("grid gap-4", canRegisterMovements && "lg:grid-cols-3")}>
            {/* Cash register panel */}
            <div
              className={cn(
                "flex flex-col gap-4 rounded-2xl border border-border bg-background p-5 shadow-sm",
                canRegisterMovements && "lg:col-span-2",
              )}
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div
                    className={cn(
                      "flex h-10 w-10 items-center justify-center rounded-xl transition-transform active:scale-95",
                      canChangeStation && "cursor-pointer hover:opacity-80",
                      isOpen ? "bg-emerald-500/10" : "bg-amber-500/10",
                    )}
                    onClick={() => canChangeStation && setShowStationModal(true)}
                  >
                    {isOpen ? (
                      <Unlock className="h-5 w-5 text-emerald-600" />
                    ) : (
                      <Lock className="h-5 w-5 text-amber-600" />
                    )}
                  </div>
                  <div>
                    <button
                      type="button"
                      onClick={() => canChangeStation && setShowStationModal(true)}
                      disabled={!canChangeStation}
                      className={cn(
                        "group inline-flex items-center gap-1.5 text-left text-sm font-bold text-foreground transition-colors",
                        canChangeStation && "hover:text-primary cursor-pointer"
                      )}
                    >
                      <span>{cashRegister?.station_name || cashRegister?.station_code || activeStation?.name || "—"}</span>
                      {canChangeStation && (
                        <span className="rounded-md bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground transition-colors group-hover:bg-primary/10 group-hover:text-primary">
                          Cambiar caja
                        </span>
                      )}
                    </button>
                    {isOpen && cashRegister?.opened_by_name && (
                      <p className="mt-0.5 flex items-center gap-1 text-[11px] text-muted-foreground">
                        <UserIcon className="h-3 w-3" />
                        Abierta por {cashRegister.opened_by_name}
                      </p>
                    )}
                  </div>
                </div>
                <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2.5 py-1 text-[11px] font-medium text-muted-foreground">
                  <CalendarDays className="h-3 w-3" />
                  {cashRegister?.date || todayLocal()}
                </span>
              </div>

              {/* Metrics row */}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                <MetricItem
                  icon={Wallet}
                  label="Apertura"
                  value={isOpen || openingAmount > 0 ? formatCLP(openingAmount) : "—"}
                />
                <MetricItem
                  icon={TrendingUp}
                  label="Ventas"
                  value={summary ? formatCLP(summary.total_sales) : "—"}
                  muted={!summary || summary.total_sales === 0}
                  loading={loadingSummary}
                />
                <MetricItem
                  icon={Banknote}
                  label="Efectivo"
                  value={summary ? formatCLP(summary.cash_sales) : "—"}
                  muted={!summary || summary.cash_sales === 0}
                  loading={loadingSummary}
                />
                <MetricItem
                  icon={CreditCard}
                  label="Otros"
                  value={summary ? formatCLP(summary.other_sales) : "—"}
                  muted={!summary || summary.other_sales === 0}
                  loading={loadingSummary}
                />
                <MetricItem
                  icon={ArrowDownLeft}
                  label="Ingresos"
                  value={formatCLP(cashInTotal)}
                  muted={cashInTotal === 0}
                />
                <MetricItem
                  icon={ArrowUpRight}
                  label="Retiros"
                  value={formatCLP(cashOutTotal)}
                  muted={cashOutTotal === 0}
                />
              </div>

              {/* Inline open/close action */}
              {staleOpenRegisters.length > 0 && (
                <div
                  className="flex flex-col gap-3 rounded-2xl border border-amber-500/40 bg-amber-500/10 p-3"
                  role="alert"
                >
                  <p className="flex items-center gap-2 text-sm font-semibold text-amber-900">
                    <AlertTriangle className="h-4 w-4 shrink-0" />
                    Tienes {staleOpenCount(currentRegister) || staleOpenRegisters.length}{" "}
                    cajas de días anteriores abiertas
                  </p>
                  <ul className="flex flex-col gap-2">
                    {staleOpenRegisters.map((reg) => {
                      const amount = staleCloseAmounts[reg.id] ?? "";
                      return (
                        <li
                          key={reg.id}
                          className="flex flex-col gap-2 rounded-xl border border-amber-500/20 bg-background/70 p-2 sm:flex-row sm:items-center"
                        >
                          <div className="min-w-0 flex-1 text-xs text-amber-950">
                            <span className="font-medium">
                              {reg.date
                                ? new Date(`${reg.date}T12:00:00`).toLocaleDateString("es-CL")
                                : "Sin fecha"}
                            </span>
                            {reg.station_name ? ` · ${reg.station_name}` : ""}
                            <StaleRegisterBreakdown
                              registerId={reg.id}
                              fallbackExpected={toNum(reg.expected_amount)}
                            />
                          </div>
                          {canManageMovements && (
                            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                              <Input
                                value={amount ? formatCLP(parseFloat(toDecimal(amount))) : ""}
                                onChange={(e) =>
                                  setStaleCloseAmounts((prev) => ({
                                    ...prev,
                                    [reg.id]: numberValue(e.target.value),
                                  }))
                                }
                                placeholder="Monto contado"
                                className="tabular-nums sm:max-w-[160px]"
                              />
                              <Button
                                onClick={() =>
                                  closeStaleMutation.mutate({
                                    id: reg.id,
                                    amount: toDecimal(amount),
                                  })
                                }
                                disabled={!amount || closeStaleMutation.isPending}
                                isLoading={
                                  closeStaleMutation.isPending &&
                                  closeStaleMutation.variables?.id === reg.id
                                }
                                variant="outline"
                                className="shrink-0"
                              >
                                Cerrar
                              </Button>
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}
              {isOpen ? (
                canManageMovements && (
                  <div className="flex flex-col gap-2 rounded-2xl border border-border bg-card shadow-xs p-3 sm:flex-row sm:items-center">
                    <>
                      <Input
                        value={
                          closeAmount
                            ? formatCLP(parseFloat(toDecimal(closeAmount)))
                            : ""
                        }
                        onChange={(e) => setCloseAmount(numberValue(e.target.value))}
                        placeholder="Monto contado"
                        className="tabular-nums sm:max-w-[180px]"
                      />
                      <Button
                        onClick={() => closeMutation.mutate(toDecimal(closeAmount))}
                        disabled={!closeAmount || closeMutation.isPending}
                        isLoading={closeMutation.isPending}
                        variant="outline"
                        className="shrink-0"
                      >
                        Cerrar caja
                      </Button>
                      {expected !== null && closeAmount && (
                        <p className="text-xs sm:ml-auto">
                          Diferencia:{" "}
                          <span
                            className={cn(
                              "font-medium",
                              Number(toDecimal(closeAmount)) - (expected ?? 0) === 0
                                ? "text-emerald-600"
                                : "text-amber-600",
                            )}
                          >
                            {formatCLP(Number(toDecimal(closeAmount)) - (expected ?? 0))}
                          </span>
                        </p>
                      )}
                    </>
                  </div>
                )
              ) : staleOpenRegisters.length === 0 ? (
                <div className="flex flex-col gap-3">
                  {lastClosedRegister && (
                    <div className="flex items-center gap-2 rounded-lg bg-background px-3 py-2 text-xs text-muted-foreground">
                      <History className="h-3.5 w-3.5" />
                      <span>
                        Último cierre:{" "}
                        <strong className="text-foreground">
                          {formatCLP(lastClosedRegister.closing_amount ?? 0)}
                        </strong>{" "}
                        {lastClosedRegister.date && (
                          <>el {formatRegisterDate(lastClosedRegister.date)}</>
                        )}
                        {lastClosedRegister.closed_by_name && (
                          <> por {lastClosedRegister.closed_by_name}</>
                        )}
                      </span>
                    </div>
                  )}
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                    {canOpenRegister ? (
                      <>
                        <Input
                          value={openAmount ? formatCLP(parseFloat(toDecimal(openAmount))) : ""}
                          onChange={(e) => setOpenAmount(numberValue(e.target.value))}
                          placeholder="Monto de apertura (0 si inicia vacía)"
                          className="tabular-nums sm:max-w-[220px]"
                        />
                        <Button
                          onClick={() =>
                            openMutation.mutate({
                              branch_id: Number(branch?.branch_id ?? 0),
                              opening_amount: Number(toDecimal(openAmount)),
                              station_id: Number(activeStationId),
                            })
                          }
                          disabled={!branch || openMutation.isPending}
                          isLoading={openMutation.isPending}
                        >
                          Abrir caja
                        </Button>
                      </>
                    ) : (
                      <p className="rounded-lg bg-muted px-3 py-2 text-xs text-muted-foreground">
                        Debes pertenecer a esta sucursal para abrir caja.
                      </p>
                    )}
                  </div>
                </div>
              ) : null}
            </div>

            {/* Movements panel */}
            {canRegisterMovements && (
              <div className="flex flex-col gap-3 rounded-2xl border border-border bg-background p-5 shadow-sm">
                <h2 className="flex items-center gap-2 text-sm font-semibold">
                  <Coins className="h-4 w-4 text-primary" />
                  Movimientos de caja
                </h2>
                <>
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      variant={movementType === "CASH_IN" ? "default" : "outline"}
                      size="sm"
                      onClick={() => {
                        setMovementType("CASH_IN");
                      }}
                      disabled={movementsLocked}
                      className="flex-1"
                    >
                      <ArrowDownLeft className="mr-1.5 h-4 w-4" />
                      Ingreso
                    </Button>
                    <Button
                      type="button"
                      variant={movementType === "CASH_OUT" ? "danger" : "outline"}
                      size="sm"
                      onClick={() => {
                        setMovementType("CASH_OUT");
                      }}
                      disabled={movementsLocked}
                      className="flex-1"
                    >
                      <ArrowUpRight className="mr-1.5 h-4 w-4" />
                      Retiro
                    </Button>
                  </div>
                  <div className="flex flex-col gap-2">
                    <Input
                      value={movementAmount ? formatCLP(parseFloat(toDecimal(movementAmount))) : ""}
                      onChange={(e) => setMovementAmount(numberValue(e.target.value))}
                      placeholder="Monto"
                      disabled={movementsLocked}
                      className="tabular-nums"
                    />
                    <Input
                      value={movementReason}
                      onChange={(e) => setMovementReason(e.target.value)}
                      placeholder="Motivo"
                      disabled={movementsLocked}
                    />
                    <Button
                      onClick={() => {
                        movementMutation.mutate({
                          type: movementType,
                          amount: toDecimal(movementAmount),
                          reason: movementReason,
                          purchase_order_id: null,
                        });
                      }}
                      disabled={
                        movementsLocked ||
                        !movementAmount ||
                        !movementReason ||
                        movementMutation.isPending
                      }
                      isLoading={movementMutation.isPending}
                      variant={movementType === "CASH_OUT" ? "danger" : "default"}
                    >
                      {movementType === "CASH_IN" ? (
                        <Plus className="mr-2 h-4 w-4" />
                      ) : (
                        <Minus className="mr-2 h-4 w-4" />
                      )}
                      {movementType === "CASH_IN" ? "Registrar ingreso" : "Registrar retiro"}
                    </Button>
                  </div>
                  {movementsLocked && (
                    <p className="flex items-center gap-2 rounded-lg bg-muted px-3 py-2 text-xs text-muted-foreground">
                      <Lock className="h-4 w-4" />
                      Abre la caja para registrar movimientos.
                    </p>
                  )}
                </>
              </div>
            )}
          </section>
        )}

        {/* Tabs */}
        <section className="flex flex-col gap-4">
          <div>
            <p className="mb-1.5 text-sm font-medium sm:hidden">
              {tab === "summary" && "Resumen"}
              {tab === "movements" && "Movimientos"}
              {tab === "audit" && "Arqueo"}
              {tab === "history" && "Histórico"}
            </p>
            <div className="flex flex-wrap items-center gap-2 border-b border-border pb-2">
              <TabButton
                active={tab === "summary"}
                onClick={() => setTab("summary")}
                icon={TrendingUp}
                label="Resumen"
              />
              <TabButton
                active={tab === "movements"}
                onClick={() => setTab("movements")}
                icon={Coins}
                label="Movimientos"
              />
              <TabButton
                active={tab === "audit"}
                onClick={() => setTab("audit")}
                icon={Calculator}
                label="Arqueo"
              />
              {(canViewHistory || cashierStationOnly) && (
                <TabButton
                  active={tab === "history"}
                  onClick={() => setTab("history")}
                  icon={History}
                  label="Histórico"
                />
              )}
            </div>
          </div>

          {tab === "summary" ? (
            loadingSummary ? (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {Array.from({ length: 4 }).map((_, i) => (
                  <Skeleton key={i} className="h-[92px] rounded-xl" />
                ))}
              </div>
            ) : summary ? (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <SummaryCard
                  label="Ventas totales"
                  value={summary.total_sales}
                  icon={TrendingUp}
                  tone="primary"
                />
                <SummaryCard
                  label="Efectivo"
                  value={summary.cash_sales}
                  icon={Banknote}
                  tone="emerald"
                />
                <SummaryCard
                  label="Tarjetas/Transf."
                  value={summary.card_sales}
                  icon={CreditCard}
                  tone="default"
                />
                <SummaryCard
                  label="Otros"
                  value={summary.other_sales}
                  icon={Coins}
                  tone="default"
                />
                <SummaryCard
                  label="Apertura"
                  value={summary.opening_amount}
                  icon={Wallet}
                  tone="default"
                />
                <SummaryCard
                  label="Ingresos caja"
                  value={parseFloat(summary.cash_in || "0")}
                  icon={ArrowDownLeft}
                  tone="emerald"
                />
                <SummaryCard
                  label="Retiros caja"
                  value={parseFloat(summary.cash_out || "0")}
                  icon={ArrowUpRight}
                  tone="amber"
                />
                <SummaryCard
                  label="Esperado efectivo"
                  value={
                    summary.expected_amount !== null && summary.expected_amount !== undefined
                      ? summary.expected_amount
                      : null
                  }
                  icon={Calculator}
                  tone="primary"
                />
              </div>
            ) : (
              <div className="grid place-items-center rounded-2xl border border-dashed border-border bg-muted/20 py-10 text-center">
                <div>
                  <TrendingUp className="mx-auto h-8 w-8 text-muted-foreground" />
                  <p className="mt-2 text-sm font-medium">No hay resumen disponible</p>
                  <p className="text-xs text-muted-foreground">Abre la caja para comenzar a registrar ventas.</p>
                </div>
              </div>
            )
          ) : tab === "audit" ? (
            loadingAudit ? (
              <div className="space-y-4">
                <Skeleton className="h-24 rounded-2xl" />
                <Skeleton className="h-48 rounded-2xl" />
              </div>
            ) : audit ? (
              <div className="flex flex-col gap-4">
                <div className="flex flex-col gap-3 rounded-2xl border border-border bg-background p-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10">
                      <CalendarDays className="h-5 w-5 text-primary" />
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground">Arqueo para la fecha</p>
                      <p className="text-sm font-semibold">
                        {auditDate
                          ? new Date(auditDate + "T00:00:00").toLocaleDateString("es-CL", {
                              day: "numeric",
                              month: "long",
                              year: "numeric",
                            })
                          : "—"}
                      </p>
                      {activeStation && (
                        <p className="text-[11px] text-muted-foreground">
                          {activeStation.name} ({activeStation.code})
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Input
                      type="date"
                      value={auditDate}
                      onChange={(e) => setAuditDate(e.target.value)}
                      className="h-9 w-40 text-xs"
                    />
                    <div className="flex items-center gap-1.5">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => handleExportAudit("simple")}
                        disabled={downloadingAuditMode !== null}
                        className="h-8 gap-1 text-xs"
                      >
                        {downloadingAuditMode === "simple" ? (
                          <SkeletonText width="14px" height="sm" className="inline-block" />
                        ) : (
                          <FileDown className="h-3.5 w-3.5" />
                        )}
                        Registros
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => handleExportAudit("full")}
                        disabled={downloadingAuditMode !== null}
                        className="h-8 gap-1 text-xs"
                      >
                        {downloadingAuditMode === "full" ? (
                          <SkeletonText width="14px" height="sm" className="inline-block" />
                        ) : (
                          <FileDown className="h-3.5 w-3.5" />
                        )}
                        General
                      </Button>
                    </div>
                    <span className="rounded-full bg-muted px-2.5 py-1 text-xs font-medium text-muted-foreground">
                      {audit.rol}
                    </span>
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  {"total_ordenes_pagadas" in audit && (
                    <SummaryCard
                      label="Pagos"
                      value={audit.total_ordenes_pagadas ?? null}
                      format="number"
                      icon={TrendingUp}
                      tone="primary"
                    />
                  )}

                  {"total_mediciones" in audit && (
                    <SummaryCard
                      label="Mediciones"
                      value={audit.total_mediciones ?? null}
                      format="number"
                      icon={Calculator}
                      tone="default"
                    />
                  )}
                  {"total_ordenes_generadas" in audit && (
                    <SummaryCard
                      label="Órdenes generadas"
                      value={audit.total_ordenes_generadas ?? null}
                      format="number"
                      icon={TrendingUp}
                      tone="primary"
                    />
                  )}
                  {"total_monto_generado" in audit && (
                    <SummaryCard
                      label="Monto generado"
                      value={audit.total_monto_generado ?? null}
                      icon={Coins}
                      tone="primary"
                    />
                  )}
                </div>

                {auditPaymentTotals.length > 0 && (
                  <div className="rounded-2xl border border-border bg-card shadow-xs p-4">
                    <div className="mb-3 flex items-center justify-between">
                      <h3 className="flex items-center gap-2 text-sm font-semibold">
                        <Wallet className="h-4 w-4 text-primary" />
                        Pagos
                      </h3>
                      <span className="text-xs font-medium tabular-nums text-muted-foreground">
                        Total {formatCLP(auditPaymentTotalAmount)}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                      {auditPaymentTotals.map(([name, amount]) => {
                        const { icon: Icon, color, bg, bar } = paymentMethodMeta(name);
                        const pct = auditPaymentTotalAmount > 0 ? (amount / auditPaymentTotalAmount) * 100 : 0;
                        return (
                          <div
                            key={name}
                            className="flex flex-col gap-2 rounded-2xl border border-border bg-card shadow-xs p-3 transition-colors hover:border-border"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className={cn("flex h-8 w-8 shrink-0 items-center justify-center rounded-full", bg)}>
                                <Icon className={cn("h-4 w-4", color)} />
                              </div>
                              <span className="text-[11px] font-medium tabular-nums text-muted-foreground">
                                {pct.toFixed(0)}%
                              </span>
                            </div>
                            <div className="min-w-0">
                              <p className="truncate text-xs font-medium text-muted-foreground">{name}</p>
                              <p className="text-base font-bold tabular-nums">{formatCLP(amount)}</p>
                            </div>
                            <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                              <div
                                className={cn("h-full rounded-full", bar)}
                                style={{ width: `${Math.max(pct, 4)}%` }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Pagos del día */}
                {(() => {
                  const paidOrders = audit.ordenes_pagadas_detalle ?? [];
                  const paidTotal = paidOrders.reduce(
                    (sum, o) => sum + toNum(String(o.total_amount)),
                    0,
                  );
                  return (
                    <div>
                      <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                        <h3 className="flex items-center gap-2 text-sm font-semibold">
                          <FileText className="h-4 w-4 text-primary" />
                          Pagos
                        </h3>
                        <div className="flex items-center gap-2 text-xs">
                          <span className="font-semibold tabular-nums">{formatCLP(paidTotal)}</span>
                          <span className="text-muted-foreground">·</span>
                          <span className="rounded-full bg-muted px-2 py-0.5 text-muted-foreground">
                            {paidOrders.length} pago{paidOrders.length === 1 ? "" : "s"}
                          </span>
                        </div>
                      </div>

                      {loadingAudit ? (
                        <Skeleton className="h-10 w-full rounded-lg" />
                      ) : paidOrders.length === 0 ? (
                        <div className="grid place-items-center rounded-xl border border-dashed border-border bg-muted/20 py-8 text-center">
                          <div>
                            <Banknote className="mx-auto h-8 w-8 text-muted-foreground" />
                            <p className="mt-2 text-sm font-medium">Sin pagos</p>
                            <p className="text-xs text-muted-foreground">No hay pagos para esta fecha.</p>
                          </div>
                        </div>
                      ) : (
                        <>
                          {/* Vista desktop */}
                          <div className="hidden rounded-lg border border-border bg-card shadow-sm sm:block">
                            <table className="w-full text-sm">
                              <thead className="bg-background text-left text-xs uppercase text-muted-foreground">
                                <tr>
                                  <th className="px-4 py-2">Orden</th>
                                  <th className="px-4 py-2">Cliente</th>
                                  <th className="px-4 py-2">Hora</th>
                                  <th className="px-4 py-2">Método</th>
                                  <th className="px-4 py-2">Estado pago</th>
                                  <th className="px-4 py-2 text-right">Total</th>
                                </tr>
                              </thead>
                              <tbody>
                                {paidOrders.map((order) => (
                                  <tr key={order.id} className="border-t border-border">
                                    <td className="px-4 py-2 font-medium">
                                      {order.order_number || order.id.slice(0, 8)}
                                    </td>
                                    <td className="px-4 py-2">{order.client_name || "Sin cliente"}</td>
                                    <td className="px-4 py-2">
                                      {new Date(order.date).toLocaleTimeString("es-CL", {
                                        hour: "2-digit",
                                        minute: "2-digit",
                                      })}
                                    </td>
                                    <td className="px-4 py-2">
                                      <div className="flex flex-wrap gap-1">
                                        {(order.payment_methods ?? []).map((pm, idx) => (
                                          <span
                                            key={idx}
                                            className="rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary"
                                            title={`${pm.name}: ${formatCLP(toNum(String(pm.amount)))}`}
                                          >
                                            {paymentTypeLabel(pm.type) || pm.name}
                                          </span>
                                        ))}
                                        {(order.payment_methods ?? []).length === 0 && (
                                          <span className="text-xs text-muted-foreground">—</span>
                                        )}
                                      </div>
                                    </td>
                                    <td className="px-4 py-2">
                                      <span className="rounded-full bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                                        {order.payment_status === "PAID"
                                          ? "Pagada"
                                          : order.payment_status || "—"}
                                      </span>
                                    </td>
                                    <td className="px-4 py-2 text-right tabular-nums font-semibold">
                                      {formatCLP(toNum(String(order.total_amount)))}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>

                          {/* Vista móvil: dos columnas */}
                          <div className="grid grid-cols-1 gap-3 sm:hidden">
                            {paidOrders.map((order) => (
                              <div
                                key={order.id}
                                className="flex items-start justify-between border-b border-border pb-3 text-sm"
                              >
                                <div>
                                  <p className="font-medium">
                                    {order.order_number || order.id.slice(0, 8)}
                                  </p>
                                  <p className="text-xs text-muted-foreground">
                                    {order.client_name || "Sin cliente"} ·{" "}
                                    {new Date(order.date).toLocaleTimeString("es-CL", {
                                      hour: "2-digit",
                                      minute: "2-digit",
                                    })}
                                  </p>
                                  <div className="mt-1 flex flex-wrap gap-1">
                                    {(order.payment_methods ?? []).map((pm, idx) => (
                                      <span
                                        key={idx}
                                        className="rounded-full bg-primary/10 px-1.5 py-0.5 text-[10px] font-medium text-primary"
                                      >
                                        {paymentTypeLabel(pm.type) || pm.name}
                                      </span>
                                    ))}
                                  </div>
                                  <p className="mt-1 text-sm font-semibold tabular-nums">
                                    {formatCLP(toNum(String(order.total_amount)))}
                                  </p>
                                </div>
                              </div>
                            ))}
                          </div>
                        </>
                      )}
                    </div>
                  );
                })()}

                {audit.detalle_por_dia && audit.detalle_por_dia.length > 0 && (
                  <>
                    {/* Vista desktop */}
                    <div className="hidden rounded-lg border border-border bg-card shadow-sm sm:block">
                      <table className="w-full text-sm">
                        <thead className="bg-background text-left text-xs uppercase text-muted-foreground">
                          <tr>
                            <th className="px-4 py-2">Fecha</th>
                            <th className="px-4 py-2 text-right">Órdenes</th>
                            <th className="px-4 py-2 text-right">Monto</th>
                          </tr>
                        </thead>
                        <tbody>
                          {audit.detalle_por_dia.map((day, idx) => (
                            <tr key={idx} className="border-t border-border">
                              <td className="px-4 py-2">{day.fecha}</td>
                              <td className="px-4 py-2 text-right tabular-nums">
                                {day.ordenes ?? day.ordenes_generadas ?? 0}
                              </td>
                              <td className="px-4 py-2 text-right tabular-nums">
                                {formatCLP(day.monto ?? 0)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    {/* Vista móvil */}
                    <div className="flex flex-col gap-2 sm:hidden">
                      {audit.detalle_por_dia.map((day, idx) => (
                        <div
                          key={idx}
                          className="flex items-center justify-between rounded-2xl border border-border bg-background p-3 text-sm"
                        >
                          <div>
                            <p className="font-medium">{day.fecha}</p>
                            <p className="text-xs text-muted-foreground">
                              {day.ordenes ?? day.ordenes_generadas ?? 0} órdenes
                            </p>
                          </div>
                          <span className="font-semibold tabular-nums">{formatCLP(day.monto ?? 0)}</span>
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </div>
            ) : (
              <div className="grid place-items-center rounded-2xl border border-dashed border-border bg-muted/20 py-10 text-center">
                <div>
                  <Calculator className="mx-auto h-8 w-8 text-muted-foreground" />
                  <p className="mt-2 text-sm font-medium">No hay arqueo disponible</p>
                  <p className="text-xs text-muted-foreground">Selecciona una fecha con actividad para ver el arqueo.</p>
                </div>
              </div>
            )
          ) : tab === "history" ? (
            <div className="flex flex-col gap-4">
              {hasMultipleOpenGaps(history?.results) && (
                <div className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-800">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <div>
                    <p className="font-medium">Se detectaron cajas abiertas duplicadas</p>
                    <p className="text-xs opacity-90">
                      Una misma estación tiene más de una caja en estado abierto. Revisa el histórico y
                      cierra las cajas sobrantes para evitar gaps.
                    </p>
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-end gap-3">
                <div className="flex flex-col gap-1">
                  <label className="text-xs text-muted-foreground">Estado</label>
                  <Select
                    value={historyStatus}
                    onChange={(e) => {
                      setHistoryStatus(e.target.value as "" | "OPEN" | "CLOSED");
                      setHistoryPage(1);
                    }}
                    className="h-8 text-xs w-36"
                  >
                    <option value="">Todos</option>
                    <option value="OPEN">Abierta</option>
                    <option value="CLOSED">Cerrada</option>
                  </Select>
                </div>
                <div className="flex flex-col gap-1">
                  <label className="text-xs text-muted-foreground">Fecha</label>
                  <Input
                    type="date"
                    value={historyDate}
                    onChange={(e) => {
                      setHistoryDate(e.target.value);
                      setHistoryPage(1);
                    }}
                    className="h-8 text-xs w-40"
                  />
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  title="Limpiar filtros"
                  onClick={() => {
                    setHistoryStatus("");
                    setHistoryDate("");
                    setHistoryPage(1);
                  }}
                  disabled={!historyStatus && !historyDate}
                  className="h-8 gap-1"
                >
                  <X className="h-4 w-4" />
                  <span className="hidden sm:inline">Limpiar</span>
                </Button>
              </div>

              {loadingHistory ? (
                <div className="rounded-lg border border-border">
                  {Array.from({ length: 5 }).map((_, i) => (
                    <div
                      key={i}
                      className="flex items-center gap-4 border-b border-border px-4 py-2.5 last:border-0"
                    >
                      <Skeleton className="h-3 w-20" />
                      <Skeleton className="h-4 w-14 rounded-full" />
                      <Skeleton className="ml-auto h-3 w-16" />
                      <Skeleton className="h-3 w-16" />
                      <Skeleton className="h-3 w-16" />
                    </div>
                  ))}
                </div>
              ) : !history || history.results.length === 0 ? (
                <div className="grid place-items-center rounded-2xl border border-dashed border-border bg-muted/20 py-10 text-center">
                  <div>
                    <History className="mx-auto h-8 w-8 text-muted-foreground" />
                    <p className="mt-2 text-sm font-medium">Sin registros</p>
                    <p className="text-xs text-muted-foreground">No hay registros de caja para los filtros seleccionados.</p>
                  </div>
                </div>
              ) : (
                <>
                  {/* Vista desktop */}
                  <div className="hidden rounded-lg border border-border bg-card shadow-sm sm:block">
                    <table className="w-full text-sm">
                      <thead className="bg-muted/40 text-left text-[11px] uppercase tracking-wide text-muted-foreground">
                        <tr>
                          <th className="px-4 py-2 font-medium">Fecha</th>
                          <th className="px-4 py-2 font-medium">Estado</th>
                          <th className="px-4 py-2 text-right font-medium">Apertura</th>
                          <th className="px-4 py-2 text-right font-medium">Cierre</th>
                          <th className="px-4 py-2 text-right font-medium">Diferencia</th>
                          <th className="px-4 py-2 text-right font-medium">Acción</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {history.results.map((cr: CashRegisterType) => {
                          const diff = toNum(cr.difference);
                          return (
                            <tr key={cr.id} className="transition-colors hover:bg-background">
                              <td className="px-4 py-2.5 whitespace-nowrap text-xs text-muted-foreground">
                                {cr.date}
                              </td>
                              <td className="px-4 py-2.5">
                                <span
                                  className={cn(
                                    "inline-flex rounded-full px-2 py-0.5 text-[10px] font-medium",
                                    cr.status === "OPEN"
                                      ? "bg-emerald-500/10 text-emerald-700"
                                      : "bg-muted text-muted-foreground",
                                  )}
                                >
                                  {cr.status_display || (cr.status === "OPEN" ? "Abierta" : "Cerrada")}
                                </span>
                              </td>
                              <td className="px-4 py-2.5 text-right tabular-nums text-xs">
                                {formatCLP(toNum(cr.opening_amount))}
                              </td>
                              <td className="px-4 py-2.5 text-right tabular-nums text-xs">
                                {cr.closing_amount !== null && cr.closing_amount !== undefined
                                  ? formatCLP(toNum(cr.closing_amount))
                                  : "—"}
                              </td>
                              <td className="px-4 py-2.5 text-right tabular-nums text-xs">
                                <span className={cn(diff === 0 ? "text-emerald-600" : "text-amber-600")}>
                                  {formatCLP(diff)}
                                </span>
                              </td>
                              <td className="px-4 py-2.5 text-right">{renderHistoryActions(cr)}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* Vista móvil */}
                  <div className="flex flex-col divide-y divide-border border-t border-border sm:hidden">
                    {history.results.map((cr: CashRegisterType) => {
                      const diff = toNum(cr.difference);
                      return (
                        <div key={cr.id} className="flex flex-col gap-2 py-3 text-sm">
                          <div className="flex items-center justify-between">
                            <p className="text-xs font-medium">{cr.date}</p>
                            <span
                              className={cn(
                                "inline-flex rounded-full px-2 py-0.5 text-[10px] font-medium",
                                cr.status === "OPEN"
                                  ? "bg-emerald-500/10 text-emerald-700"
                                  : "bg-muted text-muted-foreground",
                              )}
                            >
                              {cr.status_display || (cr.status === "OPEN" ? "Abierta" : "Cerrada")}
                            </span>
                          </div>

                          <div className="grid grid-cols-3 gap-2 text-xs">
                            <div>
                              <p className="text-[10px] text-muted-foreground">Apertura</p>
                              <p className="tabular-nums font-medium">
                                {formatCLP(toNum(cr.opening_amount))}
                              </p>
                            </div>
                            <div>
                              <p className="text-[10px] text-muted-foreground">Cierre</p>
                              <p className="tabular-nums font-medium">
                                {cr.closing_amount !== null && cr.closing_amount !== undefined
                                  ? formatCLP(toNum(cr.closing_amount))
                                  : "—"}
                              </p>
                            </div>
                            <div className="text-right">
                              <p className="text-[10px] text-muted-foreground">Diferencia</p>
                              <p
                                className={cn(
                                  "tabular-nums font-medium",
                                  diff === 0 ? "text-emerald-600" : "text-amber-600",
                                )}
                              >
                                {formatCLP(diff)}
                              </p>
                            </div>
                          </div>

                          <div className="flex justify-end">{renderHistoryActions(cr)}</div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="flex items-center justify-between text-sm">
                    <p className="text-muted-foreground">
                      {history.count} registro{history.count === 1 ? "" : "s"}
                    </p>
                    <div className="flex items-center gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setHistoryPage((p) => Math.max(1, p - 1))}
                        disabled={!history.previous}
                      >
                        <ChevronLeft className="h-4 w-4" />
                      </Button>
                      <span className="text-xs text-muted-foreground">Página {historyPage}</span>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setHistoryPage((p) => p + 1)}
                        disabled={!history.next}
                      >
                        <ChevronRight className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                </>
              )}
            </div>
          ) : loadingMovements || loadingMovementsRegister ? (
            <div className="flex flex-col gap-2">
              {Array.from({ length: 6 }).map((_, i) => (
                <div
                  key={i}
                  className="flex items-center gap-3 rounded-lg border border-border px-3 py-2.5"
                >
                  <Skeleton className="h-7 w-7 rounded-md" />
                  <Skeleton className="h-4 w-32" />
                  <Skeleton className="hidden h-3 w-20 sm:block" />
                  <Skeleton className="ml-auto h-4 w-20" />
                </div>
              ))}
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-3">
                  <h3 className="text-sm font-semibold">Movimientos registrados</h3>
                  {movementsCashRegisterId && (
                    <MovementsRegisterBadge
                      movementsDate={movementsDate}
                      cashRegister={cashRegister}
                      historyRegister={movementsCashRegister}
                    />
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <Input
                    type="date"
                    value={movementsDate}
                    onChange={(e) => setMovementsDate(e.target.value)}
                    className="h-8 w-40 text-xs"
                  />
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleExportMovements}
                    disabled={!movementsCashRegisterId || movements.length === 0 || isDownloading}
                    className="gap-1.5"
                  >
                    {isDownloading ? (
                      <SkeletonText width="14px" height="sm" className="inline-block" />
                    ) : (
                      <FileDown className="h-3.5 w-3.5" />
                    )}
                    Exportar
                  </Button>
                </div>
              </div>

              {!movementsCashRegisterId ? (
                <div className="grid place-items-center rounded-xl border border-dashed border-border bg-muted/20 p-6 text-center">
                  <div>
                    <Coins className="mx-auto h-8 w-8 text-muted-foreground" />
                    <p className="mt-2 text-sm font-medium">Sin caja registrada</p>
                    <p className="text-xs text-muted-foreground">No hay caja registrada para esta fecha.</p>
                  </div>
                </div>
              ) : movements.length === 0 ? (
                <div className="grid place-items-center rounded-xl border border-dashed border-border bg-muted/20 p-6 text-center">
                  <div>
                    <ArrowDownLeft className="mx-auto h-8 w-8 text-muted-foreground" />
                    <p className="mt-2 text-sm font-medium">Sin movimientos</p>
                    <p className="text-xs text-muted-foreground">No hay movimientos registrados para esta fecha.</p>
                  </div>
                </div>
              ) : (
                <ul className="flex flex-col gap-2">
                  {movements.map((m: CashRegisterMovement) => (
                    <li
                      key={m.id}
                      className="flex items-center justify-between rounded-2xl border border-border bg-background px-4 py-3 text-sm"
                    >
                      <div className="flex items-center gap-3">
                        <div
                          className={cn(
                            "flex h-8 w-8 items-center justify-center rounded-lg",
                            m.movement_type === "CASH_IN" ? "bg-emerald-500/10" : "bg-rose-500/10",
                          )}
                        >
                          {m.movement_type === "CASH_IN" ? (
                            <ArrowDownLeft className="h-4 w-4 text-emerald-600" />
                          ) : (
                            <ArrowUpRight className="h-4 w-4 text-rose-600" />
                          )}
                        </div>
                        <div>
                          <p className="font-medium">{m.reason}</p>
                          <p className="text-xs text-muted-foreground">
                            {m.created_by_name || "—"} · {new Date(m.created).toLocaleString("es-CL")}
                          </p>
                        </div>
                      </div>
                      <span className="font-semibold tabular-nums">
                        {formatCLP(parseFloat(m.amount || "0"))}
                      </span>
                      {canManageMovements && movementsCashRegisterId && movementsCashRegisterId === cashRegister?.id && cashRegister?.status === "OPEN" && (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-8 shrink-0 text-danger"
                          onClick={() =>
                            cancelMovementMutation.mutate({
                              registerId: movementsCashRegisterId,
                              movementId: m.id,
                            })
                          }
                          disabled={cancelMovementMutation.isPending}
                        >
                          Anular
                        </Button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </section>

        {/* Modal interactivo para selección de caja registradora */}
        <AnimatedOverlay
          open={showStationModal}
          onClose={() => setShowStationModal(false)}
          panelClassName="flex items-center justify-center p-4"
        >
          <div className="flex max-h-[85vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-border bg-background shadow-2xl">
            {/* Header del Modal */}
            <div className="flex shrink-0 items-center justify-between border-b border-border px-5 py-4">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
                  <Wallet className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-base font-bold">Seleccionar Caja Registradora</h2>
                  <p className="text-xs text-muted-foreground">
                    Elige la estación de trabajo activa para operar en la sucursal
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowStationModal(false)}
                className="rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Buscador de estaciones si hay varias */}
            {stations.length > 4 && (
              <div className="border-b border-border p-4 pb-2">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    value={stationSearch}
                    onChange={(e) => setStationSearch(e.target.value)}
                    placeholder="Buscar caja por nombre o código…"
                    className="pl-9 h-9 text-xs rounded-xl"
                  />
                </div>
              </div>
            )}

            {/* Lista de Cajas / Estaciones */}
            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {filteredStations.length === 0 ? (
                <div className="flex flex-col items-center justify-center p-8 text-center border border-dashed border-border rounded-xl">
                  <Wallet className="h-10 w-10 text-muted-foreground mb-2" />
                  <p className="text-sm font-medium">No se encontraron cajas disponibles</p>
                  <p className="text-xs text-muted-foreground mt-1">
                    {stationSearch ? "Intenta con otro término de búsqueda." : "No hay estaciones registradas en esta sucursal."}
                  </p>
                </div>
              ) : (
                <div className="grid gap-3 grid-cols-1 sm:grid-cols-2">
                  {filteredStations.map((st) => {
                    const isSelected = Number(st.id) === activeStationId;
                    const openReg = openRegisterByStationId.get(Number(st.id));
                    const isStOpen = Boolean(openReg);

                    return (
                      <div
                        key={st.id}
                        onClick={() => {
                          setSelectedStationId(Number(st.id));
                          setShowStationModal(false);
                        }}
                        className={cn(
                          "group relative flex flex-col justify-between rounded-xl border p-4 transition-all cursor-pointer select-none",
                          isSelected
                            ? "border-2 border-primary bg-primary/5 shadow-md"
                            : "border-border bg-card hover:border-primary/50 hover:bg-muted/40 hover:shadow-xs"
                        )}
                      >
                        {isSelected && (
                          <div className="absolute top-3 right-3 flex items-center gap-1 rounded-full bg-primary px-2 py-0.5 text-[10px] font-bold text-primary-foreground shadow-xs">
                            <Check className="h-3 w-3" strokeWidth={3} />
                            Activa
                          </div>
                        )}

                        <div>
                          <div className="flex items-center gap-2 mb-2 pr-14">
                            <div
                              className={cn(
                                "flex h-8 w-8 items-center justify-center rounded-lg text-xs font-bold shrink-0",
                                isSelected
                                  ? "bg-primary text-primary-foreground"
                                  : "bg-muted text-foreground group-hover:bg-primary/10 group-hover:text-primary"
                              )}
                            >
                              {st.code || "CJ"}
                            </div>
                            <div className="min-w-0">
                              <p className="font-bold text-sm text-foreground truncate">{st.name}</p>
                              {st.code && (
                                <p className="text-[11px] font-mono text-muted-foreground">Código: {st.code}</p>
                              )}
                            </div>
                          </div>

                          {(st as { description?: string }).description && (
                            <p className="text-xs text-muted-foreground line-clamp-2 mb-3">
                              {(st as { description?: string }).description}
                            </p>
                          )}
                        </div>

                        <div className="mt-3 flex items-center justify-between border-t border-border/60 pt-3 text-xs">
                          <div className="flex items-center gap-1.5">
                            {isStOpen ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                                ABIERTA
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-600 dark:text-amber-400">
                                <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                                CERRADA
                              </span>
                            )}
                          </div>

                          <span
                            className={cn(
                              "text-xs font-semibold transition-colors",
                              isSelected
                                ? "text-primary"
                                : "text-muted-foreground group-hover:text-foreground"
                            )}
                          >
                            {isSelected ? "Seleccionada" : "Elegir esta caja →"}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Footer del Modal */}
            <div className="flex items-center justify-between border-t border-border bg-muted/20 px-5 py-3">
              {(isOwner || isSuperAdmin || isAdminLocal) ? (
                <Link
                  href="/cash-register/stations"
                  onClick={() => setShowStationModal(false)}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-primary hover:underline"
                >
                  <Settings className="h-3.5 w-3.5" />
                  Administrar estaciones de caja
                </Link>
              ) : (
                <span />
              )}

              <Button
                variant="outline"
                size="sm"
                onClick={() => setShowStationModal(false)}
              >
                Cerrar
              </Button>
            </div>
          </div>
        </AnimatedOverlay>
      </div>
    </div>
  );
}

function MetricItem({
  icon: Icon,
  label,
  value,
  muted = false,
  loading = false,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value: React.ReactNode;
  muted?: boolean;
  loading?: boolean;
}) {
  return (
    <div className="flex min-h-[92px] min-w-0 flex-col justify-between rounded-2xl border border-border bg-card shadow-xs p-3.5 transition-colors hover:border-border">
      <div className="flex items-start gap-1.5 text-[11px] font-medium text-muted-foreground">
        <Icon className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        <span className="leading-tight">{label}</span>
      </div>
      <div className={cn("break-words text-sm font-bold tabular-nums tracking-tight sm:text-base", muted && "text-muted-foreground")}>
        {loading ? <SkeletonText width="60%" height="md" /> : value}
      </div>
    </div>
  );
}

function MovementsRegisterBadge({
  movementsDate,
  cashRegister,
  historyRegister,
}: {
  movementsDate: string;
  cashRegister: CashRegisterType | null | undefined;
  historyRegister: CashRegisterType | null;
}) {
  const register =
    (movementsDate === todayLocal() && cashRegister?.status === "OPEN") ||
    movementsDate === cashRegister?.date
      ? cashRegister
      : historyRegister;
  const isOpen = register?.status === "OPEN";
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium",
        isOpen ? "bg-emerald-500/10 text-emerald-700" : "bg-muted text-muted-foreground",
      )}
    >
      {isOpen ? "Caja abierta" : "Caja cerrada"} · {movementsDate}
    </span>
  );
}

function paymentMethodMeta(name: string): {
  icon: React.ComponentType<{ className?: string }>;
  color: string;
  bg: string;
  bar: string;
} {
  const n = name.toLowerCase();
  if (n.includes("efectivo") || n.includes("cash"))
    return { icon: Banknote, color: "text-primary", bg: "bg-primary/10", bar: "bg-primary" };
  if (n.includes("transferencia") || n.includes("bank"))
    return { icon: Landmark, color: "text-primary", bg: "bg-primary/15", bar: "bg-primary" };
  if (n.includes("débito") || n.includes("debit"))
    return { icon: CreditCard, color: "text-primary", bg: "bg-primary/20", bar: "bg-primary" };
  if (n.includes("crédito") || n.includes("credit"))
    return { icon: CreditCard, color: "text-primary", bg: "bg-primary/10 border border-primary/20", bar: "bg-primary" };
  if (n.includes("billetera") || n.includes("digital") || n.includes("wallet"))
    return { icon: Smartphone, color: "text-primary", bg: "bg-primary/15", bar: "bg-primary" };
  if (n.includes("cripto") || n.includes("crypto"))
    return { icon: Bitcoin, color: "text-primary", bg: "bg-primary/20", bar: "bg-primary" };
  if (n.includes("cheque") || n.includes("check"))
    return { icon: FileText, color: "text-primary", bg: "bg-primary/10", bar: "bg-primary" };
  return { icon: Wallet, color: "text-muted-foreground", bg: "bg-muted", bar: "bg-primary" };
}

function SummaryCard({
  label,
  value,
  format = "currency",
  icon: Icon,
  tone = "default",
}: {
  label: string;
  value: number | null;
  format?: "currency" | "number";
  icon?: React.ComponentType<{ className?: string }>;
  tone?: "default" | "emerald" | "amber" | "primary";
}) {
  const toneClasses = {
    default: "bg-card shadow-xs",
    emerald: "bg-card border-emerald-500/30 shadow-xs",
    amber: "bg-card border-amber-500/30 shadow-xs",
    primary: "bg-card border-primary/30 shadow-xs",
  };
  const iconClasses = {
    default: "text-muted-foreground",
    emerald: "text-emerald-600",
    amber: "text-amber-600",
    primary: "text-primary",
  };
  return (
    <div className={cn("rounded-xl border border-border/60 p-4 bg-card shadow-xs", toneClasses[tone])}>
      <div className="mb-1 flex items-center gap-1.5 text-xs text-muted-foreground">
        {Icon && <Icon className={cn("h-3.5 w-3.5", iconClasses[tone])} />}
        {label}
      </div>
      <p className="text-lg font-bold tabular-nums">
        {value !== null
          ? format === "currency"
            ? formatCLP(value)
            : new Intl.NumberFormat("es-CL").format(value)
          : "—"}
      </p>
    </div>
  );
}

function TabButton({
  active,
  onClick,
  icon: Icon,
  label,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ComponentType<{ className?: string }>;
  label: string;
}) {
  return (
    <button
      onClick={onClick}
      aria-label={label}
      title={label}
      className={cn(
        "inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium transition-colors",
        active
          ? "bg-primary/10 text-primary"
          : "text-muted-foreground hover:bg-muted hover:text-foreground",
      )}
    >
      <Icon className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
      <span className="hidden sm:inline">{label}</span>
    </button>
  );
}

/** Desglose de una caja de día anterior: apertura + efectivo + ingresos − retiros. */
function StaleRegisterBreakdown({
  registerId,
  fallbackExpected,
}: {
  registerId: number;
  fallbackExpected: number;
}) {
  const { data } = useQuery({
    queryKey: ["cash-register", "register-summary", registerId],
    queryFn: () => getDailySummary(null, { cashRegisterId: registerId }),
    staleTime: 15_000,
  });
  if (!data) {
    return (
      <>
        {" · Esperado "}
        <span className="tabular-nums font-medium">{formatCLP(fallbackExpected)}</span>
      </>
    );
  }
  const expected =
    data.expected_amount != null ? toNum(data.expected_amount) : fallbackExpected;
  return (
    <span className="block tabular-nums">
      Apertura {formatCLP(toNum(data.opening_amount))} · Ventas{" "}
      {formatCLP(toNum(data.total_sales))} · Efectivo {formatCLP(toNum(data.cash_sales))}
      {toNum(data.cash_in) > 0 ? ` · Ingresos ${formatCLP(toNum(data.cash_in))}` : ""}
      {toNum(data.cash_out) > 0 ? ` · Retiros ${formatCLP(toNum(data.cash_out))}` : ""}
      {" · Esperado "}
      <span className="font-medium">{formatCLP(expected)}</span>
    </span>
  );
}
