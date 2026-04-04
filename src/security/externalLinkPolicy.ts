import type * as vscode from "vscode";

export type ExternalLinkPolicy = "allow" | "confirm" | "block";

export const EXTERNAL_LINK_POLICY_SETTING =
  "safePdfViewer.security.externalLinkPolicy";

const DANGEROUS_SCHEMES = new Set(["javascript", "data", "file"]);
const ALLOWED_SCHEMES = new Set(["http", "https", "mailto"]);
const VALID_POLICIES = new Set<ExternalLinkPolicy>([
  "allow",
  "confirm",
  "block",
]);

export function isDangerousExternalScheme(uri: vscode.Uri): boolean {
  return DANGEROUS_SCHEMES.has(uri.scheme.toLowerCase());
}

export function isAllowedExternalScheme(uri: vscode.Uri): boolean {
  return ALLOWED_SCHEMES.has(uri.scheme.toLowerCase());
}

export function getExternalLinkPolicy(
  configuration: vscode.WorkspaceConfiguration,
): ExternalLinkPolicy {
  const rawValue = configuration.get<string>(
    EXTERNAL_LINK_POLICY_SETTING,
    "confirm",
  );

  if (VALID_POLICIES.has(rawValue as ExternalLinkPolicy)) {
    return rawValue as ExternalLinkPolicy;
  }

  return "confirm";
}

export async function shouldOpenExternalLink(options: {
  uri: vscode.Uri;
  policy: ExternalLinkPolicy;
  confirmOpen: () => Promise<string | undefined>;
}): Promise<boolean> {
  if (isDangerousExternalScheme(options.uri)) {
    return false;
  }

  if (!isAllowedExternalScheme(options.uri)) {
    return false;
  }

  if (options.policy === "allow") {
    return true;
  }

  if (options.policy === "block") {
    return false;
  }

  const result = await options.confirmOpen();
  return result === "Open";
}
