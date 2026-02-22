import type { HeadersFunction, LoaderFunctionArgs } from "react-router";
import { useLoaderData, useSearchParams } from "react-router";
import { authenticate } from "../shopify.server";
import { boundary } from "@shopify/shopify-app-react-router/server";
import db from "../db.server";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  await authenticate.admin(request);

  const url = new URL(request.url);
  const page = parseInt(url.searchParams.get("page") || "1", 10);
  const limit = 50;
  const skip = (page - 1) * limit;

  const [logs, total] = await Promise.all([
    db.accessLog.findMany({
      orderBy: { createdAt: "desc" },
      take: limit,
      skip,
      include: { connection: true },
    }),
    db.accessLog.count(),
  ]);

  const totalPages = Math.ceil(total / limit);

  return { logs, total, page, totalPages };
};

export default function Logs() {
  const { logs, total, page, totalPages } = useLoaderData<typeof loader>();
  const [searchParams, setSearchParams] = useSearchParams();

  return (
    <s-page heading="API Logs">
      <s-section>
        <s-stack direction="inline" gap="base">
          <s-text>Total: {total} requests</s-text>
          {page > 1 && (
            <s-button
              variant="tertiary"
              onClick={() => {
                const p = new URLSearchParams(searchParams);
                p.set("page", String(page - 1));
                setSearchParams(p);
              }}
            >
              Previous
            </s-button>
          )}
          <s-text>
            Page {page} of {totalPages || 1}
          </s-text>
          {page < totalPages && (
            <s-button
              variant="tertiary"
              onClick={() => {
                const p = new URLSearchParams(searchParams);
                p.set("page", String(page + 1));
                setSearchParams(p);
              }}
            >
              Next
            </s-button>
          )}
        </s-stack>

        {logs.length === 0 ? (
          <s-box padding="base" borderWidth="base" borderRadius="base">
            <s-paragraph>No API logs recorded yet.</s-paragraph>
          </s-box>
        ) : (
          <s-box padding="base" borderWidth="base" borderRadius="base">
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
              <thead>
                <tr style={{ textAlign: "left", borderBottom: "1px solid #e1e3e5" }}>
                  <th style={{ padding: 8 }}>Time</th>
                  <th style={{ padding: 8 }}>CRM</th>
                  <th style={{ padding: 8 }}>Method</th>
                  <th style={{ padding: 8 }}>Endpoint</th>
                  <th style={{ padding: 8 }}>Status</th>
                  <th style={{ padding: 8 }}>Duration</th>
                  <th style={{ padding: 8 }}>IP</th>
                </tr>
              </thead>
              <tbody>
                {logs.map((log: any) => (
                  <tr key={log.id} style={{ borderBottom: "1px solid #f1f2f3" }}>
                    <td style={{ padding: 8 }}>
                      {new Date(log.createdAt).toLocaleString()}
                    </td>
                    <td style={{ padding: 8 }}>
                      {log.connection?.name || "-"}
                    </td>
                    <td style={{ padding: 8 }}>
                      <code>{log.method}</code>
                    </td>
                    <td style={{ padding: 8 }}>
                      <code>{log.endpoint}</code>
                    </td>
                    <td style={{ padding: 8 }}>
                      <s-badge tone={log.status < 400 ? "success" : "critical"}>
                        {log.status}
                      </s-badge>
                    </td>
                    <td style={{ padding: 8 }}>
                      {log.duration ? `${log.duration}ms` : "-"}
                    </td>
                    <td style={{ padding: 8 }}>
                      {log.ip || "-"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </s-box>
        )}
      </s-section>
    </s-page>
  );
}

export const headers: HeadersFunction = (headersArgs) => {
  return boundary.headers(headersArgs);
};
