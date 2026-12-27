import react from "@vitejs/plugin-react";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

const packageJson = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8")) as {
  version: string;
};

const gitSha = (process.env.APP_GIT_SHA ?? "dev").slice(0, 7);

export default defineConfig({
  plugins: [react(), {
    name: "early-home-search",
    transformIndexHtml(_html, { bundle }) {
      // Keep this module independent so it can run while React is downloading.
      const search = bundle && Object.values(bundle).find(file =>
        file.type === "chunk" && file.isEntry && file.name === "search");
      if (bundle && !search) throw new Error("Missing public search entry");
      return [{
        tag: "script", injectTo: "head-prepend",
        attrs: { type: "module", crossorigin: true, src: search ? "/" + search.fileName : "/search.ts" }
      }];
    }
  }],
  root: "src/client",
  publicDir: "../../public",
  define: {
    __APP_GIT_SHA__: JSON.stringify(gitSha)
  },
  build: {
    rollupOptions: {
      input: {
        index: fileURLToPath(new URL("./src/client/index.html", import.meta.url)),
        search: fileURLToPath(new URL("./src/client/search.ts", import.meta.url))
      }
    },
    outDir: "../../dist/client",
    emptyOutDir: true
  },
  server: {
    port: 5173,
    proxy: {
      "/api": {
        target: "http://127.0.0.1:4173",
        changeOrigin: true,
        ws: true
      }
    }
  }
});
