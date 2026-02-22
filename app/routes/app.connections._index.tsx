import type { HeadersFunction, LoaderFunctionArgs, ActionFunctionArgs } from "react-router";
import { useLoaderData, useSubmit, useNavigation, useNavigate, useSearchParams } from "react-router";
import { authenticate } from "../shopify.server";
import { boundary } from "@shopify/shopify-app-react-router/server";
import db from "../db.server";

// ── Loader ──────────────────────────────────────────────
export const loader = async ({ request }: LoaderFunctionArgs) => {
  await authenticate.admin(request);

  const connections = await db.crmConnection.findMany({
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
  await authenticate.admin(request);

  const formData = await request.formData();
  const actionType = formData.get("_action") as string;
  const connectionId = formData.get("connectionId") as string;

  if (actionType === "toggle") {
    const connection = await db.crmConnection.findUnique({ where: { id: connectionId } });
    if (connection) {
      await db.crmConnection.update({
        where: { id: connectionId },
        data: { status: connection.status === "active" ? "inactive" : "active" },
      });
    }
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
const btnStyle: React.CSSProperties = {
  padding: "6px 12px",
  fontSize: "13px",
  fontWeight: 600,
  color: "#202223",
  backgroundColor: "#fff",
  border: "1px solid #8c9196",
  borderRadius: "8px",
  cursor: "pointer",
  textDecoration: "none",
  display: "inline-block",
  lineHeight: "20px",
};

const btnDangerStyle: React.CSSProperties = {
  ...btnStyle,
  color: "#d72c0d",
  borderColor: "#d72c0d",
};

const filterBtnStyle = (isActive: boolean): React.CSSProperties => ({
  padding: "4px 12px",
  fontSize: "12px",
  fontWeight: 600,
  color: isActive ? "#fff" : "#202223",
  backgroundColor: isActive ? "#008060" : "#fff",
  border: `1px solid ${isActive ? "#008060" : "#c9cccf"}`,
  borderRadius: "20px",
  cursor: "pointer",
  lineHeight: "20px",
  transition: "all 0.1s ease",
});

// ── Helpers ─────────────────────────────────────────────
function getAuthType(conn: any): string {
  const hasApiKeys = conn.apiKeys.length > 0;
  const hasOAuth = conn.oauthClients.length > 0;
  if (hasApiKeys && hasOAuth) return "both";
  if (hasOAuth) return "oauth";
  return "api_key";
}

function getAuthLabel(authType: string): string {
  if (authType === "both") return "API Key + OAuth2";
  if (authType === "oauth") return "OAuth2";
  return "API Key";
}

function getUniqueScopes(conn: any): string[] {
  const scopes = new Set<string>();
  conn.apiKeys.forEach((k: any) => k.scopes?.split(",").forEach((s: string) => scopes.add(s.trim())));
  conn.oauthClients.forEach((c: any) => c.scopes?.split(",").forEach((s: string) => scopes.add(s.trim())));
  return Array.from(scopes);
}

// ── Component ───────────────────────────────────────────
export default function Connections() {
  const { connections } = useLoaderData<typeof loader>();
  const submit = useSubmit();
  const navigation = useNavigation();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const filterAuth = searchParams.get("auth") || "all";
  const filterStatus = searchParams.get("status") || "all";

  const setFilter = (key: string, value: string) => {
    const params = new URLSearchParams(searchParams);
    if (value === "all") {
      params.delete(key);
    } else {
      params.set(key, value);
    }
    setSearchParams(params);
  };

  // Apply filters
  const filteredConnections = connections.filter((conn: any) => {
    const authType = getAuthType(conn);

    if (filterStatus !== "all" && conn.status !== filterStatus) return false;
    if (filterAuth !== "all" && authType !== filterAuth) return false;

    return true;
  });

  const handleToggle = (connectionId: string) => {
    const fd = new FormData();
    fd.set("_action", "toggle");
    fd.set("connectionId", connectionId);
    submit(fd, { method: "post" });
  };

  const handleDelete = (connectionId: string) => {
    if (confirm("Delete this connection and all its API keys/credentials?")) {
      const fd = new FormData();
      fd.set("_action", "delete");
      fd.set("connectionId", connectionId);
      submit(fd, { method: "post" });
    }
  };

  // Stats
  const totalActive = connections.filter((c: any) => c.status === "active").length;
  const totalApiKey = connections.filter((c: any) => getAuthType(c) === "api_key" || getAuthType(c) === "both").length;
  const totalOAuth = connections.filter((c: any) => getAuthType(c) === "oauth" || getAuthType(c) === "both").length;

  return (
    <s-page heading="API Access Management">
      <div slot="primary-action">
        <s-button variant="primary" onClick={() => navigate("/app/connections/new")}>
          Generate New Access
        </s-button>
      </div>

      {/* Stats bar */}
      {connections.length > 0 && (
        <s-section>
          <s-stack direction="inline" gap="base">
            <s-box padding="base" borderWidth="base" borderRadius="base">
              <div style={{ textAlign: "center" }}>
                <div style={{ fontSize: "24px", fontWeight: 700, color: "#202223" }}>{connections.length}</div>
                <div style={{ fontSize: "12px", color: "#6d7175" }}>Total Connections</div>
              </div>
            </s-box>
            <s-box padding="base" borderWidth="base" borderRadius="base">
              <div style={{ textAlign: "center" }}>
                <div style={{ fontSize: "24px", fontWeight: 700, color: "#008060" }}>{totalActive}</div>
                <div style={{ fontSize: "12px", color: "#6d7175" }}>Active</div>
              </div>
            </s-box>
            <s-box padding="base" borderWidth="base" borderRadius="base">
              <div style={{ textAlign: "center" }}>
                <div style={{ fontSize: "24px", fontWeight: 700, color: "#202223" }}>{totalApiKey}</div>
                <div style={{ fontSize: "12px", color: "#6d7175" }}>With API Key</div>
              </div>
            </s-box>
            <s-box padding="base" borderWidth="base" borderRadius="base">
              <div style={{ textAlign: "center" }}>
                <div style={{ fontSize: "24px", fontWeight: 700, color: "#202223" }}>{totalOAuth}</div>
                <div style={{ fontSize: "12px", color: "#6d7175" }}>With OAuth2</div>
              </div>
            </s-box>
          </s-stack>
        </s-section>
      )}

      {/* Filters */}
      {connections.length > 0 && (
        <s-section>
          <div style={{ display: "flex", gap: "16px", flexWrap: "wrap", alignItems: "center" }}>
            <div style={{ display: "flex", gap: "6px", alignItems: "center" }}>
              <span style={{ fontSize: "13px", color: "#6d7175", fontWeight: 600 }}>Status:</span>
              <button type="button" style={filterBtnStyle(filterStatus === "all")} onClick={() => setFilter("status", "all")}>All</button>
              <button type="button" style={filterBtnStyle(filterStatus === "active")} onClick={() => setFilter("status", "active")}>Active</button>
              <button type="button" style={filterBtnStyle(filterStatus === "inactive")} onClick={() => setFilter("status", "inactive")}>Inactive</button>
            </div>
            <div style={{ display: "flex", gap: "6px", alignItems: "center" }}>
              <span style={{ fontSize: "13px", color: "#6d7175", fontWeight: 600 }}>Auth:</span>
              <button type="button" style={filterBtnStyle(filterAuth === "all")} onClick={() => setFilter("auth", "all")}>All</button>
              <button type="button" style={filterBtnStyle(filterAuth === "api_key")} onClick={() => setFilter("auth", "api_key")}>API Key</button>
              <button type="button" style={filterBtnStyle(filterAuth === "oauth")} onClick={() => setFilter("auth", "oauth")}>OAuth2</button>
              <button type="button" style={filterBtnStyle(filterAuth === "both")} onClick={() => setFilter("auth", "both")}>Both</button>
            </div>
          </div>
        </s-section>
      )}

      {/* Empty state */}
      {connections.length === 0 ? (
        <s-section>
          <s-box padding="base" borderWidth="base" borderRadius="base">
            <div style={{ textAlign: "center", padding: "32px" }}>
              <div style={{ fontSize: "32px", marginBottom: "12px" }}>{"\uD83D\uDD17"}</div>
              <h2 style={{ margin: "0 0 8px", fontSize: "16px" }}>No API access generated yet</h2>
              <p style={{ margin: "0 0 16px", color: "#6d7175" }}>
                Generate your first API access to allow CRMs to read your Shopify store data.
              </p>
              <s-button variant="primary" onClick={() => navigate("/app/connections/new")}>
                Generate API Access
              </s-button>
            </div>
          </s-box>
        </s-section>
      ) : filteredConnections.length === 0 ? (
        <s-section>
          <s-box padding="base" borderWidth="base" borderRadius="base">
            <div style={{ textAlign: "center", padding: "24px" }}>
              <p style={{ margin: 0, color: "#6d7175" }}>No connections match the current filters.</p>
            </div>
          </s-box>
        </s-section>
      ) : (
        <s-section>
          <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
            {filteredConnections.map((conn: any) => {
              const authType = getAuthType(conn);
              const scopes = getUniqueScopes(conn);
              const activeApiKeys = conn.apiKeys.filter((k: any) => k.isActive).length;
              const activeOAuth = conn.oauthClients.filter((c: any) => c.isActive).length;

              return (
                <s-box
                  key={conn.id}
                  padding="base"
                  borderWidth="base"
                  borderRadius="base"
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: "12px" }}>
                    <div style={{ flex: 1, minWidth: "240px" }}>
                      {/* Name + badges */}
                      <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "8px", flexWrap: "wrap" }}>
                        <strong style={{ fontSize: "15px" }}>{conn.name}</strong>
                        <s-badge tone={conn.status === "active" ? "success" : "warning"}>
                          {conn.status}
                        </s-badge>
                        <s-badge>{conn.type}</s-badge>
                        <s-badge tone="info">{getAuthLabel(authType)}</s-badge>
                      </div>

                      {/* Scopes */}
                      <div style={{ display: "flex", gap: "4px", flexWrap: "wrap", marginBottom: "8px" }}>
                        {scopes.map((scope) => (
                          <span
                            key={scope}
                            style={{
                              fontSize: "11px",
                              padding: "2px 8px",
                              borderRadius: "10px",
                              backgroundColor: "#e4f5ee",
                              color: "#006e52",
                              fontWeight: 500,
                            }}
                          >
                            {scope}
                          </span>
                        ))}
                      </div>

                      {/* Meta info */}
                      <div style={{ fontSize: "13px", color: "#6d7175" }}>
                        Shop: {conn.shop}
                        {" | "}API Keys: {activeApiKeys}/{conn.apiKeys.length}
                        {" | "}OAuth: {activeOAuth}/{conn.oauthClients.length}
                        {" | "}Requests: {conn._count.accessLogs}
                        {" | "}Created: {new Date(conn.createdAt).toLocaleDateString()}
                      </div>
                    </div>

                    {/* Actions */}
                    <div style={{ display: "flex", gap: "8px", flexShrink: 0, alignItems: "center" }}>
                      <s-button onClick={() => navigate(`/app/connections/${conn.id}`)}>Manage</s-button>
                      <button
                        type="button"
                        style={btnStyle}
                        onClick={() => handleToggle(conn.id)}
                      >
                        {conn.status === "active" ? "Disable" : "Enable"}
                      </button>
                      <button
                        type="button"
                        style={btnDangerStyle}
                        onClick={() => handleDelete(conn.id)}
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                </s-box>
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
