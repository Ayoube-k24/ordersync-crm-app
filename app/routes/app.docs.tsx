import type { HeadersFunction, LoaderFunctionArgs } from "react-router";
import { useLoaderData } from "react-router";
import { authenticate } from "../shopify.server";
import { boundary } from "@shopify/shopify-app-react-router/server";

// ── Loader ──────────────────────────────────────────────
export const loader = async ({ request }: LoaderFunctionArgs) => {
  await authenticate.admin(request);
  const appUrl = (process.env.SHOPIFY_APP_URL || new URL(request.url).origin).replace(/\/$/, "");
  return { appUrl };
};

// ── Data ────────────────────────────────────────────────
const ENDPOINTS = [
  { path: "/api/v1/shop", desc: "Shop information", scope: "read:products", params: "None" },
  { path: "/api/v1/customers", desc: "List all customers", scope: "read:customers", params: "limit, cursor, query" },
  { path: "/api/v1/customers/:id", desc: "Get customer by Shopify GID", scope: "read:customers", params: "None" },
  { path: "/api/v1/orders", desc: "List all orders", scope: "read:orders", params: "limit, cursor, query" },
  { path: "/api/v1/orders/:id", desc: "Get order by Shopify GID", scope: "read:orders", params: "None" },
  { path: "/api/v1/products", desc: "List all products", scope: "read:products", params: "limit, cursor, query" },
  { path: "/api/v1/products/:id", desc: "Get product by Shopify GID", scope: "read:products", params: "None" },
  { path: "/api/v1/inventory", desc: "List inventory levels", scope: "read:inventory", params: "limit, cursor" },
];

const ERROR_CODES = [
  { code: "200", desc: "OK — Request succeeded", tone: "success" },
  { code: "400", desc: "Bad Request — Invalid parameters", tone: "warning" },
  { code: "401", desc: "Unauthorized — Missing or invalid credentials", tone: "critical" },
  { code: "403", desc: "Forbidden — Insufficient scopes", tone: "critical" },
  { code: "404", desc: "Not Found — Resource does not exist", tone: "warning" },
  { code: "429", desc: "Too Many Requests — Rate limit exceeded", tone: "warning" },
  { code: "500", desc: "Internal Server Error — Unexpected error", tone: "critical" },
];

const SCOPES = [
  { value: "read:customers", endpoints: "/api/v1/customers, /api/v1/customers/:id", desc: "Customer profiles, addresses, order history" },
  { value: "read:orders", endpoints: "/api/v1/orders, /api/v1/orders/:id", desc: "Orders, line items, fulfillments, refunds" },
  { value: "read:products", endpoints: "/api/v1/shop, /api/v1/products, /api/v1/products/:id", desc: "Products, variants, images, shop metadata" },
  { value: "read:inventory", endpoints: "/api/v1/inventory", desc: "Inventory levels by location and variant" },
];

// ── Styles ──────────────────────────────────────────────
const tableWrap: React.CSSProperties = { overflowX: "auto", WebkitOverflowScrolling: "touch" };

const th: React.CSSProperties = {
  padding: "10px 12px", fontSize: "12px", fontWeight: 600, color: "#6d7175",
  textTransform: "uppercase", letterSpacing: "0.5px", textAlign: "left",
  borderBottom: "2px solid #e1e3e5", whiteSpace: "nowrap",
};

const td: React.CSSProperties = {
  padding: "10px 12px", fontSize: "13px", borderBottom: "1px solid #f1f2f3", verticalAlign: "top",
};

const methodBadge: React.CSSProperties = {
  display: "inline-block", padding: "2px 8px", fontSize: "11px", fontWeight: 700,
  borderRadius: "4px", backgroundColor: "#e3f1df", color: "#1a7e42", fontFamily: "monospace",
};

const scopeBadge: React.CSSProperties = {
  display: "inline-block", padding: "2px 8px", fontSize: "11px", fontWeight: 500,
  borderRadius: "10px", backgroundColor: "#e4f5ee", color: "#006e52",
};

const codeBlock: React.CSSProperties = {
  display: "block", padding: "14px 16px", background: "#1e1e1e", color: "#d4d4d4",
  borderRadius: "8px", fontSize: "13px", fontFamily: "monospace", lineHeight: 1.7,
  whiteSpace: "pre-wrap", wordBreak: "break-all", marginTop: "8px",
};

const inlineCode: React.CSSProperties = {
  padding: "1px 6px", fontSize: "12px", backgroundColor: "#f6f6f7",
  borderRadius: "4px", fontFamily: "monospace", color: "#202223",
};

const baseUrlBox: React.CSSProperties = {
  display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap",
  padding: "14px 16px", background: "#f1f8f5", border: "1px solid #c9e8d9", borderRadius: "10px",
};

const sectionNote: React.CSSProperties = {
  fontSize: "13px", color: "#6d7175", marginBottom: "14px", lineHeight: "20px",
};

const stepNum: React.CSSProperties = {
  display: "inline-flex", alignItems: "center", justifyContent: "center",
  width: "26px", height: "26px", borderRadius: "50%",
  backgroundColor: "#008060", color: "#fff", fontWeight: 700, fontSize: "12px", flexShrink: 0,
};

const stepRow: React.CSSProperties = {
  display: "flex", alignItems: "flex-start", gap: "12px", padding: "10px 0",
};

// ── Component ───────────────────────────────────────────
export default function Docs() {
  const { appUrl } = useLoaderData<typeof loader>();

  return (
    <s-page heading="API Documentation">

      {/* ── Introduction ──────────────────────────────── */}
      <s-section heading="Introduction">
        <s-box padding="base" borderWidth="base" borderRadius="base">
          <p style={sectionNote}>
            OrderSync CRM API is a read-only REST API that acts as an intermediary between your Shopify store and external CRM systems.
            It exposes Shopify data (customers, orders, products, inventory) through authenticated GET endpoints.
          </p>
          <p style={{ ...sectionNote, marginBottom: 0 }}>
            Two authentication methods are supported: <strong>API Key</strong> (simple header) and <strong>OAuth2</strong> (token-based with refresh).
            All responses are in JSON format.
          </p>
        </s-box>
      </s-section>

      {/* ── Base URL ──────────────────────────────────── */}
      <s-section heading="Base URL">
        <div style={baseUrlBox}>
          <span style={{ fontSize: "13px", color: "#1a7e42", fontWeight: 600 }}>Base URL</span>
          <code style={{
            fontSize: "14px", padding: "6px 14px", background: "#fff", borderRadius: "6px",
            fontWeight: 600, color: "#202223", wordBreak: "break-all", border: "1px solid #c9e8d9",
          }}>
            {appUrl}
          </code>
        </div>
        <p style={{ ...sectionNote, marginTop: "8px" }}>
          All endpoint paths listed below are relative to this base URL. During development the URL is a Cloudflare tunnel that changes on each restart.
        </p>
      </s-section>

      {/* ── Authentication: API Key ─────────────────────── */}
      <s-section heading="Authentication — API Key">
        <s-box padding="base" borderWidth="base" borderRadius="base">
          <p style={sectionNote}>
            Send your API key in the <code style={inlineCode}>X-Api-Key</code> header on every request.
            Keys start with <code style={inlineCode}>osk_</code> and are shown once at generation time.
          </p>

          <strong style={{ fontSize: "14px" }}>curl</strong>
          <code style={codeBlock}>{`curl -H "X-Api-Key: osk_YOUR_KEY" \\
  ${appUrl}/api/v1/shop`}</code>

          <strong style={{ fontSize: "14px", marginTop: "16px", display: "block" }}>JavaScript (fetch)</strong>
          <code style={codeBlock}>{`const res = await fetch("${appUrl}/api/v1/customers", {
  headers: { "X-Api-Key": "osk_YOUR_KEY" }
});
const data = await res.json();
console.log(data);`}</code>

          <strong style={{ fontSize: "14px", marginTop: "16px", display: "block" }}>Python (requests)</strong>
          <code style={codeBlock}>{`import requests

url = "${appUrl}/api/v1/orders"
headers = {"X-Api-Key": "osk_YOUR_KEY"}
response = requests.get(url, headers=headers)
data = response.json()
print(data)`}</code>
        </s-box>
      </s-section>

      {/* ── Authentication: OAuth2 ──────────────────────── */}
      <s-section heading="Authentication — OAuth2">
        <s-box padding="base" borderWidth="base" borderRadius="base">
          <p style={sectionNote}>
            OAuth2 uses a standard authorization code flow. Use this when your CRM needs automated token refresh without storing long-lived keys.
          </p>

          {/* Step 1 */}
          <div style={stepRow}>
            <span style={stepNum}>1</span>
            <div style={{ flex: 1 }}>
              <strong style={{ fontSize: "14px" }}>Generate OAuth2 Client</strong>
              <p style={{ ...sectionNote, marginTop: "4px" }}>
                In the app: <strong>Generate New Access</strong> → select <strong>OAuth2</strong> → provide a redirect URI → save the <code style={inlineCode}>client_id</code> and <code style={inlineCode}>client_secret</code>.
              </p>
            </div>
          </div>

          {/* Step 2 */}
          <div style={stepRow}>
            <span style={stepNum}>2</span>
            <div style={{ flex: 1 }}>
              <strong style={{ fontSize: "14px" }}>Authorization Request</strong>
              <p style={{ ...sectionNote, marginTop: "4px" }}>Redirect the user&apos;s browser to the authorization endpoint:</p>
              <code style={codeBlock}>{`GET ${appUrl}/api/oauth/authorize
  ?client_id=YOUR_CLIENT_ID
  &redirect_uri=https://your-crm.com/callback
  &response_type=code
  &scope=read:customers,read:orders`}</code>
              <p style={{ ...sectionNote, marginTop: "8px" }}>
                The user is redirected back with a <code style={inlineCode}>code</code> query parameter.
              </p>
            </div>
          </div>

          {/* Step 3 */}
          <div style={stepRow}>
            <span style={stepNum}>3</span>
            <div style={{ flex: 1 }}>
              <strong style={{ fontSize: "14px" }}>Exchange Code for Token</strong>
              <code style={codeBlock}>{`curl -X POST ${appUrl}/api/oauth/token \\
  -H "Content-Type: application/json" \\
  -d '{
    "grant_type": "authorization_code",
    "code": "AUTH_CODE",
    "client_id": "YOUR_CLIENT_ID",
    "client_secret": "YOUR_CLIENT_SECRET",
    "redirect_uri": "https://your-crm.com/callback"
  }'`}</code>
              <p style={{ ...sectionNote, marginTop: "8px" }}>
                Response contains <code style={inlineCode}>access_token</code>, <code style={inlineCode}>refresh_token</code>, and <code style={inlineCode}>expires_in</code>.
              </p>
            </div>
          </div>

          {/* Step 4 */}
          <div style={stepRow}>
            <span style={stepNum}>4</span>
            <div style={{ flex: 1 }}>
              <strong style={{ fontSize: "14px" }}>Call API with Bearer Token</strong>
              <code style={codeBlock}>{`curl -H "Authorization: Bearer ACCESS_TOKEN" \\
  ${appUrl}/api/v1/customers`}</code>
            </div>
          </div>

          {/* Step 5 */}
          <div style={stepRow}>
            <span style={stepNum}>5</span>
            <div style={{ flex: 1 }}>
              <strong style={{ fontSize: "14px" }}>Refresh the Token</strong>
              <p style={{ ...sectionNote, marginTop: "4px" }}>When the access token expires, exchange the refresh token for a new one:</p>
              <code style={codeBlock}>{`curl -X POST ${appUrl}/api/oauth/token \\
  -H "Content-Type: application/json" \\
  -d '{
    "grant_type": "refresh_token",
    "refresh_token": "REFRESH_TOKEN",
    "client_id": "YOUR_CLIENT_ID",
    "client_secret": "YOUR_CLIENT_SECRET"
  }'`}</code>
            </div>
          </div>
        </s-box>
      </s-section>

      {/* ── Endpoints Reference ──────────────────────── */}
      <s-section heading="Endpoints Reference">
        <s-box padding="base" borderWidth="base" borderRadius="base">
          <div style={tableWrap}>
            <table style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead>
                <tr>
                  <th style={th}>Method</th>
                  <th style={th}>Path</th>
                  <th style={th}>Description</th>
                  <th style={th}>Scope</th>
                  <th style={th}>Query Params</th>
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

      {/* ── Query Parameters ──────────────────────────── */}
      <s-section heading="Query Parameters">
        <s-box padding="base" borderWidth="base" borderRadius="base">
          <div style={tableWrap}>
            <table style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead>
                <tr>
                  <th style={th}>Param</th>
                  <th style={th}>Type</th>
                  <th style={th}>Default</th>
                  <th style={th}>Description</th>
                </tr>
              </thead>
              <tbody>
                {[
                  { param: "limit", type: "integer", def: "50", desc: "Number of items per page (max 250)" },
                  { param: "cursor", type: "string", def: "—", desc: "Pagination cursor from previous response's pageInfo.endCursor" },
                  { param: "query", type: "string", def: "—", desc: "Search filter (Shopify query syntax, e.g. \"email:john@example.com\")" },
                ].map((p) => (
                  <tr key={p.param}>
                    <td style={td}><code style={inlineCode}>{p.param}</code></td>
                    <td style={{ ...td, color: "#6d7175" }}>{p.type}</td>
                    <td style={{ ...td, color: "#6d7175" }}>{p.def}</td>
                    <td style={td}>{p.desc}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div style={{ marginTop: "12px" }}>
            <strong style={{ fontSize: "13px" }}>Example with pagination</strong>
            <code style={codeBlock}>{`GET ${appUrl}/api/v1/customers?limit=10

# Response includes pageInfo.endCursor
# Use it to get the next page:
GET ${appUrl}/api/v1/customers?limit=10&cursor=eyJsYXN0X2lkIjo...`}</code>
          </div>
        </s-box>
      </s-section>

      {/* ── Response Format ───────────────────────────── */}
      <s-section heading="Response Format">
        <s-box padding="base" borderWidth="base" borderRadius="base">
          <p style={sectionNote}>All endpoints return JSON. List endpoints include <code style={inlineCode}>data</code> (array) and <code style={inlineCode}>pageInfo</code>. Detail endpoints return a single object.</p>

          <strong style={{ fontSize: "13px" }}>List response example</strong>
          <code style={codeBlock}>{`{
  "data": [
    {
      "id": "gid://shopify/Customer/123",
      "firstName": "John",
      "lastName": "Doe",
      "email": "john@example.com"
    }
  ],
  "pageInfo": {
    "hasNextPage": true,
    "endCursor": "eyJsYXN0X2lkIjoxMjN9"
  }
}`}</code>

          <strong style={{ fontSize: "13px", marginTop: "16px", display: "block" }}>Error response example</strong>
          <code style={codeBlock}>{`{
  "error": "Unauthorized",
  "message": "Valid API Key (X-Api-Key header) or OAuth2 Bearer token (Authorization header) required"
}`}</code>
        </s-box>
      </s-section>

      {/* ── Scopes ────────────────────────────────────── */}
      <s-section heading="Scopes">
        <s-box padding="base" borderWidth="base" borderRadius="base">
          <p style={sectionNote}>Scopes restrict which endpoints a credential can access. Assign scopes when generating API access.</p>
          <div style={tableWrap}>
            <table style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead>
                <tr>
                  <th style={th}>Scope</th>
                  <th style={th}>Endpoints</th>
                  <th style={th}>Description</th>
                </tr>
              </thead>
              <tbody>
                {SCOPES.map((s) => (
                  <tr key={s.value}>
                    <td style={td}><span style={scopeBadge}>{s.value}</span></td>
                    <td style={{ ...td, fontSize: "12px", fontFamily: "monospace" }}>{s.endpoints}</td>
                    <td style={td}>{s.desc}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </s-box>
      </s-section>

      {/* ── Error Codes ───────────────────────────────── */}
      <s-section heading="HTTP Status Codes">
        <s-box padding="base" borderWidth="base" borderRadius="base">
          <div style={tableWrap}>
            <table style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead>
                <tr>
                  <th style={th}>Code</th>
                  <th style={th}>Meaning</th>
                </tr>
              </thead>
              <tbody>
                {ERROR_CODES.map((e) => (
                  <tr key={e.code}>
                    <td style={td}>
                      <s-badge tone={e.tone as any}>{e.code}</s-badge>
                    </td>
                    <td style={td}>{e.desc}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </s-box>
      </s-section>

      {/* ── Rate Limits & Best Practices ──────────────── */}
      <s-section heading="Rate Limits &amp; Best Practices">
        <s-box padding="base" borderWidth="base" borderRadius="base">
          <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
            <div>
              <strong style={{ fontSize: "14px" }}>Rate Limiting</strong>
              <p style={{ ...sectionNote, marginTop: "4px" }}>
                API calls are subject to Shopify&apos;s GraphQL rate limits. If you receive a <code style={inlineCode}>429</code> response,
                back off and retry after a short delay. Use pagination (<code style={inlineCode}>limit</code> + <code style={inlineCode}>cursor</code>)
                to avoid requesting too much data at once.
              </p>
            </div>
            <div>
              <strong style={{ fontSize: "14px" }}>Pagination</strong>
              <p style={{ ...sectionNote, marginTop: "4px" }}>
                List endpoints use cursor-based pagination. Start without a cursor, then use <code style={inlineCode}>pageInfo.endCursor</code>
                from each response to fetch the next page. Keep going while <code style={inlineCode}>hasNextPage</code> is <code style={inlineCode}>true</code>.
              </p>
            </div>
            <div>
              <strong style={{ fontSize: "14px" }}>Security</strong>
              <p style={{ ...sectionNote, marginTop: "4px", marginBottom: 0 }}>
                Never expose API keys in client-side code or public repositories. Use environment variables on your server.
                Rotate keys periodically and revoke any compromised credentials immediately from the Connections management page.
              </p>
            </div>
          </div>
        </s-box>
      </s-section>

      {/* ── Sidebar: Quick Reference ──────────────────── */}
      <s-section slot="aside" heading="Quick Reference">
        <s-box padding="base" borderWidth="base" borderRadius="base" background="subdued">
          <div style={{ fontSize: "12px", lineHeight: "20px" }}>
            <div style={{ marginBottom: "10px" }}>
              <strong>API Key Header</strong>
              <div style={{ fontFamily: "monospace", color: "#6d7175", marginTop: "2px" }}>X-Api-Key: osk_xxx</div>
            </div>
            <div style={{ marginBottom: "10px" }}>
              <strong>OAuth2 Header</strong>
              <div style={{ fontFamily: "monospace", color: "#6d7175", marginTop: "2px" }}>Authorization: Bearer &lt;token&gt;</div>
            </div>
            <div style={{ marginBottom: "10px" }}>
              <strong>Content Type</strong>
              <div style={{ fontFamily: "monospace", color: "#6d7175", marginTop: "2px" }}>application/json</div>
            </div>
            <div>
              <strong>Methods</strong>
              <div style={{ color: "#6d7175", marginTop: "2px" }}>GET only (read-only API)</div>
            </div>
          </div>
        </s-box>
      </s-section>

      <s-section slot="aside" heading="Navigation">
        <s-unordered-list>
          <s-list-item><s-link href="/app">Dashboard</s-link></s-list-item>
          <s-list-item><s-link href="/app/connections/new">Generate API Access</s-link></s-list-item>
          <s-list-item><s-link href="/app/connections">Manage Connections</s-link></s-list-item>
          <s-list-item><s-link href="/app/logs">API Logs</s-link></s-list-item>
          <s-list-item><s-link href="/app/settings">Settings</s-link></s-list-item>
        </s-unordered-list>
      </s-section>
    </s-page>
  );
}

export const headers: HeadersFunction = (headersArgs) => {
  return boundary.headers(headersArgs);
};
