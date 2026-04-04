import type * as vscode from "vscode";

export function isLocalPdfFile(uri: vscode.Uri | undefined): uri is vscode.Uri {
  return Boolean(
    uri && uri.scheme === "file" && uri.fsPath.toLowerCase().endsWith(".pdf"),
  );
}
