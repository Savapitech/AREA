import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// https://vite.dev/config/
export default defineConfig({
  server: {
    proxy: { "/auth": "http://localhost:4242" },
  },
  plugins: [react()],
});
