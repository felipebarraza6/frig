"use client";

import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import {
  Search,
  Receipt,
  ClipboardList,
  X,
  RefreshCcw,
  ArrowRight,
  ArrowLeft,
  Table,
  Eye,
  Trash2,
  Banknote,
  Wallet,
  ShoppingBag,
  Zap,
  Boxes,
  TrendingUp,
  ArrowDownLeft,
  ArrowUpRight,
  ArrowLeftRight,
  Calculator,
  MapPin,
  Plus,
  Minus,
  Lock,
  Unlock,
  AlertTriangle,
  Settings2,
  Package,
  Image as ImageIcon,
  MoreHorizontal,
  LayoutGrid,
  List as ListIcon,
} from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import CartPanel from "@/components/pos/cart-panel";
import { ProductCard, type CatalogView } from "@/components/pos/product-card";
import { isTypingTarget } from "@/lib/keyboard";
import { ProductCardSkeletonGrid } from "@/components/pos/product-card-skeleton";
import { PostSaleModal } from "@/components/pos/post-sale-modal";
import type { PaymentSummary } from "@/components/pos/payment-sheet";
import OrderCollectModal from "@/components/orders/order-collect-modal";
import {
  useProducts,
  useCategories,
  useProductModifierGroups,
  useCombos,
  getModifierGroupsForProduct,
  type ComboList,
  type ProductModifierGroup,
} from "@/lib/hooks/useCatalog";
import { useBranchRecipeMaps } from "@/lib/hooks/useBranchRecipeMaps";
import { fetchCombo } from "@/lib/api/combos";
import { findExactCodeMatch, matchesPosProductQuery } from "@/lib/pos/product-search";
import { cartQuantityOf, createProductUrl, resolveScan } from "@/lib/pos/scan-add";
import { playScanBeep, useScanMode } from "@/lib/pos/scan-mode";
import { useScannerListener } from "@/lib/pos/use-scanner-listener";
import { ScanModeToggle } from "@/components/pos/scan-mode-toggle";
import {
  fetchPublicCatalogs,
  fetchPublicMenuBySlug,
} from "@/lib/api/public-catalog";
import { fetchCashRegisterStations } from "@/lib/api/cash-register-stations";
import { CASH_KEYS } from "@/lib/api/keys";
import { fetchAllOrderResults, fetchOrder, cancelOrder, deliverOrder, createOrder, downloadOrderTicketPdf } from "@/lib/api/orders";
import { searchCustomers, createCustomer } from "@/lib/api/customers";

import { useDownloadFile } from "@/lib/hooks/useDownloadFile";
import { readThermalPdfFormat, thermalDownloadSuffix, withThermalFilename } from "@/lib/pdf-format";
import { fetchPaymentMethods } from "@/lib/api/payments";
import {
  getCurrentCashRegister,
  openCashRegister,
  closeCashRegister,
  getDailySummary,
  cashIn,
  cashOut,
  getMovements,
} from "@/lib/api/cash-register";
import { fetchTables } from "@/lib/api/tables";
import { useCartStore, type CartItemModifier, type CartItem, cartSubtotal, cartDiscountTotal } from "@/lib/store/cart";
import type { PosProduct, YggdraSchemas } from "@/lib/api/types";
import { formatCLP, cn } from "@/lib/utils";
import { useToast, useToastStore } from "@/lib/store/toast";
import { useRouter, useSearchParams } from "next/navigation";
import { useQuery, useQueryClient, useMutation } from "@tanstack/react-query";
import { useLiveRefetchInterval } from "@/lib/hooks/useLiveRefetchInterval";

type Order = YggdraSchemas["Order"] & {
  order_number?: string | null;
  delivery_address?: string | null;
  delivery_status?: string | null;
};
type TableItem = YggdraSchemas["Table"];
import {
  useCurrentBranch,
  useCurrentBranchStation,
  useCanViewTables,
  useIsWaiter,
  useSessionStore,
  useIsOwner,
  useIsAdminLocal,
  useCanViewCashRegisterHistory,
  useCanManageCashMovements,
  useCanRegisterCashMovements,
  useCanOpenCashRegister,
  useIsModuleEnabledFromConfig,
} from "@/lib/store/session";
import { useBranchModules } from "@/lib/hooks/useBranchModules";
import { useBranchProductTypes } from "@/lib/hooks/useBranchProductTypes";
import { branchName } from "@/lib/types";
import { usePosConfig } from "@/lib/store/pos-config";
import ModifierModal from "@/components/pos/modifier-modal";
import PosQuickActions from "@/components/pos/pos-quick-actions";
import { WaiterTablesView } from "@/components/pos/waiter-tables-view";
import { ComboPickerModal } from "@/components/pos/combo-picker-modal";
import { Modal } from "@/components/ui/modal";
import { PosConfigModal } from "@/components/pos/pos-config-modal";
import { PosInventoryModal } from "@/components/pos/pos-inventory-modal";
import { PosProfileButton } from "@/components/pos/pos-profile-button";
import dynamic from "next/dynamic";
import { CashierTableTiles } from "@/components/tables/cashier-table-tiles";

const TablesCanvas = dynamic(
  () =>
    import("@/components/tables/tables-canvas").then((m) => m.TablesCanvas),
  { ssr: false, loading: () => <Skeleton className="h-64 w-full rounded-xl" /> },
);

function numberValue(v: string): string {
  const cleaned = v.replace(/[^0-9]/g, "");
  return cleaned ? (parseInt(cleaned, 10) || 0).toString() : "";
}

function toDecimal(v: string): string {
  return (parseInt(v || "0", 10) || 0).toFixed(2);
}

const CATALOG_VIEW_KEY = "frig.pos.catalog-view";
const CATALOG_VIEWS: { view: CatalogView; label: string; Icon: typeof LayoutGrid }[] = [
  { view: "photo", label: "Fotos", Icon: ImageIcon },
  { view: "compact", label: "Cuadrícula", Icon: LayoutGrid },
  { view: "row", label: "Lista", Icon: ListIcon },
];

export default function PosPage() {
  const branch = useCurrentBranch();
  const userStation = useCurrentBranchStation();
  const user = useSessionStore((s) => s.user);
  const realIsWaiter = useIsWaiter();
  const isOwner = useIsOwner();
  const isAdminLocal = useIsAdminLocal();
  const canConfigurePos = isOwner || isAdminLocal;
  const canManageCashMovements = useCanManageCashMovements();
  const canRegisterCashMovements = useCanRegisterCashMovements();
  const canOpenCashRegister = useCanOpenCashRegister();
  const inventoryEnabled = useIsModuleEnabledFromConfig("inventory");
  const [configOpen, setConfigOpen] = useState(false);
  const [inventoryOpen, setInventoryOpen] = useState(false);
  const canViewHistory = useCanViewCashRegisterHistory();
  const router = useRouter();
  const queryClient = useQueryClient();
  const searchParams = useSearchParams();
  const stationId = searchParams.get("station_id");
  const posConfig = usePosConfig(stationId);
  const effectiveConfig = useMemo(
    () => ({
      ...posConfig.config,
      ...(posConfig.config.self_service
        ? {
            cash_movements: false,
            expenses: false,
            purchase_order_payments: false,
            quotes: false,
            order_history: false,
          }
        : {}),
    }),
    [posConfig.config],
  );
  const queryStationId = searchParams.get("station_id");
  const queryView = searchParams.get("view");
  const queryOrderId = searchParams.get("order_id");
  const queryReturnTo = searchParams.get("return_to");
  // Solo rutas internas: evita javascript: u otros esquemas en el enlace "Volver".
  const safeReturnTo =
    queryReturnTo && /^\/(?!\/)/.test(queryReturnTo) ? queryReturnTo : null;
  const queryOrderType = searchParams.get("order_type") as "SALE" | "ORDER" | "AGREEMENT" | null;
  const openAccountParam = searchParams.get("open_account") === "1";
  const isWaiterSimulation = queryView === "waiter";
  const isWaiter = realIsWaiter || isWaiterSimulation;
  const live30s = useLiveRefetchInterval(30_000);

  const { data: stations = [] } = useQuery({
    queryKey: CASH_KEYS.stations,
    queryFn: fetchCashRegisterStations,
    staleTime: 60_000,
  });

  const activeStationId = useMemo(() => {
    if (queryStationId) return Number(queryStationId);
    if (userStation?.station_id) return Number(userStation.station_id);
    return stations[0]?.id ?? null;
  }, [queryStationId, userStation, stations]);

  const [query, setQuery] = useState("");
  // Difiere el filtrado del catálogo para no bloquear el tipeo.
  const deferredQuery = useDeferredValue(query);
  const [activeCategory, setActiveCategory] = useState<number | "combos" | null>(null);
  const [modifierProduct, setModifierProduct] = useState<PosProduct | null>(null);
  const [modifierGroups, setModifierGroups] = useState<ProductModifierGroup[]>([]);
  const [showOpenAccounts, setShowOpenAccounts] = useState(false);
  const [showPendingDeliveries, setShowPendingDeliveries] = useState(false);
  const [pendingDeliveryType, setPendingDeliveryType] = useState<"ALL" | "SALE" | "ORDER">("ALL");
  const [pendingDeliveryPayment, setPendingDeliveryPayment] = useState<"ALL" | "PENDING" | "PARTIAL" | "PAID">("ALL");
  const [pendingDeliveriesQuery, setPendingDeliveriesQuery] = useState("");
  const [showTableMap, setShowTableMap] = useState(false);
  const [showMobileTablePicker, setShowMobileTablePicker] = useState(false);
  const [showComboPicker, setShowComboPicker] = useState(false);
  const [cartOpen, setCartOpen] = useState(false);
  const [collectingOrder, setCollectingOrder] = useState<Order | null>(null);
  const [openAccountsQuery, setOpenAccountsQuery] = useState("");
  const [cancelingOrder, setCancelingOrder] = useState<Order | null>(null);
  const [isCanceling, setIsCanceling] = useState(false);
  // undefined = sin interacción (usa table_id del query param), null = sin mesa, TableItem = mesa elegida
  const [selectedTableState, setSelectedTableState] = useState<TableItem | null | undefined>(undefined);
  const [showCashRegisterModal, setShowCashRegisterModal] = useState(false);
  const [cashRegisterAmount, setCashRegisterAmount] = useState("");
  const [cashRegisterCloseNotes, setCashRegisterCloseNotes] = useState("");
  const [cashRegisterTab, setCashRegisterTab] = useState<"summary" | "movements">("summary");
  const [movementType, setMovementType] = useState<"CASH_IN" | "CASH_OUT">("CASH_IN");
  const [movementAmount, setMovementAmount] = useState("");
  const [movementReason, setMovementReason] = useState("");
  const [posMode, setPosMode] = useState<"SALE" | "ORDER" | null>(() => {
    if (typeof window === "undefined") return null;
    if (queryOrderType === "SALE" || queryOrderType === "ORDER") return queryOrderType;
    const saved = window.localStorage.getItem("frig.pos.mode");
    if (saved === "SALE" || saved === "ORDER") return saved;
    return null;
  });
  const [rememberPosMode, setRememberPosMode] = useState(false);
  const [showModeSelector, setShowModeSelector] = useState(() => {
    if (typeof window === "undefined") return false;
    if (queryOrderType === "SALE" || queryOrderType === "ORDER") return false;
    const saved = window.localStorage.getItem("frig.pos.mode");
    return !(saved === "SALE" || saved === "ORDER");
  });
  const [postSaleOrder, setPostSaleOrder] = useState<Order | null>(null);
  const [postSaleItems, setPostSaleItems] = useState<CartItem[]>([]);
  const [postSalePayment, setPostSalePayment] = useState<PaymentSummary | undefined>(undefined);

  // Modal rápido para abrir cuenta con cliente en el POS.
  const [showAccountClientModal, setShowAccountClientModal] = useState(false);
  const [accountClientQuery, setAccountClientQuery] = useState("");
  const [accountDebouncedQuery, setAccountDebouncedQuery] = useState("");
  const [accountSelectedClient, setAccountSelectedClient] = useState<{ id: number; name: string; email?: string | null } | null>(null);
  const [accountShowResults, setAccountShowResults] = useState(false);
  const accountClientSearchRef = useRef<HTMLDivElement>(null);
  const [accountCreateName, setAccountCreateName] = useState("");
  const [accountCreating, setAccountCreating] = useState(false);

  useEffect(() => {
    if (!accountShowResults) return;
    function handleClickOutside(e: MouseEvent) {
      if (
        accountClientSearchRef.current &&
        !accountClientSearchRef.current.contains(e.target as Node)
      ) {
        setAccountShowResults(false);
      }
    }
    function handleKey(e: KeyboardEvent) {
      if (e.key === "Escape") setAccountShowResults(false);
    }
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKey);
    };
  }, [accountShowResults]);

  // Modo cuenta abierta: SALE creada desde "Abrir cuenta" (pending, sin pagos).
  // Modo orden explícita: ORDER. Se mantienen separados para no confundir casos.
  const _isOpenAccountMode = useMemo(() => openAccountParam && Boolean(queryOrderId), [openAccountParam, queryOrderId]);
  const isOrderMode = useMemo(() => queryOrderType === "ORDER", [queryOrderType]);

  function handlePostSaleOrder(order: Order, items?: CartItem[], payment?: PaymentSummary) {
    setPostSaleOrder(order);
    setPostSaleItems(items ?? []);
    setPostSalePayment(payment);
    queryClient.invalidateQueries({ queryKey: ["cash-register"] });
    queryClient.invalidateQueries({ queryKey: ["orders", "open-accounts", "pos-terminal"] });
    queryClient.invalidateQueries({ queryKey: ["orders", "pending-deliveries", "pos-terminal"] });
  }

  function handleClosePostSale() {
    setPostSaleOrder(null);
    setPostSaleItems([]);
    setPostSalePayment(undefined);
    clearCart();
    resetPosContext();
  }

  function goToWaiterTablesView() {
    setSelectedTableState(undefined);
    const url = new URL("/pos/terminal", window.location.origin);
    url.searchParams.set("view", "waiter");
    if (safeReturnTo) url.searchParams.set("return_to", safeReturnTo);
    if (queryStationId) url.searchParams.set("station_id", queryStationId);
    router.push(url.pathname + url.search);
  }

  function resetPosContext() {
    setSelectedTableState(undefined);
    const url = new URL("/pos/terminal", window.location.origin);
    if (isWaiterSimulation) url.searchParams.set("view", "waiter");
    if (safeReturnTo) url.searchParams.set("return_to", safeReturnTo);
    if (queryStationId) url.searchParams.set("station_id", queryStationId);
    router.replace(url.pathname + url.search);
  }

  // eslint-disable-next-line react-hooks/exhaustive-deps
  function startNewOrder(orderType: "SALE" | "ORDER", isAccount = false) {
    clearCart();
    setSelectedTableState(undefined);
    const url = new URL("/pos/terminal", window.location.origin);
    url.searchParams.set("order_type", orderType);
    if (isAccount) url.searchParams.set("open_account", "1");
    if (isWaiterSimulation) url.searchParams.set("view", "waiter");
    if (safeReturnTo) url.searchParams.set("return_to", safeReturnTo);
    if (queryStationId) url.searchParams.set("station_id", queryStationId);
    router.replace(url.pathname + url.search);
  }

  function openNewAccount() {
    setShowAccountClientModal(true);
  }

  async function handleCreateAccountFromPos() {
    if (accountCreating) return;
    let clientId = accountSelectedClient?.id ?? null;
    if (!clientId && accountCreateName.trim()) {
      try {
        const newClient = await createCustomer({ name: accountCreateName.trim() });
        clientId = newClient.id;
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "No se pudo crear el cliente.");
        return;
      }
    }
    if (!clientId) {
      toast.error("Debes seleccionar o crear un cliente para abrir una cuenta.");
      return;
    }
    setAccountCreating(true);
    try {
      const order = await createOrder({
        items: [],
        order_type: "SALE",
        client_id: clientId,
      });
      queryClient.invalidateQueries({ queryKey: ["orders"] });
      setShowAccountClientModal(false);
      setAccountClientQuery("");
      setAccountDebouncedQuery("");
      setAccountSelectedClient(null);
      setAccountCreateName("");
      setAccountShowResults(false);
      // Abrir la cuenta recién creada como si se hubiera elegido "Ver" en el
      // listado: preserva return_to/station_id en la URL. El flag
      // open_account=1 ya no es necesario (el modo se infiere de la orden).
      handleEditOrder(order as Order);
      setCartOpen(true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo abrir la cuenta.");
    } finally {
      setAccountCreating(false);
    }
  }

  function selectPosMode(mode: "SALE" | "ORDER", remember = false) {
    setPosMode(mode);
    if (remember) {
      localStorage.setItem("frig.pos.mode", mode);
    }
    setShowModeSelector(false);
  }

  function clearPosMode() {
    setPosMode(null);
    localStorage.removeItem("frig.pos.mode");
    resetPosContext();
  }

  function handleEditOrder(order: Order) {
    const url = new URL("/pos/terminal", window.location.origin);
    url.searchParams.set("order_id", order.id);
    if (safeReturnTo) url.searchParams.set("return_to", safeReturnTo);
    if (queryStationId) url.searchParams.set("station_id", queryStationId);
    router.push(url.pathname + url.search);
    setShowOpenAccounts(false);
    setShowPendingDeliveries(false);
  }

  async function handleCancelOrder(order: Order) {
    setIsCanceling(true);
    try {
      await cancelOrder(order.id);
      queryClient.invalidateQueries({
        queryKey: ["orders", "open-accounts", "pos-terminal"],
      });
      setCancelingOrder(null);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Error al anular la cuenta",
      );
    } finally {
      setIsCanceling(false);
    }
  }

  const canViewTables = useCanViewTables();
  const { enabledModules, isLoading: modulesLoading } = useBranchModules();
  const tablesEnabled = !modulesLoading && enabledModules.has("tables");
  const publicCatalogEnabled = !modulesLoading && enabledModules.has("public_catalog");
  const showTables = ((canViewTables && tablesEnabled) || isWaiterSimulation) && effectiveConfig.tables;
  const { options: productTypeOptions } = useBranchProductTypes();
  const allowedProductTypes = useMemo(
    () => new Set(productTypeOptions.map((o) => o.value)),
    [productTypeOptions]
  );
  const toast = useToast();
  const { download: downloadFile, isLoading: isDownloadingTicket } = useDownloadFile();

  async function handleDownloadTicket(order: Order) {
    const format = readThermalPdfFormat(branch?.id);
    const fallback = `comanda_${order.order_number ?? order.id.slice(0, 8)}${thermalDownloadSuffix(format)}.pdf`;
    await downloadFile(async () => {
      const file = await downloadOrderTicketPdf(order.id, format);
      return { ...file, filename: withThermalFilename(file.filename, format, fallback) };
    }, { filename: fallback });
  }

  const addItem = useCartStore((s) => s.addItem);
  // Selector primitivo: la página solo deriva el total, no renderiza la lista.
  const cartTotal = useCartStore((s) =>
    Math.max(0, cartSubtotal(s.items) - cartDiscountTotal(s.items)),
  );
  const clearCart = useCartStore((s) => s.clear);
  // Unidades de cada producto que ya van en la cuenta: la tarjeta lo muestra
  // para que el toque tenga respuesta aunque la cuenta esté cerrada (celular).
  const cartItemsForBadges = useCartStore((s) => s.items);
  const inCartByProduct = useMemo(() => {
    const map = new Map<number, number>();
    for (const item of cartItemsForBadges) {
      map.set(item.product.id, (map.get(item.product.id) ?? 0) + item.quantity);
    }
    return map;
  }, [cartItemsForBadges]);

  const { data: products, isLoading: productsLoading, error: productsError } =
    useProducts();
  const { data: categories, isLoading: categoriesLoading } = useCategories();
  const { data: productModifierGroups } = useProductModifierGroups();
  const { data: combos } = useCombos();

  const hasCompoundProducts =
    products?.some((p) => p.product_type === "RECIPE_BASED") ?? false;
  const { recipesByProductId, ingredientsByRecipeId } =
    useBranchRecipeMaps(hasCompoundProducts);

  const { data: openAccountsPage, isLoading: loadingOpenAccounts } = useQuery({
    queryKey: ["orders", "open-accounts", "pos-terminal"],
    queryFn: () =>
      fetchAllOrderResults({
        // Incluir tanto cuentas abiertas (SALE pending) como órdenes pendientes.
        payment_status: ["PENDING", "PARTIAL"],
        order_type: ["SALE", "ORDER"],
      }).then((results) => ({ results, count: results.length, next: null, previous: null })),
    staleTime: 15_000,
    refetchInterval: live30s,
  });

  const { data: pendingDeliveriesPage, isLoading: loadingPendingDeliveries } = useQuery({
    queryKey: ["orders", "pending-deliveries", "pos-terminal"],
    queryFn: () =>
      fetchAllOrderResults({
        status: ["PENDING", "IN_PROGRESS"],
        order_type: ["SALE", "ORDER"],
      }).then((results) => ({ results, count: results.length, next: null, previous: null })),
    staleTime: 15_000,
    refetchInterval: live30s,
  });

  useEffect(() => {
    const t = setTimeout(() => setAccountDebouncedQuery(accountClientQuery), 250);
    return () => clearTimeout(t);
  }, [accountClientQuery]);

  const { data: accountClientResultsQuery, isLoading: searchingAccountCustomers } = useQuery({
    queryKey: ["customers", "search", accountDebouncedQuery, branch?.branch_id, "pos-terminal"],
    queryFn: () => searchCustomers(accountDebouncedQuery, branch?.branch_id ? Number(branch.branch_id) : undefined),
    enabled: showAccountClientModal,
  });

  const accountClientResults = useMemo(() => {
    const items = (accountClientResultsQuery ?? []) as { id: number; name: string; email?: string | null }[];
    return items.filter((c) => !accountSelectedClient || c.id !== accountSelectedClient.id);
  }, [accountClientResultsQuery, accountSelectedClient]);

  const { data: paymentMethods } = useQuery({
    queryKey: ["payment-methods"],
    queryFn: fetchPaymentMethods,
    staleTime: 60_000,
  });

  const {
    data: currentCashRegister,
    error: cashRegisterError,
    refetch: refetchCashRegister,
  } = useQuery({
    queryKey: CASH_KEYS.current(activeStationId),
    queryFn: () => getCurrentCashRegister(activeStationId),
    staleTime: 30_000,
    retry: false,
    refetchInterval: live30s,
  });

  const openCashRegisterMutation = useMutation({
    mutationFn: () =>
      openCashRegister({
        branch_id: Number(branch?.branch_id ?? 0),
        station_id: activeStationId ? Number(activeStationId) : undefined,
        opening_amount: Number(Number(cashRegisterAmount || "0").toFixed(2)),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["cash-register"] });
      setCashRegisterAmount("");
      setShowCashRegisterModal(false);
    },
    onError: (err: Error) => {
      toast.error(err.message || "No se pudo abrir la caja");
    },
  });

  const deliverMutation = useMutation({
    mutationFn: ({ id, items }: { id: string; items?: { order_product_id: string; actual_quantity: number }[] }) =>
      deliverOrder(id, items),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["orders"] });
    },
    onError: (err: Error) => {
      toast.error(err.message || "No se pudo registrar la entrega");
    },
  });

  const { data: dailySummary, isLoading: dailySummaryLoading } = useQuery({
    queryKey: ["cash-register", "daily-summary", activeStationId, currentCashRegister?.id ?? null],
    queryFn: () =>
      getDailySummary(activeStationId, { cashRegisterId: currentCashRegister?.id ?? null }),
    enabled: !!currentCashRegister && !!activeStationId && canViewHistory,
    staleTime: 30_000,
    refetchInterval: live30s,
  });

  const closeCashRegisterMutation = useMutation({
    mutationFn: () => {
      if (!canManageCashMovements) {
        throw new Error("Solo el dueño o el administrador local pueden cerrar la caja");
      }
      if (!currentCashRegister) throw new Error("No hay caja abierta");
      const notes = cashRegisterCloseNotes.trim();
      return closeCashRegister(currentCashRegister.id, {
        closing_amount: Number(Number(cashRegisterAmount || "0").toFixed(2)),
        ...(notes ? { notes } : {}),
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["cash-register"] });
      setCashRegisterAmount("");
      setCashRegisterCloseNotes("");
      setShowCashRegisterModal(false);
    },
    onError: (err: Error) => {
      toast.error(err.message || "No se pudo cerrar la caja");
    },
  });

  const { data: cashMovements = [] } = useQuery({
    queryKey: ["cash-register", currentCashRegister?.id, "movements"],
    queryFn: () => getMovements(currentCashRegister!.id),
    enabled: !!currentCashRegister,
    staleTime: 15_000,
    refetchInterval: live30s,
  });

  // Política: cualquier miembro puede cash in/out; cerrar = OWNER/superadmin.
  const movementsEnabled =
    !!currentCashRegister &&
    currentCashRegister.status === "OPEN" &&
    canRegisterCashMovements;

  // El pago de órdenes de proveedor no se gestiona desde la caja: se hace
  // desde Órdenes → Proveedor del terminal (ver PayPendingItemModal).
  const movementMutation = useMutation({
    mutationFn: async (payload: {
      type: "CASH_IN" | "CASH_OUT";
      amount: string;
      reason: string;
      purchase_order_id?: string | null;
    }) => {
      if (!canRegisterCashMovements) {
        throw new Error("No tienes permiso para registrar movimientos de caja");
      }
      if (!currentCashRegister) throw new Error("No hay caja abierta");
      if (!branch?.branch_id) throw new Error("No hay sucursal seleccionada");
      if (!user?.id) throw new Error("No hay usuario identificado");

      const base = {
        amount: payload.amount,
        reason: payload.reason,
        purchase_order_id: payload.purchase_order_id || null,
      };
      // El backend crea el egreso/vinculación contable: para retiros simples
      // genera un FixedExpense (create_expense_for_cash_out) y para pagos de
      // orden de compra registra el Payment vinculado a la OC. Crearlo aquí
      // además duplicaría el egreso.
      return payload.type === "CASH_IN"
        ? cashIn(currentCashRegister.id, base)
        : cashOut(currentCashRegister.id, base);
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

  const { data: tablesPage } = useQuery({
    queryKey: ["tables", "pos-terminal"],
    queryFn: () => fetchTables({ is_active: true, page_size: 200 }),
    enabled: showTables,
    staleTime: 30_000,
  });

  const tables = useMemo(() => tablesPage?.results ?? [], [tablesPage]);

  const myTables = useMemo(() => {
    if (!isWaiter || !user) return tables;
    const assigned = tables.filter(
      (t) => t.assigned_waiter != null && String(t.assigned_waiter) === String(user.id),
    );
    // Si el mesero no tiene mesas asignadas, mostramos todas para no bloquearlo,
    // pero idealmente el admin debe asignarle mesas.
    return assigned.length > 0 ? assigned : tables;
  }, [tables, isWaiter, user]);

  const queryTableId = searchParams.get("table_id");
  const queryTable = useMemo(() => {
    if (!queryTableId) return null;
    return tables.find((t) => String(t.id) === String(queryTableId)) ?? null;
  }, [tables, queryTableId]);

  const effectiveOrderId =
    queryOrderId ||
    queryTable?.current_order_id ||
    selectedTableState?.current_order_id ||
    null;

  const { data: existingOrder } = useQuery<Order>({
    queryKey: ["order", "pos-terminal", effectiveOrderId],
    queryFn: () => fetchOrder(effectiveOrderId as string) as Promise<Order>,
    enabled: Boolean(effectiveOrderId),
    staleTime: 30_000,
  });

  const isEditingOrder = Boolean(effectiveOrderId);

  const startNewOrderRef = useRef(startNewOrder);
  useEffect(() => {
    startNewOrderRef.current = startNewOrder;
  }, [startNewOrder]);

  useEffect(() => {
    if (!posMode || queryOrderType || isEditingOrder) return;
    // El selector interno ahora navega directamente al tipo elegido.
    // "Abrir cuenta" sigue disponible desde el drawer de cuentas abiertas.
    startNewOrderRef.current(posMode);
  }, [posMode, queryOrderType, isEditingOrder]);

  const existingTable = useMemo(() => {
    if (!existingOrder?.table || tables.length === 0) return null;
    return (
      tables.find((t) => String(t.id) === String(existingOrder.table)) ?? null
    );
  }, [existingOrder, tables]);

  const selectedTable =
    selectedTableState !== undefined
      ? selectedTableState
      : (queryTable ?? existingTable);
  const setSelectedTable = (t: TableItem | null) => setSelectedTableState(t);

  const activeStation = activeStationId
    ? (stations.find((s) => s.id === activeStationId) ?? null)
    : null;

  const { data: catalogs } = useQuery({
    queryKey: ["public-catalogs", "pos-terminal"],
    queryFn: () => fetchPublicCatalogs(),
    enabled: publicCatalogEnabled,
    staleTime: 60_000,
  });

  const assignedCatalog = useMemo(() => {
    if (!activeStationId || !catalogs?.results) return null;
    return catalogs.results.find(
      (c) => c.station_type === "POS" && c.station === activeStationId,
    ) ?? null;
  }, [catalogs, activeStationId]);

  const { data: assignedMenu, isLoading: assignedMenuLoading } = useQuery({
    queryKey: ["public-menu", assignedCatalog?.slug],
    queryFn: () => fetchPublicMenuBySlug(assignedCatalog!.slug),
    enabled: Boolean(publicCatalogEnabled && assignedCatalog?.slug),
    staleTime: 60_000,
  });

  const allowedProductIds = useMemo(() => {
    if (!assignedMenu?.products) return null;
    return new Set(assignedMenu.products.map((p) => p.id));
  }, [assignedMenu]);

  const baseFiltered = useMemo(() => {
    if (!products) return [];
    return products.filter((p) => {
      const productType = p.product_type?.toUpperCase();
      if (productType && allowedProductTypes.size > 0 && !allowedProductTypes.has(productType)) {
        return false;
      }
      if (allowedProductIds && !allowedProductIds.has(p.id)) return false;
      if (!matchesPosProductQuery(p, deferredQuery)) return false;
      return true;
    });
  }, [products, deferredQuery, allowedProductIds, allowedProductTypes]);

  const categoryCounts = useMemo(() => {
    const counts = new Map<number, number>();
    for (const p of baseFiltered) {
      if (p.categoryId != null) {
        counts.set(p.categoryId, (counts.get(p.categoryId) ?? 0) + 1);
      }
    }
    return counts;
  }, [baseFiltered]);

  // Vista del catálogo: la que eligió el cajero en este equipo, o automática
  // (con fotos solo si al menos la mitad de lo visible tiene foto).
  const [catalogViewPref, setCatalogViewPref] = useState<CatalogView | null>(() => {
    if (typeof window === "undefined") return null;
    const saved = window.localStorage.getItem(CATALOG_VIEW_KEY);
    return saved === "photo" || saved === "compact" || saved === "row" ? saved : null;
  });
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const moreMenuRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!moreMenuOpen) return;
    function onPointer(e: MouseEvent) {
      if (moreMenuRef.current && !moreMenuRef.current.contains(e.target as Node)) setMoreMenuOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setMoreMenuOpen(false);
    }
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [moreMenuOpen]);
  // "/" lleva al buscador visible del catálogo (fuera de un campo de texto).
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey || isTypingTarget(e.target)) return;
      const input = ["pos-catalog-search", "pos-catalog-search-mobile"]
        .map((id) => document.getElementById(id) as HTMLInputElement | null)
        .find((el) => el && el.offsetParent !== null);
      if (!input) return;
      e.preventDefault();
      input.focus();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  function chooseCatalogView(view: CatalogView) {
    setCatalogViewPref(view);
    try {
      window.localStorage.setItem(CATALOG_VIEW_KEY, view);
    } catch {
      // sin almacenamiento: vale solo para esta sesión
    }
  }

  const filtered = useMemo(() => {
    if (activeCategory === "combos") return [];
    if (activeCategory === null) return baseFiltered;
    return baseFiltered.filter((p) => p.categoryId === activeCategory);
  }, [baseFiltered, activeCategory]);

  // Automática: si casi nada tiene foto, el recuadro vacío solo ocupa espacio.
  const photoShare = useMemo(() => {
    if (baseFiltered.length === 0) return 0;
    return baseFiltered.filter((p) => Boolean(p.image)).length / baseFiltered.length;
  }, [baseFiltered]);
  const catalogView: CatalogView = catalogViewPref ?? (photoShare >= 0.5 ? "photo" : "compact");

  const filteredCombos = useMemo(() => {
    if (!combos) return [];
    const q = deferredQuery.trim().toLowerCase();
    if (!q) return combos;
    return combos.filter((c) => c.name.toLowerCase().includes(q));
  }, [combos, deferredQuery]);

  const handleAddProduct = useCallback(
    (product: PosProduct) => {
      const groups = productModifierGroups
        ? getModifierGroupsForProduct(product.id, productModifierGroups)
        : [];
      if (groups.length > 0) {
        setModifierProduct(product);
        setModifierGroups(groups);
      } else {
        addItem(product);
        // El carrito se mantiene cerrado; el usuario lo abre con el botón de cuenta.
      }
    },
    [productModifierGroups, addItem],
  );

  const handleCatalogSearchKeyDown = useCallback(
    (e: ReactKeyboardEvent<HTMLInputElement>) => {
      if (e.key !== "Enter") return;
      const candidates = (products ?? []).filter((p) => {
        const productType = p.product_type?.toUpperCase();
        if (productType && allowedProductTypes.size > 0 && !allowedProductTypes.has(productType)) {
          return false;
        }
        if (allowedProductIds && !allowedProductIds.has(p.id)) return false;
        return true;
      });
      const match = findExactCodeMatch(candidates, e.currentTarget.value);
      if (match) {
        e.preventDefault();
        handleAddProduct(match);
        setQuery("");
      }
    },
    [products, allowedProductTypes, allowedProductIds, handleAddProduct],
  );

  // Modo escáner: ráfagas del lector en cualquier parte de la pantalla.
  const { scanMode, setScanMode, scanBeep, setScanBeep } = useScanMode();
  const handleScan = useCallback(
    (code: string) => {
      if (!products) {
        useToastStore.getState().addToast({ message: "Cargando catálogo… vuelve a escanear en un momento.", variant: "info" });
        return;
      }
      const candidates = products.filter((p) => {
        const productType = p.product_type?.toUpperCase();
        if (productType && allowedProductTypes.size > 0 && !allowedProductTypes.has(productType)) {
          return false;
        }
        if (allowedProductIds && !allowedProductIds.has(p.id)) return false;
        return true;
      });
      const resolution = resolveScan(candidates, code);
      if (resolution.status === "not_found") {
        if (scanBeep) playScanBeep("error");
        useToastStore.getState().addToast({
          message: "Producto no encontrado: " + resolution.code,
          variant: "error",
          duration: 10000,
          action: {
            label: "Crear producto",
            onClick: () => window.open(createProductUrl(resolution.code), "_blank", "noopener"),
          },
        });
        return;
      }
      const { product } = resolution;
      const hasModifiers =
        !!productModifierGroups &&
        getModifierGroupsForProduct(product.id, productModifierGroups).length > 0;
      const before = cartQuantityOf(useCartStore.getState().items, product.id);
      handleAddProduct(product);
      const after = cartQuantityOf(useCartStore.getState().items, product.id);
      if (hasModifiers) {
        if (scanBeep) playScanBeep("ok");
        useToastStore.getState().addToast({ message: product.name + ": elige las opciones", variant: "info", duration: 2500 });
      } else if (after > before) {
        if (scanBeep) playScanBeep("ok");
        useToastStore.getState().addToast({ message: product.name + " agregado (x" + after + ")", variant: "success", duration: 1800 });
      } else {
        if (scanBeep) playScanBeep("error");
        useToastStore.getState().addToast({ message: "Sin stock disponible: " + product.name, variant: "warning", duration: 3000 });
      }
    },
    [products, allowedProductTypes, allowedProductIds, productModifierGroups, handleAddProduct, scanBeep],
  );
  useScannerListener({ enabled: scanMode, onScan: handleScan });

  function handleConfirmModifiers(modifiers: CartItemModifier[]) {
    if (modifierProduct) {
      addItem(modifierProduct, { modifiers });
      // El carrito se mantiene cerrado; el usuario lo abre con el botón de cuenta.
    }
    setModifierProduct(null);
    setModifierGroups([]);
  }

  async function handleAddCombo(combo: ComboList) {
    try {
      const detail = await fetchCombo(combo.id);
      const items = detail.items ?? [];
      if (items.length === 0) {
        toast.error("Este combo no tiene productos. Revísalo en Combos.");
        return;
      }

      const missing: string[] = [];
      const regularTotal = items.reduce(
        (sum: number, item: { product: number; quantity?: number; product_name?: string }) => {
          const product = products?.find((p) => p.id === item.product);
          if (!product) {
            missing.push(item.product_name || `Producto #${item.product}`);
            return sum;
          }
          return sum + product.price * (item.quantity || 1);
        },
        0,
      );

      if (missing.length > 0) {
        toast.error(
          `No se pudo agregar el combo: faltan en catálogo de venta (${missing.slice(0, 3).join(", ")}${missing.length > 3 ? "…" : ""}).`,
        );
        return;
      }

      const comboPrice = Math.round(detail.combo_price ?? 0);
      const ratio = regularTotal > 0 ? comboPrice / regularTotal : 1;

      for (const item of items) {
        const product = products?.find((p) => p.id === item.product);
        if (!product) continue;
        const lineTotal = product.price * (item.quantity || 1);
        const discountedLineTotal = Math.max(0, Math.round(lineTotal * ratio));
        const discountPercentage =
          lineTotal > 0
            ? Math.max(
                0,
                Math.min(
                  100,
                  Math.round(((lineTotal - discountedLineTotal) / lineTotal) * 100 * 100) / 100,
                ),
              )
            : 0;
        addItem(product, {
          quantity: item.quantity || 1,
          discountPercentage,
          notes: `Parte de combo: ${combo.name}`,
        });
      }
      toast.success(`Combo «${combo.name}» agregado`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo cargar el combo.");
    }
  }

  const visibleOpenAccounts = useMemo(() => {
    let accounts: Order[] = (openAccountsPage?.results ?? []) as Order[];
    if (isWaiter && user) {
      const myTableIds = new Set(myTables.map((t) => t.id));
      accounts = accounts.filter((o) => o.table && myTableIds.has(o.table));
    }
    const q = openAccountsQuery.trim().toLowerCase();
    if (q) {
      accounts = accounts.filter((o) => {
        const clientName = o.client?.name ?? "";
        const orderNumber = (o.order_number ?? o.id).toLowerCase();
        const table = o.table
          ? tables.find((t) => String(t.id) === String(o.table))
          : null;
        const tableNumber = table?.number ?? String(o.table ?? "");
        return (
          clientName.toLowerCase().includes(q) ||
          orderNumber.includes(q) ||
          tableNumber.toLowerCase().includes(q)
        );
      });
    }
    return accounts;
  }, [openAccountsPage, isWaiter, user, myTables, openAccountsQuery, tables]);

  const pendingDeliveriesBase = useMemo(() => {
    // El backend filtra por status PENDING/IN_PROGRESS. Tras entregar sin
    // cobrar la orden sigue PENDING, así que excluimos las ya entregadas.
    return ((pendingDeliveriesPage?.results ?? []) as Order[]).filter(
      (o) => o.delivery_status !== "DELIVERED",
    );
  }, [pendingDeliveriesPage]);

  const _pendingDeliveriesCount = useMemo(() => pendingDeliveriesBase.length, [pendingDeliveriesBase]);

  const filteredPendingDeliveries = useMemo(() => {
    let orders = pendingDeliveriesBase;
    if (pendingDeliveryType !== "ALL") {
      orders = orders.filter((o) => o.order_type === pendingDeliveryType);
    }
    if (pendingDeliveryPayment !== "ALL") {
      orders = orders.filter((o) => o.payment_status === pendingDeliveryPayment);
    }
    const q = pendingDeliveriesQuery.trim().toLowerCase();
    if (q) {
      orders = orders.filter(
        (o) =>
          (o.order_number ?? "").toLowerCase().includes(q) ||
          (o.client?.name ?? "").toLowerCase().includes(q) ||
          (o.client?.dni ?? "").toLowerCase().includes(q) ||
          (o.delivery_address ?? "").toLowerCase().includes(q) ||
          o.id.slice(0, 8).toLowerCase().includes(q)
      );
    }
    return orders;
  }, [pendingDeliveriesBase, pendingDeliveryType, pendingDeliveryPayment, pendingDeliveriesQuery]);

  const itemCount = useCartStore((s) => s.items.reduce((sum, i) => sum + i.quantity, 0));
  const existingOrderTotal = existingOrder
    ? Math.max(0, existingOrder.total_amount ?? 0)
    : 0;
  const existingItemCount = useMemo(
    () =>
      existingOrder?.products?.reduce(
        (sum, p) => sum + (p.quantity || 0),
        0,
      ) ?? 0,
    [existingOrder],
  );
  // Al abrir una cuenta, sus productos se cargan en el carrito: entonces el
  // total del carrito ya los incluye y sumar el de la orden lo duplicaba.
  const cartHasOrderLines = useCartStore((s) => s.items.some((i) => i.orderProductId != null));
  const displayCartTotal = cartHasOrderLines ? cartTotal : cartTotal + existingOrderTotal;
  const displayItemCount = cartHasOrderLines ? itemCount : itemCount + existingItemCount;
  // Verbo de la barra fija en celular: el mesero y las órdenes no cobran.
  const mobileCheckoutVerb = isWaiter
    ? "Ver pedido"
    : isOrderMode
      ? "Ver orden"
      : "Cobrar";

  return (
    <div className="flex h-[100dvh] flex-col overflow-hidden bg-background">
      {/* Header */}
      <header className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-border/60 bg-background/95 px-3 backdrop-blur sm:h-12 sm:px-4">
        <div className="flex flex-1 min-w-0 items-center gap-2">
          {safeReturnTo && (
            <Link
              href={decodeURIComponent(safeReturnTo)}
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border/60 bg-background text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              aria-label="Volver"
            >
              <ArrowLeft className="h-4 w-4" />
            </Link>
          )}
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10">
            <Receipt className="h-4 w-4 text-primary" />
          </div>
          <div className="min-w-0">
            <h1 className="truncate text-sm font-semibold leading-tight">Terminal</h1>
            <p className="truncate text-[11px] text-muted-foreground">
              {branch ? branchName(branch) : "Sin sucursal"}
              {activeStation && <span className="ml-1.5 text-primary">· {activeStation.name}</span>}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center justify-end gap-1.5">
          {/* Operation mode */}
          <button
            type="button"
            title={effectiveOrderId && existingOrder ? "Cambiar a nuevo modo" : isOrderMode ? "Cambiar a venta" : "Cambiar a orden"}
            onClick={() => {
              if (isEditingOrder) {
                clearCart();
                startNewOrder("SALE");
              } else if (posMode) {
                setShowModeSelector(true);
                clearPosMode();
              } else {
                setShowModeSelector(true);
              }
            }}
            className={cn(
              "inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold transition-colors",
              effectiveOrderId && existingOrder
                ? "border-primary/30 bg-primary/10 text-primary hover:bg-primary/20"
                : isOrderMode
                  ? "border-primary bg-primary text-primary-foreground hover:bg-primary/90"
                  : "border-primary/30 bg-primary/10 text-primary hover:bg-primary/20"
            )}
          >
            {effectiveOrderId && existingOrder ? (
              <>
                <Receipt className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">
                  {existingOrder.order_type === "ORDER"
                    ? "Orden"
                    : existingOrder.order_type === "SALE" && !existingOrder.payment_status?.startsWith("PENDING")
                      ? "Editando venta"
                      : "Cuenta"}
                </span>
                <span>#{existingOrder.order_number ?? ""}</span>
              </>
            ) : (
              <>
                <ArrowLeftRight className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Cambiar</span>
              </>
            )}
          </button>

          {/* Modo escáner: preferencia por dispositivo, activado por defecto */}
          {!isWaiter && (
            <ScanModeToggle
              scanMode={scanMode}
              onScanModeChange={setScanMode}
              scanBeep={scanBeep}
              onScanBeepChange={setScanBeep}
            />
          )}

          {/* Mapa mesas */}
          {showTables && !isWaiter && (
            <button
              type="button"
              onClick={() => setShowTableMap(true)}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border/60 bg-muted/40 px-2.5 text-xs font-medium text-foreground transition-colors hover:bg-muted"
            >
              <Table className="h-3.5 w-3.5" />
              <span className="hidden lg:inline">Mapa mesas</span>
            </button>
          )}

          {/* Acciones secundarias: a la vista en pantallas anchas (2xl); entre
              640 y 1535 px se agrupan en "Más" para que el header no se apriete.
              En celular salen de la barra inferior. */}
          {!isWaiter && (
            <div className="hidden items-center gap-1.5 2xl:flex">
              {inventoryEnabled && effectiveConfig.inventory_movements && (
                <button
                  type="button"
                  onClick={() => setInventoryOpen(true)}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border/60 bg-muted/40 px-2.5 text-xs font-medium text-foreground transition-colors hover:bg-muted"
                  title="Inventario"
                >
                  <Package className="h-3.5 w-3.5" />
                  Inventario
                </button>
              )}
              {canConfigurePos && activeStationId && (
                <button
                  type="button"
                  onClick={() => setConfigOpen(true)}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border/60 bg-muted/40 px-2.5 text-xs font-medium text-foreground transition-colors hover:bg-muted"
                  title="Ajustes de la estación"
                >
                  <Settings2 className="h-3.5 w-3.5" />
                  Ajustes
                </button>
              )}
              <PosQuickActions
                stationId={activeStationId}
                onContinueOrder={handleEditOrder}
                onCancelOrder={handleCancelOrder}
                showAccounts={effectiveConfig.order_history}
                showCollect={effectiveConfig.customer_search}
                showSupplierPayments={effectiveConfig.purchase_order_payments}
              />
            </div>
          )}
          {!isWaiter && (
            <div ref={moreMenuRef} className="relative hidden sm:block 2xl:hidden">
              <button
                type="button"
                onClick={() => setMoreMenuOpen((v) => !v)}
                aria-haspopup="menu"
                aria-expanded={moreMenuOpen}
                data-testid="pos-more-menu"
                className={cn(
                  "inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors",
                  moreMenuOpen
                    ? "border-primary/40 bg-primary/10 text-primary"
                    : "border-border/60 bg-muted/40 text-foreground hover:bg-muted",
                )}
              >
                <MoreHorizontal className="h-4 w-4" />
                Más
              </button>
              {/* Siempre montado (oculto) para que los modales que abre sigan vivos al cerrar el menú. */}
              <div
                role="menu"
                aria-label="Más acciones"
                onClick={() => setMoreMenuOpen(false)}
                className={cn(
                  "absolute right-0 top-full z-50 mt-1.5 flex w-64 flex-col gap-0.5 rounded-xl border border-border/60 bg-background p-1.5 shadow-lg",
                  !moreMenuOpen && "hidden",
                )}
              >
                {inventoryEnabled && effectiveConfig.inventory_movements && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => setInventoryOpen(true)}
                    className="flex min-h-11 w-full items-center gap-2.5 rounded-lg px-3 text-left text-sm font-medium text-foreground transition-colors hover:bg-muted"
                  >
                    <Package className="h-4 w-4 text-primary/80" />
                    Inventario
                  </button>
                )}
                {canConfigurePos && activeStationId && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => setConfigOpen(true)}
                    className="flex min-h-11 w-full items-center gap-2.5 rounded-lg px-3 text-left text-sm font-medium text-foreground transition-colors hover:bg-muted"
                  >
                    <Settings2 className="h-4 w-4 text-primary/80" />
                    Ajustes de la estación
                  </button>
                )}
                <PosQuickActions
                  stationId={activeStationId}
                  layout="menu"
                  onContinueOrder={handleEditOrder}
                  onCancelOrder={handleCancelOrder}
                  showAccounts={effectiveConfig.order_history}
                  showCollect={effectiveConfig.customer_search}
                  showSupplierPayments={effectiveConfig.purchase_order_payments}
                />
              </div>
            </div>
          )}

          {/* En celular la cuenta se abre desde la barra "Cobrar" fija abajo. */}

          {/* Cash register status */}
          {!isWaiter && (
            <button
              type="button"
              disabled={openCashRegisterMutation.isPending || closeCashRegisterMutation.isPending}
              onClick={() => {
                setShowCashRegisterModal(true);
                setMovementType("CASH_IN");
                setMovementAmount("");
                setMovementReason("");
              }}
              title={
                cashRegisterError
                  ? "Error al consultar la caja"
                  : currentCashRegister
                    ? "Caja abierta"
                    : "Caja cerrada"
              }
              className={cn(
                "inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold transition-colors",
                cashRegisterError
                  ? "border-rose-200 bg-rose-500/10 text-rose-700 hover:bg-rose-500/20"
                  : currentCashRegister
                    ? "border-emerald-200 bg-emerald-500/10 text-emerald-700 hover:bg-emerald-500/20"
                    : "border-amber-200 bg-amber-500/10 text-amber-700 hover:bg-amber-500/20"
              )}
            >
              {cashRegisterError ? (
                <AlertTriangle className="h-3.5 w-3.5" />
              ) : currentCashRegister ? (
                <Unlock className="h-3.5 w-3.5" />
              ) : (
                <Lock className="h-3.5 w-3.5" />
              )}
              <span className="hidden sm:inline">
                {cashRegisterError
                  ? "Error caja"
                  : currentCashRegister
                    ? "Caja abierta"
                    : "Caja cerrada"}
              </span>
            </button>
          )}

          {/* Perfil: mismo panel que /profile, con cierre de sesión (también para cajero) */}
          <PosProfileButton />
        </div>

      </header>

      {/* Banner: error al consultar la caja (distinto de "sin caja abierta") */}
      {cashRegisterError && !isWaiter && (
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-rose-200 bg-rose-500/10 px-3 py-2 sm:px-4">
          <p className="flex min-w-0 items-center gap-2 text-xs text-rose-700">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">
              No se pudo consultar el estado de la caja. Revisa tu conexión.
            </span>
          </p>
          <button
            type="button"
            onClick={() => refetchCashRegister()}
            className="inline-flex shrink-0 items-center gap-1 rounded-md border border-rose-300 bg-background px-2 py-1 text-[11px] font-medium text-rose-700 transition-colors hover:bg-rose-50"
          >
            <RefreshCcw className="h-3 w-3" />
            Reintentar
          </button>
        </div>
      )}

      {/* Selector inicial de modo Venta / Orden */}
      {showModeSelector && !queryOrderType && !isEditingOrder && !isWaiter && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowModeSelector(false);
          }}
        >
          <div className="flex h-[92dvh] w-full flex-col overflow-hidden rounded-t-2xl border-x border-t border-border bg-background p-6 shadow-xl sm:h-auto sm:max-h-[90dvh] sm:max-w-md sm:rounded-2xl sm:border">
            <div className="mb-5 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-primary/10">
                <Receipt className="h-6 w-6 text-primary" />
              </div>
              <h2 className="mt-3 text-lg font-semibold">¿Qué quieres registrar?</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Elige el tipo de operación para comenzar.
              </p>
            </div>

            <div className="grid gap-3">
              <button
                type="button"
                disabled={!effectiveConfig.sales}
                onClick={() => {
                  selectPosMode("SALE", rememberPosMode);
                  setShowModeSelector(false);
                }}
                className={cn(
                  "flex items-center gap-4 rounded-xl border border-border bg-background p-4 text-left transition-colors",
                  effectiveConfig.sales
                    ? "hover:border-primary/40 hover:bg-primary/5"
                    : "opacity-60 cursor-not-allowed",
                )}
              >
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10">
                  <Receipt className="h-5 w-5 text-primary" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold">Venta</p>
                  <p className="text-xs text-muted-foreground">
                    {effectiveConfig.sales
                      ? "Venta inmediata al contado. El cliente paga ahora y se entrega el producto."
                      : "Las ventas están deshabilitadas para esta estación."}
                  </p>
                </div>
                <ArrowRight className="ml-auto h-4 w-4 shrink-0 text-muted-foreground" />
              </button>

              <button
                type="button"
                onClick={() => {
                  selectPosMode("ORDER", rememberPosMode);
                  setShowModeSelector(false);
                }}
                className="flex items-center gap-4 rounded-xl border border-border bg-background p-4 text-left transition-colors hover:border-primary/40 hover:bg-primary/5"
              >
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10">
                  <ClipboardList className="h-5 w-5 text-primary" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold">Orden</p>
                  <p className="text-xs text-muted-foreground">
                    Orden sin cobrar. Requiere cliente y permite pagos parciales o cuotas.
                  </p>
                </div>
                <ArrowRight className="ml-auto h-4 w-4 shrink-0 text-muted-foreground" />
              </button>
            </div>

            <label className="mt-5 flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
              <input
                type="checkbox"
                checked={rememberPosMode}
                onChange={(e) => setRememberPosMode(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-border text-primary focus:ring-primary"
              />
              Recordar selección y no volver a preguntar
            </label>
          </div>
        </div>
      )}

      {/* Área de trabajo */}
      <div className="flex min-h-0 flex-1">
        {/* Catálogo */}
        <section className="min-w-0 flex-1 overflow-hidden border-r border-border/60 bg-background">
        {isWaiter && !selectedTable && !isEditingOrder ? (
          <WaiterTablesView
            tables={myTables}
            onSelect={(table) => setSelectedTable(table)}
          />

        ) : (
        <div className="flex h-full">
          <aside className="hidden h-full w-[180px] shrink-0 flex-col border-r border-border/60 bg-muted/20 p-3 xl:flex">
            <div className="relative mb-3">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                id="pos-catalog-search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={handleCatalogSearchKeyDown}
                onFocus={(e) => e.currentTarget.select()}
                placeholder="Buscar producto…"
                className="h-11 w-full rounded-lg border-border/60 bg-background pl-8 text-sm"
                aria-label="Buscar producto"
              />
            </div>

            {showTables && !isWaiter && (
              <div className="mb-3 flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Mesa de la cuenta</p>
                  <span className="text-[10px] text-muted-foreground">{selectedTable ? `Mesa ${selectedTable.number}` : "Sin mesa"}</span>
                </div>
                <CashierTableTiles
                  tables={myTables}
                  selectedId={selectedTable?.id ?? null}
                  onSelect={setSelectedTable}
                  variant="pos"
                  maxHeightClass="max-h-56"
                />
              </div>
            )}

            <div className="min-h-0 flex-1 overflow-y-auto">
              <p className="mb-2 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                Categorías
              </p>
              <div className="flex flex-col gap-1">
                <motion.button
                  whileHover={{ scale: 1.03 }}
                  whileTap={{ scale: 0.97 }}
                  onClick={() => setActiveCategory(null)}
                  className={cn(
                    "flex min-h-11 items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-sm font-medium transition-colors",
                    activeCategory === null
                      ? "bg-primary text-primary-foreground"
                      : "bg-transparent text-foreground hover:bg-muted",
                  )}
                >
                  <span>Todos</span>
                  <span className="shrink-0 text-xs opacity-80">{baseFiltered.length}</span>
                </motion.button>
                {categoriesLoading
                  ? [0, 1, 2, 3, 4].map((i) => (
                      <Skeleton key={i} className="h-8 w-full rounded-lg" />
                    ))
                  : categories?.map((cat) => (
                      <motion.button
                        key={cat.id}
                        whileHover={{ scale: 1.03 }}
                        whileTap={{ scale: 0.97 }}
                        onClick={() => setActiveCategory(activeCategory === cat.id ? null : cat.id)}
                        className={cn(
                          "flex min-h-11 items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-sm font-medium transition-colors",
                          activeCategory === cat.id
                            ? "bg-primary text-primary-foreground"
                            : "bg-transparent text-foreground hover:bg-muted",
                        )}
                      >
                        <span className="line-clamp-2 break-words leading-tight">{cat.name}</span>
                        <span className="shrink-0 text-xs opacity-80">{categoryCounts.get(cat.id) ?? 0}</span>
                      </motion.button>
                    ))}
                {combos && combos.length > 0 && (
                  <motion.button
                    whileHover={{ scale: 1.03 }}
                    whileTap={{ scale: 0.97 }}
                    onClick={() => setActiveCategory(activeCategory === "combos" ? null : "combos")}
                    className={cn(
                      "flex min-h-11 items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-sm font-medium transition-colors",
                      activeCategory === "combos"
                        ? "bg-primary text-primary-foreground"
                        : "bg-transparent text-foreground hover:bg-muted",
                    )}
                  >
                    <span className="truncate">Combos</span>
                    <span className="shrink-0 text-xs opacity-80">{filteredCombos.length}</span>
                  </motion.button>
                )}
              </div>
            </div>
          </aside>

          <div className="flex h-full min-w-0 flex-1 flex-col">
            <div className="flex shrink-0 flex-col gap-2 border-b border-border/60 bg-muted/20 p-2 sm:px-3 xl:hidden">
              {isWaiter && selectedTable && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={goToWaiterTablesView}
                    className="inline-flex h-7 items-center gap-1 rounded-md border border-border/60 bg-background px-2 text-[11px] font-medium text-foreground transition-colors hover:bg-muted"
                  >
                    ← Volver a mesas
                  </button>
                  <span className="text-[11px] font-medium text-primary">
                    Mesa {selectedTable.number} {selectedTable.area ? `· ${selectedTable.area}` : ""}
                    {existingOrder && (
                      <span className="ml-1.5 text-emerald-700">
                        · {formatCLP(existingOrder.total_amount ?? 0)}
                      </span>
                    )}
                  </span>
                </div>
              )}
              <div className="flex flex-col gap-1.5">
                {showTables && !isWaiter && (
                  <>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setShowMobileTablePicker(true)}
                        aria-haspopup="dialog"
                        aria-expanded={showMobileTablePicker}
                        className="inline-flex h-10 min-w-0 flex-1 items-center gap-2 rounded-lg border border-border/60 bg-background px-3 text-xs font-semibold text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <Table className="h-4 w-4 shrink-0 text-primary" />
                        <span className="truncate">{selectedTable ? `Mesa ${selectedTable.number}${selectedTable.area ? ` · ${selectedTable.area}` : ""}` : "Sin mesa · elegir mesa"}</span>
                        <span className="ml-auto shrink-0 text-muted-foreground">Cambiar</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowTableMap(true)}
                        className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-lg border border-border/60 bg-background px-3 text-xs font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <Table className="h-3.5 w-3.5" />Mapa
                      </button>
                    </div>
                  </>
                )}

                <div className="-mx-2 flex items-center gap-2 overflow-x-auto px-2 pb-1 [scrollbar-width:none] sm:-mx-3 sm:px-3">
                  <motion.button
                    whileHover={{ scale: 1.05 }}
                    whileTap={{ scale: 0.95 }}
                    onClick={() => setActiveCategory(null)}
                    className={cn(
                      "inline-flex h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-4 text-sm font-medium transition-colors",
                      activeCategory === null
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border/60 bg-background text-foreground hover:bg-muted",
                    )}
                  >
                    Todos <span className="text-xs opacity-70">{baseFiltered.length}</span>
                  </motion.button>
                  {categoriesLoading
                    ? [0, 1, 2, 3, 4].map((i) => (
                        <Skeleton key={i} className="h-11 w-24 shrink-0 rounded-full" />
                      ))
                    : categories?.map((cat) => (
                        <motion.button
                          key={cat.id}
                          whileHover={{ scale: 1.05 }}
                          whileTap={{ scale: 0.95 }}
                          onClick={() => setActiveCategory(activeCategory === cat.id ? null : cat.id)}
                          className={cn(
                            "inline-flex h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-4 text-sm font-medium transition-colors",
                            activeCategory === cat.id
                              ? "border-primary bg-primary text-primary-foreground"
                              : "border-border/60 bg-background text-foreground hover:bg-muted",
                          )}
                        >
                          {cat.name} <span className="text-xs opacity-70">{categoryCounts.get(cat.id) ?? 0}</span>
                        </motion.button>
                      ))}
                  {combos && combos.length > 0 && (
                    <motion.button
                      type="button"
                      whileHover={{ scale: 1.05 }}
                      whileTap={{ scale: 0.95 }}
                      onClick={() => setActiveCategory(activeCategory === "combos" ? null : "combos")}
                      className={cn(
                        "inline-flex h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-4 text-sm font-medium transition-colors",
                        activeCategory === "combos"
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border/60 bg-background text-foreground hover:bg-muted",
                      )}
                    >
                      Combos <span className="text-xs opacity-70">{filteredCombos.length}</span>
                    </motion.button>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2 border-t border-border/40 pt-1.5">
                  <div className="relative min-w-0 flex-1">
                    <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      id="pos-catalog-search-mobile"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      onKeyDown={handleCatalogSearchKeyDown}
                      onFocus={(e) => e.currentTarget.select()}
                      placeholder="Buscar producto…"
                      className="h-11 w-full rounded-lg border-border/60 bg-background pl-8 text-base"
                      aria-label="Buscar producto"
                    />
                  </div>
                </div>
              </div>
            </div>

            {isWaiter && selectedTable && (
              <div className="hidden shrink-0 items-center gap-2 border-b border-border/60 bg-muted/20 px-3 py-2 xl:flex">
                <button
                  type="button"
                  onClick={goToWaiterTablesView}
                  className="inline-flex h-7 items-center gap-1 rounded-md border border-border/60 bg-background px-2 text-[11px] font-medium text-foreground transition-colors hover:bg-muted"
                >
                  ← Volver a mesas
                </button>
                <span className="text-[11px] font-medium text-primary">
                  Mesa {selectedTable.number} {selectedTable.area ? `· ${selectedTable.area}` : ""}
                  {existingOrder && (
                    <span className="ml-1.5 text-emerald-700">
                      · {formatCLP(existingOrder.total_amount ?? 0)}
                    </span>
                  )}
                </span>
              </div>
            )}

            {/* Productos */}
            <div className="min-h-0 flex-1 overflow-y-auto p-2 pb-6 sm:p-3">
              {!effectiveConfig.sales && (
                <div className="mb-2 flex items-center gap-2 rounded-lg border border-amber-200/60 bg-amber-500/10 p-2.5 text-xs text-amber-700">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  <span className="font-medium">Las ventas están deshabilitadas para esta estación.</span>
                </div>
              )}
              {productsError ? (
                <div className="grid h-full place-items-center rounded-xl border border-dashed border-border">
                  <p className="text-sm text-muted-foreground">
                    No se pudo cargar el catálogo. Revisa la conexión con Yggdra.
                  </p>
                </div>
              ) : productsLoading || assignedMenuLoading ? (
                <div className="h-full w-full">
                  <ProductCardSkeletonGrid count={30} />
                </div>
              ) : activeCategory === "combos" ? (
                filteredCombos.length === 0 ? (
                  <div className="grid h-full place-items-center rounded-xl border border-dashed border-border">
                    <p className="text-sm text-muted-foreground">No hay combos que coincidan.</p>
                  </div>
                ) : (
                  <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,136px),1fr))] gap-2 sm:gap-3">
                    {filteredCombos.map((combo) => (
                      <motion.div
                        key={combo.id}
                        role="button"
                        tabIndex={0}
                        onClick={() => handleAddCombo(combo)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            handleAddCombo(combo);
                          }
                        }}
                        whileTap={{ scale: 0.97 }}
                        transition={{ type: "spring", stiffness: 500, damping: 20 }}
                        className="group flex cursor-pointer flex-col overflow-hidden rounded-2xl border border-primary/30 bg-primary/5 p-2 shadow-sm transition-all hover:-translate-y-0.5 hover:border-primary/40 hover:bg-primary/10 hover:shadow-md"
                      >
                        {combo.image ? (
                          <div className="relative aspect-[4/3] w-full overflow-hidden rounded-lg bg-muted">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={combo.image}
                              alt={combo.name}
                              loading="lazy"
                              className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                            />
                          </div>
                        ) : (
                          <div className="flex aspect-[4/3] flex-col justify-center gap-1 overflow-hidden rounded-lg bg-gradient-to-br from-primary/15 to-primary/5 p-2">
                            <p className="text-[10px] font-medium text-primary/80">Incluye:</p>
                            <ul className="flex flex-col gap-0.5">
                              {(combo.items ?? []).slice(0, 4).map((item) => (
                                <li
                                  key={item.id}
                                  className="truncate text-[10px] text-primary/90"
                                  title={`${item.quantity ?? 1}x ${item.product_name}`}
                                >
                                  {item.quantity ?? 1}x {item.product_name}
                                </li>
                              ))}
                              {(combo.items?.length ?? 0) > 4 && (
                                <li className="text-[10px] text-primary/70">
                                  +{(combo.items!.length - 4)} más
                                </li>
                              )}
                            </ul>
                          </div>
                        )}
                        <div className="mt-2 flex flex-1 flex-col justify-between gap-2">
                          <div className="flex flex-col gap-1">
                            <p className="line-clamp-2 text-[13px] font-semibold leading-tight text-primary sm:text-sm">
                              {combo.name}
                            </p>
                            <span className="inline-flex w-fit items-center gap-0.5 rounded-md bg-primary/10 px-1.5 py-0.5 text-[10px] font-medium text-primary">
                              <Boxes className="h-2.5 w-2.5" />
                              Combo
                            </span>
                          </div>
                          <p className="self-start text-sm font-bold tabular-nums text-foreground sm:text-base">
                            {formatCLP(combo.combo_price ?? 0)}
                          </p>
                        </div>
                      </motion.div>
                    ))}
                  </div>
                )
              ) : filtered.length === 0 ? (
                <div className="grid h-full place-items-center rounded-xl border border-dashed border-border">
                  <p className="text-sm text-muted-foreground">No hay productos que coincidan.</p>
                </div>
              ) : (
                <>
                <div className="mb-2 flex items-center justify-between gap-2">
                  <p className="text-xs text-muted-foreground tabular-nums">
                    {filtered.length} {filtered.length === 1 ? "producto" : "productos"}
                  </p>
                  <div
                    role="radiogroup"
                    aria-label="Vista del catálogo"
                    className="inline-flex shrink-0 items-center rounded-lg border border-border/60 bg-background p-0.5"
                  >
                    {CATALOG_VIEWS.map(({ view, label, Icon }) => (
                      <button
                        key={view}
                        type="button"
                        role="radio"
                        aria-checked={catalogView === view}
                        onClick={() => chooseCatalogView(view)}
                        title={label}
                        className={cn(
                          "inline-flex h-9 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                          catalogView === view
                            ? "bg-primary/10 text-primary"
                            : "text-muted-foreground hover:bg-muted hover:text-foreground",
                        )}
                      >
                        <Icon className="h-4 w-4" />
                        <span className="hidden sm:inline">{label}</span>
                      </button>
                    ))}
                  </div>
                </div>
                <div
                  className={cn(
                    "grid",
                    catalogView === "photo" && "grid-cols-[repeat(auto-fill,minmax(min(100%,136px),1fr))] gap-2 sm:gap-3",
                    catalogView === "compact" && "grid-cols-[repeat(auto-fill,minmax(min(100%,150px),1fr))] gap-2",
                    catalogView === "row" && "grid-cols-[repeat(auto-fill,minmax(min(100%,300px),1fr))] gap-1.5",
                  )}
                >
                  {filtered.map((product) => (
                    <ProductCard
                      key={product.id}
                      variant={catalogView}
                      inCart={inCartByProduct.get(product.id) ?? 0}
                      product={product}
                      recipe={recipesByProductId.get(product.id)}
                      ingredients={ingredientsByRecipeId.get(
                        recipesByProductId.get(product.id)?.id ?? "",
                      )}
                      onClick={handleAddProduct}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          handleAddProduct(product);
                        }
                      }}
                    />
                  ))}
                </div>
                </>
              )}
            </div>
          </div>
        </div>
        )}
      </section>

        {/* Carrito desktop */}
        <aside className="hidden h-full w-[320px] min-w-0 shrink-0 overflow-hidden bg-background sm:block xl:w-[380px] 2xl:w-[400px]">
          {isWaiter && !selectedTable && !isEditingOrder ? (
            <div className="grid h-full place-items-center rounded-2xl border border-dashed border-border p-6 text-center">
              <div className="flex flex-col items-center gap-3">
                <div className="flex h-12 w-12 items-center justify-center rounded-full bg-muted">
                  <Table className="h-5 w-5 text-muted-foreground" />
                </div>
                <p className="text-sm font-medium">Selecciona una mesa</p>
                <p className="text-xs text-muted-foreground">
                  Elige la mesa del restaurante para comenzar el pedido.
                </p>
              </div>
            </div>
          ) : (
            <CartPanel
              stationId={activeStationId}
              selectedTable={selectedTable}
              existingOrderId={effectiveOrderId}
              existingOrder={existingOrder}
              defaultOrderType={queryOrderType ?? undefined}
              onOrderRegistered={(orderType) => {
                if (isWaiter) goToWaiterTablesView();
                else {
                  clearCart();
                  startNewOrder(orderType ?? "SALE");
                }
                queryClient.invalidateQueries({ queryKey: ["cash-register"] });
                queryClient.invalidateQueries({ queryKey: ["orders", "open-accounts", "pos-terminal"] });
                queryClient.invalidateQueries({ queryKey: ["orders", "pending-deliveries", "pos-terminal"] });
              }}
              onPostSaleOrder={handlePostSaleOrder}
              isWaiter={isWaiter}
            />
          )}
        </aside>
      </div>

      <Modal
        open={cartOpen}
        onClose={() => setCartOpen(false)}
        ariaLabel="Cuenta"
        hideCloseButton
        size="full"
        containerClassName="z-50 items-end justify-end sm:hidden"
        className="h-[92dvh] max-h-[92dvh] w-full max-w-full rounded-t-3xl border-0 pb-[env(safe-area-inset-bottom)]"
      >
        <div className="flex shrink-0 justify-center py-2.5">
          <div className="h-1.5 w-12 rounded-full bg-muted-foreground/30" />
        </div>
        <CartPanel
          stationId={activeStationId}
          selectedTable={selectedTable}
          existingOrderId={effectiveOrderId}
          existingOrder={existingOrder}
          defaultOrderType={queryOrderType ?? undefined}
          onOrderRegistered={(orderType) => {
            if (isWaiter) goToWaiterTablesView();
            else {
              clearCart();
              startNewOrder(orderType ?? "SALE");
            }
            setCartOpen(false);
            queryClient.invalidateQueries({ queryKey: ["cash-register"] });
            queryClient.invalidateQueries({ queryKey: ["orders", "open-accounts", "pos-terminal"] });
            queryClient.invalidateQueries({ queryKey: ["orders", "pending-deliveries", "pos-terminal"] });
          }}
          onPostSaleOrder={handlePostSaleOrder}
          onClose={() => {
            if (isEditingOrder) {
              clearCart();
              startNewOrder("SALE");
            }
            setCartOpen(false);
          }}
          isWaiter={isWaiter}
        />
      </Modal>

      {/* Bottom bar móvil: acciones del header de web (Inventario/Ajustes) + cobros.
          La Caja queda solo arriba (estado en el header) para no repetirla. */}
      {!cartOpen && !(isWaiter && !selectedTable && !isEditingOrder) && (
        <div className="flex shrink-0 flex-col gap-1.5 border-t border-border/60 bg-background px-2 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] shadow-[0_-4px_12px_rgba(0,0,0,0.04)] sm:hidden">
          {/* Cobrar: siempre a la vista y al alcance del pulgar */}
          <button
            type="button"
            onClick={() => setCartOpen(true)}
            data-testid="pos-mobile-checkout"
            aria-label={
              displayItemCount > 0
                ? `${mobileCheckoutVerb} ${formatCLP(displayCartTotal)}, ${displayItemCount} ${displayItemCount === 1 ? "ítem" : "ítems"}`
                : "Ver cuenta"
            }
            className={cn(
              "flex min-h-14 w-full items-center justify-between gap-3 rounded-xl px-4 text-left font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
              displayItemCount > 0
                ? "bg-primary text-primary-foreground hover:bg-primary/90"
                : "border border-border/60 bg-muted/40 text-muted-foreground",
            )}
          >
            <span className="flex min-w-0 items-center gap-2">
              <ShoppingBag className="h-5 w-5 shrink-0" />
              <span className="truncate text-base">
                {displayItemCount > 0 ? `${mobileCheckoutVerb} ${formatCLP(displayCartTotal)}` : "Cuenta vacía"}
              </span>
            </span>
            <span className="shrink-0 text-sm font-medium opacity-90">
              {displayItemCount > 0
                ? `${displayItemCount} ${displayItemCount === 1 ? "ítem" : "ítems"}`
                : "Ver cuenta"}
            </span>
          </button>
          <div className="flex items-center gap-1.5 empty:hidden">
          {/* Inventario: solo si está activo en la config de la estación */}
          {inventoryEnabled && effectiveConfig.inventory_movements && !isWaiter && (
            <button
              type="button"
              onClick={() => setInventoryOpen(true)}
              title="Inventario"
              className="flex min-h-11 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-lg py-1 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <Package className="h-[18px] w-[18px] shrink-0" />
              <span className="truncate px-0.5">Inventario</span>
            </button>
          )}

          {/* Ajustes de la estación (solo owner/admin) */}
          {canConfigurePos && !isWaiter && activeStationId && (
            <button
              type="button"
              onClick={() => setConfigOpen(true)}
              title="Ajustes de la estación"
              className="flex min-h-11 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-lg py-1 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <Settings2 className="h-[18px] w-[18px] shrink-0" />
              <span className="truncate px-0.5">Ajustes</span>
            </button>
          )}

          {!isWaiter && (
            <PosQuickActions
              stationId={activeStationId}
              layout="bottom"
              onContinueOrder={handleEditOrder}
              onCancelOrder={handleCancelOrder}
              showAccounts={effectiveConfig.order_history}
              showCollect={effectiveConfig.customer_search}
              showSupplierPayments={effectiveConfig.purchase_order_payments}
            />
          )}
          </div>
        </div>
      )}

      {modifierProduct && (
        <ModifierModal
          productName={modifierProduct.name}
          groups={modifierGroups}
          onConfirm={handleConfirmModifiers}
          onCancel={() => {
            setModifierProduct(null);
            setModifierGroups([]);
          }}
        />
      )}

      {showMobileTablePicker && showTables && !isWaiter && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4 md:hidden"
          role="dialog"
          aria-modal="true"
          aria-labelledby="mobile-table-picker-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowMobileTablePicker(false);
          }}
        >
          <div className="flex max-h-[85dvh] w-full flex-col gap-4 overflow-hidden rounded-t-2xl border-x border-t border-border bg-background p-4 shadow-xl sm:max-w-md sm:rounded-2xl sm:border">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 id="mobile-table-picker-title" className="text-base font-semibold">Seleccionar mesa</h2>
                <p className="mt-1 text-xs text-muted-foreground">Elige una mesa libre o reservada, o continúa sin mesa.</p>
              </div>
              <button
                type="button"
                onClick={() => setShowMobileTablePicker(false)}
                aria-label="Cerrar selector de mesas"
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <CashierTableTiles
              tables={myTables}
              selectedId={selectedTable?.id ?? null}
              variant="pos"
              maxHeightClass="max-h-[55dvh]"
              onSelect={(table) => {
                setSelectedTable(table);
                setShowMobileTablePicker(false);
              }}
            />
            <button
              type="button"
              onClick={() => {
                setShowMobileTablePicker(false);
                setShowTableMap(true);
              }}
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-border bg-background px-4 text-sm font-semibold text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Table className="h-4 w-4" /> Abrir mapa de mesas
            </button>
          </div>
        </div>
      )}

      {showTableMap && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowTableMap(false);
          }}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.98 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.98 }}
            transition={{ duration: 0.15 }}
            className="flex max-h-[90vh] w-full max-w-5xl flex-col rounded-2xl border border-border/60 bg-background p-4 shadow-xl"
          >
            <div className="mb-3 flex items-center justify-between">
              <div>
                <h2 className="text-base font-semibold">
                  {isWaiter ? "Selecciona una de tus mesas" : "Selecciona una mesa"}
                </h2>
                <p className="text-xs text-muted-foreground">
                  Toca una mesa libre para asignarla a la cuenta.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowTableMap(false)}
                aria-label="Cerrar"
                className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-hidden">
              <TablesCanvas
                tables={myTables}
                mode="select"
                selectedTableId={selectedTable?.id ?? null}
                onSelect={(table) => {
                  setSelectedTable(table);
                  setShowTableMap(false);
                }}
              />
            </div>
          </motion.div>
        </div>
      )}

      {effectiveConfig.order_history && showOpenAccounts && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/40" role="dialog" aria-modal="true">
          <motion.div
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={{ duration: 0.2 }}
            className="flex h-full w-full max-w-md flex-col bg-background shadow-xl"
          >
            <div className="flex shrink-0 items-center justify-between border-b border-border px-4 py-3">
              <div>
                <h2 className="text-base font-semibold">Cuentas abiertas</h2>
                <p className="text-xs text-muted-foreground">
                  {visibleOpenAccounts.length} pedido{visibleOpenAccounts.length === 1 ? "" : "s"} sin pagar
                  {visibleOpenAccounts.length > 0 && (
                    <span className="ml-1">
                      · {formatCLP(visibleOpenAccounts.reduce((sum, o) => sum + (o.total_amount ?? 0), 0))}
                    </span>
                  )}
                </p>
              </div>
              <div className="flex items-center gap-1">
                {!isWaiter && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowOpenAccounts(false);
                      openNewAccount();
                    }}
                    className="inline-flex items-center gap-1 rounded-md bg-primary px-2.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-primary/90"
                  >
                    <ClipboardList className="h-3.5 w-3.5" />
                    Abrir cuenta
                  </button>
                )}
                <button
                  onClick={() => queryClient.invalidateQueries({ queryKey: ["orders", "open-accounts", "pos-terminal"] })}
                  aria-label="Actualizar"
                  className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                >
                  <RefreshCcw className="h-4 w-4" />
                </button>
                <button
                  onClick={() => setShowOpenAccounts(false)}
                  aria-label="Cerrar"
                  className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>
            <div className="flex shrink-0 flex-col gap-2 border-b border-border p-3">
              {effectiveConfig.customer_search && (
                <div className="relative">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    value={openAccountsQuery}
                    onChange={(e) => setOpenAccountsQuery(e.target.value)}
                    placeholder="Buscar por cliente, n° orden o mesa…"
                    className="h-9 pl-8 text-xs"
                  />
                </div>
              )}
            </div>
            <div className="flex-1 overflow-y-auto p-4">
              {loadingOpenAccounts ? (
                <div className="flex flex-col gap-2">
                  {[0, 1, 2].map((i) => (
                    <div
                      key={i}
                      className="flex flex-col gap-2 rounded-xl border border-border bg-background p-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex flex-col gap-1.5">
                          <Skeleton className="h-4 w-24" />
                          <Skeleton className="h-3 w-32" />
                        </div>
                        <Skeleton className="h-4 w-16" />
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <Skeleton className="h-3 w-28" />
                        <Skeleton className="h-7 w-24" />
                      </div>
                    </div>
                  ))}
                </div>
              ) : visibleOpenAccounts.length === 0 ? (
                <div className="flex flex-col items-center gap-3 py-12 text-center">
                  <ClipboardList className="h-8 w-8 text-muted-foreground" />
                  <p className="text-sm text-muted-foreground">
                    {isWaiter ? "No tienes cuentas abiertas en tus mesas." : "No hay cuentas abiertas."}
                  </p>
                </div>
              ) : (
                <div className="flex flex-col gap-2">
                  {(visibleOpenAccounts as Order[]).map((order) => {
                    const orderProducts = (order.products ?? []).filter(
                      (p) => p.is_active !== false,
                    );
                    const showTableChip =
                      !!order.table &&
                      !(
                        selectedTable &&
                        String(selectedTable.id) === String(order.table)
                      );
                    const itemsLabel = orderProducts
                      .slice(0, 4)
                      .map((p) => `${p.quantity ?? 1}× ${p.product_name}`)
                      .join(" · ");
                    const moreCount = Math.max(0, orderProducts.length - 4);
                    return (
                    <div
                      key={order.id}
                      className="group flex flex-col gap-2 rounded-xl border border-border bg-background p-3 transition-colors hover:border-primary/30 hover:bg-background"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-sm font-medium">
                            {order.order_number ?? order.id.slice(0, 8)}
                          </p>
                          <p className="truncate text-xs text-muted-foreground">
                            {order.client?.name ?? "Sin cliente"}
                            {showTableChip ? (
                              <span className="ml-1 rounded bg-primary/10 px-1 py-0.5 text-[10px] font-medium text-primary">
                                Mesa {tables.find((t) => t.id === order.table)?.number ?? order.table}
                              </span>
                            ) : null}
                          </p>
                          {itemsLabel ? (
                            <p className="mt-1 line-clamp-2 text-xs leading-snug text-foreground/80">
                              {itemsLabel}
                              {moreCount > 0 ? ` · +${moreCount}` : ""}
                            </p>
                          ) : null}
                        </div>
                        <span className="shrink-0 text-sm font-semibold tabular-nums">
                          {formatCLP(order.total_amount ?? "0")}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs text-muted-foreground">
                          {new Date(order.date).toLocaleString()}
                        </p>
                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={() => handleEditOrder(order)}
                            className="inline-flex w-full items-center justify-center gap-1 rounded-md border border-border bg-background px-2.5 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-muted"
                          >
                            <Eye className="h-3 w-3" />
                            Ver
                          </button>
                          <button
                            type="button"
                            disabled={isDownloadingTicket}
                            onClick={() => handleDownloadTicket(order)}
                            className="inline-flex w-full items-center justify-center gap-1 rounded-md border border-border bg-background px-2.5 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-muted disabled:opacity-50"
                          >
                            <Receipt className="h-3 w-3" />
                            Comprobante
                          </button>
                          {!isWaiter && (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setCancelingOrder(order);
                                  setShowOpenAccounts(false);
                                }}
                                className="inline-flex w-full items-center justify-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-medium text-rose-700 transition-colors hover:bg-rose-100"
                              >
                                <Trash2 className="h-3 w-3" />
                                Anular
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setCollectingOrder(order);
                                  setShowOpenAccounts(false);
                                }}
                                className="inline-flex w-full items-center justify-center gap-1 rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-primary/90"
                              >
                                Cobrar
                                <ArrowRight className="h-3 w-3" />
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                    );
                  })}
                </div>
              )}
            </div>
          </motion.div>
        </div>
      )}

      {/* Modal para abrir cuenta con cliente en el POS */}
      {showAccountClientModal && (
        <div
          className="fixed inset-0 z-[60] flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowAccountClientModal(false);
          }}
        >
          <motion.div
            initial={{ opacity: 0, y: "100%" }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: "100%" }}
            transition={{ duration: 0.2 }}
            className="flex h-[92dvh] w-full flex-col overflow-hidden rounded-t-xl border-x border-t border-border bg-background p-5 shadow-xl sm:h-auto sm:max-h-[90vh] sm:max-w-md sm:rounded-xl sm:border"
          >
            <div className="mb-4 flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold">Abrir cuenta</h2>
                <p className="text-xs text-muted-foreground">
                  Selecciona o crea un cliente para abrir una cuenta nueva.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowAccountClientModal(false);
                  setAccountClientQuery("");
                  setAccountDebouncedQuery("");
                  setAccountSelectedClient(null);
                  setAccountCreateName("");
                  setAccountShowResults(false);
                }}
                className="text-muted-foreground hover:text-foreground"
                aria-label="Cerrar"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex flex-col gap-4">
              <div className="flex flex-col gap-1.5">
                <label htmlFor="pos-account-client" className="text-xs font-medium text-muted-foreground">
                  Cliente <span className="text-danger">*</span>
                </label>
                <div className="relative" ref={accountClientSearchRef}>
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                  {effectiveConfig.customer_search ? (
                    <>
                      <Input
                        id="pos-account-client"
                        value={accountClientQuery}
                        onChange={(e) => {
                          setAccountClientQuery(e.target.value);
                          setAccountSelectedClient(null);
                          setAccountShowResults(true);
                        }}
                        onFocus={() => setAccountShowResults(true)}
                        placeholder="Buscar cliente..."
                        className="h-10 pl-8 text-sm"
                      />
                      {accountShowResults && !accountSelectedClient && (
                        <div className="absolute z-10 mt-1 max-h-40 w-full overflow-auto rounded-lg border border-border bg-background shadow-md">
                          {searchingAccountCustomers ? (
                            <p className="p-2 text-xs text-muted-foreground">Buscando…</p>
                          ) : accountClientResults.length === 0 ? (
                            <p className="p-2 text-xs text-muted-foreground">Sin resultados</p>
                          ) : (
                            accountClientResults.map((client) => (
                            <button
                              key={client.id}
                              type="button"
                              onClick={() => {
                                setAccountSelectedClient(client);
                                setAccountClientQuery(client.name ?? "");
                                setAccountShowResults(false);
                              }}
                              className="w-full px-3 py-2 text-left text-sm hover:bg-muted"
                            >
                              {client.name}
                              {client.email && <span className="ml-2 text-xs text-muted-foreground">{client.email}</span>}
                            </button>
                            ))
                          )}
                        </div>
                      )}
                    </>
                  ) : (
                    <Input
                      id="pos-account-client"
                      value={accountSelectedClient?.name ?? ""}
                      disabled
                      placeholder="Búsqueda de clientes desactivada"
                      className="h-10 pl-8 text-sm"
                    />
                  )}
                </div>
                {!accountCreateName && !accountSelectedClient ? (
                  <button
                    type="button"
                    onClick={() => {
                      setAccountCreateName(accountClientQuery);
                      setAccountShowResults(false);
                    }}
                    className="self-start text-xs text-primary hover:underline"
                  >
                    + Crear cliente rápido
                  </button>
                ) : accountCreateName ? (
                  <div className="flex items-center gap-2">
                    <Input
                      value={accountCreateName}
                      onChange={(e) => setAccountCreateName(e.target.value)}
                      placeholder="Nombre del nuevo cliente"
                      className="h-9 flex-1 text-sm"
                    />
                    <button
                      type="button"
                      onClick={() => setAccountCreateName("")}
                      className="text-xs text-muted-foreground hover:text-foreground"
                    >
                      Cancelar
                    </button>
                  </div>
                ) : null}
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setShowAccountClientModal(false);
                    setAccountClientQuery("");
                    setAccountDebouncedQuery("");
                    setAccountSelectedClient(null);
                    setAccountCreateName("");
                    setAccountShowResults(false);
                  }}
                >
                  Cancelar
                </Button>
                <Button
                  type="button"
                  size="sm"
                  onClick={handleCreateAccountFromPos}
                  disabled={accountCreating || (!accountSelectedClient && !accountCreateName.trim())}
                  isLoading={accountCreating}
                >
                  Abrir cuenta
                </Button>
              </div>
            </div>
          </motion.div>
        </div>
      )}

      {(effectiveConfig.delivery || effectiveConfig.pickup) && showPendingDeliveries && (
        <div className="fixed inset-0 z-[60] flex justify-end bg-black/40" role="dialog" aria-modal="true">
          <motion.div
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={{ duration: 0.2 }}
            className="flex h-full w-full max-w-md flex-col bg-background shadow-xl"
          >
            <div className="flex shrink-0 items-center justify-between border-b border-border px-4 py-3">
              <div>
                <h2 className="text-base font-semibold">Cuentas y órdenes pendientes</h2>
                <p className="text-xs text-muted-foreground">
                  {filteredPendingDeliveries.length} pendiente{filteredPendingDeliveries.length === 1 ? "" : "s"}
                  {filteredPendingDeliveries.length !== pendingDeliveriesBase.length && (
                    <span className="ml-1 text-muted-foreground/70">
                      ({pendingDeliveriesBase.length} total)
                    </span>
                  )}
                </p>
              </div>
              <div className="flex items-center gap-1">
                <button
                  onClick={() => queryClient.invalidateQueries({ queryKey: ["orders", "pending-deliveries", "pos-terminal"] })}
                  aria-label="Actualizar"
                  className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                >
                  <RefreshCcw className="h-4 w-4" />
                </button>
                <button
                  onClick={() => setShowPendingDeliveries(false)}
                  aria-label="Cerrar"
                  className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>
            <div className="flex shrink-0 flex-col gap-3 border-b border-border p-3">
              {effectiveConfig.customer_search && (
                <div className="relative">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    value={pendingDeliveriesQuery}
                    onChange={(e) => setPendingDeliveriesQuery(e.target.value)}
                    placeholder="Buscar por cliente, n° orden o dirección…"
                    className="h-9 pl-8 text-xs"
                  />
                </div>
              )}
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1 rounded-lg border border-border bg-background p-1">
                  {([
                    { key: "ALL", label: "Todos" },
                    { key: "SALE", label: "Venta" },
                    { key: "ORDER", label: "Orden" },
                  ] as const).map((opt) => (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => setPendingDeliveryType(opt.key)}
                      className={cn(
                        "rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
                        pendingDeliveryType === opt.key
                          ? "bg-primary text-white"
                          : "text-muted-foreground hover:bg-muted hover:text-foreground"
                      )}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-1 rounded-lg border border-border bg-background p-1">
                  {([
                    { key: "ALL", label: "Todos" },
                    { key: "PENDING", label: "Pendiente" },
                    { key: "PARTIAL", label: "Parcial" },
                    { key: "PAID", label: "Pagada" },
                  ] as const).map((opt) => (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => setPendingDeliveryPayment(opt.key)}
                      className={cn(
                        "rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
                        pendingDeliveryPayment === opt.key
                          ? "bg-primary text-white"
                          : "text-muted-foreground hover:bg-muted hover:text-foreground"
                      )}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
            <div className="flex-1 overflow-y-auto p-4">
              {loadingPendingDeliveries ? (
                <div className="flex flex-col gap-2">
                  {[0, 1, 2].map((i) => (
                    <div
                      key={i}
                      className="flex flex-col gap-2 rounded-xl border border-border bg-background p-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex flex-col gap-1.5">
                          <Skeleton className="h-4 w-24" />
                          <Skeleton className="h-3 w-32" />
                        </div>
                        <Skeleton className="h-4 w-16" />
                      </div>
                      <Skeleton className="h-3 w-40" />
                      <div className="flex items-center justify-between gap-2">
                        <Skeleton className="h-3 w-20" />
                        <Skeleton className="h-7 w-24" />
                      </div>
                    </div>
                  ))}
                </div>
              ) : filteredPendingDeliveries.length === 0 ? (
                <div className="flex flex-col items-center gap-3 py-12 text-center">
                  <Zap className="h-8 w-8 text-muted-foreground" />
                  <p className="text-sm text-muted-foreground">No hay cuentas ni órdenes pendientes.</p>
                </div>
              ) : (
                <div className="flex flex-col gap-2">
                  {(filteredPendingDeliveries as Order[]).map((order) => (
                    <div
                      key={order.id}
                      className="group flex flex-col gap-2 rounded-xl border border-border bg-background p-3 transition-colors hover:border-primary/30 hover:bg-primary/5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-sm font-medium">
                            {order.order_number ?? order.id.slice(0, 8)}
                          </p>
                          <p className="truncate text-xs text-muted-foreground">
                            {order.client?.name ?? "Sin cliente"}
                          </p>
                        </div>
                        <span className="shrink-0 text-sm font-semibold tabular-nums">
                          {formatCLP(order.total_amount ?? "0")}
                        </span>
                      </div>
                      <div className="flex items-start gap-1.5 text-xs text-foreground">
                        <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
                        <span className="min-w-0 leading-relaxed">
                          {order.delivery_address
                            ? `Delivery · ${order.delivery_address}`
                            : `Retiro en tienda · ${branch?.address ?? "Pickup"}`}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs text-muted-foreground">
                          {order.payment_status === "PAID" ? "Pagada" : "Pendiente pago"}
                        </p>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleEditOrder(order)}
                            className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-2.5 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-muted"
                          >
                            <Eye className="h-3 w-3" />
                            Ver
                          </button>
                          <button
                            type="button"
                            disabled={deliverMutation.isPending}
                            onClick={() => deliverMutation.mutate({ id: order.id })}
                            className="inline-flex items-center gap-1 rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-primary/90 disabled:opacity-50"
                          >
                            {deliverMutation.isPending && deliverMutation.variables?.id === order.id ? (
                              <svg className="h-3 w-3 animate-spin" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                              </svg>
                            ) : (
                              <Zap className="h-3 w-3" />
                            )}
                            Entregado
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </motion.div>
        </div>
      )}

      {cancelingOrder && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setCancelingOrder(null);
          }}
        >
          <div className="w-full max-w-sm rounded-xl border border-border bg-background p-5 shadow-lg">
            <h3 className="text-base font-semibold">¿Anular cuenta?</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              Se anulará la cuenta de{" "}
              <strong>{cancelingOrder.client?.name ?? "Sin cliente"}</strong> ({" "}
              {cancelingOrder.order_number ?? cancelingOrder.id.slice(0, 8)} ). Esta acción no se
              puede deshacer.
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <Button
                variant="outline"
                onClick={() => setCancelingOrder(null)}
                disabled={isCanceling}
              >
                Cancelar
              </Button>
              <Button
                variant="danger"
                onClick={() => handleCancelOrder(cancelingOrder)}
                isLoading={isCanceling}
              >
                Anular
              </Button>
            </div>
          </div>
        </div>
      )}

      {collectingOrder && (
        <OrderCollectModal
          key={collectingOrder.id}
          order={collectingOrder}
          paymentMethods={paymentMethods}
          currentCashRegister={currentCashRegister}
          onClose={() => setCollectingOrder(null)}
          onSuccess={async () => {
            setCollectingOrder(null);
            queryClient.invalidateQueries({ queryKey: ["orders", "open-accounts", "pos-terminal"] });
            // Mostrar el mismo modal de comprobante que tras una venta al contado.
            if (collectingOrder) {
              try {
                const updated = await fetchOrder(collectingOrder.id);
                handlePostSaleOrder(updated);
              } catch {
                handlePostSaleOrder(collectingOrder);
              }
            }
          }}
        />
      )}

      {showComboPicker && combos && (
        <ComboPickerModal
          combos={combos}
          onSelect={(combo) => {
            handleAddCombo(combo);
            setShowComboPicker(false);
          }}
          onClose={() => setShowComboPicker(false)}
        />
      )}

      {showCashRegisterModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowCashRegisterModal(false);
          }}
        >
          <div className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-border bg-background p-5 shadow-xl sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold">
                  {cashRegisterError
                    ? "Estado de caja desconocido"
                    : currentCashRegister
                      ? "Caja"
                      : "Abrir caja"}
                </h3>
                <p className="mt-1 text-sm text-muted-foreground">
                  Estación {activeStation?.name ?? "actual"}
                  {currentCashRegister?.opened_by_name && (
                    <>
                      {" · en turno: "}
                      <span className="font-medium text-foreground">{currentCashRegister.opened_by_name}</span>
                    </>
                  )}
                </p>
              </div>
              {currentCashRegister && (
                <div className="inline-flex rounded-lg border border-border bg-muted p-0.5">
                  <button
                    type="button"
                    onClick={() => setCashRegisterTab("summary")}
                    className={cn(
                      "rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
                      cashRegisterTab === "summary"
                        ? "bg-background text-foreground shadow-sm"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    Resumen
                  </button>
                  {effectiveConfig.cash_movements && (
                    <button
                      type="button"
                      onClick={() => setCashRegisterTab("movements")}
                      className={cn(
                        "rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
                        cashRegisterTab === "movements"
                          ? "bg-background text-foreground shadow-sm"
                          : "text-muted-foreground hover:text-foreground",
                      )}
                    >
                      Movimientos
                    </button>
                  )}
                </div>
              )}
            </div>

            {cashRegisterError && (
              <div className="mt-4 flex flex-col gap-3 rounded-xl border border-rose-200 bg-rose-500/10 p-4">
                <p className="flex items-center gap-2 text-sm text-rose-700">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  No se pudo consultar el estado de la caja (error de red o del
                  servidor). No es posible abrir u operar la caja hasta
                  recuperar la conexión.
                </p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="self-start"
                  onClick={() => refetchCashRegister()}
                >
                  <RefreshCcw className="mr-1.5 h-3.5 w-3.5" />
                  Reintentar
                </Button>
              </div>
            )}

            {!currentCashRegister && !cashRegisterError && (
              <div className="mt-4">
                <label className="mb-1.5 block text-xs font-medium text-muted-foreground">
                  Monto inicial en caja
                </label>
                <Input
                  type="number"
                  min={0}
                  step="1"
                  value={cashRegisterAmount}
                  onChange={(e) => setCashRegisterAmount(e.target.value)}
                  placeholder="Ej: 10000"
                  className="h-11 text-base tabular-nums sm:h-10 sm:text-sm"
                  autoFocus
                />
              </div>
            )}

            {currentCashRegister && cashRegisterTab === "summary" && dailySummary && (
              <>
                <div className="mt-4 rounded-xl border border-border/60 bg-emerald-500/10 p-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-[11px] font-medium text-emerald-700">Efectivo esperado en caja</p>
                      <p className="text-2xl font-bold tabular-nums text-emerald-800 sm:text-3xl">
                        {formatCLP(parseFloat(String(dailySummary.expected_amount ?? "0")))}
                      </p>
                    </div>
                    <div className="flex h-10 w-10 items-center justify-center rounded-full bg-emerald-500/20 sm:h-12 sm:w-12">
                      <Banknote className="h-5 w-5 text-emerald-700 sm:h-6 sm:w-6" />
                    </div>
                  </div>
                </div>

                <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
                  <div className="rounded-lg border border-border/60 bg-muted/40 p-2.5">
                    <div className="mb-1 flex items-center gap-1 text-[10px] text-muted-foreground">
                      <TrendingUp className="h-3 w-3" />
                      Ventas
                    </div>
                    <p className="text-sm font-semibold tabular-nums">
                      {formatCLP(parseFloat(String(dailySummary.total_sales || "0")))}
                    </p>
                  </div>
                  <div className="rounded-lg border border-border/60 bg-muted/40 p-2.5">
                    <div className="mb-1 flex items-center gap-1 text-[10px] text-muted-foreground">
                      <Banknote className="h-3 w-3" />
                      Efectivo
                    </div>
                    <p className="text-sm font-semibold tabular-nums">
                      {formatCLP(parseFloat(String(dailySummary.cash_sales || "0")))}
                    </p>
                  </div>
                  <div className="rounded-lg border border-border/60 bg-muted/40 p-2.5">
                    <div className="mb-1 flex items-center gap-1 text-[10px] text-muted-foreground">
                      <Wallet className="h-3 w-3" />
                      Otros
                    </div>
                    <p className="text-sm font-semibold tabular-nums">
                      {formatCLP(parseFloat(String(dailySummary.other_sales || "0")))}
                    </p>
                  </div>
                  {effectiveConfig.cash_movements && (
                    <div className="rounded-lg border border-border/60 bg-muted/40 p-2.5">
                      <div className="mb-1 flex items-center gap-1 text-[10px] text-muted-foreground">
                        <ArrowDownLeft className="h-3 w-3" />
                        Ingresos
                      </div>
                      <p className="text-sm font-semibold tabular-nums">
                        {formatCLP(parseFloat(String(dailySummary.cash_in || "0")))}
                      </p>
                    </div>
                  )}
                  {effectiveConfig.expenses && (
                    <div className="rounded-lg border border-border/60 bg-muted/40 p-2.5">
                      <div className="mb-1 flex items-center gap-1 text-[10px] text-muted-foreground">
                        <ArrowUpRight className="h-3 w-3" />
                        Egresos
                      </div>
                      <p className="text-sm font-semibold tabular-nums">
                        {formatCLP(parseFloat(String(dailySummary.cash_out || "0")))}
                      </p>
                    </div>
                  )}
                  <div className="rounded-lg border border-border/60 bg-emerald-500/10 p-2.5">
                    <div className="mb-1 flex items-center gap-1 text-[10px] text-emerald-700">
                      <Calculator className="h-3 w-3" />
                      Esperado
                    </div>
                    <p className="text-sm font-semibold tabular-nums text-emerald-700">
                      {formatCLP(parseFloat(String(dailySummary.expected_amount ?? "0")))}
                    </p>
                  </div>
                </div>

                <div className="mt-4 rounded-xl border border-border/60 bg-background p-4">
                  <label className="mb-1.5 block text-xs font-medium text-muted-foreground">
                    Monto final en caja
                  </label>
                  <Input
                    type="number"
                    min={0}
                    step="1"
                    value={cashRegisterAmount}
                    onChange={(e) => setCashRegisterAmount(e.target.value)}
                    placeholder="Ej: 10000"
                    className="h-11 text-base tabular-nums sm:h-10 sm:text-sm"
                    autoFocus
                  />
                  {cashRegisterAmount && dailySummary?.expected_amount !== undefined && (() => {
                    const diff =
                      parseFloat(cashRegisterAmount || "0") -
                      parseFloat(String(dailySummary.expected_amount));
                    return (
                      <div className="mt-2 space-y-1.5">
                        <p className="text-xs">
                          Diferencia:{" "}
                          <span
                            className={cn(
                              "font-medium tabular-nums",
                              diff === 0 ? "text-emerald-600" : "text-amber-600",
                            )}
                          >
                            {formatCLP(diff)}
                          </span>
                        </p>
                        {diff !== 0 && (
                          <>
                            <p className="text-[11px] leading-snug text-muted-foreground">
                              Puedes cerrar con diferencia. Queda registrada en el arqueo.
                            </p>
                            <Input
                              value={cashRegisterCloseNotes}
                              onChange={(e) => setCashRegisterCloseNotes(e.target.value)}
                              placeholder="Nota de la diferencia (opcional)"
                              className="h-9 text-xs"
                            />
                          </>
                        )}
                      </div>
                    );
                  })()}
                </div>
              </>
            )}

            {currentCashRegister &&
              cashRegisterTab === "summary" &&
              !dailySummary &&
              dailySummaryLoading && (
                <div className="mt-4 flex flex-col gap-3">
                  <Skeleton className="h-24 w-full rounded-xl" />
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {[0, 1, 2, 3, 4, 5].map((i) => (
                      <Skeleton key={i} className="h-16 w-full rounded-lg" />
                    ))}
                  </div>
                </div>
              )}

            {currentCashRegister &&
              cashRegisterTab === "movements" &&
              effectiveConfig.cash_movements && (
              <div className="mt-4 flex flex-col gap-3 rounded-xl border border-border/60 bg-background p-4">
                {!canRegisterCashMovements && (
                  <p className="flex items-center gap-2 rounded-lg bg-amber-500/10 px-3 py-2 text-xs text-amber-700">
                    <Lock className="h-3.5 w-3.5" />
                    Debes pertenecer a esta sucursal para registrar movimientos.
                  </p>
                )}

                <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
                  <Button
                    type="button"
                    variant={movementType === "CASH_IN" ? "default" : "outline"}
                    size="sm"
                    onClick={() => {
                      setMovementType("CASH_IN");
                    }}
                    disabled={!movementsEnabled}
                    className="h-10 flex-1 text-xs sm:h-8"
                  >
                    <ArrowDownLeft className="mr-1 h-3.5 w-3.5" />
                    <span className="truncate">Ingreso</span>
                  </Button>
                  {effectiveConfig.expenses && (
                    <Button
                      type="button"
                      variant={movementType === "CASH_OUT" ? "danger" : "outline"}
                      size="sm"
                      onClick={() => {
                        setMovementType("CASH_OUT");
                      }}
                      disabled={!movementsEnabled}
                      className="h-10 flex-1 text-xs sm:h-8"
                    >
                      <ArrowUpRight className="mr-1 h-3.5 w-3.5" />
                      <span className="truncate">Egreso</span>
                    </Button>
                  )}
                </div>

                <div className="flex flex-col gap-2">
                  <Input
                    value={movementAmount ? formatCLP(parseFloat(toDecimal(movementAmount))) : ""}
                    onChange={(e) => setMovementAmount(numberValue(e.target.value))}
                    placeholder="Monto"
                    disabled={!movementsEnabled}
                    className="h-10 text-sm tabular-nums sm:h-9 sm:text-xs"
                  />
                  <Input
                    value={movementReason}
                    onChange={(e) => setMovementReason(e.target.value)}
                    placeholder="Motivo"
                    disabled={!movementsEnabled}
                    className="h-10 text-sm sm:h-9 sm:text-xs"
                  />
                  <Button
                    size="sm"
                    onClick={() =>
                      movementMutation.mutate({
                        type: movementType,
                        amount: toDecimal(movementAmount),
                        reason: movementReason,
                        purchase_order_id: null,
                      })
                    }
                    disabled={
                      !movementsEnabled ||
                      !movementAmount ||
                      !movementReason ||
                      movementMutation.isPending
                    }
                    isLoading={movementMutation.isPending}
                    variant={movementType === "CASH_OUT" ? "danger" : "default"}
                    className="h-auto min-h-10 whitespace-normal py-2 text-xs sm:min-h-9"
                  >
                    {movementType === "CASH_IN" ? (
                      <Plus className="mr-1.5 h-3.5 w-3.5" />
                    ) : (
                      <Minus className="mr-1.5 h-3.5 w-3.5" />
                    )}
                    <span className="truncate">
                      Registrar {movementType === "CASH_IN" ? "ingreso" : "egreso"}
                    </span>
                  </Button>
                </div>

                {cashMovements.length > 0 && (
                  <div className="flex max-h-40 flex-col gap-1.5 overflow-y-auto rounded-lg border border-border/60 bg-background p-2">
                    {cashMovements.map((m) => (
                      <div key={m.id} className="flex items-center justify-between gap-2 text-xs">
                        <div className="flex items-center gap-1.5 min-w-0">
                          {m.movement_type === "CASH_IN" ? (
                            <ArrowDownLeft className="h-3 w-3 shrink-0 text-emerald-600" />
                          ) : (
                            <ArrowUpRight className="h-3 w-3 shrink-0 text-rose-600" />
                          )}
                          <span className="truncate text-muted-foreground">{m.reason}</span>
                        </div>
                        <span
                          className={cn(
                            "shrink-0 tabular-nums font-medium",
                            m.movement_type === "CASH_IN" ? "text-emerald-700" : "text-rose-700",
                          )}
                        >
                          {m.movement_type === "CASH_IN" ? "+" : "-"}
                          {formatCLP(parseFloat(m.amount))}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className="mt-5 flex justify-end gap-2">
              <Button
                variant="outline"
                onClick={() => setShowCashRegisterModal(false)}
                disabled={openCashRegisterMutation.isPending || closeCashRegisterMutation.isPending}
              >
                Cancelar
              </Button>
              {cashRegisterError ? (
                <Button
                  variant="outline"
                  onClick={() => refetchCashRegister()}
                >
                  <RefreshCcw className="mr-2 h-4 w-4" />
                  Reintentar
                </Button>
              ) : currentCashRegister ? (
                canManageCashMovements ? (
                  <Button
                    onClick={() => closeCashRegisterMutation.mutate()}
                    isLoading={closeCashRegisterMutation.isPending}
                  >
                    Cerrar caja
                  </Button>
                ) : (
                  <p className="flex items-center gap-2 self-center text-xs text-muted-foreground">
                    <Lock className="h-3.5 w-3.5" />
                    Solo el dueño o el administrador local pueden cerrar la caja.
                  </p>
                )
              ) : canOpenCashRegister ? (
                <Button
                  onClick={() => openCashRegisterMutation.mutate()}
                  isLoading={openCashRegisterMutation.isPending}
                >
                  Abrir caja
                </Button>
              ) : (
                <p className="flex items-center gap-2 self-center text-xs text-muted-foreground">
                  <Lock className="h-3.5 w-3.5" />
                  Debes pertenecer a esta sucursal para abrir caja.
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {postSaleOrder && (
        <PostSaleModal
          order={postSaleOrder}
          items={postSaleItems}
          payment={postSalePayment}
          branchName={branch?.business_name}
          stationId={activeStationId}
          onClose={handleClosePostSale}
        />
      )}

      {/* Ajustes de la estación (abre desde el botón del header) */}
      <PosConfigModal
        open={configOpen}
        onClose={() => setConfigOpen(false)}
        stationId={activeStationId}
      />

      {/* Inventario del POS (stock + movimientos manuales) */}
      {inventoryEnabled && (
      <PosInventoryModal
        open={inventoryOpen}
        onClose={() => setInventoryOpen(false)}
      />
      )}
    </div>
  );
}
