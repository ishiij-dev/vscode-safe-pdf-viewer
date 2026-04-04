import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  getExternalLinkPolicy,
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

  it("allows non-dangerous scheme in allow policy", async () => {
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

  it("blocks non-dangerous scheme in block policy", async () => {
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
