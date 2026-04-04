const esbuild = require("esbuild");
const fs = require("node:fs");
const path = require("node:path");

const production = process.argv.includes("--production");
const watch = process.argv.includes("--watch");

/** @type {import("esbuild").Plugin} */
const esbuildProblemMatcherPlugin = {
  name: "esbuild-problem-matcher",
  setup(build) {
    build.onStart(() => {
      console.log("[watch] build started");
    });
    build.onEnd((result) => {
      for (const { text, location } of result.errors) {
        console.error(`✘ [ERROR] ${text}`);
        if (location) {
          console.error(
            `    ${location.file}:${location.line}:${location.column}:`,
          );
        }
      }
      console.log("[watch] build finished");
    });
  },
};

/** @type {import("esbuild").Plugin} */
const copyPdfJsAssetsPlugin = {
  name: "copy-pdfjs-assets",
  setup(build) {
    build.onEnd(() => {
      const srcDir = path.resolve(
        __dirname,
        "node_modules",
        "pdfjs-dist",
        "legacy",
        "build",
      );
      const destDir = path.resolve(__dirname, "media", "vendor", "pdfjs");

      fs.mkdirSync(destDir, { recursive: true });
      fs.copyFileSync(
        path.join(srcDir, "pdf.mjs"),
        path.join(destDir, "pdf.mjs"),
      );
      fs.copyFileSync(
        path.join(srcDir, "pdf.worker.mjs"),
        path.join(destDir, "pdf.worker.mjs"),
      );
    });
  },
};

async function main() {
  const extCtx = await esbuild.context({
    entryPoints: ["src/extension.ts"],
    bundle: true,
    format: "cjs",
    minify: production,
    sourcemap: !production,
    sourcesContent: false,
    platform: "node",
    outfile: "dist/extension.js",
    external: ["vscode"],
    logLevel: "silent",
    plugins: [esbuildProblemMatcherPlugin],
  });

  const viewCtx = await esbuild.context({
    entryPoints: ["src/view/viewer.ts"],
    bundle: true,
    format: "iife",
    minify: production,
    sourcemap: !production,
    sourcesContent: false,
    platform: "browser",
    outfile: "media/viewer.js",
    logLevel: "silent",
    plugins: [esbuildProblemMatcherPlugin, copyPdfJsAssetsPlugin],
  });

  if (watch) {
    await Promise.all([extCtx.watch(), viewCtx.watch()]);
    return;
  }

  await Promise.all([extCtx.rebuild(), viewCtx.rebuild()]);
  await Promise.all([extCtx.dispose(), viewCtx.dispose()]);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
