import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildWebviewCsp } from "../../src/security/csp";
import { escapeHtml } from "../../src/security/escapeHtml";
import { createNonce } from "../../src/security/nonce";

describe("security/escapeHtml", () => {
  it("escapes dangerous characters", () => {
    assert.equal(
      escapeHtml("<script>alert('x') & \"y\"</script>"),
      "&lt;script&gt;alert(&#39;x&#39;) &amp; &quot;y&quot;&lt;/script&gt;",
    );
  });
});

describe("security/nonce", () => {
  it("creates nonce with default length", () => {
    const nonce = createNonce();
    assert.equal(nonce.length, 32);
    assert.match(nonce, /^[A-Za-z0-9]+$/);
  });

  it("supports custom nonce length", () => {
    const nonce = createNonce(16);
    assert.equal(nonce.length, 16);
  });
});

describe("security/csp", () => {
  it("builds CSP using webview cspSource and nonce", () => {
    const csp = buildWebviewCsp(
      { cspSource: "vscode-webview://test" } as { cspSource: string } as never,
      "nonce123",
    );

    assert.match(csp, /default-src 'none'/);
    assert.match(csp, /script-src 'nonce-nonce123'/);
    assert.match(csp, /worker-src vscode-webview:\/\/test blob:/);
  });
});
