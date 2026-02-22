import type { HeadersFunction, ActionFunctionArgs, LoaderFunctionArgs } from "react-router";
import { useActionData, useLoaderData, useSubmit, useNavigation, useNavigate } from "react-router";
import { useState, useCallback } from "react";
import { authenticate } from "../shopify.server";
import { boundary } from "@shopify/shopify-app-react-router/server";
import db from "../db.server";
import { generateApiKey, generateOAuthCredentials } from "../lib/api-auth.server";

// ── Available scopes ────────────────────────────────────
const AVAILABLE_SCOPES = [
  { value: "read:customers", label: "Customers", description: "Read customer data, addresses, order history" },
  { value: "read:orders", label: "Orders", description: "Read orders, line items, fulfillments, refunds" },
  { value: "read:products", label: "Products", description: "Read products, variants, images, shop info" },
  { value: "read:inventory", label: "Inventory", description: "Read inventory levels by location and variant" },
];

const CRM_TYPES = [
  { value: "generic", label: "Generic CRM" },
  { value: "hubspot", label: "HubSpot" },
  { value: "salesforce", label: "Salesforce" },
  { value: "zoho", label: "Zoho CRM" },
  { value: "pipedrive", label: "Pipedrive" },
  { value: "custom", label: "Custom / Other" },
];

const EXPIRATION_OPTIONS = [
  { value: "never", label: "Never expires" },
  { value: "30", label: "30 days" },
  { value: "90", label: "90 days" },
  { value: "180", label: "6 months" },
  { value: "365", label: "1 year" },
];

// ── Loader ──────────────────────────────────────────────
export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const appUrl = (process.env.SHOPIFY_APP_URL || new URL(request.url).origin).replace(/\/$/, "");
  return { shop: session.shop, appUrl };
};

// ── Action ──────────────────────────────────────────────
export const action = async ({ request }: ActionFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const formData = await request.formData();

  const connectionName = (formData.get("connectionName") as string)?.trim();
  const crmType = formData.get("crmType") as string;
  const authMethod = formData.get("authMethod") as string;
  const redirectUri = formData.get("redirectUri") as string;
  const expiration = formData.get("expiration") as string;
  const scopesRaw = formData.get("scopes") as string;
  const shopDomain = session.shop;

  // Validation
  if (!connectionName) {
    return { error: "Connection name is required.", credentials: null };
  }

  if (!scopesRaw) {
    return { error: "At least one scope must be selected.", credentials: null };
  }

  if ((authMethod === "oauth" || authMethod === "both") && !redirectUri?.trim()) {
    return { error: "Redirect URI is required for OAuth2 authentication.", credentials: null };
  }

  const scopes = scopesRaw;
  const name = connectionName;
  const type = crmType || "generic";

  // Calculate API key expiration
  let expiresAt: Date | null = null;
  if (expiration && expiration !== "never") {
    const days = parseInt(expiration, 10);
    expiresAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
  }

  try {
    const connection = await db.crmConnection.create({
      data: {
        name,
        type,
        shop: shopDomain,
        status: "active",
      },
    });

    const credentials: Record<string, string> = {
      connectionId: connection.id,
      shopDomain,
      connectionName: name,
      crmType: type,
      authMethod,
      scopes,
    };

    if (authMethod === "api_key" || authMethod === "both") {
      const { rawKey, keyHash, keyPrefix } = await generateApiKey();
      await db.apiKey.create({
        data: {
          keyHash,
          keyPrefix,
          shop: shopDomain,
          scopes,
          label: `${name} - API Key`,
          expiresAt,
          connectionId: connection.id,
        },
      });
      credentials.apiKey = rawKey;
      if (expiresAt) {
        credentials.apiKeyExpiresAt = expiresAt.toISOString();
      }
    }

    if (authMethod === "oauth" || authMethod === "both") {
      const { clientId, clientSecret, clientSecretHash } = await generateOAuthCredentials();
      await db.oAuthClient.create({
        data: {
          clientId,
          clientSecret: clientSecretHash,
          redirectUri: redirectUri.trim(),
          shop: shopDomain,
          scopes,
          connectionId: connection.id,
        },
      });
      credentials.oauthClientId = clientId;
      credentials.oauthClientSecret = clientSecret;
      credentials.redirectUri = redirectUri.trim();
    }

    return { error: null, credentials };
  } catch (err) {
    console.error("[NewConnection action] Error:", err);
    return {
      error: `Failed to create connection: ${err instanceof Error ? err.message : String(err)}`,
      credentials: null,
    };
  }
};

// ── Styles ──────────────────────────────────────────────
const selectStyle: React.CSSProperties = {
  width: "100%",
  padding: "8px 12px",
  fontSize: "14px",
  lineHeight: "20px",
  border: "1px solid #8c9196",
  borderRadius: "8px",
  backgroundColor: "#fff",
  color: "#202223",
  boxSizing: "border-box",
  appearance: "auto",
};

const inputStyle: React.CSSProperties = {
  width: "100%",
  padding: "8px 12px",
  fontSize: "14px",
  lineHeight: "20px",
  border: "1px solid #8c9196",
  borderRadius: "8px",
  backgroundColor: "#fff",
  color: "#202223",
  boxSizing: "border-box",
};

const labelStyle: React.CSSProperties = {
  display: "block",
  fontSize: "14px",
  fontWeight: 600,
  color: "#202223",
  marginBottom: "4px",
};

const helpStyle: React.CSSProperties = {
  fontSize: "12px",
  color: "#6d7175",
  marginTop: "4px",
};

const fieldGroupStyle: React.CSSProperties = {
  marginBottom: "16px",
};

const codeBoxStyle: React.CSSProperties = {
  marginTop: "8px",
  padding: "12px",
  background: "#f6f6f7",
  borderRadius: "8px",
  fontFamily: "monospace",
  fontSize: "13px",
  wordBreak: "break-all",
};

const authCardStyle = (isSelected: boolean): React.CSSProperties => ({
  flex: "1",
  padding: "16px",
  border: isSelected ? "2px solid #008060" : "1px solid #c9cccf",
  borderRadius: "10px",
  backgroundColor: isSelected ? "#f0fdf4" : "#fff",
  cursor: "pointer",
  transition: "all 0.15s ease",
  textAlign: "center",
  minWidth: "140px",
});

const scopeCheckboxStyle: React.CSSProperties = {
  display: "flex",
  alignItems: "flex-start",
  gap: "10px",
  padding: "12px",
  border: "1px solid #e1e3e5",
  borderRadius: "8px",
  cursor: "pointer",
  transition: "background 0.1s ease",
};

// ── Component ───────────────────────────────────────────
export default function NewConnection() {
  const { shop, appUrl } = useLoaderData<typeof loader>();
  const actionData = useActionData<typeof action>();
  const submit = useSubmit();
  const navigation = useNavigation();
  const isSubmitting = navigation.state === "submitting";
  const navigate = useNavigate();

  const [connectionName, setConnectionName] = useState("");
  const [crmType, setCrmType] = useState("generic");
  const [authMethod, setAuthMethod] = useState("api_key");
  const [selectedScopes, setSelectedScopes] = useState<string[]>(
    AVAILABLE_SCOPES.map((s) => s.value)
  );
  const [expiration, setExpiration] = useState("never");
  const [redirectUri, setRedirectUri] = useState("");

  const toggleScope = useCallback((scope: string) => {
    setSelectedScopes((prev) =>
      prev.includes(scope) ? prev.filter((s) => s !== scope) : [...prev, scope]
    );
  }, []);

  const handleSubmit = useCallback(
    () => {
      if (!connectionName.trim()) return;
      if (selectedScopes.length === 0) return;
      if ((authMethod === "oauth" || authMethod === "both") && !redirectUri.trim()) return;

      const fd = new FormData();
      fd.set("connectionName", connectionName);
      fd.set("crmType", crmType);
      fd.set("authMethod", authMethod);
      fd.set("scopes", selectedScopes.join(","));
      fd.set("expiration", expiration);
      fd.set("redirectUri", redirectUri);
      submit(fd, { method: "post" });
    },
    [connectionName, crmType, authMethod, selectedScopes, expiration, redirectUri, submit],
  );

  // ── Credentials result view ─────────────────────────
  if (actionData?.credentials) {
    const creds = actionData.credentials;
    const grantedScopes = creds.scopes?.split(",") || [];

    return (
      <s-page heading="API Access Generated">
        <s-section>
          <s-banner tone="warning">
            Save these credentials now! They will NOT be shown again.
          </s-banner>
        </s-section>

        <s-section heading="Connection Summary">
          <s-box padding="base" borderWidth="base" borderRadius="base">
            <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <span style={{ fontSize: "13px", color: "#6d7175", minWidth: "100px" }}>Name:</span>
                <strong>{creds.connectionName}</strong>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <span style={{ fontSize: "13px", color: "#6d7175", minWidth: "100px" }}>CRM Type:</span>
                <s-badge>{creds.crmType}</s-badge>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <span style={{ fontSize: "13px", color: "#6d7175", minWidth: "100px" }}>Store:</span>
                <strong>{creds.shopDomain}</strong>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <span style={{ fontSize: "13px", color: "#6d7175", minWidth: "100px" }}>Auth Type:</span>
                <s-badge tone="info">
                  {creds.authMethod === "api_key" ? "API Key" : creds.authMethod === "oauth" ? "OAuth2" : "API Key + OAuth2"}
                </s-badge>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                <span style={{ fontSize: "13px", color: "#6d7175", minWidth: "100px" }}>Scopes:</span>
                {grantedScopes.map((scope: string) => (
                  <s-badge key={scope} tone="success">{scope}</s-badge>
                ))}
              </div>
              {creds.apiKeyExpiresAt && (
                <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                  <span style={{ fontSize: "13px", color: "#6d7175", minWidth: "100px" }}>Expires:</span>
                  <span>{new Date(creds.apiKeyExpiresAt).toLocaleDateString()}</span>
                </div>
              )}
            </div>
          </s-box>
        </s-section>

        {creds.apiKey && (
          <s-section heading="API Key Credentials">
            <s-box padding="base" borderWidth="base" borderRadius="base">
              <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
                <div>
                  <strong>API Key:</strong>
                  <div style={codeBoxStyle}>{creds.apiKey}</div>
                </div>
                <div>
                  <strong>Usage example (curl):</strong>
                  <div style={codeBoxStyle}>
                    curl -H &quot;X-Api-Key: {creds.apiKey}&quot; {appUrl}/api/v1/shop
                  </div>
                </div>
              </div>
            </s-box>
          </s-section>
        )}

        {creds.oauthClientId && (
          <s-section heading="OAuth2 Credentials">
            <s-box padding="base" borderWidth="base" borderRadius="base">
              <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
                <div>
                  <strong>Client ID:</strong>
                  <div style={codeBoxStyle}>{creds.oauthClientId}</div>
                </div>
                <div>
                  <strong>Client Secret:</strong>
                  <div style={codeBoxStyle}>{creds.oauthClientSecret}</div>
                </div>
                <div>
                  <strong>Redirect URI:</strong>
                  <div style={codeBoxStyle}>{creds.redirectUri}</div>
                </div>
                <div>
                  <strong>Authorization URL:</strong>
                  <div style={codeBoxStyle}>
                    GET {appUrl}/api/oauth/authorize?client_id={creds.oauthClientId}&amp;redirect_uri={encodeURIComponent(creds.redirectUri || "")}&amp;response_type=code&amp;scope={encodeURIComponent(creds.scopes || "")}
                  </div>
                </div>
                <div>
                  <strong>Token URL:</strong>
                  <div style={codeBoxStyle}>POST {appUrl}/api/oauth/token</div>
                </div>
              </div>
            </s-box>
          </s-section>
        )}

        <s-section heading="Authorized Endpoints">
          <s-box padding="base" borderWidth="base" borderRadius="base" background="subdued">
            <pre style={{ margin: 0, fontSize: "13px", whiteSpace: "pre-wrap", wordBreak: "break-all" }}>
{grantedScopes.includes("read:products") ? `GET ${appUrl}/api/v1/shop\n    → Shop information\n\n` : ""}
{grantedScopes.includes("read:customers") ? `GET ${appUrl}/api/v1/customers\n    → List customers\n\nGET ${appUrl}/api/v1/customers/:id\n    → Customer detail\n\n` : ""}
{grantedScopes.includes("read:orders") ? `GET ${appUrl}/api/v1/orders\n    → List orders\n\nGET ${appUrl}/api/v1/orders/:id\n    → Order detail\n\n` : ""}
{grantedScopes.includes("read:products") ? `GET ${appUrl}/api/v1/products\n    → List products\n\nGET ${appUrl}/api/v1/products/:id\n    → Product detail\n\n` : ""}
{grantedScopes.includes("read:inventory") ? `GET ${appUrl}/api/v1/inventory\n    → Inventory levels` : ""}
            </pre>
          </s-box>
        </s-section>

        <s-section>
          <div style={{ display: "flex", gap: "8px" }}>
            <s-button variant="primary" onClick={() => navigate("/app/connections")}>
              View All Connections
            </s-button>
            <s-button onClick={() => navigate("/app/connections/new")}>
              Generate Another Access
            </s-button>
          </div>
        </s-section>
      </s-page>
    );
  }

  // ── Form view ───────────────────────────────────────
  return (
    <s-page heading="Generate API Access">
      <div>
        {/* Store info */}
        <s-section heading="Shopify Store">
          <div style={{
            padding: "12px",
            background: "#f6f6f7",
            borderRadius: "8px",
            display: "flex",
            alignItems: "center",
            gap: "8px",
          }}>
            <span style={{ fontSize: "14px", color: "#6d7175" }}>Connected store:</span>
            <strong style={{ fontSize: "14px" }}>{shop}</strong>
            <s-badge tone="success">Active</s-badge>
          </div>
        </s-section>

        {/* Connection name */}
        <s-section heading="Connection Details">
          <div style={fieldGroupStyle}>
            <label style={labelStyle} htmlFor="conn-name">
              Connection Name
            </label>
            <input
              id="conn-name"
              type="text"
              style={inputStyle}
              placeholder="e.g. HubSpot Production, Salesforce Staging..."
              value={connectionName}
              onChange={(e) => setConnectionName(e.target.value)}
            />
            <div style={helpStyle}>A descriptive name to identify this API access</div>
          </div>

          <div style={fieldGroupStyle}>
            <label style={labelStyle} htmlFor="conn-type">
              CRM Type
            </label>
            <select
              id="conn-type"
              style={selectStyle}
              value={crmType}
              onChange={(e) => setCrmType(e.target.value)}
            >
              {CRM_TYPES.map((t) => (
                <option key={t.value} value={t.value}>{t.label}</option>
              ))}
            </select>
            <div style={helpStyle}>The type of CRM that will consume this API access</div>
          </div>
        </s-section>

        {/* Auth method selection */}
        <s-section heading="Authentication Method">
          <div style={helpStyle}>
            Choose how the CRM will authenticate with the API
          </div>
          <div style={{ display: "flex", gap: "12px", marginTop: "12px", flexWrap: "wrap" }}>
            <div
              style={authCardStyle(authMethod === "api_key")}
              onClick={() => setAuthMethod("api_key")}
            >
              <div style={{ fontSize: "20px", marginBottom: "8px" }}>
                {"\uD83D\uDD11"}
              </div>
              <div style={{ fontWeight: 600, fontSize: "14px", marginBottom: "4px" }}>API Key</div>
              <div style={{ fontSize: "12px", color: "#6d7175" }}>
                Simple header-based authentication. Best for server-to-server integrations.
              </div>
              {authMethod === "api_key" && (
                <div style={{ marginTop: "8px" }}>
                  <s-badge tone="success">Selected</s-badge>
                </div>
              )}
            </div>

            <div
              style={authCardStyle(authMethod === "oauth")}
              onClick={() => setAuthMethod("oauth")}
            >
              <div style={{ fontSize: "20px", marginBottom: "8px" }}>
                {"\uD83D\uDD12"}
              </div>
              <div style={{ fontWeight: 600, fontSize: "14px", marginBottom: "4px" }}>OAuth2</div>
              <div style={{ fontSize: "12px", color: "#6d7175" }}>
                Token-based auth with refresh support. Best for larger CRM platforms.
              </div>
              {authMethod === "oauth" && (
                <div style={{ marginTop: "8px" }}>
                  <s-badge tone="success">Selected</s-badge>
                </div>
              )}
            </div>

            <div
              style={authCardStyle(authMethod === "both")}
              onClick={() => setAuthMethod("both")}
            >
              <div style={{ fontSize: "20px", marginBottom: "8px" }}>
                {"\uD83D\uDD10"}
              </div>
              <div style={{ fontWeight: 600, fontSize: "14px", marginBottom: "4px" }}>Both</div>
              <div style={{ fontSize: "12px", color: "#6d7175" }}>
                Generate both API Key and OAuth2 credentials for maximum flexibility.
              </div>
              {authMethod === "both" && (
                <div style={{ marginTop: "8px" }}>
                  <s-badge tone="success">Selected</s-badge>
                </div>
              )}
            </div>
          </div>
        </s-section>

        {/* OAuth redirect URI */}
        {(authMethod === "oauth" || authMethod === "both") && (
          <s-section heading="OAuth2 Configuration">
            <div style={fieldGroupStyle}>
              <label style={labelStyle} htmlFor="conn-redirect">
                Redirect URI
              </label>
              <input
                id="conn-redirect"
                type="url"
                style={inputStyle}
                placeholder="https://your-crm.com/oauth/callback"
                value={redirectUri}
                onChange={(e) => setRedirectUri(e.target.value)}
              />
              <div style={helpStyle}>
                The CRM&apos;s callback URL where authorization codes will be sent
              </div>
            </div>
          </s-section>
        )}

        {/* API Key expiration */}
        {(authMethod === "api_key" || authMethod === "both") && (
          <s-section heading="API Key Expiration">
            <div style={fieldGroupStyle}>
              <label style={labelStyle} htmlFor="conn-expiration">
                Key validity period
              </label>
              <select
                id="conn-expiration"
                style={selectStyle}
                value={expiration}
                onChange={(e) => setExpiration(e.target.value)}
              >
                {EXPIRATION_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>{opt.label}</option>
                ))}
              </select>
              <div style={helpStyle}>
                After expiration, the API key will stop working and must be regenerated
              </div>
            </div>
          </s-section>
        )}

        {/* Scopes selection */}
        <s-section heading="Data Access (Scopes)">
          <div style={helpStyle}>
            Select which Shopify data this connection can read. All access is read-only.
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: "8px", marginTop: "12px" }}>
            {AVAILABLE_SCOPES.map((scope) => {
              const isChecked = selectedScopes.includes(scope.value);
              return (
                <label
                  key={scope.value}
                  style={{
                    ...scopeCheckboxStyle,
                    backgroundColor: isChecked ? "#f0fdf4" : "#fff",
                    borderColor: isChecked ? "#008060" : "#e1e3e5",
                  }}
                >
                  <input
                    type="checkbox"
                    checked={isChecked}
                    onChange={() => toggleScope(scope.value)}
                    style={{ marginTop: "2px", accentColor: "#008060" }}
                  />
                  <div>
                    <div style={{ fontWeight: 600, fontSize: "14px", color: "#202223" }}>
                      {scope.label}
                      <code style={{ marginLeft: "8px", fontSize: "12px", color: "#6d7175", fontWeight: 400 }}>
                        {scope.value}
                      </code>
                    </div>
                    <div style={{ fontSize: "12px", color: "#6d7175", marginTop: "2px" }}>
                      {scope.description}
                    </div>
                  </div>
                </label>
              );
            })}
          </div>
          {selectedScopes.length === 0 && (
            <div style={{ marginTop: "8px", color: "#d72c0d", fontSize: "13px" }}>
              At least one scope must be selected.
            </div>
          )}
        </s-section>

        {/* Error display */}
        {actionData?.error && (
          <s-section>
            <s-banner tone="critical">{actionData.error}</s-banner>
          </s-section>
        )}

        {/* Submit */}
        <s-section>
          <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
            <s-button
              variant="primary"
              onClick={handleSubmit}
              disabled={isSubmitting || selectedScopes.length === 0 || undefined}
            >
              {isSubmitting ? "Generating..." : "Generate API Access"}
            </s-button>
            <s-button onClick={() => navigate("/app/connections")}>Cancel</s-button>
          </div>
        </s-section>
      </div>

      <s-section slot="aside" heading="How it works">
        <s-unordered-list>
          <s-list-item>All API access is <strong>read-only</strong> (GET only)</s-list-item>
          <s-list-item>API keys are <strong>hashed</strong> -- save them when shown</s-list-item>
          <s-list-item>OAuth2 provides <strong>token refresh</strong> for long-lived access</s-list-item>
          <s-list-item>Scopes control which <strong>data types</strong> are accessible</s-list-item>
        </s-unordered-list>
      </s-section>

      <s-section slot="aside" heading="Auth types comparison">
        <s-box padding="base" borderWidth="base" borderRadius="base" background="subdued">
          <div style={{ fontSize: "12px", lineHeight: "18px" }}>
            <div style={{ marginBottom: "8px" }}>
              <strong>API Key</strong> -- Send via <code>X-Api-Key</code> header. Simple and fast. Good for trusted server environments.
            </div>
            <div>
              <strong>OAuth2</strong> -- Uses <code>Authorization: Bearer</code> tokens with auto-refresh. Better for multi-tenant CRM platforms.
            </div>
          </div>
        </s-box>
      </s-section>
    </s-page>
  );
}

export const headers: HeadersFunction = (headersArgs) => {
  return boundary.headers(headersArgs);
};
