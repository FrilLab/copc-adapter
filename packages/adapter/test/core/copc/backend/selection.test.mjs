import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import * as cesiumEntry from "../../../../cesium.ts";
import * as coreEntry from "../../../../core.ts";
import * as rootEntry from "../../../../index.ts";
import * as threeEntry from "../../../../three.ts";
import {
  getCopcBackendName,
  resolveCopcBackend,
} from "../../../../core/copc/backend/selection.ts";
import { rustCopcBackend } from "../../../../core/copc/backend/rustCopcBackend.ts";

const removedSelector = /'copc-js' COPC backend was removed.*'rust'.*custom CopcBackend/u;
const unknownSelector = /Unknown COPC backend selection/u;

test("backend selection resolves the Rust default and injected backends", () => {
  const custom = { open: async () => assert.fail("selection must not open a source") };
  assert.equal(resolveCopcBackend(), rustCopcBackend);
  assert.equal(resolveCopcBackend("rust"), rustCopcBackend);
  assert.equal(resolveCopcBackend(custom), custom);
  assert.throws(() => resolveCopcBackend(null), unknownSelector);
  assert.equal(getCopcBackendName(), "rust");
  assert.equal(getCopcBackendName("rust"), "rust");
  assert.equal(getCopcBackendName(custom), "custom");
});

test("removed and unknown backend selectors fail before source access", async (context) => {
  const originalFetch = globalThis.fetch;
  let fetchCalls = 0;
  globalThis.fetch = async () => {
    fetchCalls += 1;
    throw new Error("an invalid backend selection must not reach the network");
  };
  context.after(() => {
    globalThis.fetch = originalFetch;
  });

  const url = "https://example.test/cloud.copc.laz";
  for (const [backend, message] of [
    ["copc-js", removedSelector],
    ["wasm", unknownSelector],
    [{}, unknownSelector],
  ]) {
    const expected = { name: "TypeError", message };
    await assert.rejects(coreEntry.createCopcContext(url, backend), expected);
    assert.throws(() => new cesiumEntry.CopcCesiumLayer({ url, backend }), expected);
    assert.throws(() => new threeEntry.CopcThreeLayer({ url, backend }), expected);
  }
  assert.equal(fetchCalls, 0);
});

test("public entrypoints no longer export the JavaScript backend", () => {
  for (const [name, entry] of Object.entries({ rootEntry, coreEntry, cesiumEntry, threeEntry })) {
    assert.equal("CopcJsBackend" in entry, false, name);
    assert.equal("copcJsBackend" in entry, false, name);
    assert.equal(typeof entry.RustCopcBackend, "function", name);
  }
});

test("production sources never import copc, laz-perf or test-only modules", () => {
  const packageDirectory = fileURLToPath(new URL("../../../../", import.meta.url));
  const files = [
    ...["index.ts", "core.ts", "cesium.ts", "three.ts"],
    ...["core", "cesium", "three"].flatMap((directory) =>
      readdirSync(path.join(packageDirectory, directory), { recursive: true })
        .filter((entry) => /\.[cm]?[jt]s$/u.test(entry))
        .map((entry) => path.join(directory, entry)),
    ),
  ];
  assert.ok(files.length > 50, "the scan must cover the production tree");
  const specifier = /(?:\bfrom\s*|\bimport\s*\(?\s*|\brequire\s*\(\s*)["']([^"']+)["']/gu;
  for (const file of files) {
    const source = readFileSync(path.join(packageDirectory, file), "utf8");
    for (const [, imported] of source.matchAll(specifier)) {
      assert.doesNotMatch(imported, /^(?:copc|laz-perf)(?:\/|$)/u, file);
      assert.doesNotMatch(imported, /(?:^|\/)test\//u, file);
    }
  }
});
