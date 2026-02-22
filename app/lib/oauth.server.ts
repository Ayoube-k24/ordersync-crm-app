import bcrypt from "bcryptjs";
import { v4 as uuidv4 } from "uuid";
import db from "../db.server";
import { generateAccessToken, generateRefreshToken } from "./api-auth.server";

// In-memory store for authorization codes (short-lived, 10 min TTL)
const authorizationCodes = new Map<
  string,
  {
    clientId: string;
    scopes: string;
    redirectUri: string;
    shop: string;
    connectionId: string;
    expiresAt: Date;
  }
>();

// Clean up expired codes periodically
setInterval(() => {
  const now = new Date();
  for (const [code, data] of authorizationCodes) {
    if (data.expiresAt < now) {
      authorizationCodes.delete(code);
    }
  }
}, 60_000); // every minute

/**
 * Validate an OAuth2 authorization request and return client info.
 */
export async function validateAuthorizationRequest(params: {
  client_id: string;
  redirect_uri: string;
  scope?: string;
  response_type: string;
}) {
  if (params.response_type !== "code") {
    throw new Error("Only response_type=code is supported");
  }

  const client = await db.oAuthClient.findUnique({
    where: { clientId: params.client_id },
    include: { connection: true },
  });

  if (!client) {
    throw new Error("Invalid client_id");
  }

  if (!client.isActive) {
    throw new Error("OAuth client is disabled");
  }

  if (client.connection.status !== "active") {
    throw new Error("CRM connection is not active");
  }

  if (client.redirectUri !== params.redirect_uri) {
    throw new Error("redirect_uri does not match registered URI");
  }

  // Validate requested scopes against client's allowed scopes
  const allowedScopes = client.scopes.split(",");
  const requestedScopes = params.scope
    ? params.scope.split(",").map((s) => s.trim())
    : allowedScopes;

  for (const scope of requestedScopes) {
    if (!allowedScopes.includes(scope)) {
      throw new Error(`Scope "${scope}" is not allowed for this client`);
    }
  }

  return {
    client,
    requestedScopes,
    connection: client.connection,
  };
}

/**
 * Generate an authorization code after the merchant approves.
 */
export function generateAuthorizationCode(params: {
  clientId: string;
  scopes: string;
  redirectUri: string;
  shop: string;
  connectionId: string;
}): string {
  const code = `osc_${uuidv4().replace(/-/g, "")}`;

  authorizationCodes.set(code, {
    ...params,
    expiresAt: new Date(Date.now() + 10 * 60 * 1000), // 10 minutes
  });

  return code;
}

/**
 * Exchange an authorization code for access + refresh tokens.
 */
export async function exchangeCodeForTokens(params: {
  code: string;
  client_id: string;
  client_secret: string;
  redirect_uri: string;
}) {
  // Validate the code
  const codeData = authorizationCodes.get(params.code);
  if (!codeData) {
    throw new Error("Invalid or expired authorization code");
  }

  if (codeData.expiresAt < new Date()) {
    authorizationCodes.delete(params.code);
    throw new Error("Authorization code has expired");
  }

  if (codeData.clientId !== params.client_id) {
    throw new Error("client_id does not match");
  }

  if (codeData.redirectUri !== params.redirect_uri) {
    throw new Error("redirect_uri does not match");
  }

  // Validate client secret
  const client = await db.oAuthClient.findUnique({
    where: { clientId: params.client_id },
  });

  if (!client) {
    throw new Error("Invalid client_id");
  }

  const secretValid = await bcrypt.compare(params.client_secret, client.clientSecret);
  if (!secretValid) {
    throw new Error("Invalid client_secret");
  }

  // Delete the code (single use)
  authorizationCodes.delete(params.code);

  // Generate tokens
  const refreshToken = await generateRefreshToken();
  const { accessToken, expiresAt } = generateAccessToken({
    sub: client.id,
    shop: codeData.shop,
    connectionId: codeData.connectionId,
    scopes: codeData.scopes,
  });

  // Store in DB
  await db.oAuthToken.create({
    data: {
      accessToken,
      refreshToken,
      scopes: codeData.scopes,
      expiresAt,
      clientId: client.id,
    },
  });

  return {
    access_token: accessToken,
    token_type: "Bearer",
    expires_in: 3600,
    refresh_token: refreshToken,
    scope: codeData.scopes,
  };
}

/**
 * Refresh an expired access token using a refresh token.
 */
export async function refreshAccessToken(params: {
  refresh_token: string;
  client_id: string;
  client_secret: string;
}) {
  // Find the token
  const existingToken = await db.oAuthToken.findUnique({
    where: { refreshToken: params.refresh_token },
    include: {
      client: {
        include: { connection: true },
      },
    },
  });

  if (!existingToken) {
    throw new Error("Invalid refresh_token");
  }

  if (existingToken.client.clientId !== params.client_id) {
    throw new Error("client_id does not match");
  }

  // Validate client secret
  const secretValid = await bcrypt.compare(params.client_secret, existingToken.client.clientSecret);
  if (!secretValid) {
    throw new Error("Invalid client_secret");
  }

  if (!existingToken.client.isActive || existingToken.client.connection.status !== "active") {
    throw new Error("OAuth client or CRM connection is disabled");
  }

  // Generate new tokens
  const newRefreshToken = await generateRefreshToken();
  const { accessToken: newAccessToken, expiresAt } = generateAccessToken({
    sub: existingToken.client.id,
    shop: existingToken.client.shop,
    connectionId: existingToken.client.connectionId,
    scopes: existingToken.scopes,
  });

  // Delete old token and create new one
  await db.oAuthToken.delete({ where: { id: existingToken.id } });
  await db.oAuthToken.create({
    data: {
      accessToken: newAccessToken,
      refreshToken: newRefreshToken,
      scopes: existingToken.scopes,
      expiresAt,
      clientId: existingToken.client.id,
    },
  });

  return {
    access_token: newAccessToken,
    token_type: "Bearer",
    expires_in: 3600,
    refresh_token: newRefreshToken,
    scope: existingToken.scopes,
  };
}
