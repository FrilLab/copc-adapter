import type { CopcInputSource, RandomAccessByteSource } from "./types";

export function isBlobSource(source: unknown): source is Blob {
  return typeof Blob !== "undefined" && source instanceof Blob;
}

function isRandomAccessByteSource(
  source: unknown,
): source is RandomAccessByteSource {
  if (!source || typeof source !== "object") return false;
  const candidate = source as Partial<RandomAccessByteSource>;
  return (
    typeof candidate.source === "string" &&
    candidate.source.length > 0 &&
    typeof candidate.readRange === "function" &&
    typeof candidate.readRanges === "function" &&
    typeof candidate.size === "function"
  );
}

export function getCopcSourceIdentity(source: CopcInputSource): string {
  if (typeof source === "string") return source;
  if (isBlobSource(source)) {
    return typeof File !== "undefined" && source instanceof File && source.name
      ? `file://${encodeURIComponent(source.name)}`
      : "blob://local-copc";
  }
  if (!isRandomAccessByteSource(source)) {
    throw new TypeError(
      "COPC source must be a URL, Blob/File, or RandomAccessByteSource",
    );
  }
  return source.source;
}
