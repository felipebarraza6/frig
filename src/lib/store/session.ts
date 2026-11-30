"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import { useMemo } from "react";
import type { Branch, BranchAssignment, BranchThemeConfig, ID, Organization, User } from "@/lib/types";
import { setBranchId, clearBranchId } from "@/lib/api/session-storage";
import type {
  FrontendConfigResponse,
  FrontendMenuGroup,
  FrontendModuleState,
} from "@/lib/api/types/modules";

export interface SessionPermissions {
  user_role?: string;
  enabled_apps?: string[];
  read_only_apps?: string[];
  disabled_apps?: string[];
}

interface SessionState {
  user: User | null;
  branches: Branch[];
  /** Organizaciones de las que el usuario es dueño (login_complete.owned_organizations). */
  ownedOrganizations: Organization[];
  currentBranchId: ID_STR | null;
  theme: BranchThemeConfig | null;
  /** Tema de la organización (prioridad sobre el tema de sucursal). */
  organizationTheme: BranchThemeConfig | null;
  permissions: SessionPermissions | null;
  menu: FrontendMenuGroup[];
  modules: Record<string, FrontendModuleState>;
  dashboard: string | null;
  featureFlags: Record<string, boolean>;
  /** Sucursal para la cual ya se cargó frontend-config por última vez. */
  frontendConfigBranchId: ID_STR | null;
  hasHydrated: boolean;
  setSession: (user: User, branches: Branch[], permissions?: SessionPermissions | null) => void;
  setOwnedOrganizations: (orgs: Organization[] | null) => void;
  /** Actualiza campos de una sucursal en la sesión (p. ej. plan tras apply-plan). */
  patchBranch: (branchId: ID, patch: Partial<Branch>) => void;
  setFrontendConfig: (config: FrontendConfigResponse, branchId?: ID_STR) => void;
  setUser: (user: User) => void;
  setCurrentBranch: (branchId: ID_STR) => void;
  setTheme: (theme: BranchThemeConfig | null) => void;
  setPermissions: (permissions: SessionPermissions | null) => void;
  /** Actualiza el estado de un módulo tras un toggle, para que el menú y los gates reaccionen al instante. */
  setModuleState: (moduleName: string, state: FrontendModuleState) => void;
  clearSession: () => void;
  setHasHydrated: (v: boolean) => void;
}

type ID_STR = string;

/**
 * Normaliza la ruta de inicio devuelta por frontend-config. El backend puede
 * enviarla como string o como objeto con la ruta en alguna de estas claves;
 * si no se puede resolver a un string, devuelve null para usar el fallback.
 */
export function normalizeDashboardRoute(value: unknown): string | null {
  if (typeof value === "string") {
    return value || null;
  }
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    for (const key of ["pathname", "path", "route", "href", "url", "slug"]) {
      const v = record[key];
      if (typeof v === "string" && v) return v;
    }
  }
  return null;
}

/**
 * Filtra grupos de menú sin `items` válido que el backend pueda enviar
 * (por ejemplo grupos solo con título). Mantiene el contrato de
 * FrontendMenuGroup: grupos con un array de items.
 */
export function sanitizeMenu(menu: unknown): FrontendMenuGroup[] {
  if (!Array.isArray(menu)) return [];
  const groups = menu.filter(
    (g): g is FrontendMenuGroup =>
      !!g && typeof g === "object" && Array.isArray(g.items),
  );
  return groups.map((g) => ({ title: g.title ?? "", items: g.items }));
}

/**
 * Normaliza el campo `modules` de frontend-config a un mapa
 * `{ [module_name]: { is_enabled, submodule_config } }`.
 *
 * El backend puede enviarlo en cualquiera de estas formas:
 * 1. `{ enabled: [...], disabled: [...], permissions: {...} }`  ← forma real actual
 * 2. `{ [module_name]: { is_enabled, submodule_config } }`       ← contrato tipado
 * 3. Array de BranchModuleConfiguration con `module_name`
 */
export function normalizeModules(raw: unknown): Record<string, FrontendModuleState> {
  const out: Record<string, FrontendModuleState> = {};
  if (!raw || typeof raw !== "object") return out;

  const toState = (rec: Record<string, unknown>): FrontendModuleState => {
    const sub = rec.submodule_config;
    return {
      is_enabled: rec.is_enabled === true,
      ...(sub && typeof sub === "object" && !Array.isArray(sub)
        ? { submodule_config: sub as Record<string, boolean> }
        : {}),
    };
  };

  // Forma 1: { enabled: [...], disabled: [...], permissions: {...} }
  // Nota: `permissions` trae read/write/delete por módulo, no configuración de
  // submódulos; se ignora para no contaminar `submodule_config` (antes se
  // guardaba como tal, lo que hacía ilegibles los checks de submódulos).
  if (Array.isArray((raw as { enabled?: unknown }).enabled)) {
    const r = raw as { enabled?: string[]; disabled?: string[] };
    for (const mod of r.enabled ?? []) {
      out[mod] = { is_enabled: true };
    }
    for (const mod of r.disabled ?? []) {
      out[mod] = { is_enabled: false };
    }
    return out;
  }

  // Forma 3: array de BranchModuleConfiguration
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (!item || typeof item !== "object") continue;
      const rec = item as Record<string, unknown>;
      const name =
        typeof rec.module_name === "string"
          ? rec.module_name
          : typeof rec.name === "string"
            ? rec.name
            : undefined;
      if (!name) continue;
      out[name] = toState(rec);
    }
    return out;
  }

  // Forma 2: objeto { [module_name]: { is_enabled, ... } }
  for (const [key, value] of Object.entries(raw)) {
    if (!value || typeof value !== "object") continue;
    out[key] = toState(value as Record<string, unknown>);
  }
  return out;
}

export const useSessionStore = create<SessionState>()(
  persist(
    (set) => ({
      user: null,
      branches: [],
      ownedOrganizations: [],
      currentBranchId: null,
      theme: null,
      organizationTheme: null,
      permissions: null,
      menu: [],
      modules: {},
      dashboard: null,
      featureFlags: {},
      frontendConfigBranchId: null,
      hasHydrated: false,
      setSession: (user, branches, permissions = null) =>
        set({ user, branches, currentBranchId: null, permissions, frontendConfigBranchId: null }),
      setOwnedOrganizations: (orgs) => set({ ownedOrganizations: orgs ?? [] }),
      patchBranch: (branchId, patch) =>
        set((s) => ({
          branches: s.branches.map((b) =>
            String(b.branch_id) === String(branchId) ? { ...b, ...patch } : b,
          ),
        })),
      setFrontendConfig: (config, branchId) => {
        if (branchId) {
          setBranchId(branchId);
        }
        set({
          user: config.user,
          branches: config.branches,
          currentBranchId: branchId ?? String(config.current_branch?.branch_id ?? config.branches[0]?.branch_id ?? ""),
          permissions: config.permissions ?? null,
          menu: sanitizeMenu(config.menu),
          modules: normalizeModules(config.modules),
          dashboard: normalizeDashboardRoute(config.dashboard),
          featureFlags: config.feature_flags ?? {},
          frontendConfigBranchId: branchId ?? String(config.current_branch?.branch_id ?? config.branches[0]?.branch_id ?? ""),
          organizationTheme: config.organizationTheme ?? null,
        });
      },
      setUser: (user) => set({ user }),
      setCurrentBranch: (branchId) => {
        setBranchId(branchId);
        set({ currentBranchId: branchId });
      },
      setTheme: (theme) => set({ theme }),
      setPermissions: (permissions) => set({ permissions }),
      setModuleState: (moduleName, state) =>
        set((s) => ({ modules: { ...s.modules, [moduleName]: state } })),
      clearSession: () => {
        clearBranchId();
        if (typeof window !== "undefined") {
          localStorage.removeItem("frig.session");
        }
        set({
          user: null,
          branches: [],
          ownedOrganizations: [],
          currentBranchId: null,
          theme: null,
          permissions: null,
          menu: [],
          modules: {},
          dashboard: null,
          featureFlags: {},
          frontendConfigBranchId: null,
        });
      },
      setHasHydrated: (v) => set({ hasHydrated: v }),
    }),
    {
      name: "frig.session",
      partialize: (s) => ({
        user: s.user,
        branches: s.branches,
        ownedOrganizations: s.ownedOrganizations,
        currentBranchId: s.currentBranchId,
        theme: s.theme,
        permissions: s.permissions,
        menu: s.menu,
        modules: s.modules,
        dashboard: s.dashboard,
        featureFlags: s.featureFlags,
      }),
      onRehydrateStorage: () => (state) => {
        if (state) state.setHasHydrated(true);
      },
    },
  ),
);

/** Sucursal activa como objeto Branch, o null si no hay sesión/branch. */
export function useCurrentBranch(): Branch | null {
  const branches = useSessionStore((s) => s.branches);
  const currentBranchId = useSessionStore((s) => s.currentBranchId);
  if (!currentBranchId) return null;
  return branches.find((b) => String(b.branch_id) === currentBranchId) ?? null;
}

function normalizeRole(role?: string | null): string | undefined {
  return role?.trim().toUpperCase() || undefined;
}

/** Comprueba si el usuario tiene privilegios de administrador global o superusuario. */
export function isUserAdminOrSuperuser(user: User | null): boolean {
  return Boolean(user && (user.is_superuser || user.type_user === "ADM"));
}

/** Rol del usuario en la sucursal activa. */
export function useCurrentBranchRole(): string | undefined {
  const currentBranchId = useSessionStore((s) => s.currentBranchId);
  const user = useSessionStore((s) => s.user);
  if (!currentBranchId || !user) return undefined;
  const assignment = user.branch_assignments?.find(
    (a) => String(a.branch_id) === currentBranchId,
  );
  return normalizeRole(assignment?.role_code);
}

/** True si el usuario puede gestionar usuarios en la sucursal activa. */
export function useCanManageUsers(): boolean {
  const user = useSessionStore((s) => s.user);
  const currentBranchId = useSessionStore((s) => s.currentBranchId);
  const currentRole = useCurrentBranchRole();
  if (!user || !currentBranchId) return false;
  if (isUserAdminOrSuperuser(user)) return true;
  return ["OWNER", "ADMIN_LOCAL", "MANAGER"].includes(currentRole ?? "");
}

/** True si el usuario puede ver la gestión de sucursales (super admin / OWNER / ADMIN_LOCAL). */
export function useCanViewBranches(): boolean {
  const user = useSessionStore((s) => s.user);
  if (!user) return false;
  if (isUserAdminOrSuperuser(user)) return true;
  return user.branch_assignments?.some((a) =>
    ["OWNER", "ADMIN_LOCAL"].includes(normalizeRole(a.role_code) ?? ""),
  ) ?? false;
}

/** True si el usuario puede gestionar (crear/editar) sucursales (super admin / OWNER). */
export function useCanManageBranches(): boolean {
  const user = useSessionStore((s) => s.user);
  if (!user) return false;
  if (isUserAdminOrSuperuser(user)) return true;
  return user.branch_assignments?.some((a) => normalizeRole(a.role_code) === "OWNER") ?? false;
}

/**
 * True si el usuario puede ver la vista de organización: solo el dueño de la
 * organización (user.is_organization_owner / owned_organizations de
 * login_complete) o superadmin/staff. Un OWNER de una sucursal que no sea
 * dueño de la org NO califica: la gestión de organización es para quien posee
 * la organización, no para dueños de local.
 */
export function useCanViewOrganization(): boolean {
  const user = useSessionStore((s) => s.user);
  const owned = useSessionStore((s) => s.ownedOrganizations);
  if (!user) return false;
  if (isUserAdminOrSuperuser(user)) return true;
  return user.is_organization_owner === true || owned.length > 0;
}

/** True si el usuario puede gestionar inventario, productos y categorías. */
export function useCanManageInventory(): boolean {
  const user = useSessionStore((s) => s.user);
  const currentBranchId = useSessionStore((s) => s.currentBranchId);
  const currentRole = useCurrentBranchRole();
  if (!user || !currentBranchId) return false;
  if (isUserAdminOrSuperuser(user)) return true;
  return ["OWNER", "ADMIN_LOCAL", "MANAGER"].includes(currentRole ?? "");
}

/** True si el usuario puede gestionar clientes (CRM). */
export function useCanManageCustomers(): boolean {
  const user = useSessionStore((s) => s.user);
  const currentBranchId = useSessionStore((s) => s.currentBranchId);
  const currentRole = useCurrentBranchRole();
  if (!user || !currentBranchId) return false;
  if (isUserAdminOrSuperuser(user)) return true;
  return ["OWNER", "ADMIN_LOCAL", "MANAGER"].includes(currentRole ?? "");
}

/** True si el usuario debe llegar al POS primero (ADMIN_LOCAL / CAJERO / WAITER / MESERO).
 * OWNER y superadmin entran al dashboard por defecto, pero pueden navegar a POS.
 * Incluye aliases MESERO (mesero) — usado también para no redirigir 403 a /dashboard.
 */
export function useIsPosFirstRole(): boolean {
  const user = useSessionStore((s) => s.user);
  const currentBranchId = useSessionStore((s) => s.currentBranchId);
  const currentRole = useCurrentBranchRole();
  if (!user || !currentBranchId) return false;
  if (isUserAdminOrSuperuser(user)) return false;
  return ["ADMIN_LOCAL", "CAJERO", "WAITER", "MESERO"].includes(currentRole ?? "");
}

/** True si el usuario es superadmin (is_superuser o type_user === "ADM"). */
export function useIsSuperAdmin(): boolean {
  const user = useSessionStore((s) => s.user);
  return isUserAdminOrSuperuser(user);
}

/** True si el rol activo es OWNER. */
export function useIsOwner(): boolean {
  return useCurrentBranchRole() === "OWNER";
}

/** True si el usuario tiene más de una sucursal asignada (o es superadmin). */
export function useCanSwitchBranch(): boolean {
  const user = useSessionStore((s) => s.user);
  if (!user) return false;
  if (isUserAdminOrSuperuser(user)) return true;
  return (user.branch_assignments?.length ?? 0) > 1;
}

/** True si el rol activo es ADMIN_LOCAL. */
export function useIsAdminLocal(): boolean {
  return useCurrentBranchRole() === "ADMIN_LOCAL";
}

/** True si el rol activo es CAJERO. */
export function useIsCashier(): boolean {
  return useCurrentBranchRole() === "CAJERO";
}

/** True si el usuario puede ver el histórico completo de cajas (administradores). */
export function useCanViewCashRegisterHistory(): boolean {
  const user = useSessionStore((s) => s.user);
  const currentRole = useCurrentBranchRole();
  if (!user) return false;
  if (isUserAdminOrSuperuser(user)) return true;
  return ["OWNER", "ADMIN_LOCAL", "MANAGER"].includes(currentRole ?? "");
}

/**
 * True si el usuario puede anular movimientos y cerrar/reabrir caja:
 * OWNER o ADMIN_LOCAL de la sucursal activa, o super admin / staff.
 * ADMIN_LOCAL con los mismos permisos que OWNER en ventas (cerrar cajas de
 * días anteriores), igual que el backend (_can_manage_cash_movements).
 * Versión pura para tests y guards fuera de React.
 */
export function canManageCashMovements(
  user: User | null,
  currentBranchId: string | null | undefined,
): boolean {
  if (!user) return false;
  if (isUserAdminOrSuperuser(user)) return true;
  if (!currentBranchId) return false;
  const assignment = user.branch_assignments?.find(
    (a) => String(a.branch_id) === String(currentBranchId),
  );
  return ["OWNER", "ADMIN_LOCAL"].includes(normalizeRole(assignment?.role_code) ?? "");
}

/** True si el usuario puede anular movimientos y cerrar/reabrir caja (OWNER, ADMIN_LOCAL o super admin). */
export function useCanManageCashMovements(): boolean {
  const user = useSessionStore((s) => s.user);
  const currentBranchId = useSessionStore((s) => s.currentBranchId);
  return canManageCashMovements(user, currentBranchId);
}

/**
 * True si el usuario puede registrar ingresos/retiros (cash in/out) de caja:
 * cualquier miembro de la sucursal activa (cualquiera puede vender) o super admin.
 * Anular movimientos, cerrar y reabrir siguen siendo OWNER (useCanManageCashMovements).
 */
export function canRegisterCashMovements(
  user: User | null,
  currentBranchId: string | null | undefined,
): boolean {
  if (!user) return false;
  if (isUserAdminOrSuperuser(user)) return true;
  if (!currentBranchId) return false;
  return !!user.branch_assignments?.some((a) => String(a.branch_id) === currentBranchId);
}

export function useCanRegisterCashMovements(): boolean {
  const user = useSessionStore((s) => s.user);
  const currentBranchId = useSessionStore((s) => s.currentBranchId);
  return canRegisterCashMovements(user, currentBranchId);
}

/**
 * True si el usuario puede abrir caja: cualquier miembro de la sucursal activa
 * o super admin. Cerrar, anular y acciones de histórico siguen OWNER.
 */
export const canOpenCashRegister = canRegisterCashMovements;

export function useCanOpenCashRegister(): boolean {
  const user = useSessionStore((s) => s.user);
  const currentBranchId = useSessionStore((s) => s.currentBranchId);
  return canOpenCashRegister(user, currentBranchId);
}

/**
 * True si el cajero debe estar restringido a su estación asignada
 * en el histórico de cajas.
 */
export function useCashierStationOnly(): boolean {
  const user = useSessionStore((s) => s.user);
  const currentBranchId = useSessionStore((s) => s.currentBranchId);
  const currentRole = useCurrentBranchRole();
  if (!user || !currentBranchId) return false;
  if (isUserAdminOrSuperuser(user)) return false;
  if (currentRole !== "CAJERO") return false;
  const assignment = user.branch_assignments?.find(
    (a) => String(a.branch_id) === currentBranchId,
  );
  return !!assignment?.station_id;
}

/** True si el rol activo es MESERO (WAITER). */
export function useIsWaiter(): boolean {
  const role = useCurrentBranchRole();
  return role === "WAITER" || role === "MESERO";
}

/** True si el rol activo es cocinero (KDS). */
export function useIsCook(): boolean {
  const role = useCurrentBranchRole();
  return role === "COCINERO" || role === "COOK";
}

/** Roles operativos de piso: no redirigir 403 a /dashboard (el layout los saca). */
export function useIsOperationalFloorRole(): boolean {
  const isCashier = useIsCashier();
  const isWaiter = useIsWaiter();
  const isCook = useIsCook();
  const isPosFirst = useIsPosFirstRole();
  return isCashier || isWaiter || isCook || isPosFirst;
}

/** True si el usuario puede gestionar mesas (crear/editar/eliminar). */
export function useCanManageTables(): boolean {
  const user = useSessionStore((s) => s.user);
  const currentRole = useCurrentBranchRole();
  if (!user) return false;
  if (isUserAdminOrSuperuser(user)) return true;
  return ["OWNER", "ADMIN_LOCAL", "MANAGER"].includes(currentRole ?? "");
}

/** True si el usuario puede ver mesas (y usarlas en POS). */
export function useCanViewTables(): boolean {
  const user = useSessionStore((s) => s.user);
  const currentRole = useCurrentBranchRole();
  if (!user) return false;
  if (isUserAdminOrSuperuser(user)) return true;
  // MESERO es alias de WAITER en algunos seeds/backend; sin él el POS oculta mesas.
  return ["OWNER", "ADMIN_LOCAL", "MANAGER", "WAITER", "MESERO", "CAJERO"].includes(
    currentRole ?? "",
  );
}

/** Menú filtrado devuelto por frontend-config. */
export function useMenu(): FrontendMenuGroup[] {
  return useSessionStore((s) => s.menu);
}

/** Módulos y submódulos habilitados devueltos por frontend-config. */
export function useBranchModulesState(): Record<string, FrontendModuleState> {
  return useSessionStore((s) => s.modules);
}

/** Estado de un módulo específico según frontend-config. */
export function useBranchModuleState(moduleName: string | null | undefined): FrontendModuleState | undefined {
  return useSessionStore((s) => (moduleName ? s.modules[moduleName] : undefined));
}

/** True si un módulo está habilitado según frontend-config. */
export function useIsModuleEnabledFromConfig(moduleName: string | null | undefined): boolean {
  return useSessionStore((s) => {
    if (!moduleName) return true;
    return s.modules[moduleName]?.is_enabled ?? false;
  });
}

/**
 * True si un submódulo está habilitado dentro de un módulo compuesto.
 * Requiere que el módulo padre esté activo y que el submódulo aparezca como
 * `true` en `submodule_config`.
 */
export function useIsSubmoduleEnabledFromConfig(
  moduleName: string | null | undefined,
  submoduleName: string | null | undefined,
): boolean {
  return useSessionStore((s) => {
    if (!moduleName || !submoduleName) return false;
    const mod = s.modules[moduleName];
    if (!mod?.is_enabled) return false;
    return mod.submodule_config?.[submoduleName] === true;
  });
}

/**
 * True si recetas está disponible en la sucursal.
 *
 * En el backend `recipes` es un submódulo opcional de la extensión
 * `nutrition` (y lo usa `production`/KDS), no un módulo core: si la sucursal
 * no tiene ninguno de los dos, la API responde 403 "módulo no habilitado".
 * - Si el backend reporta `recipes` explícitamente, manda ese estado.
 * - Si no, se infiere de `nutrition` o `production`.
 */
export function useIsRecipesEnabled(): boolean {
  return useSessionStore((s) => isRecipesEnabledIn(s.modules));
}

export function isRecipesEnabledIn(
  modules: Record<string, { is_enabled?: boolean } | undefined>,
): boolean {
  const recipes = modules["recipes"];
  if (recipes) return recipes.is_enabled === true;
  return (
    modules["nutrition"]?.is_enabled === true ||
    modules["production"]?.is_enabled === true
  );
}

/**
 * True si el módulo de nutrición está habilitado.
 * El etiquetado nutricional y la página `/products/nutrition` dependen de este
 * módulo (recetas e ingredientes son sus submódulos).
 *
 * Importante: si bien el módulo compuesto `nutrition` puede estar activo,
 * los submódulos `recipes` e `ingredients` también deben estar habilitados
 * para que la página funcione. Devuelve `false` si falta alguno de los
 * dos, alineando el chequeo con el que usa el backend.
 */
export function useIsNutritionEnabled(): boolean {
  return useSessionStore((s) => {
    const mod = s.modules["nutrition"];
    if (!mod?.is_enabled) return false;
    const subs = mod.submodule_config ?? {};
    return subs["recipes"] !== false && subs["ingredients"] !== false;
  });
}

/** Feature flags devueltos por frontend-config. */
export function useFeatureFlag(flag: string): boolean {
  return useSessionStore((s) => s.featureFlags[flag] ?? false);
}

/** Ruta de inicio configurada por el backend. */
export function useDashboardRoute(): string {
  return useSessionStore((s) => s.dashboard ?? "/dashboard");
}

/** Estación de caja asignada al usuario en la sucursal activa. */
export function useCurrentBranchStation(): BranchAssignment | null {
  const currentBranchId = useSessionStore((s) => s.currentBranchId);
  const user = useSessionStore((s) => s.user);
  if (!currentBranchId || !user) return null;
  return (
    user.branch_assignments?.find(
      (a) => String(a.branch_id) === currentBranchId,
    ) ?? null
  );
}

/** True si el usuario puede anular una orden específica. Función pura, no hook. */
export function canCancelOrder(
  user: User | null,
  currentRole: string | undefined,
  orderOwnerId?: string | number,
): boolean {
  if (!user) return false;
  if (isUserAdminOrSuperuser(user)) return true;
  const role = normalizeRole(currentRole);
  if (["OWNER", "ADMIN_LOCAL"].includes(role ?? "")) return true;
  if (role === "CAJERO") {
    return orderOwnerId !== undefined && String(orderOwnerId) === String(user.id);
  }
  return false;
}

/** Hook: true si el usuario puede anular una orden específica. */
export function useCanCancelOrder(orderOwnerId?: string | number): boolean {
  const user = useSessionStore((s) => s.user);
  const currentRole = useCurrentBranchRole();
  return canCancelOrder(user, currentRole, orderOwnerId);
}

const CASHIER_ALLOWED_PATHS = [
  "/pos",
  "/pos/terminal",
  "/cash-register",
  "/sales",
  "/profile",
  "/help",
  "/support",
];

const WAITER_ALLOWED_PATHS = [
  "/pos",
  "/pos/terminal",
  "/tables",
  "/tables/map",
  "/profile",
  "/help",
  "/support",
];

/** App de cocina: KDS + perfil (como el cajero con POS). */
const COOK_ALLOWED_PATHS = [
  "/kds",
  "/kds/terminal",
  "/kds/monitor",
  "/profile",
  "/help",
  "/support",
];

/** Rutas a las que un cajero puede navegar libremente. */
export function useCashierAllowedPaths(): string[] {
  return useMemo(() => CASHIER_ALLOWED_PATHS, []);
}

/** Rutas a las que un mesero puede navegar libremente. */
export function useWaiterAllowedPaths(): string[] {
  return useMemo(() => WAITER_ALLOWED_PATHS, []);
}

/** Rutas a las que un cocinero puede navegar libremente. */
export function useCookAllowedPaths(): string[] {
  return useMemo(() => COOK_ALLOWED_PATHS, []);
}