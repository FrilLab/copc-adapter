# Playground and GitHub Pages

The static site keeps documentation and the Playground in one GitHub Pages
deployment:

- Documentation: <https://frillab.github.io/copc-adapter/>
- Korean documentation: <https://frillab.github.io/copc-adapter/ko/>
- Interactive Playground: <https://frillab.github.io/copc-adapter/playground/>

The VitePress site owns the repository Pages root. The Playground is built for
the nested `/copc-adapter/playground/` base and is assembled into the same
artifact under `playground/`; deploying either site therefore retains the
other.

The Playground is the public demo: it offers the built-in Autzen or Chicago
dataset, a custom HTTP(S) URL, or a local file. Clicking **Load source** on a
remote source automatically runs the public `probeCopcSource()` check before
streaming, while **Probe source** remains available as an optional diagnostic
check that inspects browser-visible HTTP status, CORS readability, Range
support, COPC detection, point format, size, validation level, and warnings
without creating or replacing a layer. Known incompatibilities disable
**Load source** for that URL until the URL is edited. Unknown checks are shown
as unknown; Load is then an explicit attempt and can still fail. Editing the
URL invalidates any prior probe. Local files bypass the HTTP probe and remain
in the browser. Choose a local file with **Open local COPC file** or drop one
COPC file anywhere on the page; both actions use the existing local loader. The
drop overlay identifies the page as the target, and multiple files are rejected
with a recoverable message. Local Files are read from bounded browser-local
slices and are never uploaded. Ordinary LAS/LAZ files without valid COPC
hierarchy metadata are unsupported; a `.copc.laz` filename alone does not
establish validity.

The Playground follows the OS/browser color scheme by default and includes a
Light/Dark theme toggle in the global header whose choice persists in
`localStorage`. It also supports English, Korean, and Japanese UI localization
(auto-detected from the browser locale or `?lang=en|ko|ja`, with a persistent
header language switcher).

After load, the source panel displays point count, point format, source bounds,
source-provided WKT availability, active backend, and renderer when available.
Bounds remain in source CRS units. The Playground does not infer a CRS,
vertical datum, or height reference from location.

The controls include renderer, backend, color mode, layer opacity, point size,
rendered-point and CPU cache budgets, max nodes, max depth, screen-space error,
maximum render distance, refinement algorithm, Focus Lens, and Cesium clipping.
Constructor changes are
Pending until **Apply changes** replaces the layer successfully. The old layer
stays active if replacement fails, and the camera is preserved when possible.
The rendered-point budget estimates active-view workload, not GPU memory; the
cache budget covers decoded CPU point buffers and is entered in MiB before
conversion to integer bytes. Max nodes limits frontier pressure, max depth
caps hierarchy refinement, lower SSE generally requests finer LoD, and render
distance limits far visibility. Cesium color and
classification changes use the public `getStyle()` and `setStyle()` methods
without replacing the layer. Classification values are LAS codes 0–255; an
empty include list hides every point, excludes apply after includes, and Clear
removes the filter. The published Three.js layer has no runtime style setter,
so its color changes require Apply and classification is disabled. Clear a
Cesium filter before switching to Three.js. The Cesium Focus Lens updates the
active layer, while algorithm changes use Apply. The guide is visual only and
does not crop the point cloud.

Opacity and clipping are runtime settings. Apply sends them to the active layer
without reading or decoding the source again. Opacity accepts 0–1; zero hides
the layer and disables picking. The public npm 0.8.0 setter accepts
`undefined` to clear an override. Playground reset sends its built-in renderer
defaults (Cesium 1, Three.js 0.9) to preserve the current visual behavior.
Clipping accepts an inclusive axis-aligned box or an
intersection of up to six planes in WGS 84 ECEF XYZ metres. It filters drawing
and picking only, not source reads, and is available with Cesium only.

Advanced Attributes exposes Cesium's `all` and `required` standard-field
loading policies. Required mode retains the pending style/filter fields and
any selected pick fields. Playground selects **Rust / WASM** initially and
includes an explicit Rust backend in generated code for its pinned npm 0.8.0
package. To configure Extra Bytes on that release, first select **JavaScript**
in Backend. Dev Viewer uses Extra Bytes with the workspace Rust backend. If a
later style needs a field that was not retained, the style remains unchanged
and the Playground explains which setting to change before reloading. Advanced
Cache exposes the A/E coordinate layout for both renderers. E is compact and
derives Geographic coordinates from ECEF; it omits exact Source XYZ unless
**Retain exact Source XYZ in E** is enabled. That option adds 24 bytes per
cached point, counted against the CPU cache budget. A retains exact Source and
Geographic coordinates at 72 coordinate bytes per point. These settings are
included in safe share links and generated constructor code.
The existing [A/E cache measurement report](benchmarks/issue-324-ecef-cache-layouts.md)
documents retained-storage and representative reuse measurements, along with
their synthetic-trace and worker-memory limits; the Playground makes no
universal speed claim for either layout.

During replacement, the Playground creates a hidden candidate runtime and
keeps the active runtime visible until the candidate loads. A successful swap
then disposes the previous runtime; a failed or superseded candidate is
disposed while the active runtime remains. Cesium replacements may briefly
use two viewer instances.

**Reset to defaults** restores Playground defaults while preserving source
selection. Cesium runtime styles reset through the public setter; constructor
settings remain Pending until Apply. Generated code represents only the last
successfully applied settings and style. It uses public constructor options
and Cesium `setStyle()` calls and compiles against the pinned npm package.
Minimal and Explicit modes are available. Detailed worker, cache, and
benchmark diagnostics remain in the internal Dev Viewer.

Canonical share links include normalized control settings but omit the source
by default. An optional source is included only when it is a query-free
HTTP(S) URL. Credentials, query strings, fragments, local paths, and file
contents are excluded. Opening a link restores settings; a safe included URL
still requires an explicit **Load source** click (or optional **Probe source**).
Settings-only links do not claim a layer is loaded.

HTTP sources must allow browser CORS and usable byte-range requests. The probe
reports evidence available to the browser and preserves the package's response
validation policy; it does not prove remote file authenticity or immutability.
When a browser hides the cause of a failed request, check the URL, host CORS,
Range handling, and access policy. Sources are requested directly without a
proxy or upload. The package card reports the installed adapter version and
origin. Public Pages uses an exact published npm version verified against its
lockfile; workspace source and packed candidates have separate labels in
development and candidate validation.

The release and renderer coverage for every public layer option, host action,
copy mapping, and share policy is recorded in the [Workbench capability
coverage matrix](api/workbench.md#workbench-capability-coverage). It distinguishes the
published npm profile from the current workspace profile and keeps workspace-only
APIs out of public Playground code.

For Playground setup, development, release-candidate validation, and local
Pages builds, see the [Playground README](https://github.com/mors119/copc-adapter/blob/main/apps/playground/README.md).
