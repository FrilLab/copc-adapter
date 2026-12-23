import type { CopcWasmExports } from "./copcWasm";
import { instantiateCopcWasm } from "./copcWasmImports";

let wasmPromise: Promise<CopcWasmExports> | undefined;

/** Instantiate the worker-local copy of the owning thread's Rust/WASM module. */
export async function loadCopcWasmWorker(
  module: WebAssembly.Module,
): Promise<CopcWasmExports> {
  if (!wasmPromise) {
    wasmPromise = (async () => {
      return instantiateCopcWasm(module);
    })();
  }
  return wasmPromise;
}
