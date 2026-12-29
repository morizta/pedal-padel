/** Service worker sebagai satu file dist/sw.js: alamatnya harus tetap, jadi tanpa hash. */
import { defineConfig } from "vite";

export default defineConfig({
  publicDir: false,
  build: {
    emptyOutDir: false,
    rollupOptions: { input: "src/sw.ts", output: { format: "iife", entryFileNames: "sw.js" } },
  },
});
