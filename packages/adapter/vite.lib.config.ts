import { defineConfig } from "vite";

export default defineConfig({
  // Keep asset URLs relative to the package entry when it is imported by a
  // separate Vite application.
  base: "./",
  // The application public directory may contain a downloaded sample. It is
  // never part of the reusable library package.
  publicDir: false,
  build: {
    // Keep decoder binaries as package assets so a packed consumer exercises
    // the same URL resolution path as a published installation.
    assetsInlineLimit: 0,
    lib: {
      entry: {
        index: "index.ts",
        core: "core.ts",
        cesium: "cesium.ts",
        three: "three.ts",
      },
      formats: ["es"],
      fileName: (_format, entryName) => `${entryName}.js`,
    },
    rollupOptions: {
      external: ["cesium", "three", /^node:/u],
    },
  },
});
