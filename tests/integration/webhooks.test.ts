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
  admin: vi.fn(),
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

// ── Import webhook handlers ───────────────────────────────
const { action: appUninstalled } = await import("../../app/routes/webhooks.app.uninstalled");
const { action: shopRedact } = await import("../../app/routes/webhooks.shop.redact");
const { action: customersRedact } = await import("../../app/routes/webhooks.customers.redact");
const { action: customersDataRequest } = await import("../../app/routes/webhooks.customers.data_request");
const { action: scopesUpdate } = await import("../../app/routes/webhooks.app.scopes_update");

// ── Helpers ───────────────────────────────────────────────
function makeWebhookArgs() {
  return {
    request: new Request("http://localhost/webhooks/app/uninstalled", { method: "POST" }),
    params: {},
    context: {},
  } as any;
}

beforeEach(() => {
  vi.clearAllMocks();
});

// ════════════════════════════════════════════════════════════
// APP UNINSTALLED
// ════════════════════════════════════════════════════════════
describe("webhooks.app.uninstalled", () => {
  it("deletes sessions on uninstall when session exists", async () => {
    mockAuthenticate.webhook.mockResolvedValue({
      shop: "test-shop.myshopify.com",
      session: { id: "sess-1", shop: "test-shop.myshopify.com" },
      topic: "APP_UNINSTALLED",
    });

    const response = await appUninstalled(makeWebhookArgs());

    expect(response.status).toBe(200);
    expect(mockDb.session.deleteMany).toHaveBeenCalledWith({
      where: { shop: "test-shop.myshopify.com" },
    });
  });

  it("does not delete sessions when session is null", async () => {
    mockAuthenticate.webhook.mockResolvedValue({
      shop: "test-shop.myshopify.com",
      session: null,
      topic: "APP_UNINSTALLED",
    });

    const response = await appUninstalled(makeWebhookArgs());

    expect(response.status).toBe(200);
    expect(mockDb.session.deleteMany).not.toHaveBeenCalled();
  });

  it("returns 500 when authenticate.webhook fails", async () => {
    mockAuthenticate.webhook.mockRejectedValue(new Error("Invalid HMAC"));

    const response = await appUninstalled(makeWebhookArgs());

    expect(response.status).toBe(500);
  });
});

// ════════════════════════════════════════════════════════════
// SHOP REDACT (GDPR)
// ════════════════════════════════════════════════════════════
describe("webhooks.shop.redact", () => {
  it("deletes sessions for the shop", async () => {
    mockAuthenticate.webhook.mockResolvedValue({
      shop: "test-shop.myshopify.com",
      topic: "SHOP_REDACT",
    });

    const response = await shopRedact(makeWebhookArgs());

    expect(response.status).toBe(200);
    expect(mockDb.session.deleteMany).toHaveBeenCalledWith({
      where: { shop: "test-shop.myshopify.com" },
    });
  });

  it("returns 500 on auth failure", async () => {
    mockAuthenticate.webhook.mockRejectedValue(new Error("Bad signature"));

    const response = await shopRedact(makeWebhookArgs());

    expect(response.status).toBe(500);
  });
});

// ════════════════════════════════════════════════════════════
// CUSTOMERS REDACT (GDPR)
// ════════════════════════════════════════════════════════════
describe("webhooks.customers.redact", () => {
  it("acknowledges with 200 (no customer data stored)", async () => {
    mockAuthenticate.webhook.mockResolvedValue({
      shop: "test-shop.myshopify.com",
      topic: "CUSTOMERS_REDACT",
    });

    const response = await customersRedact(makeWebhookArgs());

    expect(response.status).toBe(200);
    // No DB deletes since app is read-only
    expect(mockDb.session.deleteMany).not.toHaveBeenCalled();
  });

  it("returns 500 on auth failure", async () => {
    mockAuthenticate.webhook.mockRejectedValue(new Error("Unauthorized"));

    const response = await customersRedact(makeWebhookArgs());

    expect(response.status).toBe(500);
  });
});

// ════════════════════════════════════════════════════════════
// CUSTOMERS DATA REQUEST (GDPR)
// ════════════════════════════════════════════════════════════
describe("webhooks.customers.data_request", () => {
  it("acknowledges with 200 (no customer data beyond sessions)", async () => {
    mockAuthenticate.webhook.mockResolvedValue({
      shop: "test-shop.myshopify.com",
      topic: "CUSTOMERS_DATA_REQUEST",
    });

    const response = await customersDataRequest(makeWebhookArgs());

    expect(response.status).toBe(200);
  });

  it("returns 500 on auth failure", async () => {
    mockAuthenticate.webhook.mockRejectedValue(new Error("Unauthorized"));

    const response = await customersDataRequest(makeWebhookArgs());

    expect(response.status).toBe(500);
  });
});

// ════════════════════════════════════════════════════════════
// APP SCOPES UPDATE
// ════════════════════════════════════════════════════════════
describe("webhooks.app.scopes_update", () => {
  it("updates session scopes when session exists", async () => {
    mockAuthenticate.webhook.mockResolvedValue({
      shop: "test-shop.myshopify.com",
      session: { id: "sess-1" },
      topic: "APP_SCOPES_UPDATE",
      payload: { current: ["read_products", "write_orders"] },
    });

    const response = await scopesUpdate(makeWebhookArgs());

    expect(response.status).toBe(200);
    expect(mockDb.session.update).toHaveBeenCalledWith({
      where: { id: "sess-1" },
      data: { scope: "read_products,write_orders" },
    });
  });

  it("does not update session when no session", async () => {
    mockAuthenticate.webhook.mockResolvedValue({
      shop: "test-shop.myshopify.com",
      session: null,
      topic: "APP_SCOPES_UPDATE",
      payload: { current: ["read_products"] },
    });

    const response = await scopesUpdate(makeWebhookArgs());

    expect(response.status).toBe(200);
    expect(mockDb.session.update).not.toHaveBeenCalled();
  });

  it("returns 500 on auth failure", async () => {
    mockAuthenticate.webhook.mockRejectedValue(new Error("Bad HMAC"));

    const response = await scopesUpdate(makeWebhookArgs());

    expect(response.status).toBe(500);
  });
});
