import { copyFile, readdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const appDirectory = path.resolve(scriptDirectory, "..");
const distDirectory = path.resolve(appDirectory, "dist");
const assetModule = "copcAdapterWasmAsset.js";

const distEntries = await readdir(distDirectory);
const assetEntries = await readdir(path.resolve(distDirectory, "assets"));
const generatedAssetModules = distEntries.filter((entry) =>
  /^copc_adapter_wasm-[\w-]+\.js$/u.test(entry),
);
if (generatedAssetModules.length !== 1) {
  throw new Error(
    `Expected one generated COPC WASM URL module, found ${generatedAssetModules.length}`,
  );
}

const generatedAssetModule = generatedAssetModules[0];
const generatedWasmAssets = assetEntries.filter((entry) =>
  /^copc_adapter_wasm-[\w-]+\.wasm$/u.test(entry),
);
if (generatedWasmAssets.length !== 1) {
  throw new Error(
    `Expected one generated COPC WASM asset, found ${generatedWasmAssets.length}`,
  );
}
const generatedWorkerModules = assetEntries.filter(
  (entry) => entry.startsWith("rustCopcDecodeWorker-") && entry.endsWith(".js"),
);
if (generatedWorkerModules.length !== 1) {
  throw new Error(
    `Expected one generated Rust decode worker, found ${generatedWorkerModules.length}`,
  );
}
const generatedWorkerModule = generatedWorkerModules[0];
const workerPath = path.resolve(distDirectory, "assets", generatedWorkerModule);
const workerSource = await readFile(workerPath, "utf8");
const workerDataUrl = `data:text/javascript;base64,${Buffer.from(workerSource).toString("base64")}`;
const generatedFactoryModules = distEntries.filter((entry) =>
  /^rustCopcWorkerFactory-[\w-]+\.js$/u.test(entry),
);
if (generatedFactoryModules.length !== 1) {
  throw new Error(
    `Expected one generated Rust worker factory, found ${generatedFactoryModules.length}`,
  );
}
const generatedFactoryModule = generatedFactoryModules[0];
const factoryPath = path.resolve(distDirectory, generatedFactoryModule);
let factorySource = await readFile(factoryPath, "utf8");
const javascriptEntries = (await readdir(distDirectory)).filter((entry) =>
  entry.endsWith(".js"),
);
const javascriptSources = new Map(
  await Promise.all(
    javascriptEntries.map(async (entry) => [
      entry,
      await readFile(path.resolve(distDirectory, entry), "utf8"),
    ]),
  ),
);
const generatedImport = `./${generatedAssetModule}`;
if (
  ![...javascriptSources.values()].some((source) =>
    source.includes(generatedImport),
  )
) {
  throw new Error(`Library output does not reference ${generatedAssetModule}`);
}
const workerUrlExpression = new RegExp(
  `new URL\\((["'])assets/${generatedWorkerModule.replaceAll(".", "\\.")}\\1,\\s*import\\.meta\\.url\\)\\.href`,
  "gu",
);
const workerUrlReferences = [...factorySource.matchAll(workerUrlExpression)];
if (workerUrlReferences.length !== 1) {
  throw new Error(`Worker factory does not reference ${generatedWorkerModule}`);
}
factorySource = factorySource.replace(
  workerUrlExpression,
  JSON.stringify(workerDataUrl),
);
const factoryImport = `./${generatedFactoryModule}`;
if (
  ![...javascriptSources.values()].some((source) =>
    source.includes(factoryImport),
  )
) {
  throw new Error(
    `Library output does not reference ${generatedFactoryModule}`,
  );
}

for (const [entry, source] of javascriptSources) {
  const finalizedSource = source
    .replaceAll(generatedImport, `./${assetModule}`)
    .replaceAll(factoryImport, "./rustCopcWorkerFactory.js");
  if (entry !== generatedFactoryModule && finalizedSource !== source) {
    await writeFile(path.resolve(distDirectory, entry), finalizedSource);
  }
}
await rm(path.resolve(distDirectory, generatedAssetModule));
await Promise.all(
  generatedWasmAssets.map((entry) =>
    rm(path.resolve(distDirectory, "assets", entry)),
  ),
);
await rm(workerPath);
await rm(factoryPath);
await writeFile(
  path.resolve(distDirectory, assetModule),
  "import wasmAssetUrl from './copc_adapter_wasm.wasm?url&no-inline';\nexport default wasmAssetUrl;\n",
);
await writeFile(
  path.resolve(distDirectory, "rustCopcWorkerFactory.js"),
  factorySource,
);
