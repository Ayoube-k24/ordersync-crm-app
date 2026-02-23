import { describe, it, expect, vi, beforeEach } from "vitest";
import bcrypt from "bcryptjs";

// ── Create mock db with vi.hoisted ────────────────────────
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

const {
  validateAuthorizationRequest,
  generateAuthorizationCode,
  exchangeCodeForTokens,
  refreshAccessToken,
} = await import("../../app/lib/oauth.server");

// ── Shared fixtures ────────────────────────────────────────
const CLIENT_SECRET_RAW = "oss_testsecret1234567890abcdef";
let CLIENT_SECRET_HASH: string;

const MOCK_CLIENT = {
  id: "client-db-1",
  clientId: "osc_testclient1234",
  clientSecret: "", // will be set in beforeAll
  scopes: "read:customers,read:orders",
  redirectUri: "https://crm.example.com/callback",
  isActive: true,
  shop: "test-shop.myshopify.com",
  connectionId: "conn-1",
  connection: {
    id: "conn-1",
    status: "active",
    shop: "test-shop.myshopify.com",
  },
};

// ── Reset mocks ───────────────────────────────────────────
beforeEach(async () => {
  vi.clearAllMocks();
  CLIENT_SECRET_HASH = await bcrypt.hash(CLIENT_SECRET_RAW, 10);
  MOCK_CLIENT.clientSecret = CLIENT_SECRET_HASH;

  mockDb.oAuthClient.findUnique.mockResolvedValue(null);
  mockDb.oAuthToken.findUnique.mockResolvedValue(null);
  mockDb.oAuthToken.create.mockResolvedValue({ id: "token-1" });
  mockDb.oAuthToken.delete.mockResolvedValue({ id: "token-1" });
});

// ════════════════════════════════════════════════════════════
// 2.1 validateAuthorizationRequest
// ════════════════════════════════════════════════════════════
describe("validateAuthorizationRequest", () => {
  it("rejects non-code response_type", async () => {
    await expect(
      validateAuthorizationRequest({
        client_id: "osc_test",
        redirect_uri: "https://crm.example.com/callback",
        response_type: "token",
      }),
    ).rejects.toThrow("Only response_type=code is supported");
  });

  it("rejects unknown client_id", async () => {
    mockDb.oAuthClient.findUnique.mockResolvedValue(null);
    await expect(
      validateAuthorizationRequest({
        client_id: "osc_nonexistent",
        redirect_uri: "https://crm.example.com/callback",
        response_type: "code",
      }),
    ).rejects.toThrow("Invalid client_id");
  });

  it("rejects inactive client", async () => {
    mockDb.oAuthClient.findUnique.mockResolvedValue({
      ...MOCK_CLIENT,
      isActive: false,
    });
    await expect(
      validateAuthorizationRequest({
        client_id: MOCK_CLIENT.clientId,
        redirect_uri: MOCK_CLIENT.redirectUri,
        response_type: "code",
      }),
    ).rejects.toThrow("OAuth client is disabled");
  });

  it("rejects inactive connection", async () => {
    mockDb.oAuthClient.findUnique.mockResolvedValue({
      ...MOCK_CLIENT,
      connection: { ...MOCK_CLIENT.connection, status: "inactive" },
    });
    await expect(
      validateAuthorizationRequest({
        client_id: MOCK_CLIENT.clientId,
        redirect_uri: MOCK_CLIENT.redirectUri,
        response_type: "code",
      }),
    ).rejects.toThrow("CRM connection is not active");
  });

  it("rejects mismatched redirect_uri", async () => {
    mockDb.oAuthClient.findUnique.mockResolvedValue(MOCK_CLIENT);
    await expect(
      validateAuthorizationRequest({
        client_id: MOCK_CLIENT.clientId,
        redirect_uri: "https://evil.example.com/callback",
        response_type: "code",
      }),
    ).rejects.toThrow("redirect_uri does not match");
  });

  it("rejects scope not allowed for client", async () => {
    mockDb.oAuthClient.findUnique.mockResolvedValue(MOCK_CLIENT);
    await expect(
      validateAuthorizationRequest({
        client_id: MOCK_CLIENT.clientId,
        redirect_uri: MOCK_CLIENT.redirectUri,
        response_type: "code",
        scope: "read:customers,read:products", // read:products not in client scopes
      }),
    ).rejects.toThrow('Scope "read:products" is not allowed');
  });

  it("succeeds with valid params and returns client + scopes", async () => {
    mockDb.oAuthClient.findUnique.mockResolvedValue(MOCK_CLIENT);
    const result = await validateAuthorizationRequest({
      client_id: MOCK_CLIENT.clientId,
      redirect_uri: MOCK_CLIENT.redirectUri,
      response_type: "code",
      scope: "read:customers",
    });

    expect(result.client).toEqual(MOCK_CLIENT);
    expect(result.requestedScopes).toEqual(["read:customers"]);
    expect(result.connection).toEqual(MOCK_CLIENT.connection);
  });

  it("defaults to all client scopes if none requested", async () => {
    mockDb.oAuthClient.findUnique.mockResolvedValue(MOCK_CLIENT);
    const result = await validateAuthorizationRequest({
      client_id: MOCK_CLIENT.clientId,
      redirect_uri: MOCK_CLIENT.redirectUri,
      response_type: "code",
    });

    expect(result.requestedScopes).toEqual(["read:customers", "read:orders"]);
  });
});

// ════════════════════════════════════════════════════════════
// 2.2 generateAuthorizationCode
// ════════════════════════════════════════════════════════════
describe("generateAuthorizationCode", () => {
  it("generates a code starting with osc_", () => {
    const code = generateAuthorizationCode({
      clientId: MOCK_CLIENT.clientId,
      scopes: "read:customers",
      redirectUri: MOCK_CLIENT.redirectUri,
      shop: "test-shop.myshopify.com",
      connectionId: "conn-1",
    });

    expect(code).toMatch(/^osc_/);
    expect(code.length).toBeGreaterThan(10);
  });

  it("generates unique codes each time", () => {
    const params = {
      clientId: MOCK_CLIENT.clientId,
      scopes: "read:customers",
      redirectUri: MOCK_CLIENT.redirectUri,
      shop: "test-shop.myshopify.com",
      connectionId: "conn-1",
    };
    const code1 = generateAuthorizationCode(params);
    const code2 = generateAuthorizationCode(params);
    expect(code1).not.toBe(code2);
  });
});

// ════════════════════════════════════════════════════════════
// 2.3 exchangeCodeForTokens
// ════════════════════════════════════════════════════════════
describe("exchangeCodeForTokens", () => {
  it("exchanges a valid code for tokens", async () => {
    // Generate a code first
    const code = generateAuthorizationCode({
      clientId: MOCK_CLIENT.clientId,
      scopes: "read:customers,read:orders",
      redirectUri: MOCK_CLIENT.redirectUri,
      shop: "test-shop.myshopify.com",
      connectionId: "conn-1",
    });

    mockDb.oAuthClient.findUnique.mockResolvedValue({
      ...MOCK_CLIENT,
      clientSecret: CLIENT_SECRET_HASH,
    });

    const result = await exchangeCodeForTokens({
      code,
      client_id: MOCK_CLIENT.clientId,
      client_secret: CLIENT_SECRET_RAW,
      redirect_uri: MOCK_CLIENT.redirectUri,
    });

    expect(result.access_token).toBeDefined();
    expect(result.token_type).toBe("Bearer");
    expect(result.expires_in).toBe(3600);
    expect(result.refresh_token).toMatch(/^osr_/);
    expect(result.scope).toBe("read:customers,read:orders");

    // Token stored in DB
    expect(mockDb.oAuthToken.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        accessToken: result.access_token,
        refreshToken: result.refresh_token,
        scopes: "read:customers,read:orders",
        clientId: MOCK_CLIENT.id,
      }),
    });
  });

  it("rejects invalid/expired code", async () => {
    await expect(
      exchangeCodeForTokens({
        code: "osc_nonexistent",
        client_id: MOCK_CLIENT.clientId,
        client_secret: CLIENT_SECRET_RAW,
        redirect_uri: MOCK_CLIENT.redirectUri,
      }),
    ).rejects.toThrow("Invalid or expired authorization code");
  });

  it("rejects mismatched client_id", async () => {
    const code = generateAuthorizationCode({
      clientId: MOCK_CLIENT.clientId,
      scopes: "read:customers",
      redirectUri: MOCK_CLIENT.redirectUri,
      shop: "test-shop.myshopify.com",
      connectionId: "conn-1",
    });

    await expect(
      exchangeCodeForTokens({
        code,
        client_id: "osc_wrong",
        client_secret: CLIENT_SECRET_RAW,
        redirect_uri: MOCK_CLIENT.redirectUri,
      }),
    ).rejects.toThrow("client_id does not match");
  });

  it("rejects mismatched redirect_uri", async () => {
    const code = generateAuthorizationCode({
      clientId: MOCK_CLIENT.clientId,
      scopes: "read:customers",
      redirectUri: MOCK_CLIENT.redirectUri,
      shop: "test-shop.myshopify.com",
      connectionId: "conn-1",
    });

    await expect(
      exchangeCodeForTokens({
        code,
        client_id: MOCK_CLIENT.clientId,
        client_secret: CLIENT_SECRET_RAW,
        redirect_uri: "https://evil.example.com/callback",
      }),
    ).rejects.toThrow("redirect_uri does not match");
  });

  it("rejects invalid client_secret", async () => {
    const code = generateAuthorizationCode({
      clientId: MOCK_CLIENT.clientId,
      scopes: "read:customers",
      redirectUri: MOCK_CLIENT.redirectUri,
      shop: "test-shop.myshopify.com",
      connectionId: "conn-1",
    });

    mockDb.oAuthClient.findUnique.mockResolvedValue({
      ...MOCK_CLIENT,
      clientSecret: CLIENT_SECRET_HASH,
    });

    await expect(
      exchangeCodeForTokens({
        code,
        client_id: MOCK_CLIENT.clientId,
        client_secret: "oss_wrongsecret",
        redirect_uri: MOCK_CLIENT.redirectUri,
      }),
    ).rejects.toThrow("Invalid client_secret");
  });

  it("code is single-use (second exchange fails)", async () => {
    const code = generateAuthorizationCode({
      clientId: MOCK_CLIENT.clientId,
      scopes: "read:customers",
      redirectUri: MOCK_CLIENT.redirectUri,
      shop: "test-shop.myshopify.com",
      connectionId: "conn-1",
    });

    mockDb.oAuthClient.findUnique.mockResolvedValue({
      ...MOCK_CLIENT,
      clientSecret: CLIENT_SECRET_HASH,
    });

    // First exchange should succeed
    await exchangeCodeForTokens({
      code,
      client_id: MOCK_CLIENT.clientId,
      client_secret: CLIENT_SECRET_RAW,
      redirect_uri: MOCK_CLIENT.redirectUri,
    });

    // Second exchange should fail
    await expect(
      exchangeCodeForTokens({
        code,
        client_id: MOCK_CLIENT.clientId,
        client_secret: CLIENT_SECRET_RAW,
        redirect_uri: MOCK_CLIENT.redirectUri,
      }),
    ).rejects.toThrow("Invalid or expired authorization code");
  });
});

// ════════════════════════════════════════════════════════════
// 2.4 refreshAccessToken
// ════════════════════════════════════════════════════════════
describe("refreshAccessToken", () => {
  it("refreshes tokens with valid refresh_token", async () => {
    mockDb.oAuthToken.findUnique.mockResolvedValue({
      id: "old-token-1",
      accessToken: "old_access",
      refreshToken: "osr_oldrefresh",
      scopes: "read:customers,read:orders",
      expiresAt: new Date(Date.now() - 1000), // expired
      client: {
        ...MOCK_CLIENT,
        clientSecret: CLIENT_SECRET_HASH,
      },
    });

    const result = await refreshAccessToken({
      refresh_token: "osr_oldrefresh",
      client_id: MOCK_CLIENT.clientId,
      client_secret: CLIENT_SECRET_RAW,
    });

    expect(result.access_token).toBeDefined();
    expect(result.token_type).toBe("Bearer");
    expect(result.expires_in).toBe(3600);
    expect(result.refresh_token).toMatch(/^osr_/);
    expect(result.scope).toBe("read:customers,read:orders");

    // Old token deleted
    expect(mockDb.oAuthToken.delete).toHaveBeenCalledWith({
      where: { id: "old-token-1" },
    });
    // New token created
    expect(mockDb.oAuthToken.create).toHaveBeenCalled();
  });

  it("rejects invalid refresh_token", async () => {
    mockDb.oAuthToken.findUnique.mockResolvedValue(null);
    await expect(
      refreshAccessToken({
        refresh_token: "osr_invalid",
        client_id: MOCK_CLIENT.clientId,
        client_secret: CLIENT_SECRET_RAW,
      }),
    ).rejects.toThrow("Invalid refresh_token");
  });

  it("rejects mismatched client_id", async () => {
    mockDb.oAuthToken.findUnique.mockResolvedValue({
      id: "old-token-1",
      accessToken: "old_access",
      refreshToken: "osr_oldrefresh",
      scopes: "read:customers",
      expiresAt: new Date(Date.now() - 1000),
      client: {
        ...MOCK_CLIENT,
        clientId: "osc_differentclient",
        clientSecret: CLIENT_SECRET_HASH,
      },
    });

    await expect(
      refreshAccessToken({
        refresh_token: "osr_oldrefresh",
        client_id: MOCK_CLIENT.clientId,
        client_secret: CLIENT_SECRET_RAW,
      }),
    ).rejects.toThrow("client_id does not match");
  });

  it("rejects invalid client_secret", async () => {
    mockDb.oAuthToken.findUnique.mockResolvedValue({
      id: "old-token-1",
      accessToken: "old_access",
      refreshToken: "osr_oldrefresh",
      scopes: "read:customers",
      expiresAt: new Date(Date.now() - 1000),
      client: {
        ...MOCK_CLIENT,
        clientSecret: CLIENT_SECRET_HASH,
      },
    });

    await expect(
      refreshAccessToken({
        refresh_token: "osr_oldrefresh",
        client_id: MOCK_CLIENT.clientId,
        client_secret: "oss_wrongsecret",
      }),
    ).rejects.toThrow("Invalid client_secret");
  });

  it("rejects when client is inactive", async () => {
    mockDb.oAuthToken.findUnique.mockResolvedValue({
      id: "old-token-1",
      accessToken: "old_access",
      refreshToken: "osr_oldrefresh",
      scopes: "read:customers",
      expiresAt: new Date(Date.now() - 1000),
      client: {
        ...MOCK_CLIENT,
        isActive: false,
        clientSecret: CLIENT_SECRET_HASH,
      },
    });

    await expect(
      refreshAccessToken({
        refresh_token: "osr_oldrefresh",
        client_id: MOCK_CLIENT.clientId,
        client_secret: CLIENT_SECRET_RAW,
      }),
    ).rejects.toThrow("OAuth client or CRM connection is disabled");
  });

  it("rejects when connection is inactive", async () => {
    mockDb.oAuthToken.findUnique.mockResolvedValue({
      id: "old-token-1",
      accessToken: "old_access",
      refreshToken: "osr_oldrefresh",
      scopes: "read:customers",
      expiresAt: new Date(Date.now() - 1000),
      client: {
        ...MOCK_CLIENT,
        clientSecret: CLIENT_SECRET_HASH,
        connection: { ...MOCK_CLIENT.connection, status: "inactive" },
      },
    });

    await expect(
      refreshAccessToken({
        refresh_token: "osr_oldrefresh",
        client_id: MOCK_CLIENT.clientId,
        client_secret: CLIENT_SECRET_RAW,
      }),
    ).rejects.toThrow("OAuth client or CRM connection is disabled");
  });
});
