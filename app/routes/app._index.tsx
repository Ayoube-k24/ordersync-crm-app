import type { HeadersFunction, LoaderFunctionArgs } from "react-router";
import { useLoaderData, useNavigate } from "react-router";
import { authenticate } from "../shopify.server";
import { boundary } from "@shopify/shopify-app-react-router/server";
import db from "../db.server";

// ── Loader ──────────────────────────────────────────────
export const loader = async ({ request }: LoaderFunctionArgs) => {
  await authenticate.admin(request);

  const appUrl = (process.env.SHOPIFY_APP_URL || new URL(request.url).origin).replace(/\/$/, "");

  const [
    connectionsCount,
    activeConnectionsCount,
    apiKeysCount,
    oauthClientsCount,
    totalRequests,
    recentLogs,
  ] = await Promise.all([
    db.crmConnection.count(),
    db.crmConnection.count({ where: { status: "active" } }),
    db.apiKey.count({ where: { isActive: true } }),
    db.oAuthClient.count({ where: { isActive: true } }),
    db.accessLog.count(),
    db.accessLog.findMany({
      orderBy: { createdAt: "desc" },
      take: 10,
      include: { connection: true },
    }),
  ]);

  return {
    appUrl,
    connectionsCount,
    activeConnectionsCount,
    apiKeysCount,
    oauthClientsCount,
    totalRequests,
    recentLogs,
  };
};

// ── Shared styles ────────────────────────────────────────
const card: React.CSSProperties = {
  textAlign: "center",
  padding: "16px 12px",
};

const statVal: React.CSSProperties = {
  fontSize: "28px",
  fontWeight: 700,
  color: "#202223",
  lineHeight: 1.2,
};

const statLabel: React.CSSProperties = {
  fontSize: "12px",
  color: "#6d7175",
  marginTop: "4px",
};

const baseUrlBox: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: "10px",
  flexWrap: "wrap",
  padding: "14px 16px",
  background: "#f1f8f5",
  border: "1px solid #c9e8d9",
  borderRadius: "10px",
};

const methodBadge: React.CSSProperties = {
  display: "inline-block",
  padding: "2px 8px",
  fontSize: "11px",
  fontWeight: 700,
  borderRadius: "4px",
  backgroundColor: "#e3f1df",
  color: "#1a7e42",
  letterSpacing: "0.5px",
  fontFamily: "monospace",
};

const scopeBadge: React.CSSProperties = {
  display: "inline-block",
  padding: "2px 8px",
  fontSize: "11px",
  fontWeight: 500,
  borderRadius: "10px",
  backgroundColor: "#e4f5ee",
  color: "#006e52",
};

const pathCode: React.CSSProperties = {
  fontFamily: "monospace",
  fontSize: "13px",
  color: "#202223",
  fontWeight: 500,
};

const tableWrap: React.CSSProperties = {
  overflowX: "auto",
  WebkitOverflowScrolling: "touch",
};

const th: React.CSSProperties = {
  padding: "10px 12px",
  fontSize: "12px",
  fontWeight: 600,
  color: "#6d7175",
  textTransform: "uppercase" as const,
  letterSpacing: "0.5px",
  textAlign: "left",
  borderBottom: "2px solid #e1e3e5",
  whiteSpace: "nowrap",
};

const td: React.CSSProperties = {
  padding: "10px 12px",
  fontSize: "13px",
  borderBottom: "1px solid #f1f2f3",
  verticalAlign: "middle",
};

const stepNum: React.CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  width: "28px",
  height: "28px",
  borderRadius: "50%",
  backgroundColor: "#008060",
  color: "#fff",
  fontWeight: 700,
  fontSize: "13px",
  flexShrink: 0,
};

const stepRow: React.CSSProperties = {
  display: "flex",
  alignItems: "flex-start",
  gap: "12px",
  padding: "12px 0",
};

// ── Endpoint data ────────────────────────────────────────
const ENDPOINTS = [
  { path: "/api/v1/shop", desc: "Shop information", scope: "read:products" },
  { path: "/api/v1/customers", desc: "List customers", scope: "read:customers" },
  { path: "/api/v1/customers/:id", desc: "Customer detail", scope: "read:customers" },
  { path: "/api/v1/orders", desc: "List orders", scope: "read:orders" },
  { path: "/api/v1/orders/:id", desc: "Order detail", scope: "read:orders" },
  { path: "/api/v1/products", desc: "List products", scope: "read:products" },
  { path: "/api/v1/products/:id", desc: "Product detail", scope: "read:products" },
  { path: "/api/v1/inventory", desc: "Inventory levels", scope: "read:inventory" },
];

// ── Component ───────────────────────────────────────────
export default function Dashboard() {
  const {
    appUrl,
    connectionsCount,
    activeConnectionsCount,
    apiKeysCount,
    oauthClientsCount,
    totalRequests,
    recentLogs,
  } = useLoaderData<typeof loader>();

  const navigate = useNavigate();

  return (
    <s-page heading="OrderSync CRM Dashboard">

      {/* ── Getting Started ─────────────────────────────── */}
      <s-section heading="Getting Started">
        <s-box padding="base" borderWidth="base" borderRadius="base">
          <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
            <div style={stepRow}>
              <span style={stepNum}>1</span>
              <div>
                <strong style={{ fontSize: "14px" }}>Generate credentials</strong>
                <div style={{ fontSize: "13px", color: "#6d7175", marginTop: "2px" }}>
                  Create an API Key or OAuth2 client to authenticate your CRM.
                </div>
              </div>
            </div>
            <div style={stepRow}>
              <span style={stepNum}>2</span>
              <div>
                <strong style={{ fontSize: "14px" }}>Copy the Base URL</strong>
                <div style={{ fontSize: "13px", color: "#6d7175", marginTop: "2px" }}>
                  Use the base URL shown below as prefix for all API calls.
                </div>
              </div>
            </div>
            <div style={stepRow}>
              <span style={stepNum}>3</span>
              <div>
                <strong style={{ fontSize: "14px" }}>Call API endpoints</strong>
                <div style={{ fontSize: "13px", color: "#6d7175", marginTop: "2px" }}>
                  Send GET requests with your credentials to read Shopify data.
                </div>
              </div>
            </div>
            <div style={stepRow}>
              <span style={stepNum}>4</span>
              <div>
                <strong style={{ fontSize: "14px" }}>Monitor activity</strong>
                <div style={{ fontSize: "13px", color: "#6d7175", marginTop: "2px" }}>
                  Check the API Logs to track usage and diagnose errors.
                </div>
              </div>
            </div>
          </div>
          <div style={{ marginTop: "16px" }}>
            <s-button variant="primary" onClick={() => navigate("/app/connections/new")}>
              Generate New Access
            </s-button>
          </div>
        </s-box>
      </s-section>

      {/* ── Stats ────────────────────────────────────────── */}
      <s-section heading="Overview">
        <div style={{ display: "flex", flexWrap: "wrap", gap: "12px" }}>
          {[
            { value: activeConnectionsCount, label: "Active Connections", color: "#008060" },
            { value: apiKeysCount, label: "API Keys", color: "#202223" },
            { value: oauthClientsCount, label: "OAuth2 Clients", color: "#202223" },
            { value: totalRequests, label: "Total Requests", color: "#202223" },
          ].map((s) => (
            <s-box key={s.label} padding="base" borderWidth="base" borderRadius="base" style={{ flex: "1 1 140px", minWidth: "140px" }}>
              <div style={card}>
                <div style={{ ...statVal, color: s.color }}>{s.value}</div>
                <div style={statLabel}>{s.label}</div>
              </div>
            </s-box>
          ))}
        </div>
      </s-section>

      {/* ── Base URL ─────────────────────────────────────── */}
      <s-section heading="API Base URL">
        <div style={baseUrlBox}>
          <span style={{ fontSize: "13px", color: "#1a7e42", fontWeight: 600 }}>Base URL</span>
          <code style={{
            fontSize: "14px",
            padding: "6px 14px",
            background: "#fff",
            borderRadius: "6px",
            fontWeight: 600,
            color: "#202223",
            wordBreak: "break-all",
            border: "1px solid #c9e8d9",
          }}>
            {appUrl}
          </code>
        </div>
        <div style={{ fontSize: "12px", color: "#6d7175", marginTop: "8px" }}>
          All endpoints below are relative to this URL. In production this will be your app&apos;s permanent domain.
        </div>
      </s-section>

      {/* ── REST Endpoints ───────────────────────────────── */}
      <s-section heading="REST Endpoints (GET only)">
        <s-box padding="base" borderWidth="base" borderRadius="base">
          <div style={tableWrap}>
            <table style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead>
                <tr>
                  <th style={th}>Method</th>
                  <th style={th}>Path</th>
                  <th style={th}>Description</th>
                  <th style={th}>Scope</th>
                </tr>
              </thead>
              <tbody>
                {ENDPOINTS.map((ep) => (
                  <tr key={ep.path}>
                    <td style={td}><span style={methodBadge}>GET</span></td>
                    <td style={td}><code style={pathCode}>{ep.path}</code></td>
                    <td style={td}>{ep.desc}</td>
                    <td style={td}><span style={scopeBadge}>{ep.scope}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </s-box>
      </s-section>

      {/* ── Quick Test ───────────────────────────────────── */}
      <s-section heading="Quick Test">
        <s-box padding="base" borderWidth="base" borderRadius="base" background="subdued">
          <div style={{ fontSize: "13px", color: "#6d7175", marginBottom: "8px" }}>
            Replace <code>YOUR_API_KEY</code> with a generated key:
          </div>
          <code style={{
            display: "block",
            padding: "12px 14px",
            background: "#1e1e1e",
            color: "#d4d4d4",
            borderRadius: "8px",
            fontSize: "13px",
            fontFamily: "monospace",
            wordBreak: "break-all",
            lineHeight: 1.6,
          }}>
            <span style={{ color: "#9cdcfe" }}>curl</span>{" "}
            <span style={{ color: "#ce9178" }}>-H &quot;X-Api-Key: YOUR_API_KEY&quot;</span>{" "}
            <span style={{ color: "#d4d4d4" }}>{appUrl}/api/v1/shop</span>
          </code>
        </s-box>
      </s-section>

      {/* ── Recent Activity ──────────────────────────────── */}
      <s-section heading="Recent API Activity">
        {recentLogs.length === 0 ? (
          <s-box padding="base" borderWidth="base" borderRadius="base">
            <div style={{ textAlign: "center", padding: "24px 16px" }}>
              <div style={{ fontSize: "14px", color: "#6d7175", marginBottom: "12px" }}>
                No API activity yet. Generate credentials and connect a CRM to see requests here.
              </div>
              <s-button variant="tertiary" onClick={() => navigate("/app/connections/new")}>
                Generate API Access
              </s-button>
            </div>
          </s-box>
        ) : (
          <s-box padding="base" borderWidth="base" borderRadius="base">
            <div style={tableWrap}>
              <table style={{ width: "100%", borderCollapse: "collapse" }}>
                <thead>
                  <tr>
                    <th style={th}>Time</th>
                    <th style={th}>Connection</th>
                    <th style={th}>Endpoint</th>
                    <th style={th}>Status</th>
                    <th style={th}>Duration</th>
                  </tr>
                </thead>
                <tbody>
                  {recentLogs.map((log: any) => (
                    <tr key={log.id}>
                      <td style={{ ...td, whiteSpace: "nowrap" }}>
                        {new Date(log.createdAt).toLocaleString()}
                      </td>
                      <td style={td}>{log.connection?.name || "—"}</td>
                      <td style={td}>
                        <span style={methodBadge}>{log.method}</span>{" "}
                        <code style={{ fontSize: "12px" }}>{log.endpoint}</code>
                      </td>
                      <td style={td}>
                        <s-badge tone={log.status < 400 ? "success" : "critical"}>
                          {log.status}
                        </s-badge>
                      </td>
                      <td style={td}>{log.duration ? `${log.duration}ms` : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </s-box>
        )}
        {recentLogs.length > 0 && (
          <div style={{ marginTop: "8px" }}>
            <s-button variant="tertiary" onClick={() => navigate("/app/logs")}>
              View All Logs
            </s-button>
          </div>
        )}
      </s-section>

      {/* ── Sidebar: Quick Links ─────────────────────────── */}
      <s-section slot="aside" heading="Quick Links">
        <s-unordered-list>
          <s-list-item>
            <s-link href="/app/connections/new">Generate API Access</s-link>
          </s-list-item>
          <s-list-item>
            <s-link href="/app/connections">Manage Connections</s-link>
          </s-list-item>
          <s-list-item>
            <s-link href="/app/docs">API Documentation</s-link>
          </s-list-item>
          <s-list-item>
            <s-link href="/app/logs">API Logs</s-link>
          </s-list-item>
          <s-list-item>
            <s-link href="/app/settings">Settings</s-link>
          </s-list-item>
        </s-unordered-list>
      </s-section>

      {/* ── Sidebar: Auth Methods ─────────────────────────── */}
      <s-section slot="aside" heading="Authentication">
        <s-box padding="base" borderWidth="base" borderRadius="base" background="subdued">
          <div style={{ fontSize: "12px", lineHeight: "20px" }}>
            <div style={{ marginBottom: "12px" }}>
              <strong>API Key</strong>
              <div style={{ color: "#6d7175", marginTop: "2px" }}>
                Header: <code>X-Api-Key: osk_xxx</code><br />
                Simple, fast, best for server integrations.
              </div>
            </div>
            <div>
              <strong>OAuth2</strong>
              <div style={{ color: "#6d7175", marginTop: "2px" }}>
                Header: <code>Authorization: Bearer &lt;token&gt;</code><br />
                Token refresh support for CRM platforms.
              </div>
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
