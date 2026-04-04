import * as vscode from "vscode";
import {
  COMMAND_OPEN_DEFAULT,
  COMMAND_OPEN_EXTERNAL,
  VIEW_TYPE,
} from "./protocol/constants";
import { isLocalPdfFile } from "./protocol/uri";
import { SafePdfViewerProvider } from "./provider/SafePdfViewerProvider";
import {
  EXTERNAL_LINK_POLICY_SETTING,
  getExternalLinkPolicy,
} from "./security/externalLinkPolicy";

const OPEN_ACTION = "Open";

async function shouldOpenCurrentPdfExternally(
  target: vscode.Uri,
): Promise<boolean> {
  const policy = getExternalLinkPolicy(vscode.workspace.getConfiguration());

  if (policy === "allow") {
    return true;
  }

  if (policy === "block") {
    void vscode.window.showWarningMessage(
      `Opening externally is blocked by setting: ${EXTERNAL_LINK_POLICY_SETTING} = block`,
    );
    return false;
  }

  const choice = await vscode.window.showWarningMessage(
    "Open this PDF in an external application?",
    {
      modal: true,
      detail: target.fsPath,
    },
    OPEN_ACTION,
  );

  return choice === OPEN_ACTION;
}

export function activate(context: vscode.ExtensionContext): void {
  context.subscriptions.push(
    vscode.window.registerCustomEditorProvider(
      VIEW_TYPE,
      new SafePdfViewerProvider(context),
      {
        webviewOptions: { retainContextWhenHidden: true },
        supportsMultipleEditorsPerDocument: true,
      },
    ),
  );

  context.subscriptions.push(
    vscode.commands.registerCommand(COMMAND_OPEN_DEFAULT, async () => {
      const target = vscode.window.activeTextEditor?.document.uri;

      if (!isLocalPdfFile(target)) {
        void vscode.window.showWarningMessage("Open a local .pdf file first.");
        return;
      }

      await vscode.commands.executeCommand(
        "vscode.openWith",
        target,
        VIEW_TYPE,
      );
    }),
  );

  context.subscriptions.push(
    vscode.commands.registerCommand(COMMAND_OPEN_EXTERNAL, async () => {
      const target = vscode.window.activeTextEditor?.document.uri;

      if (!isLocalPdfFile(target)) {
        void vscode.window.showWarningMessage("Open a local .pdf file first.");
        return;
      }

      if (!(await shouldOpenCurrentPdfExternally(target))) {
        return;
      }

      await vscode.env.openExternal(target);
    }),
  );
}

export function deactivate(): void {}
