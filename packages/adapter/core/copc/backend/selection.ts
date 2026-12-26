import type { CopcBackend } from "./types";
import { rustCopcBackend } from "./rustCopcBackend";

/** Built-in COPC decoding backend identifiers. */
export type CopcBackendName =
  /** The default Rust/WASM backend. Errors are surfaced without backend fallback. */
  "rust";

/** Select a built-in backend by name or supply a project-compatible backend. */
export type CopcBackendSelection = CopcBackendName | CopcBackend;

/**
 * Reject unknown and removed backend selectors before any source is opened.
 * Untyped callers may still pass `"copc-js"`, which must not silently become Rust.
 */
export function assertCopcBackendSelection(
  selection: unknown,
): asserts selection is CopcBackendSelection | undefined {
  if (selection === undefined || selection === "rust") return;
  if (selection === "copc-js") {
    throw new TypeError(
      "The 'copc-js' COPC backend was removed. Omit `backend` or pass 'rust' to use Rust/WASM, or inject a custom CopcBackend object.",
    );
  }
  if (
    typeof selection !== "object" ||
    selection === null ||
    typeof (selection as Partial<CopcBackend>).open !== "function"
  ) {
    throw new TypeError(
      "Unknown COPC backend selection. Pass 'rust' or a CopcBackend object with an open() method.",
    );
  }
}

/** Resolve a name or custom backend object to the backend used for a source. */
export function resolveCopcBackend(
  selection?: CopcBackendSelection,
): CopcBackend {
  assertCopcBackendSelection(selection);
  return selection === undefined || selection === "rust"
    ? rustCopcBackend
    : selection;
}

/** Return the diagnostic name for a validated backend selection without opening it. */
export function getCopcBackendName(
  selection?: CopcBackendSelection,
): CopcBackendName | "custom" {
  return selection === undefined || selection === "rust" ? "rust" : "custom";
}
