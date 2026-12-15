import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { Field } from "./field";
import { Input } from "./input";

describe("Field", () => {
  afterEach(cleanup);

  it("asocia la etiqueta a un Input sin id", () => {
    render(
      <Field label="Nombre">
        <Input />
      </Field>,
    );
    expect(screen.getByLabelText("Nombre").tagName).toBe("INPUT");
  });

  it("respeta el id y el htmlFor que ya vienen", () => {
    render(
      <Field label="Correo" htmlFor="correo">
        <input id="correo" />
      </Field>,
    );
    expect(screen.getByLabelText("Correo").id).toBe("correo");
  });

  it("enlaza ayuda y error, y marca el control como inválido", () => {
    const { rerender } = render(
      <Field label="RUT" hint="Sin puntos">
        <input />
      </Field>,
    );
    const input = screen.getByLabelText("RUT");
    expect(document.getElementById(input.getAttribute("aria-describedby") ?? "")?.textContent).toBe("Sin puntos");
    rerender(
      <Field label="RUT" hint="Sin puntos" error="RUT inválido" required>
        <input />
      </Field>,
    );
    const invalid = screen.getByLabelText(/^RUT/);
    expect(invalid.getAttribute("aria-invalid")).toBe("true");
    expect(invalid.getAttribute("aria-required")).toBe("true");
    expect(document.getElementById(invalid.getAttribute("aria-describedby") ?? "")?.textContent).toBe("RUT inválido");
  });

  it("no toca controles propios que no conoce", () => {
    function Custom() {
      return <div data-testid="custom" />;
    }
    render(
      <Field label="Bodega">
        <Custom />
      </Field>,
    );
    expect(screen.getByTestId("custom").id).toBe("");
  });
});
