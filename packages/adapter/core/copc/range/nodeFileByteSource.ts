import { BlobByteSource, type BlobByteSourceOptions } from "./blobByteSource";
import { RangeSourceError, type RandomAccessByteSource } from "./types";

/** Read a Node file path with the same byte and concurrency limits as a Blob. */
export async function createNodeFileByteSource(
  path: string,
  options: BlobByteSourceOptions,
): Promise<RandomAccessByteSource> {
  const { open, stat } = await import("node:fs/promises");
  const fileInfo = await stat(path);
  if (!fileInfo.isFile()) {
    throw new TypeError("COPC file path must identify a regular file");
  }
  return new BlobByteSource({
    size: fileInfo.size,
    slice(start, end) {
      return {
        async arrayBuffer() {
          const file = await open(path, "r");
          try {
            const buffer = new ArrayBuffer(end - start);
            const bytes = new Uint8Array(buffer);
            let total = 0;
            while (total < bytes.length) {
              const { bytesRead } = await file.read(
                bytes,
                total,
                bytes.length - total,
                start + total,
              );
              if (bytesRead === 0) {
                throw new RangeSourceError("source-size-changed", "COPC file ended during a range read", {
                  source: path,
                  offset: start,
                  length: end - start,
                });
              }
              total += bytesRead;
            }
            return buffer;
          } finally {
            await file.close();
          }
        },
      };
    },
  }, path, options);
}
