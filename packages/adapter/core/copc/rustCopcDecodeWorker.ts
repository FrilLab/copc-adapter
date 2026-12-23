import {
  decodeRustCopcNode,
  RustCopcNodePreparer,
} from "./rustCopcNodeDecoder";
import { loadCopcWasmWorker } from "../wasm/copcWasmWorker";
import { createCopcPointFieldSelection } from "./points/fieldSelection";
import type { RustCopcDecodeWorkerRequest } from "./rustCopcDecodeWorkerProtocol";
import { DEFAULT_MAX_RANGE_BYTES } from "./range/types";

let metadataBytes: Uint8Array | undefined;
let resolvedWkt: string | undefined;
let wasmModule: WebAssembly.Module | undefined;
let nodePreparer: RustCopcNodePreparer | undefined;
let maxRangeBytes = DEFAULT_MAX_RANGE_BYTES;
let heightOffsetMeters = 0;
const workerScope = self as unknown as {
  onmessage: (event: MessageEvent<RustCopcDecodeWorkerRequest>) => void;
  postMessage(message: unknown, transfer?: Transferable[]): void;
};

workerScope.onmessage = async (
  event: MessageEvent<RustCopcDecodeWorkerRequest>,
) => {
  const request = event.data;
  try {
    if (request.type === "init") {
      // WebAssembly.instantiate() would also compile raw bytes.
      if (!(request.wasm instanceof WebAssembly.Module)) {
        throw new TypeError(
          "Rust COPC decode worker requires a compiled WebAssembly module",
        );
      }
      nodePreparer?.dispose();
      nodePreparer = undefined;
      metadataBytes = new Uint8Array(request.metadata);
      resolvedWkt = request.resolvedWkt;
      wasmModule = request.wasm;
      maxRangeBytes = request.maxRangeBytes;
      heightOffsetMeters = request.heightOffsetMeters;
      workerScope.postMessage({ type: "ready" });
      return;
    }

    const fields = createCopcPointFieldSelection([
      "position",
      ...(request.requestedFields & 1 ? ["intensity" as const] : []),
      ...(request.requestedFields & 2 ? ["classification" as const] : []),
      ...(request.requestedFields & 4 ? ["rgb" as const] : []),
    ]);
    if (!metadataBytes || !wasmModule)
      throw new Error("Rust COPC decode worker was not initialized");
    if (request.type === "prepare") {
      if (!nodePreparer) {
        const wasm = await loadCopcWasmWorker(wasmModule);
        nodePreparer = await RustCopcNodePreparer.fromMetadata(
          metadataBytes,
          () => Promise.resolve(wasm),
          maxRangeBytes,
          heightOffsetMeters,
          resolvedWkt,
        );
      }
      const result = nodePreparer.prepare(
        new Uint8Array(request.chunk),
        request.pointCount,
        fields,
        request.extraDimensions ?? [],
      );
      const prepared = result.prepared;
      const response = {
        type: "result" as const,
        id: request.id,
        nodeKey: request.nodeKey,
        operation: "prepare" as const,
        pointCount: prepared.pointCount,
        durationMs: result.durationMs,
        decodeDurationMs: result.decodeDurationMs,
        preparationDurationMs: result.preparationDurationMs,
        coordinateSystem: "wgs84-geographic" as const,
        sourceCoordinateSystem: prepared.source.coordinateSystem,
        worldCoordinateSystem: prepared.world.coordinateSystem,
        coordinates: prepared.geographic.coordinates.buffer,
        sourceCoordinates: prepared.source.coordinates.buffer,
        geographicCoordinates: prepared.geographic.coordinates.buffer,
        worldCoordinates: prepared.world.coordinates.buffer,
        statistics: {
          ...(prepared.statistics.elevation
            ? { elevation: prepared.statistics.elevation }
            : {}),
          ...(prepared.statistics.intensity
            ? { intensity: prepared.statistics.intensity }
            : {}),
          ...(prepared.statistics.rgbMax !== undefined
            ? { rgbMax: prepared.statistics.rgbMax }
            : {}),
        },
        intensity: prepared.attributes?.intensity?.buffer,
        classification: prepared.attributes?.classification?.buffer,
        red: prepared.attributes?.red?.buffer,
        green: prepared.attributes?.green?.buffer,
        blue: prepared.attributes?.blue?.buffer,
        extraDimensions: Object.entries(
          prepared.attributes?.extraDimensions ?? {},
        ).map(([name, values]) => ({
          name,
          valueType:
            values instanceof BigUint64Array
              ? ("uint64" as const)
              : values instanceof BigInt64Array
                ? ("int64" as const)
                : ("float64" as const),
          buffer: values.buffer,
        })),
      };
      const transferables = [
        response.coordinates,
        response.sourceCoordinates,
        response.geographicCoordinates,
        response.worldCoordinates,
        response.intensity,
        response.classification,
        response.red,
        response.green,
        response.blue,
        ...response.extraDimensions.map(({ buffer }) => buffer),
      ].filter((buffer): buffer is ArrayBuffer => buffer !== undefined);
      // `coordinates` and `geographicCoordinates` are aliases by contract;
      // transfer each backing buffer only once.
      workerScope.postMessage(response, [...new Set(transferables)]);
      return;
    }
    const result = await decodeRustCopcNode(
      metadataBytes,
      new Uint8Array(request.chunk),
      request.pointCount,
      fields,
      () => loadCopcWasmWorker(wasmModule!),
      maxRangeBytes,
      request.extraDimensions ?? [],
    );
    const attributes = result.buffer.attributes;
    const response = {
      type: "result" as const,
      id: request.id,
      nodeKey: request.nodeKey,
      pointCount: result.buffer.pointCount,
      durationMs: result.durationMs,
      coordinateSystem: result.buffer.coordinateSystem ?? "copc-source",
      coordinates: result.buffer.coordinates.buffer,
      intensity: attributes?.intensity?.buffer,
      classification: attributes?.classification?.buffer,
      red: attributes?.red?.buffer,
      green: attributes?.green?.buffer,
      blue: attributes?.blue?.buffer,
      extraDimensions: Object.entries(attributes?.extraDimensions ?? {}).map(
        ([name, values]) => ({
          name,
          valueType:
            values instanceof BigUint64Array
              ? ("uint64" as const)
              : values instanceof BigInt64Array
                ? ("int64" as const)
                : ("float64" as const),
          buffer: values.buffer,
        }),
      ),
    };
    const transferables = [
      response.coordinates,
      response.intensity,
      response.classification,
      response.red,
      response.green,
      response.blue,
      ...response.extraDimensions.map(({ buffer }) => buffer),
    ].filter((buffer): buffer is ArrayBuffer => buffer !== undefined);
    workerScope.postMessage(response, transferables);
  } catch (error: unknown) {
    const structured =
      error instanceof Error
        ? {
            name: error.name,
            message: error.message,
            code: "code" in error ? String(error.code) : undefined,
          }
        : { name: "Error", message: String(error) };
    workerScope.postMessage({
      type: "error",
      id:
        request.type === "decode" || request.type === "prepare"
          ? request.id
          : undefined,
      nodeKey:
        request.type === "decode" || request.type === "prepare"
          ? request.nodeKey
          : undefined,
      error: structured,
    });
  }
};
