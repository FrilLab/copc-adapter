import { Getter } from "copc";
import { HttpRangeByteSource } from "../../../core/copc/range/httpRangeSource";
import { BlobByteSource } from "../../../core/copc/range/blobByteSource";
import type { CopcInputSource, RandomAccessByteSource } from "../../../core/copc/range/types";
import {
  ProjectOwnedByteSource,
  RangeRequestDiagnosticsRecorder,
} from "../../../core/copc/range/requestDiagnostics";
import {
  getCopcSourceIdentity,
  isBlobSource,
} from "../../../core/copc/range/sourceIdentity";
import type { RangeReadOptions, RangeValidationPolicy } from "../../../core/copc/range/types";

export type CopcRangeGetter = (
  begin: number,
  end: number,
  options?: RangeReadOptions,
) => Promise<Uint8Array>;

export type CopcGetterOptions = {
  signal?: AbortSignal;
  rangeRequestDiagnostics?: RangeRequestDiagnosticsRecorder;
  rangeValidation?: RangeValidationPolicy;
  expectedSourceETag?: string;
  /** Defaults to 64 MiB; explicit values accept any positive safe integer. */
  maxRangeBytes?: number;
  /** Defaults to 4; explicit values accept any positive safe integer. */
  maxConcurrentRangeRequests?: number;
};

function isHttpSource(source: string): boolean {
  return source.startsWith("http://") || source.startsWith("https://");
}

function isBrowser(): boolean {
  return typeof window !== "undefined";
}

export function createCopcGetter(
  input: CopcInputSource,
  options: CopcGetterOptions = {},
): CopcRangeGetter {
  const source = getCopcSourceIdentity(input);
  if (typeof input !== "string") {
    const byteSource: RandomAccessByteSource = isBlobSource(input)
      ? new BlobByteSource(input, source, {
          maxRangeBytes: options.maxRangeBytes,
          maxConcurrentRangeRequests: options.maxConcurrentRangeRequests,
        })
      : input;
    const owned = new ProjectOwnedByteSource(
      byteSource,
      options.signal,
      options.rangeRequestDiagnostics ?? new RangeRequestDiagnosticsRecorder(),
    );
    return async (begin, end, readOptions) => {
      const sourceSize = await owned.size();
      const boundedEnd =
        sourceSize === undefined ? end : Math.min(end, sourceSize);
      if (begin >= boundedEnd) {
        throw new RangeError(
          `COPC byte range starts beyond source end: ${begin}`,
        );
      }
      return owned.readRange(begin, boundedEnd - begin, {
        signal: readOptions?.signal,
      });
    };
  }
  if (isHttpSource(source) || isBrowser()) {
    const resolvedSource = isHttpSource(source)
      ? source
      : new URL(source, window.location.href).toString();
    const byteSource = new ProjectOwnedByteSource(
      new HttpRangeByteSource(resolvedSource, {
        rangeValidation: options.rangeValidation,
        expectedETag: options.expectedSourceETag,
        maxRangeBytes: options.maxRangeBytes,
        maxConcurrentRangeRequests: options.maxConcurrentRangeRequests,
      }),
      options.signal,
      options.rangeRequestDiagnostics ?? new RangeRequestDiagnosticsRecorder(),
    );
    return (begin, end, readOptions) =>
      byteSource.readRange(begin, end - begin, {
        signal: readOptions?.signal,
      });
  }

  return Getter.create(source);
}
