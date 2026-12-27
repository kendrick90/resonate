import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import { handler } from "./src/record/server.ts";

// These two headers let the models use several CPU cores when there is no WebGPU.
const headers = { "Cross-Origin-Opener-Policy": "same-origin", "Cross-Origin-Embedder-Policy": "require-corp" };

export default defineConfig({
  base: "./",
  // legacy/ holds the earlier project; it is not part of this app. Saving a recording must not reload the page.
  server: { headers, port: 5180, watch: { ignored: ["**/legacy/**", "**/recordings/**"] } },
  preview: { headers, port: 5180 },
  build: { rollupOptions: { input: ["index.html", "space.html", "shapes.html", "maths.html"] } },
  worker: { format: "es" },
  // record.html only exists here, on the dev server, because it saves into this folder.
  plugins: [{
    name: "recordings",
    apply: "serve",
    configureServer(server) { server.middlewares.use("/recordings", handler(fileURLToPath(new URL("./recordings", import.meta.url)))); },
  }],
  optimizeDeps: { entries: ["index.html", "space.html", "shapes.html", "maths.html", "record.html"], exclude: ["onnxruntime-web"] },
});
