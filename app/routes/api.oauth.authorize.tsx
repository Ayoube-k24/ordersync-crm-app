import type { LoaderFunctionArgs, ActionFunctionArgs } from "react-router";
import { Form, useLoaderData } from "react-router";
import { validateAuthorizationRequest, generateAuthorizationCode } from "../lib/oauth.server";

/**
 * GET /api/oauth/authorize
 * Displays the authorization page for the CRM to approve.
 *
 * Query params:
 *   - client_id: OAuth client ID
 *   - redirect_uri: Where to redirect after approval
 *   - response_type: Must be "code"
 *   - scope: Comma-separated scopes (optional)
 *   - state: Opaque state value (passed back to CRM)
 */
export const loader = async ({ request }: LoaderFunctionArgs) => {
  const url = new URL(request.url);
  const client_id = url.searchParams.get("client_id") || "";
  const redirect_uri = url.searchParams.get("redirect_uri") || "";
  const response_type = url.searchParams.get("response_type") || "";
  const scope = url.searchParams.get("scope") || undefined;
  const state = url.searchParams.get("state") || "";

  try {
    const { client, requestedScopes, connection } = await validateAuthorizationRequest({
      client_id,
      redirect_uri,
      response_type,
      scope,
    });

    return {
      valid: true,
      clientName: connection.name,
      clientType: connection.type,
      scopes: requestedScopes,
      client_id,
      redirect_uri,
      state,
      error: null,
    };
  } catch (error) {
    return {
      valid: false,
      clientName: null,
      clientType: null,
      scopes: [],
      client_id,
      redirect_uri,
      state,
      error: (error as Error).message,
    };
  }
};

/**
 * POST /api/oauth/authorize
 * Merchant approves -> generate auth code and redirect.
 */
export const action = async ({ request }: ActionFunctionArgs) => {
  const formData = await request.formData();
  const client_id = formData.get("client_id") as string;
  const redirect_uri = formData.get("redirect_uri") as string;
  const state = formData.get("state") as string;
  const scope = formData.get("scope") as string;
  const approved = formData.get("approved") as string;

  if (approved !== "true") {
    // Merchant denied access
    const redirectUrl = new URL(redirect_uri);
    redirectUrl.searchParams.set("error", "access_denied");
    if (state) redirectUrl.searchParams.set("state", state);
    return Response.redirect(redirectUrl.toString(), 302);
  }

  try {
    const { client, connection } = await validateAuthorizationRequest({
      client_id,
      redirect_uri,
      response_type: "code",
      scope,
    });

    const code = generateAuthorizationCode({
      clientId: client.clientId,
      scopes: scope,
      redirectUri: redirect_uri,
      shop: client.shop,
      connectionId: connection.id,
    });

    const redirectUrl = new URL(redirect_uri);
    redirectUrl.searchParams.set("code", code);
    if (state) redirectUrl.searchParams.set("state", state);

    return Response.redirect(redirectUrl.toString(), 302);
  } catch (error) {
    const redirectUrl = new URL(redirect_uri);
    redirectUrl.searchParams.set("error", "server_error");
    redirectUrl.searchParams.set("error_description", (error as Error).message);
    if (state) redirectUrl.searchParams.set("state", state);
    return Response.redirect(redirectUrl.toString(), 302);
  }
};

export default function OAuthAuthorize() {
  const data = useLoaderData<typeof loader>();

  if (!data.valid) {
    return (
      <div style={{ maxWidth: 500, margin: "60px auto", fontFamily: "Inter, sans-serif", padding: 20 }}>
        <h1 style={{ color: "#d72c0d" }}>Authorization Error</h1>
        <p>{data.error}</p>
      </div>
    );
  }

  return (
    <div style={{ maxWidth: 500, margin: "60px auto", fontFamily: "Inter, sans-serif", padding: 20 }}>
      <h1>Authorize CRM Access</h1>
      <div style={{ background: "#f6f6f7", borderRadius: 8, padding: 20, marginBottom: 20 }}>
        <p style={{ margin: 0, fontSize: 16 }}>
          <strong>{data.clientName}</strong> ({data.clientType}) wants to access your Shopify store data:
        </p>
      </div>

      <div style={{ marginBottom: 20 }}>
        <h3>Requested permissions (read-only):</h3>
        <ul>
          {data.scopes.map((scope: string) => (
            <li key={scope}>
              <code>{scope}</code>
              {scope === "read:customers" && " — Read customer data"}
              {scope === "read:orders" && " — Read order data"}
              {scope === "read:products" && " — Read product data"}
              {scope === "read:inventory" && " — Read inventory levels"}
            </li>
          ))}
        </ul>
      </div>

      <Form method="post">
        <input type="hidden" name="client_id" value={data.client_id} />
        <input type="hidden" name="redirect_uri" value={data.redirect_uri} />
        <input type="hidden" name="state" value={data.state} />
        <input type="hidden" name="scope" value={data.scopes.join(",")} />

        <div style={{ display: "flex", gap: 12 }}>
          <button
            type="submit"
            name="approved"
            value="true"
            style={{
              background: "#008060",
              color: "white",
              border: "none",
              padding: "12px 24px",
              borderRadius: 6,
              fontSize: 14,
              cursor: "pointer",
              fontWeight: 600,
            }}
          >
            Authorize
          </button>
          <button
            type="submit"
            name="approved"
            value="false"
            style={{
              background: "#fff",
              color: "#202223",
              border: "1px solid #c9cccf",
              padding: "12px 24px",
              borderRadius: 6,
              fontSize: 14,
              cursor: "pointer",
              fontWeight: 600,
            }}
          >
            Deny
          </button>
        </div>
      </Form>
    </div>
  );
}
