import { describe, expect, it } from "vitest";
import {
  buildOrderTicketData,
  buildOrderTicketItems,
  documentLabelFor,
  orderTypeLabel,
} from "./order-ticket";

describe("orderTypeLabel", () => {
  it("mapea los tipos conocidos", () => {
    expect(orderTypeLabel("SALE")).toBe("Venta");
    expect(orderTypeLabel("ORDER")).toBe("Pedido");
    expect(orderTypeLabel("AGREEMENT")).toBe("Convenio");
  });

  it("degrada con tipos desconocidos o vacíos", () => {
    expect(orderTypeLabel("CUSTOM")).toBe("CUSTOM");
    expect(orderTypeLabel(null)).toBe("Venta");
  });
});

describe("documentLabelFor", () => {
  it("elige la etiqueta según el tipo de comprobante", () => {
    expect(documentLabelFor("SALE")).toBe("Boleta");
    expect(documentLabelFor("ORDER")).toBe("Orden");
    expect(documentLabelFor("AGREEMENT")).toBe("Convenio");
    expect(documentLabelFor(null)).toBe("Boleta");
  });
});

describe("buildOrderTicketItems", () => {
  it("incluye modificadores y notas", () => {
    const items = buildOrderTicketItems([
      {
        product_name: "Completo",
        quantity: 2,
        unit_price: 2500,
        total_price: 5000,
        modifiers: [{ modifier_option_name: "Sin mayo", surcharge_applied: 0 }],
        notes: "sin ají",
      },
    ]);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      name: "Completo",
      quantity: 2,
      unitPrice: 2500,
      totalPrice: 5000,
      notes: "sin ají",
    });
    expect(items[0].modifiers).toEqual([{ name: "Sin mayo", price: 0 }]);
  });

  it("acepta entrada vacía", () => {
    expect(buildOrderTicketItems(null)).toEqual([]);
  });
});

describe("buildOrderTicketData", () => {
  const baseOrder = {
    order_number: "A-123",
    order_type: "SALE",
    total_amount: 10000,
    discount_amount: 500,
    delivery_cost: 1500,
    driver_fee: 0,
    delivery_zone: "Centro",
    delivery_address: "Calle 1",
    client: { name: "Ana" },
    products: [{ product_name: "Pizza", quantity: 1, total_price: 10000 }],
  };

  it("arma el ticket con los datos de la orden", () => {
    const data = buildOrderTicketData(baseOrder, {
      businessName: "FRIG",
      branchName: "Sucursal",
      orderLabel: "A-123",
      sponsorLine: "Powered by X",
      date: "29-11-26 17:00",
    });
    expect(data).toMatchObject({
      businessName: "FRIG",
      branchName: "Sucursal",
      orderLabel: "A-123",
      orderType: "Venta",
      customerName: "Ana",
      total: 10000,
      discount: 500,
      deliveryCost: 1500,
      driverFee: null,
      sponsorLine: "Powered by X",
      date: "29-11-26 17:00",
    });
    expect(data.deliveryAddress).toBe("Calle 1 (Centro)");
    expect(data.items).toHaveLength(1);
  });

  it("usa la zona como dirección cuando no hay dirección", () => {
    const data = buildOrderTicketData({ ...baseOrder, delivery_address: null, address: null });
    expect(data.deliveryAddress).toBe("Despacho (Centro)");
  });

  it("omite montos en cero", () => {
    const data = buildOrderTicketData({
      order_number: "A-1",
      order_type: "ORDER",
      total_amount: 3000,
      discount_amount: 0,
      delivery_cost: 0,
    });
    expect(data.discount).toBeNull();
    expect(data.deliveryCost).toBeNull();
    expect(data.orderType).toBe("Pedido");
    expect(data.orderLabel).toBe("A-1");
  });
});
