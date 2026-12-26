import type {
  RangeValidationPolicy,
  RefinementAlgorithm,
} from "@frillab/copc-adapter";

import type {
  WorkbenchCameraPreset,
  WorkbenchLayerConfig,
  WorkbenchRenderer,
} from "../../shared/workbench-config";
import {
  buildSchemaApplicationPlan,
  getChangedWorkbenchOptionIds,
  normalizeWorkbenchOptionValues,
  restoreWorkbenchConfiguration,
} from "../../shared/config/index.ts";
import {
  OPTION_SCHEMA,
  WORKSPACE_CURRENT_CAPABILITIES,
  WORKSPACE_CURRENT_MANIFEST,
} from "../../shared/schema/index.ts";
import type { SchemaHostValidators } from "../../shared/schema/types.ts";
import { requestedDimensionNames } from "../../shared/workbench/dimensionModel.ts";
import type { SchemaDimensionFilter, SchemaDimensionStyle } from "../../shared/schema/types.ts";

export type RenderingEngine = WorkbenchRenderer;
export type CesiumPointRendererVariant = "point-primitive" | "batched-geometry";
export type CameraPreset = WorkbenchCameraPreset;

/** Complete Dev Viewer configuration, including developer-only settings. */
export type DevViewerConfig = Omit<
  WorkbenchLayerConfig,
  | "backend"
  | "maxDepth"
  | "maxScreenSpaceError"
  | "maxRenderDistanceMeters"
  | "motionLookahead"
  | "rangeValidation"
> & {
  /** The workspace adapter ships only the Rust/WASM built-in backend. */
  readonly backend: "rust";
  /** Schema options that have no legacy flat field in this host config. */
  schemaOptionValues?: Readonly<Record<string, unknown>>;
  renderer: RenderingEngine;
  cesiumRenderer: CesiumPointRendererVariant;
  refinementAlgorithm: RefinementAlgorithm;
  motionLookahead: boolean;
  rangeValidation: RangeValidationPolicy;
  source: string | File;
  /** Additive metre correction applied to Cesium display heights. */
  heightOffsetMeters: number;
  /** Optional public or local Cesium quantized-mesh Terrain service root URL. */
  terrainUrl: string;
  maxDepth: number;
  maxScreenSpaceError: number;
  cameraPreset: CameraPreset;
  cameraRenderDistance: number;
  maxRenderDistance: number;
};

export type DevViewerShareRestoreResult = {
  readonly config: DevViewerConfig;
  readonly warnings: readonly string[];
};

/** Commit only the Cesium color mode and dimension ramp sent to setStyle(). */
export function commitRuntimeColorMode(
  applied: DevViewerConfig,
  colorMode: DevViewerConfig["colorMode"],
  dimension?: SchemaDimensionStyle,
): DevViewerConfig {
  return {
    ...applied,
    colorMode,
    schemaOptionValues: {
      ...(applied.schemaOptionValues ?? {}),
      ...(colorMode === "dimension" && dimension
        ? { "style.dimension": dimension }
        : {}),
    },
  };
}

function serializedSchemaKeys(): ReadonlySet<string> {
  const keys = new Set<string>();
  for (const option of OPTION_SCHEMA) {
    const serialization = option.serialization;
    switch (serialization.kind) {
      case "scalar":
      case "string-array":
      case "json":
        keys.add(serialization.key);
        break;
      case "classification-filter":
        keys.add(serialization.includeKey);
        keys.add(serialization.excludeKey);
        keys.add(serialization.clearKey);
        break;
      case "focus-lens":
        Object.values(serialization.keys).forEach((key) => keys.add(key));
        keys.add(serialization.clearKey);
        break;
      case "clipping-volume":
        keys.add(serialization.key);
        keys.add(serialization.clearKey);
        break;
    }
  }
  return keys;
}

/** Restore shareable schema options into the Dev Viewer host configuration. */
export function restoreDevViewerShareConfiguration(
  params: URLSearchParams,
  baseConfig: DevViewerConfig,
): DevViewerShareRestoreResult {
  const schemaParams = new URLSearchParams();
  const allowedKeys = serializedSchemaKeys();
  for (const key of allowedKeys) {
    for (const value of params.getAll(key)) schemaParams.append(key, value);
  }
  // Preserve the existing public-batched viewer alias while giving the schema
  // deserializer its canonical renderer value.
  if (
    params.getAll("renderer").length === 1 &&
    params.get("renderer") === "public-batched"
  ) schemaParams.set("renderer", "cesium");

  const restored = restoreWorkbenchConfiguration(
    schemaParams,
    {
      manifest: WORKSPACE_CURRENT_MANIFEST,
      renderer: baseConfig.renderer,
      runtimeCapabilities: WORKSPACE_CURRENT_CAPABILITIES,
    },
    toWorkbenchOptionValues(baseConfig),
  );
  const config = { ...baseConfig, schemaOptionValues: {} } as DevViewerConfig &
    Record<string, unknown>;
  const schemaOptionValues: Record<string, unknown> = {};
  for (const option of OPTION_SCHEMA) {
    if (!Object.hasOwn(restored.values, option.id)) continue;
    const segments = option.statePath.split(".");
    const leaf = segments.at(-1)!;
    const hostField = option.statePath === "streaming.maxRenderDistanceMeters"
      ? "maxRenderDistance"
      : leaf;
    if (Object.hasOwn(baseConfig, hostField)) {
      config[hostField] = restored.values[option.id];
    } else {
      schemaOptionValues[option.id] = restored.values[option.id];
    }
  }
  config.schemaOptionValues = schemaOptionValues;
  return { config, warnings: restored.warnings };
}

export function isRefinementAlgorithm(
  value: unknown,
): value is RefinementAlgorithm {
  return value === "foveated" || value === "screen-projection";
}

export function isRangeValidationPolicy(
  value: unknown,
): value is RangeValidationPolicy {
  return value === "head-fallback" || value === "strict";
}

export function sourceSupportsHttpRange(
  source: string | File,
  baseUrl: string,
): boolean {
  if (typeof source !== "string") return false;
  try {
    const protocol = new URL(source, baseUrl).protocol;
    return protocol === "http:" || protocol === "https:";
  } catch {
    return false;
  }
}

/** Validate values at URL or DOM boundaries before they reach a layer constructor. */
export function validateDevViewerConfig(
  config: DevViewerConfig,
): string | undefined {
  if (config.renderer !== "cesium" && config.renderer !== "three") {
    return "Choose Cesium or Three.js as the rendering engine.";
  }
  if (
    config.cesiumRenderer !== "point-primitive" &&
    config.cesiumRenderer !== "batched-geometry"
  ) {
    return "Choose PointPrimitive or Batched Geometry for the Cesium point renderer.";
  }
  if (!isRefinementAlgorithm(config.refinementAlgorithm)) {
    return "Choose Foveated or Screen Projection as the refinement algorithm.";
  }
  if (typeof config.motionLookahead !== "boolean") {
    return "Choose whether Motion Lookahead is enabled.";
  }
  if (!isRangeValidationPolicy(config.rangeValidation)) {
    return "Choose HEAD Fallback or Strict for HTTP Range validation.";
  }
  if (!Number.isFinite(config.heightOffsetMeters)) {
    return "Height offset must be a finite number of metres.";
  }
  if (config.terrainUrl.trim()) {
    try {
      const terrainUrl = new URL(config.terrainUrl, globalThis.location?.href ?? "http://localhost/");
      if (
        (terrainUrl.protocol !== "http:" && terrainUrl.protocol !== "https:") ||
        terrainUrl.username ||
        terrainUrl.password ||
        terrainUrl.search ||
        terrainUrl.hash
      ) {
        return "Terrain URL must be an HTTP or HTTPS service root without credentials, query parameters, or a fragment.";
      }
    } catch {
      return "Enter a valid HTTP or HTTPS Cesium Terrain service root URL.";
    }
  }
  if (config.backend !== "rust") {
    return "Choose Rust / WASM as the decoding backend.";
  }
  if (
    !Number.isFinite(config.pointSize) ||
    config.pointSize < 1 ||
    config.pointSize > 12
  ) {
    return "Point size must be between 1 and 12 pixels.";
  }
  if (
    !Number.isSafeInteger(config.maxNodes) ||
    config.maxNodes < 4 ||
    config.maxNodes > 64
  ) {
    return "Max selected nodes must be a whole number from 4 to 64.";
  }
  if (
    !Number.isSafeInteger(config.maxRenderedPoints) ||
    config.maxRenderedPoints < 50_000 ||
    config.maxRenderedPoints > 1_000_000
  ) {
    return "Max rendered points must be a whole number from 50,000 to 1,000,000.";
  }
  if (
    !Number.isSafeInteger(config.maxDepth) ||
    config.maxDepth < 1 ||
    config.maxDepth > 24
  ) {
    return "Max depth must be a whole number from 1 to 24.";
  }
  if (
    !Number.isFinite(config.maxScreenSpaceError) ||
    config.maxScreenSpaceError < 1 ||
    config.maxScreenSpaceError > 128
  ) {
    return "Screen-space error must be between 1 and 128 pixels.";
  }
  if (
    !Number.isFinite(config.cameraRenderDistance) ||
    config.cameraRenderDistance <= 0
  ) {
    return "Camera distance must be a positive number of metres.";
  }
  if (
    !Number.isFinite(config.maxRenderDistance) ||
    config.maxRenderDistance <= 0
  ) {
    return "Max render distance must be a positive number of metres.";
  }
  return undefined;
}

/** Normalize a Terrain service root for Cesium fromUrl, which appends layer.json itself. */
export function getCesiumTerrainProviderUrl(
  source: string,
  baseUrl: string,
): string {
  const url = new URL(source, baseUrl);
  url.pathname = url.pathname.replace(/\/layer\.json\/?$/i, "") || "/";
  return url.toString();
}

export function hasUnappliedSettings(
  applied: DevViewerConfig,
  pending: DevViewerConfig,
): boolean {
  return (
    getChangedWorkbenchOptionIds(
      toWorkbenchOptionValues(applied),
      toWorkbenchOptionValues(pending),
    ).length > 0 ||
    applied.terrainUrl !== pending.terrainUrl ||
    applied.cameraPreset !== pending.cameraPreset ||
    applied.cameraRenderDistance !== pending.cameraRenderDistance
  );
}

export function needsSessionRecreation(
  applied: DevViewerConfig,
  next: DevViewerConfig,
  hasActiveSession: boolean,
  currentSourceUsesHttp: boolean,
  hostValidators: SchemaHostValidators = {},
): boolean {
  if (!hasActiveSession) return true;
  const appliedValues = toWorkbenchOptionValues(applied);
  const nextValues = toWorkbenchOptionValues(next);
  if (!currentSourceUsesHttp) {
    delete appliedValues["source.rangeValidation"];
    delete nextValues["source.rangeValidation"];
  }
  if (next.renderer !== "cesium") {
    delete appliedValues["coordinates.heightOffsetMeters"];
    delete nextValues["coordinates.heightOffsetMeters"];
  }
  try {
    const plan = buildSchemaApplicationPlan(
      nextValues,
      {
        manifest: WORKSPACE_CURRENT_MANIFEST,
        renderer: applied.renderer,
        runtimeCapabilities: WORKSPACE_CURRENT_CAPABILITIES,
      },
      appliedValues,
      undefined,
      hostValidators,
    );
    return plan.requiresLayerReplacement ||
      (next.renderer === "cesium" && applied.terrainUrl !== next.terrainUrl);
  } catch {
    // Unsupported or invalid pending state must be applied through a new checked plan.
    return true;
  }
}

/** Normalize the Dev Viewer host config to stable schema IDs. */
export function toWorkbenchOptionValues(
  config: DevViewerConfig,
): Record<string, unknown> {
  const values = normalizeWorkbenchOptionValues(
    config as unknown as Readonly<Record<string, unknown>>,
  );
  if (config.renderer !== "cesium") {
    delete values["rendering.cesiumPointRenderer"];
    delete values["coordinates.heightOffsetMeters"];
  }
  Object.assign(values, config.schemaOptionValues ?? {});
  values["streaming.maxRenderDistanceMeters"] = config.maxRenderDistance;
  const dimension = values["rendering.colorMode"] === "dimension"
    ? values["style.dimension"] as SchemaDimensionStyle | undefined
    : undefined;
  const filter = values["style.dimensionFilter"] as SchemaDimensionFilter | null | undefined;
  const selectedNames = requestedDimensionNames(dimension, filter);
  const configuredNames = values["attributes.extraDimensions"];
  if (configuredNames !== "*" && selectedNames.length > 0) {
    const existing = Array.isArray(configuredNames)
      ? configuredNames.filter((name): name is string => typeof name === "string")
      : [];
    values["attributes.extraDimensions"] = [...new Set([...existing, ...selectedNames])];
  }
  return values;
}

/** Display a configured Terrain URL without credentials or query data. */
export function getSafeTerrainSourceLabel(
  source: string,
  baseUrl: string,
): string {
  if (!source.trim()) return "Ellipsoid only";
  try {
    const url = new URL(source, baseUrl);
    return `${url.hostname}${url.pathname}`;
  } catch {
    return "Invalid Terrain URL";
  }
}

/** Return a safe source label for the UI; credentials and URL query values are omitted. */
export function getSafeSourceLabel(
  source: string | File,
  baseUrl: string,
): string {
  if (typeof source !== "string") return source.name || "Local File";
  try {
    const url = new URL(source, baseUrl);
    return `${url.hostname}${url.pathname}`;
  } catch {
    return "Invalid HTTP URL";
  }
}
