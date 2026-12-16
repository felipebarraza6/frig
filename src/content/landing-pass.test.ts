import { describe, expect, it } from "vitest";
import { CASE_PASS, PASS_RAILS, passRailTickets } from "@/content/landing-pass";
import { LANDING_USE_CASES } from "@/content/landing";

/* La comanda mide ~9 rem en papel térmico: líneas largas se cortan con "…". */
const MAX_CHARS = 20;

describe("PASS_RAILS", () => {
  const rails = Object.entries(PASS_RAILS);

  it("cada riel cuelga tres comandas con encabezado, cuerpo y sello", () => {
    for (const [, rail] of rails) {
      expect(rail.tickets).toHaveLength(3);
      for (const ticket of rail.tickets) {
        expect(ticket.head.trim()).not.toBe("");
        expect(ticket.stamp.trim()).not.toBe("");
        expect(ticket.lines.length).toBeGreaterThan(0);
        expect(ticket.lines.length).toBeLessThanOrEqual(2);
      }
    }
  });

  it("los textos caben en el ancho de la comanda", () => {
    for (const [, rail] of rails) {
      for (const ticket of rail.tickets) {
        for (const text of [ticket.head, ticket.stamp, ...ticket.lines]) {
          expect(text.length, text).toBeLessThanOrEqual(MAX_CHARS);
        }
      }
    }
  });

  it("los encabezados no se repiten dentro de un riel (son la key de React)", () => {
    for (const [, rail] of rails) {
      const heads = rail.tickets.map((t) => t.head);
      expect(new Set(heads).size).toBe(heads.length);
    }
  });
});

describe("CASE_PASS", () => {
  const cases = Object.entries(CASE_PASS);

  it("cubre los nueve casos de uso de la landing", () => {
    for (const useCase of LANDING_USE_CASES) {
      expect(CASE_PASS[useCase.slug], useCase.slug).toBeDefined();
    }
  });

  it("las comandas de cada rubro caben en el papel y no repiten encabezado", () => {
    for (const [slug, pass] of cases) {
      const all = [...pass.comanda, pass.cobro];
      for (const ticket of all) {
        expect(ticket.lines.length, slug).toBeGreaterThan(0);
        expect(ticket.lines.length, slug).toBeLessThanOrEqual(2);
        for (const text of [ticket.head, ticket.stamp, ...ticket.lines]) {
          expect(text.length, `${slug}: ${text}`).toBeLessThanOrEqual(MAX_CHARS);
        }
      }
      const heads = pass.comanda.map((t) => t.head);
      expect(new Set(heads).size, slug).toBe(heads.length);
    }
  });

  it("el pedido que se cobra es el mismo que se tomó", () => {
    for (const [slug, pass] of cases) {
      expect(pass.cobro.head, slug).toBe(pass.comanda[0].head);
    }
  });

  it("sin caso, o con un caso desconocido, usa las comandas por defecto", () => {
    expect(passRailTickets("comanda")).toBe(PASS_RAILS.comanda.tickets);
    expect(passRailTickets("comanda", "no-existe")).toBe(PASS_RAILS.comanda.tickets);
    expect(passRailTickets("cierre", "pub")).toBe(PASS_RAILS.cierre.tickets);
    expect(passRailTickets("comanda", "pub")).toBe(CASE_PASS.pub.comanda);
    const cobro = passRailTickets("cobro", "pub");
    expect(cobro[0]).toBe(CASE_PASS.pub.cobro);
    expect(cobro.slice(1)).toEqual(PASS_RAILS.cobro.tickets.slice(1));
  });
});
