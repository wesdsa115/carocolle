import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  // Relative asset paths so the build works from a GitHub Pages subpath
  // (e.g. https://<user>.github.io/carocolle/) as well as from the domain root.
  base: "./",
  plugins: [react()],
  server: {
    port: 5173,
  },
  preview: {
    port: 4173,
  },
});
