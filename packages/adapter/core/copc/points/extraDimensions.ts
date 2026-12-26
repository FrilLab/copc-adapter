import type { CopcExtraDimensionMetadata } from "../types/copc";

/** Names of extra schema dimensions to read per point, or `'*'` for every non-standard one. */
export type CopcExtraDimensionSelection = readonly string[] | "*";

/** Validate and deduplicate a source-wide Extra Bytes selection. */
export function normalizeCopcExtraDimensionSelection(
  selection: CopcExtraDimensionSelection | undefined,
): CopcExtraDimensionSelection | undefined {
  if (selection === undefined || selection === "*") return selection;
  if (!Array.isArray(selection)) {
    throw new TypeError("extraDimensions must be an array of exact names or '*'");
  }
  const names: string[] = [];
  const seen = new Set<string>();
  for (const name of selection) {
    if (typeof name !== "string" || name.trim().length === 0) {
      throw new TypeError("Extra Dimension names must be non-empty strings");
    }
    if (name !== "Intensity" && !seen.has(name)) {
      names.push(name);
      seen.add(name);
    }
  }
  return names;
}

/** Merge backend and source-open selections without enabling implicit reads. */
export function mergeCopcExtraDimensionSelections(
  configured: CopcExtraDimensionSelection | undefined,
  requested: CopcExtraDimensionSelection | undefined,
): CopcExtraDimensionSelection | undefined {
  if (configured === "*" || requested === "*") return "*";
  if (configured === undefined) return normalizeCopcExtraDimensionSelection(requested);
  if (requested === undefined) return normalizeCopcExtraDimensionSelection(configured);
  return normalizeCopcExtraDimensionSelection([...configured, ...requested]);
}

/** Resolve a per-node subset against the configured selection and source schema. */
export function resolveCopcExtraDimensionRequest(
  configured: CopcExtraDimensionSelection | undefined,
  requested: readonly string[] | undefined,
  availableNames: readonly string[],
): readonly string[] | undefined {
  const available = new Set(availableNames);
  if (requested === undefined) {
    if (configured === undefined) return undefined;
    return configured === "*"
      ? [...available].filter((name) => !STANDARD_DIMENSIONS.has(name))
      : [...new Set(configured)].filter((name) => available.has(name));
  }
  if (!Array.isArray(requested)) {
    throw new TypeError("extraDimensions must be an array of exact names");
  }
  if (requested.length === 0) return [];
  if (configured === undefined) {
    throw new Error(
      "COPC Extra Dimensions must be configured when the source is opened before they can be requested per node",
    );
  }
  const configuredNames = configured === "*" ? undefined : new Set(configured);
  const seen = new Set<string>();
  for (const name of requested) {
    if (typeof name !== "string" || name.trim().length === 0) {
      throw new TypeError("Extra Dimension names must be non-empty strings");
    }
    if (name === "Intensity" || seen.has(name)) continue;
    seen.add(name);
    if (configuredNames && !configuredNames.has(name)) {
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

/** Normalize Rust LAS descriptor metadata at the public metadata boundary. */
export function mapRustCopcExtraDimensionMetadata(
  descriptors: readonly {
    name: string;
    type?: "signed" | "unsigned" | "float" | null;
    length: number;
    scale?: number | null;
    offset?: number | null;
    no_data?: number | null;
    no_data_exact?: string | null;
    supported_scalar?: boolean | null;
  }[],
): CopcExtraDimensionMetadata[] {
  return descriptors.map((dimension) => ({
    name: dimension.name,
    length: dimension.length,
    ...(dimension.type !== undefined && dimension.type !== null
      ? { type: dimension.type }
      : {}),
    ...(dimension.scale !== undefined && dimension.scale !== null
      ? { scale: dimension.scale }
      : {}),
    ...(dimension.offset !== undefined && dimension.offset !== null
      ? { offset: dimension.offset }
      : {}),
    ...(dimension.no_data !== undefined && dimension.no_data !== null
      ? { noData: dimension.no_data }
      : {}),
    ...(dimension.no_data_exact !== undefined && dimension.no_data_exact !== null
      ? { noDataExact: dimension.no_data_exact }
      : {}),
    ...(dimension.supported_scalar !== undefined && dimension.supported_scalar !== null
      ? { supportedScalar: dimension.supported_scalar }
      : {}),
  }));
}

/** Merge explicit and style-required names without enabling implicit all-field reads. */
export function resolveCopcExtraDimensionSelection(
  explicit: readonly string[] | undefined,
  requiredNames: readonly (string | undefined)[],
): readonly string[] | undefined {
  if (explicit !== undefined && !Array.isArray(explicit)) {
    throw new TypeError("extraDimensions must be an array of names");
  }
  const names = [...(explicit ?? []), ...requiredNames.filter((name) => name !== undefined)];
  for (const name of names) {
    if (typeof name !== "string" || name.trim().length === 0) {
      throw new TypeError("extraDimensions entries must be non-empty names");
    }
  }
  const selected = [...new Set(names.filter((name) => name !== "Intensity"))];
  return selected.length > 0 ? selected : undefined;
}

/** Dimensions defined by the LAS point data record formats rather than by extra bytes. */
export const STANDARD_DIMENSIONS: ReadonlySet<string> = new Set([
  "X",
  "Y",
  "Z",
  "Intensity",
  "ReturnNumber",
  "NumberOfReturns",
  "ScanDirectionFlag",
  "EdgeOfFlightLine",
  "Classification",
  "Synthetic",
  "KeyPoint",
  "Withheld",
  "Overlap",
  "ScanAngle",
  "ScanAngleRank",
  "UserData",
  "PointSourceId",
  "GpsTime",
  "Red",
  "Green",
  "Blue",
  "Infrared",
  "ScannerChannel",
]);
