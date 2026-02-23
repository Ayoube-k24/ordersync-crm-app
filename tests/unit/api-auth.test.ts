import { describe, it, expect, vi, beforeEach } from "vitest";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";

// ── Create mock db with vi.hoisted so it's available for vi.mock ──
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

// ── Now import the module under test (after mocks are registered) ──
const {
  authenticateApiRequest,
  requireScope,
  getShopSession,
  handleApiError,
  jsonResponse,
  errorResponse,
  generateApiKey,
  generateOAuthCredentials,
  generateAccessToken,
  generateRefreshToken,
} = await import("../../app/lib/api-auth.server");

// ── Helpers ────────────────────────────────────────────────
function makeRequest(
  method = "GET",
  headers: Record<string, string> = {},
  url = "http://localhost/api/v1/shop",
) {
  return new Request(url, { method, headers });
}

const JWT_SECRET = "ordersync-default-secret-change-me";

// ── Reset mocks before each test ──────────────────────────
beforeEach(() => {
  vi.clearAllMocks();
  // Restore default resolved values after clearAllMocks wipes them
  mockDb.accessLog.create.mockResolvedValue({ id: "log-1" });
  mockDb.apiKey.findMany.mockResolvedValue([]);
  mockDb.apiKey.update.mockResolvedValue({ id: "mock-id" });
  mockDb.oAuthToken.findUnique.mockResolvedValue(null);
  mockDb.session.findFirst.mockResolvedValue(null);
});

// ════════════════════════════════════════════════════════════
// 1.1 authenticateApiRequest
// ════════════════════════════════════════════════════════════
describe("authenticateApiRequest", () => {
  it("rejects non-GET methods with 405", async () => {
    for (const method of ["POST", "PUT", "DELETE", "PATCH"]) {
      const req = makeRequest(method, { "X-Api-Key": "osk_test1234" });
      try {
        await authenticateApiRequest(req);
        expect.unreachable("should have thrown");
      } catch (err) {
        expect(err).toBeInstanceOf(Response);
        const res = err as Response;
        expect(res.status).toBe(405);
        const body = await res.json();
        expect(body.error).toBe("Method Not Allowed");
      }
    }
  });

  it("rejects requests without any credentials with 401", async () => {
    const req = makeRequest("GET");
    try {
      await authenticateApiRequest(req);
      expect.unreachable("should have thrown");
    } catch (err) {
      expect(err).toBeInstanceOf(Response);
      const res = err as Response;
      expect(res.status).toBe(401);
      const body = await res.json();
      expect(body.error).toBe("Unauthorized");
    }
  });

  it("authenticates with a valid API Key", async () => {
    const rawKey = "osk_abcd1234test5678";
    const keyHash = await bcrypt.hash(rawKey, 12);
    const keyPrefix = rawKey.substring(0, 8);

    mockDb.apiKey.findMany.mockResolvedValue([
      {
        id: "key-1",
        keyHash,
        keyPrefix,
        shop: "test-shop.myshopify.com",
        scopes: "read:customers,read:orders",
        isActive: true,
        expiresAt: null,
        connectionId: "conn-1",
        connection: { id: "conn-1", status: "active" },
      },
    ]);

    const req = makeRequest("GET", { "X-Api-Key": rawKey });
    const result = await authenticateApiRequest(req);

    expect(result.shop).toBe("test-shop.myshopify.com");
    expect(result.connectionId).toBe("conn-1");
    expect(result.apiKeyId).toBe("key-1");
    expect(result.scopes).toEqual(["read:customers", "read:orders"]);
    // Verify lastUsedAt updated
    expect(mockDb.apiKey.update).toHaveBeenCalledWith({
      where: { id: "key-1" },
      data: { lastUsedAt: expect.any(Date) },
    });
  });

  it("rejects an invalid API Key with 401", async () => {
    mockDb.apiKey.findMany.mockResolvedValue([
      {
        id: "key-1",
        keyHash: await bcrypt.hash("osk_differentkey1234", 12),
        keyPrefix: "osk_diff",
        shop: "test-shop.myshopify.com",
        scopes: "read:customers",
        isActive: true,
        expiresAt: null,
        connectionId: "conn-1",
        connection: { id: "conn-1", status: "active" },
      },
    ]);

    const req = makeRequest("GET", { "X-Api-Key": "osk_wrongkey12345678" });
    try {
      await authenticateApiRequest(req);
      expect.unreachable("should have thrown");
    } catch (err) {
      expect(err).toBeInstanceOf(Response);
      expect((err as Response).status).toBe(401);
    }
  });

  it("rejects an expired API Key", async () => {
    const rawKey = "osk_expd1234test5678";
    const keyHash = await bcrypt.hash(rawKey, 12);

    mockDb.apiKey.findMany.mockResolvedValue([
      {
        id: "key-1",
        keyHash,
        keyPrefix: rawKey.substring(0, 8),
        shop: "test-shop.myshopify.com",
        scopes: "read:customers",
        isActive: true,
        expiresAt: new Date(Date.now() - 86400000), // expired yesterday
        connectionId: "conn-1",
        connection: { id: "conn-1", status: "active" },
      },
    ]);

    const req = makeRequest("GET", { "X-Api-Key": rawKey });
    try {
      await authenticateApiRequest(req);
      expect.unreachable("should have thrown");
    } catch (err) {
      expect(err).toBeInstanceOf(Response);
      expect((err as Response).status).toBe(401);
    }
  });

  it("rejects API Key with inactive connection", async () => {
    const rawKey = "osk_inac1234test5678";
    const keyHash = await bcrypt.hash(rawKey, 12);

    mockDb.apiKey.findMany.mockResolvedValue([
      {
        id: "key-1",
        keyHash,
        keyPrefix: rawKey.substring(0, 8),
        shop: "test-shop.myshopify.com",
        scopes: "read:customers",
        isActive: true,
        expiresAt: null,
        connectionId: "conn-1",
        connection: { id: "conn-1", status: "inactive" },
      },
    ]);

    const req = makeRequest("GET", { "X-Api-Key": rawKey });
    try {
      await authenticateApiRequest(req);
      expect.unreachable("should have thrown");
    } catch (err) {
      expect(err).toBeInstanceOf(Response);
      expect((err as Response).status).toBe(401);
    }
  });

  it("authenticates with a valid Bearer JWT token", async () => {
    const tokenPayload = {
      sub: "oauth-token-1",
      shop: "test-shop.myshopify.com",
      connectionId: "conn-2",
      scopes: "read:products,read:inventory",
    };
    const accessToken = jwt.sign(tokenPayload, JWT_SECRET, { expiresIn: 3600 });

    mockDb.oAuthToken.findUnique.mockResolvedValue({
      id: "oauth-token-1",
      accessToken,
      expiresAt: new Date(Date.now() + 3600000),
      client: {
        id: "client-1",
        isActive: true,
        connection: { id: "conn-2", status: "active" },
      },
    });

    const req = makeRequest("GET", { Authorization: `Bearer ${accessToken}` });
    const result = await authenticateApiRequest(req);

    expect(result.shop).toBe("test-shop.myshopify.com");
    expect(result.connectionId).toBe("conn-2");
    expect(result.scopes).toEqual(["read:products", "read:inventory"]);
  });

  it("rejects an expired Bearer token", async () => {
    const tokenPayload = {
      sub: "oauth-token-1",
      shop: "test-shop.myshopify.com",
      connectionId: "conn-2",
      scopes: "read:products",
    };
    const accessToken = jwt.sign(tokenPayload, JWT_SECRET, { expiresIn: -10 });

    const req = makeRequest("GET", { Authorization: `Bearer ${accessToken}` });
    try {
      await authenticateApiRequest(req);
      expect.unreachable("should have thrown");
    } catch (err) {
      expect(err).toBeInstanceOf(Response);
      expect((err as Response).status).toBe(401);
    }
  });

  it("rejects Bearer token with inactive OAuth client", async () => {
    const tokenPayload = {
      sub: "oauth-token-1",
      shop: "test-shop.myshopify.com",
      connectionId: "conn-2",
      scopes: "read:products",
    };
    const accessToken = jwt.sign(tokenPayload, JWT_SECRET, { expiresIn: 3600 });

    mockDb.oAuthToken.findUnique.mockResolvedValue({
      id: "oauth-token-1",
      accessToken,
      expiresAt: new Date(Date.now() + 3600000),
      client: {
        id: "client-1",
        isActive: false,
        connection: { id: "conn-2", status: "active" },
      },
    });

    const req = makeRequest("GET", { Authorization: `Bearer ${accessToken}` });
    try {
      await authenticateApiRequest(req);
      expect.unreachable("should have thrown");
    } catch (err) {
      expect(err).toBeInstanceOf(Response);
      expect((err as Response).status).toBe(401);
    }
  });

  it("logs access for every request", async () => {
    const req = makeRequest("GET");
    try {
      await authenticateApiRequest(req);
    } catch {
      // expected 401
    }
    expect(mockDb.accessLog.create).toHaveBeenCalled();
  });
});

// ════════════════════════════════════════════════════════════
// 1.2 requireScope
// ════════════════════════════════════════════════════════════
describe("requireScope", () => {
  it("does not throw when scope is present", () => {
    const auth = {
      shop: "test.myshopify.com",
      connectionId: "c1",
      scopes: ["read:orders", "read:customers"],
    };
    expect(() => requireScope(auth, "read:orders")).not.toThrow();
  });

  it("throws 403 when scope is missing", () => {
    const auth = {
      shop: "test.myshopify.com",
      connectionId: "c1",
      scopes: ["read:orders"],
    };
    try {
      requireScope(auth, "read:customers");
      expect.unreachable("should have thrown");
    } catch (err) {
      expect(err).toBeInstanceOf(Response);
      const res = err as Response;
      expect(res.status).toBe(403);
    }
  });
});

// ════════════════════════════════════════════════════════════
// 1.3 getShopSession
// ════════════════════════════════════════════════════════════
describe("getShopSession", () => {
  it("returns session when found", async () => {
    const mockSession = {
      id: "sess-1",
      shop: "test-shop.myshopify.com",
      accessToken: "shpat_test123",
      isOnline: false,
    };
    mockDb.session.findFirst.mockResolvedValue(mockSession);

    const result = await getShopSession("test-shop.myshopify.com");
    expect(result).toEqual(mockSession);
  });

  it("throws 502 when no session is found", async () => {
    mockDb.session.findFirst.mockResolvedValue(null);

    try {
      await getShopSession("nonexistent.myshopify.com");
      expect.unreachable("should have thrown");
    } catch (err) {
      expect(err).toBeInstanceOf(Response);
      expect((err as Response).status).toBe(502);
    }
  });
});

// ════════════════════════════════════════════════════════════
// 1.4 handleApiError
// ════════════════════════════════════════════════════════════
describe("handleApiError", () => {
  it("re-throws Response errors as-is", () => {
    const responseError = new Response("test", { status: 403 });
    expect(() => handleApiError(responseError, "/test")).toThrow();
  });

  it("returns 502 for GraphQL errors", () => {
    const error = new Error(
      "Field 'nonExistent' doesn't exist on type 'Shop'",
    );
    const res = handleApiError(error, "/test");
    expect(res.status).toBe(502);
  });

  it("returns 503 for network errors", () => {
    for (const msg of ["ETIMEDOUT", "ECONNREFUSED", "fetch failed"]) {
      const error = new Error(msg);
      const res = handleApiError(error, "/test");
      expect(res.status).toBe(503);
    }
  });

  it("returns 500 for unknown errors without leaking internals", async () => {
    const error = new Error("super secret internal error");
    const res = handleApiError(error, "/test");
    expect(res.status).toBe(500);
    const body = await res.json();
    expect(body.message).not.toContain("super secret");
    expect(body.message).toBe(
      "An unexpected error occurred while processing the request.",
    );
  });
});

// ════════════════════════════════════════════════════════════
// 1.5 Credential generation
// ════════════════════════════════════════════════════════════
describe("generateApiKey", () => {
  it("generates key with osk_ prefix and valid bcrypt hash", async () => {
    const { rawKey, keyHash, keyPrefix } = await generateApiKey();

    expect(rawKey).toMatch(/^osk_/);
    expect(keyPrefix).toBe(rawKey.substring(0, 8));
    expect(keyPrefix.length).toBe(8);
    const isValid = await bcrypt.compare(rawKey, keyHash);
    expect(isValid).toBe(true);
  });
});

describe("generateOAuthCredentials", () => {
  it("generates clientId with osc_ prefix and clientSecret with oss_ prefix", async () => {
    const { clientId, clientSecret, clientSecretHash } =
      await generateOAuthCredentials();

    expect(clientId).toMatch(/^osc_/);
    expect(clientSecret).toMatch(/^oss_/);
    const isValid = await bcrypt.compare(clientSecret, clientSecretHash);
    expect(isValid).toBe(true);
  });
});

describe("generateAccessToken", () => {
  it("generates a valid JWT token expiring in 1 hour", () => {
    const { accessToken, expiresAt } = generateAccessToken({
      sub: "token-1",
      shop: "test.myshopify.com",
      connectionId: "conn-1",
      scopes: "read:orders",
    });

    const decoded = jwt.verify(accessToken, JWT_SECRET) as any;
    expect(decoded.sub).toBe("token-1");
    expect(decoded.shop).toBe("test.myshopify.com");
    expect(decoded.scopes).toBe("read:orders");

    // expiresAt should be roughly 1 hour from now
    const diffMs = expiresAt.getTime() - Date.now();
    expect(diffMs).toBeGreaterThan(3500000);
    expect(diffMs).toBeLessThanOrEqual(3600000);
  });
});

describe("generateRefreshToken", () => {
  it("generates token with osr_ prefix", async () => {
    const token = await generateRefreshToken();
    expect(token).toMatch(/^osr_/);
    expect(token.length).toBeGreaterThan(10);
  });
});

// ════════════════════════════════════════════════════════════
// jsonResponse / errorResponse helpers
// ════════════════════════════════════════════════════════════
describe("jsonResponse", () => {
  it("returns JSON with correct headers", async () => {
    const res = jsonResponse({ data: "test" });
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("application/json");
    expect(res.headers.get("X-Powered-By")).toBe("OrderSync CRM API");
    const body = await res.json();
    expect(body.data).toBe("test");
  });

  it("supports custom status codes", () => {
    const res = jsonResponse({ error: "test" }, 201);
    expect(res.status).toBe(201);
  });
});

describe("errorResponse", () => {
  it("returns error JSON with correct status", async () => {
    const res = errorResponse("Not Found", "Item not found", 404);
    expect(res.status).toBe(404);
    const body = await res.json();
    expect(body.error).toBe("Not Found");
    expect(body.message).toBe("Item not found");
  });
});
