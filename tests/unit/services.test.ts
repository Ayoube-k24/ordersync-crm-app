import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  MOCK_SHOP_RESPONSE,
  MOCK_CUSTOMERS_RESPONSE,
  MOCK_CUSTOMER_BY_ID_RESPONSE,
  MOCK_ORDERS_RESPONSE,
  MOCK_ORDER_BY_ID_RESPONSE,
  MOCK_PRODUCTS_RESPONSE,
  MOCK_PRODUCT_BY_ID_RESPONSE,
  MOCK_INVENTORY_RESPONSE,
  MOCK_LOCATIONS_RESPONSE,
  MOCK_GRAPHQL_ERROR_RESPONSE,
} from "../mocks/shopify-graphql";

// ── Mock db ───────────────────────────────────────────────
const mockDb = vi.hoisted(() => {
  const fn = vi.fn;
  const mockCrud = () => ({
    findMany: fn().mockResolvedValue([]),
    findFirst: fn().mockResolvedValue(null),
    findUnique: fn().mockResolvedValue(null),
    create: fn().mockResolvedValue({ id: "mock-id" }),
    update: fn().mockResolvedValue({ id: "mock-id" }),
    updateMany: fn().mockResolvedValue({ count: 0 }),
    delete: fn().mockResolvedValue({ id: "mock-id" }),
    deleteMany: fn().mockResolvedValue({ count: 0 }),
    count: fn().mockResolvedValue(0),
  });
  return {
    session: mockCrud(),
    crmConnection: mockCrud(),
    apiKey: mockCrud(),
    oAuthClient: mockCrud(),
    oAuthToken: mockCrud(),
    accessLog: mockCrud(),
  };
});

vi.mock("../../app/db.server", () => ({ default: mockDb }));

vi.mock("../../app/shopify.server", () => ({
  default: {},
  apiVersion: "2025-10",
  authenticate: { admin: vi.fn(), webhook: vi.fn() },
  addDocumentResponseHeaders: vi.fn(),
  unauthenticated: {},
  login: vi.fn(),
  registerWebhooks: vi.fn(),
  sessionStorage: {},
}));

// ── Import modules under test ─────────────────────────────
const { fetchShopInfo } = await import("../../app/services/shop.server");
const { fetchCustomers, fetchCustomerById } = await import("../../app/services/customers.server");
const { fetchOrders, fetchOrderById } = await import("../../app/services/orders.server");
const { fetchProducts, fetchProductById } = await import("../../app/services/products.server");
const { fetchInventoryLevels, fetchLocations } = await import("../../app/services/inventory.server");

// ── Helper: mock global fetch ─────────────────────────────
function mockFetch(responseBody: unknown, ok = true) {
  const mockResponse = {
    ok,
    json: vi.fn().mockResolvedValue(responseBody),
    status: ok ? 200 : 500,
  };
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(mockResponse));
}

const MOCK_SESSION = {
  id: "sess-1",
  shop: "test-shop.myshopify.com",
  accessToken: "shpat_test123",
  isOnline: false,
};

// ── Reset mocks ───────────────────────────────────────────
beforeEach(() => {
  vi.clearAllMocks();
  vi.unstubAllGlobals();
  // getShopSession needs session.findFirst to return a valid session
  mockDb.session.findFirst.mockResolvedValue(MOCK_SESSION);
});

// ════════════════════════════════════════════════════════════
// 3.1 Shop Service
// ════════════════════════════════════════════════════════════
describe("fetchShopInfo", () => {
  it("returns shop data on success", async () => {
    mockFetch(MOCK_SHOP_RESPONSE);
    const result = await fetchShopInfo({ shop: "test-shop.myshopify.com" });
    expect(result.data).toBeDefined();
    expect(result.data.name).toBe("Test Store");
    expect(result.data.email).toBe("owner@test-shop.com");
    expect(result.data.myshopifyDomain).toBe("test-shop.myshopify.com");
  });

  it("sends correct GraphQL request headers", async () => {
    mockFetch(MOCK_SHOP_RESPONSE);
    await fetchShopInfo({ shop: "test-shop.myshopify.com" });

    const fetchCall = vi.mocked(fetch).mock.calls[0];
    expect(fetchCall[0]).toContain("test-shop.myshopify.com");
    expect(fetchCall[0]).toContain("/admin/api/");
    expect(fetchCall[0]).toContain("/graphql.json");
    expect((fetchCall[1] as any).headers["X-Shopify-Access-Token"]).toBe("shpat_test123");
    expect((fetchCall[1] as any).method).toBe("POST");
  });

  it("throws on GraphQL errors", async () => {
    mockFetch(MOCK_GRAPHQL_ERROR_RESPONSE);
    await expect(
      fetchShopInfo({ shop: "test-shop.myshopify.com" }),
    ).rejects.toThrow("doesn't exist on type");
  });

  it("throws 502 when no session exists", async () => {
    mockDb.session.findFirst.mockResolvedValue(null);
    try {
      await fetchShopInfo({ shop: "nonexistent.myshopify.com" });
      expect.unreachable("should have thrown");
    } catch (err) {
      expect(err).toBeInstanceOf(Response);
      expect((err as Response).status).toBe(502);
    }
  });
});

// ════════════════════════════════════════════════════════════
// 3.2 Customers Service
// ════════════════════════════════════════════════════════════
describe("fetchCustomers", () => {
  it("returns paginated customers with flattened data", async () => {
    mockFetch(MOCK_CUSTOMERS_RESPONSE);
    const result = await fetchCustomers({ shop: "test-shop.myshopify.com" });

    expect(result.data).toHaveLength(1);
    expect(result.data[0].firstName).toBe("John");
    expect(result.data[0].email).toBe("john@example.com");
    // flattenCustomer transforms
    expect(result.data[0].ordersCount).toBe("5");
    expect(result.data[0].totalSpent).toBe("450.00 USD");
    expect(result.data[0].amountSpent).toBeDefined();
    // pagination
    expect(result.pagination.hasNextPage).toBe(false);
    expect(result.pagination.endCursor).toBe("cursor_c1");
  });

  it("clamps limit between 1 and 250", async () => {
    mockFetch(MOCK_CUSTOMERS_RESPONSE);

    // limit too high
    await fetchCustomers({ shop: "test-shop.myshopify.com", limit: 999 });
    let body = JSON.parse((vi.mocked(fetch).mock.calls[0][1] as any).body);
    expect(body.variables.first).toBe(250);

    vi.mocked(fetch).mockClear();
    mockFetch(MOCK_CUSTOMERS_RESPONSE);

    // limit too low
    await fetchCustomers({ shop: "test-shop.myshopify.com", limit: 0 });
    body = JSON.parse((vi.mocked(fetch).mock.calls[0][1] as any).body);
    expect(body.variables.first).toBe(1);
  });

  it("passes cursor and query variables", async () => {
    mockFetch(MOCK_CUSTOMERS_RESPONSE);
    await fetchCustomers({
      shop: "test-shop.myshopify.com",
      cursor: "abc123",
      query: "email:john@*",
    });

    const body = JSON.parse((vi.mocked(fetch).mock.calls[0][1] as any).body);
    expect(body.variables.after).toBe("abc123");
    expect(body.variables.query).toBe("email:john@*");
  });

  it("throws on GraphQL errors", async () => {
    mockFetch(MOCK_GRAPHQL_ERROR_RESPONSE);
    await expect(
      fetchCustomers({ shop: "test-shop.myshopify.com" }),
    ).rejects.toThrow();
  });
});

describe("fetchCustomerById", () => {
  it("returns customer with orders when found", async () => {
    mockFetch(MOCK_CUSTOMER_BY_ID_RESPONSE);
    const result = await fetchCustomerById({
      shop: "test-shop.myshopify.com",
      id: "gid://shopify/Customer/1001",
    });

    expect(result).not.toBeNull();
    expect(result!.data.firstName).toBe("John");
    expect(result!.data.ordersCount).toBe("5");
  });

  it("prepends gid:// if raw numeric ID given", async () => {
    mockFetch(MOCK_CUSTOMER_BY_ID_RESPONSE);
    await fetchCustomerById({ shop: "test-shop.myshopify.com", id: "1001" });

    const body = JSON.parse((vi.mocked(fetch).mock.calls[0][1] as any).body);
    expect(body.variables.id).toBe("gid://shopify/Customer/1001");
  });

  it("returns null when customer not found", async () => {
    mockFetch({ data: { customer: null } });
    const result = await fetchCustomerById({
      shop: "test-shop.myshopify.com",
      id: "9999",
    });
    expect(result).toBeNull();
  });
});

// ════════════════════════════════════════════════════════════
// 3.3 Orders Service
// ════════════════════════════════════════════════════════════
describe("fetchOrders", () => {
  it("returns paginated orders", async () => {
    mockFetch(MOCK_ORDERS_RESPONSE);
    const result = await fetchOrders({ shop: "test-shop.myshopify.com" });

    expect(result.data).toHaveLength(1);
    expect(result.data[0].name).toBe("#1001");
    expect(result.data[0].displayFinancialStatus).toBe("PAID");
    expect(result.data[0].customer.email).toBe("john@example.com");
    expect(result.pagination.hasNextPage).toBe(false);
    expect(result.meta.limit).toBe(50); // default
  });

  it("clamps limit between 1 and 250", async () => {
    mockFetch(MOCK_ORDERS_RESPONSE);
    await fetchOrders({ shop: "test-shop.myshopify.com", limit: 500 });
    const body = JSON.parse((vi.mocked(fetch).mock.calls[0][1] as any).body);
    expect(body.variables.first).toBe(250);
  });

  it("passes cursor and query variables", async () => {
    mockFetch(MOCK_ORDERS_RESPONSE);
    await fetchOrders({
      shop: "test-shop.myshopify.com",
      cursor: "order_cursor",
      query: "financial_status:paid",
    });
    const body = JSON.parse((vi.mocked(fetch).mock.calls[0][1] as any).body);
    expect(body.variables.after).toBe("order_cursor");
    expect(body.variables.query).toBe("financial_status:paid");
  });

  it("throws on GraphQL errors", async () => {
    mockFetch(MOCK_GRAPHQL_ERROR_RESPONSE);
    await expect(
      fetchOrders({ shop: "test-shop.myshopify.com" }),
    ).rejects.toThrow();
  });
});

describe("fetchOrderById", () => {
  it("returns order with fulfillments and refunds", async () => {
    mockFetch(MOCK_ORDER_BY_ID_RESPONSE);
    const result = await fetchOrderById({
      shop: "test-shop.myshopify.com",
      id: "gid://shopify/Order/2001",
    });

    expect(result).not.toBeNull();
    expect(result!.data.name).toBe("#1001");
    expect(result!.data.fulfillments).toHaveLength(1);
    expect(result!.data.fulfillments[0].status).toBe("SUCCESS");
  });

  it("prepends gid:// if raw numeric ID given", async () => {
    mockFetch(MOCK_ORDER_BY_ID_RESPONSE);
    await fetchOrderById({ shop: "test-shop.myshopify.com", id: "2001" });
    const body = JSON.parse((vi.mocked(fetch).mock.calls[0][1] as any).body);
    expect(body.variables.id).toBe("gid://shopify/Order/2001");
  });

  it("returns null when order not found", async () => {
    mockFetch({ data: { order: null } });
    const result = await fetchOrderById({
      shop: "test-shop.myshopify.com",
      id: "9999",
    });
    expect(result).toBeNull();
  });
});

// ════════════════════════════════════════════════════════════
// 3.4 Products Service
// ════════════════════════════════════════════════════════════
describe("fetchProducts", () => {
  it("returns paginated products with flattened variants/images/collections", async () => {
    mockFetch(MOCK_PRODUCTS_RESPONSE);
    const result = await fetchProducts({ shop: "test-shop.myshopify.com" });

    expect(result.data).toHaveLength(1);
    const product = result.data[0];
    expect(product.title).toBe("T-Shirt");
    expect(product.handle).toBe("t-shirt");

    // images flattened from edges
    expect(Array.isArray(product.images)).toBe(true);
    expect(product.images[0].url).toBe("https://cdn.shopify.com/img.jpg");

    // variants flattened with weight
    expect(Array.isArray(product.variants)).toBe(true);
    expect(product.variants[0].sku).toBe("TSH-001");
    expect(product.variants[0].weight).toBe(0.3);
    expect(product.variants[0].weightUnit).toBe("KILOGRAMS");

    // collections flattened from edges
    expect(Array.isArray(product.collections)).toBe(true);
    expect(product.collections[0].title).toBe("Summer Collection");

    // pagination
    expect(result.pagination.hasNextPage).toBe(false);
  });

  it("clamps limit between 1 and 250", async () => {
    mockFetch(MOCK_PRODUCTS_RESPONSE);
    await fetchProducts({ shop: "test-shop.myshopify.com", limit: -5 });
    const body = JSON.parse((vi.mocked(fetch).mock.calls[0][1] as any).body);
    expect(body.variables.first).toBe(1);
  });

  it("throws on GraphQL errors", async () => {
    mockFetch(MOCK_GRAPHQL_ERROR_RESPONSE);
    await expect(
      fetchProducts({ shop: "test-shop.myshopify.com" }),
    ).rejects.toThrow();
  });
});

describe("fetchProductById", () => {
  it("returns product with flattened variants, images, collections", async () => {
    mockFetch(MOCK_PRODUCT_BY_ID_RESPONSE);
    const result = await fetchProductById({
      shop: "test-shop.myshopify.com",
      id: "gid://shopify/Product/5001",
    });

    expect(result).not.toBeNull();
    expect(result!.data.title).toBe("T-Shirt");
    expect(result!.data.seo).toBeDefined();
    expect(Array.isArray(result!.data.images)).toBe(true);
    expect(Array.isArray(result!.data.variants)).toBe(true);
    expect(Array.isArray(result!.data.collections)).toBe(true);
  });

  it("prepends gid:// if raw numeric ID given", async () => {
    mockFetch(MOCK_PRODUCT_BY_ID_RESPONSE);
    await fetchProductById({ shop: "test-shop.myshopify.com", id: "5001" });
    const body = JSON.parse((vi.mocked(fetch).mock.calls[0][1] as any).body);
    expect(body.variables.id).toBe("gid://shopify/Product/5001");
  });

  it("returns null when product not found", async () => {
    mockFetch({ data: { product: null } });
    const result = await fetchProductById({
      shop: "test-shop.myshopify.com",
      id: "9999",
    });
    expect(result).toBeNull();
  });
});

// ════════════════════════════════════════════════════════════
// 3.5 Inventory Service
// ════════════════════════════════════════════════════════════
describe("fetchInventoryLevels", () => {
  it("returns locations with flattened inventory levels", async () => {
    mockFetch(MOCK_INVENTORY_RESPONSE);
    const result = await fetchInventoryLevels({ shop: "test-shop.myshopify.com" });

    expect(result.data).toHaveLength(1);
    const loc = result.data[0];
    expect(loc.location.name).toBe("Main Warehouse");
    expect(loc.location.isActive).toBe(true);

    // inventory levels flattened
    expect(loc.inventoryLevels).toHaveLength(1);
    expect(loc.inventoryLevels[0].available).toBe(25);
    expect(loc.inventoryLevels[0].committed).toBe(5);
    expect(loc.inventoryLevels[0].onHand).toBe(30);
    expect(loc.inventoryLevels[0].item.sku).toBe("TSH-001");

    // pagination per location
    expect(loc.pagination.hasNextPage).toBe(false);
  });

  it("clamps limit between 1 and 250", async () => {
    mockFetch(MOCK_INVENTORY_RESPONSE);
    await fetchInventoryLevels({ shop: "test-shop.myshopify.com", limit: 1000 });
    const body = JSON.parse((vi.mocked(fetch).mock.calls[0][1] as any).body);
    expect(body.variables.first).toBe(250);
  });

  it("throws on GraphQL errors", async () => {
    mockFetch(MOCK_GRAPHQL_ERROR_RESPONSE);
    await expect(
      fetchInventoryLevels({ shop: "test-shop.myshopify.com" }),
    ).rejects.toThrow();
  });
});

describe("fetchLocations", () => {
  it("returns locations list", async () => {
    mockFetch(MOCK_LOCATIONS_RESPONSE);
    const result = await fetchLocations({ shop: "test-shop.myshopify.com" });

    expect(result.data).toHaveLength(1);
    expect(result.data[0].name).toBe("Main Warehouse");
    expect(result.data[0].isActive).toBe(true);
    expect(result.data[0].fulfillsOnlineOrders).toBe(true);
  });

  it("throws on GraphQL errors", async () => {
    mockFetch(MOCK_GRAPHQL_ERROR_RESPONSE);
    await expect(
      fetchLocations({ shop: "test-shop.myshopify.com" }),
    ).rejects.toThrow();
  });
});
