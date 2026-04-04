import * as vscode from "vscode";
import {
  COMMAND_OPEN_DEFAULT,
  COMMAND_OPEN_EXTERNAL,
  VIEW_TYPE,
} from "./protocol/constants";
import { isLocalPdfFile } from "./protocol/uri";
import { SafePdfViewerProvider } from "./provider/SafePdfViewerProvider";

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

      await vscode.env.openExternal(target);
    }),
  );
}

export function deactivate(): void {}
