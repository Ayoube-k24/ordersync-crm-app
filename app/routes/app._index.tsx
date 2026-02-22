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

// ── Styles ──────────────────────────────────────────────
const statCardStyle: React.CSSProperties = {
  textAlign: "center",
  padding: "4px 0",
};

const statValueStyle: React.CSSProperties = {
  fontSize: "28px",
  fontWeight: 700,
  color: "#202223",
  lineHeight: "36px",
};

const statLabelStyle: React.CSSProperties = {
  fontSize: "12px",
  color: "#6d7175",
  marginTop: "2px",
};

const ctaBoxStyle: React.CSSProperties = {
  textAlign: "center",
  padding: "32px 20px",
  background: "linear-gradient(135deg, #f0fdf4 0%, #e8f5e9 100%)",
  borderRadius: "12px",
  border: "1px solid #c8e6c9",
};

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
      {/* ── CTA: Generate API Access ─────────────────── */}
      <s-section>
        <div style={ctaBoxStyle}>
          <div style={{ fontSize: "28px", marginBottom: "8px" }}>{"\uD83D\uDD17"}</div>
          <h2 style={{ margin: "0 0 8px", fontSize: "18px", color: "#202223" }}>
            Generate API Access
          </h2>
          <p style={{ margin: "0 0 16px", color: "#6d7175", fontSize: "14px", maxWidth: "480px", marginInline: "auto" }}>
            Create API credentials to allow CRMs to read your Shopify store data.
            Choose between API Key or OAuth2 authentication.
          </p>
          <s-button variant="primary" onClick={() => navigate("/app/connections/new")}>
            Generate New Access
          </s-button>
        </div>
      </s-section>

      {/* ── Stats Overview ────────────────────────────── */}
      <s-section heading="Overview">
        <s-stack direction="inline" gap="base">
          <s-box padding="base" borderWidth="base" borderRadius="base">
            <div style={statCardStyle}>
              <div style={statValueStyle}>{activeConnectionsCount}</div>
              <div style={statLabelStyle}>Active Connections</div>
            </div>
          </s-box>
          <s-box padding="base" borderWidth="base" borderRadius="base">
            <div style={statCardStyle}>
              <div style={statValueStyle}>{apiKeysCount}</div>
              <div style={statLabelStyle}>Active API Keys</div>
            </div>
          </s-box>
          <s-box padding="base" borderWidth="base" borderRadius="base">
            <div style={statCardStyle}>
              <div style={statValueStyle}>{oauthClientsCount}</div>
              <div style={statLabelStyle}>OAuth2 Clients</div>
            </div>
          </s-box>
          <s-box padding="base" borderWidth="base" borderRadius="base">
            <div style={statCardStyle}>
              <div style={statValueStyle}>{totalRequests}</div>
              <div style={statLabelStyle}>Total API Requests</div>
            </div>
          </s-box>
        </s-stack>
      </s-section>

      {/* ── Base URL ─────────────────────────────────────── */}
      <s-section heading="API Base URL">
        <s-box padding="base" borderWidth="base" borderRadius="base">
          <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
            <span style={{ fontSize: "13px", color: "#6d7175", fontWeight: 600 }}>Base URL:</span>
            <code style={{
              fontSize: "14px",
              padding: "6px 12px",
              background: "#f6f6f7",
              borderRadius: "6px",
              fontWeight: 600,
              color: "#202223",
              wordBreak: "break-all",
            }}>
              {appUrl}
            </code>
          </div>
          <div style={{ fontSize: "12px", color: "#6d7175", marginTop: "8px" }}>
            Use this base URL to call the API endpoints below. In production, this will be your app&apos;s permanent URL.
          </div>
        </s-box>
      </s-section>

      {/* ── Available Endpoints ────────────────────────── */}
      <s-section heading="API Endpoints">
        <s-paragraph>
          Your CRM connects to these read-only REST API endpoints using the generated credentials:
        </s-paragraph>
        <s-box padding="base" borderWidth="base" borderRadius="base" background="subdued">
          <pre style={{ margin: 0, fontSize: "13px", whiteSpace: "pre-wrap", wordBreak: "break-all" }}>
{`Base URL: ${appUrl}

── REST Endpoints (GET only) ──────────────────────────────

GET ${appUrl}/api/v1/shop
    → Shop information (scope: read:products)

GET ${appUrl}/api/v1/customers
    → List customers (scope: read:customers)

GET ${appUrl}/api/v1/customers/:id
    → Customer detail (scope: read:customers)

GET ${appUrl}/api/v1/orders
    → List orders (scope: read:orders)

GET ${appUrl}/api/v1/orders/:id
    → Order detail (scope: read:orders)

GET ${appUrl}/api/v1/products
    → List products (scope: read:products)

GET ${appUrl}/api/v1/products/:id
    → Product detail (scope: read:products)

GET ${appUrl}/api/v1/inventory
    → Inventory levels (scope: read:inventory)

── OAuth2 Endpoints ───────────────────────────────────────

GET  ${appUrl}/api/oauth/authorize
     → Authorization page

POST ${appUrl}/api/oauth/token
     → Token exchange / refresh

── Authentication ─────────────────────────────────────────

Header: X-Api-Key: osk_xxxxxxxxxxxx
   or
Header: Authorization: Bearer <oauth_token>

── Query Parameters ───────────────────────────────────────

?limit=50          → Items per page (1-250)
?cursor=xxx        → Pagination cursor
?query=search_term → Search/filter`}
          </pre>
        </s-box>
      </s-section>

      {/* ── Quick Test (curl) ────────────────────────────── */}
      <s-section heading="Quick Test">
        <s-paragraph>
          Copy this curl command and replace <code>YOUR_API_KEY</code> with a generated key:
        </s-paragraph>
        <s-box padding="base" borderWidth="base" borderRadius="base" background="subdued">
          <pre style={{ margin: 0, fontSize: "13px", whiteSpace: "pre-wrap", wordBreak: "break-all" }}>
{`curl -H "X-Api-Key: YOUR_API_KEY" ${appUrl}/api/v1/shop`}
          </pre>
        </s-box>
      </s-section>

      {/* ── Recent API Activity ───────────────────────── */}
      <s-section heading="Recent API Activity">
        {recentLogs.length === 0 ? (
          <s-box padding="base" borderWidth="base" borderRadius="base">
            <div style={{ textAlign: "center", padding: "16px" }}>
              <p style={{ margin: 0, color: "#6d7175", fontSize: "14px" }}>
                No API activity yet. Generate API access and connect a CRM to get started.
              </p>
            </div>
          </s-box>
        ) : (
          <s-box padding="base" borderWidth="base" borderRadius="base">
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "13px" }}>
              <thead>
                <tr style={{ textAlign: "left", borderBottom: "1px solid #e1e3e5" }}>
                  <th style={{ padding: "8px" }}>Time</th>
                  <th style={{ padding: "8px" }}>CRM</th>
                  <th style={{ padding: "8px" }}>Endpoint</th>
                  <th style={{ padding: "8px" }}>Status</th>
                  <th style={{ padding: "8px" }}>Duration</th>
                </tr>
              </thead>
              <tbody>
                {recentLogs.map((log: any) => (
                  <tr key={log.id} style={{ borderBottom: "1px solid #f1f2f3" }}>
                    <td style={{ padding: "8px" }}>
                      {new Date(log.createdAt).toLocaleString()}
                    </td>
                    <td style={{ padding: "8px" }}>
                      {log.connection?.name || "Unknown"}
                    </td>
                    <td style={{ padding: "8px" }}>
                      <code>{log.method} {log.endpoint}</code>
                    </td>
                    <td style={{ padding: "8px" }}>
                      <s-badge tone={log.status < 400 ? "success" : "critical"}>
                        {log.status}
                      </s-badge>
                    </td>
                    <td style={{ padding: "8px" }}>
                      {log.duration ? `${log.duration}ms` : "-"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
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

      {/* ── Sidebar: Quick Start ──────────────────────── */}
      <s-section slot="aside" heading="Quick Start">
        <s-unordered-list>
          <s-list-item>
            <s-link href="/app/connections/new">Generate API Access</s-link>
          </s-list-item>
          <s-list-item>
            <s-link href="/app/connections">Manage Connections</s-link>
          </s-list-item>
          <s-list-item>
            <s-link href="/app/logs">View API Logs</s-link>
          </s-list-item>
          <s-list-item>
            <s-link href="/app/settings">Settings</s-link>
          </s-list-item>
        </s-unordered-list>
      </s-section>

      {/* ── Sidebar: Auth Methods ─────────────────────── */}
      <s-section slot="aside" heading="Authentication Methods">
        <s-box padding="base" borderWidth="base" borderRadius="base" background="subdued">
          <div style={{ fontSize: "12px", lineHeight: "18px" }}>
            <div style={{ marginBottom: "10px" }}>
              <strong>API Key</strong>
              <div style={{ color: "#6d7175", marginTop: "2px" }}>
                Send via <code>X-Api-Key</code> header. Simple and fast for server integrations.
              </div>
            </div>
            <div>
              <strong>OAuth2</strong>
              <div style={{ color: "#6d7175", marginTop: "2px" }}>
                Uses <code>Authorization: Bearer</code> tokens with auto-refresh. Best for CRM platforms.
              </div>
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
