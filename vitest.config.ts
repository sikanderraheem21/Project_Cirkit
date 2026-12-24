import react from "@vitejs/plugin-react";
import tsconfigPaths from "vite-tsconfig-paths";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [tsconfigPaths(), react()],
  test: {
    include: ["tests/unit/**/*.test.ts", "tests/unit/**/*.test.tsx"],
    environment: "node",
  },
  resolve: {
    alias: {
      // "server-only" throws outside React Server Components; unit tests run plain Node.
      "server-only": new URL("./tests/unit/server-only-stub.ts", import.meta.url).pathname,
    },
  },
});
