import type * as vscode from "vscode";

export function buildWebviewCsp(
  webview: vscode.Webview,
  nonce: string,
): string {
  return [
    "default-src 'none'",
    `img-src ${webview.cspSource} data:`,
    `style-src ${webview.cspSource} 'unsafe-inline'`,
    `font-src ${webview.cspSource} data:`,
    `script-src 'nonce-${nonce}' ${webview.cspSource}`,
    `connect-src ${webview.cspSource}`,
    `worker-src ${webview.cspSource} blob:`,
  ].join("; ");
}
