import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./client", () => ({
  apiFetch: vi.fn(),
  apiFile: vi.fn(),
}));

import { apiFetch, apiFile } from "./client";
import { exportProducts, fetchProducts } from "./products";

const fetchMock = vi.mocked(apiFetch);
const fileMock = vi.mocked(apiFile);

describe("búsqueda de productos", () => {
  beforeEach(() => {
    fetchMock.mockReset();
    fileMock.mockReset();
  });

  it("fetchProducts envía search recortado y no name__icontains", async () => {
    fetchMock.mockResolvedValueOnce({ results: [], count: 0, next: null, previous: null });
    await fetchProducts({ search: " 7802230070012 " });
    const path = String(fetchMock.mock.calls[0]?.[0]);
    expect(path).toContain("search=7802230070012");
    expect(path).not.toContain("name__icontains");
  });

  it("exportProducts envía search recortado y no name__icontains", async () => {
    fileMock.mockResolvedValueOnce({ blob: new Blob(), filename: "productos.xlsx" });
    await exportProducts({ search: " 7802230070012 " }, "excel");
    const path = String(fileMock.mock.calls[0]?.[0]);
    expect(path).toContain("search=7802230070012");
    expect(path).not.toContain("name__icontains");
  });
});
