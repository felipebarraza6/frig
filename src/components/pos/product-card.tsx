"use client";

import { memo } from "react";
import { motion } from "framer-motion";
import { AlertTriangle, ImageIcon, List, Plus } from "lucide-react";
import type { PosProduct, YggdraSchemas } from "@/lib/api/types";
import { formatCLP, cn } from "@/lib/utils";
import { useIsModuleEnabledFromConfig } from "@/lib/store/session";

interface ProductCardProps {
  product: PosProduct;
  recipe?: YggdraSchemas["Recipe"] | null;
  ingredients?: YggdraSchemas["RecipeIngredient"][];
  onClick: (product: PosProduct) => void;
  onKeyDown?: (e: React.KeyboardEvent, product: PosProduct) => void;
  /**
   * photo: tarjeta con foto (cafetería, bowls). compact: sin recuadro de foto,
   * más baja (minimarket). row: fila tipo lista con nombre, stock y precio.
   */
  variant?: CatalogView;
  /** Unidades de este producto que ya van en la cuenta. */
  inCart?: number;
}

function InCartBadge({ count }: { count: number }) {
  if (count <= 0) return null;
  return (
    <span
      className="absolute right-1.5 top-1.5 z-10 inline-flex h-6 min-w-6 items-center justify-center rounded-full bg-primary px-1.5 text-xs font-bold tabular-nums text-primary-foreground shadow-sm"
      aria-label={`${count} en la cuenta`}
    >
      {count}
    </span>
  );
}

export type CatalogView = "photo" | "compact" | "row";

/** Texto corto de stock para las vistas compactas ("3 un", "Sin stock"). */
function StockInline({ product }: { product: PosProduct }) {
  const status = stockStatus(product);
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1 text-xs tabular-nums",
        status.variant === "ok" && "text-muted-foreground",
        status.variant === "low" && "font-medium text-warning",
        status.variant === "empty" && "font-medium text-danger",
      )}
    >
      {status.variant !== "ok" && (
        <span aria-hidden className={cn("h-1.5 w-1.5 rounded-full", status.variant === "low" ? "bg-warning" : "bg-danger")} />
      )}
      {status.shortText}
    </span>
  );
}

function Thumb({ product, className }: { product: PosProduct; className?: string }) {
  if (!product.image) return null;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={product.image}
      alt=""
      loading="lazy"
      className={cn("shrink-0 rounded-md bg-muted object-cover", className)}
    />
  );
}

function stockStatus(product: PosProduct): {
  text: string;
  shortText: string;
  variant: "ok" | "low" | "empty";
} {
  // Productos que no controlan inventario: se venden sin límite de stock.
  if (product.tracks_inventory === false) {
    return { text: "Sin límite", shortText: "Sin límite", variant: "ok" };
  }
  const qty = product.quantity ?? 0;
  const min = product.minimum_stock ?? 0;
  const unit = product.measurement_unit ? ` ${product.measurement_unit}` : "";
  if (qty === 0) return { text: `Sin stock${unit}`, shortText: "Sin stock", variant: "empty" };
  if (min > 0 && qty <= min) return { text: `${qty}${unit} rest.`, shortText: `${qty}${unit}`, variant: "low" };
  return { text: `${qty}${unit} disp.`, shortText: `${qty}${unit}`, variant: "ok" };
}

function ProductTypeBadge({
  recipe,
  ingredients,
}: {
  recipe?: YggdraSchemas["Recipe"] | null;
  ingredients?: YggdraSchemas["RecipeIngredient"][];
}) {
  const names = (ingredients ?? [])
    .map((i) => i.ingredient_name)
    .filter(Boolean)
    .slice(0, 3);
  // Sin receta cargada (módulo apagado o aún cargando) no se afirma nada.
  if (names.length === 0 && !recipe?.name) return null;
  return (
    <span
      className="inline-flex max-w-full items-start gap-1 rounded-md bg-primary/10 px-1.5 py-0.5 text-[10px] font-medium text-primary"
      title={recipe?.name || undefined}
    >
      <List className="mt-0.5 h-2.5 w-2.5 shrink-0" />
      <span className="min-w-0 break-words leading-tight">
        {names.length > 0 ? names.join(", ") : recipe?.name}
      </span>
    </span>
  );
}

function StockBadge({ product }: { product: PosProduct }) {
  const status = stockStatus(product);
  return (
    <span
      className={cn(
        "inline-flex h-5 items-center gap-0.5 rounded-md px-1.5 text-[10px] font-medium",
        status.variant === "ok" && "bg-success/10 text-success",
        status.variant === "low" && "bg-warning/10 text-warning",
        status.variant === "empty" && "bg-danger/10 text-danger",
      )}
    >
      {status.variant !== "ok" && <AlertTriangle className="h-2.5 w-2.5" />}
      {status.text}
    </span>
  );
}

function ProductImage({ product }: { product: PosProduct }) {
  return (
    <div className="relative aspect-[4/3] w-full overflow-hidden rounded-lg bg-muted">
      {product.image ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={product.image}
          alt={product.name}
          loading="lazy"
          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
        />
      ) : (
        <div className="flex h-full w-full items-center justify-center text-muted-foreground">
          <ImageIcon className="h-8 w-8" aria-hidden />
          <span className="sr-only">Sin imagen</span>
        </div>
      )}
    </div>
  );
}

function ProductCardRaw({ product, recipe, ingredients, onClick, onKeyDown, variant = "photo", inCart = 0 }: ProductCardProps) {
  // Sin módulo Inventario no hay control de stock: se oculta el badge y
  // el producto nunca queda bloqueado por cantidad.
  const inventoryEnabled = useIsModuleEnabledFromConfig("inventory");
  // Los que no controlan inventario nunca quedan bloqueados por cantidad.
  const disabled =
    inventoryEnabled && product.tracks_inventory !== false && (product.quantity ?? 0) === 0;
  const label = `${product.name}, ${formatCLP(product.price)}${disabled ? ", sin stock" : ""}`;

  if (variant === "row") {
    return (
      <button
        type="button"
        disabled={disabled}
        onClick={() => onClick(product)}
        aria-label={label}
        className="group flex min-h-14 w-full items-center gap-3 rounded-lg border border-border/50 bg-background px-3 py-2 text-left transition-colors hover:border-primary/30 hover:bg-primary/[0.03] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:bg-primary/[0.06] disabled:cursor-not-allowed disabled:opacity-55"
      >
        <Thumb product={product} className="h-10 w-10" />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="line-clamp-2 text-sm font-medium leading-snug text-foreground">{product.name}</span>
          {inventoryEnabled && <StockInline product={product} />}
        </span>
        <span className="shrink-0 text-base font-bold tabular-nums text-foreground">{formatCLP(product.price)}</span>
        <span
          aria-hidden
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary transition-colors group-hover:bg-primary group-hover:text-primary-foreground group-disabled:bg-muted group-disabled:text-muted-foreground"
        >
          {inCart > 0 ? <span className="text-sm font-bold tabular-nums">{inCart}</span> : <Plus className="h-4 w-4" />}
        </span>
      </button>
    );
  }

  if (variant === "compact") {
    return (
      <button
        type="button"
        disabled={disabled}
        onClick={() => onClick(product)}
        aria-label={label}
        className="group relative flex min-h-[88px] w-full flex-col justify-between gap-2 rounded-xl border border-border/50 bg-background p-3 text-left transition-colors hover:border-primary/30 hover:bg-primary/[0.03] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:bg-primary/[0.06] disabled:cursor-not-allowed disabled:opacity-55"
      >
        <InCartBadge count={inCart} />
        <span className={cn("flex items-start gap-2", inCart > 0 && "pr-6")}>
          <Thumb product={product} className="h-9 w-9" />
          <span className="line-clamp-2 text-sm font-medium leading-snug text-foreground">{product.name}</span>
        </span>
        <span className="flex items-end justify-between gap-2">
          <span className="text-base font-bold tabular-nums text-foreground">{formatCLP(product.price)}</span>
          {inventoryEnabled && <StockInline product={product} />}
        </span>
      </button>
    );
  }

  return (
    <motion.div
      role="button"
      tabIndex={0}
      aria-disabled={disabled}
      onClick={() => !disabled && onClick(product)}
      onKeyDown={(e) => onKeyDown?.(e, product)}
      whileTap={disabled ? undefined : { scale: 0.97 }}
      transition={{ type: "spring", stiffness: 500, damping: 20 }}
      className={cn(
        "group relative flex cursor-pointer flex-col overflow-hidden rounded-2xl border bg-background p-3 transition-all",
        "shadow-none hover:-translate-y-0.5 hover:border-primary/25 hover:bg-primary/[0.02] hover:shadow-sm",
        "aria-disabled:cursor-not-allowed aria-disabled:hover:translate-y-0 aria-disabled:hover:border-border/60 aria-disabled:hover:shadow-none aria-disabled:hover:bg-background",
        disabled ? "border-border/40" : "border-border/50",
      )}
    >
      <InCartBadge count={inCart} />
      <ProductImage product={product} />

      <div
        className={cn(
          "mt-3 flex flex-1 flex-col justify-center items-center gap-2.5 text-center",
          disabled && "opacity-55",
        )}
      >
        <div className="flex flex-col items-center gap-1.5">
          <p className="line-clamp-2 text-[13px] font-semibold leading-tight text-foreground sm:text-sm">
            {product.name}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-1">
            {product.product_type === "RECIPE_BASED" && (
              <ProductTypeBadge recipe={recipe} ingredients={ingredients} />
            )}
            {inventoryEnabled && <StockBadge product={product} />}
          </div>
        </div>

        <p className="text-sm font-bold tabular-nums text-foreground sm:text-base">
          {formatCLP(product.price)}
        </p>
      </div>
    </motion.div>
  );
}

export const ProductCard = memo(ProductCardRaw);
