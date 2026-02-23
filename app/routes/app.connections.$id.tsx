import type { HeadersFunction, LoaderFunctionArgs, ActionFunctionArgs } from "react-router";
import { useLoaderData, useActionData, useSubmit, useNavigation, useNavigate } from "react-router";
import { useState } from "react";
import { authenticate } from "../shopify.server";
import { boundary } from "@shopify/shopify-app-react-router/server";
import db from "../db.server";
import { generateApiKey, generateOAuthCredentials } from "../lib/api-auth.server";

// ── Data ────────────────────────────────────────────────
const AVAILABLE_SCOPES = [
  { value: "read:customers", label: "Customers" },
  { value: "read:orders", label: "Orders" },
  { value: "read:products", label: "Products" },
  { value: "read:inventory", label: "Inventory" },
];

const EXPIRATION_OPTIONS = [
  { value: "never", label: "Never expires" },
  { value: "30", label: "30 days" },
  { value: "90", label: "90 days" },
  { value: "180", label: "6 months" },
  { value: "365", label: "1 year" },
];

const CRM_TYPES = [
  { value: "generic", label: "Generic CRM" },
  { value: "hubspot", label: "HubSpot" },
  { value: "salesforce", label: "Salesforce" },
  { value: "zoho", label: "Zoho CRM" },
  { value: "pipedrive", label: "Pipedrive" },
  { value: "custom", label: "Custom / Other" },
];

// ── Loader ──────────────────────────────────────────────
export const loader = async ({ request, params }: LoaderFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const shop = session.shop;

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

  if (!connection || connection.shop !== shop) {
    throw new Response("Connection not found", { status: 404 });
  }

  const hasApiKeys = connection.apiKeys.length > 0;
  const hasOAuth = connection.oauthClients.length > 0;
  const authType = hasApiKeys && hasOAuth ? "both" : hasOAuth ? "oauth" : "api_key";

  const allScopes = new Set<string>();
  connection.apiKeys.forEach((k: any) => k.scopes?.split(",").forEach((s: string) => allScopes.add(s.trim())));
  connection.oauthClients.forEach((c: any) => c.scopes?.split(",").forEach((s: string) => allScopes.add(s.trim())));

  const appUrl = (process.env.SHOPIFY_APP_URL || new URL(request.url).origin).replace(/\/$/, "");

  return { connection, authType, activeScopes: Array.from(allScopes), appUrl };
};

// ── Action ──────────────────────────────────────────────
export const action = async ({ request, params }: ActionFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const shop = session.shop;
  const formData = await request.formData();
  const actionType = formData.get("_action") as string;

  // Verify ownership: the connection must belong to the current shop
  const ownerCheck = await db.crmConnection.findUnique({ where: { id: params.id } });
  if (!ownerCheck || ownerCheck.shop !== shop) {
    throw new Response("Not found", { status: 404 });
  }

  try {
    if (actionType === "generate_api_key") {
      const { rawKey, keyHash, keyPrefix } = await generateApiKey();
      const label = formData.get("label") as string;
      const scopes = formData.get("scopes") as string || "read:customers,read:orders,read:products,read:inventory";
      const expirationDays = formData.get("expiration") as string;

      let expiresAt: Date | null = null;
      if (expirationDays && expirationDays !== "never") {
        expiresAt = new Date(Date.now() + parseInt(expirationDays, 10) * 86400000);
      }

      await db.apiKey.create({
        data: { keyHash, keyPrefix, shop: session.shop, scopes, label: label || "New API Key", expiresAt, connectionId: params.id! },
      });
      return { newApiKey: rawKey, newOAuth: null, error: null };
    }

    if (actionType === "revoke_api_key") {
      await db.apiKey.update({ where: { id: formData.get("keyId") as string }, data: { isActive: false } });
      return { newApiKey: null, newOAuth: null, error: null };
    }

    if (actionType === "generate_oauth") {
      const { clientId, clientSecret, clientSecretHash } = await generateOAuthCredentials();
      const redirectUri = formData.get("redirectUri") as string || "https://example.com/callback";
      const scopes = formData.get("scopes") as string || "read:customers,read:orders,read:products,read:inventory";
      await db.oAuthClient.create({
        data: { clientId, clientSecret: clientSecretHash, redirectUri, shop: session.shop, scopes, connectionId: params.id! },
      });
      return { newApiKey: null, newOAuth: { clientId, clientSecret, redirectUri }, error: null };
    }

    if (actionType === "revoke_oauth") {
      await db.oAuthClient.update({ where: { id: formData.get("oauthId") as string }, data: { isActive: false } });
      return { newApiKey: null, newOAuth: null, error: null };
    }

    if (actionType === "update_api_key_scopes") {
      const keyId = formData.get("keyId") as string;
      const newScopes = formData.get("scopes") as string;
      if (!keyId) return { newApiKey: null, newOAuth: null, error: "API Key ID is required" };
      if (!newScopes) return { newApiKey: null, newOAuth: null, error: "At least one scope must be selected" };
      await db.apiKey.update({ where: { id: keyId }, data: { scopes: newScopes } });
      return { newApiKey: null, newOAuth: null, error: null };
    }

    if (actionType === "update_oauth_scopes") {
      const oauthId = formData.get("oauthId") as string;
      const newScopes = formData.get("scopes") as string;
      if (!oauthId) return { newApiKey: null, newOAuth: null, error: "OAuth Client ID is required" };
      if (!newScopes) return { newApiKey: null, newOAuth: null, error: "At least one scope must be selected" };
      await db.oAuthClient.update({ where: { id: oauthId }, data: { scopes: newScopes } });
      return { newApiKey: null, newOAuth: null, error: null };
    }

    if (actionType === "update_connection") {
      const newName = (formData.get("connectionName") as string)?.trim();
      const newType = formData.get("crmType") as string;
      if (!newName) return { newApiKey: null, newOAuth: null, error: "Connection name cannot be empty" };

      const updateData: Record<string, string> = {};
      if (newName) updateData.name = newName;
      if (newType) updateData.type = newType;
      // Note: shop domain cannot be changed — it is locked to the installing store

      await db.crmConnection.update({ where: { id: params.id }, data: updateData });

      return { newApiKey: null, newOAuth: null, error: null };
    }
  } catch (err) {
    console.error("[ConnectionDetail action] Error:", err);
    return { newApiKey: null, newOAuth: null, error: `Operation failed: ${err instanceof Error ? err.message : String(err)}` };
  }

  return { newApiKey: null, newOAuth: null, error: null };
};

// ── Styles ──────────────────────────────────────────────
const tableWrap: React.CSSProperties = { overflowX: "auto", WebkitOverflowScrolling: "touch" };

const th: React.CSSProperties = {
  padding: "10px 12px", fontSize: "12px", fontWeight: 600, color: "#6d7175",
  textTransform: "uppercase", letterSpacing: "0.5px", textAlign: "left",
  borderBottom: "2px solid #e1e3e5", whiteSpace: "nowrap",
};

const td: React.CSSProperties = {
  padding: "10px 12px", fontSize: "13px", borderBottom: "1px solid #f1f2f3", verticalAlign: "middle",
};

const codeBlock: React.CSSProperties = {
  display: "block", padding: "12px 14px", background: "#1e1e1e", color: "#d4d4d4",
  borderRadius: "8px", fontSize: "13px", fontFamily: "monospace", wordBreak: "break-all",
  lineHeight: 1.6, marginTop: "8px",
};

const inputStyle: React.CSSProperties = {
  width: "100%", padding: "9px 12px", fontSize: "14px", border: "1px solid #8c9196",
  borderRadius: "8px", boxSizing: "border-box", backgroundColor: "#fff", color: "#202223",
};

const labelStyle: React.CSSProperties = {
  display: "block", fontSize: "13px", fontWeight: 600, color: "#202223", marginBottom: "4px",
};

const scopeChip: React.CSSProperties = {
  display: "inline-block", padding: "3px 10px", fontSize: "11px", fontWeight: 500,
  borderRadius: "12px", backgroundColor: "#e4f5ee", color: "#006e52",
};

const methodBadge: React.CSSProperties = {
  display: "inline-block", padding: "2px 8px", fontSize: "11px", fontWeight: 700,
  borderRadius: "4px", backgroundColor: "#e3f1df", color: "#1a7e42", fontFamily: "monospace",
};

const configRow = (idx: number): React.CSSProperties => ({
  display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap",
  padding: "10px 14px",
  backgroundColor: idx % 2 === 0 ? "#fafbfb" : "#fff",
  borderBottom: "1px solid #f1f2f3",
});

const configLabel: React.CSSProperties = {
  fontSize: "13px", color: "#6d7175", fontWeight: 600, minWidth: "100px", flexShrink: 0,
};

const configValue: React.CSSProperties = {
  fontSize: "14px", color: "#202223", fontWeight: 500,
};

const inlineFormBox: React.CSSProperties = {
  padding: "16px 18px",
  border: "1px solid #c9e8d9",
  borderRadius: "10px",
  backgroundColor: "#f9fefb",
  marginBottom: "14px",
};

const fieldGroup: React.CSSProperties = { marginBottom: "14px" };

const helpText: React.CSSProperties = { fontSize: "12px", color: "#6d7175", marginTop: "3px" };

// ── Component ───────────────────────────────────────────
export default function ConnectionDetail() {
  const { connection, authType, activeScopes, appUrl } = useLoaderData<typeof loader>();
  const actionData = useActionData<typeof action>();
  const submit = useSubmit();
  const navigation = useNavigation();
  const navigate = useNavigate();
  const isSubmitting = navigation.state === "submitting";

  // ── Edit connection state ────────────────────────────
  const [editing, setEditing] = useState(false);
  const [editName, setEditName] = useState(connection.name);
  const [editType, setEditType] = useState(connection.type);
  // Shop domain is read-only — locked to the installing store

  // ── Inline API Key form state ────────────────────────
  const [showKeyForm, setShowKeyForm] = useState(false);
  const [keyLabel, setKeyLabel] = useState(`${connection.name} - API Key`);
  const [keyScopes, setKeyScopes] = useState<string[]>(activeScopes.length > 0 ? [...activeScopes] : AVAILABLE_SCOPES.map((s) => s.value));
  const [keyExpiration, setKeyExpiration] = useState("never");

  // ── Inline OAuth form state ──────────────────────────
  const [showOAuthForm, setShowOAuthForm] = useState(false);
  const [oauthRedirect, setOauthRedirect] = useState("");
  const [oauthScopes, setOauthScopes] = useState<string[]>(activeScopes.length > 0 ? [...activeScopes] : AVAILABLE_SCOPES.map((s) => s.value));

  // ── Edit scopes state ─────────────────────────────────
  const [editingScopesKeyId, setEditingScopesKeyId] = useState<string | null>(null);
  const [editingScopesOAuthId, setEditingScopesOAuthId] = useState<string | null>(null);
  const [editKeyScopes, setEditKeyScopes] = useState<string[]>([]);
  const [editOAuthScopes, setEditOAuthScopes] = useState<string[]>([]);

  const handleSaveConnection = () => {
    const fd = new FormData();
    fd.set("_action", "update_connection");
    fd.set("connectionName", editName);
    fd.set("crmType", editType);
    submit(fd, { method: "post" });
    setEditing(false);
  };

  const handleGenerateApiKey = () => {
    const fd = new FormData();
    fd.set("_action", "generate_api_key");
    fd.set("label", keyLabel);
    fd.set("scopes", keyScopes.join(","));
    fd.set("expiration", keyExpiration);
    submit(fd, { method: "post" });
    setShowKeyForm(false);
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
    if (!oauthRedirect.trim()) return;
    const fd = new FormData();
    fd.set("_action", "generate_oauth");
    fd.set("redirectUri", oauthRedirect.trim());
    fd.set("scopes", oauthScopes.join(","));
    submit(fd, { method: "post" });
    setShowOAuthForm(false);
  };

  const handleRevokeOAuth = (oauthId: string) => {
    if (confirm("Revoke this OAuth2 client? All associated tokens will stop working.")) {
      const fd = new FormData();
      fd.set("_action", "revoke_oauth");
      fd.set("oauthId", oauthId);
      submit(fd, { method: "post" });
    }
  };

  const toggleKeyScope = (s: string) => setKeyScopes((prev) => prev.includes(s) ? prev.filter((x) => x !== s) : [...prev, s]);
  const toggleOAuthScope = (s: string) => setOauthScopes((prev) => prev.includes(s) ? prev.filter((x) => x !== s) : [...prev, s]);

  const toggleEditKeyScope = (s: string) => setEditKeyScopes((prev) => prev.includes(s) ? prev.filter((x) => x !== s) : [...prev, s]);
  const toggleEditOAuthScope = (s: string) => setEditOAuthScopes((prev) => prev.includes(s) ? prev.filter((x) => x !== s) : [...prev, s]);

  const handleStartEditKeyScopes = (keyId: string, currentScopes: string) => {
    setEditingScopesKeyId(keyId);
    setEditKeyScopes(currentScopes.split(",").map((s: string) => s.trim()).filter(Boolean));
  };

  const handleSaveKeyScopes = (keyId: string) => {
    const fd = new FormData();
    fd.set("_action", "update_api_key_scopes");
    fd.set("keyId", keyId);
    fd.set("scopes", editKeyScopes.join(","));
    submit(fd, { method: "post" });
    setEditingScopesKeyId(null);
  };

  const handleStartEditOAuthScopes = (oauthId: string, currentScopes: string) => {
    setEditingScopesOAuthId(oauthId);
    setEditOAuthScopes(currentScopes.split(",").map((s: string) => s.trim()).filter(Boolean));
  };

  const handleSaveOAuthScopes = (oauthId: string) => {
    const fd = new FormData();
    fd.set("_action", "update_oauth_scopes");
    fd.set("oauthId", oauthId);
    fd.set("scopes", editOAuthScopes.join(","));
    submit(fd, { method: "post" });
    setEditingScopesOAuthId(null);
  };

  const authLabel = authType === "both" ? "API Key + OAuth2" : authType === "oauth" ? "OAuth2" : "API Key";
  const isActive = connection.status === "active";

  return (
    <s-page heading={connection.name}>

      {/* ── Top Action Bar ─────────────────────────────── */}
      <s-section>
        <div style={{
          display: "flex", justifyContent: "space-between", alignItems: "center",
          flexWrap: "wrap", gap: "12px",
          padding: "14px 20px",
          background: isActive ? "linear-gradient(135deg, #f0fdf4 0%, #e8f5e9 100%)" : "#fef3cd",
          border: `1px solid ${isActive ? "#c9e8d9" : "#f5c6cb"}`,
          borderRadius: "12px",
        }}>
          <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
            <s-badge tone={isActive ? "success" : "warning"}>{connection.status}</s-badge>
            <s-badge tone="info">{authLabel}</s-badge>
            <span style={{ fontSize: "13px", color: "#6d7175" }}>Created {new Date(connection.createdAt).toLocaleDateString()}</span>
          </div>
          <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
            <s-button onClick={() => setEditing(!editing)}>
              {editing ? "Cancel Edit" : "✏️ Edit"}
            </s-button>
            <s-button onClick={() => navigate("/app/connections")}>← Back</s-button>
          </div>
        </div>
      </s-section>

      {actionData?.error && (
        <s-section><s-banner tone="critical">{actionData.error}</s-banner></s-section>
      )}

      {/* ── Connection Config ──────────────────────────── */}
      <s-section heading="Connection Configuration">
        <s-box padding="none" borderWidth="base" borderRadius="base" style={{ overflow: "hidden" }}>
          {editing ? (
            <div style={{ padding: "18px" }}>
              <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
                <div>
                  <label style={labelStyle}>Connection Name</label>
                  <input type="text" value={editName} onChange={(e) => setEditName(e.target.value)} style={inputStyle} />
                </div>
                <div>
                  <label style={labelStyle}>CRM Type</label>
                  <select value={editType} onChange={(e) => setEditType(e.target.value)} style={{ ...inputStyle, appearance: "auto" }}>
                    {CRM_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
                  </select>
                </div>
                <div style={{ padding: "10px 14px", backgroundColor: "#f6f6f7", borderRadius: "8px" }}>
                  <span style={{ fontSize: "13px", color: "#6d7175" }}>Store: </span>
                  <strong style={{ fontSize: "13px" }}>{connection.shop}</strong>
                  <span style={{ fontSize: "11px", color: "#8c9196", marginLeft: "8px" }}>(locked)</span>
                </div>
                <div style={{ display: "flex", gap: "8px" }}>
                  <s-button variant="primary" onClick={handleSaveConnection} disabled={isSubmitting || undefined}>Save</s-button>
                  <s-button onClick={() => { setEditing(false); setEditName(connection.name); setEditType(connection.type); }}>Cancel</s-button>
                </div>
              </div>
            </div>
          ) : (
            <div>
              {[
                { label: "Status", node: <s-badge tone={isActive ? "success" : "warning"}>{connection.status}</s-badge> },
                { label: "CRM Type", node: <s-badge>{connection.type}</s-badge> },
                { label: "Auth", node: <s-badge tone="info">{authLabel}</s-badge> },
                { label: "Store", node: <span style={configValue}>{connection.shop}</span> },
                { label: "Created", node: <span style={configValue}>{new Date(connection.createdAt).toLocaleDateString()}</span> },
              ].map((row, idx) => (
                <div key={row.label} style={configRow(idx)}>
                  <span style={configLabel}>{row.label}</span>
                  {row.node}
                </div>
              ))}
            </div>
          )}
        </s-box>
      </s-section>

      {/* ── Active Scopes ──────────────────────────────── */}
      <s-section heading="Active Scopes">
        <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
          {activeScopes.length > 0 ? (
            activeScopes.map((s: string) => <span key={s} style={scopeChip}>{s}</span>)
          ) : (
            <span style={{ color: "#6d7175", fontSize: "13px" }}>No scopes configured</span>
          )}
        </div>
        <div style={{ marginTop: "6px", fontSize: "12px", color: "#6d7175" }}>
          Scopes define which Shopify data this connection can read. All access is read-only (GET).
        </div>
      </s-section>

      {/* ── New API Key banner ─────────────────────────── */}
      {actionData?.newApiKey && (
        <s-section heading="New API Key Generated">
          <s-banner tone="warning">Save this key now — it will NOT be shown again.</s-banner>
          <div style={{ border: "1px solid #e1e3e5", borderLeft: "4px solid #008060", borderRadius: "10px", padding: "18px", marginTop: "8px", backgroundColor: "#fff" }}>
            <div style={{ marginBottom: "8px" }}><strong>API Key</strong></div>
            <code style={codeBlock}>{actionData.newApiKey}</code>
            <div style={{ marginTop: "16px", marginBottom: "8px" }}><strong>Usage</strong></div>
            <code style={codeBlock}>
              curl -H &quot;X-Api-Key: {actionData.newApiKey}&quot; {appUrl}/api/v1/shop
            </code>
          </div>
        </s-section>
      )}

      {/* ── New OAuth banner ───────────────────────────── */}
      {actionData?.newOAuth && (
        <s-section heading="New OAuth2 Client Created">
          <s-banner tone="warning">Save these credentials now — the secret will NOT be shown again.</s-banner>
          <div style={{ border: "1px solid #e1e3e5", borderLeft: "4px solid #1f5199", borderRadius: "10px", padding: "18px", marginTop: "8px", backgroundColor: "#fff" }}>
            <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
              <div>
                <strong style={{ fontSize: "13px" }}>Client ID</strong>
                <code style={codeBlock}>{actionData.newOAuth.clientId}</code>
              </div>
              <div>
                <strong style={{ fontSize: "13px" }}>Client Secret</strong>
                <code style={codeBlock}>{actionData.newOAuth.clientSecret}</code>
              </div>
              <div>
                <strong style={{ fontSize: "13px" }}>Redirect URI</strong>
                <code style={codeBlock}>{actionData.newOAuth.redirectUri}</code>
              </div>
            </div>
          </div>
        </s-section>
      )}

      {/* ── API Keys ───────────────────────────────────── */}
      <s-section heading="API Keys">
        {/* Inline generate form */}
        {showKeyForm ? (
          <div style={inlineFormBox}>
            <div style={{ fontSize: "14px", fontWeight: 600, marginBottom: "14px", color: "#202223" }}>Generate New API Key</div>
            <div style={fieldGroup}>
              <label style={labelStyle}>Label</label>
              <input type="text" value={keyLabel} onChange={(e) => setKeyLabel(e.target.value)} style={inputStyle} placeholder="e.g. Production API Key" />
              <div style={helpText}>A name to identify this key</div>
            </div>
            <div style={fieldGroup}>
              <label style={labelStyle}>Scopes</label>
              <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginTop: "4px" }}>
                {AVAILABLE_SCOPES.map((s) => {
                  const checked = keyScopes.includes(s.value);
                  return (
                    <label key={s.value} style={{
                      display: "flex", alignItems: "center", gap: "6px", padding: "6px 12px",
                      border: `1px solid ${checked ? "#008060" : "#c9cccf"}`, borderRadius: "8px",
                      backgroundColor: checked ? "#f0fdf4" : "#fff", cursor: "pointer", fontSize: "13px",
                    }}>
                      <input type="checkbox" checked={checked} onChange={() => toggleKeyScope(s.value)} style={{ accentColor: "#008060" }} />
                      {s.label}
                    </label>
                  );
                })}
              </div>
            </div>
            <div style={fieldGroup}>
              <label style={labelStyle}>Expiration</label>
              <select value={keyExpiration} onChange={(e) => setKeyExpiration(e.target.value)} style={{ ...inputStyle, appearance: "auto", maxWidth: "240px" }}>
                {EXPIRATION_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            </div>
            <div style={{ display: "flex", gap: "8px" }}>
              <s-button variant="primary" onClick={handleGenerateApiKey} disabled={isSubmitting || keyScopes.length === 0 || undefined}>
                {isSubmitting ? "Generating..." : "Generate Key"}
              </s-button>
              <s-button onClick={() => setShowKeyForm(false)}>Cancel</s-button>
            </div>
          </div>
        ) : (
          <div style={{ marginBottom: "14px" }}>
            <s-button variant="primary" onClick={() => setShowKeyForm(true)}>Generate New API Key</s-button>
          </div>
        )}

        {connection.apiKeys.length === 0 ? (
          <div style={{ color: "#6d7175", fontSize: "13px", padding: "8px 0" }}>No API keys generated yet.</div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
            {connection.apiKeys.map((key: any) => {
              const isKeyActive = key.isActive;
              const isExpired = key.expiresAt && new Date(key.expiresAt) < new Date();
              return (
                <div key={key.id} style={{
                  border: "1px solid #e1e3e5",
                  borderLeft: `4px solid ${isKeyActive ? "#008060" : "#d72c0d"}`,
                  borderRadius: "10px",
                  overflow: "hidden",
                  backgroundColor: "#fff",
                }}>
                  {/* Header: name + status */}
                  <div style={{ padding: "12px 16px", borderBottom: "1px solid #f1f2f3", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                      <strong style={{ fontSize: "14px" }}>{key.label || "Unnamed"}</strong>
                      <code style={{ fontSize: "11px", color: "#8c9196", backgroundColor: "#f6f6f7", padding: "2px 8px", borderRadius: "4px" }}>{key.keyPrefix}...</code>
                      <s-badge tone={isKeyActive ? "success" : "warning"}>{isKeyActive ? "Active" : "Revoked"}</s-badge>
                      {isExpired && <s-badge tone="critical">Expired</s-badge>}
                    </div>
                    {isKeyActive && (
                      <s-button tone="critical" onClick={() => handleRevokeApiKey(key.id)} disabled={isSubmitting || undefined}>Revoke</s-button>
                    )}
                  </div>
                  {/* Scopes */}
                  <div style={{ padding: "10px 16px", borderBottom: "1px solid #f1f2f3" }}>
                    {editingScopesKeyId === key.id ? (
                      <div>
                        <div style={{ fontSize: "12px", fontWeight: 600, color: "#202223", marginBottom: "8px" }}>Edit Scopes</div>
                        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginBottom: "10px" }}>
                          {AVAILABLE_SCOPES.map((s) => {
                            const checked = editKeyScopes.includes(s.value);
                            return (
                              <label key={s.value} style={{
                                display: "flex", alignItems: "center", gap: "6px", padding: "6px 12px",
                                border: `1px solid ${checked ? "#008060" : "#c9cccf"}`, borderRadius: "8px",
                                backgroundColor: checked ? "#f0fdf4" : "#fff", cursor: "pointer", fontSize: "13px",
                              }}>
                                <input type="checkbox" checked={checked} onChange={() => toggleEditKeyScope(s.value)} style={{ accentColor: "#008060" }} />
                                {s.label}
                              </label>
                            );
                          })}
                        </div>
                        <div style={{ display: "flex", gap: "8px" }}>
                          <s-button variant="primary" onClick={() => handleSaveKeyScopes(key.id)} disabled={isSubmitting || editKeyScopes.length === 0 || undefined}>
                            {isSubmitting ? "Saving..." : "Save Scopes"}
                          </s-button>
                          <s-button onClick={() => setEditingScopesKeyId(null)}>Cancel</s-button>
                        </div>
                      </div>
                    ) : (
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px", flexWrap: "wrap" }}>
                        <div style={{ display: "flex", gap: "4px", flexWrap: "wrap" }}>
                          {key.scopes?.split(",").map((scope: string) => (
                            <span key={scope} style={scopeChip}>{scope.trim()}</span>
                          ))}
                        </div>
                        {isKeyActive && (
                          <s-button size="micro" onClick={() => handleStartEditKeyScopes(key.id, key.scopes || "")}>✏️ Edit Scopes</s-button>
                        )}
                      </div>
                    )}
                  </div>
                  {/* Meta */}
                  <div style={{ padding: "10px 16px", fontSize: "12px", color: "#6d7175" }}>
                    Last used: {key.lastUsedAt ? new Date(key.lastUsedAt).toLocaleString() : "Never"}
                    {key.expiresAt && <> &middot; Expires: {new Date(key.expiresAt).toLocaleDateString()}</>}
                    &middot; Created: {new Date(key.createdAt).toLocaleDateString()}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </s-section>

      {/* ── OAuth2 Clients ─────────────────────────────── */}
      <s-section heading="OAuth2 Clients">
        {/* Inline generate form */}
        {showOAuthForm ? (
          <div style={inlineFormBox}>
            <div style={{ fontSize: "14px", fontWeight: 600, marginBottom: "14px", color: "#202223" }}>Generate New OAuth2 Client</div>
            <div style={fieldGroup}>
              <label style={labelStyle}>Redirect URI</label>
              <input type="url" value={oauthRedirect} onChange={(e) => setOauthRedirect(e.target.value)} style={inputStyle} placeholder="https://your-crm.com/callback" />
              <div style={helpText}>The CRM&apos;s callback URL for authorization codes</div>
            </div>
            <div style={fieldGroup}>
              <label style={labelStyle}>Scopes</label>
              <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginTop: "4px" }}>
                {AVAILABLE_SCOPES.map((s) => {
                  const checked = oauthScopes.includes(s.value);
                  return (
                    <label key={s.value} style={{
                      display: "flex", alignItems: "center", gap: "6px", padding: "6px 12px",
                      border: `1px solid ${checked ? "#008060" : "#c9cccf"}`, borderRadius: "8px",
                      backgroundColor: checked ? "#f0fdf4" : "#fff", cursor: "pointer", fontSize: "13px",
                    }}>
                      <input type="checkbox" checked={checked} onChange={() => toggleOAuthScope(s.value)} style={{ accentColor: "#008060" }} />
                      {s.label}
                    </label>
                  );
                })}
              </div>
            </div>
            <div style={{ display: "flex", gap: "8px" }}>
              <s-button variant="primary" onClick={handleGenerateOAuth} disabled={isSubmitting || !oauthRedirect.trim() || oauthScopes.length === 0 || undefined}>
                {isSubmitting ? "Generating..." : "Generate OAuth2 Client"}
              </s-button>
              <s-button onClick={() => setShowOAuthForm(false)}>Cancel</s-button>
            </div>
          </div>
        ) : (
          <div style={{ marginBottom: "14px" }}>
            <s-button variant="primary" onClick={() => setShowOAuthForm(true)}>Generate OAuth2 Client</s-button>
          </div>
        )}

        {connection.oauthClients.length === 0 ? (
          <div style={{ color: "#6d7175", fontSize: "13px", padding: "8px 0" }}>No OAuth2 clients yet.</div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
            {connection.oauthClients.map((client: any) => {
              const isClientActive = client.isActive;
              return (
                <div key={client.id} style={{
                  border: "1px solid #e1e3e5",
                  borderLeft: `4px solid ${isClientActive ? "#1f5199" : "#d72c0d"}`,
                  borderRadius: "10px",
                  overflow: "hidden",
                  backgroundColor: "#fff",
                }}>
                  {/* Header */}
                  <div style={{ padding: "12px 16px", borderBottom: "1px solid #f1f2f3", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                      <code style={{ fontSize: "12px" }}>{client.clientId}</code>
                      <s-badge tone={isClientActive ? "success" : "warning"}>{isClientActive ? "Active" : "Revoked"}</s-badge>
                    </div>
                    {isClientActive && (
                      <s-button tone="critical" onClick={() => handleRevokeOAuth(client.id)} disabled={isSubmitting || undefined}>Revoke</s-button>
                    )}
                  </div>
                  {/* Scopes */}
                  <div style={{ padding: "10px 16px", borderBottom: "1px solid #f1f2f3" }}>
                    {editingScopesOAuthId === client.id ? (
                      <div>
                        <div style={{ fontSize: "12px", fontWeight: 600, color: "#202223", marginBottom: "8px" }}>Edit Scopes</div>
                        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginBottom: "10px" }}>
                          {AVAILABLE_SCOPES.map((s) => {
                            const checked = editOAuthScopes.includes(s.value);
                            return (
                              <label key={s.value} style={{
                                display: "flex", alignItems: "center", gap: "6px", padding: "6px 12px",
                                border: `1px solid ${checked ? "#008060" : "#c9cccf"}`, borderRadius: "8px",
                                backgroundColor: checked ? "#f0fdf4" : "#fff", cursor: "pointer", fontSize: "13px",
                              }}>
                                <input type="checkbox" checked={checked} onChange={() => toggleEditOAuthScope(s.value)} style={{ accentColor: "#008060" }} />
                                {s.label}
                              </label>
                            );
                          })}
                        </div>
                        <div style={{ display: "flex", gap: "8px" }}>
                          <s-button variant="primary" onClick={() => handleSaveOAuthScopes(client.id)} disabled={isSubmitting || editOAuthScopes.length === 0 || undefined}>
                            {isSubmitting ? "Saving..." : "Save Scopes"}
                          </s-button>
                          <s-button onClick={() => setEditingScopesOAuthId(null)}>Cancel</s-button>
                        </div>
                      </div>
                    ) : (
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px", flexWrap: "wrap" }}>
                        <div style={{ display: "flex", gap: "4px", flexWrap: "wrap" }}>
                          {client.scopes?.split(",").map((scope: string) => (
                            <span key={scope} style={scopeChip}>{scope.trim()}</span>
                          ))}
                        </div>
                        {isClientActive && (
                          <s-button size="micro" onClick={() => handleStartEditOAuthScopes(client.id, client.scopes || "")}>✏️ Edit Scopes</s-button>
                        )}
                      </div>
                    )}
                  </div>
                  {/* Meta */}
                  <div style={{ padding: "10px 16px", fontSize: "12px", color: "#6d7175" }}>
                    Redirect: {client.redirectUri} &middot; Tokens: {client._count.tokens}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </s-section>

      {/* ── Recent Activity ────────────────────────────── */}
      <s-section heading="Recent Activity">
        {connection.accessLogs.length === 0 ? (
          <s-box padding="base" borderWidth="base" borderRadius="base">
            <div style={{ textAlign: "center", padding: "32px 16px" }}>
              <div style={{ fontSize: "14px", color: "#6d7175", marginBottom: "12px", lineHeight: "22px" }}>
                No API calls recorded yet for this connection. Once your CRM starts sending requests, activity will appear here.
              </div>
              <s-button variant="tertiary" onClick={() => navigate("/app/docs")}>View API Documentation</s-button>
            </div>
          </s-box>
        ) : (
          <s-box padding="base" borderWidth="base" borderRadius="base">
            <div style={tableWrap}>
              <table style={{ width: "100%", borderCollapse: "collapse" }}>
                <thead>
                  <tr>
                    <th style={th}>Time</th>
                    <th style={th}>Endpoint</th>
                    <th style={th}>Status</th>
                    <th style={th}>Duration</th>
                  </tr>
                </thead>
                <tbody>
                  {connection.accessLogs.map((log: any) => (
                    <tr key={log.id}>
                      <td style={{ ...td, whiteSpace: "nowrap" }}>{new Date(log.createdAt).toLocaleString()}</td>
                      <td style={td}>
                        <span style={methodBadge}>{log.method}</span>{" "}
                        <code style={{ fontSize: "12px" }}>{log.endpoint}</code>
                      </td>
                      <td style={td}>
                        <s-badge tone={log.status < 400 ? "success" : "critical"}>{log.status}</s-badge>
                      </td>
                      <td style={td}>{log.duration ? `${log.duration}ms` : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </s-box>
        )}
      </s-section>

      {/* ── Sidebar ────────────────────────────────────── */}
      <s-section slot="aside" heading="Quick Actions">
        <s-unordered-list>
          <s-list-item><s-link href="/app/connections">All Connections</s-link></s-list-item>
          <s-list-item><s-link href="/app/connections/new">Generate New Access</s-link></s-list-item>
          <s-list-item><s-link href="/app/docs">API Documentation</s-link></s-list-item>
          <s-list-item><s-link href="/app/logs">View All Logs</s-link></s-list-item>
        </s-unordered-list>
      </s-section>

      <s-section slot="aside" heading="Authentication">
        <s-box padding="base" borderWidth="base" borderRadius="base" background="subdued">
          <div style={{ fontSize: "12px", lineHeight: "20px" }}>
            <div style={{ marginBottom: "10px" }}>
              <strong>API Key</strong>
              <div style={{ color: "#6d7175", marginTop: "2px" }}>Header: <code>X-Api-Key: osk_xxx</code></div>
            </div>
            <div>
              <strong>OAuth2</strong>
              <div style={{ color: "#6d7175", marginTop: "2px" }}>Header: <code>Authorization: Bearer &lt;token&gt;</code></div>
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
