import { defineConfig } from "vitest/config";
import tsconfigPaths from "vite-tsconfig-paths";

export default defineConfig({
  plugins: [tsconfigPaths()],
  test: {
    globals: true,
    environment: "node",
    setupFiles: ["./tests/setup.ts"],
    include: ["tests/**/*.test.ts"],
    coverage: {
      provider: "v8",
      include: [
        "app/lib/**",
        "app/services/**",
        "app/routes/api.*",
        "app/routes/app.*",
        "app/routes/webhooks.*",
      ],
    },
  },
});
