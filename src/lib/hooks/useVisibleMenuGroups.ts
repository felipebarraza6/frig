"use client";

import { useMemo } from "react";
import { CreditCard, LifeBuoy } from "lucide-react";
import {
  useIsCashier,
  useIsWaiter,
  useIsCook,
  useCanManageCustomers,
  useCashierAllowedPaths,
  useWaiterAllowedPaths,
  useCookAllowedPaths,
} from "@/lib/store/session";
import { useFrigMenu, type FrigNavGroup } from "@/lib/hooks/useFrigMenu";
import { useSubscriptionLock } from "@/lib/hooks/useSubscriptionLock";
import { filterNavItemsByRole, type NavRoleFilter } from "@/lib/nav-access";

/** Menú mínimo cuando la sucursal no tiene plan activo. */
const SUBSCRIPTION_LOCKED_GROUPS: FrigNavGroup[] = [
  {
    title: "Suscripción",
    icon: CreditCard,
    items: [
      {
        href: "/profile",
        label: "Suscripción",
        icon: CreditCard,
        module: null,
        description: "Activa el plan de la sucursal",
      },
      {
        href: "/help",
        label: "Documentación",
        icon: LifeBuoy,
        module: null,
        description: "Guías y contrato API",
      },
      {
        href: "/support",
        label: "Soporte",
        icon: LifeBuoy,
        module: null,
        description: "Casos, dudas e ideas al equipo",
      },
    ],
  },
];

/**
 * Grupos del menú que el usuario puede ver: módulos activos de la sucursal,
 * filtrados por rol (cajero, garzón, cocina, CRM) y por candado de suscripción.
 *
 * La usan el sidebar y la paleta de comandos, así ninguna de las dos muestra
 * una pantalla que la otra esconde.
 */
export function useVisibleMenuGroups(): FrigNavGroup[] {
  const menuGroups = useFrigMenu();
  const isCashier = useIsCashier();
  const isWaiter = useIsWaiter();
  const isCook = useIsCook();
  const canManageCrm = useCanManageCustomers();
  const cashierAllowedPaths = useCashierAllowedPaths();
  const waiterAllowedPaths = useWaiterAllowedPaths();
  const cookAllowedPaths = useCookAllowedPaths();
  const { locked: subscriptionLocked } = useSubscriptionLock();

  const roleFilter: NavRoleFilter = useMemo(
    () => ({
      isCashier,
      isWaiter,
      isCook,
      canManageCrm,
      cashierAllowedPaths,
      waiterAllowedPaths,
      cookAllowedPaths,
    }),
    [isCashier, isWaiter, isCook, canManageCrm, cashierAllowedPaths, waiterAllowedPaths, cookAllowedPaths],
  );

  return useMemo(() => {
    if (subscriptionLocked) return SUBSCRIPTION_LOCKED_GROUPS;
    return menuGroups
      .map((group) => ({ ...group, items: filterNavItemsByRole(group.items, roleFilter) }))
      .filter((group) => group.items.length > 0);
  }, [menuGroups, roleFilter, subscriptionLocked]);
}
