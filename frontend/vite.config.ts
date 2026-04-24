/// <reference types="vitest" />
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "node:path";

const BACKEND_PORT = process.env.BACKEND_PORT ?? "9000";

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  server: {
    // Port + strictPort intentionally unset — pts dev passes `--port N`
    // on the CLI, which wins over config. A lone `bun run dev` still
    // defaults to Vite's 5173.
    proxy: {
      "/api": {
        target: `http://localhost:${BACKEND_PORT}`,
        changeOrigin: true,
      },
    },
  },
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["./src/__tests__/setup.ts"],
    include: ["src/**/*.{test,spec}.{ts,tsx}"],
    exclude: ["node_modules", "dist", "e2e"],
    server: {
      deps: {
        inline: [/@pattern-stack\/frontend-patterns/],
      },
    },
  },
});
