import { describe, expect, it } from "vitest";
import type { YggdraPaymentMethod } from "@/lib/api/payments";
import { defaultMethodId, methodLabel, quickCashAmounts } from "./payment-sheet";

const method = (id: string, payment_type: string, name = "") =>
  ({ id, payment_type, name, is_active: true }) as unknown as YggdraPaymentMethod;

describe("hoja de cobro", () => {
  it("sugiere los billetes mayores al total", () => {
    expect(quickCashAmounts(3500)).toEqual([5000, 10000, 20000]);
    expect(quickCashAmounts(10000)).toEqual([20000, 30000, 40000]);
    expect(quickCashAmounts(12900)).toEqual([20000, 30000, 40000]);
    expect(quickCashAmounts(150000)).toEqual([]);
  });

  it("abre con el último método usado, o con Efectivo", () => {
    const methods = [method("a", "DEBIT_CARD"), method("b", "CASH"), method("c", "CREDIT_CARD")];
    expect(defaultMethodId(methods, "c")).toBe("c");
    expect(defaultMethodId(methods, "zz")).toBe("b");
    expect(defaultMethodId(methods, null)).toBe("b");
    expect(defaultMethodId([method("a", "DEBIT_CARD")], null)).toBe("a");
    expect(defaultMethodId([], null)).toBe("");
  });

  it("usa nombres cortos para los botones", () => {
    expect(methodLabel(method("a", "DEBIT_CARD"))).toBe("Débito");
    expect(methodLabel(method("a", "CASH"))).toBe("Efectivo");
    expect(methodLabel(method("a", "OTHER", "Junaeb"))).toBe("Junaeb");
  });
});
