import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import db from "../db.server";

const JWT_SECRET = process.env.ORDERSYNC_JWT_SECRET || "ordersync-default-secret-change-me";

export interface ApiAuthResult {
  shop: string;
  connectionId: string;
  apiKeyId?: string;
  scopes: string[];
}

/**
 * Authenticate an incoming API request via API Key or OAuth2 Bearer token.
 * Returns the authenticated context or throws a Response error.
 */
export async function authenticateApiRequest(request: Request): Promise<ApiAuthResult> {
  const startTime = Date.now();
  const url = new URL(request.url);

  // Only allow GET requests
  if (request.method !== "GET") {
    await logAccess({
      endpoint: url.pathname,
      method: request.method,
      status: 405,
      ip: getClientIp(request),
      userAgent: request.headers.get("user-agent"),
      duration: Date.now() - startTime,
    });
    throw new Response(
      JSON.stringify({ error: "Method Not Allowed", message: "Only GET requests are supported" }),
      { status: 405, headers: { "Content-Type": "application/json", Allow: "GET" } }
    );
  }

  // Try API Key auth first
  const apiKey = request.headers.get("X-Api-Key");
  if (apiKey) {
    const result = await authenticateWithApiKey(apiKey);
    if (result) {
      await logAccess({
        endpoint: url.pathname,
        method: request.method,
        status: 200,
        ip: getClientIp(request),
        userAgent: request.headers.get("user-agent"),
        duration: Date.now() - startTime,
        connectionId: result.connectionId,
        apiKeyId: result.apiKeyId,
      });
      return result;
    }
  }

  // Try OAuth2 Bearer token
  const authHeader = request.headers.get("Authorization");
  if (authHeader?.startsWith("Bearer ")) {
    const token = authHeader.slice(7);
    const result = await authenticateWithBearerToken(token);
    if (result) {
      await logAccess({
        endpoint: url.pathname,
        method: request.method,
        status: 200,
        ip: getClientIp(request),
        userAgent: request.headers.get("user-agent"),
        duration: Date.now() - startTime,
        connectionId: result.connectionId,
      });
      return result;
    }
  }

  // No valid auth found
  await logAccess({
    endpoint: url.pathname,
    method: request.method,
    status: 401,
    ip: getClientIp(request),
    userAgent: request.headers.get("user-agent"),
    duration: Date.now() - startTime,
  });
  throw new Response(
    JSON.stringify({
      error: "Unauthorized",
      message: "Valid API Key (X-Api-Key header) or OAuth2 Bearer token (Authorization header) required",
    }),
    { status: 401, headers: { "Content-Type": "application/json" } }
  );
}

/**
 * Authenticate using an API Key (X-Api-Key header).
 */
async function authenticateWithApiKey(rawKey: string): Promise<ApiAuthResult | null> {
  // API keys have format: osk_<uuid>
  const prefix = rawKey.substring(0, 8);

  // Find candidate keys by prefix for efficiency
  const candidates = await db.apiKey.findMany({
    where: {
      keyPrefix: prefix,
      isActive: true,
    },
    include: { connection: true },
  });

  for (const candidate of candidates) {
    const isMatch = await bcrypt.compare(rawKey, candidate.keyHash);
    if (isMatch) {
      // Check expiration
      if (candidate.expiresAt && new Date(candidate.expiresAt) < new Date()) {
        return null;
      }

      // Check connection is active
      if (candidate.connection.status !== "active") {
        return null;
      }

      // Update last used
      await db.apiKey.update({
        where: { id: candidate.id },
        data: { lastUsedAt: new Date() },
      });

      return {
        shop: candidate.shop,
        connectionId: candidate.connectionId,
        apiKeyId: candidate.id,
        scopes: candidate.scopes.split(","),
      };
    }
  }

  return null;
}

/**
 * Authenticate using an OAuth2 Bearer token (JWT).
 */
async function authenticateWithBearerToken(token: string): Promise<ApiAuthResult | null> {
  try {
    const decoded = jwt.verify(token, JWT_SECRET) as {
      sub: string; // OAuthToken id
      shop: string;
      connectionId: string;
      scopes: string;
    };

    // Verify token still exists and client is active
    const oauthToken = await db.oAuthToken.findUnique({
      where: { accessToken: token },
      include: {
        client: {
          include: { connection: true },
        },
      },
    });

    if (!oauthToken) return null;
    if (!oauthToken.client.isActive) return null;
    if (oauthToken.client.connection.status !== "active") return null;
    if (new Date(oauthToken.expiresAt) < new Date()) return null;

    return {
      shop: decoded.shop,
      connectionId: decoded.connectionId,
      scopes: decoded.scopes.split(","),
    };
  } catch {
    return null;
  }
}

/**
 * Check if an auth result has the required scope.
 */
export function requireScope(auth: ApiAuthResult, scope: string): void {
  if (!auth.scopes.includes(scope)) {
    throw new Response(
      JSON.stringify({
        error: "Forbidden",
        message: `Scope "${scope}" is required for this endpoint`,
      }),
      { status: 403, headers: { "Content-Type": "application/json" } }
    );
  }
}

/**
 * Get the Shopify offline session for a shop.
 */
export async function getShopSession(shop: string) {
  const session = await db.session.findFirst({
    where: {
      shop: shop,
      isOnline: false,
    },
    orderBy: { expires: "desc" },
  });

  if (!session) {
    throw new Response(
      JSON.stringify({
        error: "Shop Not Found",
        message: "No active Shopify session found for this shop. The merchant must reinstall the app.",
      }),
      { status: 502, headers: { "Content-Type": "application/json" } }
    );
  }

  return session;
}

/**
 * Build a standard JSON response with pagination metadata.
 */
export function jsonResponse(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json",
      "X-Powered-By": "OrderSync CRM API",
    },
  });
}

/**
 * Build a standard error JSON response.
 */
export function errorResponse(error: string, message: string, status: number) {
  return new Response(
    JSON.stringify({ error, message }),
    { status, headers: { "Content-Type": "application/json" } }
  );
}

/**
 * Handle errors thrown during API route execution.
 * - Re-throws Response errors (auth, scope, etc.) as-is.
 * - Wraps unexpected errors with a safe message (no leaked internals).
 * - Logs the real error server-side for debugging.
 */
export function handleApiError(error: unknown, endpoint: string): Response {
  // Auth / scope / method errors are already proper Response objects
  if (error instanceof Response) {
    throw error;
  }

  const message = error instanceof Error ? error.message : String(error);

  // Log full error server-side for debugging
  console.error(`[OrderSync API] ${endpoint} error:`, message);

  // Check if this is a Shopify GraphQL error (field doesn't exist, etc.)
  const isGraphqlError =
    message.includes("doesn't exist on type") ||
    message.includes("Field '") ||
    message.includes("Parse error") ||
    message.includes("Variable $");

  if (isGraphqlError) {
    return errorResponse(
      "Service Error",
      "The upstream data provider returned an unexpected schema error. Please contact support.",
      502
    );
  }

  // Check if it's a network / timeout issue reaching Shopify
  const isNetworkError =
    message.includes("ETIMEDOUT") ||
    message.includes("ECONNREFUSED") ||
    message.includes("fetch failed") ||
    message.includes("network");

  if (isNetworkError) {
    return errorResponse(
      "Service Unavailable",
      "Unable to reach the data provider. Please try again later.",
      503
    );
  }

  // Generic server error – do NOT leak the raw message
  return errorResponse(
    "Internal Server Error",
    "An unexpected error occurred while processing the request.",
    500
  );
}

// ── Helpers ──────────────────────────────────────────────

function getClientIp(request: Request): string | null {
  return (
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip") ||
    null
  );
}

interface LogAccessParams {
  endpoint: string;
  method: string;
  status: number;
  ip: string | null;
  userAgent: string | null;
  duration: number;
  connectionId?: string;
  apiKeyId?: string;
}

async function logAccess(params: LogAccessParams) {
  try {
    await db.accessLog.create({
      data: {
        endpoint: params.endpoint,
        method: params.method,
        status: params.status,
        ip: params.ip,
        userAgent: params.userAgent,
        duration: params.duration,
        connectionId: params.connectionId || null,
        apiKeyId: params.apiKeyId || null,
      },
    });
  } catch {
    // Don't let logging failures break the API
    console.error("Failed to log API access");
  }
}

// ── API Key Generation ──────────────────────────────────

/**
 * Generate a new API key. Returns the raw key (show once to user) and the hash (store in DB).
 */
export async function generateApiKey(): Promise<{ rawKey: string; keyHash: string; keyPrefix: string }> {
  const { v4: uuidv4 } = await import("uuid");
  const rawKey = `osk_${uuidv4().replace(/-/g, "")}`;
  const keyPrefix = rawKey.substring(0, 8);
  const keyHash = await bcrypt.hash(rawKey, 12);
  return { rawKey, keyHash, keyPrefix };
}

/**
 * Generate OAuth2 client credentials.
 */
export async function generateOAuthCredentials(): Promise<{
  clientId: string;
  clientSecret: string;
  clientSecretHash: string;
}> {
  const { v4: uuidv4 } = await import("uuid");
  const clientId = `osc_${uuidv4().replace(/-/g, "")}`;
  const clientSecret = `oss_${uuidv4().replace(/-/g, "")}${uuidv4().replace(/-/g, "")}`;
  const clientSecretHash = await bcrypt.hash(clientSecret, 12);
  return { clientId, clientSecret, clientSecretHash };
}

/**
 * Generate a JWT access token for OAuth2.
 */
export function generateAccessToken(payload: {
  sub: string;
  shop: string;
  connectionId: string;
  scopes: string;
}): { accessToken: string; expiresAt: Date } {
  const expiresIn = 3600; // 1 hour
  const accessToken = jwt.sign(payload, JWT_SECRET, { expiresIn });
  const expiresAt = new Date(Date.now() + expiresIn * 1000);
  return { accessToken, expiresAt };
}

/**
 * Generate an opaque refresh token.
 */
export async function generateRefreshToken(): Promise<string> {
  const { v4: uuidv4 } = await import("uuid");
  return `osr_${uuidv4().replace(/-/g, "")}${uuidv4().replace(/-/g, "")}`;
}
