export type ReaderShortcutAction =
  | { type: "none" }
  | { type: "focusSearch" }
  | { type: "pageDelta"; delta: -1 | 1 }
  | { type: "jumpPage"; target: "first" | "last" }
  | { type: "zoomDelta"; delta: -0.15 | 0.15 };

export interface ReaderShortcutInput {
  key: string;
  code?: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  targetIsEditable: boolean;
}

export function resolveReaderShortcut(
  input: ReaderShortcutInput,
): ReaderShortcutAction {
  const { key, code, ctrlKey, metaKey, altKey, targetIsEditable } = input;
  const modifier = ctrlKey || metaKey;

  if (modifier && key.toLowerCase() === "f") {
    return { type: "focusSearch" };
  }

  if (modifier || altKey || targetIsEditable) {
    return { type: "none" };
  }

  if (key === "ArrowLeft") {
    return { type: "pageDelta", delta: -1 };
  }

  if (key === "ArrowUp") {
    return { type: "pageDelta", delta: -1 };
  }

  if (key === "ArrowRight") {
    return { type: "pageDelta", delta: 1 };
  }

  if (key === "ArrowDown") {
    return { type: "pageDelta", delta: 1 };
  }

  if (key === "Home") {
    return { type: "jumpPage", target: "first" };
  }

  if (key === "End") {
    return { type: "jumpPage", target: "last" };
  }

  if (key === "+" || key === "=" || code === "NumpadAdd") {
    return { type: "zoomDelta", delta: 0.15 };
  }

  if (key === "-" || key === "_" || code === "NumpadSubtract") {
    return { type: "zoomDelta", delta: -0.15 };
  }

  return { type: "none" };
}
