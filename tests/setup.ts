import { vi } from "vitest";

// ── Mock Shopify server (authenticate, apiVersion) ─────────
vi.mock("../app/shopify.server", () => ({
  apiVersion: "2025-10",
  authenticate: {
    admin: vi.fn().mockResolvedValue({
      session: { shop: "test-shop.myshopify.com", accessToken: "shpat_test" },
    }),
    webhook: vi.fn().mockResolvedValue({
      shop: "test-shop.myshopify.com",
      session: { shop: "test-shop.myshopify.com" },
      topic: "APP_UNINSTALLED",
    }),
  },
  login: vi.fn(),
  registerWebhooks: vi.fn(),
  sessionStorage: {},
  addDocumentResponseHeaders: vi.fn(),
  unauthenticated: {},
}));

// ── Mock @shopify/shopify-app-react-router/server ──────────
vi.mock("@shopify/shopify-app-react-router/server", () => ({
  boundary: {
    headers: vi.fn().mockReturnValue({}),
  },
}));
