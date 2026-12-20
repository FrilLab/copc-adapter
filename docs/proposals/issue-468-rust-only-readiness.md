# Issue #468: Rust-only COPC readiness and release gates

**Maintainer decision, 2026-12-20.** GO for the [#469](https://github.com/FrilLab/copc-adapter/issues/469)
Rust/WASM default transition within the supported contract recorded below. The
transition retains explicit `copc-js` selection and requires review of #469
before release. This does not approve publication or removal of `copc-js`.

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
