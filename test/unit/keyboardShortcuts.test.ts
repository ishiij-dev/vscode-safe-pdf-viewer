import assert from "node:assert/strict";
import test from "node:test";
import { resolveReaderShortcut } from "../../src/view/keyboardShortcuts";

const baseInput = {
  key: "",
  code: "",
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  targetIsEditable: false,
};

test("returns focusSearch for Ctrl/Cmd+F", () => {
  assert.deepEqual(
    resolveReaderShortcut({ ...baseInput, key: "f", ctrlKey: true }),
    { type: "focusSearch" },
  );
  assert.deepEqual(
    resolveReaderShortcut({ ...baseInput, key: "F", metaKey: true }),
    { type: "focusSearch" },
  );
});

test("ignores shortcuts with modifier keys (except focus)", () => {
  assert.deepEqual(
    resolveReaderShortcut({ ...baseInput, key: "ArrowRight", ctrlKey: true }),
    { type: "none" },
  );
  assert.deepEqual(
    resolveReaderShortcut({ ...baseInput, key: "Home", altKey: true }),
    { type: "none" },
  );
});

test("ignores shortcuts while editing", () => {
  assert.deepEqual(
    resolveReaderShortcut({
      ...baseInput,
      key: "ArrowLeft",
      targetIsEditable: true,
    }),
    { type: "none" },
  );
});

test("maps page navigation keys", () => {
  assert.deepEqual(resolveReaderShortcut({ ...baseInput, key: "ArrowLeft" }), {
    type: "pageDelta",
    delta: -1,
  });
  assert.deepEqual(resolveReaderShortcut({ ...baseInput, key: "ArrowUp" }), {
    type: "pageDelta",
    delta: -1,
  });
  assert.deepEqual(resolveReaderShortcut({ ...baseInput, key: "ArrowRight" }), {
    type: "pageDelta",
    delta: 1,
  });
  assert.deepEqual(resolveReaderShortcut({ ...baseInput, key: "ArrowDown" }), {
    type: "pageDelta",
    delta: 1,
  });
  assert.deepEqual(resolveReaderShortcut({ ...baseInput, key: "Home" }), {
    type: "jumpPage",
    target: "first",
  });
  assert.deepEqual(resolveReaderShortcut({ ...baseInput, key: "End" }), {
    type: "jumpPage",
    target: "last",
  });
});

test("maps zoom keys including shifted and numpad variants", () => {
  assert.deepEqual(resolveReaderShortcut({ ...baseInput, key: "=" }), {
    type: "zoomDelta",
    delta: 0.15,
  });
  assert.deepEqual(resolveReaderShortcut({ ...baseInput, key: "+" }), {
    type: "zoomDelta",
    delta: 0.15,
  });
  assert.deepEqual(
    resolveReaderShortcut({ ...baseInput, key: "", code: "NumpadAdd" }),
    {
      type: "zoomDelta",
      delta: 0.15,
    },
  );
  assert.deepEqual(resolveReaderShortcut({ ...baseInput, key: "-" }), {
    type: "zoomDelta",
    delta: -0.15,
  });
  assert.deepEqual(resolveReaderShortcut({ ...baseInput, key: "_" }), {
    type: "zoomDelta",
    delta: -0.15,
  });
  assert.deepEqual(
    resolveReaderShortcut({ ...baseInput, key: "", code: "NumpadSubtract" }),
    {
      type: "zoomDelta",
      delta: -0.15,
    },
  );
});

test("returns none for unrelated keys", () => {
  assert.deepEqual(resolveReaderShortcut({ ...baseInput, key: "a" }), {
    type: "none",
  });
});
