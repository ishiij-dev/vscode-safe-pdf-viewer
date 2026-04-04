import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  EXTERNAL_LINK_POLICY_SETTING,
  getExternalLinkPolicy,
  isAllowedExternalScheme,
  isDangerousExternalScheme,
  shouldOpenExternalLink,
} from "../../src/security/externalLinkPolicy";

describe("security/externalLinkPolicy", () => {
  it("defaults to confirm policy", () => {
    const configuration = {
      get: <T>(_key: string, defaultValue: T): T => defaultValue,
    } as never;

    assert.equal(getExternalLinkPolicy(configuration), "confirm");
  });

  it("returns configured allow policy", () => {
    const configuration = {
      get: (_key: string, _defaultValue: string): string => "allow",
    } as never;

    assert.equal(getExternalLinkPolicy(configuration), "allow");
  });

  it("returns configured block policy", () => {
    const configuration = {
      get: (_key: string, _defaultValue: string): string => "block",
    } as never;

    assert.equal(getExternalLinkPolicy(configuration), "block");
  });

  it("falls back to confirm for unexpected values", () => {
    let requestedKey = "";
    const configuration = {
      get: (key: string, _defaultValue: string): string => {
        requestedKey = key;
        return "unexpected-value";
      },
    } as never;

    assert.equal(getExternalLinkPolicy(configuration), "confirm");
    assert.equal(requestedKey, EXTERNAL_LINK_POLICY_SETTING);
  });

  it("detects dangerous schemes", () => {
    assert.equal(
      isDangerousExternalScheme({ scheme: "javascript" } as never),
      true,
    );
    assert.equal(isDangerousExternalScheme({ scheme: "data" } as never), true);
    assert.equal(isDangerousExternalScheme({ scheme: "file" } as never), true);
    assert.equal(
      isDangerousExternalScheme({ scheme: "https" } as never),
      false,
    );
  });

  it("allows only explicit safe schemes", () => {
    assert.equal(isAllowedExternalScheme({ scheme: "http" } as never), true);
    assert.equal(isAllowedExternalScheme({ scheme: "https" } as never), true);
    assert.equal(isAllowedExternalScheme({ scheme: "mailto" } as never), true);
    assert.equal(
      isAllowedExternalScheme({ scheme: "command" } as never),
      false,
    );
    assert.equal(isAllowedExternalScheme({ scheme: "vscode" } as never), false);
  });

  it("blocks dangerous schemes regardless of policy", async () => {
    const dangerous = { scheme: "javascript" } as never;

    assert.equal(
      await shouldOpenExternalLink({
        uri: dangerous,
        policy: "allow",
        confirmOpen: async () => "Open",
      }),
      false,
    );
  });

  it("blocks non-allowlisted schemes regardless of policy", async () => {
    const disallowed = { scheme: "command" } as never;

    assert.equal(
      await shouldOpenExternalLink({
        uri: disallowed,
        policy: "allow",
        confirmOpen: async () => "Open",
      }),
      false,
    );
  });

  it("allows non-dangerous allowlisted scheme in allow policy", async () => {
    const safeUri = { scheme: "https" } as never;

    assert.equal(
      await shouldOpenExternalLink({
        uri: safeUri,
        policy: "allow",
        confirmOpen: async () => "Open",
      }),
      true,
    );
  });

  it("blocks non-dangerous allowlisted scheme in block policy", async () => {
    const safeUri = { scheme: "https" } as never;

    assert.equal(
      await shouldOpenExternalLink({
        uri: safeUri,
        policy: "block",
        confirmOpen: async () => "Open",
      }),
      false,
    );
  });

  it("uses confirm callback for confirm policy", async () => {
    const safeUri = { scheme: "https" } as never;

    assert.equal(
      await shouldOpenExternalLink({
        uri: safeUri,
        policy: "confirm",
        confirmOpen: async () => "Open",
      }),
      true,
    );
    assert.equal(
      await shouldOpenExternalLink({
        uri: safeUri,
        policy: "confirm",
        confirmOpen: async () => undefined,
      }),
      false,
    );
  });
});
