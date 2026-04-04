import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";

type PackageJson = {
  main: string;
  icon?: string;
  repository?: { type: string; url: string };
  homepage?: string;
  bugs?: { url: string };
  keywords?: string[];
  galleryBanner?: { color: string; theme: string };
  scripts?: Record<string, string>;
  contributes?: {
    customEditors?: Array<{ viewType: string }>;
    commands?: Array<{ command: string }>;
    configuration?: {
      properties?: Record<string, { default?: string; enum?: string[] }>;
    };
  };
};

describe("extension manifest smoke", () => {
  it("has core custom editor contribution", () => {
    const packageJsonPath = path.join(process.cwd(), "package.json");
    const pkg = JSON.parse(
      fs.readFileSync(packageJsonPath, "utf8"),
    ) as PackageJson;

    assert.equal(pkg.main, "./dist/extension.js");
    assert.equal(
      pkg.contributes?.customEditors?.some(
        (editor) => editor.viewType === "safePdfViewer.viewer",
      ),
      true,
    );
    assert.equal(
      pkg.contributes?.commands?.some(
        (command) => command.command === "safePdfViewer.openDefault",
      ),
      true,
    );
  });

  it("has external link policy configuration", () => {
    const packageJsonPath = path.join(process.cwd(), "package.json");
    const pkg = JSON.parse(
      fs.readFileSync(packageJsonPath, "utf8"),
    ) as PackageJson;

    const policySetting =
      pkg.contributes?.configuration?.properties?.[
        "safePdfViewer.security.externalLinkPolicy"
      ];

    assert.deepEqual(policySetting?.enum, ["allow", "confirm", "block"]);
    assert.equal(policySetting?.default, "confirm");
  });

  it("has marketplace metadata", () => {
    const packageJsonPath = path.join(process.cwd(), "package.json");
    const pkg = JSON.parse(
      fs.readFileSync(packageJsonPath, "utf8"),
    ) as PackageJson;

    assert.equal(pkg.icon, "icon.png");
    assert.equal(
      pkg.repository?.url,
      "https://github.com/ishiij-dev/vscode-safe-pdf-viewer",
    );
    assert.equal(
      pkg.homepage,
      "https://github.com/ishiij-dev/vscode-safe-pdf-viewer#readme",
    );
    assert.equal(
      pkg.bugs?.url,
      "https://github.com/ishiij-dev/vscode-safe-pdf-viewer/issues",
    );
    assert.equal(pkg.keywords?.includes("pdf"), true);
    assert.equal(pkg.galleryBanner?.theme, "dark");
  });

  it("has expected quality scripts", () => {
    const packageJsonPath = path.join(process.cwd(), "package.json");
    const pkg = JSON.parse(
      fs.readFileSync(packageJsonPath, "utf8"),
    ) as PackageJson;

    assert.equal(typeof pkg.scripts?.compile, "string");
    assert.equal(typeof pkg.scripts?.["check-types"], "string");
    assert.equal(typeof pkg.scripts?.lint, "string");
    assert.equal(typeof pkg.scripts?.["test:unit"], "string");
    assert.equal(typeof pkg.scripts?.["test:smoke"], "string");
    assert.equal(typeof pkg.scripts?.package, "string");
  });

  it("has required source entry files", () => {
    assert.equal(
      fs.existsSync(path.join(process.cwd(), "src", "extension.ts")),
      true,
    );
    assert.equal(
      fs.existsSync(
        path.join(process.cwd(), "src", "provider", "SafePdfViewerProvider.ts"),
      ),
      true,
    );
    assert.equal(
      fs.existsSync(
        path.join(process.cwd(), "src", "webview", "renderHtml.ts"),
      ),
      true,
    );
    assert.equal(
      fs.existsSync(path.join(process.cwd(), "src", "view", "viewer.ts")),
      true,
    );
  });

  it("has build and workflow entry files", () => {
    assert.equal(fs.existsSync(path.join(process.cwd(), "esbuild.js")), true);
    assert.equal(
      fs.existsSync(path.join(process.cwd(), ".github", "workflows", "ci.yml")),
      true,
    );
    assert.equal(
      fs.existsSync(
        path.join(process.cwd(), ".github", "workflows", "publish.yml"),
      ),
      true,
    );
  });
});
