import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MotionGlobalConfig } from "framer-motion";
import type { PosProduct } from "@/lib/api/types";
import { useCartStore, type CartItem } from "@/lib/store/cart";
import { formatCLP } from "@/lib/utils";
import CartPanel from "./cart-panel";

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

const burger = {
  id: 1,
  name: "Smash Burger",
  price: 7900,
  quantity: 50,
  tracks_inventory: false,
} as unknown as PosProduct;

function cartLine(over: Partial<CartItem> = {}): CartItem {
  return {
    id: "line-1",
    product: burger,
    quantity: 2,
    modifiers: [{ modifierOptionId: 9, name: "Queso cheddar", groupName: "Extras", surcharge: 1000 }],
    discountPercentage: 0,
    ...over,
  };
}

function renderCart() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <CartPanel />
    </QueryClientProvider>,
  );
}

const totalRow = () => screen.getByText("Total").parentElement as HTMLElement;

// Sin animaciones: happy-dom cancela las de salida del modal al limpiar y las
// reporta como rechazos no manejados.
MotionGlobalConfig.skipAnimations = true;

describe("CartPanel del POS", () => {
  beforeEach(() => {
    window.localStorage.setItem("frig.token", "tok");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => json({ results: [] })),
    );
    useCartStore.setState({ items: [cartLine()], globalDiscountPercentage: 0 });
  });

  afterEach(() => {
    cleanup();
    useCartStore.setState({ items: [], globalDiscountPercentage: 0 });
    window.localStorage.clear();
    vi.unstubAllGlobals();
  });

  it("muestra la línea con su extra y cobra el recargo en el total", () => {
    renderCart();
    expect(screen.getByText("Smash Burger")).toBeTruthy();
    expect(screen.getByText(/Extras: Queso cheddar/)).toBeTruthy();
    expect(within(totalRow()).getByText(formatCLP((7900 + 1000) * 2))).toBeTruthy();
  });

  it("al subir la cantidad el total se recalcula", () => {
    renderCart();
    fireEvent.click(screen.getByRole("button", { name: "Aumentar cantidad" }));
    expect(useCartStore.getState().items[0]!.quantity).toBe(3);
    expect(within(totalRow()).getByText(formatCLP((7900 + 1000) * 3))).toBeTruthy();
  });

  it("quitar el producto deja el carrito vacío", () => {
    renderCart();
    fireEvent.click(screen.getByRole("button", { name: "Quitar Smash Burger" }));
    expect(useCartStore.getState().items).toHaveLength(0);
  });

  it("en venta el botón principal es Cobrar y la cuenta abierta es una opción aparte", () => {
    renderCart();
    expect(screen.getByTestId("pos-charge").textContent).toContain(`Cobrar ${formatCLP((7900 + 1000) * 2)}`);
    expect(screen.getByTestId("pos-save-open-account").textContent).toBe("Dejar como cuenta abierta");
    expect(screen.queryByText("Guardar venta")).toBeNull();
  });

  it("Cobrar abre la pantalla de cobro con el total y avisa si no hay caja", async () => {
    renderCart();
    fireEvent.click(screen.getByTestId("pos-charge"));
    const sheet = await screen.findByTestId("pos-payment-sheet");
    expect(within(sheet).getByTestId("pos-payment-total").textContent).toBe(formatCLP((7900 + 1000) * 2));
    expect(within(sheet).getByRole("alert").textContent).toContain("abrir una caja");
    expect((within(sheet).getByTestId("pos-payment-confirm") as HTMLButtonElement).disabled).toBe(true);
  });

  it("al abrir una cuenta con dos paneles montados no duplica sus productos", () => {
    useCartStore.setState({ items: [], globalDiscountPercentage: 0 });
    const order = {
      id: "ord-1",
      order_number: "1031",
      order_type: "SALE",
      payment_status: "PENDING",
      total_amount: 8200,
      products: [
        { id: 11, product: 1, product_name: "Smash Burger", unit_price: "4100", quantity: 2, modifiers: [] },
      ],
    } as never;
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <CartPanel existingOrderId="ord-1" existingOrder={order} />
        <CartPanel existingOrderId="ord-1" existingOrder={order} />
      </QueryClientProvider>,
    );
    const items = useCartStore.getState().items;
    expect(items).toHaveLength(1);
    expect(items[0].orderProductId).toBe(11);
  });
});
