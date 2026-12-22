import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react()],
  base: "./", // funziona anche in una sottocartella (GitHub Pages)
  build: {
    assetsInlineLimit: (path) => path.endsWith(".woff2"), // i font viaggiano dentro il CSS
    chunkSizeWarningLimit: 900,
  },
  test: { include: ["tests/**/*.test.ts"] },
});
