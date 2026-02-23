import type { HeadersFunction, LoaderFunctionArgs } from "react-router";
import { useLoaderData, useNavigate } from "react-router";
import { authenticate } from "../shopify.server";
import { boundary } from "@shopify/shopify-app-react-router/server";
import db from "../db.server";

// ── Loader ──────────────────────────────────────────────
export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const appUrl = (process.env.SHOPIFY_APP_URL || new URL(request.url).origin).replace(/\/$/, "");

  const shop = session.shop;

  const [
    connectionsCount,
    activeApiKeys,
    activeOAuthClients,
    totalRequests,
    connections,
  ] = await Promise.all([
    db.crmConnection.count({ where: { shop } }),
    db.apiKey.count({ where: { shop, isActive: true } }),
    db.oAuthClient.count({ where: { shop, isActive: true } }),
    db.accessLog.count({ where: { connection: { shop } } }),
    db.crmConnection.findMany({
      where: { shop },
      orderBy: { createdAt: "desc" },
      include: {
        apiKeys: { select: { isActive: true } },
        oauthClients: { select: { isActive: true } },
      },
    }),
  ]);

  return { session, appUrl, connectionsCount, activeApiKeys, activeOAuthClients, totalRequests, connections };
};

// ── Data ────────────────────────────────────────────────
const ENDPOINTS = [
  { path: "/api/v1/shop", desc: "Shop information", scope: "read:products", params: "—" },
  { path: "/api/v1/customers", desc: "List customers", scope: "read:customers", params: "limit, cursor, query" },
  { path: "/api/v1/customers/:id", desc: "Customer detail", scope: "read:customers", params: "—" },
  { path: "/api/v1/orders", desc: "List orders", scope: "read:orders", params: "limit, cursor, query" },
  { path: "/api/v1/orders/:id", desc: "Order detail", scope: "read:orders", params: "—" },
  { path: "/api/v1/products", desc: "List products", scope: "read:products", params: "limit, cursor, query" },
  { path: "/api/v1/products/:id", desc: "Product detail", scope: "read:products", params: "—" },
  { path: "/api/v1/inventory", desc: "Inventory levels", scope: "read:inventory", params: "limit, cursor" },
];

const SCOPES = [
  { value: "read:customers", description: "Customer data, addresses, order history" },
  { value: "read:orders", description: "Orders, line items, fulfillments, refunds" },
  { value: "read:products", description: "Products, variants, images, shop info" },
  { value: "read:inventory", description: "Inventory levels by location and variant" },
];

// ── Styles ──────────────────────────────────────────────
const statCard: React.CSSProperties = { textAlign: "center", padding: "14px 8px" };
const statVal: React.CSSProperties = { fontSize: "24px", fontWeight: 700, lineHeight: 1.2 };
const statLabel: React.CSSProperties = { fontSize: "12px", color: "#6d7175", marginTop: "4px" };

const tableWrap: React.CSSProperties = { overflowX: "auto", WebkitOverflowScrolling: "touch" };

const th: React.CSSProperties = {
  padding: "10px 12px", fontSize: "12px", fontWeight: 600, color: "#6d7175",
  textTransform: "uppercase", letterSpacing: "0.5px", textAlign: "left",
  borderBottom: "2px solid #e1e3e5", whiteSpace: "nowrap",
};

const td: React.CSSProperties = {
  padding: "10px 12px", fontSize: "13px", borderBottom: "1px solid #f1f2f3", verticalAlign: "middle",
};

const methodBadge: React.CSSProperties = {
  display: "inline-block", padding: "2px 8px", fontSize: "11px", fontWeight: 700,
  borderRadius: "4px", backgroundColor: "#e3f1df", color: "#1a7e42", fontFamily: "monospace",
};

const scopeBadge: React.CSSProperties = {
  display: "inline-block", padding: "2px 8px", fontSize: "11px", fontWeight: 500,
  borderRadius: "10px", backgroundColor: "#e4f5ee", color: "#006e52",
};

const baseUrlBox: React.CSSProperties = {
  display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap",
  padding: "14px 16px", background: "#f1f8f5", border: "1px solid #c9e8d9", borderRadius: "10px",
};

// ── Component ───────────────────────────────────────────
export default function Settings() {
  const { session, appUrl, connectionsCount, activeApiKeys, activeOAuthClients, totalRequests } = useLoaderData<typeof loader>();
  const navigate = useNavigate();

  return (
    <s-page heading="Settings">

      {/* ── Stats ───────────────────────────────────────── */}
      <s-section heading="Overview">
        <div style={{ display: "flex", flexWrap: "wrap", gap: "12px" }}>
          {[
            { val: connectionsCount, label: "Connections", color: "#202223" },
            { val: activeApiKeys, label: "Active API Keys", color: "#008060" },
            { val: activeOAuthClients, label: "OAuth2 Clients", color: "#008060" },
            { val: totalRequests, label: "Total Requests", color: "#202223" },
          ].map((s) => (
            <s-box key={s.label} padding="base" borderWidth="base" borderRadius="base" style={{ flex: "1 1 130px", minWidth: "130px" }}>
              <div style={statCard}>
                <div style={{ ...statVal, color: s.color }}>{s.val}</div>
                <div style={statLabel}>{s.label}</div>
              </div>
            </s-box>
          ))}
        </div>
      </s-section>

      {/* ── Auth Methods Comparison ─────────────────────── */}
      <s-section heading="Authentication Methods">
        <s-box padding="base" borderWidth="base" borderRadius="base">
          <div style={tableWrap}>
            <table style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead>
                <tr>
                  <th style={th}>Feature</th>
                  <th style={th}>API Key</th>
                  <th style={th}>OAuth2</th>
                </tr>
              </thead>
              <tbody>
                {[
                  { feature: "Header", apiKey: "X-Api-Key: osk_xxx", oauth: "Authorization: Bearer <token>" },
                  { feature: "Setup", apiKey: "Instant", oauth: "Auth code flow" },
                  { feature: "Refresh", apiKey: "Manual regenerate", oauth: "Automatic via refresh token" },
                  { feature: "Expiration", apiKey: "Configurable", oauth: "Token-based (1h default)" },
                  { feature: "Best for", apiKey: "Server integrations", oauth: "CRM platforms" },
                  { feature: "Active count", apiKey: String(activeApiKeys), oauth: String(activeOAuthClients) },
                ].map((row) => (
                  <tr key={row.feature}>
                    <td style={{ ...td, fontWeight: 600 }}>{row.feature}</td>
                    <td style={td}><code style={{ fontSize: "12px" }}>{row.apiKey}</code></td>
                    <td style={td}><code style={{ fontSize: "12px" }}>{row.oauth}</code></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </s-box>
      </s-section>

      {/* ── Base URL ─────────────────────────────────────── */}
      <s-section heading="API Base URL">
        <div style={baseUrlBox}>
          <span style={{ fontSize: "13px", color: "#1a7e42", fontWeight: 600 }}>Base URL</span>
          <code style={{
            fontSize: "14px", padding: "6px 14px", background: "#fff", borderRadius: "6px",
            fontWeight: 600, color: "#202223", wordBreak: "break-all", border: "1px solid #c9e8d9",
          }}>
            {appUrl}
          </code>
        </div>
        <div style={{ fontSize: "12px", color: "#6d7175", marginTop: "8px" }}>
          Prefix all endpoints with this URL. The tunnel URL changes each time you restart the dev server.
        </div>
      </s-section>

      {/* ── Endpoints Reference ───────────────────────── */}
      <s-section heading="REST Endpoints Reference">
        <s-box padding="base" borderWidth="base" borderRadius="base">
          <div style={tableWrap}>
            <table style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead>
                <tr>
                  <th style={th}>Method</th>
                  <th style={th}>Path</th>
                  <th style={th}>Description</th>
                  <th style={th}>Scope</th>
                  <th style={th}>Params</th>
                </tr>
              </thead>
              <tbody>
                {ENDPOINTS.map((ep) => (
                  <tr key={ep.path}>
                    <td style={td}><span style={methodBadge}>GET</span></td>
                    <td style={td}><code style={{ fontSize: "13px", fontWeight: 500 }}>{ep.path}</code></td>
                    <td style={td}>{ep.desc}</td>
                    <td style={td}><span style={scopeBadge}>{ep.scope}</span></td>
                    <td style={{ ...td, fontSize: "12px", color: "#6d7175" }}>{ep.params}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </s-box>
      </s-section>

      {/* ── Scopes ─────────────────────────────────────── */}
      <s-section heading="Available Scopes">
        <s-box padding="base" borderWidth="base" borderRadius="base">
          <div style={tableWrap}>
            <table style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead>
                <tr>
                  <th style={th}>Scope</th>
                  <th style={th}>Description</th>
                </tr>
              </thead>
              <tbody>
                {SCOPES.map((s) => (
                  <tr key={s.value}>
                    <td style={td}><span style={scopeBadge}>{s.value}</span></td>
                    <td style={td}>{s.description}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </s-box>
      </s-section>

      {/* ── Store Info ────────────────────────────────── */}
      <s-section heading="Store Connection">
        <s-box padding="base" borderWidth="base" borderRadius="base">
          <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
            <span style={{ fontSize: "13px", color: "#6d7175" }}>Connected store:</span>
            <strong style={{ fontSize: "14px" }}>{session.shop}</strong>
            <s-badge tone="success">Active</s-badge>
          </div>
        </s-box>
      </s-section>

      {/* ── Sidebar ──────────────────────────────────── */}
      <s-section slot="aside" heading="Quick Links">
        <s-unordered-list>
          <s-list-item><s-link href="/app/connections/new">Generate API Access</s-link></s-list-item>
          <s-list-item><s-link href="/app/connections">Manage Connections</s-link></s-list-item>
          <s-list-item><s-link href="/app/docs">API Documentation</s-link></s-list-item>
          <s-list-item><s-link href="/app/logs">API Logs</s-link></s-list-item>
        </s-unordered-list>
      </s-section>
    </s-page>
  );
}

export const headers: HeadersFunction = (headersArgs) => {
  return boundary.headers(headersArgs);
};
