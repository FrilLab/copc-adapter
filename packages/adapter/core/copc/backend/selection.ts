import type { CopcBackend } from "./types";
import { copcJsBackend } from "./copcJsBackend";
import { rustCopcBackend } from "./rustCopcBackend";

const DEFAULT_BACKEND = "rust";

/** Built-in COPC decoding backend identifiers. */
export type CopcBackendName =
  /** The JavaScript COPC backend, available by explicit selection. */
  | "copc-js"
  /** The default Rust/WASM backend. Errors are surfaced without backend fallback. */
  | "rust";

/** Select a built-in backend by name or supply a project-compatible backend. */
export type CopcBackendSelection = CopcBackendName | CopcBackend;

/** Resolve a name or custom backend object to the backend used for a source. */
export function resolveCopcBackend(
  selection: CopcBackendSelection = DEFAULT_BACKEND,
): CopcBackend {
  if (selection === "copc-js") {
    return copcJsBackend;
  }

  if (selection === "rust") {
    return rustCopcBackend;
  }

  return selection;
}

/** Return the diagnostic name for a backend selection without opening it. */
export function getCopcBackendName(
  selection: CopcBackendSelection = DEFAULT_BACKEND,
): CopcBackendName | "custom" {
  return selection === "rust" || selection === "copc-js" ? selection : "custom";
}
