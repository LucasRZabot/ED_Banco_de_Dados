import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  base: "./",
  plugins: [react(), tailwindcss()],
  build: {
    // three.js alone is ~500 kB minified; it lives in its own long-cache chunk loaded with the canvas.
    chunkSizeWarningLimit: 600,
    rolldownOptions: {
      output: {
        // Post-processing passes, the water Reflector and the GLTF loader stay out of the shared three chunk: they load on demand.
        codeSplitting: {
          groups: [{ name: "three", test: /node_modules[\\/]three[\\/](?!examples[\\/]jsm[\\/](postprocessing|shaders|objects|loaders|libs)[\\/])/, priority: 20 }],
        },
      },
    },
  },
});
