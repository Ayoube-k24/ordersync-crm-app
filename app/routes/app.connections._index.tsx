import type { HeadersFunction, LoaderFunctionArgs, ActionFunctionArgs } from "react-router";
import { useLoaderData, useSubmit, useNavigation, useNavigate, useSearchParams } from "react-router";
import { authenticate } from "../shopify.server";
import { boundary } from "@shopify/shopify-app-react-router/server";
import db from "../db.server";

// ── Loader ──────────────────────────────────────────────
export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const shop = session.shop;

  const connections = await db.crmConnection.findMany({
    where: { shop },
    orderBy: { createdAt: "desc" },
    include: {
      apiKeys: { select: { id: true, keyPrefix: true, isActive: true, lastUsedAt: true, scopes: true } },
      oauthClients: { select: { id: true, clientId: true, isActive: true, scopes: true } },
      _count: { select: { accessLogs: true } },
    },
  });

  return { connections };
};

// ── Action ──────────────────────────────────────────────
export const action = async ({ request }: ActionFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const shop = session.shop;

  const formData = await request.formData();
  const actionType = formData.get("_action") as string;
  const connectionId = formData.get("connectionId") as string;

  // Verify ownership: the connection must belong to the current shop
  const connection = await db.crmConnection.findUnique({ where: { id: connectionId } });
  if (!connection || connection.shop !== shop) {
    throw new Response("Not found", { status: 404 });
  }

  if (actionType === "toggle") {
    await db.crmConnection.update({
      where: { id: connectionId },
      data: { status: connection.status === "active" ? "inactive" : "active" },
    });
  }

  if (actionType === "delete") {
    await db.accessLog.deleteMany({ where: { connectionId } });
    await db.oAuthToken.deleteMany({ where: { client: { connectionId } } });
    await db.oAuthClient.deleteMany({ where: { connectionId } });
    await db.apiKey.deleteMany({ where: { connectionId } });
    await db.crmConnection.delete({ where: { id: connectionId } });
  }

  return null;
};

// ── Styles ──────────────────────────────────────────────
const segBtn = (active: boolean): React.CSSProperties => ({
  padding: "6px 14px",
  fontSize: "12px",
  fontWeight: 600,
  color: active ? "#fff" : "#44474a",
  backgroundColor: active ? "#008060" : "transparent",
  border: "none",
  borderRadius: "6px",
  cursor: "pointer",
  lineHeight: "18px",
  transition: "all 0.12s ease",
  whiteSpace: "nowrap" as const,
});

const chip = (bg: string, fg: string): React.CSSProperties => ({
  display: "inline-flex",
  alignItems: "center",
  gap: "4px",
  fontSize: "12px",
  padding: "4px 10px",
  borderRadius: "12px",
  fontWeight: 500,
  whiteSpace: "nowrap" as const,
  backgroundColor: bg,
  color: fg,
});

const scopeChip: React.CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  fontSize: "11px",
  padding: "3px 10px",
  borderRadius: "12px",
  fontWeight: 500,
  whiteSpace: "nowrap" as const,
  backgroundColor: "#e4f5ee",
  color: "#006e52",
};

// ── Helpers ─────────────────────────────────────────────
function getAuthType(conn: any): string {
  const hasApi = conn.apiKeys.length > 0;
  const hasOAuth = conn.oauthClients.length > 0;
  if (hasApi && hasOAuth) return "both";
  if (hasOAuth) return "oauth";
  return "api_key";
}

function getAuthLabel(t: string): string {
  if (t === "both") return "API Key + OAuth2";
  if (t === "oauth") return "OAuth2";
  return "API Key";
}

function getUniqueScopes(conn: any): string[] {
  const s = new Set<string>();
  conn.apiKeys.forEach((k: any) => k.scopes?.split(",").forEach((v: string) => s.add(v.trim())));
  conn.oauthClients.forEach((c: any) => c.scopes?.split(",").forEach((v: string) => s.add(v.trim())));
  return Array.from(s);
}

// ── Component ───────────────────────────────────────────
export default function Connections() {
  const { connections } = useLoaderData<typeof loader>();
  const submit = useSubmit();
  const navigation = useNavigation();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const isSubmitting = navigation.state === "submitting";

  const filterAuth = searchParams.get("auth") || "all";
  const filterStatus = searchParams.get("status") || "all";

  const setFilter = (key: string, value: string) => {
    const p = new URLSearchParams(searchParams);
    value === "all" ? p.delete(key) : p.set(key, value);
    setSearchParams(p);
  };

  const filtered = connections.filter((c: any) => {
    if (filterStatus !== "all" && c.status !== filterStatus) return false;
    if (filterAuth !== "all" && getAuthType(c) !== filterAuth) return false;
    return true;
  });

  const handleToggle = (id: string) => {
    const fd = new FormData();
    fd.set("_action", "toggle");
    fd.set("connectionId", id);
    submit(fd, { method: "post" });
  };

  const handleDelete = (id: string) => {
    if (confirm("Delete this connection and all its credentials?")) {
      const fd = new FormData();
      fd.set("_action", "delete");
      fd.set("connectionId", id);
      submit(fd, { method: "post" });
    }
  };

  const totalActive = connections.filter((c: any) => c.status === "active").length;
  const totalApiKey = connections.filter((c: any) => { const t = getAuthType(c); return t === "api_key" || t === "both"; }).length;
  const totalOAuth = connections.filter((c: any) => { const t = getAuthType(c); return t === "oauth" || t === "both"; }).length;
  const isFiltered = filterAuth !== "all" || filterStatus !== "all";

  return (
    <s-page heading="API Access Management">

      {/* ── Top Action Bar ─────────────────────────────── */}
      <s-section>
        <div style={{
          display: "flex", justifyContent: "space-between", alignItems: "center",
          flexWrap: "wrap", gap: "12px",
          padding: "16px 20px",
          background: "linear-gradient(135deg, #f0fdf4 0%, #e8f5e9 100%)",
          border: "1px solid #c9e8d9",
          borderRadius: "12px",
        }}>
          <div>
            <div style={{ fontSize: "16px", fontWeight: 700, color: "#202223" }}>API Access Management</div>
            <div style={{ fontSize: "13px", color: "#6d7175", marginTop: "2px" }}>
              Generate and manage API credentials for your CRM integrations
            </div>
          </div>
          <s-button variant="primary" onClick={() => navigate("/app/connections/new")}>
            + Generate New Access
          </s-button>
        </div>
      </s-section>

      {/* ── Stats + Filters combined ─────────────────────── */}
      {connections.length > 0 && (
        <s-section>
          {/* Stats bar */}
          <div style={{
            display: "flex", flexWrap: "wrap", gap: "0",
            border: "1px solid #e1e3e5", borderRadius: "12px",
            overflow: "hidden", backgroundColor: "#fff",
          }}>
            {[
              { val: connections.length, label: "Total", icon: "📊", bg: "#f6f6f7", accent: "#202223" },
              { val: totalActive, label: "Active", icon: "✅", bg: "#f0fdf4", accent: "#008060" },
              { val: totalApiKey, label: "API Key", icon: "🔑", bg: "#eef3fb", accent: "#1f5199" },
              { val: totalOAuth, label: "OAuth2", icon: "🔒", bg: "#f5f0ff", accent: "#7c3aed" },
            ].map((s, idx) => (
              <div key={s.label} style={{
                flex: "1 1 0", minWidth: "120px",
                display: "flex", alignItems: "center", gap: "12px",
                padding: "18px 20px",
                backgroundColor: s.bg,
                borderRight: idx < 3 ? "1px solid #e1e3e5" : "none",
              }}>
                <span style={{ fontSize: "24px", lineHeight: 1 }}>{s.icon}</span>
                <div>
                  <div style={{ fontSize: "24px", fontWeight: 700, color: s.accent, lineHeight: 1.1 }}>{s.val}</div>
                  <div style={{ fontSize: "12px", color: "#6d7175", fontWeight: 600, marginTop: "2px", textTransform: "uppercase", letterSpacing: "0.5px" }}>{s.label}</div>
                </div>
              </div>
            ))}
          </div>

          {/* Filter toolbar */}
          <div style={{
            display: "flex", alignItems: "center",
            gap: "16px",
            marginTop: "16px",
            padding: "10px 16px",
            backgroundColor: "#fff",
            border: "1px solid #e1e3e5",
            borderRadius: "10px",
            flexWrap: "wrap",
          }}>
            {/* Status segment */}
            <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              <span style={{ fontSize: "12px", color: "#8c9196", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.5px" }}>Status</span>
              <div style={{ display: "flex", gap: "2px", padding: "3px", backgroundColor: "#f6f6f7", borderRadius: "8px" }}>
                {[
                  { v: "all", l: "All" },
                  { v: "active", l: "● Active" },
                  { v: "inactive", l: "○ Inactive" },
                ].map((f) => (
                  <button key={f.v} type="button" style={segBtn(filterStatus === f.v)} onClick={() => setFilter("status", f.v)}>
                    {f.l}
                  </button>
                ))}
              </div>
            </div>

            {/* Divider */}
            <div style={{ width: "1px", height: "28px", backgroundColor: "#e1e3e5" }} />

            {/* Auth segment */}
            <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              <span style={{ fontSize: "12px", color: "#8c9196", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.5px" }}>Auth</span>
              <div style={{ display: "flex", gap: "2px", padding: "3px", backgroundColor: "#f6f6f7", borderRadius: "8px" }}>
                {[
                  { v: "all", l: "All" },
                  { v: "api_key", l: "🔑 API Key" },
                  { v: "oauth", l: "🔒 OAuth2" },
                  { v: "both", l: "🛡️ Both" },
                ].map((f) => (
                  <button key={f.v} type="button" style={segBtn(filterAuth === f.v)} onClick={() => setFilter("auth", f.v)}>
                    {f.l}
                  </button>
                ))}
              </div>
            </div>

            {/* Result count + clear */}
            {isFiltered && (
              <>
                <div style={{ flex: 1 }} />
                <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                  <span style={{
                    fontSize: "12px", fontWeight: 600, color: "#008060",
                    padding: "4px 10px", backgroundColor: "#e4f5ee", borderRadius: "12px",
                  }}>
                    {filtered.length} of {connections.length}
                  </span>
                  <button type="button" onClick={() => { setFilter("status", "all"); setFilter("auth", "all"); }}
                    style={{
                      fontSize: "12px", fontWeight: 600, color: "#d72c0d", backgroundColor: "transparent",
                      border: "none", cursor: "pointer", padding: "4px 6px", borderRadius: "4px",
                    }}>
                    ✕ Clear
                  </button>
                </div>
              </>
            )}
          </div>
        </s-section>
      )}

      {/* ── List ────────────────────────────────────────── */}
      {connections.length === 0 ? (
        <s-section>
          <s-box padding="base" borderWidth="base" borderRadius="base">
            <div style={{ textAlign: "center", padding: "48px 20px" }}>
              <div style={{ fontSize: "40px", marginBottom: "12px", opacity: 0.35 }}>🔑</div>
              <div style={{ fontSize: "17px", fontWeight: 600, marginBottom: "8px", color: "#202223" }}>No API access generated yet</div>
              <div style={{ fontSize: "14px", color: "#6d7175", marginBottom: "24px", maxWidth: "420px", marginInline: "auto", lineHeight: "22px" }}>
                Generate your first API credentials to allow external CRMs to securely read your Shopify store data.
              </div>
              <s-button variant="primary" onClick={() => navigate("/app/connections/new")}>
                Generate API Access
              </s-button>
            </div>
          </s-box>
        </s-section>
      ) : filtered.length === 0 ? (
        <s-section>
          <s-box padding="base" borderWidth="base" borderRadius="base">
            <div style={{ textAlign: "center", padding: "32px 20px" }}>
              <div style={{ fontSize: "14px", color: "#6d7175", marginBottom: "12px" }}>No connections match the current filters.</div>
              <s-button variant="tertiary" onClick={() => { setFilter("status", "all"); setFilter("auth", "all"); }}>
                Clear Filters
              </s-button>
            </div>
          </s-box>
        </s-section>
      ) : (
        <s-section>
          <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
            {filtered.map((conn: any) => {
              const authType = getAuthType(conn);
              const scopes = getUniqueScopes(conn);
              const activeKeys = conn.apiKeys.filter((k: any) => k.isActive).length;
              const activeOAuth = conn.oauthClients.filter((c: any) => c.isActive).length;
              const isActive = conn.status === "active";

              return (
                <div
                  key={conn.id}
                  style={{
                    border: "1px solid #e1e3e5",
                    borderRadius: "12px",
                    borderLeft: `4px solid ${isActive ? "#008060" : "#8c9196"}`,
                    backgroundColor: "#fff",
                    overflow: "hidden",
                  }}
                >
                  {/* Top row: name + status + actions */}
                  <div style={{
                    display: "flex", justifyContent: "space-between", alignItems: "center",
                    padding: "16px 20px 12px", flexWrap: "wrap", gap: "12px",
                    borderBottom: "1px solid #f1f2f3",
                  }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
                      <strong style={{ fontSize: "16px", color: "#202223" }}>{conn.name}</strong>
                      <s-badge tone={isActive ? "success" : "warning"}>{conn.status}</s-badge>
                      <s-badge tone="info">{getAuthLabel(authType)}</s-badge>
                      <s-badge>{conn.type}</s-badge>
                    </div>
                    <div style={{ display: "flex", gap: "8px", flexShrink: 0, alignItems: "center", flexWrap: "wrap" }}>
                      <s-button variant="primary" onClick={() => navigate(`/app/connections/${conn.id}`)}>Manage</s-button>
                      <s-button onClick={() => handleToggle(conn.id)} disabled={isSubmitting || undefined}>
                        {conn.status === "active" ? "Disable" : "Enable"}
                      </s-button>
                      <s-button tone="critical" onClick={() => handleDelete(conn.id)} disabled={isSubmitting || undefined}>
                        Delete
                      </s-button>
                    </div>
                  </div>

                  {/* Bottom row: details */}
                  <div style={{ padding: "14px 20px 16px" }}>
                    {/* Scopes */}
                    {scopes.length > 0 && (
                      <div style={{ display: "flex", gap: "5px", flexWrap: "wrap", marginBottom: "12px" }}>
                        {scopes.map((scope) => (
                          <span key={scope} style={scopeChip}>{scope}</span>
                        ))}
                      </div>
                    )}

                    {/* Meta chips */}
                    <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                      <span style={chip("#eef0fb", "#3b5998")}>Store: {conn.shop}</span>
                      <span style={chip("#fef3cd", "#856404")}>Keys: {activeKeys}/{conn.apiKeys.length}</span>
                      <span style={chip("#f3e8ff", "#6b21a8")}>OAuth: {activeOAuth}/{conn.oauthClients.length}</span>
                      <span style={chip("#f6f6f7", "#6d7175")}>Requests: {conn._count.accessLogs}</span>
                      <span style={chip("#f6f6f7", "#6d7175")}>Created: {new Date(conn.createdAt).toLocaleDateString()}</span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </s-section>
      )}
    </s-page>
  );
}

export const headers: HeadersFunction = (headersArgs) => {
  return boundary.headers(headersArgs);
};

