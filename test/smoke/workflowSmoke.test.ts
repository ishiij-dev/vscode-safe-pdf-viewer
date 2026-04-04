import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";

describe("workflow smoke", () => {
  it("ci workflow has expected quality gates", () => {
    const ciPath = path.join(process.cwd(), ".github", "workflows", "ci.yml");
    const ci = fs.readFileSync(ciPath, "utf8");

    assert.match(ci, /Run Gitleaks/);
    assert.match(ci, /Security audit/);
    assert.match(ci, /Type check/);
    assert.match(ci, /Lint/);
    assert.match(ci, /Unit tests/);
    assert.match(ci, /Smoke tests/);
    assert.match(ci, /Build/);
  });

  it("publish workflow is tag-triggered", () => {
    const publishPath = path.join(
      process.cwd(),
      ".github",
      "workflows",
      "publish.yml",
    );
    const publish = fs.readFileSync(publishPath, "utf8");

    assert.match(publish, /tags:\s*\['v\*'\]/);
    assert.match(publish, /Publish to VS Code Marketplace/);
    assert.match(publish, /Publish to OpenVSX Registry/);
  });
});
