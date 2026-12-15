import { describe, expect, it } from "vitest";
import { PASS_RAILS } from "@/content/landing-pass";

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
