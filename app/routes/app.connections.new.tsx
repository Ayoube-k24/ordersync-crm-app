import type { HeadersFunction, ActionFunctionArgs, LoaderFunctionArgs } from "react-router";
import { useActionData, useLoaderData, useSubmit, useNavigation, useNavigate } from "react-router";
import { useState, useCallback } from "react";
import { authenticate } from "../shopify.server";
import { boundary } from "@shopify/shopify-app-react-router/server";
import db from "../db.server";
import { generateApiKey, generateOAuthCredentials } from "../lib/api-auth.server";

// ── Data ─────────────────────────────────────────────────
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

const SCOPE_ENDPOINTS: Record<string, { path: string; desc: string }[]> = {
  "read:products": [
    { path: "/api/v1/shop", desc: "Shop information" },
    { path: "/api/v1/products", desc: "List products" },
    { path: "/api/v1/products/:id", desc: "Product detail" },
  ],
  "read:customers": [
    { path: "/api/v1/customers", desc: "List customers" },
    { path: "/api/v1/customers/:id", desc: "Customer detail" },
  ],
  "read:orders": [
    { path: "/api/v1/orders", desc: "List orders" },
    { path: "/api/v1/orders/:id", desc: "Order detail" },
  ],
  "read:inventory": [
    { path: "/api/v1/inventory", desc: "Inventory levels" },
  ],
};

const AUTH_ICONS: Record<string, string> = {
  api_key: "🔑",
  oauth: "🔒",
  both: "🛡️",
};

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

  if (!connectionName) return { error: "Connection name is required.", credentials: null };
  if (!scopesRaw) return { error: "At least one scope must be selected.", credentials: null };
  if ((authMethod === "oauth" || authMethod === "both") && !redirectUri?.trim()) {
    return { error: "Redirect URI is required for OAuth2 authentication.", credentials: null };
  }

  const scopes = scopesRaw;
  const type = crmType || "generic";

  let expiresAt: Date | null = null;
  if (expiration && expiration !== "never") {
    expiresAt = new Date(Date.now() + parseInt(expiration, 10) * 86400000);
  }

  try {
    const connection = await db.crmConnection.create({
      data: { name: connectionName, type, shop: shopDomain, status: "active" },
    });

    const credentials: Record<string, string> = {
      connectionId: connection.id, shopDomain, connectionName, crmType: type, authMethod, scopes,
    };

    if (authMethod === "api_key" || authMethod === "both") {
      const { rawKey, keyHash, keyPrefix } = await generateApiKey();
      await db.apiKey.create({
        data: { keyHash, keyPrefix, shop: shopDomain, scopes, label: `${connectionName} - API Key`, expiresAt, connectionId: connection.id },
      });
      credentials.apiKey = rawKey;
      if (expiresAt) credentials.apiKeyExpiresAt = expiresAt.toISOString();
    }

    if (authMethod === "oauth" || authMethod === "both") {
      const { clientId, clientSecret, clientSecretHash } = await generateOAuthCredentials();
      await db.oAuthClient.create({
        data: { clientId, clientSecret: clientSecretHash, redirectUri: redirectUri.trim(), shop: shopDomain, scopes, connectionId: connection.id },
      });
      credentials.oauthClientId = clientId;
      credentials.oauthClientSecret = clientSecret;
      credentials.redirectUri = redirectUri.trim();
    }

    return { error: null, credentials };
  } catch (err) {
    console.error("[NewConnection action] Error:", err);
    return { error: `Failed to create connection: ${err instanceof Error ? err.message : String(err)}`, credentials: null };
  }
};

// ── Styles ──────────────────────────────────────────────
const inputStyle: React.CSSProperties = {
  width: "100%", padding: "10px 14px", fontSize: "14px", border: "1px solid #8c9196",
  borderRadius: "8px", backgroundColor: "#fff", color: "#202223", boxSizing: "border-box",
};

const inputError: React.CSSProperties = {
  ...inputStyle, borderColor: "#d72c0d",
};

const labelStyle: React.CSSProperties = {
  display: "block", fontSize: "14px", fontWeight: 600, color: "#202223", marginBottom: "6px",
};

const helpText: React.CSSProperties = {
  fontSize: "12px", color: "#6d7175", marginTop: "4px",
};

const errorText: React.CSSProperties = {
  fontSize: "12px", color: "#d72c0d", marginTop: "4px",
};

const fieldGroup: React.CSSProperties = {
  marginBottom: "18px",
};

const codeBlock: React.CSSProperties = {
  display: "block", padding: "12px 14px", background: "#1e1e1e", color: "#d4d4d4",
  borderRadius: "8px", fontSize: "13px", fontFamily: "monospace", wordBreak: "break-all",
  lineHeight: 1.6, marginTop: "6px",
};

const authCard = (selected: boolean): React.CSSProperties => ({
  flex: "1 1 170px", minWidth: "170px", padding: "22px 16px",
  border: selected ? "2px solid #008060" : "1px solid #c9cccf",
  borderRadius: "12px", backgroundColor: selected ? "#f0fdf4" : "#fff",
  cursor: "pointer", transition: "all 0.15s ease", textAlign: "center",
  boxShadow: selected ? "0 2px 8px rgba(0,128,96,0.12)" : "none",
});

const scopeRow = (checked: boolean): React.CSSProperties => ({
  display: "flex", alignItems: "flex-start", gap: "12px", padding: "14px",
  border: `1px solid ${checked ? "#008060" : "#e1e3e5"}`,
  borderRadius: "8px", cursor: "pointer", transition: "all 0.1s ease",
  backgroundColor: checked ? "#f0fdf4" : "#fff",
});

const scopeChip: React.CSSProperties = {
  display: "inline-block", padding: "3px 10px", fontSize: "11px", fontWeight: 500,
  borderRadius: "12px", backgroundColor: "#e4f5ee", color: "#006e52",
};

const methodBadge: React.CSSProperties = {
  display: "inline-block", padding: "2px 8px", fontSize: "11px", fontWeight: 700,
  borderRadius: "4px", backgroundColor: "#e3f1df", color: "#1a7e42", fontFamily: "monospace",
};

const th: React.CSSProperties = {
  padding: "8px 10px", fontSize: "12px", fontWeight: 600, color: "#6d7175",
  textTransform: "uppercase", letterSpacing: "0.5px", textAlign: "left",
  borderBottom: "2px solid #e1e3e5", whiteSpace: "nowrap",
};

const tdStyle: React.CSSProperties = {
  padding: "8px 10px", fontSize: "13px", borderBottom: "1px solid #f1f2f3", verticalAlign: "middle",
};

const baseUrlBox: React.CSSProperties = {
  display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap",
  padding: "12px 14px", background: "#f1f8f5", border: "1px solid #c9e8d9", borderRadius: "8px",
  marginBottom: "12px",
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
  const [selectedScopes, setSelectedScopes] = useState<string[]>(AVAILABLE_SCOPES.map((s) => s.value));
  const [expiration, setExpiration] = useState("never");
  const [redirectUri, setRedirectUri] = useState("");
  const [submitted, setSubmitted] = useState(false);

  const toggleScope = useCallback((scope: string) => {
    setSelectedScopes((prev) => prev.includes(scope) ? prev.filter((s) => s !== scope) : [...prev, scope]);
  }, []);

  // Validation
  const nameInvalid = submitted && !connectionName.trim();
  const scopesInvalid = submitted && selectedScopes.length === 0;
  const redirectInvalid = submitted && (authMethod === "oauth" || authMethod === "both") && !redirectUri.trim();

  const handleSubmit = useCallback(() => {
    setSubmitted(true);

    if (!connectionName.trim() || selectedScopes.length === 0) return;
    if ((authMethod === "oauth" || authMethod === "both") && !redirectUri.trim()) return;

    const fd = new FormData();
    fd.set("connectionName", connectionName);
    fd.set("crmType", crmType);
    fd.set("authMethod", authMethod);
    fd.set("scopes", selectedScopes.join(","));
    fd.set("expiration", expiration);
    fd.set("redirectUri", redirectUri);
    submit(fd, { method: "post" });
  }, [connectionName, crmType, authMethod, selectedScopes, expiration, redirectUri, submit]);

  // ── Credentials result ────────────────────────────────
  if (actionData?.credentials) {
    const creds = actionData.credentials;
    const grantedScopes = creds.scopes?.split(",") || [];

    // Build authorized endpoint list from scopes
    const endpoints: { path: string; desc: string }[] = [];
    const seen = new Set<string>();
    grantedScopes.forEach((s: string) => {
      const eps = SCOPE_ENDPOINTS[s];
      if (eps) eps.forEach((ep) => { if (!seen.has(ep.path)) { seen.add(ep.path); endpoints.push(ep); } });
    });

    return (
      <s-page heading="API Access Generated">
        <s-section>
          <s-banner tone="warning">Save these credentials now — they will NOT be shown again.</s-banner>
        </s-section>

        {/* Summary */}
        <s-section heading="Connection Summary">
          <s-box padding="base" borderWidth="base" borderRadius="base">
            <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
              {[
                { label: "Name", value: creds.connectionName },
                { label: "CRM Type", badge: creds.crmType },
                { label: "Store", value: creds.shopDomain },
                { label: "Auth", badgeTone: "info", badge: creds.authMethod === "api_key" ? "API Key" : creds.authMethod === "oauth" ? "OAuth2" : "API Key + OAuth2" },
              ].map((row) => (
                <div key={row.label} style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                  <span style={{ fontSize: "13px", color: "#6d7175", minWidth: "90px" }}>{row.label}:</span>
                  {row.value && <strong>{row.value}</strong>}
                  {row.badge && <s-badge tone={(row as any).badgeTone}>{row.badge}</s-badge>}
                </div>
              ))}
              <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
                <span style={{ fontSize: "13px", color: "#6d7175", minWidth: "90px" }}>Scopes:</span>
                {grantedScopes.map((s: string) => <span key={s} style={scopeChip}>{s}</span>)}
              </div>
              {creds.apiKeyExpiresAt && (
                <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                  <span style={{ fontSize: "13px", color: "#6d7175", minWidth: "90px" }}>Expires:</span>
                  <span>{new Date(creds.apiKeyExpiresAt).toLocaleDateString()}</span>
                </div>
              )}
            </div>
          </s-box>
        </s-section>

        {/* API Key */}
        {creds.apiKey && (
          <s-section heading="API Key Credentials">
            <div style={{ border: "1px solid #e1e3e5", borderLeft: "4px solid #008060", borderRadius: "10px", padding: "18px", backgroundColor: "#fff" }}>
              <div style={{ marginBottom: "8px" }}><strong>API Key</strong></div>
              <code style={codeBlock}>{creds.apiKey}</code>
              <div style={{ marginTop: "16px", marginBottom: "8px" }}><strong>Example usage</strong></div>
              <code style={codeBlock}>
                curl -H &quot;X-Api-Key: {creds.apiKey}&quot; \{"\n"}  {appUrl}/api/v1/shop
              </code>
            </div>
          </s-section>
        )}

        {/* OAuth2 */}
        {creds.oauthClientId && (
          <s-section heading="OAuth2 Credentials">
            <div style={{ border: "1px solid #e1e3e5", borderLeft: "4px solid #1f5199", borderRadius: "10px", padding: "18px", backgroundColor: "#fff" }}>
              <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
                <div>
                  <strong style={{ fontSize: "13px" }}>Client ID</strong>
                  <code style={codeBlock}>{creds.oauthClientId}</code>
                </div>
                <div>
                  <strong style={{ fontSize: "13px" }}>Client Secret</strong>
                  <code style={codeBlock}>{creds.oauthClientSecret}</code>
                </div>
                <div>
                  <strong style={{ fontSize: "13px" }}>Redirect URI</strong>
                  <code style={codeBlock}>{creds.redirectUri}</code>
                </div>
                <div>
                  <strong style={{ fontSize: "13px" }}>Authorization URL</strong>
                  <code style={codeBlock}>
                    GET {appUrl}/api/oauth/authorize?client_id={creds.oauthClientId}&amp;redirect_uri={encodeURIComponent(creds.redirectUri || "")}&amp;response_type=code&amp;scope={encodeURIComponent(creds.scopes || "")}
                  </code>
                </div>
                <div>
                  <strong style={{ fontSize: "13px" }}>Token URL</strong>
                  <code style={codeBlock}>POST {appUrl}/api/oauth/token</code>
                </div>
              </div>
            </div>
          </s-section>
        )}

        {/* Authorized endpoints */}
        <s-section heading="Authorized Endpoints">
          <div style={baseUrlBox}>
            <span style={{ fontSize: "12px", color: "#1a7e42", fontWeight: 600 }}>Base URL</span>
            <code style={{ fontSize: "13px", fontWeight: 600, color: "#202223" }}>{appUrl}</code>
          </div>
          <s-box padding="base" borderWidth="base" borderRadius="base">
            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse" }}>
                <thead>
                  <tr>
                    <th style={th}>Method</th>
                    <th style={th}>Path</th>
                    <th style={th}>Description</th>
                  </tr>
                </thead>
                <tbody>
                  {endpoints.map((ep) => (
                    <tr key={ep.path}>
                      <td style={tdStyle}><span style={methodBadge}>GET</span></td>
                      <td style={tdStyle}><code style={{ fontSize: "13px", fontWeight: 500 }}>{ep.path}</code></td>
                      <td style={tdStyle}>{ep.desc}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </s-box>
        </s-section>

        <s-section>
          <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
            <s-button variant="primary" onClick={() => navigate("/app/connections")}>View All Connections</s-button>
            <s-button onClick={() => navigate("/app/connections/new")}>Generate Another</s-button>
            <s-button variant="tertiary" onClick={() => navigate("/app/docs")}>API Documentation</s-button>
          </div>
        </s-section>
      </s-page>
    );
  }

  // ── Form view ─────────────────────────────────────────
  return (
    <s-page heading="Generate API Access">
      <div style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
        {/* Store info */}
        <s-section heading="Shopify Store">
          <div style={{ padding: "12px 14px", background: "#f6f6f7", borderRadius: "8px", display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
            <span style={{ fontSize: "14px", color: "#6d7175" }}>Connected store:</span>
            <strong style={{ fontSize: "14px" }}>{shop}</strong>
            <s-badge tone="success">Active</s-badge>
          </div>
        </s-section>

        {/* Connection details */}
        <s-section heading="Connection Details">
          <div style={fieldGroup}>
            <label style={labelStyle} htmlFor="conn-name">Connection Name</label>
            <input
              id="conn-name" type="text"
              style={nameInvalid ? inputError : inputStyle}
              placeholder="e.g. HubSpot Production"
              value={connectionName}
              onChange={(e) => setConnectionName(e.target.value)}
            />
            {nameInvalid
              ? <div style={errorText}>Connection name is required</div>
              : <div style={helpText}>A descriptive name to identify this API access</div>
            }
          </div>
          <div style={fieldGroup}>
            <label style={labelStyle} htmlFor="conn-type">CRM Type</label>
            <select id="conn-type" style={{ ...inputStyle, appearance: "auto" }} value={crmType} onChange={(e) => setCrmType(e.target.value)}>
              {CRM_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
            </select>
          </div>
        </s-section>

        {/* Auth method */}
        <s-section heading="Authentication Method">
          <div style={helpText}>Choose how the CRM will authenticate with the API</div>
          <div style={{ display: "flex", gap: "12px", marginTop: "12px", flexWrap: "wrap" }}>
            {[
              { key: "api_key", label: "API Key", desc: "Simple header auth. Best for server integrations." },
              { key: "oauth", label: "OAuth2", desc: "Token-based with refresh. Best for CRM platforms." },
              { key: "both", label: "Both", desc: "Both API Key and OAuth2 for max flexibility." },
            ].map((m) => (
              <div key={m.key} style={authCard(authMethod === m.key)} onClick={() => setAuthMethod(m.key)}>
                <div style={{ fontSize: "28px", marginBottom: "8px", lineHeight: 1 }}>{AUTH_ICONS[m.key]}</div>
                <div style={{ fontWeight: 600, fontSize: "15px", marginBottom: "6px", color: "#202223" }}>{m.label}</div>
                <div style={{ fontSize: "12px", color: "#6d7175", lineHeight: "18px" }}>{m.desc}</div>
                {authMethod === m.key && (
                  <div style={{ marginTop: "10px" }}><s-badge tone="success">Selected</s-badge></div>
                )}
              </div>
            ))}
          </div>
        </s-section>

        {/* OAuth redirect */}
        {(authMethod === "oauth" || authMethod === "both") && (
          <s-section heading="OAuth2 Configuration">
            <div style={fieldGroup}>
              <label style={labelStyle} htmlFor="conn-redirect">Redirect URI</label>
              <input
                id="conn-redirect" type="url"
                style={redirectInvalid ? inputError : inputStyle}
                placeholder="https://your-crm.com/oauth/callback"
                value={redirectUri}
                onChange={(e) => setRedirectUri(e.target.value)}
              />
              {redirectInvalid
                ? <div style={errorText}>Redirect URI is required for OAuth2</div>
                : <div style={helpText}>The CRM&apos;s callback URL for authorization codes</div>
              }
            </div>
          </s-section>
        )}

        {/* API Key expiration */}
        {(authMethod === "api_key" || authMethod === "both") && (
          <s-section heading="API Key Expiration">
            <div style={fieldGroup}>
              <label style={labelStyle} htmlFor="conn-exp">Key validity period</label>
              <select id="conn-exp" style={{ ...inputStyle, appearance: "auto" }} value={expiration} onChange={(e) => setExpiration(e.target.value)}>
                {EXPIRATION_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
              <div style={helpText}>After expiration the key must be regenerated</div>
            </div>
          </s-section>
        )}

        {/* Scopes */}
        <s-section heading="Data Access (Scopes)">
          <div style={helpText}>Select which Shopify data this connection can read. All access is read-only.</div>
          <div style={{ display: "flex", flexDirection: "column", gap: "8px", marginTop: "12px" }}>
            {AVAILABLE_SCOPES.map((scope) => {
              const isChecked = selectedScopes.includes(scope.value);
              return (
                <label key={scope.value} style={scopeRow(isChecked)}>
                  <input type="checkbox" checked={isChecked} onChange={() => toggleScope(scope.value)} style={{ marginTop: "2px", accentColor: "#008060" }} />
                  <div>
                    <div style={{ fontWeight: 600, fontSize: "14px", color: "#202223" }}>
                      {scope.label}
                    </div>
                    <code style={{ fontSize: "12px", color: "#6d7175", fontWeight: 400, fontFamily: "monospace" }}>{scope.value}</code>
                    <div style={{ fontSize: "12px", color: "#6d7175", marginTop: "2px" }}>{scope.description}</div>
                  </div>
                </label>
              );
            })}
          </div>
          {scopesInvalid && (
            <div style={errorText}>At least one scope must be selected.</div>
          )}
        </s-section>

        {/* Error from server */}
        {actionData?.error && (
          <s-section><s-banner tone="critical">{actionData.error}</s-banner></s-section>
        )}

        {/* Submit */}
        <s-section>
          <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
            <s-button variant="primary" onClick={handleSubmit} disabled={isSubmitting || undefined}>
              {isSubmitting ? "Generating..." : "Generate API Access"}
            </s-button>
            <s-button onClick={() => navigate("/app/connections")}>Cancel</s-button>
          </div>
        </s-section>
      </div>

      {/* Sidebar */}
      <s-section slot="aside" heading="How it works">
        <s-unordered-list>
          <s-list-item>All API access is <strong>read-only</strong> (GET only)</s-list-item>
          <s-list-item>API keys are <strong>hashed</strong> — save them when shown</s-list-item>
          <s-list-item>OAuth2 provides <strong>token refresh</strong> for long-lived access</s-list-item>
          <s-list-item>Scopes control which <strong>data types</strong> are accessible</s-list-item>
        </s-unordered-list>
      </s-section>

      <s-section slot="aside" heading="Auth comparison">
        <s-box padding="base" borderWidth="base" borderRadius="base" background="subdued">
          <div style={{ fontSize: "12px", lineHeight: "20px" }}>
            <div style={{ marginBottom: "10px" }}>
              <strong>API Key</strong> — Send via <code>X-Api-Key</code> header. Simple, fast, for trusted servers.
            </div>
            <div>
              <strong>OAuth2</strong> — Uses <code>Authorization: Bearer</code> tokens with auto-refresh. For CRM platforms.
            </div>
            <div style={{ marginTop: "12px" }}>
              <s-link href="/app/docs">Full documentation →</s-link>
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
