import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import { createElement, type ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api/client", () => ({
  apiFetch: vi.fn(),
  mediaUrl: (value: string | null | undefined) => value ?? null,
}));

vi.mock("@/lib/store/session", () => ({
  useCurrentBranch: () => null,
}));

import { apiFetch } from "@/lib/api/client";
import { useProducts } from "./useCatalog";

const fetchMock = vi.mocked(apiFetch);

function productPage(startId: number, count: number) {
  return Array.from({ length: count }, (_, i) => ({
    id: startId + i,
    name: `Producto ${startId + i}`,
    sale_price: "1000",
    price: "1000",
    quantity: 5,
  }));
}

describe("useProducts paginado", () => {
  beforeEach(() => {
    fetchMock.mockReset();
  });

  it("junta las páginas de productos de venta", async () => {
    fetchMock.mockImplementation(async (path: string) => {
      if (path.includes("for-sale")) return { results: [], next: null };
      if (path.includes("page=2")) {
        return { results: productPage(201, 50), next: null };
      }
      return {
        results: productPage(1, 200),
        next: "/api/inventory/products/?is_for_sale=true&is_active=true&page_size=200&page=2",
      };
    });

    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const wrapper = ({ children }: { children: ReactNode }) =>
      createElement(QueryClientProvider, { client }, children);

    const { result } = renderHook(() => useProducts(), { wrapper });

    await waitFor(() => {
      if (result.current.error) throw result.current.error;
      expect(result.current.isSuccess).toBe(true);
    });
    expect(result.current.data).toHaveLength(250);
    expect(result.current.data?.map((p) => p.id)).toContain(1);
    expect(result.current.data?.map((p) => p.id)).toContain(250);
  });
});
