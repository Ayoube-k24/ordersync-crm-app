import type { HeadersFunction, LoaderFunctionArgs } from "react-router";
import { useLoaderData, useSearchParams, useNavigate } from "react-router";
import { authenticate } from "../shopify.server";
import { boundary } from "@shopify/shopify-app-react-router/server";
import db from "../db.server";

// ── Loader ──────────────────────────────────────────────
export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const shop = session.shop;

  const url = new URL(request.url);
  const page = parseInt(url.searchParams.get("page") || "1", 10);
  const limit = 50;
  const skip = (page - 1) * limit;

  const shopFilter = { connection: { shop } };

  const [logs, total] = await Promise.all([
    db.accessLog.findMany({
      where: shopFilter,
      orderBy: { createdAt: "desc" },
      take: limit,
      skip,
      include: { connection: true },
    }),
    db.accessLog.count({ where: shopFilter }),
  ]);

  const totalPages = Math.ceil(total / limit);

  return { logs, total, page, totalPages };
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

const methodBadge: React.CSSProperties = {
  display: "inline-block", padding: "2px 8px", fontSize: "11px", fontWeight: 700,
  borderRadius: "4px", backgroundColor: "#e3f1df", color: "#1a7e42", fontFamily: "monospace",
};

const paginationBtn = (disabled: boolean): React.CSSProperties => ({
  padding: "6px 16px", fontSize: "13px", fontWeight: 600,
  border: "1px solid #c9cccf", borderRadius: "6px",
  backgroundColor: disabled ? "#f6f6f7" : "#fff",
  color: disabled ? "#b5b5b5" : "#202223",
  cursor: disabled ? "default" : "pointer",
  transition: "all 0.1s ease",
});

// ── Component ───────────────────────────────────────────
export default function Logs() {
  const { logs, total, page, totalPages } = useLoaderData<typeof loader>();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();

  const goToPage = (p: number) => {
    const sp = new URLSearchParams(searchParams);
    sp.set("page", String(p));
    setSearchParams(sp);
  };

  return (
    <s-page heading="API Logs">

      {/* ── Summary + Pagination ────────────────────────── */}
      <s-section>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "12px" }}>
          <div style={{ fontSize: "14px", color: "#6d7175" }}>
            <strong style={{ color: "#202223" }}>{total}</strong> total requests
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            <button type="button" style={paginationBtn(page <= 1)} onClick={() => page > 1 && goToPage(page - 1)} disabled={page <= 1}>
              Previous
            </button>
            <span style={{ fontSize: "13px", color: "#6d7175", padding: "0 6px" }}>
              Page {page} of {totalPages || 1}
            </span>
            <button type="button" style={paginationBtn(page >= totalPages)} onClick={() => page < totalPages && goToPage(page + 1)} disabled={page >= totalPages}>
              Next
            </button>
          </div>
        </div>
      </s-section>

      {/* ── Table ─────────────────────────────────────── */}
      <s-section>
        {logs.length === 0 ? (
          <s-box padding="base" borderWidth="base" borderRadius="base">
            <div style={{ textAlign: "center", padding: "40px 20px" }}>
              <div style={{ fontSize: "16px", fontWeight: 600, marginBottom: "8px" }}>No API logs recorded yet</div>
              <div style={{ fontSize: "14px", color: "#6d7175", marginBottom: "16px", maxWidth: "400px", marginInline: "auto" }}>
                API activity will appear here once external CRMs start calling your endpoints.
              </div>
              <s-button variant="primary" onClick={() => navigate("/app/connections/new")}>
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
                    <th style={th}>IP</th>
                  </tr>
                </thead>
                <tbody>
                  {logs.map((log: any) => (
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
                      <td style={{ ...td, fontSize: "12px", color: "#6d7175" }}>{log.ip || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </s-box>
        )}
      </s-section>

      {/* ── Bottom pagination ──────────────────────────── */}
      {logs.length > 0 && (
        <s-section>
          <div style={{ display: "flex", justifyContent: "center", gap: "8px" }}>
            <button type="button" style={paginationBtn(page <= 1)} onClick={() => page > 1 && goToPage(page - 1)} disabled={page <= 1}>
              Previous
            </button>
            <span style={{ fontSize: "13px", color: "#6d7175", padding: "6px" }}>
              Page {page} of {totalPages || 1}
            </span>
            <button type="button" style={paginationBtn(page >= totalPages)} onClick={() => page < totalPages && goToPage(page + 1)} disabled={page >= totalPages}>
              Next
            </button>
          </div>
        </s-section>
      )}

      {/* ── Footer info bar ──────────────────────────── */}
      <s-section>
        <div style={{
          display: "flex", gap: "16px", flexWrap: "wrap",
          padding: "16px 20px",
          backgroundColor: "#f6f6f7",
          borderRadius: "10px",
          border: "1px solid #e1e3e5",
          alignItems: "center",
        }}>
          <div style={{ flex: "1 1 300px", fontSize: "13px", color: "#6d7175", lineHeight: "20px" }}>
            <strong style={{ color: "#202223" }}>ℹ️ About Logs</strong> — Every API request is logged with timestamp, endpoint, HTTP status, and response time. Use this data to monitor usage and diagnose issues.
          </div>
          <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", flexShrink: 0 }}>
            <s-button variant="tertiary" onClick={() => navigate("/app/connections/new")}>Generate API Access</s-button>
            <s-button variant="tertiary" onClick={() => navigate("/app/connections")}>Connections</s-button>
            <s-button variant="tertiary" onClick={() => navigate("/app/docs")}>API Docs</s-button>
          </div>
        </div>
      </s-section>
    </s-page>
  );
}

export const headers: HeadersFunction = (headersArgs) => {
  return boundary.headers(headersArgs);
};
