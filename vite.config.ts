import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import packageJson from "./package.json" with { type: "json" };

export default defineConfig({
  // Relative asset paths so the build works from any subpath
  // (GitHub Pages serves it under /SoundThing/).
  base: "./",
  plugins: [react()],
  build: {
    // Vendor chunks cache separately from app code; the playground and
    // MP3 encoder are lazy chunks on top of these.
    rollupOptions: {
      output: {
        manualChunks: (id: string) => {
          if (id.includes("node_modules/react") || id.includes("node_modules/scheduler")) return "react";
          if (id.includes("node_modules/@xyflow")) return "xyflow";
          if (id.includes("node_modules/tone")) return "tone";
          return undefined;
        },
      },
    },
  },
  define: {
    __APP_VERSION__: JSON.stringify(packageJson.version),
  },
});
