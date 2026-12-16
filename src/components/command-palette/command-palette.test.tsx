import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CommandPalette } from "./command-palette";
import type { CommandPaletteItem } from "./palette-items";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

const items: CommandPaletteItem[] = [
  { href: "/pos", label: "Punto de venta", group: "Operaciones" },
  { href: "/inventory", label: "Inventario", group: "Operaciones", keywords: ["stock"] },
  { href: "/settings", label: "Configuración", group: "Administración" },
];

describe("CommandPalette", () => {
  beforeEach(() => {
    push.mockReset();
    localStorage.clear();
  });
  afterEach(cleanup);

  it("es un diálogo con buscador combobox y lista de opciones", () => {
    render(<CommandPalette items={items} open onClose={() => {}} />);
    expect(screen.getByRole("dialog", { name: "Paleta de comandos" })).toBeTruthy();
    const input = screen.getByRole("combobox", { name: "Buscar pantallas y acciones" });
    expect(input.getAttribute("aria-controls")).toBe(screen.getByRole("listbox").id);
    expect(screen.getAllByRole("option")).toHaveLength(3);
  });

  it("las flechas mueven la opción activa y Enter navega", () => {
    const onClose = vi.fn();
    render(<CommandPalette items={items} open onClose={onClose} />);
    const input = screen.getByRole("combobox");
    const first = screen.getAllByRole("option")[0];
    expect(input.getAttribute("aria-activedescendant")).toBe(first.id);
    fireEvent.keyDown(input, { key: "ArrowDown" });
    const second = screen.getAllByRole("option")[1];
    expect(second.getAttribute("aria-selected")).toBe("true");
    expect(input.getAttribute("aria-activedescendant")).toBe(second.id);
    fireEvent.keyDown(input, { key: "Enter" });
    expect(push).toHaveBeenCalledWith("/inventory");
    expect(onClose).toHaveBeenCalled();
  });

  it("filtra sin tildes y por sinónimo", () => {
    render(<CommandPalette items={items} open onClose={() => {}} />);
    const input = screen.getByRole("combobox");
    fireEvent.change(input, { target: { value: "stock" } });
    const options = screen.getAllByRole("option");
    expect(options[0].textContent).toContain("Inventario");
    fireEvent.change(input, { target: { value: "configuracion" } });
    expect(screen.getAllByRole("option")[0].textContent).toContain("Configuración");
  });

  it("Escape cierra y avisa sin resultados", () => {
    const onClose = vi.fn();
    render(<CommandPalette items={items} open onClose={onClose} />);
    const input = screen.getByRole("combobox");
    fireEvent.change(input, { target: { value: "zzzz" } });
    expect(screen.getByRole("status").textContent).toBe("Sin resultados");
    fireEvent.keyDown(input, { key: "Escape" });
    expect(onClose).toHaveBeenCalled();
  });

  it("ejecuta acciones sin navegar", () => {
    const action = vi.fn();
    render(
      <CommandPalette items={[{ href: "", label: "Ver atajos de teclado", action }]} open onClose={() => {}} />,
    );
    fireEvent.click(screen.getByRole("option", { name: /Ver atajos/ }));
    expect(action).toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
  });
});
