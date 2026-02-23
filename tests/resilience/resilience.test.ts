import { describe, it, expect, vi, beforeEach } from "vitest";

// ── Hoisted mocks ─────────────────────────────────────────
const { mockShopify } = vi.hoisted(() => {
  const mockShopify = {
    authenticate: vi.fn(),
    apiVersion: "2025-10",
  };
  return { mockShopify };
});

vi.mock("../../app/shopify.server", () => ({
  default: mockShopify,
  apiVersion: mockShopify.apiVersion,
}));

const { mockDb } = vi.hoisted(() => {
  const fn = vi.fn;
  const mockCrud = () => ({
    findMany: fn().mockResolvedValue([]),
    findFirst: fn().mockResolvedValue(null),
    findUnique: fn().mockResolvedValue(null),
    create: fn().mockResolvedValue({ id: "mock-id" }),
    update: fn().mockResolvedValue({ id: "mock-id" }),
    delete: fn().mockResolvedValue({ id: "mock-id" }),
    deleteMany: fn().mockResolvedValue({ count: 0 }),
    count: fn().mockResolvedValue(0),
  });
  const mockDb = {
    session: mockCrud(), crmConnection: mockCrud(), apiKey: mockCrud(),
    oAuthClient: mockCrud(), oAuthToken: mockCrud(), accessLog: mockCrud(),
  };
  return { mockDb };
});

vi.mock("../../app/db.server", () => ({ default: mockDb }));

import { handleApiError } from "../../app/lib/api-auth.server";
import { fetchShopInfo } from "../../app/services/shop.server";
import { fetchCustomers, fetchCustomerById } from "../../app/services/customers.server";
import { fetchOrders, fetchOrderById } from "../../app/services/orders.server";
import { fetchProducts, fetchProductById } from "../../app/services/products.server";
import { fetchInventoryLevels, fetchLocations } from "../../app/services/inventory.server";

// ── Global fetch mock ─────────────────────────────────────
const mockFetch = vi.fn();
vi.stubGlobal("fetch", mockFetch);

// Valid session returned by getShopSession
const VALID_SESSION = {
  id: "sess-1",
  shop: "test-shop.myshopify.com",
  accessToken: "shpat_test_token",
  isOnline: false,
};

beforeEach(() => {
  vi.clearAllMocks();
  // By default, getShopSession will find a valid session
  mockDb.session.findFirst.mockResolvedValue(VALID_SESSION);
});

// ════════════════════════════════════════════════════════════
// RES-1: Shopify GraphQL down / network failures
// ════════════════════════════════════════════════════════════
describe("RES-1: handleApiError – Shopify network failures", () => {
  it("returns 503 for ETIMEDOUT", async () => {
    const resp = handleApiError(new Error("connect ETIMEDOUT 1.2.3.4:443"), "/api/v1/shop");
    expect(resp.status).toBe(503);
    const body = await resp.json();
    expect(body.error).toBe("Service Unavailable");
  });

  it("returns 503 for ECONNREFUSED", async () => {
    const resp = handleApiError(new Error("connect ECONNREFUSED 127.0.0.1:443"), "/api/v1/shop");
    expect(resp.status).toBe(503);
    const body = await resp.json();
    expect(body.error).toBe("Service Unavailable");
  });

  it("returns 503 for fetch failed", async () => {
    const resp = handleApiError(new Error("fetch failed"), "/api/v1/orders");
    expect(resp.status).toBe(503);
  });

  it("returns 503 for generic network error", async () => {
    const resp = handleApiError(new Error("network error"), "/api/v1/products");
    expect(resp.status).toBe(503);
  });
});

// ════════════════════════════════════════════════════════════
// RES-2: Shopify GraphQL schema/query errors
// ════════════════════════════════════════════════════════════
describe("RES-2: handleApiError – GraphQL errors", () => {
  it("returns 502 for field doesn't exist on type", async () => {
    const resp = handleApiError(
      new Error("Field 'nonExistentField' doesn't exist on type 'Order'"),
      "/api/v1/orders",
    );
    expect(resp.status).toBe(502);
    const body = await resp.json();
    expect(body.error).toBe("Service Error");
    expect(body.message).not.toContain("nonExistentField");
  });

  it("returns 502 for Parse error", async () => {
    const resp = handleApiError(new Error("Parse error on query"), "/api/v1/products");
    expect(resp.status).toBe(502);
  });

  it("returns 502 for Variable errors", async () => {
    const resp = handleApiError(new Error("Variable $first is required"), "/api/v1/customers");
    expect(resp.status).toBe(502);
  });
});

// ════════════════════════════════════════════════════════════
// RES-3: Service functions – fetch with network-level errors
// ════════════════════════════════════════════════════════════
describe("RES-3: Service functions with failed graphql", () => {
  it("fetchShopInfo throws on network failure", async () => {
    mockFetch.mockRejectedValue(new Error("fetch failed"));
    await expect(fetchShopInfo({ shop: "test-shop.myshopify.com" })).rejects.toThrow("fetch failed");
  });

  it("fetchCustomers throws on network failure", async () => {
    mockFetch.mockRejectedValue(new Error("ETIMEDOUT"));
    await expect(fetchCustomers({ shop: "test-shop.myshopify.com" })).rejects.toThrow("ETIMEDOUT");
  });

  it("fetchOrders throws on network failure", async () => {
    mockFetch.mockRejectedValue(new Error("ECONNREFUSED"));
    await expect(fetchOrders({ shop: "test-shop.myshopify.com" })).rejects.toThrow("ECONNREFUSED");
  });

  it("fetchProducts throws on network failure", async () => {
    mockFetch.mockRejectedValue(new Error("network error"));
    await expect(fetchProducts({ shop: "test-shop.myshopify.com" })).rejects.toThrow("network error");
  });

  it("fetchInventoryLevels throws on network failure", async () => {
    mockFetch.mockRejectedValue(new Error("fetch failed"));
    await expect(fetchInventoryLevels({ shop: "test-shop.myshopify.com" })).rejects.toThrow("fetch failed");
  });
});

// ════════════════════════════════════════════════════════════
// RES-4: Empty data responses – services handle gracefully
// ════════════════════════════════════════════════════════════
describe("RES-4: Empty/null data from Shopify", () => {
  it("fetchShopInfo handles successful but minimal response", async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      json: async () => ({
        data: {
          shop: {
            name: "Test Store",
            email: null,
            myshopifyDomain: "test.myshopify.com",
            plan: { displayName: "Basic" },
            primaryDomain: { url: "https://test.com" },
            currencyCode: "USD",
            billingAddress: null,
          },
        },
      }),
    });

    const result = await fetchShopInfo({ shop: "test-shop.myshopify.com" });
    expect(result.data.name).toBe("Test Store");
  });

  it("fetchCustomers handles empty customer list", async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      json: async () => ({
        data: {
          customers: {
            edges: [],
            pageInfo: { hasNextPage: false, hasPreviousPage: false, startCursor: null, endCursor: null },
          },
        },
      }),
    });

    const result = await fetchCustomers({ shop: "test-shop.myshopify.com", limit: 10 });
    expect(result.data).toEqual([]);
    expect(result.pagination.hasNextPage).toBe(false);
  });

  it("fetchOrders handles empty order list", async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      json: async () => ({
        data: {
          orders: {
            edges: [],
            pageInfo: { hasNextPage: false, hasPreviousPage: false, startCursor: null, endCursor: null },
          },
        },
      }),
    });

    const result = await fetchOrders({ shop: "test-shop.myshopify.com", limit: 10 });
    expect(result.data).toEqual([]);
  });

  it("fetchCustomerById returns null for non-existent customer", async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      json: async () => ({
        data: { customer: null },
      }),
    });

    const result = await fetchCustomerById({ shop: "test-shop.myshopify.com", id: "999" });
    expect(result).toBeNull();
  });

  it("fetchOrderById returns null for non-existent order", async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      json: async () => ({
        data: { order: null },
      }),
    });

    const result = await fetchOrderById({ shop: "test-shop.myshopify.com", id: "999" });
    expect(result).toBeNull();
  });

  it("fetchProductById returns null for non-existent product", async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      json: async () => ({
        data: { product: null },
      }),
    });

    const result = await fetchProductById({ shop: "test-shop.myshopify.com", id: "999" });
    expect(result).toBeNull();
  });
});

// ════════════════════════════════════════════════════════════
// RES-5: Pagination limits
// ════════════════════════════════════════════════════════════
describe("RES-5: Pagination limits", () => {
  it("fetchCustomers supports cursor-based pagination", async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      json: async () => ({
        data: {
          customers: {
            edges: [
              {
                cursor: "cursor-abc",
                node: {
                  id: "gid://shopify/Customer/1",
                  firstName: "John",
                  lastName: "Doe",
                  email: "john@example.com",
                  phone: null,
                  createdAt: "2024-01-01",
                  updatedAt: "2024-01-01",
                  numberOfOrders: "5",
                  amountSpent: { amount: "100.00", currencyCode: "USD" },
                  defaultAddress: null,
                  addresses: [],
                  tags: [],
                },
              },
            ],
            pageInfo: { hasNextPage: true, hasPreviousPage: false, startCursor: "cursor-abc", endCursor: "cursor-abc" },
          },
        },
      }),
    });

    const result = await fetchCustomers({ shop: "test-shop.myshopify.com", limit: 1, cursor: "prev-cursor" });
    expect(result.data).toHaveLength(1);
    expect(result.pagination.hasNextPage).toBe(true);
    expect(result.pagination.endCursor).toBe("cursor-abc");
  });

  it("fetchOrders respects limit parameter", async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      json: async () => ({
        data: {
          orders: {
            edges: [],
            pageInfo: { hasNextPage: false, hasPreviousPage: false, startCursor: null, endCursor: null },
          },
        },
      }),
    });

    await fetchOrders({ shop: "test-shop.myshopify.com", limit: 5 });

    // Verify the fetch was called with the query containing the limit
    expect(mockFetch).toHaveBeenCalled();
    const callArgs = mockFetch.mock.calls[0];
    const body = JSON.parse(callArgs[1].body);
    expect(body.variables.first).toBe(5);
  });
});

// ════════════════════════════════════════════════════════════
// RES-6: handleApiError – non-Error objects
// ════════════════════════════════════════════════════════════
describe("RES-6: handleApiError with non-Error objects", () => {
  it("handles string thrown as error", async () => {
    const resp = handleApiError("some string error", "/api/v1/shop");
    expect(resp.status).toBe(500);
    const body = await resp.json();
    expect(body.error).toBe("Internal Server Error");
  });

  it("handles undefined thrown as error", async () => {
    const resp = handleApiError(undefined, "/api/v1/shop");
    expect(resp.status).toBe(500);
  });

  it("handles null thrown as error", async () => {
    const resp = handleApiError(null, "/api/v1/shop");
    expect(resp.status).toBe(500);
  });
});

// ════════════════════════════════════════════════════════════
// RES-7: getShopSession – no session found
// ════════════════════════════════════════════════════════════
describe("RES-7: getShopSession when no session exists", () => {
  it("fetchShopInfo throws 502 when no offline session found", async () => {
    mockDb.session.findFirst.mockResolvedValue(null);

    try {
      await fetchShopInfo({ shop: "no-session-shop.myshopify.com" });
      expect.unreachable("Should have thrown");
    } catch (error) {
      expect(error).toBeInstanceOf(Response);
      expect((error as Response).status).toBe(502);
    }
  });
});
