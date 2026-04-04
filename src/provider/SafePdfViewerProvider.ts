import * as vscode from "vscode";
import { renderPdfViewerHtml } from "../webview/renderHtml";

export class SafePdfViewerProvider
  implements vscode.CustomReadonlyEditorProvider
{
  constructor(private readonly context: vscode.ExtensionContext) {}

  async openCustomDocument(uri: vscode.Uri): Promise<vscode.CustomDocument> {
    return {
      uri,
      dispose: () => {},
    };
  }

  async resolveCustomEditor(
    document: vscode.CustomDocument,
    webviewPanel: vscode.WebviewPanel,
  ): Promise<void> {
    const resourceRoot = vscode.Uri.joinPath(document.uri, "..");

    webviewPanel.webview.options = {
      enableScripts: true,
      localResourceRoots: [resourceRoot, this.context.extensionUri],
    };

    webviewPanel.webview.html = renderPdfViewerHtml(
      webviewPanel.webview,
      this.context.extensionUri,
      document.uri,
    );
  }
}
