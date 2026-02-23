import { describe, it, expect, vi, beforeEach } from "vitest";

// ── Hoisted mocks ─────────────────────────────────────────
const mockAuth = vi.hoisted(() => ({
  authenticateApiRequest: vi.fn(),
  requireScope: vi.fn(),
  jsonResponse: vi.fn((data: unknown, status = 200) =>
    new Response(JSON.stringify(data), {
      status,
      headers: { "Content-Type": "application/json", "X-Powered-By": "OrderSync CRM API" },
    }),
  ),
  errorResponse: vi.fn((error: string, message: string, status: number) =>
    new Response(JSON.stringify({ error, message }), {
      status,
      headers: { "Content-Type": "application/json" },
    }),
  ),
  handleApiError: vi.fn((error: unknown, _endpoint: string) => {
    if (error instanceof Response) throw error;
    return new Response(JSON.stringify({ error: "Internal Server Error" }), { status: 500 });
  }),
  getShopSession: vi.fn(),
  generateApiKey: vi.fn(),
  generateOAuthCredentials: vi.fn(),
  generateAccessToken: vi.fn(),
  generateRefreshToken: vi.fn(),
}));

const mockShopService = vi.hoisted(() => ({
  fetchShopInfo: vi.fn(),
}));

const mockCustomersService = vi.hoisted(() => ({
  fetchCustomers: vi.fn(),
  fetchCustomerById: vi.fn(),
}));

const mockOrdersService = vi.hoisted(() => ({
  fetchOrders: vi.fn(),
  fetchOrderById: vi.fn(),
}));

const mockProductsService = vi.hoisted(() => ({
  fetchProducts: vi.fn(),
  fetchProductById: vi.fn(),
}));

const mockInventoryService = vi.hoisted(() => ({
  fetchInventoryLevels: vi.fn(),
  fetchLocations: vi.fn(),
}));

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

vi.mock("../../app/lib/api-auth.server", () => mockAuth);
vi.mock("../../app/services/shop.server", () => mockShopService);
vi.mock("../../app/services/customers.server", () => mockCustomersService);
vi.mock("../../app/services/orders.server", () => mockOrdersService);
vi.mock("../../app/services/products.server", () => mockProductsService);
vi.mock("../../app/services/inventory.server", () => mockInventoryService);

// ── Import route loaders ──────────────────────────────────
const { loader: shopLoader } = await import("../../app/routes/api.v1.shop");
const { loader: customersLoader } = await import("../../app/routes/api.v1.customers");
const { loader: customerByIdLoader } = await import("../../app/routes/api.v1.customers.$id");
const { loader: ordersLoader } = await import("../../app/routes/api.v1.orders");
const { loader: orderByIdLoader } = await import("../../app/routes/api.v1.orders.$id");
const { loader: productsLoader } = await import("../../app/routes/api.v1.products");
const { loader: productByIdLoader } = await import("../../app/routes/api.v1.products.$id");
const { loader: inventoryLoader } = await import("../../app/routes/api.v1.inventory");

// ── Helpers ────────────────────────────────────────────────
const AUTH_RESULT = {
  shop: "test-shop.myshopify.com",
  connectionId: "conn-1",
  apiKeyId: "key-1",
  scopes: ["read:customers", "read:orders", "read:products", "read:inventory"],
};

function makeLoaderArgs(url: string, params: Record<string, string> = {}) {
  return {
    request: new Request(url, { method: "GET" }),
    params,
    context: {},
  };
}

// ── Reset mocks ───────────────────────────────────────────
beforeEach(() => {
  vi.clearAllMocks();
  mockAuth.authenticateApiRequest.mockResolvedValue(AUTH_RESULT);
  mockAuth.requireScope.mockImplementation(() => {});
  // Restore the real implementations of jsonResponse / errorResponse / handleApiError
  mockAuth.jsonResponse.mockImplementation((data: unknown, status = 200) =>
    new Response(JSON.stringify(data), {
      status,
      headers: { "Content-Type": "application/json", "X-Powered-By": "OrderSync CRM API" },
    }),
  );
  mockAuth.errorResponse.mockImplementation((error: string, message: string, status: number) =>
    new Response(JSON.stringify({ error, message }), {
      status,
      headers: { "Content-Type": "application/json" },
    }),
  );
  mockAuth.handleApiError.mockImplementation((error: unknown) => {
    if (error instanceof Response) throw error;
    return new Response(JSON.stringify({ error: "Internal Server Error" }), { status: 500 });
  });
});

// ════════════════════════════════════════════════════════════
// 4.1 GET /api/v1/shop
// ════════════════════════════════════════════════════════════
describe("GET /api/v1/shop", () => {
  it("returns shop info on success", async () => {
    mockShopService.fetchShopInfo.mockResolvedValue({ data: { name: "Test Store" } });

    const res = await shopLoader(makeLoaderArgs("http://localhost/api/v1/shop") as any);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.data.name).toBe("Test Store");
  });

  it("calls requireScope with read:products", async () => {
    mockShopService.fetchShopInfo.mockResolvedValue({ data: {} });
    await shopLoader(makeLoaderArgs("http://localhost/api/v1/shop") as any);
    expect(mockAuth.requireScope).toHaveBeenCalledWith(AUTH_RESULT, "read:products");
  });

  it("returns error when auth fails", async () => {
    const authError = new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401 });
    mockAuth.authenticateApiRequest.mockRejectedValue(authError);

    try {
      await shopLoader(makeLoaderArgs("http://localhost/api/v1/shop") as any);
    } catch (err) {
      expect(err).toBeInstanceOf(Response);
      expect((err as Response).status).toBe(401);
    }
  });
});

// ════════════════════════════════════════════════════════════
// 4.2 GET /api/v1/customers
// ════════════════════════════════════════════════════════════
describe("GET /api/v1/customers", () => {
  it("returns customers on success with default params", async () => {
    const mockResult = {
      data: [{ firstName: "John" }],
      pagination: { hasNextPage: false },
      meta: { limit: 50 },
    };
    mockCustomersService.fetchCustomers.mockResolvedValue(mockResult);

    const res = await customersLoader(
      makeLoaderArgs("http://localhost/api/v1/customers") as any,
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.data).toHaveLength(1);
    expect(mockCustomersService.fetchCustomers).toHaveBeenCalledWith({
      shop: "test-shop.myshopify.com",
      limit: 50,
      cursor: undefined,
      query: undefined,
    });
  });

  it("passes limit, cursor, query from URL params", async () => {
    mockCustomersService.fetchCustomers.mockResolvedValue({ data: [], pagination: {}, meta: {} });

    await customersLoader(
      makeLoaderArgs("http://localhost/api/v1/customers?limit=10&cursor=abc&query=email:test") as any,
    );
    expect(mockCustomersService.fetchCustomers).toHaveBeenCalledWith({
      shop: "test-shop.myshopify.com",
      limit: 10,
      cursor: "abc",
      query: "email:test",
    });
  });

  it("calls requireScope with read:customers", async () => {
    mockCustomersService.fetchCustomers.mockResolvedValue({ data: [] });
    await customersLoader(makeLoaderArgs("http://localhost/api/v1/customers") as any);
    expect(mockAuth.requireScope).toHaveBeenCalledWith(AUTH_RESULT, "read:customers");
  });
});

// ════════════════════════════════════════════════════════════
// 4.3 GET /api/v1/customers/:id
// ════════════════════════════════════════════════════════════
describe("GET /api/v1/customers/:id", () => {
  it("returns customer when found", async () => {
    mockCustomersService.fetchCustomerById.mockResolvedValue({ data: { firstName: "John" } });

    const res = await customerByIdLoader(
      makeLoaderArgs("http://localhost/api/v1/customers/1001", { id: "1001" }) as any,
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.data.firstName).toBe("John");
  });

  it("returns 404 when customer not found", async () => {
    mockCustomersService.fetchCustomerById.mockResolvedValue(null);

    const res = await customerByIdLoader(
      makeLoaderArgs("http://localhost/api/v1/customers/9999", { id: "9999" }) as any,
    );
    expect(res.status).toBe(404);
    const body = await res.json();
    expect(body.error).toBe("Not Found");
  });

  it("returns 400 when no ID provided", async () => {
    const res = await customerByIdLoader(
      makeLoaderArgs("http://localhost/api/v1/customers/", {}) as any,
    );
    expect(res.status).toBe(400);
  });
});

// ════════════════════════════════════════════════════════════
// 4.4 GET /api/v1/orders
// ════════════════════════════════════════════════════════════
describe("GET /api/v1/orders", () => {
  it("returns orders on success", async () => {
    const mockResult = {
      data: [{ name: "#1001" }],
      pagination: { hasNextPage: false },
      meta: { limit: 50 },
    };
    mockOrdersService.fetchOrders.mockResolvedValue(mockResult);

    const res = await ordersLoader(
      makeLoaderArgs("http://localhost/api/v1/orders") as any,
    );
    expect(res.status).toBe(200);
    expect(mockAuth.requireScope).toHaveBeenCalledWith(AUTH_RESULT, "read:orders");
  });

  it("passes limit, cursor, query from URL params", async () => {
    mockOrdersService.fetchOrders.mockResolvedValue({ data: [], pagination: {}, meta: {} });

    await ordersLoader(
      makeLoaderArgs("http://localhost/api/v1/orders?limit=25&cursor=xyz&query=status:open") as any,
    );
    expect(mockOrdersService.fetchOrders).toHaveBeenCalledWith({
      shop: "test-shop.myshopify.com",
      limit: 25,
      cursor: "xyz",
      query: "status:open",
    });
  });
});

// ════════════════════════════════════════════════════════════
// 4.5 GET /api/v1/orders/:id
// ════════════════════════════════════════════════════════════
describe("GET /api/v1/orders/:id", () => {
  it("returns order when found", async () => {
    mockOrdersService.fetchOrderById.mockResolvedValue({ data: { name: "#1001" } });

    const res = await orderByIdLoader(
      makeLoaderArgs("http://localhost/api/v1/orders/2001", { id: "2001" }) as any,
    );
    expect(res.status).toBe(200);
  });

  it("returns 404 when order not found", async () => {
    mockOrdersService.fetchOrderById.mockResolvedValue(null);

    const res = await orderByIdLoader(
      makeLoaderArgs("http://localhost/api/v1/orders/9999", { id: "9999" }) as any,
    );
    expect(res.status).toBe(404);
  });

  it("returns 400 when no ID provided", async () => {
    const res = await orderByIdLoader(
      makeLoaderArgs("http://localhost/api/v1/orders/", {}) as any,
    );
    expect(res.status).toBe(400);
  });
});

// ════════════════════════════════════════════════════════════
// 4.6 GET /api/v1/products
// ════════════════════════════════════════════════════════════
describe("GET /api/v1/products", () => {
  it("returns products on success", async () => {
    mockProductsService.fetchProducts.mockResolvedValue({
      data: [{ title: "T-Shirt" }],
      pagination: { hasNextPage: false },
      meta: { limit: 50 },
    });

    const res = await productsLoader(
      makeLoaderArgs("http://localhost/api/v1/products") as any,
    );
    expect(res.status).toBe(200);
    expect(mockAuth.requireScope).toHaveBeenCalledWith(AUTH_RESULT, "read:products");
  });

  it("passes limit, cursor, query from URL params", async () => {
    mockProductsService.fetchProducts.mockResolvedValue({ data: [], pagination: {}, meta: {} });

    await productsLoader(
      makeLoaderArgs("http://localhost/api/v1/products?limit=5&cursor=pc&query=title:shirt") as any,
    );
    expect(mockProductsService.fetchProducts).toHaveBeenCalledWith({
      shop: "test-shop.myshopify.com",
      limit: 5,
      cursor: "pc",
      query: "title:shirt",
    });
  });
});

// ════════════════════════════════════════════════════════════
// 4.7 GET /api/v1/products/:id
// ════════════════════════════════════════════════════════════
describe("GET /api/v1/products/:id", () => {
  it("returns product when found", async () => {
    mockProductsService.fetchProductById.mockResolvedValue({ data: { title: "T-Shirt" } });

    const res = await productByIdLoader(
      makeLoaderArgs("http://localhost/api/v1/products/5001", { id: "5001" }) as any,
    );
    expect(res.status).toBe(200);
  });

  it("returns 404 when product not found", async () => {
    mockProductsService.fetchProductById.mockResolvedValue(null);

    const res = await productByIdLoader(
      makeLoaderArgs("http://localhost/api/v1/products/9999", { id: "9999" }) as any,
    );
    expect(res.status).toBe(404);
  });

  it("returns 400 when no ID provided", async () => {
    const res = await productByIdLoader(
      makeLoaderArgs("http://localhost/api/v1/products/", {}) as any,
    );
    expect(res.status).toBe(400);
  });
});

// ════════════════════════════════════════════════════════════
// 4.8 GET /api/v1/inventory
// ════════════════════════════════════════════════════════════
describe("GET /api/v1/inventory", () => {
  it("returns inventory levels on success", async () => {
    mockInventoryService.fetchInventoryLevels.mockResolvedValue({
      data: [{ location: { name: "Warehouse" }, inventoryLevels: [] }],
      meta: { limit: 50 },
    });

    const res = await inventoryLoader(
      makeLoaderArgs("http://localhost/api/v1/inventory") as any,
    );
    expect(res.status).toBe(200);
    expect(mockAuth.requireScope).toHaveBeenCalledWith(AUTH_RESULT, "read:inventory");
  });

  it("passes limit and cursor from URL params", async () => {
    mockInventoryService.fetchInventoryLevels.mockResolvedValue({ data: [], meta: {} });

    await inventoryLoader(
      makeLoaderArgs("http://localhost/api/v1/inventory?limit=100&cursor=inv_c") as any,
    );
    expect(mockInventoryService.fetchInventoryLevels).toHaveBeenCalledWith({
      shop: "test-shop.myshopify.com",
      limit: 100,
      cursor: "inv_c",
    });
  });

  it("handles service errors gracefully", async () => {
    mockInventoryService.fetchInventoryLevels.mockRejectedValue(new Error("GraphQL failure"));

    const res = await inventoryLoader(
      makeLoaderArgs("http://localhost/api/v1/inventory") as any,
    );
    expect(res.status).toBe(500);
  });
});
