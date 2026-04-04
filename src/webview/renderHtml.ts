import * as vscode from "vscode";
import { buildWebviewCsp } from "../security/csp";
import { escapeHtml } from "../security/escapeHtml";
import { createNonce } from "../security/nonce";

export function renderPdfViewerHtml(
  webview: vscode.Webview,
  extensionUri: vscode.Uri,
  pdfUri: vscode.Uri,
): string {
  const nonce = createNonce();
  const csp = buildWebviewCsp(webview, nonce);

  const pdfSrc = webview.asWebviewUri(pdfUri).toString();
  const pdfJs = webview
    .asWebviewUri(
      vscode.Uri.joinPath(extensionUri, "media", "vendor", "pdfjs", "pdf.mjs"),
    )
    .toString();
  const workerJs = webview
    .asWebviewUri(
      vscode.Uri.joinPath(
        extensionUri,
        "media",
        "vendor",
        "pdfjs",
        "pdf.worker.mjs",
      ),
    )
    .toString();
  const viewerJs = webview
    .asWebviewUri(vscode.Uri.joinPath(extensionUri, "media", "viewer.js"))
    .toString();

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta http-equiv="Content-Security-Policy" content="${csp}" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Safe PDF Viewer</title>
  <style>
    :root {
      color-scheme: dark;
    }

    html,
    body {
      margin: 0;
      width: 100%;
      height: 100%;
      overflow: hidden;
      background: #1e1e1e;
      color: #d4d4d4;
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
    }

    .layout {
      display: grid;
      grid-template-rows: auto 1fr auto;
      width: 100%;
      height: 100%;
    }

    .toolbar {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 8px 12px;
      border-bottom: 1px solid #3a3a3a;
      background: #252526;
    }

    button {
      border: 1px solid #4a4a4a;
      background: #313131;
      color: #d4d4d4;
      border-radius: 6px;
      padding: 4px 10px;
      cursor: pointer;
    }

    button:disabled {
      opacity: 0.45;
      cursor: default;
    }

    .search-input {
      width: 180px;
      border: 1px solid #4a4a4a;
      background: #1f1f20;
      color: #d4d4d4;
      border-radius: 6px;
      padding: 4px 8px;
    }

    .search-count {
      font-size: 12px;
      color: #bdbdbd;
      min-width: 64px;
      text-align: right;
    }

    .spacer {
      flex: 1;
    }

    .meta {
      color: #9cdcfe;
      font-size: 12px;
      max-width: 44vw;
      text-overflow: ellipsis;
      overflow: hidden;
      white-space: nowrap;
    }

    .content {
      display: grid;
      grid-template-columns: 168px 1fr;
      min-height: 0;
    }

    .thumbs {
      overflow: auto;
      border-right: 1px solid #3a3a3a;
      background: #202021;
      padding: 10px 8px;
    }

    .thumb-list {
      display: grid;
      gap: 8px;
    }

    .thumb-item {
      border: 1px solid #3a3a3a;
      background: #2a2a2b;
      border-radius: 8px;
      padding: 6px;
      color: #d4d4d4;
      text-align: left;
      cursor: pointer;
    }

    .thumb-item.active {
      border-color: #4fc1ff;
      box-shadow: 0 0 0 1px rgba(79, 193, 255, 0.4) inset;
    }

    .thumb-item canvas {
      width: 100%;
      height: auto;
      display: block;
      background: #fff;
      border-radius: 4px;
    }

    .thumb-label {
      margin-top: 6px;
      font-size: 11px;
      color: #bdbdbd;
    }

    @media (max-width: 960px) {
      .content {
        grid-template-columns: 128px 1fr;
      }

      .thumbs {
        padding: 8px 6px;
      }
    }

    @media (max-width: 760px) {
      .content {
        grid-template-columns: 92px 1fr;
      }

      .thumb-item {
        padding: 4px;
      }

      .thumb-label {
        display: none;
      }

      .viewer {
        padding: 8px;
      }

      .search-count {
        display: none;
      }
    }

    .viewer {
      overflow: auto;
      display: grid;
      place-items: start center;
      background: #1e1e1e;
      padding: 14px;
      overscroll-behavior: contain;
    }

    .page-stage {
      position: relative;
      box-shadow: 0 0 0 1px #444, 0 10px 30px rgba(0, 0, 0, 0.35);
      background: #fff;
    }

    canvas {
      display: block;
      background: #fff;
    }

    .link-layer {
      position: absolute;
      inset: 0;
    }

    .search-layer {
      position: absolute;
      inset: 0;
      pointer-events: none;
    }

    .search-hit {
      position: absolute;
      background: rgba(255, 210, 80, 0.35);
      box-shadow: 0 0 0 1px rgba(255, 210, 80, 0.5) inset;
      border-radius: 2px;
    }

    .search-hit.active {
      background: rgba(255, 130, 60, 0.38);
      box-shadow: 0 0 0 1px rgba(255, 130, 60, 0.9) inset;
    }

    .link-hit {
      position: absolute;
      display: block;
      cursor: pointer;
      text-decoration: none;
      background: transparent;
    }

    .link-hit:hover {
      outline: 1px dashed rgba(86, 156, 214, 0.8);
      outline-offset: -1px;
    }

    .status {
      padding: 8px 12px;
      border-top: 1px solid #3a3a3a;
      color: #cccccc;
      font-size: 12px;
      background: #252526;
    }
  </style>
</head>
<body>
  <div class="layout">
    <div class="toolbar">
      <button id="prev">Prev</button>
      <span id="page">Page 1 / 1</span>
      <button id="next">Next</button>
      <button id="zoomOut">-</button>
      <button id="zoomIn">+</button>
      <input id="searchInput" class="search-input" type="search" placeholder="Search text..." />
      <button id="searchPrev">↑</button>
      <button id="searchNext">↓</button>
      <span id="searchCount" class="search-count">0 results</span>
      <div class="spacer"></div>
      <div class="meta" title="${escapeHtml(pdfUri.fsPath)}">${escapeHtml(pdfUri.fsPath)}</div>
    </div>
    <div class="content">
      <aside id="thumbsPane" class="thumbs" aria-label="Page thumbnails">
        <div id="thumbList" class="thumb-list"></div>
      </aside>
      <div id="viewerPane" class="viewer">
        <div id="pageStage" class="page-stage">
          <canvas id="pdfCanvas"></canvas>
          <div id="searchLayer" class="search-layer"></div>
          <div id="linkLayer" class="link-layer"></div>
        </div>
      </div>
    </div>
    <div id="status" class="status">Loading PDF...</div>
  </div>

  <script nonce="${nonce}">
    window.safePdfViewerConfig = {
      pdfJsUrl: "${pdfJs}",
      workerUrl: "${workerJs}",
      pdfUrl: "${pdfSrc}"
    };
  </script>
  <script nonce="${nonce}" src="${viewerJs}"></script>
</body>
</html>`;
}
