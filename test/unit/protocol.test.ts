import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  COMMAND_OPEN_DEFAULT,
  COMMAND_OPEN_EXTERNAL,
  VIEW_TYPE,
} from "../../src/protocol/constants";
import { isLocalPdfFile } from "../../src/protocol/uri";

describe("protocol/constants", () => {
  it("has stable command and viewType IDs", () => {
    assert.equal(VIEW_TYPE, "safePdfViewer.viewer");
    assert.equal(COMMAND_OPEN_DEFAULT, "safePdfViewer.openDefault");
    assert.equal(COMMAND_OPEN_EXTERNAL, "safePdfViewer.openExternal");
  });
});

describe("protocol/uri", () => {
  it("accepts local pdf file URIs", () => {
    const uri = { scheme: "file", fsPath: "/tmp/test.pdf" } as {
      scheme: string;
      fsPath: string;
    };
    assert.equal(isLocalPdfFile(uri as never), true);
  });

  it("rejects non-file scheme", () => {
    const uri = { scheme: "vscode-remote", fsPath: "/tmp/test.pdf" } as {
      scheme: string;
      fsPath: string;
    };
    assert.equal(isLocalPdfFile(uri as never), false);
  });

  it("rejects non-pdf extension", () => {
    const uri = { scheme: "file", fsPath: "/tmp/test.md" } as {
      scheme: string;
      fsPath: string;
    };
    assert.equal(isLocalPdfFile(uri as never), false);
  });

  it("is case-insensitive for extension", () => {
    const uri = { scheme: "file", fsPath: "/tmp/test.PDF" } as {
      scheme: string;
      fsPath: string;
    };
    assert.equal(isLocalPdfFile(uri as never), true);
  });
});
