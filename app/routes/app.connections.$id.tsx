import type { HeadersFunction, LoaderFunctionArgs, ActionFunctionArgs } from "react-router";
import { useLoaderData, useActionData, useSubmit, useNavigation, useNavigate } from "react-router";
import { useState } from "react";
import { authenticate } from "../shopify.server";
import { boundary } from "@shopify/shopify-app-react-router/server";
import db from "../db.server";
import { generateApiKey, generateOAuthCredentials } from "../lib/api-auth.server";

// ── Loader ──────────────────────────────────────────────
export const loader = async ({ request, params }: LoaderFunctionArgs) => {
  await authenticate.admin(request);

  const connection = await db.crmConnection.findUnique({
    where: { id: params.id },
    include: {
      apiKeys: { orderBy: { createdAt: "desc" } },
      oauthClients: {
        orderBy: { createdAt: "desc" },
        include: { _count: { select: { tokens: true } } },
      },
      accessLogs: { orderBy: { createdAt: "desc" }, take: 20 },
    },
  });

  if (!connection) {
    throw new Response("Connection not found", { status: 404 });
  }

  // Determine auth type based on existing credentials
  const hasApiKeys = connection.apiKeys.length > 0;
  const hasOAuth = connection.oauthClients.length > 0;
  const authType = hasApiKeys && hasOAuth ? "both" : hasOAuth ? "oauth" : "api_key";

  // Collect all unique scopes from API keys and OAuth clients
  const allScopes = new Set<string>();
  connection.apiKeys.forEach((k: any) => k.scopes?.split(",").forEach((s: string) => allScopes.add(s.trim())));
  connection.oauthClients.forEach((c: any) => c.scopes?.split(",").forEach((s: string) => allScopes.add(s.trim())));

  const appUrl = (process.env.SHOPIFY_APP_URL || new URL(request.url).origin).replace(/\/$/, "");

  return {
    connection,
    authType,
    activeScopes: Array.from(allScopes),
    appUrl,
  };
};

// ── Action ──────────────────────────────────────────────
export const action = async ({ request, params }: ActionFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const formData = await request.formData();
  const actionType = formData.get("_action") as string;

  try {
    // -- Generate new API Key --
    if (actionType === "generate_api_key") {
      const { rawKey, keyHash, keyPrefix } = await generateApiKey();
      const label = formData.get("label") as string;
      const scopes = formData.get("scopes") as string || "read:customers,read:orders,read:products,read:inventory";
      const expirationDays = formData.get("expiration") as string;

      let expiresAt: Date | null = null;
      if (expirationDays && expirationDays !== "never") {
        const days = parseInt(expirationDays, 10);
        expiresAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
      }

      await db.apiKey.create({
        data: {
          keyHash,
          keyPrefix,
          shop: session.shop,
          scopes,
          label: label || "New API Key",
          expiresAt,
          connectionId: params.id!,
        },
      });

      return { newApiKey: rawKey, newOAuth: null, error: null };
    }

    // -- Revoke API Key --
    if (actionType === "revoke_api_key") {
      const keyId = formData.get("keyId") as string;
      await db.apiKey.update({
        where: { id: keyId },
        data: { isActive: false },
      });
      return { newApiKey: null, newOAuth: null, error: null };
    }

    // -- Generate OAuth Client --
    if (actionType === "generate_oauth") {
      const { clientId, clientSecret, clientSecretHash } = await generateOAuthCredentials();
      const redirectUri = formData.get("redirectUri") as string || "https://example.com/callback";
      const scopes = formData.get("scopes") as string || "read:customers,read:orders,read:products,read:inventory";

      await db.oAuthClient.create({
        data: {
          clientId,
          clientSecret: clientSecretHash,
          redirectUri,
          shop: session.shop,
          scopes,
          connectionId: params.id!,
        },
      });

      return { newApiKey: null, newOAuth: { clientId, clientSecret, redirectUri }, error: null };
    }

    // -- Revoke OAuth Client --
    if (actionType === "revoke_oauth") {
      const oauthId = formData.get("oauthId") as string;
      await db.oAuthClient.update({
        where: { id: oauthId },
        data: { isActive: false },
      });
      return { newApiKey: null, newOAuth: null, error: null };
    }

    // -- Update connection info --
    if (actionType === "update_connection") {
      const newName = (formData.get("connectionName") as string)?.trim();
      const newType = formData.get("crmType") as string;
      const newShopDomain = (formData.get("shopDomain") as string)?.trim();

      if (!newName) {
        return { newApiKey: null, newOAuth: null, error: "Connection name cannot be empty" };
      }

      const updateData: Record<string, string> = {};
      if (newName) updateData.name = newName;
      if (newType) updateData.type = newType;
      if (newShopDomain) updateData.shop = newShopDomain;

      await db.crmConnection.update({
        where: { id: params.id },
        data: updateData,
      });

      // If shop domain changed, update all related records
      if (newShopDomain) {
        await db.apiKey.updateMany({
          where: { connectionId: params.id },
          data: { shop: newShopDomain },
        });
        await db.oAuthClient.updateMany({
          where: { connectionId: params.id },
          data: { shop: newShopDomain },
        });
      }

      return { newApiKey: null, newOAuth: null, error: null };
    }
  } catch (err) {
    console.error("[ConnectionDetail action] Error:", err);
    return {
      newApiKey: null,
      newOAuth: null,
      error: `Operation failed: ${err instanceof Error ? err.message : String(err)}`,
    };
  }

  return { newApiKey: null, newOAuth: null, error: null };
};

// ── Styles ──────────────────────────────────────────────
const btnStyle: React.CSSProperties = {
  padding: "6px 12px",
  fontSize: "13px",
  fontWeight: 600,
  color: "#202223",
  backgroundColor: "#fff",
  border: "1px solid #8c9196",
  borderRadius: "8px",
  cursor: "pointer",
  lineHeight: "20px",
};

const btnPrimaryStyle: React.CSSProperties = {
  ...btnStyle,
  color: "#fff",
  backgroundColor: "#008060",
  borderColor: "#008060",
};

const btnDangerStyle: React.CSSProperties = {
  ...btnStyle,
  color: "#d72c0d",
  borderColor: "#d72c0d",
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

const inputStyle: React.CSSProperties = {
  padding: "6px 10px",
  fontSize: "13px",
  border: "1px solid #8c9196",
  borderRadius: "6px",
  minWidth: "250px",
  boxSizing: "border-box",
};

const labelStyle: React.CSSProperties = {
  display: "block",
  fontSize: "13px",
  fontWeight: 600,
  color: "#202223",
  marginBottom: "4px",
};

const CRM_TYPES = [
  { value: "generic", label: "Generic CRM" },
  { value: "hubspot", label: "HubSpot" },
  { value: "salesforce", label: "Salesforce" },
  { value: "zoho", label: "Zoho CRM" },
  { value: "pipedrive", label: "Pipedrive" },
  { value: "custom", label: "Custom / Other" },
];

// ── Component ───────────────────────────────────────────
export default function ConnectionDetail() {
  const { connection, authType, activeScopes, appUrl } = useLoaderData<typeof loader>();
  const actionData = useActionData<typeof action>();
  const submit = useSubmit();
  const navigation = useNavigation();
  const navigate = useNavigate();
  const isSubmitting = navigation.state === "submitting";

  // Edit state
  const [editing, setEditing] = useState(false);
  const [editName, setEditName] = useState(connection.name);
  const [editType, setEditType] = useState(connection.type);
  const [editShop, setEditShop] = useState(connection.shop);

  // ── Handlers ────────────────────────────────────────
  const handleSaveConnection = () => {
    const fd = new FormData();
    fd.set("_action", "update_connection");
    fd.set("connectionName", editName);
    fd.set("crmType", editType);
    fd.set("shopDomain", editShop);
    submit(fd, { method: "post" });
    setEditing(false);
  };

  const handleGenerateApiKey = () => {
    const label = prompt("Label for this API key:", `${connection.name} - API Key`);
    if (label !== null) {
      const fd = new FormData();
      fd.set("_action", "generate_api_key");
      fd.set("label", label);
      fd.set("scopes", activeScopes.join(",") || "read:customers,read:orders,read:products,read:inventory");
      submit(fd, { method: "post" });
    }
  };

  const handleRevokeApiKey = (keyId: string) => {
    if (confirm("Revoke this API key? It will stop working immediately.")) {
      const fd = new FormData();
      fd.set("_action", "revoke_api_key");
      fd.set("keyId", keyId);
      submit(fd, { method: "post" });
    }
  };

  const handleGenerateOAuth = () => {
    const uri = prompt("Redirect URI:", "https://your-crm.com/callback");
    if (uri !== null) {
      const fd = new FormData();
      fd.set("_action", "generate_oauth");
      fd.set("redirectUri", uri);
      fd.set("scopes", activeScopes.join(",") || "read:customers,read:orders,read:products,read:inventory");
      submit(fd, { method: "post" });
    }
  };

  const handleRevokeOAuth = (oauthId: string) => {
    if (confirm("Revoke this OAuth2 client? All associated tokens will stop working.")) {
      const fd = new FormData();
      fd.set("_action", "revoke_oauth");
      fd.set("oauthId", oauthId);
      submit(fd, { method: "post" });
    }
  };

  const authLabel = authType === "both" ? "API Key + OAuth2" : authType === "oauth" ? "OAuth2" : "API Key";

  return (
    <s-page heading={connection.name}>
      {/* Error banner */}
      {actionData?.error && (
        <s-section>
          <s-banner tone="critical">{actionData.error}</s-banner>
        </s-section>
      )}

      {/* ── Connection Configuration ──────────────────── */}
      <s-section heading="Connection Configuration">
        <s-box padding="base" borderWidth="base" borderRadius="base">
          {editing ? (
            <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
              <div>
                <label style={labelStyle}>Connection Name</label>
                <input
                  type="text"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  style={{ ...inputStyle, width: "100%" }}
                />
              </div>
              <div>
                <label style={labelStyle}>CRM Type</label>
                <select
                  value={editType}
                  onChange={(e) => setEditType(e.target.value)}
                  style={{
                    ...inputStyle,
                    width: "100%",
                    appearance: "auto",
                    backgroundColor: "#fff",
                  }}
                >
                  {CRM_TYPES.map((t) => (
                    <option key={t.value} value={t.value}>{t.label}</option>
                  ))}
                </select>
              </div>
              <div>
                <label style={labelStyle}>Store Domain</label>
                <input
                  type="text"
                  value={editShop}
                  onChange={(e) => setEditShop(e.target.value)}
                  style={{ ...inputStyle, width: "100%" }}
                />
              </div>
              <div style={{ display: "flex", gap: "8px" }}>
                <button type="button" style={btnPrimaryStyle} onClick={handleSaveConnection} disabled={isSubmitting}>
                  Save Changes
                </button>
                <button type="button" style={btnStyle} onClick={() => {
                  setEditing(false);
                  setEditName(connection.name);
                  setEditType(connection.type);
                  setEditShop(connection.shop);
                }}>
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                <span style={{ fontSize: "13px", color: "#6d7175", minWidth: "120px" }}>Status:</span>
                <s-badge tone={connection.status === "active" ? "success" : "warning"}>{connection.status}</s-badge>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                <span style={{ fontSize: "13px", color: "#6d7175", minWidth: "120px" }}>CRM Type:</span>
                <s-badge>{connection.type}</s-badge>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                <span style={{ fontSize: "13px", color: "#6d7175", minWidth: "120px" }}>Auth Type:</span>
                <s-badge tone="info">{authLabel}</s-badge>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                <span style={{ fontSize: "13px", color: "#6d7175", minWidth: "120px" }}>Store:</span>
                <strong style={{ fontSize: "13px" }}>{connection.shop}</strong>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                <span style={{ fontSize: "13px", color: "#6d7175", minWidth: "120px" }}>Created:</span>
                <span style={{ fontSize: "13px" }}>{new Date(connection.createdAt).toLocaleDateString()}</span>
              </div>
              <div style={{ marginTop: "4px" }}>
                <button type="button" style={btnStyle} onClick={() => setEditing(true)}>
                  Edit Configuration
                </button>
              </div>
            </div>
          )}
        </s-box>
      </s-section>

      {/* ── Active Scopes ─────────────────────────────── */}
      <s-section heading="Active Scopes">
        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
          {activeScopes.length > 0 ? (
            activeScopes.map((scope: string) => (
              <s-badge key={scope} tone="success">{scope}</s-badge>
            ))
          ) : (
            <span style={{ color: "#6d7175", fontSize: "13px" }}>No scopes configured</span>
          )}
        </div>
        <div style={{ marginTop: "8px", fontSize: "12px", color: "#6d7175" }}>
          Scopes define which Shopify data this connection can read. All access is read-only (GET).
        </div>
      </s-section>

      {/* ── Newly Generated API Key ───────────────────── */}
      {actionData?.newApiKey && (
        <s-section heading="New API Key Generated">
          <s-banner tone="warning">
            Save this key now! It will NOT be shown again.
          </s-banner>
          <div style={codeBoxStyle}>
            <div><strong>API Key:</strong></div>
            <div style={{ marginTop: "4px" }}>{actionData.newApiKey}</div>
            <div style={{ marginTop: "12px" }}><strong>Usage:</strong></div>
            <div style={{ marginTop: "4px" }}>
              curl -H &quot;X-Api-Key: {actionData.newApiKey}&quot; {appUrl}/api/v1/shop
            </div>
          </div>
        </s-section>
      )}

      {/* ── Newly Generated OAuth Credentials ─────────── */}
      {actionData?.newOAuth && (
        <s-section heading="New OAuth2 Client Created">
          <s-banner tone="warning">
            Save these credentials now! The secret will NOT be shown again.
          </s-banner>
          <div style={codeBoxStyle}>
            <div><strong>Client ID:</strong></div>
            <div style={{ marginTop: "4px" }}>{actionData.newOAuth.clientId}</div>
            <div style={{ marginTop: "12px" }}><strong>Client Secret:</strong></div>
            <div style={{ marginTop: "4px" }}>{actionData.newOAuth.clientSecret}</div>
            <div style={{ marginTop: "12px" }}><strong>Redirect URI:</strong></div>
            <div style={{ marginTop: "4px" }}>{actionData.newOAuth.redirectUri}</div>
          </div>
        </s-section>
      )}

      {/* ── API Keys Section ──────────────────────────── */}
      <s-section heading="API Keys">
        <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
          <div>
            <button
              type="button"
              style={{ ...btnPrimaryStyle, opacity: isSubmitting ? 0.7 : 1 }}
              onClick={handleGenerateApiKey}
              disabled={isSubmitting}
            >
              {isSubmitting ? "Generating..." : "Generate New API Key"}
            </button>
          </div>

          {connection.apiKeys.length === 0 ? (
            <p style={{ color: "#6d7175", fontSize: "13px" }}>No API keys generated yet.</p>
          ) : (
            connection.apiKeys.map((key: any) => (
              <s-box key={key.id} padding="base" borderWidth="base" borderRadius="base">
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: "8px" }}>
                  <div style={{ flex: 1 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "6px", flexWrap: "wrap" }}>
                      <strong>{key.label || "Unnamed"}</strong>
                      <code style={{ fontSize: "12px", color: "#6d7175" }}>{key.keyPrefix}...</code>
                      <s-badge tone={key.isActive ? "success" : "warning"}>
                        {key.isActive ? "Active" : "Revoked"}
                      </s-badge>
                    </div>
                    <div style={{ display: "flex", gap: "6px", flexWrap: "wrap", marginBottom: "6px" }}>
                      {key.scopes?.split(",").map((scope: string) => (
                        <s-badge key={scope}>{scope.trim()}</s-badge>
                      ))}
                    </div>
                    <div style={{ fontSize: "12px", color: "#6d7175" }}>
                      Last used: {key.lastUsedAt ? new Date(key.lastUsedAt).toLocaleString() : "Never"}
                      {key.expiresAt && (
                        <>
                          {" | "}Expires: {new Date(key.expiresAt).toLocaleDateString()}
                          {new Date(key.expiresAt) < new Date() && (
                            <s-badge tone="critical">Expired</s-badge>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                  {key.isActive && (
                    <button
                      type="button"
                      style={btnDangerStyle}
                      onClick={() => handleRevokeApiKey(key.id)}
                    >
                      Revoke
                    </button>
                  )}
                </div>
              </s-box>
            ))
          )}
        </div>
      </s-section>

      {/* ── OAuth2 Clients Section ────────────────────── */}
      <s-section heading="OAuth2 Clients">
        <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
          <div>
            <button
              type="button"
              style={{ ...btnPrimaryStyle, opacity: isSubmitting ? 0.7 : 1 }}
              onClick={handleGenerateOAuth}
              disabled={isSubmitting}
            >
              {isSubmitting ? "Generating..." : "Generate OAuth2 Client"}
            </button>
          </div>

          {connection.oauthClients.length === 0 ? (
            <p style={{ color: "#6d7175", fontSize: "13px" }}>No OAuth2 clients yet.</p>
          ) : (
            connection.oauthClients.map((client: any) => (
              <s-box key={client.id} padding="base" borderWidth="base" borderRadius="base">
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: "8px" }}>
                  <div style={{ flex: 1 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "6px", flexWrap: "wrap" }}>
                      <span>Client: <code style={{ fontSize: "12px" }}>{client.clientId}</code></span>
                      <s-badge tone={client.isActive ? "success" : "warning"}>
                        {client.isActive ? "Active" : "Revoked"}
                      </s-badge>
                    </div>
                    <div style={{ display: "flex", gap: "6px", flexWrap: "wrap", marginBottom: "6px" }}>
                      {client.scopes?.split(",").map((scope: string) => (
                        <s-badge key={scope}>{scope.trim()}</s-badge>
                      ))}
                    </div>
                    <div style={{ fontSize: "12px", color: "#6d7175" }}>
                      Redirect: {client.redirectUri} | Active tokens: {client._count.tokens}
                    </div>
                  </div>
                  {client.isActive && (
                    <button
                      type="button"
                      style={btnDangerStyle}
                      onClick={() => handleRevokeOAuth(client.id)}
                    >
                      Revoke
                    </button>
                  )}
                </div>
              </s-box>
            ))
          )}
        </div>
      </s-section>

      {/* ── Recent Activity ───────────────────────────── */}
      <s-section heading="Recent Activity">
        {connection.accessLogs.length === 0 ? (
          <p style={{ color: "#6d7175", fontSize: "13px" }}>No API calls recorded yet.</p>
        ) : (
          <s-box padding="base" borderWidth="base" borderRadius="base">
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
              <thead>
                <tr style={{ textAlign: "left", borderBottom: "1px solid #e1e3e5" }}>
                  <th style={{ padding: 6 }}>Time</th>
                  <th style={{ padding: 6 }}>Endpoint</th>
                  <th style={{ padding: 6 }}>Status</th>
                  <th style={{ padding: 6 }}>Duration</th>
                </tr>
              </thead>
              <tbody>
                {connection.accessLogs.map((log: any) => (
                  <tr key={log.id} style={{ borderBottom: "1px solid #f1f2f3" }}>
                    <td style={{ padding: 6 }}>{new Date(log.createdAt).toLocaleString()}</td>
                    <td style={{ padding: 6 }}><code>{log.method} {log.endpoint}</code></td>
                    <td style={{ padding: 6 }}>
                      <s-badge tone={log.status < 400 ? "success" : "critical"}>{log.status}</s-badge>
                    </td>
                    <td style={{ padding: 6 }}>{log.duration ? `${log.duration}ms` : "-"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </s-box>
        )}
      </s-section>

      {/* ── Sidebar ───────────────────────────────────── */}
      <s-section slot="aside" heading="Quick Actions">
        <s-unordered-list>
          <s-list-item>
            <s-link href="/app/connections">Back to Connections</s-link>
          </s-list-item>
          <s-list-item>
            <s-link href="/app/connections/new">Generate New Access</s-link>
          </s-list-item>
          <s-list-item>
            <s-link href="/app/logs">View All Logs</s-link>
          </s-list-item>
        </s-unordered-list>
      </s-section>

      <s-section slot="aside" heading="Auth Info">
        <s-box padding="base" borderWidth="base" borderRadius="base" background="subdued">
          <div style={{ fontSize: "12px", lineHeight: "18px" }}>
            <div style={{ marginBottom: "8px" }}>
              <strong>API Key:</strong> Use header <code>X-Api-Key</code>
            </div>
            <div>
              <strong>OAuth2:</strong> Use header <code>Authorization: Bearer &lt;token&gt;</code>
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
