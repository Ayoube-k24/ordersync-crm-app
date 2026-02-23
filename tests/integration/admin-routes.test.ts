import { describe, it, expect, vi, beforeEach } from "vitest";

// ── Hoisted mocks ─────────────────────────────────────────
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
    session: mockCrud(), crmConnection: mockCrud(), apiKey: mockCrud(),
    oAuthClient: mockCrud(), oAuthToken: mockCrud(), accessLog: mockCrud(),
  };
});

const mockAuthenticate = vi.hoisted(() => ({
  admin: vi.fn().mockResolvedValue({
    session: { shop: "test-shop.myshopify.com", accessToken: "shpat_test" },
  }),
  webhook: vi.fn(),
}));

vi.mock("../../app/db.server", () => ({ default: mockDb }));
vi.mock("../../app/shopify.server", () => ({
  default: {},
  apiVersion: "2025-10",
  authenticate: mockAuthenticate,
  addDocumentResponseHeaders: vi.fn(),
  unauthenticated: {},
  login: vi.fn(),
  registerWebhooks: vi.fn(),
  sessionStorage: {},
}));

// ── Import route handlers ─────────────────────────────────
const { loader: dashboardLoader } = await import("../../app/routes/app._index");
const { loader: connectionsLoader, action: connectionsAction } = await import(
  "../../app/routes/app.connections._index"
);
const { loader: logsLoader } = await import("../../app/routes/app.logs");
const { loader: settingsLoader } = await import("../../app/routes/app.settings");

// ── Helpers ───────────────────────────────────────────────
function makeArgs(url = "http://localhost/app") {
  return { request: new Request(url), params: {}, context: {} } as any;
}

beforeEach(() => {
  vi.clearAllMocks();
  mockAuthenticate.admin.mockResolvedValue({
    session: { shop: "test-shop.myshopify.com", accessToken: "shpat_test" },
  });
  // Default counts
  mockDb.crmConnection.count.mockResolvedValue(3);
  mockDb.apiKey.count.mockResolvedValue(5);
  mockDb.oAuthClient.count.mockResolvedValue(2);
  mockDb.accessLog.count.mockResolvedValue(150);
  mockDb.accessLog.findMany.mockResolvedValue([]);
  mockDb.crmConnection.findMany.mockResolvedValue([]);
});

// ════════════════════════════════════════════════════════════
// 6.1 Dashboard (app._index) loader
// ════════════════════════════════════════════════════════════
describe("Dashboard loader", () => {
  it("calls authenticate.admin and returns stats", async () => {
    mockDb.crmConnection.count
      .mockResolvedValueOnce(3)   // connectionsCount
      .mockResolvedValueOnce(2);  // activeConnectionsCount
    mockDb.apiKey.count.mockResolvedValue(5);
    mockDb.oAuthClient.count.mockResolvedValue(2);
    mockDb.accessLog.count
      .mockResolvedValueOnce(150)  // totalRequests
      .mockResolvedValueOnce(140)  // successCount
      .mockResolvedValueOnce(10);  // errorCount
    mockDb.accessLog.findMany.mockResolvedValue([
      { id: "log-1", endpoint: "/api/v1/shop", status: 200, method: "GET", createdAt: new Date() },
    ]);

    const result = await dashboardLoader(makeArgs());

    expect(mockAuthenticate.admin).toHaveBeenCalled();
    expect(result.shop).toBe("test-shop.myshopify.com");
    expect(result.connectionsCount).toBe(3);
    expect(result.activeConnectionsCount).toBe(2);
    expect(result.apiKeysCount).toBe(5);
    expect(result.oauthClientsCount).toBe(2);
    expect(result.totalRequests).toBe(150);
    expect(result.recentLogs).toHaveLength(1);
  });

  it("includes appUrl in response", async () => {
    const result = await dashboardLoader(makeArgs("http://localhost/app"));
    expect(result.appUrl).toBeDefined();
    expect(typeof result.appUrl).toBe("string");
  });
});

// ════════════════════════════════════════════════════════════
// 6.2 Connections list loader + action
// ════════════════════════════════════════════════════════════
describe("Connections list loader", () => {
  it("returns connections with included relations", async () => {
    mockDb.crmConnection.findMany.mockResolvedValue([
      {
        id: "conn-1",
        name: "HubSpot CRM",
        type: "hubspot",
        status: "active",
        shop: "test-shop.myshopify.com",
        createdAt: new Date(),
        apiKeys: [{ id: "k1", keyPrefix: "osk_abcd", isActive: true, scopes: "read:customers" }],
        oauthClients: [],
        _count: { accessLogs: 42 },
      },
    ]);

    const result = await connectionsLoader(makeArgs());
    expect(result.connections).toHaveLength(1);
    expect(result.connections[0].name).toBe("HubSpot CRM");
    expect(result.connections[0].apiKeys).toHaveLength(1);
  });
});

describe("Connections list action", () => {
  it("toggles connection status", async () => {
    mockDb.crmConnection.findUnique.mockResolvedValue({
      id: "conn-1",
      status: "active",
      shop: "test-shop.myshopify.com",
    });

    const formData = new FormData();
    formData.append("_action", "toggle");
    formData.append("connectionId", "conn-1");

    await connectionsAction({
      request: new Request("http://localhost/app/connections", {
        method: "POST",
        body: formData,
      }),
      params: {},
      context: {},
    } as any);

    expect(mockDb.crmConnection.update).toHaveBeenCalledWith({
      where: { id: "conn-1" },
      data: { status: "inactive" },
    });
  });

  it("toggles inactive connection to active", async () => {
    mockDb.crmConnection.findUnique.mockResolvedValue({
      id: "conn-2",
      status: "inactive",
      shop: "test-shop.myshopify.com",
    });

    const formData = new FormData();
    formData.append("_action", "toggle");
    formData.append("connectionId", "conn-2");

    await connectionsAction({
      request: new Request("http://localhost/app/connections", {
        method: "POST",
        body: formData,
      }),
      params: {},
      context: {},
    } as any);

    expect(mockDb.crmConnection.update).toHaveBeenCalledWith({
      where: { id: "conn-2" },
      data: { status: "active" },
    });
  });

  it("rejects action for connection from another shop", async () => {
    mockDb.crmConnection.findUnique.mockResolvedValue({
      id: "conn-other",
      status: "active",
      shop: "other-shop.myshopify.com",
    });

    const formData = new FormData();
    formData.append("_action", "toggle");
    formData.append("connectionId", "conn-other");

    try {
      await connectionsAction({
        request: new Request("http://localhost/app/connections", {
          method: "POST",
          body: formData,
        }),
        params: {},
        context: {},
      } as any);
      expect.unreachable("Should have thrown");
    } catch (e: any) {
      expect(e).toBeInstanceOf(Response);
      expect(e.status).toBe(404);
    }

    // Should NOT have modified the connection
    expect(mockDb.crmConnection.update).not.toHaveBeenCalled();
  });

  it("deletes connection and all related data", async () => {
    mockDb.crmConnection.findUnique.mockResolvedValue({
      id: "conn-1",
      shop: "test-shop.myshopify.com",
      status: "active",
    });

    const formData = new FormData();
    formData.append("_action", "delete");
    formData.append("connectionId", "conn-1");

    await connectionsAction({
      request: new Request("http://localhost/app/connections", {
        method: "POST",
        body: formData,
      }),
      params: {},
      context: {},
    } as any);

    // Should delete in correct order (logs, tokens, clients, keys, connection)
    expect(mockDb.accessLog.deleteMany).toHaveBeenCalledWith({ where: { connectionId: "conn-1" } });
    expect(mockDb.oAuthToken.deleteMany).toHaveBeenCalledWith({ where: { client: { connectionId: "conn-1" } } });
    expect(mockDb.oAuthClient.deleteMany).toHaveBeenCalledWith({ where: { connectionId: "conn-1" } });
    expect(mockDb.apiKey.deleteMany).toHaveBeenCalledWith({ where: { connectionId: "conn-1" } });
    expect(mockDb.crmConnection.delete).toHaveBeenCalledWith({ where: { id: "conn-1" } });
  });
});

// ════════════════════════════════════════════════════════════
// 6.3 Logs loader
// ════════════════════════════════════════════════════════════
describe("Logs loader", () => {
  it("returns paginated logs with defaults (page 1, limit 50)", async () => {
    mockDb.accessLog.findMany.mockResolvedValue([
      { id: "log-1", endpoint: "/api/v1/shop", status: 200, method: "GET" },
    ]);
    mockDb.accessLog.count.mockResolvedValue(75);

    const result = await logsLoader(makeArgs("http://localhost/app/logs"));

    expect(result.logs).toHaveLength(1);
    expect(result.total).toBe(75);
    expect(result.page).toBe(1);
    expect(result.totalPages).toBe(2); // 75/50 = 2 pages
  });

  it("supports page parameter", async () => {
    mockDb.accessLog.findMany.mockResolvedValue([]);
    mockDb.accessLog.count.mockResolvedValue(100);

    const result = await logsLoader(makeArgs("http://localhost/app/logs?page=2"));

    expect(result.page).toBe(2);
    // Verify skip was calculated correctly
    expect(mockDb.accessLog.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ skip: 50, take: 50 }),
    );
  });
});

// ════════════════════════════════════════════════════════════
// 6.4 Settings loader
// ════════════════════════════════════════════════════════════
describe("Settings loader", () => {
  it("returns config overview with stats", async () => {
    mockDb.crmConnection.count.mockResolvedValue(3);
    mockDb.apiKey.count.mockResolvedValue(5);
    mockDb.oAuthClient.count.mockResolvedValue(2);
    mockDb.accessLog.count.mockResolvedValue(150);
    mockDb.crmConnection.findMany.mockResolvedValue([]);

    const result = await settingsLoader(makeArgs("http://localhost/app/settings"));

    expect(result.session.shop).toBe("test-shop.myshopify.com");
    expect(result.appUrl).toBeDefined();
    expect(result.connectionsCount).toBe(3);
    expect(result.activeApiKeys).toBe(5);
    expect(result.activeOAuthClients).toBe(2);
    expect(result.totalRequests).toBe(150);
  });
});
