import * as vscode from "vscode";
import {
  EXTERNAL_LINK_POLICY_SETTING,
  getExternalLinkPolicy,
  isAllowedExternalScheme,
  isDangerousExternalScheme,
  shouldOpenExternalLink,
} from "../security/externalLinkPolicy";
import { renderPdfViewerHtml } from "../webview/renderHtml";

interface OpenExternalLinkMessage {
  type: "openExternalLink";
  url: string;
}

function isOpenExternalLinkMessage(
  value: unknown,
): value is OpenExternalLinkMessage {
  if (!value || typeof value !== "object") {
    return false;
  }

  const candidate = value as { type?: unknown; url?: unknown };
  return (
    candidate.type === "openExternalLink" && typeof candidate.url === "string"
  );
}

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

    const messageDisposable = webviewPanel.webview.onDidReceiveMessage(
      async (message: unknown) => {
        if (!isOpenExternalLinkMessage(message)) {
          return;
        }

        let target: vscode.Uri;
        try {
          target = vscode.Uri.parse(message.url, true);
        } catch {
          void vscode.window.showWarningMessage("Invalid external link URL.");
          return;
        }

        if (isDangerousExternalScheme(target)) {
          void vscode.window.showWarningMessage(
            `Blocked dangerous URL scheme: ${target.scheme}`,
          );
          return;
        }

        if (!isAllowedExternalScheme(target)) {
          void vscode.window.showWarningMessage(
            `Blocked unsupported URL scheme: ${target.scheme}`,
          );
          return;
        }

        const policy = getExternalLinkPolicy(
          vscode.workspace.getConfiguration(),
        );
        const allowed = await shouldOpenExternalLink({
          uri: target,
          policy,
          confirmOpen: () =>
            Promise.resolve(
              vscode.window.showWarningMessage(
                "Open this external link from PDF?",
                {
                  modal: true,
                  detail: target.toString(true),
                },
                "Open",
              ),
            ),
        });

        if (!allowed) {
          if (policy === "block") {
            void vscode.window.showWarningMessage(
              `Opening external links is blocked by setting: ${EXTERNAL_LINK_POLICY_SETTING} = block`,
            );
          }
          return;
        }

        await vscode.env.openExternal(target);
      },
    );

    webviewPanel.onDidDispose(() => {
      messageDisposable.dispose();
    });
  }
}
