import { describe, it, expect, vi, beforeEach } from "vitest";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";

// ── Hoisted mocks ─────────────────────────────────────────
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

import {
  authenticateApiRequest,
  requireScope,
  handleApiError,
  generateApiKey,
  generateOAuthCredentials,
  generateAccessToken,
  generateRefreshToken,
  getShopSession,
  jsonResponse,
  errorResponse,
} from "../../app/lib/api-auth.server";

beforeEach(() => {
  vi.clearAllMocks();
});

// ════════════════════════════════════════════════════════════
// SEC-1: Authentication – missing/invalid credentials
// ════════════════════════════════════════════════════════════
describe("SEC-1: Authentication enforcement", () => {
  it("rejects request with no auth headers", async () => {
    const request = new Request("http://localhost/api/v1/shop", { method: "GET" });

    try {
      await authenticateApiRequest(request);
      expect.unreachable("Should have thrown");
    } catch (error) {
      expect(error).toBeInstanceOf(Response);
      const resp = error as Response;
      expect(resp.status).toBe(401);
      const body = await resp.json();
      expect(body.error).toBe("Unauthorized");
    }
  });

  it("rejects invalid API key (no matching prefix)", async () => {
    mockDb.apiKey.findMany.mockResolvedValue([]);
    const request = new Request("http://localhost/api/v1/shop", {
      method: "GET",
      headers: { "X-Api-Key": "osk_invalid_key_here" },
    });

    try {
      await authenticateApiRequest(request);
      expect.unreachable("Should have thrown");
    } catch (error) {
      expect(error).toBeInstanceOf(Response);
      expect((error as Response).status).toBe(401);
    }
  });

  it("rejects expired API key", async () => {
    const keyHash = await bcrypt.hash("osk_validkey123456789012", 4);
    mockDb.apiKey.findMany.mockResolvedValue([
      {
        id: "k1",
        keyHash,
        keyPrefix: "osk_vali",
        isActive: true,
        scopes: "read:customers",
        shop: "test.myshopify.com",
        connectionId: "c1",
        expiresAt: new Date("2020-01-01"), // expired
        connection: { status: "active" },
      },
    ]);

    const request = new Request("http://localhost/api/v1/shop", {
      method: "GET",
      headers: { "X-Api-Key": "osk_validkey123456789012" },
    });

    try {
      await authenticateApiRequest(request);
      expect.unreachable("Should have thrown");
    } catch (error) {
      expect((error as Response).status).toBe(401);
    }
  });

  it("rejects API key for inactive connection", async () => {
    const keyHash = await bcrypt.hash("osk_validkey123456789012", 4);
    mockDb.apiKey.findMany.mockResolvedValue([
      {
        id: "k1",
        keyHash,
        keyPrefix: "osk_vali",
        isActive: true,
        scopes: "read:customers",
        shop: "test.myshopify.com",
        connectionId: "c1",
        expiresAt: null,
        connection: { status: "inactive" },
      },
    ]);

    const request = new Request("http://localhost/api/v1/shop", {
      method: "GET",
      headers: { "X-Api-Key": "osk_validkey123456789012" },
    });

    try {
      await authenticateApiRequest(request);
      expect.unreachable("Should have thrown");
    } catch (error) {
      expect((error as Response).status).toBe(401);
    }
  });

  it("rejects malformed Bearer token", async () => {
    const request = new Request("http://localhost/api/v1/shop", {
      method: "GET",
      headers: { Authorization: "Bearer not-a-valid-jwt" },
    });

    try {
      await authenticateApiRequest(request);
      expect.unreachable("Should have thrown");
    } catch (error) {
      expect((error as Response).status).toBe(401);
    }
  });

  it("rejects expired JWT token", async () => {
    const JWT_SECRET = process.env.ORDERSYNC_JWT_SECRET || "ordersync-default-secret-change-me";
    const expiredToken = jwt.sign(
      { sub: "t1", shop: "test.myshopify.com", connectionId: "c1", scopes: "read:customers" },
      JWT_SECRET,
      { expiresIn: -10 }, // already expired
    );

    const request = new Request("http://localhost/api/v1/shop", {
      method: "GET",
      headers: { Authorization: `Bearer ${expiredToken}` },
    });

    try {
      await authenticateApiRequest(request);
      expect.unreachable("Should have thrown");
    } catch (error) {
      expect((error as Response).status).toBe(401);
    }
  });
});

// ════════════════════════════════════════════════════════════
// SEC-2: Method enforcement (GET only)
// ════════════════════════════════════════════════════════════
describe("SEC-2: HTTP method enforcement", () => {
  it.each(["POST", "PUT", "DELETE", "PATCH"])("rejects %s requests", async (method) => {
    const request = new Request("http://localhost/api/v1/shop", {
      method,
      headers: { "X-Api-Key": "osk_anykey" },
    });

    try {
      await authenticateApiRequest(request);
      expect.unreachable("Should have thrown");
    } catch (error) {
      expect(error).toBeInstanceOf(Response);
      const resp = error as Response;
      expect(resp.status).toBe(405);
      expect(resp.headers.get("Allow")).toBe("GET");
      const body = await resp.json();
      expect(body.error).toBe("Method Not Allowed");
    }
  });
});

// ════════════════════════════════════════════════════════════
// SEC-3: Scope enforcement
// ════════════════════════════════════════════════════════════
describe("SEC-3: Scope enforcement", () => {
  it("throws 403 when scope is missing", () => {
    const auth = { shop: "test.myshopify.com", connectionId: "c1", scopes: ["read:customers"] };

    expect(() => requireScope(auth, "read:orders")).toThrow();

    try {
      requireScope(auth, "read:orders");
    } catch (error) {
      expect(error).toBeInstanceOf(Response);
      const resp = error as Response;
      expect(resp.status).toBe(403);
    }
  });

  it("allows when scope is present", () => {
    const auth = { shop: "test.myshopify.com", connectionId: "c1", scopes: ["read:customers", "read:orders"] };
    expect(() => requireScope(auth, "read:customers")).not.toThrow();
  });

  it("is strict – partial scope name doesn't match", () => {
    const auth = { shop: "test.myshopify.com", connectionId: "c1", scopes: ["read:customer"] };
    expect(() => requireScope(auth, "read:customers")).toThrow();
  });
});

// ════════════════════════════════════════════════════════════
// SEC-4: Error response safety – no internal detail leaks
// ════════════════════════════════════════════════════════════
describe("SEC-4: Error response safety (no leaks)", () => {
  it("does not expose internal error message for unknown errors", () => {
    const resp = handleApiError(new Error("DB connection string: postgres://user:pass@host/db"), "/api/v1/shop");
    expect(resp).toBeInstanceOf(Response);
    expect(resp.status).toBe(500);
  });

  it("maps GraphQL schema errors to 502 without raw details", async () => {
    const resp = handleApiError(new Error("Field 'invalidField' doesn't exist on type 'Shop'"), "/api/v1/shop");
    expect(resp.status).toBe(502);
    const body = await resp.json();
    expect(body.error).toBe("Service Error");
    expect(body.message).not.toContain("invalidField");
    expect(body.message).not.toContain("Shop");
  });

  it("maps network errors to 503 without raw details", async () => {
    const resp = handleApiError(new Error("connect ETIMEDOUT 1.2.3.4:443"), "/api/v1/shop");
    expect(resp.status).toBe(503);
    const body = await resp.json();
    expect(body.error).toBe("Service Unavailable");
    expect(body.message).not.toContain("ETIMEDOUT");
    expect(body.message).not.toContain("1.2.3.4");
  });

  it("re-throws Response errors (auth/scope) as-is", () => {
    const authError = new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401 });
    try {
      handleApiError(authError, "/api/v1/shop");
      expect.unreachable("Should have thrown");
    } catch (thrown) {
      expect(thrown).toBe(authError);
      expect(thrown).toBeInstanceOf(Response);
    }
  });

  it("generic server error for random exceptions", async () => {
    const resp = handleApiError(new Error("something weird happened"), "/api/v1/shop");
    expect(resp.status).toBe(500);
    const body = await resp.json();
    expect(body.error).toBe("Internal Server Error");
    expect(body.message).not.toContain("something weird");
  });
});

// ════════════════════════════════════════════════════════════
// SEC-5: Bcrypt usage – keys are hashed, not stored raw
// ════════════════════════════════════════════════════════════
describe("SEC-5: Credential generation & hashing", () => {
  it("generateApiKey returns a hashed key that verifies against the raw key", async () => {
    const { rawKey, keyHash, keyPrefix } = await generateApiKey();

    expect(rawKey).toMatch(/^osk_/);
    expect(keyPrefix).toBe(rawKey.substring(0, 8));
    expect(keyHash).not.toBe(rawKey);
    expect(await bcrypt.compare(rawKey, keyHash)).toBe(true);
  });

  it("generateOAuthCredentials returns hashed secret", async () => {
    const { clientId, clientSecret, clientSecretHash } = await generateOAuthCredentials();

    expect(clientId).toMatch(/^osc_/);
    expect(clientSecret).toMatch(/^oss_/);
    expect(clientSecretHash).not.toBe(clientSecret);
    expect(await bcrypt.compare(clientSecret, clientSecretHash)).toBe(true);
  });

  it("generateAccessToken creates a valid JWT with 1h expiry", () => {
    const payload = { sub: "t1", shop: "test.myshopify.com", connectionId: "c1", scopes: "read:customers" };
    const { accessToken, expiresAt } = generateAccessToken(payload);

    const decoded = jwt.decode(accessToken) as any;
    expect(decoded.shop).toBe("test.myshopify.com");
    expect(decoded.scopes).toBe("read:customers");

    // Expires roughly 1 hour from now
    const diff = expiresAt.getTime() - Date.now();
    expect(diff).toBeGreaterThan(3500 * 1000);
    expect(diff).toBeLessThanOrEqual(3600 * 1000);
  });

  it("generateRefreshToken returns an opaque token with prefix", async () => {
    const token = await generateRefreshToken();
    expect(token).toMatch(/^osr_/);
    expect(token.length).toBeGreaterThan(30);
  });
});

// ════════════════════════════════════════════════════════════
// SEC-6: getShopSession – 502 when no session
// ════════════════════════════════════════════════════════════
describe("SEC-6: getShopSession", () => {
  it("throws 502 when no offline session exists", async () => {
    mockDb.session.findFirst.mockResolvedValue(null);

    try {
      await getShopSession("no-session.myshopify.com");
      expect.unreachable("Should have thrown");
    } catch (error) {
      expect(error).toBeInstanceOf(Response);
      const resp = error as Response;
      expect(resp.status).toBe(502);
      const body = await resp.json();
      expect(body.error).toBe("Shop Not Found");
    }
  });

  it("returns session when found", async () => {
    mockDb.session.findFirst.mockResolvedValue({
      id: "sess-1",
      shop: "test.myshopify.com",
      accessToken: "shpat_xxx",
    });

    const session = await getShopSession("test.myshopify.com");
    expect(session.shop).toBe("test.myshopify.com");
  });
});

// ════════════════════════════════════════════════════════════
// SEC-7: Response helpers
// ════════════════════════════════════════════════════════════
describe("SEC-7: Response helpers", () => {
  it("jsonResponse sets correct headers", async () => {
    const resp = jsonResponse({ ok: true });
    expect(resp.status).toBe(200);
    expect(resp.headers.get("Content-Type")).toBe("application/json");
    expect(resp.headers.get("X-Powered-By")).toBe("OrderSync CRM API");
    const body = await resp.json();
    expect(body.ok).toBe(true);
  });

  it("errorResponse includes error and message", async () => {
    const resp = errorResponse("Bad Request", "Missing param", 400);
    expect(resp.status).toBe(400);
    const body = await resp.json();
    expect(body.error).toBe("Bad Request");
    expect(body.message).toBe("Missing param");
  });
});

// ════════════════════════════════════════════════════════════
// SEC-8: Access logging on auth attempts
// ════════════════════════════════════════════════════════════
describe("SEC-8: Access logging", () => {
  it("logs 405 for non-GET methods", async () => {
    const request = new Request("http://localhost/api/v1/shop", { method: "POST" });

    try {
      await authenticateApiRequest(request);
    } catch {
      // expected
    }

    expect(mockDb.accessLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: 405,
          method: "POST",
          endpoint: "/api/v1/shop",
        }),
      }),
    );
  });

  it("logs 401 for missing credentials", async () => {
    const request = new Request("http://localhost/api/v1/customers", { method: "GET" });

    try {
      await authenticateApiRequest(request);
    } catch {
      // expected
    }

    expect(mockDb.accessLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: 401,
          endpoint: "/api/v1/customers",
        }),
      }),
    );
  });
});
