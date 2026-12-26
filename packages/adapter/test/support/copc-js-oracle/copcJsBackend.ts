import { Copc, Las } from "copc";
import {
  toCopcHierarchyNode,
  toCopcHierarchyPage,
} from "./hierarchyAdapter";
import { toCopcMetadata } from "./metadataAdapter";
import { createCopcGetter, type CopcRangeGetter } from "./createCopcGetter";
import { getCopcSourceIdentity } from "../../../core/copc/range/sourceIdentity";
import type { CopcInputSource } from "../../../core/copc/range/types";
import { decodeCopcPointBuffer } from "../../../core/wasm/copcDecoder";
import type {
  CopcHierarchyPageLoadOptions,
  CopcHierarchySubtree,
} from "../../../core/copc/hierarchy/types";
import type {
  CopcHierarchyNode,
  CopcHierarchyPage,
  CopcExtraDimensionReader,
  CopcMetadata,
  CopcPointBuffer,
  CopcPointView,
} from "../../../core/copc/types/copc";
import {
  type CopcPointComponent,
  type CopcPointField,
  type CopcPointFieldSelection,
} from "../../../core/copc/points/fieldSelection";
import type { CopcExtraDimensionSelection } from "../../../core/copc/points/extraDimensions";
import {
  createExtraDimensionReaders,
  mapCopcExtraDimensionMetadata,
} from "./extraDimensionReaders";
import type {
  CopcBackend,
  CopcBackendOpenOptions,
  CopcPointLoadOptions,
  CopcSource,
} from "../../../core/copc/backend/types";
import { performanceNow, type CopcPerformanceObserver } from "../../../core/copc/performance";
import { CopcBackendError } from "../../../core/copc/errors";
import type { CopcCrsWktProvenance } from "../../../core/coordinates/crs/copcCrsMetadata";

const SOURCE_DIMENSIONS: Readonly<Record<CopcPointComponent, string>> = {
  x: "X",
  y: "Y",
  z: "Z",
  intensity: "Intensity",
  classification: "Classification",
  red: "Red",
  green: "Green",
  blue: "Blue",
};

const FIELD_COMPONENTS: Readonly<
  Record<CopcPointField, readonly CopcPointComponent[]>
> = {
  position: ["x", "y", "z"],
  intensity: ["intensity"],
  classification: ["classification"],
  rgb: ["red", "green", "blue"],
};

type SourcePointView = {
  pointCount: number;
  dimensions: Record<string, unknown>;
  getter(name: string): (index: number) => number;
};

function mapCopcJsError(
  source: string,
  error: unknown,
  operation: "open" | "hierarchy" | "point",
  nodeKey?: string,
): Error {
  if (error instanceof CopcBackendError) {
    return error;
  }
  if (
    (error instanceof Error && error.name === "AbortError") ||
    (typeof DOMException !== "undefined" &&
      error instanceof DOMException &&
      error.name === "AbortError")
  ) {
    return error as Error;
  }

  const message = error instanceof Error ? error.message : String(error);
  if (operation === "open") {
    const sourceAccessFailure =
      /\b(?:ENOENT|EACCES|EPERM|ENOTDIR|EISDIR)\b|no such file or directory|permission denied|not a directory/i.test(
        message,
      );
    const metadataFailure = !sourceAccessFailure &&
      /header|signature|version|VLR|COPC info|WKT/i.test(message);
    return new CopcBackendError(
      source,
      metadataFailure ? "metadata" : "source",
      metadataFailure ? "header-parse" : "source-range",
      message,
      { cause: error },
    );
  }

  if (operation === "hierarchy") {
    return new CopcBackendError(source, "hierarchy", "hierarchy", message, {
      cause: error,
    });
  }

  if (/point selection|unsupported/i.test(message)) {
    return new CopcBackendError(source, "decode", "unsupported", message, {
      cause: error,
      nodeKey,
    });
  }

  if (/point range returned/i.test(message)) {
    return new CopcBackendError(source, "point-data", "point-chunk", message, {
      cause: error,
      nodeKey,
    });
  }

  return new CopcBackendError(source, "decode", "laz-decode", message, {
    cause: error,
    nodeKey,
  });
}

export function toCopcPointView(
  view: SourcePointView,
  requestedFields: CopcPointFieldSelection,
  extraDimensions?: ReadonlyMap<string, CopcExtraDimensionReader>,
): CopcPointView {
  const sourceDimensions = new Set(Object.keys(view.dimensions));
  const availableFields = new Set<CopcPointField>();
  const availableComponents = new Set<CopcPointComponent>();

  for (const field of requestedFields) {
    const components = FIELD_COMPONENTS[field];

    if (
      components.every((component) =>
        sourceDimensions.has(SOURCE_DIMENSIONS[component]),
      )
    ) {
      availableFields.add(field);
      for (const component of components) {
        availableComponents.add(component);
      }
    }
  }

  return {
    pointCount: view.pointCount,
    availableFields,
    getter(component: CopcPointComponent): (index: number) => number {
      if (!availableComponents.has(component)) {
        throw new Error(`COPC point component is unavailable: ${component}`);
      }

      return view.getter(SOURCE_DIMENSIONS[component]);
    },
    ...(extraDimensions && extraDimensions.size > 0 ? { extraDimensions } : {}),
  };
}

/** Test-only reference source backed by copc.js. */
class CopcJsSource implements CopcSource {
  readonly source: string;
  private readonly sourceGetter: CopcRangeGetter;
  private readonly copc: Copc;
  private readonly crsWktProvenance: CopcCrsWktProvenance;
  private readonly extraDimensions?: CopcExtraDimensionSelection;
  private performanceObserver?: CopcPerformanceObserver;

  constructor(
    source: string,
    getter: CopcRangeGetter,
    copc: Copc,
    crsWktProvenance: CopcCrsWktProvenance,
    extraDimensions?: CopcExtraDimensionSelection,
  ) {
    this.source = source;
    this.sourceGetter = getter;
    this.copc = copc;
    this.crsWktProvenance = crsWktProvenance;
    this.extraDimensions = extraDimensions;
  }

  private async readRange(
    begin: number,
    end: number,
    nodeKey?: string,
    nodePointCount?: number,
    signal?: AbortSignal,
    performanceObserver?: CopcPerformanceObserver | null,
  ): Promise<Uint8Array> {
    const rangeStartedAt = performanceNow();
    const bytes = await this.sourceGetter(begin, end, { signal });
    if (nodeKey && bytes.byteLength !== end - begin) {
      throw new Error(
        `COPC point range returned ${bytes.byteLength} bytes; expected ${end - begin}`,
      );
    }
    if (
      nodeKey &&
      nodePointCount !== undefined &&
      bytes.byteLength >= this.copc.header.pointDataRecordLength + 4
    ) {
      const countOffset = this.copc.header.pointDataRecordLength;
      const compressedPointCount = new DataView(
        bytes.buffer,
        bytes.byteOffset,
        bytes.byteLength,
      ).getUint32(countOffset, true);
      if (compressedPointCount !== nodePointCount) {
        throw new Error(
          `COPC chunk point count ${compressedPointCount} does not match hierarchy count ${nodePointCount}`,
        );
      }
    }
    this.resolvePerformanceObserver(performanceObserver)?.({
      stage: "rangeFetch",
      durationMs: performanceNow() - rangeStartedAt,
      nodeKey,
      bytes: bytes.byteLength,
    });
    return bytes;
  }

  private resolvePerformanceObserver(
    override?: CopcPerformanceObserver | null,
  ): CopcPerformanceObserver | undefined {
    return override === undefined
      ? this.performanceObserver
      : (override ?? undefined);
  }

  getMetadata(): CopcMetadata {
    const metadata = toCopcMetadata(this.copc, this.crsWktProvenance);
    const extraDimensions = mapCopcExtraDimensionMetadata(this.copc.eb);
    return { ...metadata, extraDimensions };
  }

  getRootHierarchyPage(): CopcHierarchyPage {
    return {
      key: "0-0-0-0",
      pageOffset: this.copc.info.rootHierarchyPage.pageOffset,
      pageLength: this.copc.info.rootHierarchyPage.pageLength,
    };
  }

  async loadHierarchyPage(
    page: CopcHierarchyPage,
    options: CopcHierarchyPageLoadOptions = {},
  ): Promise<CopcHierarchySubtree> {
    try {
      if (options.signal?.aborted) {
        throw createCopcJsAbortError(options.signal);
      }
      const getter = (begin: number, end: number) =>
        this.readRange(
          begin,
          end,
          undefined,
          undefined,
          options.signal,
          options.performanceObserver,
        );
      const subtree = await Copc.loadHierarchyPage(getter, {
        pageOffset: page.pageOffset,
        pageLength: page.pageLength,
      });
      if (options.signal?.aborted) {
        throw createCopcJsAbortError(options.signal);
      }
      const nodes: CopcHierarchySubtree["nodes"] = [];
      const pages: CopcHierarchySubtree["pages"] = [];

      for (const [key, node] of Object.entries(subtree.nodes)) {
        if (node) {
          nodes.push(toCopcHierarchyNode(key, node));
        }
      }

      for (const [key, childPage] of Object.entries(subtree.pages)) {
        if (childPage) {
          pages.push(toCopcHierarchyPage(key, childPage));
        }
      }

      return { nodes, pages };
    } catch (error: unknown) {
      throw mapCopcJsError(this.source, error, "hierarchy");
    }
  }

  async loadPointDataView(
    hierarchyNode: CopcHierarchyNode,
    fields: CopcPointFieldSelection,
    options: CopcPointLoadOptions = {},
  ): Promise<CopcPointView> {
    const requestedExtraDimensions = this.resolveRequestExtraDimensions(
      options.extraDimensions,
    );
    if (!fields.has("position")) {
      throw mapCopcJsError(
        this.source,
        new Error("COPC point selection must include position"),
        "point",
        hierarchyNode.key,
      );
    }
    let pointRangeDurationMs = 0;
    const startedAt = performanceNow();
    try {
      const nodeGetter = async (
        begin: number,
        end: number,
      ): Promise<Uint8Array> => {
        const rangeStartedAt = performanceNow();
        const bytes = await this.readRange(
          begin,
          end,
          hierarchyNode.key,
          hierarchyNode.pointCount,
          options.signal,
          options.performanceObserver,
        );
        pointRangeDurationMs += performanceNow() - rangeStartedAt;
        return bytes;
      };
      // Extra dimensions need the decoded record buffer for exact 64-bit
      // reads, so decode and wrap it here the same way Copc.loadPointDataView
      // does; the default path is unchanged.
      const points =
        requestedExtraDimensions === undefined
          ? undefined
          : await Copc.loadPointDataBuffer(
              nodeGetter,
              this.copc.header,
              hierarchyNode,
            );
      const view =
        points === undefined
          ? await Copc.loadPointDataView(nodeGetter, this.copc, hierarchyNode)
          : Las.View.create(points, this.copc.header, this.copc.eb);
      if (options.signal?.aborted) {
        const error = new Error("Point-node load was cancelled", {
          cause: options.signal.reason,
        });
        error.name = "AbortError";
        throw error;
      }

      // copc.js currently exposes a complete point view. Keep the requested
      // fields enforced at this adapter boundary until a backend can skip LAZ
      // layers during decode.
      this.resolvePerformanceObserver(options.performanceObserver)?.({
        stage: "decode",
        durationMs: Math.max(
          0,
          performanceNow() - startedAt - pointRangeDurationMs,
        ),
        nodeKey: hierarchyNode.key,
        blocksMainThread: true,
      });
      const extraDimensions =
        requestedExtraDimensions !== undefined && points !== undefined
          ? createExtraDimensionReaders(view, requestedExtraDimensions, {
              data: points,
              header: this.copc.header,
              extraBytes: this.copc.eb,
            })
          : undefined;

      return toCopcPointView(view, fields, extraDimensions);
    } catch (error: unknown) {
      throw mapCopcJsError(this.source, error, "point", hierarchyNode.key);
    }
  }

  private resolveRequestExtraDimensions(
    requested: readonly string[] | undefined,
  ): CopcExtraDimensionSelection | undefined {
    return resolveCopcJsRequestExtraDimensions(
      this.extraDimensions,
      requested,
      this.copc.eb.map((dimension) => dimension.name),
    );
  }

  async loadPointDataBuffer(
    hierarchyNode: CopcHierarchyNode,
    fields: CopcPointFieldSelection,
    options: CopcPointLoadOptions = {},
  ): Promise<CopcPointBuffer> {
    const buffer = decodeCopcPointBuffer(
      await this.loadPointDataView(hierarchyNode, fields, options),
    );
    if (options.signal?.aborted) {
      const error = new Error("Point-node load was cancelled", {
        cause: options.signal.reason,
      });
      error.name = "AbortError";
      throw error;
    }
    return buffer;
  }

  setPerformanceObserver(observer: CopcPerformanceObserver | undefined): void {
    this.performanceObserver = observer;
  }
}

function createCopcJsAbortError(signal: AbortSignal): Error {
  const error = new Error("COPC operation was cancelled", {
    cause: signal.reason,
  });
  error.name = "AbortError";
  return error;
}

async function inspectCrsWktProvenance(
  copc: Copc,
  getter: CopcRangeGetter,
): Promise<CopcCrsWktProvenance> {
  const records = copc.vlrs.filter(
    (record) => record.userId === "LASF_Projection" && record.recordId === 2112,
  );
  if (records.length === 0) {
    return { selected: "unknown", available: [], conflicting: false };
  }

  const decode = (bytes: Uint8Array): string => {
    const end = bytes.indexOf(0);
    return new TextDecoder().decode(end < 0 ? bytes : bytes.subarray(0, end));
  };
  const values = records.length === 1
    ? [copc.wkt ?? ""]
    : await Promise.all(records.map(async (record) => decode(await Las.Vlr.fetch(getter, record))));
  const selectedValue = values[0] ?? "";
  return {
    selected: records[0].isExtended ? "evlr" : "vlr",
    available: [...new Set(records.map((record) => record.isExtended ? "evlr" : "vlr"))],
    conflicting: values.slice(1).some((value) => value !== selectedValue),
  };
}

/** Options for the JavaScript COPC backend. */
export type CopcJsBackendOptions = {
  /**
   * Extra schema dimensions (for example LAS extra bytes) to read for every
   * point and expose as `CopcPointInspection.dimensions`. Pass dimension names,
   * or `'*'` for every dimension outside the standard LAS point record. Names
   * missing from a file's schema are skipped.
   */
  extraDimensions?: CopcExtraDimensionSelection;
};

function mergeExtraDimensionSelections(
  configured: CopcExtraDimensionSelection | undefined,
  requested: CopcExtraDimensionSelection | undefined,
): CopcExtraDimensionSelection | undefined {
  if (configured === "*" || requested === "*") return "*";
  if (configured === undefined) return requested;
  if (requested === undefined) return configured;
  return [...new Set([...configured, ...requested])];
}

/** Resolve an exact per-node Extra Bytes subset against source configuration and schema. */
export function resolveCopcJsRequestExtraDimensions(
  configuredSelection: CopcExtraDimensionSelection | undefined,
  requested: readonly string[] | undefined,
  availableNames: readonly string[],
): CopcExtraDimensionSelection | undefined {
  if (requested === undefined) return configuredSelection;
  if (!Array.isArray(requested)) {
    throw new TypeError("extraDimensions must be an array of exact names");
  }
  if (requested.length === 0) return undefined;
  if (configuredSelection === undefined) {
    throw new Error(
      "COPC Extra Dimensions must be configured when the source is opened before they can be requested per node",
    );
  }

  const configured = configuredSelection === "*"
    ? undefined
    : new Set(configuredSelection);
  const available = new Set(availableNames);
  const seen = new Set<string>();
  for (const name of requested) {
    if (typeof name !== "string" || name.trim().length === 0) {
      throw new TypeError("Extra Dimension names must be non-empty strings");
    }
    if (seen.has(name)) continue;
    seen.add(name);
    if (configured && !configured.has(name)) {
      throw new Error(
        `COPC Extra Dimension was not configured when the source was opened: ${name}`,
      );
    }
    if (!available.has(name)) {
      throw new Error(`COPC Extra Dimension is not available: ${name}`);
    }
  }
  return [...seen];
}

/** Test-only reference oracle that opens COPC resources through copc.js. */
export class CopcJsBackend implements CopcBackend {
  readonly configuredExtraDimensions?: CopcExtraDimensionSelection;

  constructor(options: CopcJsBackendOptions = {}) {
    this.configuredExtraDimensions = options.extraDimensions;
  }

  /** Open a source through the JavaScript COPC reader and adapt it to project types. */
  async open(
    source: CopcInputSource,
    options: CopcBackendOpenOptions = {},
  ): Promise<CopcSource> {
    try {
      const identity = getCopcSourceIdentity(source);
      const getter = createCopcGetter(source, {
        signal: options.signal,
        rangeRequestDiagnostics: options.rangeRequestDiagnostics,
        rangeValidation: options.rangeValidation,
        expectedSourceETag: options.expectedSourceETag,
        maxRangeBytes: options.maxRangeBytes,
        maxConcurrentRangeRequests: options.maxConcurrentRangeRequests,
      });
      const copc = await Copc.create(getter);
      const crsWktProvenance = await inspectCrsWktProvenance(copc, getter);

      return new CopcJsSource(
        identity,
        getter,
        copc,
        crsWktProvenance,
        mergeExtraDimensionSelections(
          this.configuredExtraDimensions,
          options.extraDimensions,
        ),
      );
    } catch (error: unknown) {
      throw mapCopcJsError(getCopcSourceIdentity(source), error, "open");
    }
  }
}
