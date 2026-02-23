import { describe, it, expect, vi, beforeEach } from "vitest";

// ── Hoisted mocks ─────────────────────────────────────────
const mockOAuth = vi.hoisted(() => ({
  validateAuthorizationRequest: vi.fn(),
  generateAuthorizationCode: vi.fn(),
  exchangeCodeForTokens: vi.fn(),
  refreshAccessToken: vi.fn(),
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
    session: mockCrud(), crmConnection: mockCrud(), apiKey: mockCrud(),
    oAuthClient: mockCrud(), oAuthToken: mockCrud(), accessLog: mockCrud(),
  };
});

vi.mock("../../app/db.server", () => ({ default: mockDb }));
vi.mock("../../app/shopify.server", () => ({
  default: {}, apiVersion: "2025-10",
  authenticate: { admin: vi.fn(), webhook: vi.fn() },
  addDocumentResponseHeaders: vi.fn(), unauthenticated: {},
  login: vi.fn(), registerWebhooks: vi.fn(), sessionStorage: {},
}));
vi.mock("../../app/lib/oauth.server", () => mockOAuth);
// Mock react-router's useLoaderData for the authorize route's component
vi.mock("react-router", async () => {
  const actual = await vi.importActual("react-router");
  return { ...actual, useLoaderData: vi.fn() };
});

// ── Import route handlers ─────────────────────────────────
const { loader: authorizeLoader, action: authorizeAction } = await import(
  "../../app/routes/api.oauth.authorize"
);
const { action: tokenAction } = await import("../../app/routes/api.oauth.token");

// ── Helpers ───────────────────────────────────────────────
const VALID_CLIENT = {
  id: "client-db-1",
  clientId: "osc_testclient",
  scopes: "read:customers,read:orders",
  redirectUri: "https://crm.example.com/callback",
  isActive: true,
  shop: "test-shop.myshopify.com",
  connectionId: "conn-1",
};

const VALID_CONNECTION = {
  id: "conn-1",
  name: "Test CRM",
  type: "hubspot",
  status: "active",
  shop: "test-shop.myshopify.com",
};

beforeEach(() => {
  vi.clearAllMocks();
});

// ════════════════════════════════════════════════════════════
// 5.1 GET /api/oauth/authorize (loader)
// ════════════════════════════════════════════════════════════
describe("GET /api/oauth/authorize", () => {
  it("returns valid=true for valid authorization request", async () => {
    mockOAuth.validateAuthorizationRequest.mockResolvedValue({
      client: VALID_CLIENT,
      requestedScopes: ["read:customers", "read:orders"],
      connection: VALID_CONNECTION,
    });

    const result = await authorizeLoader({
      request: new Request(
        "http://localhost/api/oauth/authorize?client_id=osc_testclient&redirect_uri=https://crm.example.com/callback&response_type=code&state=xyz",
      ),
      params: {},
      context: {},
    } as any);

    expect(result.valid).toBe(true);
    expect(result.clientName).toBe("Test CRM");
    expect(result.scopes).toEqual(["read:customers", "read:orders"]);
    expect(result.state).toBe("xyz");
    expect(result.error).toBeNull();
  });

  it("returns valid=false with error for invalid request", async () => {
    mockOAuth.validateAuthorizationRequest.mockRejectedValue(
      new Error("Invalid client_id"),
    );

    const result = await authorizeLoader({
      request: new Request(
        "http://localhost/api/oauth/authorize?client_id=osc_bad&redirect_uri=https://crm.example.com/callback&response_type=code",
      ),
      params: {},
      context: {},
    } as any);

    expect(result.valid).toBe(false);
    expect(result.error).toBe("Invalid client_id");
  });
});

// ════════════════════════════════════════════════════════════
// 5.2 POST /api/oauth/authorize (action) — approve/deny
// ════════════════════════════════════════════════════════════
describe("POST /api/oauth/authorize", () => {
  it("redirects with auth code when approved", async () => {
    mockOAuth.validateAuthorizationRequest.mockResolvedValue({
      client: VALID_CLIENT,
      requestedScopes: ["read:customers"],
      connection: VALID_CONNECTION,
    });
    mockOAuth.generateAuthorizationCode.mockReturnValue("osc_testcode123");

    const formData = new FormData();
    formData.append("client_id", "osc_testclient");
    formData.append("redirect_uri", "https://crm.example.com/callback");
    formData.append("state", "xyz");
    formData.append("scope", "read:customers");
    formData.append("approved", "true");

    const res = await authorizeAction({
      request: new Request("http://localhost/api/oauth/authorize", {
        method: "POST",
        body: formData,
      }),
      params: {},
      context: {},
    } as any);

    expect(res.status).toBe(302);
    const location = res.headers.get("Location")!;
    const url = new URL(location);
    expect(url.searchParams.get("code")).toBe("osc_testcode123");
    expect(url.searchParams.get("state")).toBe("xyz");
  });

  it("redirects with error=access_denied when denied", async () => {
    const formData = new FormData();
    formData.append("client_id", "osc_testclient");
    formData.append("redirect_uri", "https://crm.example.com/callback");
    formData.append("state", "xyz");
    formData.append("scope", "read:customers");
    formData.append("approved", "false");

    const res = await authorizeAction({
      request: new Request("http://localhost/api/oauth/authorize", {
        method: "POST",
        body: formData,
      }),
      params: {},
      context: {},
    } as any);

    expect(res.status).toBe(302);
    const location = res.headers.get("Location")!;
    const url = new URL(location);
    expect(url.searchParams.get("error")).toBe("access_denied");
    expect(url.searchParams.get("state")).toBe("xyz");
  });

  it("redirects with server_error if validation fails on approve", async () => {
    mockOAuth.validateAuthorizationRequest.mockRejectedValue(
      new Error("Client disabled"),
    );

    const formData = new FormData();
    formData.append("client_id", "osc_testclient");
    formData.append("redirect_uri", "https://crm.example.com/callback");
    formData.append("state", "abc");
    formData.append("scope", "read:customers");
    formData.append("approved", "true");

    const res = await authorizeAction({
      request: new Request("http://localhost/api/oauth/authorize", {
        method: "POST",
        body: formData,
      }),
      params: {},
      context: {},
    } as any);

    expect(res.status).toBe(302);
    const location = res.headers.get("Location")!;
    const url = new URL(location);
    expect(url.searchParams.get("error")).toBe("server_error");
    expect(url.searchParams.get("error_description")).toBe("Client disabled");
  });
});

// ════════════════════════════════════════════════════════════
// 5.3 POST /api/oauth/token — authorization_code grant
// ════════════════════════════════════════════════════════════
describe("POST /api/oauth/token (authorization_code)", () => {
  it("returns tokens on valid code exchange (JSON body)", async () => {
    mockOAuth.exchangeCodeForTokens.mockResolvedValue({
      access_token: "jwt_access",
      token_type: "Bearer",
      expires_in: 3600,
      refresh_token: "osr_refresh",
      scope: "read:customers",
    });

    const res = await tokenAction({
      request: new Request("http://localhost/api/oauth/token", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          grant_type: "authorization_code",
          code: "osc_testcode",
          client_id: "osc_testclient",
          client_secret: "oss_secret",
          redirect_uri: "https://crm.example.com/callback",
        }),
      }),
      params: {},
      context: {},
    } as any);

    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    const body = await res.json();
    expect(body.access_token).toBe("jwt_access");
    expect(body.token_type).toBe("Bearer");
    expect(body.refresh_token).toBe("osr_refresh");
  });

  it("returns tokens via form-urlencoded body", async () => {
    mockOAuth.exchangeCodeForTokens.mockResolvedValue({
      access_token: "jwt_access",
      token_type: "Bearer",
      expires_in: 3600,
      refresh_token: "osr_refresh",
      scope: "read:customers",
    });

    const formData = new URLSearchParams();
    formData.append("grant_type", "authorization_code");
    formData.append("code", "osc_testcode");
    formData.append("client_id", "osc_testclient");
    formData.append("client_secret", "oss_secret");
    formData.append("redirect_uri", "https://crm.example.com/callback");

    const res = await tokenAction({
      request: new Request("http://localhost/api/oauth/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: formData.toString(),
      }),
      params: {},
      context: {},
    } as any);

    expect(res.status).toBe(200);
  });

  it("returns 400 when grant_type is missing", async () => {
    const res = await tokenAction({
      request: new Request("http://localhost/api/oauth/token", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      }),
      params: {},
      context: {},
    } as any);

    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toBe("invalid_request");
  });

  it("returns 400 when required params missing for authorization_code", async () => {
    const res = await tokenAction({
      request: new Request("http://localhost/api/oauth/token", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ grant_type: "authorization_code", code: "osc_test" }),
      }),
      params: {},
      context: {},
    } as any);

    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toBe("invalid_request");
  });

  it("returns 400 with invalid_grant on exchange error", async () => {
    mockOAuth.exchangeCodeForTokens.mockRejectedValue(
      new Error("Invalid or expired authorization code"),
    );

    const res = await tokenAction({
      request: new Request("http://localhost/api/oauth/token", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          grant_type: "authorization_code",
          code: "osc_expired",
          client_id: "osc_testclient",
          client_secret: "oss_secret",
          redirect_uri: "https://crm.example.com/callback",
        }),
      }),
      params: {},
      context: {},
    } as any);

    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toBe("invalid_grant");
  });

  it("rejects unsupported grant_type", async () => {
    const res = await tokenAction({
      request: new Request("http://localhost/api/oauth/token", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ grant_type: "implicit" }),
      }),
      params: {},
      context: {},
    } as any);

    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toBe("unsupported_grant_type");
  });
});

// ════════════════════════════════════════════════════════════
// 5.4 POST /api/oauth/token — refresh_token grant
// ════════════════════════════════════════════════════════════
describe("POST /api/oauth/token (refresh_token)", () => {
  it("returns new tokens on valid refresh", async () => {
    mockOAuth.refreshAccessToken.mockResolvedValue({
      access_token: "jwt_new_access",
      token_type: "Bearer",
      expires_in: 3600,
      refresh_token: "osr_new_refresh",
      scope: "read:customers",
    });

    const res = await tokenAction({
      request: new Request("http://localhost/api/oauth/token", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          grant_type: "refresh_token",
          refresh_token: "osr_oldrefresh",
          client_id: "osc_testclient",
          client_secret: "oss_secret",
        }),
      }),
      params: {},
      context: {},
    } as any);

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.access_token).toBe("jwt_new_access");
    expect(body.refresh_token).toBe("osr_new_refresh");
  });

  it("returns 400 when required params missing for refresh_token", async () => {
    const res = await tokenAction({
      request: new Request("http://localhost/api/oauth/token", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ grant_type: "refresh_token", refresh_token: "osr_test" }),
      }),
      params: {},
      context: {},
    } as any);

    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toBe("invalid_request");
  });

  it("returns 400 with invalid_grant on refresh error", async () => {
    mockOAuth.refreshAccessToken.mockRejectedValue(
      new Error("Invalid refresh_token"),
    );

    const res = await tokenAction({
      request: new Request("http://localhost/api/oauth/token", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          grant_type: "refresh_token",
          refresh_token: "osr_bad",
          client_id: "osc_testclient",
          client_secret: "oss_secret",
        }),
      }),
      params: {},
      context: {},
    } as any);

    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toBe("invalid_grant");
    expect(body.error_description).toBe("Invalid refresh_token");
  });
});
