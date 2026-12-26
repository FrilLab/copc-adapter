# Issue #468: Rust-only COPC readiness and release gates

**Maintainer decision, 2026-12-20.** GO for the [#469](https://github.com/FrilLab/copc-adapter/issues/469)
Rust/WASM default transition within the supported contract recorded below. The
transition retains explicit `copc-js` selection and requires review of #469
before release. This does not approve publication or removal of `copc-js`.
Removal was later approved separately under
[#470](https://github.com/FrilLab/copc-adapter/issues/470).

The evidence below describes the stage 4 workspace, when `copc-js` was still
the default.

Issue [#468](https://github.com/FrilLab/copc-adapter/issues/468) asks for an
independent conformance oracle, real-data range and security evidence, packed
consumer checks, and an enforced readiness gate. This page records the
supported contract, evidence, and limits so a maintainer can make that
decision.

## Public contract and capability matrix

| Area | Rust backend contract | Evidence and limits |
| --- | --- | --- |
| Selection and fallback | Callers may select `RustCopcBackend`; it does not switch to `CopcJsBackend` after a Rust error. The package default is unchanged. | Direct malformed-header test asserts a structured `CopcBackendError`; public `CopcStreamingCore` query test uses Rust explicitly. |
| Inputs and range reads | URL sources use bounded HTTP Range reads; `Blob`, `File`, and custom `RandomAccessByteSource` inputs are supported. | The checked-in fixture is read through all three non-URL input forms. Live Autzen and SoFi probes use strict HTTP Range validation. |
| LAS point formats | Formats 6, 7, and 8 are supported. Format 6 has no RGB; formats 7 and 8 expose RGB. Format 8 NIR is not exposed as a public prepared attribute. | Independent PF8 fixture; live Autzen PF7 and SoFi PF6. No claim for other formats. |
| Attributes | Position, intensity, classification, and RGB where present are prepared. Scalar Extra Bytes data types 1–10 can be decoded when requested. | Golden fixture checks intensity, classification, RGB, and U16 `survey_code`. Vector Extra Bytes types 11–30 and untyped byte fields are metadata-only; reserved types are rejected. |
| Hierarchy and query | Root and lazy child hierarchy pages feed the bounded public spatial query. Query limits include depth, nodes, points, bytes, pages, and duration. | Fixture has an empty root node, a child-page reference, and a point node. The public query checks all four points and their node/point provenance. SoFi provides a real lazy child page. |
| CRS and height | Rust-only preparation uses the documented supported CRS subset and shared explicit vertical correction path. It does not fall back to JavaScript projection. | See [issue #244](issue-244-vertical-crs-geoid-grid.md) for supported WKT shapes, vertical operations, and grid limitations. General PROJ/WKT support and inferred vertical-datum conversion are not claimed. |
| Workers and renderers | Rust can run in a Worker where available and falls back to main-thread execution without a Worker. The packed Rust path is exercised with Cesium and Three.js consumers. | Packed Cesium browser coverage checks no-Worker execution, WASM assets, unload/reload, and rendering. Packed Three.js smoke coverage includes Rust rendering and picking. Main-thread decode can block. |
| Errors and malformed data | Parse, hierarchy, decode, and source failures are surfaced as structured errors with bounded allocation/read limits; errors do not select a different backend. | Existing header, VLR/EVLR, hierarchy, Extra Bytes, LAZ chunk, worker lifecycle/failure, and source error tests remain in their own validation layers. See the coverage summary below. |

The Rust backend does not expose a point-record editing API. Styling and
filtering operate on prepared/rendered points and do not mutate source records.
The compatibility matrix is intentionally limited to the behavior tested in
this repository; it is not a claim of full COPC or PROJ conformance.

## Independent golden oracle

`crates/core/tests/fixtures/rust-only-golden-pf8.copc.laz` is a checked-in
LAS 1.4 / COPC fixture with WKT1 WGS 84, PF8 records, a scalar U16 Extra Bytes
dimension, a root-to-child hierarchy reference, and four explicitly specified
point records. The fixture generator uses the Rust `laz` compressor, but its
header, expected coordinates, fields, and hierarchy are specified directly;
the expected values are not obtained from `copc-js`. Rust tests derive source
XYZ from LAS integers, scale, and offset, and compare ECEF against a separate
WGS 84 ellipsoid formula. Adapter tests read the same committed binary through
custom-memory, `Blob`, and `File` sources and check the public spatial-query
contract. The generator instructions and fixture contents are recorded in
`crates/core/tests/fixtures/README.md`.

## Security, failure, and consumer gates

Relevant coverage is deliberately kept at separate validation boundaries:

- Native Rust tests cover header and metadata parsing, VLR/EVLR limits,
  hierarchy structure and limits, Extra Bytes shape/type checks, CRS errors,
  LAZ formats 6/7/8, malformed chunks, and decode limits.
- Adapter tests cover source/header/chunk error mapping, malformed lazy
  hierarchy pages, bounded query behavior, and the no-fallback contract.
- Worker-pool tests cover queue concurrency and FIFO, superseded work, query
  abort, worker/init failure, and idempotent destroy.
- Browser and packed-consumer suites cover external package resolution,
  Rust/WASM assets, rendering/picking, and lifecycle. The new packed Cesium
  case makes `Worker` unavailable and checks unload followed by reload.
- The packed Three.js smoke test checks the separately packaged Three consumer;
  the renderer-free packed Core smoke test checks the NodeNext consumer.

The required `rust-only-readiness` CI job runs the independent native Rust
golden test and the direct Rust/WASM golden plus public query tests. The
existing final required `viewer-web` status check now requires that job along
with Rust, fast adapter, browser, package-build, and packed-consumer jobs.
Run the opt-in Autzen and SoFi probes with
`npm run test:rust-only:remote -w @frillab/copc-adapter`. They depend on public
S3 availability. [PR #482](https://github.com/FrilLab/copc-adapter/pull/482)
records the validation results.

## Maintainer decision and limitations

The GO above covers the public contract and limits documented in this record.
Track the transition implementation, performance comparison, and release review
in [#469](https://github.com/FrilLab/copc-adapter/issues/469). Removing the
compatibility backend requires a published Rust-default release and a reviewed
transition window.

## Issue #469 default-transition measurement

The Rust-default change was merged in [PR #517](https://github.com/FrilLab/copc-adapter/pull/517)
on 2026-12-20. The explicit `copc-js` path remains available. No npm release
was published by that change.

The existing opt-in first-visible check measured the public Autzen COPC
(81,123,042 bytes, 10,653,336 points) in Cesium. Each backend run used five
cold BrowserContexts and one unreported warm-up followed by five measured
reloads in a shared context. The app used the local HTTP 206 Range server with
40 ms RTT, 50 Mbit/s download, and 10 Mbit/s upload. The browser was Google
Chrome 159.0.8154.112 on arm64, 1280 × 720, with SwiftShader. The timing origin
was the first COPC Range request. “First point draw” measures from that request
to the first WebGL `POINTS` draw with a nonzero point count. “First point frame”
measures the following animation frame. “Target quality” requires selected
nodes to commit and range, decode, and replacement work to stay idle for
300 ms.

| Backend run | Cold first point draw, median / p95 | Warm first point draw, median / p95 | Target quality, cold / warm median | Gate |
| --- | ---: | ---: | ---: | --- |
| Rust, repeat 1 | 3,240 / 4,012 ms | 1,249 / 1,801 ms | 28,639 / 15,117 ms | Cold p95 failed the existing 4,000 ms limit by 12 ms |
| Rust, repeat 2 | 1,776 / 2,537 ms | 1,348 / 2,230 ms | 13,959 / 14,527 ms | Passed |
| Explicit JavaScript | 1,615 / 2,424 ms | 1,129 / 1,248 ms | 15,206 / 13,163 ms | Passed |

An earlier Rust run also passed with a cold first-draw p95 of 2,687 ms and a
cold target-quality median of 15,014 ms; only the two compactly retained reruns
are shown in the table. The p95 is the maximum of five samples. The two
captured Rust repeats show that the cold first-draw gate is sensitive to one
delayed sample on this host; the gate failed once and passed once. The Rust
cold first-draw median was 10% above the JavaScript median in the passing
repeat, while the cold target-quality median was similar. These results
support the tested transition path but do not establish a stable cross-device
latency or performance advantage.

In the passing Rust repeat, median Range bytes to first point and target
quality were 1.35 MB and 3.61 MB, compared with 1.41 MB and 3.68 MB for
JavaScript. The corresponding cold p95 values for Rust were 2.69 MB and 4.95
MB with 21 target-quality requests; JavaScript used 1.41 MB and 3.68 MB with
16 requests in its measured run. Decoded point-cache bytes were 13,481,005 in
both backends. Median JavaScript heap use was 342 MB cold / 352 MB warm for
Rust and 383 MB / 384 MB for JavaScript. Browser-process RSS was noisier: 1.48
GB / 1.34 GB for Rust and 1.31 GB / 1.37 GB for JavaScript. RSS sums browser
process IDs at 250 ms intervals and may count shared pages more than once.

Using Node 22.24.0 and npm 10.9.9, `npm pack` produced a 697,613-byte Rust
default tarball, 451 bytes (0.065%) larger than the 697,162-byte package at
the pre-transition `main` commit. The packed Core consumer passed Node ESM,
NodeNext, and Bundler checks and loaded the golden COPC fixture through the
default Rust path.

The comparison covers one Cesium view, one dataset, one software-rendered
browser, and short repeated runs. It does not measure Three.js, physical GPU
memory, or other browsers and devices. Keep the explicit JavaScript path for
the transition release and retain the observed benchmark variability when
reviewing the result.
