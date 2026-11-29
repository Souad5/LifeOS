/// <reference types="vitest" />
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import path from "node:path";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { "@": path.resolve(__dirname, "src") } },
  // Modern browsers only (current iOS Safari, Chrome, Edge, Firefox): no legacy transpiling or polyfills.
  build: {
    target: "es2022",
    rollupOptions: {
      output: {
        // React and the data layer rarely change, so they get their own files: a new deployment
        // doesn't make repeat visitors download them again.
        manualChunks(id) {
          if (!id.includes("node_modules")) return undefined;
          if (
            /[\\/]node_modules[\\/](\.pnpm[\\/])?(react|react-dom|react-router|react-router-dom|scheduler|@remix-run)[@\\/]/.test(
              id,
            )
          )
            return "react";
          if (id.includes("@tanstack")) return "query";
          return undefined;
        },
      },
    },
  },
  server: { host: true, port: 5173, proxy: { "/api": "http://localhost:4000" } },
  test: {
    environment: "jsdom",
    setupFiles: ["./src/test-setup.ts"],
    globals: false,
    css: false,
  },
});
