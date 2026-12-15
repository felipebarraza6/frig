import { describe, expect, it } from "vitest";
import {
  DEFAULT_TICKET_WIDTH,
  buildCompactLines,
  buildDetailedLines,
  buildEscPosTicket,
  buildTicketLines,
  formatTicketMoney,
  normalizeText,
  publicCertificatePem,
  renderTicketText,
  resolveTicketWidth,
  type ThermalTicketData,
} from "./qz-pos";

const BASE: ThermalTicketData = {
  businessName: "Frig",
  branchName: "Sucursal Centro",
  documentLabel: "Boleta",
  orderLabel: "#001234",
  date: "29-11-2026 14:32",
  items: [
    { quantity: 2, name: "Hamburguesa", totalPrice: 13980, modifiers: [{ name: "Queso extra", price: 800 }], notes: "Sin cebolla" },
    { quantity: 1, name: "Papas", totalPrice: 3490 },
  ],
  total: 17470,
};

describe("normalizeText", () => {
  it("quita tildes y caracteres no imprimibles en CP858", () => {
    expect(normalizeText("Café con leche · 2×")).toBe('Cafe con leche  2x');
  });
});

describe("formatTicketMoney", () => {
  it("formatea CLP sin decimales", () => {
    expect(formatTicketMoney(17470)).toBe("$17.470");
  });

  it("devuelve vacío para nulos", () => {
    expect(formatTicketMoney(null)).toBe("");
    expect(formatTicketMoney(undefined)).toBe("");
  });
});

describe("resolveTicketWidth", () => {
  it("usa 48 en 80mm (Font A) por defecto", () => {
    expect(resolveTicketWidth()).toBe(DEFAULT_TICKET_WIDTH);
    expect(DEFAULT_TICKET_WIDTH).toBe(48);
    expect(resolveTicketWidth({ paperWidth: "80" })).toBe(48);
    expect(resolveTicketWidth({ paperWidth: "58" })).toBe(32);
  });

  it("respeta el ancho explícito", () => {
    expect(resolveTicketWidth({ width: 42 })).toBe(42);
  });
});

describe("buildDetailedLines", () => {
  it("incluye encabezado, folio, items y total", () => {
    const lines = buildDetailedLines(BASE);
    const text = lines.join("\n");
    expect(text).toContain("Frig");
    expect(text).toContain("BOLETA");
    // El folio va centrado bajo el tipo de documento, sin etiqueta "Folio".
    expect(text).toContain("#001234");
    const boletaIdx = lines.findIndex((l) => l.includes("BOLETA"));
    expect(lines[boletaIdx + 1]).toContain("#001234");
    expect(text).toContain("2x Hamburguesa");
    expect(text).toContain("+ Queso extra");
    expect(text).toContain("Nota: Sin cebolla");
    expect(text).toContain("TOTAL");
    expect(text).toContain("$17.470");
  });

  it("no repite el nombre del comercio cuando coincide con la sucursal", () => {
    const lines = buildDetailedLines({
      ...BASE,
      businessName: "Bizantni Gelato",
      branchName: "bizantni gelato",
    });
    const names = lines.filter((l) => l.toLowerCase().includes("bizantni"));
    expect(names).toHaveLength(1);
  });

  it("no imprime null/undefined cuando faltan datos", () => {
    const lines = buildDetailedLines({
      orderLabel: "#1",
      date: "hoy",
      items: [{ quantity: 1, name: "Agua" }],
    });
    const text = lines.join("\n");
    expect(text).not.toMatch(/null|undefined/);
  });

  it("omite líneas de totales en cero", () => {
    const lines = buildDetailedLines({
      ...BASE,
      subtotal: 0,
      discount: 0,
      deliveryCost: 0,
      driverFee: 0,
    });
    const text = lines.join("\n");
    expect(text).not.toContain("Subtotal");
    expect(text).not.toContain("Descuento");
    expect(text).not.toContain("Delivery");
  });

  it("incluye pagos y vuelto", () => {
    const text = buildDetailedLines({
      ...BASE,
      payments: [{ method: "Efectivo", amount: 20000 }],
      change: 2530,
    }).join("\n");
    expect(text).toContain("Efectivo");
    expect(text).toContain("$20.000");
    expect(text).toContain("Vuelto");
    expect(text).toContain("$2.530");
  });

  it("respeta el ancho indicado", () => {
    const lines = buildDetailedLines(
      { ...BASE, items: [{ quantity: 1, name: "Producto con un nombre extremadamente largo que debe cortarse" }] },
      32,
    );
    for (const line of lines) expect(line.length).toBeLessThanOrEqual(32);
  });
});

describe("buildCompactLines", () => {
  it("incluye lo mínimo: sucursal, orden, items y total", () => {
    const text = buildCompactLines(BASE).join("\n");
    expect(text).toContain("Sucursal Centro");
    expect(text).toContain("#001234");
    expect(text).toContain("2x Hamburguesa");
    expect(text).toContain("TOTAL");
  });

  it("no incluye campos detallados (cliente, cajero, pagos)", () => {
    const text = buildCompactLines({
      ...BASE,
      customerName: "Juan Soto",
      cashierName: "Ana",
      payments: [{ method: "Efectivo", amount: 20000 }],
    }).join("\n");
    expect(text).not.toContain("Cliente");
    expect(text).not.toContain("Cajero");
    expect(text).not.toContain("Efectivo");
  });

  it("lista los productos sin montos por ítem: solo el total", () => {
    const text = buildCompactLines(BASE).join("\n");
    expect(text).toContain("2x Hamburguesa");
    // Sin precio por línea (el monto del ítem no debe aparecer).
    expect(text).not.toContain("$16.980");
    expect(text).toContain("TOTAL");
    expect(text).toContain("$17.470");
  });

  it("es más corto que el detallado", () => {
    expect(buildCompactLines(BASE).length).toBeLessThan(buildDetailedLines(BASE).length);
  });
});

describe("buildTicketLines", () => {
  it("selecciona la plantilla", () => {
    expect(buildTicketLines(BASE, "compact")).toEqual(buildCompactLines(BASE));
    expect(buildTicketLines(BASE, "detailed")).toEqual(buildDetailedLines(BASE));
  });
});

describe("renderTicketText", () => {
  it("devuelve texto plano sin comandos ESC/POS", () => {
    const text = renderTicketText(BASE, "detailed");
    expect(text).not.toContain("\x1B");
    expect(text).not.toContain("\x1D");
  });
});

describe("buildEscPosTicket", () => {
  const payload = buildEscPosTicket(BASE, "detailed");

  it("inicia con ESC @, fija Font A y alinea a la izquierda", () => {
    // El layout lo dan los espacios de cada línea; no se usa alignCenter para
    // evitar el doble centrado (la impresora ignoraría los espacios finales).
    expect(payload.startsWith("\x1B\x40\x1D\x21\x00\x1B\x61\x00")).toBe(true);
  });

  it("termina con feed y corte parcial validados", () => {
    expect(payload.endsWith("\x1B\x64\x05\x1D\x56\x42\x10")).toBe(true);
  });

  it("pone el total en negrita", () => {
    expect(payload).toMatch(/\x1B\x45\x01.*TOTAL.*\x1B\x45\x00/);
  });

  it("usa la plantilla compacta cuando se pide", () => {
    const compact = buildEscPosTicket(BASE, "compact");
    expect(compact).toContain("TOTAL");
    expect(compact).not.toContain("Cliente");
  });
});

describe("publicCertificatePem", () => {
  const CERT = "-----BEGIN CERTIFICATE-----\nMIIBszCCAVmgAwIBAgIUQ2Vy\n-----END CERTIFICATE-----";

  it("acepta un certificado público y agrega salto final", () => {
    expect(publicCertificatePem(`\n${CERT}\n`)).toBe(`${CERT}\n`);
  });

  it("rechaza cualquier llave privada", () => {
    const key = "-----BEGIN PRIVATE KEY-----\nabc\n-----END PRIVATE KEY-----";
    expect(publicCertificatePem(`${CERT}\n${key}`)).toBeNull();
    expect(publicCertificatePem(key)).toBeNull();
    expect(publicCertificatePem("-----BEGIN RSA PRIVATE KEY-----\nabc\n-----END RSA PRIVATE KEY-----")).toBeNull();
  });

  it("rechaza respuestas vacías, HTML o con varios certificados", () => {
    expect(publicCertificatePem("")).toBeNull();
    expect(publicCertificatePem(null)).toBeNull();
    expect(publicCertificatePem("<html>error</html>")).toBeNull();
    expect(publicCertificatePem(`${CERT}\n${CERT}`)).toBeNull();
  });
});
