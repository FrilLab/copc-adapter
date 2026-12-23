import test from "node:test";
import assert from "node:assert/strict";

import { getCopcWasmModule } from "../../../../core/wasm/copcWasm.ts";

test("Rust decode worker accepts only a compiled WASM module", async () => {
  const wasm = await getCopcWasmModule();
  const messages = [];
  const scope = { postMessage: (message) => messages.push(message) };
  globalThis.self = scope;
  try {
    await import("../../../../core/copc/rustCopcDecodeWorker.ts");
    const init = {
      type: "init",
      metadata: new ArrayBuffer(0),
      maxRangeBytes: 1024,
      heightOffsetMeters: 0,
    };

    // The smallest valid WASM binary: magic number and version only.
    const bytes = new Uint8Array([0, 0x61, 0x73, 0x6d, 1, 0, 0, 0]).buffer;
    await scope.onmessage({ data: { ...init, wasm: bytes } });
    assert.equal(messages[0].type, "error");
    assert.match(messages[0].error.message, /compiled WebAssembly module/u);

    await scope.onmessage({ data: { ...init, wasm: structuredClone(wasm) } });
    assert.deepEqual(messages[1], { type: "ready" });
  } finally {
    delete globalThis.self;
  }
});
