import type { HeadersFunction, LoaderFunctionArgs } from "react-router";
import { useLoaderData, useNavigate } from "react-router";
import { authenticate } from "../shopify.server";
import { boundary } from "@shopify/shopify-app-react-router/server";
import db from "../db.server";

// ── Loader ──────────────────────────────────────────────
export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session } = await authenticate.admin(request);

  const appUrl = (process.env.SHOPIFY_APP_URL || new URL(request.url).origin).replace(/\/$/, "");

  const [connectionsCount, apiKeysCount, oauthClientsCount, logsCount] = await Promise.all([
    db.crmConnection.count(),
    db.apiKey.count({ where: { isActive: true } }),
    db.oAuthClient.count({ where: { isActive: true } }),
    db.accessLog.count(),
  ]);

  return {
    shop: session.shop,
    appUrl,
    stats: { connectionsCount, apiKeysCount, oauthClientsCount, logsCount },
  };
};

// ── Component ───────────────────────────────────────────
export default function Settings() {
  const { shop, appUrl, stats } = useLoaderData<typeof loader>();
  const navigate = useNavigate();

  return (
    <s-page heading="Settings">
      <s-section heading="Shop Information">
        <s-box padding="base" borderWidth="base" borderRadius="base">
          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            <span style={{ fontSize: "14px", color: "#6d7175" }}>Connected store:</span>
            <strong style={{ fontSize: "14px" }}>{shop}</strong>
            <s-badge tone="success">Active</s-badge>
          </div>
        </s-box>
      </s-section>

      <s-section heading="Authentication Methods">
        <s-box padding="base" borderWidth="base" borderRadius="base">
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
            <thead>
              <tr style={{ textAlign: "left", borderBottom: "1px solid #e1e3e5" }}>
                <th style={{ padding: 8 }}>Method</th>
                <th style={{ padding: 8 }}>Header</th>
                <th style={{ padding: 8 }}>Description</th>
                <th style={{ padding: 8 }}>Active</th>
              </tr>
            </thead>
            <tbody>
              <tr style={{ borderBottom: "1px solid #f1f2f3" }}>
                <td style={{ padding: 8 }}><strong>API Key</strong></td>
                <td style={{ padding: 8 }}><code>X-Api-Key</code></td>
                <td style={{ padding: 8 }}>Simple header-based auth for server-to-server integrations</td>
                <td style={{ padding: 8 }}><s-badge tone="success">{stats.apiKeysCount} keys</s-badge></td>
              </tr>
              <tr>
                <td style={{ padding: 8 }}><strong>OAuth2</strong></td>
                <td style={{ padding: 8 }}><code>Authorization: Bearer</code></td>
                <td style={{ padding: 8 }}>Token-based auth with refresh support for CRM platforms</td>
                <td style={{ padding: 8 }}><s-badge tone="success">{stats.oauthClientsCount} clients</s-badge></td>
              </tr>
            </tbody>
          </table>
        </s-box>
      </s-section>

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
        </s-box>
      </s-section>

      <s-section heading="API Endpoints Reference">
        <s-box padding="base" borderWidth="base" borderRadius="base" background="subdued">
          <pre style={{ margin: 0, fontSize: 13, whiteSpace: "pre-wrap", wordBreak: "break-all" }}>
{`Authentication:
  Header: X-Api-Key: osk_xxxxxxxxxxxx
  or
  Header: Authorization: Bearer <oauth_token>

REST Endpoints (GET only):
  GET ${appUrl}/api/v1/shop                → Shop info           (scope: read:products)
  GET ${appUrl}/api/v1/customers           → List customers      (scope: read:customers)
  GET ${appUrl}/api/v1/customers/:id       → Customer detail     (scope: read:customers)
  GET ${appUrl}/api/v1/orders              → List orders         (scope: read:orders)
  GET ${appUrl}/api/v1/orders/:id          → Order detail        (scope: read:orders)
  GET ${appUrl}/api/v1/products            → List products       (scope: read:products)
  GET ${appUrl}/api/v1/products/:id        → Product detail      (scope: read:products)
  GET ${appUrl}/api/v1/inventory           → Inventory levels    (scope: read:inventory)

Query Parameters:
  ?limit=50          → Items per page (1-250)
  ?cursor=xxx        → Pagination cursor
  ?query=search_term → Search/filter

OAuth2 Endpoints:
  GET  ${appUrl}/api/oauth/authorize       → Authorization page
  POST ${appUrl}/api/oauth/token           → Token exchange / refresh`}
          </pre>
        </s-box>
      </s-section>

      <s-section heading="Available Scopes">
        <s-box padding="base" borderWidth="base" borderRadius="base">
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
            <thead>
              <tr style={{ textAlign: "left", borderBottom: "1px solid #e1e3e5" }}>
                <th style={{ padding: 8 }}>Scope</th>
                <th style={{ padding: 8 }}>Description</th>
                <th style={{ padding: 8 }}>Endpoints</th>
              </tr>
            </thead>
            <tbody>
              <tr style={{ borderBottom: "1px solid #f1f2f3" }}>
                <td style={{ padding: 8 }}><code>read:customers</code></td>
                <td style={{ padding: 8 }}>Read customer data, addresses, order history</td>
                <td style={{ padding: 8 }}>/api/v1/customers, /api/v1/customers/:id</td>
              </tr>
              <tr style={{ borderBottom: "1px solid #f1f2f3" }}>
                <td style={{ padding: 8 }}><code>read:orders</code></td>
                <td style={{ padding: 8 }}>Read orders, line items, fulfillments, refunds</td>
                <td style={{ padding: 8 }}>/api/v1/orders, /api/v1/orders/:id</td>
              </tr>
              <tr style={{ borderBottom: "1px solid #f1f2f3" }}>
                <td style={{ padding: 8 }}><code>read:products</code></td>
                <td style={{ padding: 8 }}>Read products, variants, images, shop info</td>
                <td style={{ padding: 8 }}>/api/v1/products, /api/v1/products/:id, /api/v1/shop</td>
              </tr>
              <tr>
                <td style={{ padding: 8 }}><code>read:inventory</code></td>
                <td style={{ padding: 8 }}>Read inventory levels by location and variant</td>
                <td style={{ padding: 8 }}>/api/v1/inventory</td>
              </tr>
            </tbody>
          </table>
        </s-box>
      </s-section>

      <s-section heading="Database Statistics">
        <s-stack direction="inline" gap="base">
          <s-box padding="base" borderWidth="base" borderRadius="base">
            <div style={{ textAlign: "center" }}>
              <div style={{ fontSize: "24px", fontWeight: 700 }}>{stats.connectionsCount}</div>
              <div style={{ fontSize: "12px", color: "#6d7175" }}>Connections</div>
            </div>
          </s-box>
          <s-box padding="base" borderWidth="base" borderRadius="base">
            <div style={{ textAlign: "center" }}>
              <div style={{ fontSize: "24px", fontWeight: 700 }}>{stats.apiKeysCount}</div>
              <div style={{ fontSize: "12px", color: "#6d7175" }}>Active API Keys</div>
            </div>
          </s-box>
          <s-box padding="base" borderWidth="base" borderRadius="base">
            <div style={{ textAlign: "center" }}>
              <div style={{ fontSize: "24px", fontWeight: 700 }}>{stats.oauthClientsCount}</div>
              <div style={{ fontSize: "12px", color: "#6d7175" }}>Active OAuth Clients</div>
            </div>
          </s-box>
          <s-box padding="base" borderWidth="base" borderRadius="base">
            <div style={{ textAlign: "center" }}>
              <div style={{ fontSize: "24px", fontWeight: 700 }}>{stats.logsCount}</div>
              <div style={{ fontSize: "12px", color: "#6d7175" }}>Total API Calls</div>
            </div>
          </s-box>
        </s-stack>
      </s-section>

      <s-section slot="aside" heading="Quick Actions">
        <s-unordered-list>
          <s-list-item>
            <s-link href="/app/connections/new">Generate New Access</s-link>
          </s-list-item>
          <s-list-item>
            <s-link href="/app/connections">Manage Connections</s-link>
          </s-list-item>
          <s-list-item>
            <s-link href="/app/logs">View API Logs</s-link>
          </s-list-item>
        </s-unordered-list>
      </s-section>

      <s-section slot="aside" heading="Environment">
        <s-box padding="base" borderWidth="base" borderRadius="base" background="subdued">
          <div style={{ fontSize: "12px", lineHeight: "18px" }}>
            <p style={{ margin: "0 0 8px" }}>
              Set <code>ORDERSYNC_JWT_SECRET</code> env variable for OAuth2 JWT token signing.
            </p>
            <p style={{ margin: 0, color: "#d72c0d" }}>
              If not set, a default secret is used (not safe for production).
            </p>
          </div>
        </s-box>
      </s-section>
    </s-page>
  );
}

export const headers: HeadersFunction = (headersArgs) => {
  return boundary.headers(headersArgs);
};
