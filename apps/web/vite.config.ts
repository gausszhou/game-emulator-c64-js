import { defineConfig } from "vite";

export default defineConfig({
  base: process.env.VITE_BASE_URL || "/",
  server: {
    port: 5329,
  },
  build: {
    outDir: process.env.VITE_BUILD_DIR || "dist",
  },
});
