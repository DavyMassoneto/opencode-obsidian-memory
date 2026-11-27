import { defineConfig } from "vite"

export default defineConfig({
  build: {
    outDir: "dist",
    emptyOutDir: true,
    lib: {
      entry: "src/gui/gui.ts",
      formats: ["cjs"],
      fileName: "gui-experimental",
    },
    rollupOptions: {
      external: [
        "@opencode/client",
        "@opencode/client/effect",
        "@opencode/plugin/gui",
        "@opencode/plugin/gui/main",
        "@opencode/plugin/rpc",
        "@opencode/schema/rpc",
        "effect",
        "solid-js",
        "solid-js/store",
        "solid-js/web",
        "electron",
      ],
    },
  },
})
