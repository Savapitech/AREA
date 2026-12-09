import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

// https://vite.dev/config/
export default defineConfig({
  server: {
    proxy: { "/auth": "http://localhost:4242" },
  },
  plugins: [react()],
  test: {
    environment: "jsdom",
    setupFiles: "./src/test/setup.ts",
    env: { VITE_API_URL: "http://api.test" },
    restoreMocks: true,
    unstubGlobals: true,
  },
});
