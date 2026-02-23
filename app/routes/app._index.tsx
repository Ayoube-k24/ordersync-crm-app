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
    activeConnectionsCount,
    apiKeysCount,
    oauthClientsCount,
    totalRequests,
    recentLogs,
    successCount,
    errorCount,
  ] = await Promise.all([
    db.crmConnection.count({ where: { shop } }),
    db.crmConnection.count({ where: { shop, status: "active" } }),
    db.apiKey.count({ where: { shop, isActive: true } }),
    db.oAuthClient.count({ where: { shop, isActive: true } }),
    db.accessLog.count({ where: { connection: { shop } } }),
    db.accessLog.findMany({
      where: { connection: { shop } },
      orderBy: { createdAt: "desc" },
      take: 8,
      include: { connection: true },
    }),
    db.accessLog.count({ where: { connection: { shop }, status: { lt: 400 } } }),
    db.accessLog.count({ where: { connection: { shop }, status: { gte: 400 } } }),
  ]);

  return {
    appUrl,
    shop: session.shop,
    connectionsCount,
    activeConnectionsCount,
    apiKeysCount,
    oauthClientsCount,
    totalRequests,
    recentLogs,
    successCount,
    errorCount,
  };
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
    shop,
    connectionsCount,
    activeConnectionsCount,
    apiKeysCount,
    oauthClientsCount,
    totalRequests,
    recentLogs,
    successCount,
    errorCount,
  } = useLoaderData<typeof loader>();

  const navigate = useNavigate();
  const successRate = totalRequests > 0 ? Math.round((successCount / totalRequests) * 100) : 0;

  return (
    <s-page heading="Dashboard">

      {/* ══════════════════════════════════════════════════════
          HERO WELCOME BANNER
          ══════════════════════════════════════════════════════ */}
      <s-section>
        <div style={{
          background: "linear-gradient(135deg, #004c3f 0%, #008060 50%, #00a47c 100%)",
          borderRadius: "14px",
          padding: "32px 28px",
          color: "#fff",
          position: "relative",
          overflow: "hidden",
        }}>
          {/* Decorative circle */}
          <div style={{
            position: "absolute", right: "-40px", top: "-40px",
            width: "180px", height: "180px", borderRadius: "50%",
            background: "rgba(255,255,255,0.06)",
          }} />
          <div style={{
            position: "absolute", right: "80px", bottom: "-30px",
            width: "120px", height: "120px", borderRadius: "50%",
            background: "rgba(255,255,255,0.04)",
          }} />

          <div style={{ position: "relative", zIndex: 1 }}>
            <div style={{ fontSize: "12px", fontWeight: 600, textTransform: "uppercase", letterSpacing: "1px", opacity: 0.8, marginBottom: "6px" }}>
              OrderSync CRM API
            </div>
            <div style={{ fontSize: "22px", fontWeight: 700, marginBottom: "6px", lineHeight: 1.3 }}>
              Welcome back 👋
            </div>
            <div style={{ fontSize: "14px", opacity: 0.85, marginBottom: "20px", maxWidth: "500px", lineHeight: "22px" }}>
              Your middleware API connects Shopify to your CRM. Generate credentials, configure scopes, and start syncing data in minutes.
            </div>
            <div style={{ display: "flex", gap: "10px", flexWrap: "wrap", alignItems: "center" }}>
              <button
                type="button"
                onClick={() => navigate("/app/connections/new")}
                style={{
                  padding: "10px 22px", fontSize: "14px", fontWeight: 700,
                  backgroundColor: "#fff", color: "#004c3f", border: "none",
                  borderRadius: "8px", cursor: "pointer",
                  boxShadow: "0 2px 8px rgba(0,0,0,0.15)",
                  transition: "transform 0.1s ease",
                }}
              >
                + Generate API Access
              </button>
              <button
                type="button"
                onClick={() => navigate("/app/docs")}
                style={{
                  padding: "10px 22px", fontSize: "14px", fontWeight: 600,
                  backgroundColor: "rgba(255,255,255,0.15)", color: "#fff",
                  border: "1px solid rgba(255,255,255,0.3)",
                  borderRadius: "8px", cursor: "pointer",
                  transition: "all 0.1s ease",
                }}
              >
                📖 API Docs
              </button>
            </div>
          </div>

          {/* Store info pill */}
          <div style={{
            position: "absolute", top: "16px", right: "20px",
            display: "flex", alignItems: "center", gap: "6px",
            padding: "6px 12px", backgroundColor: "rgba(255,255,255,0.12)",
            borderRadius: "20px", fontSize: "12px", fontWeight: 500,
          }}>
            <span style={{ width: "7px", height: "7px", borderRadius: "50%", backgroundColor: "#4ade80", display: "inline-block" }} />
            {shop}
          </div>
        </div>
      </s-section>

      {/* ══════════════════════════════════════════════════════
          STATS BAR
          ══════════════════════════════════════════════════════ */}
      <s-section>
        <div style={{
          display: "flex", flexWrap: "wrap", gap: "0",
          border: "1px solid #e1e3e5", borderRadius: "12px",
          overflow: "hidden", backgroundColor: "#fff",
        }}>
          {[
            { val: activeConnectionsCount, total: connectionsCount, label: "Connections", icon: "🔗", accent: "#008060", sub: `${connectionsCount} total` },
            { val: apiKeysCount, label: "API Keys", icon: "🔑", accent: "#1f5199", sub: "active" },
            { val: oauthClientsCount, label: "OAuth2 Clients", icon: "🔒", accent: "#7c3aed", sub: "active" },
            { val: totalRequests, label: "Total Requests", icon: "📊", accent: "#202223", sub: `${successRate}% success` },
            { val: successCount, label: "Successful", icon: "✅", accent: "#008060", sub: `${errorCount} errors` },
          ].map((s, idx) => (
            <div key={s.label} style={{
              flex: "1 1 0", minWidth: "140px",
              padding: "20px",
              borderRight: idx < 4 ? "1px solid #f1f2f3" : "none",
              display: "flex", flexDirection: "column", gap: "4px",
            }}>
              <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <span style={{ fontSize: "18px", lineHeight: 1 }}>{s.icon}</span>
                <span style={{ fontSize: "11px", fontWeight: 600, color: "#8c9196", textTransform: "uppercase", letterSpacing: "0.5px" }}>{s.label}</span>
              </div>
              <div style={{ fontSize: "28px", fontWeight: 700, color: s.accent, lineHeight: 1.1, marginTop: "4px" }}>
                {s.val}
              </div>
              <div style={{ fontSize: "12px", color: "#8c9196" }}>
                {s.sub}
              </div>
            </div>
          ))}
        </div>
      </s-section>

      {/* ══════════════════════════════════════════════════════
          BASE URL + GETTING STARTED (side by side)
          ══════════════════════════════════════════════════════ */}
      <s-section>
        <div style={{ display: "flex", gap: "16px", flexWrap: "wrap" }}>

          {/* Base URL */}
          <div style={{
            flex: "1 1 400px",
            border: "1px solid #c9e8d9",
            borderRadius: "12px",
            overflow: "hidden",
          }}>
            <div style={{
              padding: "14px 18px",
              backgroundColor: "#f0fdf4",
              borderBottom: "1px solid #c9e8d9",
              display: "flex", alignItems: "center", gap: "8px",
            }}>
              <span style={{ fontSize: "16px" }}>🌐</span>
              <span style={{ fontSize: "13px", fontWeight: 700, color: "#004c3f" }}>API Base URL</span>
            </div>
            <div style={{ padding: "16px 18px" }}>
              <code style={{
                display: "block",
                padding: "10px 14px",
                background: "#f6f6f7",
                borderRadius: "8px",
                fontSize: "14px",
                fontWeight: 600,
                color: "#202223",
                wordBreak: "break-all",
                border: "1px solid #e1e3e5",
                fontFamily: "monospace",
              }}>
                {appUrl}
              </code>
              <div style={{ fontSize: "12px", color: "#6d7175", marginTop: "10px", lineHeight: "18px" }}>
                All endpoints are relative to this URL. In production, this becomes your app&apos;s permanent domain.
              </div>
            </div>
          </div>

          {/* Getting started steps */}
          <div style={{
            flex: "1 1 300px",
            border: "1px solid #e1e3e5",
            borderRadius: "12px",
            overflow: "hidden",
          }}>
            <div style={{
              padding: "14px 18px",
              backgroundColor: "#f6f6f7",
              borderBottom: "1px solid #e1e3e5",
              display: "flex", alignItems: "center", gap: "8px",
            }}>
              <span style={{ fontSize: "16px" }}>🚀</span>
              <span style={{ fontSize: "13px", fontWeight: 700, color: "#202223" }}>Quick Start</span>
            </div>
            <div style={{ padding: "14px 18px" }}>
              {[
                { n: "1", text: "Generate API credentials" },
                { n: "2", text: "Copy the Base URL" },
                { n: "3", text: "Call endpoints with auth header" },
                { n: "4", text: "Monitor logs & activity" },
              ].map((step) => (
                <div key={step.n} style={{
                  display: "flex", alignItems: "center", gap: "10px",
                  padding: "8px 0",
                  borderBottom: step.n !== "4" ? "1px solid #f6f6f7" : "none",
                }}>
                  <span style={{
                    display: "inline-flex", alignItems: "center", justifyContent: "center",
                    width: "24px", height: "24px", borderRadius: "50%",
                    backgroundColor: "#008060", color: "#fff",
                    fontWeight: 700, fontSize: "12px", flexShrink: 0,
                  }}>{step.n}</span>
                  <span style={{ fontSize: "13px", color: "#202223", fontWeight: 500 }}>{step.text}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </s-section>

      {/* ══════════════════════════════════════════════════════
          REST ENDPOINTS TABLE
          ══════════════════════════════════════════════════════ */}
      <s-section>
        <div style={{
          border: "1px solid #e1e3e5",
          borderRadius: "12px",
          overflow: "hidden",
        }}>
          <div style={{
            padding: "14px 18px",
            backgroundColor: "#f6f6f7",
            borderBottom: "1px solid #e1e3e5",
            display: "flex", justifyContent: "space-between", alignItems: "center",
            flexWrap: "wrap", gap: "8px",
          }}>
            <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              <span style={{ fontSize: "16px" }}>📡</span>
              <span style={{ fontSize: "13px", fontWeight: 700, color: "#202223" }}>REST Endpoints</span>
              <span style={{
                fontSize: "11px", fontWeight: 600, color: "#008060",
                backgroundColor: "#e4f5ee", padding: "2px 8px", borderRadius: "10px",
              }}>GET only</span>
            </div>
            <span style={{ fontSize: "12px", color: "#6d7175" }}>{ENDPOINTS.length} endpoints available</span>
          </div>
          <div style={{ overflowX: "auto", WebkitOverflowScrolling: "touch" as const }}>
            <table style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead>
                <tr style={{ backgroundColor: "#fafbfb" }}>
                  <th style={{ padding: "10px 18px", fontSize: "11px", fontWeight: 600, color: "#8c9196", textTransform: "uppercase", letterSpacing: "0.5px", textAlign: "left", borderBottom: "1px solid #e1e3e5" }}>Method</th>
                  <th style={{ padding: "10px 18px", fontSize: "11px", fontWeight: 600, color: "#8c9196", textTransform: "uppercase", letterSpacing: "0.5px", textAlign: "left", borderBottom: "1px solid #e1e3e5" }}>Endpoint</th>
                  <th style={{ padding: "10px 18px", fontSize: "11px", fontWeight: 600, color: "#8c9196", textTransform: "uppercase", letterSpacing: "0.5px", textAlign: "left", borderBottom: "1px solid #e1e3e5" }}>Description</th>
                  <th style={{ padding: "10px 18px", fontSize: "11px", fontWeight: 600, color: "#8c9196", textTransform: "uppercase", letterSpacing: "0.5px", textAlign: "left", borderBottom: "1px solid #e1e3e5" }}>Required Scope</th>
                </tr>
              </thead>
              <tbody>
                {ENDPOINTS.map((ep, idx) => (
                  <tr key={ep.path} style={{ backgroundColor: idx % 2 === 0 ? "#fff" : "#fafbfb" }}>
                    <td style={{ padding: "10px 18px", borderBottom: "1px solid #f1f2f3" }}>
                      <span style={{
                        display: "inline-block", padding: "3px 10px", fontSize: "11px", fontWeight: 700,
                        borderRadius: "4px", backgroundColor: "#e3f1df", color: "#1a7e42", fontFamily: "monospace",
                      }}>GET</span>
                    </td>
                    <td style={{ padding: "10px 18px", borderBottom: "1px solid #f1f2f3" }}>
                      <code style={{ fontFamily: "monospace", fontSize: "13px", color: "#202223", fontWeight: 600 }}>{ep.path}</code>
                    </td>
                    <td style={{ padding: "10px 18px", borderBottom: "1px solid #f1f2f3", fontSize: "13px", color: "#44474a" }}>{ep.desc}</td>
                    <td style={{ padding: "10px 18px", borderBottom: "1px solid #f1f2f3" }}>
                      <span style={{
                        display: "inline-block", padding: "3px 10px", fontSize: "11px", fontWeight: 500,
                        borderRadius: "10px", backgroundColor: "#e4f5ee", color: "#006e52",
                      }}>{ep.scope}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </s-section>

      {/* ══════════════════════════════════════════════════════
          QUICK TEST + AUTH METHODS (side by side)
          ══════════════════════════════════════════════════════ */}
      <s-section>
        <div style={{ display: "flex", gap: "16px", flexWrap: "wrap" }}>

          {/* Quick Test */}
          <div style={{
            flex: "1 1 400px",
            border: "1px solid #e1e3e5",
            borderRadius: "12px",
            overflow: "hidden",
          }}>
            <div style={{
              padding: "14px 18px",
              backgroundColor: "#1e1e1e",
              borderBottom: "1px solid #333",
              display: "flex", alignItems: "center", gap: "8px",
            }}>
              <span style={{ fontSize: "14px" }}>⚡</span>
              <span style={{ fontSize: "13px", fontWeight: 700, color: "#d4d4d4" }}>Quick Test</span>
              <span style={{ fontSize: "11px", color: "#888", marginLeft: "auto" }}>Terminal</span>
            </div>
            <div style={{ padding: "18px", backgroundColor: "#1e1e1e" }}>
              <div style={{ fontSize: "12px", color: "#888", marginBottom: "10px" }}>
                Replace <span style={{ color: "#dcdcaa" }}>YOUR_API_KEY</span> with a generated key:
              </div>
              <code style={{
                display: "block",
                padding: "14px 16px",
                background: "#2d2d2d",
                color: "#d4d4d4",
                borderRadius: "8px",
                fontSize: "13px",
                fontFamily: "'Fira Code', 'Cascadia Code', Consolas, monospace",
                wordBreak: "break-all",
                lineHeight: 1.7,
                border: "1px solid #404040",
              }}>
                <span style={{ color: "#569cd6" }}>$</span>{" "}
                <span style={{ color: "#dcdcaa" }}>curl</span>{" "}
                <span style={{ color: "#ce9178" }}>-H &quot;X-Api-Key: YOUR_API_KEY&quot;</span>{" \\\n"}
                {"  "}<span style={{ color: "#9cdcfe" }}>{appUrl}/api/v1/shop</span>
              </code>
              <div style={{ marginTop: "12px", fontSize: "12px", color: "#888", lineHeight: "18px" }}>
                Or use <span style={{ color: "#dcdcaa" }}>Authorization: Bearer &lt;token&gt;</span> for OAuth2
              </div>
            </div>
          </div>

          {/* Auth Methods */}
          <div style={{
            flex: "1 1 280px",
            border: "1px solid #e1e3e5",
            borderRadius: "12px",
            overflow: "hidden",
          }}>
            <div style={{
              padding: "14px 18px",
              backgroundColor: "#f6f6f7",
              borderBottom: "1px solid #e1e3e5",
              display: "flex", alignItems: "center", gap: "8px",
            }}>
              <span style={{ fontSize: "16px" }}>🛡️</span>
              <span style={{ fontSize: "13px", fontWeight: 700, color: "#202223" }}>Authentication</span>
            </div>
            <div style={{ padding: "0" }}>
              {/* API Key */}
              <div style={{ padding: "14px 18px", borderBottom: "1px solid #f1f2f3" }}>
                <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "6px" }}>
                  <span style={{ fontSize: "16px" }}>🔑</span>
                  <strong style={{ fontSize: "13px", color: "#202223" }}>API Key</strong>
                  <span style={{
                    fontSize: "10px", fontWeight: 600, color: "#1f5199",
                    backgroundColor: "#eef3fb", padding: "2px 6px", borderRadius: "4px",
                  }}>SIMPLE</span>
                </div>
                <code style={{
                  display: "block", fontSize: "12px", color: "#44474a",
                  backgroundColor: "#f6f6f7", padding: "6px 10px", borderRadius: "6px",
                  fontFamily: "monospace",
                }}>X-Api-Key: osk_xxxx</code>
                <div style={{ fontSize: "11px", color: "#8c9196", marginTop: "4px" }}>Best for server-to-server integrations</div>
              </div>
              {/* OAuth2 */}
              <div style={{ padding: "14px 18px" }}>
                <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "6px" }}>
                  <span style={{ fontSize: "16px" }}>🔒</span>
                  <strong style={{ fontSize: "13px", color: "#202223" }}>OAuth2</strong>
                  <span style={{
                    fontSize: "10px", fontWeight: 600, color: "#7c3aed",
                    backgroundColor: "#f5f0ff", padding: "2px 6px", borderRadius: "4px",
                  }}>ADVANCED</span>
                </div>
                <code style={{
                  display: "block", fontSize: "12px", color: "#44474a",
                  backgroundColor: "#f6f6f7", padding: "6px 10px", borderRadius: "6px",
                  fontFamily: "monospace",
                }}>Authorization: Bearer &lt;token&gt;</code>
                <div style={{ fontSize: "11px", color: "#8c9196", marginTop: "4px" }}>Token refresh for CRM platforms</div>
              </div>
            </div>
          </div>
        </div>
      </s-section>

      {/* ══════════════════════════════════════════════════════
          RECENT ACTIVITY
          ══════════════════════════════════════════════════════ */}
      <s-section>
        <div style={{
          border: "1px solid #e1e3e5",
          borderRadius: "12px",
          overflow: "hidden",
        }}>
          <div style={{
            padding: "14px 18px",
            backgroundColor: "#f6f6f7",
            borderBottom: "1px solid #e1e3e5",
            display: "flex", justifyContent: "space-between", alignItems: "center",
            flexWrap: "wrap", gap: "8px",
          }}>
            <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              <span style={{ fontSize: "16px" }}>📋</span>
              <span style={{ fontSize: "13px", fontWeight: 700, color: "#202223" }}>Recent API Activity</span>
              {totalRequests > 0 && (
                <span style={{
                  fontSize: "11px", fontWeight: 600, color: "#6d7175",
                  backgroundColor: "#e1e3e5", padding: "2px 8px", borderRadius: "10px",
                }}>{totalRequests} total</span>
              )}
            </div>
            {recentLogs.length > 0 && (
              <button
                type="button"
                onClick={() => navigate("/app/logs")}
                style={{
                  fontSize: "12px", fontWeight: 600, color: "#008060",
                  backgroundColor: "transparent", border: "none", cursor: "pointer",
                  padding: "4px 8px",
                }}
              >
                View all logs →
              </button>
            )}
          </div>

          {recentLogs.length === 0 ? (
            <div style={{ textAlign: "center", padding: "40px 20px" }}>
              <div style={{ fontSize: "32px", marginBottom: "8px", opacity: 0.3 }}>📋</div>
              <div style={{ fontSize: "14px", fontWeight: 600, color: "#202223", marginBottom: "4px" }}>No API activity yet</div>
              <div style={{ fontSize: "13px", color: "#6d7175", marginBottom: "16px", maxWidth: "360px", marginInline: "auto", lineHeight: "20px" }}>
                Generate API credentials and connect a CRM to start seeing requests here.
              </div>
              <button
                type="button"
                onClick={() => navigate("/app/connections/new")}
                style={{
                  padding: "8px 18px", fontSize: "13px", fontWeight: 600,
                  backgroundColor: "#008060", color: "#fff", border: "none",
                  borderRadius: "8px", cursor: "pointer",
                }}
              >
                Generate API Access
              </button>
            </div>
          ) : (
            <div style={{ overflowX: "auto", WebkitOverflowScrolling: "touch" as const }}>
              <table style={{ width: "100%", borderCollapse: "collapse" }}>
                <thead>
                  <tr style={{ backgroundColor: "#fafbfb" }}>
                    {["Time", "Connection", "Endpoint", "Status", "Duration"].map((h) => (
                      <th key={h} style={{
                        padding: "10px 18px", fontSize: "11px", fontWeight: 600, color: "#8c9196",
                        textTransform: "uppercase", letterSpacing: "0.5px", textAlign: "left",
                        borderBottom: "1px solid #e1e3e5", whiteSpace: "nowrap",
                      }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {recentLogs.map((log: any, idx: number) => (
                    <tr key={log.id} style={{ backgroundColor: idx % 2 === 0 ? "#fff" : "#fafbfb" }}>
                      <td style={{ padding: "10px 18px", borderBottom: "1px solid #f1f2f3", whiteSpace: "nowrap", fontSize: "12px", color: "#6d7175" }}>
                        {new Date(log.createdAt).toLocaleString()}
                      </td>
                      <td style={{ padding: "10px 18px", borderBottom: "1px solid #f1f2f3", fontSize: "13px", fontWeight: 500, color: "#202223" }}>
                        {log.connection?.name || "—"}
                      </td>
                      <td style={{ padding: "10px 18px", borderBottom: "1px solid #f1f2f3" }}>
                        <span style={{
                          display: "inline-block", padding: "2px 8px", fontSize: "10px", fontWeight: 700,
                          borderRadius: "4px", backgroundColor: "#e3f1df", color: "#1a7e42", fontFamily: "monospace",
                          marginRight: "6px",
                        }}>{log.method}</span>
                        <code style={{ fontSize: "12px", color: "#44474a" }}>{log.endpoint}</code>
                      </td>
                      <td style={{ padding: "10px 18px", borderBottom: "1px solid #f1f2f3" }}>
                        <span style={{
                          display: "inline-block", padding: "3px 10px", fontSize: "11px", fontWeight: 700,
                          borderRadius: "10px",
                          backgroundColor: log.status < 400 ? "#e4f5ee" : "#fce4ec",
                          color: log.status < 400 ? "#006e52" : "#c62828",
                        }}>{log.status}</span>
                      </td>
                      <td style={{ padding: "10px 18px", borderBottom: "1px solid #f1f2f3", fontSize: "12px", color: "#6d7175" }}>
                        {log.duration ? `${log.duration}ms` : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </s-section>

      {/* ══════════════════════════════════════════════════════
          FOOTER NAV BAR
          ══════════════════════════════════════════════════════ */}
      <s-section>
        <div style={{
          display: "flex", gap: "12px", flexWrap: "wrap",
          padding: "16px 20px",
          backgroundColor: "#f6f6f7",
          borderRadius: "10px",
          border: "1px solid #e1e3e5",
          alignItems: "center",
          justifyContent: "center",
        }}>
          {[
            { label: "🔑 Generate Access", path: "/app/connections/new" },
            { label: "🔗 Connections", path: "/app/connections" },
            { label: "📖 API Docs", path: "/app/docs" },
            { label: "📋 Logs", path: "/app/logs" },
            { label: "⚙️ Settings", path: "/app/settings" },
          ].map((link) => (
            <button
              key={link.path}
              type="button"
              onClick={() => navigate(link.path)}
              style={{
                padding: "8px 16px", fontSize: "13px", fontWeight: 600,
                color: "#202223", backgroundColor: "#fff",
                border: "1px solid #e1e3e5", borderRadius: "8px",
                cursor: "pointer", transition: "all 0.1s ease",
                whiteSpace: "nowrap",
              }}
            >
              {link.label}
            </button>
          ))}
        </div>
      </s-section>

    </s-page>
  );
}

export const headers: HeadersFunction = (headersArgs) => {
  return boundary.headers(headersArgs);
};
