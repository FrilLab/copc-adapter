# Contributing to COPC Adapter

Thank you for helping improve COPC Adapter. Bug reports, documentation
improvements, tests, and focused code changes are welcome.

## Before you start

- Search existing [issues](https://github.com/mors119/copc-adapter/issues) and
  pull requests before opening a new one.
- For a substantial change, open an issue first so the scope and design can be
  discussed.
- Please do not include downloaded sample datasets or generated build output
  in a commit. The repository downloads samples on demand and ignores generated
  artifacts.

## Local setup

Requirements:

- Node.js 20.19 or later in the 20.x line, or 22.12 or later (Vite 8 requirement)
- Rust and the `wasm32-unknown-unknown` target

```bash
rustup target add wasm32-unknown-unknown
npm ci
npm ci --prefix apps/dev-viewer --workspaces=false
npm ci --prefix apps/playground --workspaces=false
```

The root install owns only the Adapter workspace. The Dev Viewer and public
Playground keep separate application lockfiles: the Viewer consumes the local
Adapter package and the Playground consumes the exact published Adapter release.

The viewer tests and examples use the Autzen sample. Download it when needed:

```bash
npm run download-samples -- autzen
mkdir -p apps/dev-viewer/public/samples
cp samples/local/autzen.copc.laz apps/dev-viewer/public/samples/autzen.copc.laz
```

## Development guidelines

Keep changes aligned with the layered architecture described in
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), the correctness model in
[docs/CONFORMANCE.md](docs/CONFORMANCE.md), and the permanent coding rules in
[AGENTS.md](AGENTS.md):

- Keep renderer-neutral COPC streaming and point processing in shared layers.
- Keep engine-specific integration in its renderer adapter. CesiumJS and
  Three.js adapters must not duplicate COPC, hierarchy, or streaming policy.
- Place Rust and TypeScript work according to the ownership boundaries in
  [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).
- Keep external library types behind project-owned interfaces where practical.
- Add or update tests for behavior changes.
- Update the relevant documentation when public behavior, limitations, or
  commands change.

### Dependency maintenance

- Prefer the latest stable security, patch, and compatible minor releases.
  Review major upgrades separately; treat minor updates to `0.x` packages as
  possible breaking changes.
- Preserve exact pins that define a tested runtime or package contract. The
  public Playground stays on its exact published adapter release; candidate
  packages are validated through the isolated pack consumers.
- Exact pins under `tests/environments` are compatibility baselines; change
  them only as a reviewed compatibility or security update, then run the
  corresponding packed-consumer checks.
- Keep each npm installation's lockfile reproducible with `npm ci`. Review
  resolved versions and compatibility evidence before accepting an update.
- Dependabot runs weekly. Its SemVer update-type exclusions defer routine
  major changes and selected `0.x` minor changes; GitHub still creates security
  update pull requests regardless of those update-type exclusions.

## Validation

Run only the checks relevant to the changed area. Documentation-only changes
normally need `git diff --check` and validation of changed Markdown links.

- TypeScript or shared runtime changes:

```bash
npm run typecheck -w @frillab/copc-adapter
npm test -w @frillab/copc-adapter
```

- Rust changes:

```bash
cargo fmt --all -- --check
cargo test --workspace
cargo clippy --workspace --all-targets -- -D warnings
```

- Rust/WASM boundary changes: build for `wasm32-unknown-unknown` in release
  mode and run the relevant integration tests.
- Browser or renderer changes: run the relevant Playwright/browser tests.
- Package or export changes: run the relevant packed-consumer validation,
  such as `npm run test:pack` or `npm run test:pack:three`.
- Backend or CRS contract changes: run the fast conformance suite and, when
  applicable, the integration suite described in
  [docs/CONFORMANCE.md](docs/CONFORMANCE.md).

If a check cannot be run locally, explain why in the pull request.


### CI execution policy

- **CI (Fast):** every pull request, merge queue group and push to main.
  The required `viewer-web` result covers workspace checks, native Rust
  tests/Clippy, Adapter and Dev Viewer unit checks, builds, a focused real
  Cesium browser scenario and the renderer-free packed Core consumer.
  Markdown-only changes skip product jobs; the Pages workflow checks applicable
  documentation changes. Unexpected failures or skips fail the required gate.
- **Full CI:** a daily schedule at 03:30 KST (18:30 UTC) checks the exact main
  SHA against completed Full CI change gates before queueing any heavy jobs.
  An unchanged SHA skips every full test job; API errors fail the gate rather
  than launching tests blindly. A failed attempted SHA is not automatically
  retried on unchanged days. Maintainers can use `workflow_dispatch` for an
  explicit retry or full validation on a selected branch. Scheduling is
  best-effort and can be delayed by GitHub.
- Full validation retains native Rust/WASM golden tests, the complete Node
  suite, four browser shards, a bounded two-minute streaming soak, packed
  Three/Core/Cesium consumer modes, released Playground E2E and direct remote
  smoke evidence. Longer opt-in benchmark and soak commands remain available
  for manual runs; LIMITED remote sources are not recorded as PASS.
- **Security:** secret scanning and dependency review retain their PR/merge
  queue triggers; CodeQL and lockfile audits run weekly on main (also manually),
  even without commits, since new vulnerabilities can appear independently.
- **GitHub Pages:** maintains exact published-package provenance, a targeted
  released Rust/WASM browser smoke for applicable changes, site build and
  automatic deployment from main; the exhaustive Playground suite is in Full CI.

Before any package release, explicitly verify a successful `full-validation`
job on the exact release commit. A skipped unchanged run is not evidence of a
full pass. Full validation is no longer a required PR check; failures discovered
after merge must be investigated before release. Check existing repository
rulesets before merging changes to workflow names or required checks.

### Codecov coverage reports

Full CI collects the two independent coverage reports:

- **Adapter Node:** `full-viewer-fast` invokes
  `npm run coverage:raw -w @frillab/copc-adapter` and uploads
  `packages/adapter/coverage/lcov.info` with flag `adapter-node`.
- **Native Rust:** `full-rust` uses `cargo llvm-cov --workspace --lcov`
  and uploads `target/coverage/rust.lcov` with flag `rust-native`. Rust
  documentation tests remain separate because llvm-cov does not run them by default.

Each report is uploaded once per full execution via GitHub OIDC; no permanent
`CODECOV_TOKEN` is required. Fast CI runs tests without coverage instrumentation,
so coverage reports are not expected on every PR or every commit. Codecov
project/patch checks remain informational.

The [README badge](README.md) displays Codecov's combined result for Adapter
Node and native Rust coverage on the default branch. It is **not** total
application execution coverage: browser E2E, Dev Viewer, Playground, Rust/WASM
and modules not loaded by Node test runners are not measured. The emitted LCOV
files do not establish 0% coverage for unloaded files. The Rust figure covers
native tests, not browser WASM.

## Pull requests

Please keep each pull request focused and include:

- a concise description of the problem and the approach;
- tests or other verification performed;
- documentation updates, when applicable;
- known limitations or follow-up work.

Keep commits small enough to review and use clear, imperative commit messages.
Pull requests should target `main`. A maintainer may ask for changes before
merging.

## Licensing

By submitting a contribution, you agree that it is provided under the
[Apache License 2.0](LICENSE), unless a separate written agreement says
otherwise. Do not submit code or assets that you do not have the right to
contribute, and preserve applicable third-party attribution notices.

Please follow the project's [Code of Conduct](CODE_OF_CONDUCT.md) when
participating.
