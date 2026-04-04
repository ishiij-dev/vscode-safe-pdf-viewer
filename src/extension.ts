import * as vscode from 'vscode';

const VIEW_TYPE = 'safePdfViewer.viewer';

export function activate(context: vscode.ExtensionContext): void {
  context.subscriptions.push(
    vscode.window.registerCustomEditorProvider(
      VIEW_TYPE,
      new SafePdfViewerProvider(context),
      {
        webviewOptions: { retainContextWhenHidden: true },
        supportsMultipleEditorsPerDocument: true
      }
    )
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('safePdfViewer.openDefault', async () => {
      const editor = vscode.window.activeTextEditor;
      const target = editor?.document.uri;

      if (!target || target.scheme !== 'file' || !target.fsPath.toLowerCase().endsWith('.pdf')) {
        void vscode.window.showWarningMessage('Open a local .pdf file first.');
        return;
      }

      await vscode.commands.executeCommand('vscode.openWith', target, VIEW_TYPE);
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('safePdfViewer.openExternal', async () => {
      const editor = vscode.window.activeTextEditor;
      const target = editor?.document.uri;

      if (!target || target.scheme !== 'file' || !target.fsPath.toLowerCase().endsWith('.pdf')) {
        void vscode.window.showWarningMessage('Open a local .pdf file first.');
        return;
      }

      await vscode.env.openExternal(target);
    })
  );
}

class SafePdfViewerProvider implements vscode.CustomReadonlyEditorProvider {
  constructor(private readonly context: vscode.ExtensionContext) {}

  async openCustomDocument(uri: vscode.Uri): Promise<vscode.CustomDocument> {
    return {
      uri,
      dispose: () => {}
    };
  }

  async resolveCustomEditor(
    document: vscode.CustomDocument,
    webviewPanel: vscode.WebviewPanel
  ): Promise<void> {
    const resourceRoot = vscode.Uri.joinPath(document.uri, '..');

    webviewPanel.webview.options = {
      enableScripts: true,
      localResourceRoots: [resourceRoot, this.context.extensionUri]
    };

    webviewPanel.webview.html = this.renderHtml(webviewPanel.webview, document.uri);
  }

  private renderHtml(webview: vscode.Webview, pdfUri: vscode.Uri): string {
    const nonce = createNonce();
    const pdfSrc = webview.asWebviewUri(pdfUri);
    const pdfJs = webview.asWebviewUri(
      vscode.Uri.joinPath(this.context.extensionUri, 'node_modules', 'pdfjs-dist', 'legacy', 'build', 'pdf.mjs')
    );
    const workerJs = webview.asWebviewUri(
      vscode.Uri.joinPath(this.context.extensionUri, 'node_modules', 'pdfjs-dist', 'legacy', 'build', 'pdf.worker.mjs')
    );

    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src ${webview.cspSource} data:; style-src ${webview.cspSource} 'unsafe-inline'; font-src ${webview.cspSource} data:; script-src 'nonce-${nonce}'; connect-src ${webview.cspSource}; worker-src ${webview.cspSource} blob:;" />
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
      grid-template-rows: auto 1fr;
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

    .viewer {
      overflow: auto;
      display: grid;
      place-items: start center;
      background: #1e1e1e;
      padding: 14px;
    }

    canvas {
      box-shadow: 0 0 0 1px #444, 0 10px 30px rgba(0, 0, 0, 0.35);
      background: #fff;
      max-width: 100%;
      height: auto;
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
      <div class="spacer"></div>
      <div class="meta" title="${escapeHtml(pdfUri.fsPath)}">${escapeHtml(pdfUri.fsPath)}</div>
    </div>
    <div class="viewer">
      <canvas id="pdfCanvas"></canvas>
    </div>
    <div id="status" class="status">Loading PDF...</div>
  </div>

  <script nonce="${nonce}" type="module">
    import * as pdfjsLib from '${pdfJs}';

    const pdfUrl = '${pdfSrc}';
    const workerUrl = '${workerJs}';

    pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl;

    const canvas = document.getElementById('pdfCanvas');
    const context = canvas.getContext('2d', { alpha: false });
    const pageEl = document.getElementById('page');
    const statusEl = document.getElementById('status');
    const prevBtn = document.getElementById('prev');
    const nextBtn = document.getElementById('next');
    const zoomInBtn = document.getElementById('zoomIn');
    const zoomOutBtn = document.getElementById('zoomOut');

    let pdfDoc = null;
    let pageNum = 1;
    let scale = 1.1;
    let rendering = false;
    let pendingPage = null;

    const setStatus = (message) => {
      statusEl.textContent = message;
    };

    const updateControls = () => {
      const total = pdfDoc ? pdfDoc.numPages : 1;
      pageEl.textContent = 'Page ' + pageNum + ' / ' + total;
      prevBtn.disabled = pageNum <= 1 || rendering;
      nextBtn.disabled = pageNum >= total || rendering;
      zoomInBtn.disabled = rendering;
      zoomOutBtn.disabled = rendering;
    };

    const renderPage = async (num) => {
      if (!pdfDoc || !context) {
        return;
      }

      rendering = true;
      updateControls();
      setStatus('Rendering page ' + num + '...');

      const page = await pdfDoc.getPage(num);
      const viewport = page.getViewport({ scale });
      canvas.width = Math.floor(viewport.width);
      canvas.height = Math.floor(viewport.height);

      await page.render({
        canvasContext: context,
        viewport
      }).promise;

      rendering = false;
      updateControls();
      setStatus('Ready');

      if (pendingPage !== null) {
        const next = pendingPage;
        pendingPage = null;
        await queueRenderPage(next);
      }
    };

    const queueRenderPage = async (num) => {
      if (rendering) {
        pendingPage = num;
        return;
      }
      pageNum = num;
      updateControls();
      await renderPage(num);
    };

    prevBtn.addEventListener('click', async () => {
      if (pageNum <= 1) return;
      await queueRenderPage(pageNum - 1);
    });

    nextBtn.addEventListener('click', async () => {
      if (!pdfDoc || pageNum >= pdfDoc.numPages) return;
      await queueRenderPage(pageNum + 1);
    });

    zoomInBtn.addEventListener('click', async () => {
      scale = Math.min(3.0, scale + 0.15);
      await queueRenderPage(pageNum);
    });

    zoomOutBtn.addEventListener('click', async () => {
      scale = Math.max(0.5, scale - 0.15);
      await queueRenderPage(pageNum);
    });

    try {
      const loadingTask = pdfjsLib.getDocument({
        url: pdfUrl,
        isEvalSupported: false,
        enableXfa: false,
        stopAtErrors: true
      });

      pdfDoc = await loadingTask.promise;
      pageNum = 1;
      updateControls();
      await renderPage(pageNum);
    } catch (error) {
      console.error(error);
      setStatus('Failed to load PDF. Open externally if needed.');
    }
  </script>
</body>
</html>`;
  }
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function createNonce(): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  let result = '';
  for (let i = 0; i < 32; i += 1) {
    result += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return result;
}

export function deactivate(): void {}
