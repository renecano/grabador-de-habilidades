import react from "@vitejs/plugin-react";
import { resolve } from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  root: "web",
  plugins: [react()],
  build: {
    outDir: "../dist", emptyOutDir: true,
    rollupOptions: { input: { app: resolve(import.meta.dirname, "web/index.html"), practica: resolve(import.meta.dirname, "web/practica/index.html") } },
  },
  test: { root: ".", include: ["tests/**/*.test.ts"] },
});
