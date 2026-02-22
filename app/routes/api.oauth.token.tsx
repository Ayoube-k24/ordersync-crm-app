import type { ActionFunctionArgs } from "react-router";
import { exchangeCodeForTokens, refreshAccessToken } from "../lib/oauth.server";

/**
 * POST /api/oauth/token
 *
 * Token endpoint for OAuth2.
 *
 * Supports two grant types:
 *
 * 1. Authorization Code Exchange:
 *    grant_type=authorization_code
 *    code=<authorization_code>
 *    client_id=<client_id>
 *    client_secret=<client_secret>
 *    redirect_uri=<redirect_uri>
 *
 * 2. Refresh Token:
 *    grant_type=refresh_token
 *    refresh_token=<refresh_token>
 *    client_id=<client_id>
 *    client_secret=<client_secret>
 */
export const action = async ({ request }: ActionFunctionArgs) => {
  if (request.method !== "POST") {
    return new Response(
      JSON.stringify({ error: "method_not_allowed" }),
      { status: 405, headers: { "Content-Type": "application/json", Allow: "POST" } }
    );
  }

  let body: Record<string, string>;

  const contentType = request.headers.get("content-type") || "";
  if (contentType.includes("application/json")) {
    body = await request.json();
  } else {
    // application/x-www-form-urlencoded
    const formData = await request.formData();
    body = Object.fromEntries(formData.entries()) as Record<string, string>;
  }

  const { grant_type, code, client_id, client_secret, redirect_uri, refresh_token } = body;

  if (!grant_type) {
    return jsonError("invalid_request", "grant_type is required", 400);
  }

  try {
    if (grant_type === "authorization_code") {
      if (!code || !client_id || !client_secret || !redirect_uri) {
        return jsonError(
          "invalid_request",
          "code, client_id, client_secret, and redirect_uri are required",
          400
        );
      }

      const tokens = await exchangeCodeForTokens({
        code,
        client_id,
        client_secret,
        redirect_uri,
      });

      return new Response(JSON.stringify(tokens), {
        status: 200,
        headers: {
          "Content-Type": "application/json",
          "Cache-Control": "no-store",
          Pragma: "no-cache",
        },
      });
    }

    if (grant_type === "refresh_token") {
      if (!refresh_token || !client_id || !client_secret) {
        return jsonError(
          "invalid_request",
          "refresh_token, client_id, and client_secret are required",
          400
        );
      }

      const tokens = await refreshAccessToken({
        refresh_token,
        client_id,
        client_secret,
      });

      return new Response(JSON.stringify(tokens), {
        status: 200,
        headers: {
          "Content-Type": "application/json",
          "Cache-Control": "no-store",
          Pragma: "no-cache",
        },
      });
    }

    return jsonError("unsupported_grant_type", "Only authorization_code and refresh_token are supported", 400);
  } catch (error) {
    return jsonError("invalid_grant", (error as Error).message, 400);
  }
};

function jsonError(error: string, description: string, status: number) {
  return new Response(
    JSON.stringify({ error, error_description: description }),
    { status, headers: { "Content-Type": "application/json" } }
  );
}

// No UI for this endpoint - it's API only
export default function OAuthToken() {
  return new Response("Method Not Allowed. Use POST.", { status: 405 });
}
