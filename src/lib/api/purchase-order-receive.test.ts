/**
 * Recepción de OC: el backend carga el stock en update_received_quantities,
 * así que el front no debe crear movimientos de inventario propios.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const apiFetch = vi.fn();

vi.mock("./client", async () => {
  const actual = await vi.importActual<typeof import("./client")>("./client");
  return {
    ...actual,
    apiFetch: (...args: unknown[]) => apiFetch(...args),
  };
});

beforeEach(() => {
  apiFetch.mockReset();
  window.localStorage.clear();
  window.localStorage.setItem("frig.branch_id", "7");
});

afterEach(() => {
  vi.restoreAllMocks();
});

const rows = [
  { id: 1, supplier_product: 10, name: "Harina", ordered: 5, received: 0, delta: "5" },
  { id: 2, supplier_product: null, name: "Flete", ordered: 1, received: 0, delta: "1" },
];
const productBySupplierProduct = new Map<number, number | null>([[10, 100]]);

function calledPaths(): string[] {
  return apiFetch.mock.calls.map((call) => String(call[0]));
}

describe("receivePurchaseOrder", () => {
  it("registra cantidades y no crea movimientos de inventario desde el front", async () => {
    const { receivePurchaseOrder } = await import("./purchase-order-receive");
    apiFetch.mockResolvedValueOnce({
      id: "po-1",
      status: "RECEIVED",
      items: [
        { id: 1, quantity_ordered: 5, quantity_received: 5 },
        { id: 2, quantity_ordered: 1, quantity_received: 1 },
      ],
    });

    const result = await receivePurchaseOrder("po-1", rows, productBySupplierProduct);

    expect(apiFetch).toHaveBeenCalledTimes(1);
    const [path, init] = apiFetch.mock.calls[0];
    expect(path).toBe("/suppliers/purchase-orders/po-1/update_received_quantities/");
    expect(init).toMatchObject({ method: "POST", body: { item_updates: { "1": 5, "2": 1 } } });
    expect(calledPaths().some((p) => p.includes("/inventory/"))).toBe(false);
    expect(result.order.status).toBe("RECEIVED");
    // El ítem sin producto vinculado se avisa: el backend no le suma stock.
    expect(result.warnings).toEqual(["Flete"]);
  });

  it("recepción parcial: solo manda la diferencia acotada a lo pedido", async () => {
    const { receivePurchaseOrder } = await import("./purchase-order-receive");
    apiFetch.mockResolvedValueOnce({
      id: "po-1",
      status: "PARTIAL_RECEIVED",
      items: [{ id: 1, quantity_ordered: 5, quantity_received: 5 }, { id: 2, quantity_ordered: 1, quantity_received: 0 }],
    });

    await receivePurchaseOrder(
      "po-1",
      [{ ...rows[0], received: 2, delta: "9" }, { ...rows[1], delta: "0" }],
      productBySupplierProduct,
    );

    const [, init] = apiFetch.mock.calls[0];
    expect(init).toMatchObject({ body: { item_updates: { "1": 5 } } });
    expect(calledPaths().some((p) => p.includes("/inventory/"))).toBe(false);
  });

  it("cierra con mark_completed si quedó todo recibido en CONFIRMED", async () => {
    const { receivePurchaseOrder } = await import("./purchase-order-receive");
    apiFetch
      .mockResolvedValueOnce({
        id: "po-1",
        status: "CONFIRMED",
        items: [{ id: 1, quantity_ordered: 5, quantity_received: 5 }],
      })
      .mockResolvedValueOnce({ id: "po-1", status: "RECEIVED", items: [] });

    const result = await receivePurchaseOrder("po-1", [rows[0]], productBySupplierProduct);

    expect(calledPaths()).toEqual([
      "/suppliers/purchase-orders/po-1/update_received_quantities/",
      "/suppliers/purchase-orders/po-1/mark_completed/",
    ]);
    expect(result.order.status).toBe("RECEIVED");
    expect(result.warnings).toEqual([]);
  });

  it("sin cantidades mayores que 0 no llama a la API", async () => {
    const { receivePurchaseOrder } = await import("./purchase-order-receive");
    await expect(
      receivePurchaseOrder("po-1", [{ ...rows[0], delta: "0" }], productBySupplierProduct),
    ).rejects.toThrow("Ingresa al menos una cantidad mayor que 0.");
    expect(apiFetch).not.toHaveBeenCalled();
  });
});
