# Proposal and Research Status

This index distinguishes completed implementation records from deferred work
and open research. Status applies to the decision or scope recorded in each
document; unresolved limitations remain documented on the linked page.

## Implemented

- [Issue #239: Layer API semantics matrix](issue-239-layer-api.md) — implemented; the issue closed on 2026-10-16.
- [Issue #244: Vertical CRS and geoid-grid decision](issue-244-vertical-crs-geoid-grid.md) — implemented for the documented GTX and NGA EGM2008 subset; other grids and operations remain unsupported.

## Deferred

- [Issue #243: Point-cloud-only EDL research](issue-243-point-cloud-only-edl.md) — production EDL is deferred until a supported per-layer rendering path exists.

## Research

- [Issue #468: Rust-only COPC readiness and release gates](issue-468-rust-only-readiness.md) — evidence, CI gates, and the maintainer GO for the Rust/WASM default transition.
- [Issue #328: Cesium imagery-projected point color](issue-328-cesium-imagery-colorization.md) — technical feasibility was shown; provider rights remain unresolved.
- [Issue #404: Dataset-relative and height-above-ground color semantics](issue-404-relative-and-hag-color-semantics.md) — research recommendation awaiting maintainer review.
