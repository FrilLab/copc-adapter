import type {
  CopcCesiumLayer,
  CopcCesiumPointStyle,
  CopcCesiumPointStyleUpdate,
  CopcPointInspection,
  CopcSourceProbeResult,
  RefinementAlgorithm,
  RefinementFocus,
  TerrainHeightAlignmentEstimate,
} from "@frillab/copc-adapter/cesium";
import { loadGtxGeoidGrid, loadNgaEgm2008Grid } from "@frillab/copc-adapter";
import {
  formatUiNumber,
  mountSegmentedControl,
  mountSlider,
  type UiSegmentOption,
} from "../../shared/ui-controls";
import {
  NPM_0_8_0_CAPABILITIES,
  PLAYGROUND_0_8_0_RUNTIME_CAPABILITIES,
  NPM_0_8_0_MANIFEST,
  getOptionDefinition,
} from "../../shared/schema/index.ts";
import {
  applySchemaRuntimeOperations,
  createWorkbenchConfigurationState,
  getChangedWorkbenchOptionIds,
  normalizeWorkbenchOptionValues,
  transitionRendererOptionValues,
} from "../../shared/config/index.ts";
import { mountSchemaOptionPanel } from "../../shared/workbench/SchemaOptionPanel.ts";
import { renderSharedSpecialControl } from "../../shared/workbench/specialControls.ts";
import { mountVerticalGridControl } from "../../shared/workbench/VerticalGridControl.ts";
import {
  createNgaEgm2008ResourceRegistry,
  createPointVerticalReferenceContext,
  describeVerticalGrid,
  getVerticalGridResourceDetails,
} from "../../shared/workbench/verticalGridResource.ts";
import {
  getCurrentTerrainAlignmentResidual,
  getVerticalTransformIdentity,
} from "../../shared/workbench/terrainAlignmentProvenance.ts";
import {
  mountTerrainAlignmentControl,
  type TerrainAlignmentControl,
} from "../../shared/workbench/TerrainAlignmentControl.ts";
import {
  mountWorkbenchLayout,
  mountWorkbenchRightTabs,
} from "../../shared/workbench/WorkbenchLayout.ts";
import {
  createDiagnosticsRefreshLoop,
  createDiagnosticsViewModel,
  displaySourceLabel,
  formatDiagnosticBytes,
  supportsLongTaskObservation,
  type PlaygroundBrowserMeasurements,
  type PlaygroundDiagnosticsContext,
  type PlaygroundLayerDiagnostics,
} from "./diagnostics";
import {
  generateIntegrationCode,
  generateIntegrationCodeResult,
  isPotentiallySensitiveSource,
  PLAYGROUND_INSTALL_COMMANDS,
  type IntegrationCodeConfig,
  type IntegrationCodeOptions,
} from "./integrationCode";
import { mountIntegrationCodePanel } from "../../shared/codegen/IntegrationCodePanel.ts";
import {
  mountDiagnosticSections,
  type DiagnosticSectionDefinition,
} from "../../shared/diagnostics/DiagnosticSections.ts";
import { mountPointPopover } from "../../shared/inspection/PointPopover.ts";
import {
  createPlaygroundRuntime,
  type CesiumLayerFactory,
  type PlaygroundBackend,
  type PlaygroundCameraState,
  type PlaygroundCameraView,
  type PlaygroundColorMode,
  type PlaygroundRenderer,
  type PlaygroundRuntime,
  type PlaygroundSnapshot,
  type PlaygroundSource,
} from "./rendererRuntime";
import {
  defaultPlaygroundRefinementConfig,
  type PlaygroundFocusMode,
  type PlaygroundRefinementConfig,
} from "./refinementConfig";
import { mountFollowCursorTracker } from "../../shared/workbench/followCursor.ts";
import {
  mountCopcFileDropTarget,
  processLocalCopcFile,
} from "../../shared/workbench/copcFileDrop.ts";
import { appendClassificationCode, LAS_1_4_CLASSIFICATION_CATALOG } from "../../shared/workbench/lasClassification.ts";
import {
  defaultPlaygroundUrlConfig,
  readPlaygroundUrlConfig,
  writePlaygroundUrlConfig,
  type PlaygroundUrlConfig,
} from "./playgroundUrlConfig";
import {
  buildPlaygroundApplicationPlan,
  clonePlaygroundConfig,
  hasConstructorChanges,
  normalizeClassificationFilter,
  parseClassificationCodes,
  validatePlaygroundConfig,
} from "./playgroundConfig";
import { createThemeController, type ResolvedTheme } from "../../shared/theme.ts";
import {
  createLocaleController,
  LOCALE_LABELS,
  SUPPORTED_LOCALES,
  type Locale,
} from "../../shared/i18n/index.ts";
import "./style.css";
import "../../shared/workbench/workbench.css";

const i18n = createLocaleController();

const verticalGridResources = createNgaEgm2008ResourceRegistry(
  loadNgaEgm2008Grid,
  loadGtxGeoidGrid,
);

const app = document.querySelector<HTMLDivElement>("#app");
if (!app) throw new Error("The Playground application root is missing.");

const WORKBENCH_COLOR_MODES = new Set<PlaygroundColorMode>([
  "fixed",
  "rgb",
  "elevation",
  "intensity",
  "classification",
]);

function isWorkbenchColorMode(value: string): value is PlaygroundColorMode {
  return WORKBENCH_COLOR_MODES.has(value as PlaygroundColorMode);
}

const PLAYGROUND_HEALTH_SECTIONS = [
  {
    id: "playground-health-runtime",
    title: "Runtime status",
    initiallyOpen: true,
    fields: [
      { key: "lifecycle", label: "Layer lifecycle", id: "diagnostic-status" },
      { key: "renderedPoints", label: "Rendered points", id: "diagnostic-points" },
      { key: "renderedNodes", label: "Rendered nodes", id: "diagnostic-nodes" },
      { key: "selectedNodes", label: "Selected nodes", id: "diagnostic-selected" },
      { key: "updateCount", label: "Streaming updates", id: "diagnostic-update-count" },
    ],
  },
  {
    id: "playground-health-range",
    title: "HTTP Range activity",
    fields: [
      { key: "rangeRequests", label: "Range requests", id: "diagnostic-range-requests" },
      { key: "rangeBytes", label: "Transferred bytes, latest update", id: "diagnostic-range-bytes" },
      { key: "rangeDuration", label: "Range duration, latest update", id: "diagnostic-range-duration" },
    ],
  },
  {
    id: "playground-health-processing",
    title: "Processing and browser timings",
    fields: [
      { key: "updateDuration", label: "Update duration, latest update", id: "diagnostic-update-duration" },
      { key: "selectionDuration", label: "Node selection, latest update", id: "diagnostic-selection-duration" },
      { key: "decodeDuration", label: "Decode duration, latest update", id: "diagnostic-decode-duration" },
      { key: "preparationDuration", label: "Point preparation", id: "diagnostic-preparation-duration" },
      { key: "crsDuration", label: "CRS transform", id: "diagnostic-crs-duration" },
      { key: "rendererDuration", label: "Renderer preparation", id: "diagnostic-renderer-duration" },
      { key: "renderInterval", label: "Observed render interval", id: "diagnostic-render-interval" },
      { key: "renderCadence", label: "Approximate observed render cadence", id: "diagnostic-render-cadence" },
      { key: "loadElapsed", label: "Load initiated to adapter completion", id: "diagnostic-load-time" },
      { key: "firstVisible", label: "First points observed", id: "diagnostic-first-visible" },
      { key: "longestLongTask", label: "Longest observed browser Long Task", id: "diagnostic-long-task" },
    ],
  },
  {
    id: "playground-health-resources",
    title: "Cache and workers",
    fields: [
      { key: "cacheBytes", label: "CPU cache bytes", id: "diagnostic-cache-bytes" },
      { key: "cacheBudget", label: "CPU cache budget", id: "diagnostic-cache-budget" },
      { key: "cacheEntries", label: "Cached nodes", id: "diagnostic-cache-entries" },
      { key: "cacheActivity", label: "Cache hits, misses, evictions", id: "diagnostic-cache-hits" },
      { key: "cacheEvictions", label: "Evicted bytes", id: "diagnostic-cache-evictions" },
      { key: "workerSummary", label: "Worker state", id: "diagnostic-worker" },
      { key: "workerDetails", label: "Worker jobs", id: "diagnostic-worker-details" },
    ],
  },
  {
    id: "playground-health-vertical-reference",
    title: "Vertical reference and transform provenance",
    fields: [
      { key: "sourceVerticalCrs", label: "Source vertical CRS" },
      { key: "sourceHeightKind", label: "Source height kind" },
      { key: "sourceVerticalUnits", label: "Source vertical units" },
      { key: "verticalTransform", label: "Applied datum transform" },
      { key: "verticalGridCoverage", label: "Grid coverage and digest" },
      { key: "manualHeightOffset", label: "Manual heightOffsetMeters" },
      { key: "terrainResidual", label: "Terrain residual (visual only)" },
    ],
  },
] satisfies readonly DiagnosticSectionDefinition[];

const PLAYGROUND_DATA_SECTIONS = [
  {
    id: "playground-data-hierarchy",
    title: "Hierarchy and coverage",
    initiallyOpen: true,
    fields: [
      { key: "selectedPointCost", label: "Estimated selected points", id: "diagnostic-selected-point-cost" },
      { key: "visibleLevels", label: "Visible levels", id: "diagnostic-lod" },
      { key: "hierarchyRequests", label: "Hierarchy requests", id: "diagnostic-hierarchy-requests" },
      { key: "hierarchyBytes", label: "Hierarchy bytes", id: "diagnostic-hierarchy-bytes" },
      { key: "hierarchyCache", label: "Hierarchy page cache", id: "diagnostic-hierarchy-cache" },
      { key: "transitionSummary", label: "Coverage transitions", id: "diagnostic-transition" },
    ],
  },
  {
    id: "playground-data-refinement",
    title: "Refinement and budget",
    fields: [
      { key: "configuredBudget", label: "Configured point budget", id: "diagnostic-budget" },
      { key: "maxScreenSpaceError", label: "Active maximum screen-space error", id: "diagnostic-sse" },
      { key: "acceptedRefinements", label: "Accepted refinements", id: "diagnostic-accepted-refinements" },
      { key: "rejectedRefinements", label: "Rejected by node / point budget", id: "diagnostic-refinements" },
      { key: "refinementAlgorithm", label: "Refinement algorithm", id: "diagnostic-algorithm" },
      { key: "focusState", label: "Focus Lens", id: "diagnostic-focus" },
      { key: "focusCandidates", label: "Focus candidates", id: "diagnostic-focus-candidates" },
      { key: "focusRefinements", label: "Focus-influenced refinements", id: "diagnostic-focus-refinements" },
    ],
  },
] satisfies readonly DiagnosticSectionDefinition[];

app.innerHTML = `
  <div class="playground-shell">
    <main class="workbench" aria-label="COPC Adapter Playground">
      <aside class="side-panel source-panel" id="source-panel" aria-labelledby="source-heading">
        <div class="source-section-header">
          <h1 id="source-heading">Source</h1>
        </div>
        <label class="ui-field" for="remote-source"><span id="remote-source-label">Dataset</span>
          <select id="remote-source">
            <option value="autzen">Autzen Stadium · Oregon</option>
            <option value="chicago">Chicago Downtown</option>
            <option value="custom">Custom URL</option>
          </select>
        </label>
        <div class="custom-url-group" id="custom-url-group" hidden>
          <label class="ui-field" for="custom-url"><span id="custom-url-label">COPC URL</span>
            <input id="custom-url" type="url" placeholder="https://host.example/area.copc.laz" autocomplete="url" spellcheck="false" aria-describedby="url-help">
          </label>
          <p class="field-help" id="url-help">Requires browser CORS and HTTP Range support. Requested directly.</p>
        </div>
        <div class="source-actions">
          <button class="ui-btn ui-btn--primary source-load" id="load-remote" type="button">Load source</button>
          <button class="ui-btn" id="probe-source" type="button" title="Inspect HTTP status, CORS, Range support, and COPC metadata without loading">Probe source</button>
        </div>
        <p class="source-inline-feedback ui-status" id="source-inline-feedback" data-status="unknown" role="status" aria-live="polite">Ready to stream directly in your browser.</p>
        <label class="file-picker" for="copc-file">
          <span class="source-symbol" aria-hidden="true">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" x2="12" y1="3" y2="15"/></svg>
          </span>
          <span class="file-picker__copy">
            <strong id="local-file-title">Open local COPC file</strong>
            <span id="local-file-subtitle">Choose or drop .copc.laz anywhere — stays local</span>
          </span>
          <input id="copc-file" type="file" accept=".copc.laz,.laz,.copc,application/octet-stream">
        </label>
        <details class="source-help ui-disclosure">
          <summary id="source-about-summary">About supported sources</summary>
          <p id="source-about-body">HTTP sources must support byte ranges and browser CORS. Local files stay in this browser. Ordinary LAS/LAZ files without COPC hierarchy are unsupported.</p>
        </details>
        <p class="source-status ui-status" id="source-status" data-status="unknown" role="status" aria-live="polite">Waiting for a source</p>
        <p class="source-probe ui-status" id="source-probe" role="status" aria-live="polite">Load a source directly, or run Probe source to inspect HTTP Range and COPC metadata first.</p>
        <dl class="source-probe-details" id="source-probe-details" aria-label="Source probe details" hidden>
          <div><dt data-i18n="probe.field.reachable">Reachable</dt><dd id="probe-reachable">Unknown</dd></div>
          <div><dt data-i18n="probe.field.httpStatus">HTTP status</dt><dd id="probe-http-status">Unavailable</dd></div>
          <div><dt data-i18n="probe.field.partialStatus">Range response status</dt><dd id="probe-partial-status">Unavailable</dd></div>
          <div><dt data-i18n="probe.field.cors">CORS readable</dt><dd id="probe-cors">Unknown</dd></div>
          <div><dt data-i18n="probe.field.range">HTTP Range</dt><dd id="probe-range">Unknown</dd></div>
          <div><dt data-i18n="probe.field.copc">COPC</dt><dd id="probe-copc">Unknown</dd></div>
          <div><dt data-i18n="probe.field.pointFormat">Point format</dt><dd id="probe-point-format">Unavailable</dd></div>
          <div><dt data-i18n="probe.field.resourceSize">Resource size</dt><dd id="probe-resource-size">Unavailable</dd></div>
          <div><dt data-i18n="probe.field.validation">Validation</dt><dd id="probe-validation">Unavailable</dd></div>
        </dl>
        <p class="source-probe-warning" id="source-probe-warning" role="status" aria-live="polite" hidden></p>
        <section class="metadata-summary" id="metadata-summary" aria-label="Loaded dataset metadata" hidden>
          <h2 id="metadata-heading">Loaded dataset</h2>
          <dl>
            <div><dt data-i18n="metadata.pointCount">Total points</dt><dd id="metadata-point-count">Not available</dd></div>
            <div><dt data-i18n="metadata.pointFormat">Point format</dt><dd id="metadata-point-format">Not available</dd></div>
            <div><dt data-i18n="metadata.bounds">Bounds</dt><dd id="metadata-bounds">Not available</dd></div>
            <div><dt data-i18n="metadata.crs">CRS metadata</dt><dd id="metadata-crs">Not available</dd></div>
            <div><dt data-i18n="metadata.crsUnits">CRS units</dt><dd id="metadata-crs-units">Not available</dd></div>
            <div><dt data-i18n="metadata.crsDiagnostic">CRS diagnostic</dt><dd id="metadata-crs-diagnostic">Not available</dd></div>
            <div><dt data-i18n="metadata.backend">Active backend</dt><dd id="metadata-backend">Not available</dd></div>
            <div><dt data-i18n="metadata.renderer">Active renderer</dt><dd id="metadata-renderer">Not available</dd></div>
          </dl>
        </section>
      </aside>

      <section class="viewer-column" id="viewer-column" aria-labelledby="viewer-heading">
        <div class="viewer-toolbar">
          <div class="viewer-title"><h2 id="viewer-heading">Cesium</h2><span class="viewer-subtitle" id="viewer-subtitle">Viewport</span></div>
          <div class="camera-controls"><span class="control-label" id="camera-label">Camera</span><div id="camera-control"></div></div>
        </div>
        <div class="viewer-frame" id="viewer-frame">
          <div id="cesium-container" role="region" aria-label="Interactive Cesium point cloud viewport"></div>
          <div class="focus-guide" id="focus-guide" hidden><button class="focus-guide-handle" id="focus-guide-handle" type="button" aria-label="Move focus lens"><span aria-hidden="true"></span></button></div>
          <div class="scene-overlay"><span class="scene-coordinate">3D · COPC</span></div>
          <div class="stream-hud" id="stream-hud" aria-live="polite">
            <span class="hud-status"><i class="live-dot muted" id="hud-dot" aria-hidden="true"></i><span id="hud-state">Waiting</span></span>
            <span><b id="hud-points">0</b> <span id="hud-points-unit">points</span></span>
            <span><b id="hud-nodes">0</b> <span id="hud-nodes-unit">nodes</span></span>
          </div>
        </div>
        <div class="viewer-footer"><p class="viewer-caption" id="viewer-caption">Select a source and click Load source to start streaming.</p><span class="renderer-badge" id="renderer-badge">Cesium</span></div>
      </section>

      <aside class="side-panel config-panel" id="config-panel" aria-label="Point cloud controls">
        <div id="shared-schema-controls" class="schema-controls" aria-label="Adapter configuration options"></div>
        <details class="schema-control-section terrain-provider-settings" open>
          <summary id="terrain-provider-heading">Terrain provider</summary>
          <label class="ui-field" for="terrain-provider-url" id="terrain-provider-url-label"><span>Quantized-mesh service root</span>
            <input id="terrain-provider-url" type="url" placeholder="https://host.example/terrain" autocomplete="off" spellcheck="false">
          </label>
          <p class="control-hint" id="terrain-provider-hint">Cesium only. Apply changes to load this provider in the Playground-owned Viewer. Leave blank for ellipsoid-only mode. Terrain alignment is visual placement, not geoid accuracy.</p>
        </details>
        <details class="schema-control-section classification-controls" open>
          <summary id="classification-heading"><span id="classification-heading-text">Classification filter</span><span class="active-filter" id="classification-active">No filter</span></summary>
          <label class="ui-field ui-field--inline focus-checkbox" for="classification-include-enabled"><input id="classification-include-enabled" type="checkbox"><span id="classification-include-enabled-text">Use include list</span></label>
          <label class="ui-field" for="classification-include"><span id="classification-include-label">Include codes (0–255)</span>
            <input id="classification-include" type="text" inputmode="numeric" placeholder="e.g. 2, 6">
          </label>
          <label class="ui-field ui-field--inline focus-checkbox" for="classification-exclude-enabled"><input id="classification-exclude-enabled" type="checkbox"><span id="classification-exclude-enabled-text">Use exclude list</span></label>
          <label class="ui-field" for="classification-exclude"><span id="classification-exclude-label">Exclude codes (0–255)</span>
            <input id="classification-exclude" type="text" inputmode="numeric" placeholder="e.g. 7, 18">
          </label>
          <label class="ui-field" for="classification-catalog"><span id="classification-catalog-label">Standard LAS 1.4 catalog</span>
            <select id="classification-catalog"><option value="">Choose a standard class…</option></select>
          </label>
          <div class="classification-actions">
            <button class="ui-btn ui-btn--sm" id="classification-add-include" type="button" disabled>Add to include</button>
            <button class="ui-btn ui-btn--sm" id="classification-add-exclude" type="button" disabled>Add to exclude</button>
          </div>
          <p class="control-hint" id="classification-catalog-hint">Catalog names are standard LAS 1.4 classes, not verified values in the selected source. Numeric entry remains available for user-defined and other codes.</p>
          <div class="classification-actions">
            <button class="ui-btn ui-btn--sm" id="apply-classification" type="button" disabled>Apply filter</button>
            <button class="ui-btn ui-btn--sm" id="clear-classification" type="button" disabled>Clear filter</button>
          </div>
          <p class="control-hint" id="classification-help">An empty include list hides all points. Classification styling is available only on an active Cesium layer.</p>
          <p class="control-error" id="classification-error" role="status" aria-live="polite" hidden></p>
          <p class="control-error" id="style-error" role="status" aria-live="polite" hidden></p>
        </details>
        <details class="schema-control-section focus-section" open>
          <summary id="focus-heading">Focus Lens</summary>
          <label class="ui-field" for="focus-mode"><span id="focus-mode-label">Focus mode</span>
            <select id="focus-mode">
              <option value="auto-center">Auto center</option>
              <option value="center-boost">Center boost</option>
              <option value="pinned">Pinned</option>
            </select>
          </label>
          <p class="control-hint" id="focus-algorithm-hint">Algorithm changes apply by reloading the layer. Focus changes update the active layer.</p>
          <label class="ui-field ui-field--inline focus-checkbox" for="focus-enabled"><input id="focus-enabled" type="checkbox"><span id="focus-enabled-text">Focus enabled</span></label>
          <label class="ui-field ui-field--inline focus-checkbox" for="focus-follow-cursor"><input id="focus-follow-cursor" type="checkbox"><span id="focus-follow-cursor-text">Follow Cursor</span></label>
          <div class="focus-position-controls" id="focus-position-controls">
            <label class="ui-field" for="focus-x">X (0–1) <input id="focus-x" type="number" min="0" max="1" step="0.01" inputmode="decimal"></label>
            <label class="ui-field" for="focus-y">Y (0–1) <input id="focus-y" type="number" min="0" max="1" step="0.01" inputmode="decimal"></label>
            <button class="ui-btn ui-btn--sm" id="focus-reset" type="button">Reset center</button>
          </div>
          <div class="slider-control" id="focus-radius-control"></div>
          <div class="slider-control" id="focus-bias-control"></div>
          <label class="ui-field ui-field--inline focus-checkbox" for="focus-show-guide"><input id="focus-show-guide" type="checkbox"><span id="focus-show-guide-text">Show guide</span></label>
          <p class="control-hint" id="focus-help">Focus prioritizes LoD refinement near this screen-space region; it does not crop the point cloud.</p>
          <p class="focus-config-warning" id="focus-config-warning" role="status" aria-live="polite" hidden></p>
        </details>
      </aside>
      <div class="config-footer" id="config-footer">
        <p class="config-state" id="config-state" data-dirty="false" role="status" aria-live="polite">No layer is active. Settings apply when a source is loaded.</p>
        <p class="control-error" id="config-validation" role="status" aria-live="polite" hidden></p>
        <div class="config-actions">
          <button class="ui-btn ui-btn--primary source-load" id="apply-changes" type="button" disabled>Apply changes</button>
          <button class="ui-btn" id="reset-defaults" type="button">Reset to defaults</button>
        </div>
      </div>
    </main>

    <section class="below-viewer" id="below-viewer" aria-label="Source and point details">
      <section class="diagnostics-card diagnostics-dashboard" aria-label="Runtime health">
        <div class="diagnostics-title-row">
          <div><h2 id="diagnostics-health-heading">Runtime health</h2></div>
          <span class="summary-state" id="diagnostic-summary" aria-live="polite">Waiting for a source</span>
        </div>
        <p class="diagnostic-context" id="diagnostic-context">Load a source to see active configuration and measurements.</p>
        <div id="diagnostic-health-content"></div>
      </section>
      <div id="generated-code-card-mount"></div>
    </section>
    <footer class="statusbar"><span id="footer-status">Ready · No source loaded</span><span id="footer-privacy-note">Client-side · No upload</span></footer>
  </div>
`;

const byId = <T extends HTMLElement>(id: string): T => {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Missing Playground element #${id}.`);
  return element as T;
};

function sameSource(left: PlaygroundSource, right: PlaygroundSource): boolean {
  if (typeof left === "string" || typeof right === "string") {
    return typeof left === "string" && typeof right === "string" && left === right;
  }
  return left === right;
}

const integrationCodePanel = mountIntegrationCodePanel({
  target: byId<HTMLElement>("generated-code-card-mount"),
  summary: "Public API · v" + __ADAPTER_VERSION__,
  intro: "Copy a runnable starting point for the last successfully applied Playground settings.",
  createShareLink: (includeSource) => createShareUrl(includeSource),
  onStateChange: () => updateIntegrationExample(),
});

const playgroundShell = app.querySelector<HTMLElement>(".playground-shell")!;
const oldWorkbench = app.querySelector<HTMLElement>(".workbench")!;
const belowViewer = byId<HTMLElement>("below-viewer");
const sourcePanel = byId<HTMLElement>("source-panel");
const viewerColumn = byId<HTMLElement>("viewer-column");
const configPanel = byId<HTMLElement>("config-panel");
const configFooter = byId<HTMLElement>("config-footer");
const workbenchLeft = document.createElement("aside");
workbenchLeft.id = "workbench-controls";
const workbenchLeftScroll = document.createElement("div");
workbenchLeftScroll.className = "workbench-controls-scroll";
const workbenchRight = document.createElement("aside");
workbenchRight.id = "workbench-details";
workbenchRight.setAttribute("aria-label", "Workbench details");
const codeTabPanel = document.createElement("section");
const sourceTabPanel = document.createElement("section");
const healthTabPanel = document.createElement("section");
const dataTabPanel = document.createElement("section");
const generatedCodeCard = belowViewer.querySelector<HTMLElement>(".generated-code-card")!;
const diagnosticCard = belowViewer.querySelector<HTMLElement>(".diagnostics-dashboard")!;
const dataDiagnosticsCard = document.createElement("section");
dataDiagnosticsCard.className = "diagnostics-card";
dataDiagnosticsCard.setAttribute("aria-label", "Dataset and streaming analysis");
codeTabPanel.append(generatedCodeCard);
sourceTabPanel.append(
  byId("source-status"),
  byId("source-probe"),
  byId("source-probe-details"),
  byId("source-probe-warning"),
  byId("metadata-summary"),
);
workbenchLeftScroll.append(sourcePanel, configPanel);
workbenchLeft.append(workbenchLeftScroll, configFooter);
healthTabPanel.append(diagnosticCard);
dataTabPanel.append(dataDiagnosticsCard);
const healthDiagnostics = mountDiagnosticSections(
  diagnosticCard.querySelector<HTMLElement>("#diagnostic-health-content")!,
  PLAYGROUND_HEALTH_SECTIONS,
  { sectionClassName: "workbench-diagnostic-section diagnostic-details" },
);
const dataDiagnostics = mountDiagnosticSections(
  dataDiagnosticsCard,
  PLAYGROUND_DATA_SECTIONS,
  { sectionClassName: "workbench-diagnostic-section diagnostic-details" },
);
const rightTabs = mountWorkbenchRightTabs({
  target: workbenchRight,
  tabs: [
    { tab: "code", label: "Code", panel: codeTabPanel },
    { tab: "source", label: "Source", panel: sourceTabPanel },
    { tab: "health", label: "Health", panel: healthTabPanel },
    { tab: "data", label: "Data", panel: dataTabPanel },
  ],
});

const headerBrand = document.createElement("a");
headerBrand.className = "brand";
headerBrand.href = import.meta.env.BASE_URL;
headerBrand.setAttribute("aria-label", "COPC Adapter Playground home");
headerBrand.innerHTML = [
  '<span class="brand-mark" aria-hidden="true">',
  '  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><polyline points="3.29 7 12 12 20.71 7"/><line x1="12" x2="12" y1="22" y2="12"/></svg>',
  "</span>",
  '<span class="brand-copy"><strong>COPC Adapter</strong><span class="brand-badge">Playground</span></span>',
].join("");

const docsLink = document.createElement("a");
docsLink.className = "docs-link";
docsLink.href = "https://frillab.github.io/copc-adapter/";
docsLink.innerHTML =
  '<span id="header-docs-text">Docs</span><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 17 17 7"/><path d="M7 7h10v10"/></svg>';

const localeSelect = document.createElement("select");
localeSelect.id = "locale-select";
localeSelect.className = "locale-select";
localeSelect.setAttribute("aria-label", i18n.t("header.languageAria"));
for (const code of SUPPORTED_LOCALES) {
  localeSelect.add(new Option(LOCALE_LABELS[code], code));
}
localeSelect.value = i18n.getLocale();
localeSelect.addEventListener("change", () => {
  i18n.setLocale(localeSelect.value as Locale);
});

const SUN_ICON =
  '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/></svg>';
const MOON_ICON =
  '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>';

const themeToggle = document.createElement("button");
themeToggle.id = "theme-toggle";
themeToggle.type = "button";
themeToggle.className = "ui-btn ui-btn--ghost theme-toggle";
const syncThemeToggle = (resolved: ResolvedTheme): void => {
  const isDark = resolved === "dark";
  themeToggle.innerHTML = isDark ? SUN_ICON : MOON_ICON;
  const label = isDark ? i18n.t("header.themeToLight") : i18n.t("header.themeToDark");
  themeToggle.setAttribute("aria-label", label);
  themeToggle.title = label;
};
const themeController = createThemeController({
  onChange: (resolved) => syncThemeToggle(resolved),
});
themeToggle.addEventListener("click", () => {
  themeController.toggle();
});

const workbenchStatus = byId<HTMLElement>("footer-status").closest<HTMLElement>("footer")!;
const workbenchLayout = mountWorkbenchLayout({
  root: playgroundShell,
  headerStart: headerBrand,
  headerEnd: [docsLink, localeSelect, themeToggle],
  provenance: `${__ADAPTER_SOURCE__} ${__ADAPTER_VERSION__} / Playground`,
  provenanceId: "package-source",
  leftPanel: workbenchLeft,
  viewport: viewerColumn,
  rightPanel: workbenchRight,
  status: workbenchStatus,
  leftLabel: i18n.t("workbench.leftLabel"),
  rightLabel: i18n.t("workbench.rightLabel"),
});
oldWorkbench.remove();
belowViewer.remove();

const viewport = byId<HTMLDivElement>("cesium-container");
const sourceStatus = byId<HTMLElement>("source-status");
const sourceInlineFeedback = byId<HTMLElement>("source-inline-feedback");
const sourceProbe = byId<HTMLElement>("source-probe");
const remoteSelect = byId<HTMLSelectElement>("remote-source");
const customUrlGroup = byId<HTMLElement>("custom-url-group");
const customUrlInput = byId<HTMLInputElement>("custom-url");
const probeSourceButton = byId<HTMLButtonElement>("probe-source");
const remoteLoadButton = byId<HTMLButtonElement>("load-remote");
const fileInput = byId<HTMLInputElement>("copc-file");
const rendererHeading = byId<HTMLHeadingElement>("viewer-heading");
const rendererBadge = byId<HTMLElement>("renderer-badge");
const viewerCaption = byId<HTMLElement>("viewer-caption");
const statusFooter = byId<HTMLElement>("footer-status");
const viewerFrame = byId<HTMLDivElement>("viewer-frame");
const pointPopover = mountPointPopover(viewerFrame);
const focusGuide = byId<HTMLDivElement>("focus-guide");
const focusGuideHandle = byId<HTMLButtonElement>("focus-guide-handle");
const focusModeSelect = byId<HTMLSelectElement>("focus-mode");
const focusFollowCursorInput = byId<HTMLInputElement>("focus-follow-cursor");
const focusEnabledInput = byId<HTMLInputElement>("focus-enabled");
const focusShowGuideInput = byId<HTMLInputElement>("focus-show-guide");
const focusXInput = byId<HTMLInputElement>("focus-x");
const focusYInput = byId<HTMLInputElement>("focus-y");
const focusPositionControls = byId<HTMLDivElement>("focus-position-controls");
const focusConfigWarning = byId<HTMLElement>("focus-config-warning");
const configState = byId<HTMLElement>("config-state");
const terrainProviderUrlInput = byId<HTMLInputElement>("terrain-provider-url");
const applyChangesButton = byId<HTMLButtonElement>("apply-changes");
const configValidation = byId<HTMLElement>("config-validation");
const classificationIncludeInput = byId<HTMLInputElement>("classification-include");
const classificationExcludeInput = byId<HTMLInputElement>("classification-exclude");
const classificationActive = byId<HTMLElement>("classification-active");
const classificationError = byId<HTMLElement>("classification-error");
const classificationCatalog = byId<HTMLSelectElement>("classification-catalog");
const classificationAddInclude = byId<HTMLButtonElement>("classification-add-include");
const classificationAddExclude = byId<HTMLButtonElement>("classification-add-exclude");
for (const item of LAS_1_4_CLASSIFICATION_CATALOG) {
  classificationCatalog.add(new Option(`${item.code} · ${item.label}`, String(item.code)));
}
const styleError = byId<HTMLElement>("style-error");
const applyClassificationButton = byId<HTMLButtonElement>("apply-classification");
const clearClassificationButton = byId<HTMLButtonElement>("clear-classification");
const metadataSummary = byId<HTMLElement>("metadata-summary");
const probeDetails = byId<HTMLElement>("source-probe-details");
const probeWarning = byId<HTMLElement>("source-probe-warning");
const parsedUrlConfig = readPlaygroundUrlConfig(
  new URLSearchParams(window.location.search),
);
const shareSourceFromUrl = parsedUrlConfig.sourceUrl;
if (parsedUrlConfig.warning) integrationCodePanel.setStatus(parsedUrlConfig.warning);
let pendingConfig: IntegrationCodeConfig = {
  ...clonePlaygroundConfig(parsedUrlConfig.config),
  refinementConfig: {
    ...parsedUrlConfig.refinementConfig,
    center: { ...parsedUrlConfig.refinementConfig.center },
  },
};
terrainProviderUrlInput.value = pendingConfig.terrainUrl;
// The focus controls build one synchronous edit before committing it back to the
// canonical pending configuration through updatePendingConfig/applyFocusSettings.
let refinementConfig: PlaygroundRefinementConfig = pendingConfig.refinementConfig;
let followPointerCenter = { ...pendingConfig.refinementConfig.center };
let focusModeBeforeFollow: PlaygroundFocusMode = refinementConfig.focusMode === "follow-pointer"
  ? "pinned"
  : refinementConfig.focusMode;
let focusDragPointerId: number | undefined;
let focusDragOffset = { x: 0, y: 0 };
let pendingDragCenter: { x: number; y: number } | undefined;
let dragFocusFrame: number | undefined;
let dragFocusTimer: number | undefined;
let lastDragFocusUpdateAt = 0;
let focusConfigSyncTimer: number | undefined;
let sourceSelectionGeneration = 0;
let probeGeneration = 0;
let probeController: AbortController | undefined;
let activeProbePending = false;
let loadGeneration = 0;
let activeLoadPending = false;
let activeRuntimeOperationPending = false;
let appliedSource: PlaygroundSource | undefined;
let activeSourceName = "";
let activeRuntime: PlaygroundRuntime | undefined;
let activeRuntimeHost: HTMLDivElement | undefined;
let pendingRuntime: PlaygroundRuntime | undefined;
let pendingRuntimeHost: HTMLDivElement | undefined;
let activeRuntimeReady = false;
let terrainAlignmentControl: TerrainAlignmentControl | undefined;
const followCursorTracker = mountFollowCursorTracker({
  getTarget: () => activeRuntime?.renderer === "cesium"
    ? activeRuntime.getFocusCanvas()
    : undefined,
  onPosition(position) {
    followPointerCenter = position;
    updateFocusGuidePosition();
    if (!activeRuntimeReady || activeRuntime?.renderer !== "cesium") return;
    const focus = effectiveRefinementFocus(position, activeRuntime.renderer, refinementConfig);
    if (!focus) return;
    try {
      activeRuntime.setRefinementFocus(focus);
    } catch (error) {
      styleError.textContent = `Focus settings were not applied. ${safeErrorText(error)}`;
      styleError.hidden = false;
      followCursorTracker.setEnabled(false);
    }
  },
});
let activeDiagnosticsContext: PlaygroundDiagnosticsContext | undefined;
let browserMeasurements: PlaygroundBrowserMeasurements = {};
let loadInitiatedAt: number | undefined;
let diagnosticsRefreshCleanup: (() => void) | undefined;
let longTaskObserver: PerformanceObserver | undefined;
const defaultIntegrationConfig: IntegrationCodeConfig = {
  ...defaultPlaygroundUrlConfig,
  refinementConfig: {
    ...defaultPlaygroundRefinementConfig,
    center: { ...defaultPlaygroundRefinementConfig.center },
  },
};
let appliedConfig: IntegrationCodeConfig | undefined;
let approvedTerrainAlignmentProvenance: {
  readonly source: PlaygroundSource;
  readonly terrainUrl: string;
  readonly verticalTransformIdentity: symbol | undefined;
  readonly finalHeightOffsetMeters: number;
  readonly residualMeters: number;
} | undefined;
let appliedCodeRevision = 0;
let appliedCodeAt: number | undefined;
let lastAppliedCodeValues: Readonly<Record<string, unknown>> | undefined;
let activeProbeResult: CopcSourceProbeResult | undefined;
let currentProbeSourceUrl: string | undefined;
let currentProbeGeneration: number | undefined;
let currentProbeResult: CopcSourceProbeResult | undefined;
let activePointFormat: number | undefined;
let terrainAlignmentTestProvider = false;
let terrainAlignmentTestPoint: CopcPointInspection | undefined;
let delayNextTerrainTestEstimate = false;
let cameraInteractionVersion = 0;
let layerFactory: CesiumLayerFactory | undefined;
let schemaPanel: ReturnType<typeof mountSchemaOptionPanel> | undefined;
let inactiveExtraDimensions: unknown;
const inactiveRendererOptionValues = new Map<
  string,
  { readonly value: unknown; readonly schemaOnly: boolean }
>();

function playgroundOptionValues(
  config: IntegrationCodeConfig,
): Record<string, unknown> {
  return normalizeWorkbenchOptionValues({
    ...(config as unknown as Readonly<Record<string, unknown>>),
    ...(config.schemaOptionValues ?? {}),
  });
}

function captureWorkbenchConfig(): IntegrationCodeConfig {
  return {
    ...clonePlaygroundConfig(pendingConfig),
    refinementConfig: {
      ...pendingConfig.refinementConfig,
      center: { ...pendingConfig.refinementConfig.center },
    },
  };
}

function cancelPendingApplyForEdit(): void {
  if (!activeLoadPending || !activeRuntimeReady) return;
  loadGeneration += 1;
  releasePendingRuntime();
  activeLoadPending = false;
  updateRemoteLoadState();
  setStatus(`Loaded ${activeSourceName}`, "ready");
}

function updatePendingConfig(
  update: Partial<IntegrationCodeConfig>,
  syncUrl = true,
): void {
  cancelPendingApplyForEdit();
  pendingConfig = {
    ...pendingConfig,
    ...update,
    ...(update.classificationFilter === undefined
      ? {}
      : { classificationFilter: normalizeClassificationFilter(update.classificationFilter) }),
    ...(update.refinementConfig === undefined
      ? {}
      : {
          refinementConfig: {
            ...update.refinementConfig,
            center: { ...update.refinementConfig.center },
          },
        }),
  };
  refinementConfig = pendingConfig.refinementConfig;
  if (syncUrl) writePendingUrlConfig();
  syncPendingControls();
  updateApplyState();
  updateIntegrationExample();
}

focusModeSelect.value = pendingConfig.refinementConfig.focusMode;
focusEnabledInput.checked = pendingConfig.refinementConfig.focusEnabled;
focusShowGuideInput.checked = pendingConfig.refinementConfig.showGuide;
focusXInput.value = String(pendingConfig.refinementConfig.center.x);
focusYInput.value = String(pendingConfig.refinementConfig.center.y);
if (parsedUrlConfig.warning) {
  focusConfigWarning.textContent = parsedUrlConfig.warning;
  focusConfigWarning.hidden = false;
}

for (const eventName of ["pointerdown", "wheel", "keydown", "touchstart"]) {
  viewport.addEventListener(
    eventName,
    () => {
      cameraInteractionVersion += 1;
    },
    { passive: true },
  );
}

type PlaygroundTestCameraView = PlaygroundCameraState;

declare global {
  interface Window {
    __COPC_PLAYGROUND_TEST__?: {
      useCameraResetLayerMock(): void;
      useTerrainAlignmentMock(): void;
      setMockSelectedPoint(point: CopcPointInspection | undefined): void;
      getMockSelectedPoint(): CopcPointInspection | undefined;
      delayNextTerrainEstimate(): void;
      delayNextLoad(): void;
      delayNextZoom(): void;
      failNextLoad(): void;
      failNextStyle(): void;
      failNextMissingAttributeStyle(): void;
      releaseDelayedLoad(): void;
      releaseDelayedZoom(): void;
      getMockDestroyCount(): number;
      getMockZoomCount(): number;
      setCameraView(view: PlaygroundTestCameraView): void;
      getCameraView(): PlaygroundTestCameraView;
      getMockLoadCount(): number;
      getMockStyleUpdateCount(): number;
      getMockStyleUpdate(): CopcCesiumPointStyleUpdate | undefined;
      getMockOpacity(): number | undefined;
      getMockClippingVolume(): Parameters<CopcCesiumLayer["setClippingVolume"]>[0];
      getAppliedConfig(): IntegrationCodeConfig | undefined;
      getPendingConfig(): IntegrationCodeConfig;
      getPickablePointScreenPosition(): { x: number; y: number } | undefined;
      getMockLayerCreateCount(): number;
      getMockLayerHeightOffsetMeters(): number | undefined;
      getMockLayerSettings(): {
        readonly pointSize?: number;
        readonly rangeValidation?: string;
        readonly attributeLoading?: string;
        readonly pointFields?: readonly string[];
        readonly coordinateCacheLayout?: string;
        readonly retainSourceCoordinatesForQueries?: boolean;
        readonly streaming?: {
          readonly motionLookahead?: boolean;
          readonly predictivePrefetch?: boolean;
        };
      } | undefined;
      getMockBackendExtraDimensions(): unknown;
      getMockRefinementAlgorithm(): RefinementAlgorithm | undefined;
      getMockFocusUpdateCount(): number;
      getMockRefinementFocus(): RefinementFocus | undefined;
      getSnapshot(): PlaygroundSnapshot | undefined;
      getCameraInputsEnabled(): boolean | undefined;
      generateIntegrationCode(options: IntegrationCodeOptions): string;
      readUrlConfig(query: string): ReturnType<typeof readPlaygroundUrlConfig>;
      writeUrlConfig(
        config: PlaygroundUrlConfig,
        refinement: PlaygroundRefinementConfig,
        sourceUrl?: string,
      ): string;
    };
  }
}

if (import.meta.env.DEV) {
  let mockLoadCount = 0;
  let mockDestroyCount = 0;
  let mockZoomCount = 0;
  let mockLayerCreateCount = 0;
  let mockLayerHeightOffsetMeters: number | undefined;
  let mockLayerSettings:
    | {
        pointSize?: number;
        rangeValidation?: string;
        attributeLoading?: string;
        pointFields?: string[];
        coordinateCacheLayout?: string;
        retainSourceCoordinatesForQueries?: boolean;
        streaming?: {
          motionLookahead?: boolean;
          predictivePrefetch?: boolean;
        };
      }
    | undefined;
  let mockBackendExtraDimensions: unknown;
  let mockRefinementAlgorithm: RefinementAlgorithm | undefined;
  let mockFocusUpdateCount = 0;
  let mockRefinementFocus: RefinementFocus | undefined;
  let delayNextMockLoad = false;
  let delayNextMockZoom = false;
  let failNextMockLoad = false;
  let failNextMockStyle = false;
  let failNextMissingAttributeStyle = false;
  let mockStyleUpdateCount = 0;
  let mockStyleUpdate: CopcCesiumPointStyleUpdate | undefined;
  let mockOpacity: number | undefined;
  let mockClippingVolume: Parameters<CopcCesiumLayer["setClippingVolume"]>[0];
  let releaseMockLoad: (() => void) | undefined;
  let releaseMockZoom: (() => void) | undefined;
  window.__COPC_PLAYGROUND_TEST__ = {
    useCameraResetLayerMock(): void {
      layerFactory = (options) => {
        mockStyleUpdate = undefined;
        mockLayerCreateCount += 1;
        mockLayerHeightOffsetMeters = options.heightOffsetMeters;
        mockLayerSettings = {
          pointSize: options.pointSize,
          rangeValidation: options.rangeValidation,
          attributeLoading: options.attributeLoading,
          pointFields: options.pointFields ? [...options.pointFields] : undefined,
          coordinateCacheLayout: options.coordinateCacheLayout,
          retainSourceCoordinatesForQueries: options.retainSourceCoordinatesForQueries,
          streaming: {
            motionLookahead: options.streaming?.motionLookahead,
            predictivePrefetch: options.streaming?.predictivePrefetch,
          },
        };
        const configuredBackend = options.backend;
        mockBackendExtraDimensions =
          typeof configuredBackend === "object" && configuredBackend !== null
            ? (configuredBackend as unknown as { configuredExtraDimensions?: unknown })
                .configuredExtraDimensions
            : undefined;
        mockRefinementAlgorithm = options.streaming?.refinementAlgorithm;
        mockRefinementFocus = undefined;
        let mockStyle: CopcCesiumPointStyle = {
          colorMode: options.colorMode ?? "fixed",
        };
        return {
          attachTo(): void {},
          async load(): Promise<void> {
            mockLoadCount += 1;
            await Promise.resolve();
            activeRuntime?.setCameraState({
              longitude: -122.2,
              latitude: 44.1,
              height: 5000,
              heading: 20,
              pitch: -40,
              roll: 0,
            });
            if (delayNextMockLoad) {
              delayNextMockLoad = false;
              await new Promise<void>((resolve) => {
                releaseMockLoad = resolve;
              });
            }
            if (failNextMockLoad) {
              failNextMockLoad = false;
              throw new Error("Injected mock load failure");
            }
          },
          destroy(): void {
            mockDestroyCount += 1;
          },
          setRefinementFocus(focus: RefinementFocus | undefined): void {
            mockFocusUpdateCount += 1;
            mockRefinementFocus = focus
              ? {
                  ...focus,
                  center: { ...focus.center },
                }
              : undefined;
          },
          async zoomTo(): Promise<boolean> {
            mockZoomCount += 1;
            activeRuntime?.setCameraState({
              longitude: -12,
              latitude: 24,
              height: 19_000_000,
              heading: 0,
              pitch: -90,
              roll: 0,
            });
            if (delayNextMockZoom) {
              delayNextMockZoom = false;
              await new Promise<void>((resolve) => {
                releaseMockZoom = resolve;
              });
            }
            return true;
          },
          getSelectedPoint(): CopcPointInspection | undefined {
            return terrainAlignmentTestPoint;
          },
          getSnapshot(): ReturnType<CopcCesiumLayer["getSnapshot"]> {
            return {
              lifecycle: "ready",
              renderedPointCount: 0,
              renderedNodeKeys: [],
              selectedNodeKeys: [],
              performance: {
                visibleLevelRange: undefined,
                refinementAlgorithm: mockRefinementAlgorithm ?? "foveated",
                refinementFocusEnabled: mockRefinementFocus !== undefined,
                focusCandidateCount: mockRefinementFocus ? 2 : 0,
                focusInfluencedRefinementCount: mockRefinementFocus ? 1 : 0,
              },
            } as unknown as ReturnType<CopcCesiumLayer["getSnapshot"]>;
          },
          getMetadata(): undefined {
            return undefined;
          },
          getStyle(): CopcCesiumPointStyle {
            return structuredClone(mockStyle);
          },
          async estimateTerrainHeightAlignment(
            anchor: CopcPointInspection,
            estimateOptions?: { signal?: AbortSignal },
          ): Promise<TerrainHeightAlignmentEstimate> {
            const residual = 2;
            const existingHeightOffsetMeters = options.heightOffsetMeters ?? 0;
            const makeResult = (status: "ready" | "cancelled"): TerrainHeightAlignmentEstimate => ({
              status,
              actionable: status === "ready",
              anchor: {
                ...(anchor.ownerId === undefined ? {} : { ownerId: anchor.ownerId }),
                nodeKey: anchor.nodeKey,
                pointIndex: anchor.pointIndex,
                longitudeDegrees: anchor.longitude,
                latitudeDegrees: anchor.latitude,
                displayedHeightMeters: anchor.height,
                ...(anchor.source ? { source: anchor.source } : {}),
                ...(anchor.classification === undefined ? {} : { classification: anchor.classification }),
              },
              ...(status === "ready" ? {
                terrainHeightMeters: anchor.height + residual,
                proposedOffsetMeters: residual,
                effectiveProposedHeightOffsetMeters: existingHeightOffsetMeters + residual,
              } : {}),
              existingHeightOffsetMeters,
              verticalReference: {
                displayHeightReference: "wgs84-ellipsoidal",
                conversion: "source-declared-ellipsoidal",
              },
              terrainProvider: { type: "FixtureTerrainProvider", hasTileAvailability: true },
              terrainSourceId: "fixture terrain provider",
              sourceId: "fixture COPC source",
              terrainSamplingCalls: status === "ready" ? 1 : 0,
              warnings: [],
              ...(status === "cancelled" ? { rejectionReason: "Terrain estimate cancelled." } : {}),
            });
            if (delayNextTerrainTestEstimate) {
              delayNextTerrainTestEstimate = false;
              return await new Promise((resolve) => {
                estimateOptions?.signal?.addEventListener("abort", () => resolve(makeResult("cancelled")), { once: true });
              });
            }
            return makeResult("ready");
          },
          isTerrainHeightAlignmentEstimateCurrent(estimate: TerrainHeightAlignmentEstimate): boolean {
            const estimatedAnchor = estimate.anchor;
            const selectedAnchor = terrainAlignmentTestPoint;
            return terrainAlignmentTestProvider && estimatedAnchor !== undefined &&
              selectedAnchor !== undefined &&
              estimatedAnchor.ownerId === selectedAnchor.ownerId &&
              estimatedAnchor.nodeKey === selectedAnchor.nodeKey &&
              estimatedAnchor.pointIndex === selectedAnchor.pointIndex;
          },
          setOpacity(opacity: number): void {
            mockOpacity = opacity;
          },
          setClippingVolume(
            volume: Parameters<CopcCesiumLayer["setClippingVolume"]>[0],
          ): void {
            mockClippingVolume = volume;
          },
          setStyle(update: CopcCesiumPointStyleUpdate): void {
            mockStyleUpdateCount += 1;
            if (failNextMissingAttributeStyle) {
              failNextMissingAttributeStyle = false;
              throw new Error(
                'Intensity was not requested; source availability was not checked. Set attributeLoading: "all" or include "intensity" in pointFields before loading.',
              );
            }
            if (failNextMockStyle) {
              failNextMockStyle = false;
              throw new Error("Injected mock style failure");
            }
            mockStyleUpdate = structuredClone(update);
            mockStyle = {
              ...mockStyle,
              ...(update.colorMode === undefined ? {} : { colorMode: update.colorMode }),
              ...(update.classificationFilter === undefined
                ? {}
                : update.classificationFilter === null
                  ? { classificationFilter: undefined }
                  : { classificationFilter: update.classificationFilter }),
            };
            if (mockStyle.classificationFilter === undefined) delete mockStyle.classificationFilter;
          },
          getHierarchyDiagnostics(): undefined {
            return undefined;
          },
          getPointCacheDiagnostics() {
            return {
              cacheByteBudget: 0,
              currentCacheBytes: 0,
              cachedNodeCount: 0,
              hits: 0,
              misses: 0,
              evictionCount: 0,
              bytesEvicted: 0,
              largestCachedEntryBytes: 0,
              prefetchUsefulHitCount: 0,
              prefetchEvictedUnusedCount: 0,
            };
          },
          get boundingSphere(): undefined {
            return undefined;
          },
        } as unknown as ReturnType<CesiumLayerFactory>;
      };
    },
    useTerrainAlignmentMock(): void {
      terrainAlignmentTestProvider = true;
      window.__COPC_PLAYGROUND_TEST__?.useCameraResetLayerMock();
    },
    setMockSelectedPoint(point): void {
      terrainAlignmentTestPoint = point;
      terrainAlignmentControl?.update();
    },
    getMockSelectedPoint(): CopcPointInspection | undefined {
      return terrainAlignmentTestPoint;
    },
    delayNextTerrainEstimate(): void {
      delayNextTerrainTestEstimate = true;
    },
    delayNextLoad(): void {
      delayNextMockLoad = true;
    },
    delayNextZoom(): void {
      delayNextMockZoom = true;
    },
    failNextLoad(): void {
      failNextMockLoad = true;
    },
    failNextStyle(): void {
      failNextMockStyle = true;
    },
    failNextMissingAttributeStyle(): void {
      failNextMissingAttributeStyle = true;
    },
    releaseDelayedLoad(): void {
      releaseMockLoad?.();
      releaseMockLoad = undefined;
    },
    releaseDelayedZoom(): void {
      releaseMockZoom?.();
      releaseMockZoom = undefined;
    },
    getMockLoadCount: () => mockLoadCount,
    getMockStyleUpdateCount: () => mockStyleUpdateCount,
    getMockStyleUpdate: () => mockStyleUpdate === undefined
      ? undefined
      : structuredClone(mockStyleUpdate),
    getMockOpacity: () => mockOpacity,
    getMockClippingVolume: () =>
      mockClippingVolume === undefined ? undefined : structuredClone(mockClippingVolume),
    getAppliedConfig: () => appliedConfig ? structuredClone(appliedConfig) : undefined,
    getPendingConfig: () => structuredClone(pendingConfig),
    getMockLayerCreateCount: () => mockLayerCreateCount,
    getMockLayerHeightOffsetMeters: () => mockLayerHeightOffsetMeters,
    getMockLayerSettings: () =>
      mockLayerSettings ? structuredClone(mockLayerSettings) : undefined,
    getMockBackendExtraDimensions: () => mockBackendExtraDimensions,
    getMockRefinementAlgorithm: () => mockRefinementAlgorithm,
    getMockFocusUpdateCount: () => mockFocusUpdateCount,
    getMockRefinementFocus: () => mockRefinementFocus,
    getMockDestroyCount: () => mockDestroyCount,
    getMockZoomCount: () => mockZoomCount,
    setCameraView(view): void {
      activeRuntime?.setCameraState(view);
    },
    getCameraView(): PlaygroundTestCameraView {
      return (
        activeRuntime?.getCameraState() ?? {
          longitude: 0,
          latitude: 0,
          height: 0,
          heading: 0,
          pitch: 0,
          roll: 0,
        }
      );
    },
    getPickablePointScreenPosition(): { x: number; y: number } | undefined {
      return activeRuntime?.getPickablePointScreenPosition();
    },
    getSnapshot(): PlaygroundSnapshot | undefined {
      return activeRuntime?.getSnapshot();
    },
    getCameraInputsEnabled(): boolean | undefined {
      return activeRuntime?.getCameraInputsEnabled();
    },
    generateIntegrationCode,
    readUrlConfig(query) {
      return readPlaygroundUrlConfig(new URLSearchParams(query));
    },
    writeUrlConfig(config, refinement, sourceUrl) {
      return writePlaygroundUrlConfig(config, refinement, sourceUrl).toString();
    },
  };
}

const safeErrorText = (error: unknown): string => {
  let message = error instanceof Error ? error.message : String(error);
  message = message.replace(/https?:\/\/[^\s)]+/giu, (value) => {
    try {
      const url = new URL(value);
      return `${url.origin}${url.pathname}`;
    } catch {
      return "remote source";
    }
  });
  return message;
};

const setInlineSourceFeedback = (
  text: string,
  state: "unknown" | "loading" | "ready" | "error",
): void => {
  sourceInlineFeedback.textContent = text;
  sourceInlineFeedback.dataset.status = state;
};

const setStatus = (
  text: string,
  state: "unknown" | "loading" | "ready" | "error",
): void => {
  sourceStatus.textContent = text;
  sourceStatus.dataset.status = state;
  setInlineSourceFeedback(text, state);
  byId("diagnostic-status").textContent =
    state === "ready"
      ? i18n.t("status.ready")
      : state === "loading"
        ? i18n.t("status.loading")
        : state === "error"
          ? i18n.t("status.error")
          : i18n.t("status.waiting");
  byId("diagnostic-summary").textContent = text;
  const prefix =
    state === "ready"
      ? i18n.t("status.ready")
      : state === "loading"
        ? i18n.t("status.loading")
        : state === "error"
          ? i18n.t("status.error")
          : i18n.t("status.ready");
  statusFooter.textContent = `${prefix} · ${text}`;
  byId("hud-state").textContent =
    state === "ready"
      ? i18n.t("status.streaming")
      : state === "loading"
        ? i18n.t("status.loading")
        : state === "error"
          ? i18n.t("status.error")
          : i18n.t("status.waiting");
  byId("hud-dot").classList.toggle("muted", state !== "ready");
};

const knownRgbFormats = new Set([2, 3, 5, 7, 8, 10]);
const updateColorChoices = (pointFormat?: number): void => {
  const formatKnown = pointFormat !== undefined;
  const rgbSupported =
    formatKnown && knownRgbFormats.has(pointFormat & 0x3f);
  const choices: readonly UiSegmentOption<PlaygroundColorMode>[] = [
    { value: "fixed", label: i18n.t("choice.colorMode.fixed") },
    { value: "elevation", label: i18n.t("choice.colorMode.elevation") },
    { value: "intensity", label: i18n.t("choice.colorMode.intensity") },
    { value: "classification", label: i18n.t("choice.colorMode.classification") },
    {
      value: "rgb",
      label: i18n.t("choice.colorMode.rgb"),
      disabled: formatKnown && !rgbSupported,
      title: rgbSupported
        ? undefined
        : formatKnown
          ? i18n.t("choice.colorMode.rgbUnsupported")
          : undefined,
    },
  ];
  schemaPanel?.setChoices("rendering.colorMode", choices);
  if (formatKnown && !rgbSupported && pendingConfig.colorMode === "rgb") {
    updatePendingConfig({ colorMode: "elevation" });
  }
};

function handleSchemaOptionChange(optionId: string, value: unknown): void {
  if (optionId === "renderer.engine") {
    const renderer = value as PlaygroundRenderer;
    const schemaOptionValues = { ...(pendingConfig.schemaOptionValues ?? {}) };
    const optionValues = {
      ...playgroundOptionValues(pendingConfig),
      "renderer.engine": renderer,
    };
    transitionRendererOptionValues(
      optionValues,
      schemaOptionValues,
      pendingConfig.renderer,
      renderer,
      inactiveRendererOptionValues,
      {
        support: {
          manifest: NPM_0_8_0_MANIFEST,
          runtimeCapabilities: PLAYGROUND_0_8_0_RUNTIME_CAPABILITIES,
        },
      },
    );
    updatePendingConfig({ renderer, schemaOptionValues });
    syncRendererLabels();
    if (
      renderer === "cesium" &&
      activeRuntimeReady &&
      !activeLoadPending &&
      activeRuntime?.renderer === "cesium" &&
      appliedConfig &&
      pendingConfig.colorMode !== appliedConfig.colorMode
    ) {
      if (!applyCesiumStyle({ colorMode: pendingConfig.colorMode })) {
        pendingConfig = { ...pendingConfig, colorMode: appliedConfig.colorMode };
        schemaPanel?.update({
          values: playgroundOptionValues(pendingConfig),
          context: { renderer: pendingConfig.renderer },
        });
        writePendingUrlConfig();
        updateApplyState();
        updateIntegrationExample();
      }
    }
    return;
  }
  if (optionId === "adapter.backend") {
    const backend = value as PlaygroundBackend;
    if (backend === pendingConfig.backend) return;
    const schemaOptionValues = { ...pendingConfig.schemaOptionValues };
    const extraDimensions = "attributes.extraDimensions";
    // The pinned release exposes Extra Dimensions through JavaScript only.
    if (backend === "rust") {
      inactiveExtraDimensions = schemaOptionValues[extraDimensions];
      delete schemaOptionValues[extraDimensions];
    } else if (inactiveExtraDimensions !== undefined) {
      schemaOptionValues[extraDimensions] = inactiveExtraDimensions;
      inactiveExtraDimensions = undefined;
    }
    updatePendingConfig({ backend, schemaOptionValues });
    syncRendererLabels();
    return;
  }
  if (optionId === "rendering.colorMode") {
    const colorMode = value as PlaygroundColorMode;
    const activeCesium =
      activeRuntimeReady &&
      !activeLoadPending &&
      activeRuntime?.renderer === "cesium" &&
      appliedConfig?.renderer === "cesium" &&
      pendingConfig.renderer === "cesium";
    if (activeCesium && !applyCesiumStyle({ colorMode })) {
      schemaPanel?.update({ values: playgroundOptionValues(pendingConfig) });
      return;
    }
    if (!activeCesium || activeLoadPending) updatePendingConfig({ colorMode });
    return;
  }
  if (optionId === "streaming.refinementAlgorithm") {
    updatePendingConfig({
      refinementAlgorithm: value as PlaygroundUrlConfig["refinementAlgorithm"],
    });
    return;
  }

  const definition = getOptionDefinition(optionId);
  const stateField = definition?.statePath.split(".").at(-1);
  if (stateField && Object.hasOwn(pendingConfig, stateField)) {
    updatePendingConfig({ [stateField]: value } as Partial<IntegrationCodeConfig>);
    return;
  }
  updatePendingConfig({
    schemaOptionValues: {
      ...(pendingConfig.schemaOptionValues ?? {}),
      [optionId]: value,
    },
  });
}

schemaPanel = mountSchemaOptionPanel({
  target: byId("shared-schema-controls"),
  context: {
    manifest: NPM_0_8_0_MANIFEST,
    renderer: pendingConfig.renderer,
    runtimeCapabilities: PLAYGROUND_0_8_0_RUNTIME_CAPABILITIES,
  },
  values: playgroundOptionValues(pendingConfig),
  openSections: ["source", "renderer", "backend", "style", "coordinates"],
  sectionLabels: {
    source: "HTTP Range",
    attributes: "Advanced · Attributes",
    cache: "Advanced · Cache",
  },
  translator: {
    t: (key, params) => i18n.t(key, params),
    section: (section, fallback) => i18n.tOptional(`section.${section}`) ?? fallback,
    optionLabel: (option, fallback) => i18n.tOptional(`option.${option.id}.label`) ?? fallback,
    optionDescription: (option, fallback) => i18n.tOptional(`option.${option.id}.desc`) ?? fallback,
    sliderLabel: (option, fallback) => i18n.tOptional(`option.${option.id}.slider`) ?? fallback,
    choiceLabel: (optionId, choiceValue, fallback) => {
      const shortId = optionId.split(".").at(-1);
      return (shortId ? i18n.tOptional(`choice.${shortId}.${choiceValue}`) : undefined) ?? fallback;
    },
    helpLabel: () => i18n.t("schema.help"),
    booleanLabels: () => [i18n.t("schema.on"), i18n.t("schema.off")],
    verticalGridSummary: () => i18n.t("schema.verticalGridSummary"),
  },
  excludeOptionIds: [
    "source.url",
    "style.classificationFilter",
    "streaming.refinementFocus",
    "rendering.cesiumPointRenderer",
  ],
  hostValidators: verticalGridResources.hostValidators,
  renderSpecialControl(controlOptions) {
    if (controlOptions.option.id === "coordinates.verticalTransform") {
      return mountVerticalGridControl({
        ...controlOptions,
        loadGrid: verticalGridResources.loadFile,
        canLoad: () => !activeLoadPending && !verticalGridResources.isLoadedGrid(
          appliedConfig
            ? playgroundOptionValues(appliedConfig)["coordinates.verticalTransform"]
            : undefined,
        ),
        isApplied: (value) => appliedConfig !== undefined &&
          playgroundOptionValues(appliedConfig)["coordinates.verticalTransform"] === value,
      });
    }
    if (controlOptions.option.id === "filtering.cesiumClippingVolume") {
      return renderSharedSpecialControl({
        ...controlOptions,
        getSelectedPointEcef: () => {
          const world = activeRuntime?.getSelectedPoint()?.world;
          return world?.coordinateSystem === "wgs84-ecef-meters"
            ? [world.x, world.y, world.z]
            : undefined;
        },
      });
    }
    return renderSharedSpecialControl(controlOptions);
  },
  renderAction(action) {
    if (action.id !== "coordinates.terrainAlignment") return undefined;
    const actionTarget = document.createElement("div");
    const control = mountTerrainAlignmentControl({
      target: actionTarget,
      t: (key, params) => i18n.t(key, params),
      getState: () => ({
        contextKey: `${loadGeneration}:${appliedConfig?.renderer ?? pendingConfig.renderer}:${appliedConfig?.terrainUrl ?? pendingConfig.terrainUrl}`,
        renderer: activeRuntime?.renderer ?? pendingConfig.renderer,
        apiAvailable: NPM_0_8_0_CAPABILITIES.includes("cesium.terrain-alignment") &&
          activeRuntime?.renderer === "cesium" &&
          typeof activeRuntime.estimateTerrainHeightAlignment === "function",
        apiUnavailableReason: i18n.t("terrain.align.apiUnavailable"),
        batchAvailable: false,
        providerAvailable: (import.meta.env.DEV && terrainAlignmentTestProvider) ||
          activeRuntime?.terrainProviderAvailable === true,
        providerStatus: import.meta.env.DEV && terrainAlignmentTestProvider
          ? "Fixture Terrain provider · test controlled"
          : activeRuntime?.terrainSourceStatus ??
          (pendingConfig.terrainUrl.trim()
            ? i18n.t("terrain.align.providerPending")
            : i18n.t("terrain.align.providerEllipsoid")),
        selectedPoint: import.meta.env.DEV && terrainAlignmentTestProvider
          ? terrainAlignmentTestPoint
          : activeRuntime?.renderer === "cesium"
            ? activeRuntime.getSelectedPoint()
            : undefined,
        heightOffsetMeters: appliedConfig?.heightOffsetMeters ?? pendingConfig.heightOffsetMeters,
        applying: activeLoadPending,
      }),
      estimate: async (candidates, signal) => {
        const runtime = activeRuntime;
        const candidate = candidates[0];
        if (!runtime || runtime.renderer !== "cesium" || !candidate || !runtime.estimateTerrainHeightAlignment) {
          throw new Error("The published package or active Cesium runtime does not support Terrain alignment.");
        }
        return runtime.estimateTerrainHeightAlignment(candidate.anchor, {
          ...(candidate.groundConfirmed === undefined ? {} : { groundConfirmed: candidate.groundConfirmed }),
          signal,
        });
      },
      isEstimateCurrent: (estimate) =>
        activeRuntime?.renderer === "cesium" &&
        (activeRuntime.isTerrainHeightAlignmentEstimateCurrent?.(
          estimate as unknown as import("@frillab/copc-adapter/cesium").TerrainHeightAlignmentEstimate,
        ) ?? false),
      apply: async (finalHeightOffsetMeters, estimate) => {
        if (!Number.isFinite(finalHeightOffsetMeters) || !appliedConfig || !appliedSource || !activeRuntime) return false;
        const previousAppliedConfig = appliedConfig;
        const appliedConfigWithApprovedOffset: IntegrationCodeConfig = {
          ...clonePlaygroundConfig(appliedConfig),
          heightOffsetMeters: finalHeightOffsetMeters,
          refinementConfig: {
            ...appliedConfig.refinementConfig,
            center: { ...appliedConfig.refinementConfig.center },
          },
        };
        const pendingConfigWithApprovedOffset: IntegrationCodeConfig = {
          ...clonePlaygroundConfig(pendingConfig),
          heightOffsetMeters: finalHeightOffsetMeters,
          refinementConfig: {
            ...pendingConfig.refinementConfig,
            center: { ...pendingConfig.refinementConfig.center },
          },
        };
        pendingConfig = pendingConfigWithApprovedOffset;
        syncPendingControls();
        await loadSource(appliedSource, activeSourceName, {
          selectionGeneration: sourceSelectionGeneration,
          preserveCamera: true,
          config: appliedConfigWithApprovedOffset,
          probeResult: activeProbeResult,
        });
        const applied = appliedConfig !== previousAppliedConfig &&
          appliedConfig.renderer === "cesium" &&
          appliedConfig.heightOffsetMeters === finalHeightOffsetMeters;
        if (applied && appliedConfig) {
          approvedTerrainAlignmentProvenance = {
            source: appliedSource,
            terrainUrl: appliedConfig.terrainUrl,
            verticalTransformIdentity: getVerticalTransformIdentity(
              playgroundOptionValues(appliedConfig)["coordinates.verticalTransform"],
            ),
            finalHeightOffsetMeters,
            residualMeters: estimate.proposedOffsetMeters ?? 0,
          };
          updatePointVerticalReferenceContext();
          refreshSnapshot();
          updateIntegrationExample();
        }
        return applied;
      },
    });
    terrainAlignmentControl = control;
    return {
      element: actionTarget,
      destroy() {
        control.destroy();
        if (terrainAlignmentControl === control) terrainAlignmentControl = undefined;
      },
    };
  },
  onChange: handleSchemaOptionChange,
  onValidationChange() {
    updateApplyState();
    updateRemoteLoadState();
    updateIntegrationExample();
  },
});
updateColorChoices();

const cameraControl = mountSegmentedControl<PlaygroundCameraView>(
  byId("camera-control"),
  {
    label: "Camera view",
    value: "overview",
    choices: [
      { value: "overview", label: "Overview" },
      { value: "near", label: "Near" },
      { value: "far", label: "Far" },
    ],
    onChange: (value) => {
      void activeRuntime?.setCameraView(value);
    },
  },
);

const focusRadiusSlider = mountSlider(byId("focus-radius-control"), {
  id: "focus-radius",
  label: "Radius",
  min: 1,
  max: 100,
  step: 0.01,
  value: refinementConfig.radius * 100,
  formatValue: (value) =>
    `${formatUiNumber(value)}% of the shorter viewport side`,
  onCommit(value) {
    refinementConfig = { ...refinementConfig, radius: value / 100 };
    applyFocusSettings();
  },
});
const focusBiasSlider = mountSlider(byId("focus-bias-control"), {
  id: "focus-bias",
  label: "Detail bias",
  min: 1,
  max: 2,
  step: 0.01,
  value: refinementConfig.detailBias,
  formatValue: (value) => `${formatUiNumber(value, 2)}×`,
  onCommit(value) {
    refinementConfig = { ...refinementConfig, detailBias: value };
    applyFocusSettings();
  },
});

const invalidNumericInputs = new Map<string, string>();

function syncPendingControls(): void {
  schemaPanel?.update({
    values: playgroundOptionValues(pendingConfig),
    context: { renderer: pendingConfig.renderer },
  });
  refinementConfig = pendingConfig.refinementConfig;
  terrainProviderUrlInput.value = pendingConfig.terrainUrl;
  terrainProviderUrlInput.disabled = pendingConfig.renderer !== "cesium";
  updateFocusControls();
  updateClassificationControls();
  terrainAlignmentControl?.update();
}

function updateApplyState(): void {
  const configErrors = validatePlaygroundConfig(pendingConfig, verticalGridResources.hostValidators);
  const errors = [
    ...invalidNumericInputs.values(),
    ...configErrors,
    ...(schemaPanel?.getValidationErrors() ?? []),
  ];
  configValidation.textContent = [...new Set(errors)].join(" ");
  configValidation.hidden = errors.length === 0;
  const hasPendingConstructorChanges =
    appliedConfig !== undefined &&
    hasConstructorChanges(pendingConfig, appliedConfig, verticalGridResources.hostValidators);
  const hasPendingRuntime = hasPendingRuntimeChanges();
  applyChangesButton.disabled =
    !activeRuntimeReady ||
    appliedSource === undefined ||
    (!hasPendingConstructorChanges && !hasPendingRuntime) ||
    errors.length > 0 ||
    activeLoadPending ||
    activeRuntimeOperationPending;
  byId<HTMLButtonElement>("reset-defaults").disabled = activeLoadPending;
  configState.dataset.dirty = String(
    activeRuntimeReady &&
      appliedConfig !== undefined &&
      (hasPendingConstructorChanges || hasPendingRuntime),
  );
  if (!activeRuntimeReady || !appliedConfig) {
    configState.textContent = i18n.t("config.state.noLayer");
  } else if (activeLoadPending) {
    configState.textContent = i18n.t("config.state.applying");
  } else if (hasPendingRuntime) {
    configState.textContent = i18n.t("config.state.pendingRuntime");
  } else if (hasPendingConstructorChanges) {
    configState.textContent = i18n.t("config.state.pendingConstructor");
  } else {
    configState.textContent = i18n.t("config.state.clean");
  }
  updateClassificationControls();
  terrainAlignmentControl?.update();
  updateRemoteLoadState();
  updateIntegrationExample();
}

function hasPendingRuntimeChanges(): boolean {
  if (!appliedConfig) return false;
  const changed = getChangedWorkbenchOptionIds(
    playgroundOptionValues(pendingConfig),
    playgroundOptionValues(appliedConfig),
  );
  const runtimeOptionIds = new Set<string>([
    "rendering.opacity",
    "filtering.cesiumClippingVolume",
  ]);
  if (
    pendingConfig.renderer === "cesium" &&
    appliedConfig.renderer === "cesium" &&
    pendingConfig.colorMode === "elevation" &&
    appliedConfig.colorMode === "elevation"
  ) {
    runtimeOptionIds.add("style.elevationRange");
    runtimeOptionIds.add("style.elevationStyle");
  }
  return changed.length > 0 && changed.every((id) => runtimeOptionIds.has(id));
}

async function applyRuntimeChangesToActiveLayer(
  config: IntegrationCodeConfig,
): Promise<void> {
  if (!activeRuntime || !appliedConfig || activeLoadPending) return;
  activeRuntimeOperationPending = true;
  updateApplyState();
  try {
    const values = playgroundOptionValues(config);
    const previousValues = playgroundOptionValues(appliedConfig);
    const plan = buildPlaygroundApplicationPlan(
      values,
      config.renderer,
      previousValues,
      verticalGridResources.hostValidators,
    );
    if (plan.requiresLayerReplacement) {
      throw new Error("The pending settings require a replacement layer.");
    }
    await applySchemaRuntimeOperations(activeRuntime, plan.runtimeOperations);
    appliedConfig = config;
    setStatus(`Applied settings to ${activeSourceName}`, "ready");
  } catch (error) {
    setStatus(
      `Could not apply settings; the active layer was kept. ${safeErrorText(error)}`,
      "error",
    );
  } finally {
    activeRuntimeOperationPending = false;
    updateApplyState();
    updateIntegrationExample();
  }
}

function sameClassificationFilter(
  left: IntegrationCodeConfig["classificationFilter"],
  right: IntegrationCodeConfig["classificationFilter"],
): boolean {
  return JSON.stringify(normalizeClassificationFilter(left)) ===
    JSON.stringify(normalizeClassificationFilter(right));
}

function applyCesiumStyle(
  update: import("@frillab/copc-adapter/cesium").CopcCesiumPointStyleUpdate,
): boolean {
  const runtime = activeRuntime;
  if (
    !runtime ||
    runtime.renderer !== "cesium" ||
    !runtime.setStyle ||
    !runtime.getStyle ||
    !activeRuntimeReady ||
    activeLoadPending ||
    !appliedConfig
  ) {
    styleError.textContent = "Runtime styling requires an active Cesium layer.";
    styleError.hidden = false;
    return false;
  }
  try {
    runtime.setStyle(update);
    const style = runtime.getStyle();
    if (
      (update.colorMode !== undefined && style.colorMode !== update.colorMode) ||
      (update.classificationFilter === null &&
        style.classificationFilter !== undefined) ||
      (update.classificationFilter !== undefined &&
        update.classificationFilter !== null &&
        !sameClassificationFilter(
          style.classificationFilter,
          update.classificationFilter,
        ))
    ) {
      throw new Error("The Cesium layer did not confirm the requested style.");
    }
    const classificationFilter = normalizeClassificationFilter(
      style.classificationFilter,
    );
    if (!isWorkbenchColorMode(style.colorMode)) {
      throw new Error("The active Cesium layer returned a color mode this Workbench does not offer.");
    }
    const colorMode = style.colorMode;
    appliedConfig = {
      ...appliedConfig,
      colorMode,
      classificationFilter,
    };
    pendingConfig = {
      ...pendingConfig,
      ...(update.colorMode === undefined
        ? {}
        : { colorMode }),
      ...(update.classificationFilter === undefined
        ? {}
        : { classificationFilter }),
    };
    if (activeDiagnosticsContext) {
      activeDiagnosticsContext = {
        ...activeDiagnosticsContext,
        config: appliedConfig,
      };
    }
    styleError.hidden = true;
    styleError.textContent = "";
    writePendingUrlConfig();
    syncPendingControls();
    updateApplyState();
    updateIntegrationExample();
    refreshSnapshot();
    return true;
  } catch (error) {
    const detail = safeErrorText(error);
    const missingRetainedField = /not requested.*source availability was not checked/iu.test(detail);
    styleError.textContent = missingRetainedField
      ? `Style was not applied. ${detail} No field was fetched. Set Standard attribute loading to All or add the field under Additional standard fields, then Apply changes to reload.`
      : `Style was not applied. ${detail} The active style and generated code are unchanged.`;
    styleError.hidden = false;
    updateIntegrationExample();
    return false;
  }
}

function updateClassificationControls(): void {
  const activeCesium =
    activeRuntimeReady &&
    !activeLoadPending &&
    activeRuntime?.renderer === "cesium";
  const includeEnabled = pendingConfig.classificationFilter?.include !== undefined;
  const excludeEnabled = pendingConfig.classificationFilter?.exclude !== undefined;
  const includeCheckbox = byId<HTMLInputElement>("classification-include-enabled");
  const excludeCheckbox = byId<HTMLInputElement>("classification-exclude-enabled");
  includeCheckbox.checked = includeEnabled;
  excludeCheckbox.checked = excludeEnabled;
  classificationIncludeInput.disabled = !activeCesium || !includeEnabled;
  classificationExcludeInput.disabled = !activeCesium || !excludeEnabled;
  includeCheckbox.disabled = !activeCesium;
  excludeCheckbox.disabled = !activeCesium;
  classificationCatalog.disabled = !activeCesium;
  classificationAddInclude.disabled = !activeCesium || classificationCatalog.value === "";
  classificationAddExclude.disabled = !activeCesium || classificationCatalog.value === "";
  classificationIncludeInput.value = includeEnabled
    ? pendingConfig.classificationFilter!.include!.join(", ")
    : "";
  classificationExcludeInput.value = excludeEnabled
    ? pendingConfig.classificationFilter!.exclude!.join(", ")
    : "";
  applyClassificationButton.disabled =
    !activeCesium ||
    sameClassificationFilter(
      pendingConfig.classificationFilter,
      appliedConfig?.classificationFilter,
    );
  clearClassificationButton.disabled =
    !activeCesium || appliedConfig?.classificationFilter === undefined;
  const activeFilter = appliedConfig?.classificationFilter;
  classificationActive.textContent = activeFilter
    ? [
        activeFilter.include === undefined
          ? undefined
          : `Include [${activeFilter.include.join(", ")}]`,
        activeFilter.exclude === undefined
          ? undefined
          : `Exclude [${activeFilter.exclude.join(", ")}]`,
      ]
        .filter(Boolean)
        .join(" · ")
    : i18n.t("classification.noFilter");
  byId("classification-help").textContent = activeCesium
    ? i18n.t("classification.helpActive")
    : i18n.t("classification.helpInactive");
}

function readClassificationForm(): IntegrationCodeConfig["classificationFilter"] {
  const includeEnabled = byId<HTMLInputElement>("classification-include-enabled").checked;
  const excludeEnabled = byId<HTMLInputElement>("classification-exclude-enabled").checked;
  if (!includeEnabled && !excludeEnabled) return undefined;
  return {
    ...(includeEnabled
      ? { include: parseClassificationCodes(classificationIncludeInput.value) }
      : {}),
    ...(excludeEnabled
      ? { exclude: parseClassificationCodes(classificationExcludeInput.value) }
      : {}),
  };
}

byId<HTMLInputElement>("classification-include-enabled").addEventListener("change", () => {
  classificationIncludeInput.disabled = !byId<HTMLInputElement>("classification-include-enabled").checked;
  try {
    updatePendingConfig({ classificationFilter: readClassificationForm() });
    classificationError.hidden = true;
  } catch (error) {
    classificationError.textContent = error instanceof Error ? error.message : String(error);
    classificationError.hidden = false;
  }
});
byId<HTMLInputElement>("classification-exclude-enabled").addEventListener("change", () => {
  classificationExcludeInput.disabled = !byId<HTMLInputElement>("classification-exclude-enabled").checked;
  try {
    updatePendingConfig({ classificationFilter: readClassificationForm() });
    classificationError.hidden = true;
  } catch (error) {
    classificationError.textContent = error instanceof Error ? error.message : String(error);
    classificationError.hidden = false;
  }
});
classificationIncludeInput.addEventListener("change", () => {
  try {
    updatePendingConfig({ classificationFilter: readClassificationForm() });
    classificationError.hidden = true;
  } catch (error) {
    classificationError.textContent = error instanceof Error ? error.message : String(error);
    classificationError.hidden = false;
  }
});
classificationExcludeInput.addEventListener("change", () => {
  try {
    updatePendingConfig({ classificationFilter: readClassificationForm() });
    classificationError.hidden = true;
  } catch (error) {
    classificationError.textContent = error instanceof Error ? error.message : String(error);
    classificationError.hidden = false;
  }
});
classificationCatalog.addEventListener("change", () => updateClassificationControls());
const addCatalogClassToFilter = (target: "include" | "exclude"): void => {
  if (!/^\d+$/u.test(classificationCatalog.value)) return;
  const code = Number(classificationCatalog.value);
  const input = target === "include" ? classificationIncludeInput : classificationExcludeInput;
  const checkbox = byId<HTMLInputElement>(`classification-${target}-enabled`);
  checkbox.checked = true;
  input.value = appendClassificationCode(input.value, code);
  input.disabled = false;
  try {
    updatePendingConfig({ classificationFilter: readClassificationForm() });
    classificationError.hidden = true;
  } catch (error) {
    classificationError.textContent = error instanceof Error ? error.message : String(error);
    classificationError.hidden = false;
  }
};
classificationAddInclude.addEventListener("click", () => addCatalogClassToFilter("include"));
classificationAddExclude.addEventListener("click", () => addCatalogClassToFilter("exclude"));
applyClassificationButton.addEventListener("click", () => {
  try {
    const filter = readClassificationForm();
    if (applyCesiumStyle({ classificationFilter: filter ?? null })) {
      classificationError.hidden = true;
    }
  } catch (error) {
    classificationError.textContent = error instanceof Error ? error.message : String(error);
    classificationError.hidden = false;
  }
});
clearClassificationButton.addEventListener("click", () => {
  if (applyCesiumStyle({ classificationFilter: null })) {
    classificationError.hidden = true;
  }
});

syncPendingControls();

function effectiveRefinementFocus(
  center = pendingConfig.refinementConfig.focusMode === "follow-pointer"
    ? followPointerCenter
    : pendingConfig.refinementConfig.center,
  activeRenderer = activeRuntime?.renderer ?? pendingConfig.renderer,
  config = pendingConfig.refinementConfig,
): RefinementFocus | undefined {
  if (
    activeRenderer !== "cesium" ||
    !config.focusEnabled ||
    config.focusMode === "auto-center"
  )
    return undefined;
  return {
    type: "screen-circle",
    center: { x: center.x, y: center.y },
    radius: config.radius,
    detailBias: config.detailBias,
  };
}

function updateIntegrationExample(): void {
  integrationCodePanel.setTerrainAlignmentRecipeAvailable(
    pendingConfig.renderer === "cesium" &&
      NPM_0_8_0_CAPABILITIES.includes("cesium.terrain-alignment"),
  );
  const config = appliedConfig;
  if (!config || !activeRuntimeReady || appliedSource === undefined) {
    integrationCodePanel.setContent({
      code: "",
      warnings: [i18n.t("code.loadBeforeCopy")],
      source: appliedSource,
    });
    return;
  }
  const valuesForCode = (sourceConfig: IntegrationCodeConfig): Record<string, unknown> => {
    const values = playgroundOptionValues(sourceConfig);
    values["source.url"] = appliedSource;
    const focus = effectiveRefinementFocus(
      sourceConfig.refinementConfig.center,
      sourceConfig.renderer,
      sourceConfig.refinementConfig,
    );
    if (focus) values["streaming.refinementFocus"] = focus;
    else delete values["streaming.refinementFocus"];
    return values;
  };
  const appliedValues = valuesForCode(config);
  if (
    lastAppliedCodeValues === undefined ||
    getChangedWorkbenchOptionIds(lastAppliedCodeValues, appliedValues).length > 0
  ) {
    appliedCodeRevision += 1;
    appliedCodeAt = Date.now();
    lastAppliedCodeValues = createWorkbenchConfigurationState(
      appliedValues,
      appliedValues,
    ).applied;
  }
  const pendingValues = valuesForCode(pendingConfig);
  const appliedState = {
    ...createWorkbenchConfigurationState(pendingValues, appliedValues),
    appliedRevision: appliedCodeRevision,
    pendingRevision: appliedCodeRevision,
  };
  const panelState = integrationCodePanel.getState();
  const terrainResidual = config.renderer === "cesium"
    ? getCurrentTerrainAlignmentResidual(
        approvedTerrainAlignmentProvenance,
        {
          source: appliedSource,
          terrainUrl: config.terrainUrl,
          verticalTransformIdentity: getVerticalTransformIdentity(
            appliedValues["coordinates.verticalTransform"],
          ),
          heightOffsetMeters: config.heightOffsetMeters,
        },
        sameSource,
      )
    : undefined;
  const approvedTerrainAlignment = terrainResidual === undefined
    ? undefined
    : {
        residualMeters: terrainResidual,
        finalHeightOffsetMeters: config.heightOffsetMeters,
      };
  try {
    const generated = generateIntegrationCodeResult({
      config,
      includeExactSource: panelState.includeExactSource,
      mode: panelState.mode,
      adapterVersion: __ADAPTER_VERSION__,
      appliedState,
      includeTerrainAlignmentRecipe: panelState.includeTerrainAlignmentRecipe,
      ...(approvedTerrainAlignment ? { approvedTerrainAlignment } : {}),
      ...(appliedCodeAt === undefined ? {} : { appliedAt: appliedCodeAt }),
      hostValidators: verticalGridResources.hostValidators,
    });
    const appliedStatus = "appliedRevision" in generated
      ? {
          revision: generated.appliedRevision,
          pendingChanges: generated.pendingChanges || activeLoadPending ||
            invalidNumericInputs.size > 0 ||
            (schemaPanel?.getValidationErrors().length ?? 0) > 0,
          ...(generated.appliedAt === undefined ? {} : { appliedAt: generated.appliedAt }),
        }
      : undefined;
    integrationCodePanel.setContent({
      code: generated.code,
      warnings: refinementConfig.focusMode === "follow-pointer"
        ? [
            ...generated.warnings,
            "Follow Cursor is a Playground host interaction. The generated snippet uses the configured static Focus Lens center and does not install continuous pointer tracking.",
          ]
        : generated.warnings,
      source: appliedSource,
      sensitiveSourceIncluded: typeof appliedSource === "string" &&
        isPotentiallySensitiveSource(appliedSource) && panelState.includeExactSource,
      installCommand: PLAYGROUND_INSTALL_COMMANDS[config.renderer],
      ...(appliedStatus ? { appliedStatus } : {}),
    });
  } catch (error) {
    integrationCodePanel.setContent({
      code: "",
      warnings: [error instanceof Error ? error.message : "Integration code could not be generated."],
      source: appliedSource,
      installCommand: PLAYGROUND_INSTALL_COMMANDS[config.renderer],
    });
  }
}

function createShareUrl(includeSource = integrationCodePanel.getState().includeShareSource): string {
  const config = appliedConfig
    ? {
        ...clonePlaygroundConfig(appliedConfig),
        refinementConfig: {
          ...appliedConfig.refinementConfig,
          center: { ...appliedConfig.refinementConfig.center },
        },
      }
    : captureWorkbenchConfig();
  const sourceUrl =
    includeSource && typeof appliedSource === "string"
      ? appliedSource
      : undefined;
  const params = writePlaygroundUrlConfig(
    config,
    config.refinementConfig,
    sourceUrl,
  );
  const url = new URL(window.location.href);
  url.search = params.toString();
  url.hash = "";
  return url.toString();
}

function updateFocusControls(): void {
  const focusRenderer = activeRuntimeReady
    ? activeRuntime?.renderer ?? pendingConfig.renderer
    : pendingConfig.renderer;
  refinementConfig = pendingConfig.refinementConfig;
  focusModeSelect.value = refinementConfig.focusMode === "follow-pointer"
    ? focusModeBeforeFollow
    : refinementConfig.focusMode;
  focusFollowCursorInput.checked = refinementConfig.focusMode === "follow-pointer";
  focusEnabledInput.checked = refinementConfig.focusEnabled;
  focusShowGuideInput.checked = refinementConfig.showGuide;
  focusEnabledInput.disabled =
    focusRenderer !== "cesium" || refinementConfig.focusMode === "auto-center";
  focusShowGuideInput.disabled = focusRenderer !== "cesium";
  focusModeSelect.disabled = focusRenderer !== "cesium";
  focusFollowCursorInput.disabled = focusRenderer !== "cesium";
  focusRadiusSlider.setDisabled(
    focusRenderer !== "cesium" || refinementConfig.focusMode === "auto-center",
  );
  focusBiasSlider.setDisabled(
    focusRenderer !== "cesium" || refinementConfig.focusMode === "auto-center",
  );
  focusRadiusSlider.setValue(refinementConfig.radius * 100);
  focusBiasSlider.setValue(refinementConfig.detailBias);

  const positionEditable =
    focusRenderer === "cesium" &&
    refinementConfig.focusMode !== "auto-center" &&
    refinementConfig.focusMode !== "follow-pointer";
  focusPositionControls.hidden = !positionEditable;
  focusXInput.disabled = !positionEditable;
  focusYInput.disabled = !positionEditable;
  focusXInput.value = String(refinementConfig.center.x);
  focusYInput.value = String(refinementConfig.center.y);
  byId<HTMLButtonElement>("focus-reset").disabled = !positionEditable;

  const focusAvailable = focusRenderer === "cesium";
  byId<HTMLElement>("focus-help").textContent = focusAvailable
    ? i18n.t("focus.helpCesium")
    : i18n.t("focus.helpThree");
  focusGuide.hidden =
    !focusAvailable ||
    !refinementConfig.showGuide ||
    refinementConfig.focusMode === "auto-center";
  focusGuide.classList.toggle("is-inactive", !refinementConfig.focusEnabled);
  focusGuide.classList.toggle(
    "is-pointer-mode",
    refinementConfig.focusMode === "follow-pointer",
  );
  focusGuideHandle.tabIndex =
    focusGuide.hidden || refinementConfig.focusMode === "follow-pointer"
      ? -1
      : 0;
  focusGuideHandle.setAttribute(
    "aria-label",
    `Move focus lens, X ${refinementConfig.center.x.toFixed(2)}, Y ${refinementConfig.center.y.toFixed(2)}`,
  );
  updateFocusGuidePosition();
}

function writePendingUrlConfig(): void {
  const currentParams = new URLSearchParams(window.location.search);
  const currentSourceUrl = currentParams.get("sourceUrl");
  const sharedSource =
    currentSourceUrl && !isPotentiallySensitiveSource(currentSourceUrl)
      ? currentSourceUrl
      : undefined;
  const params = writePlaygroundUrlConfig(
    captureWorkbenchConfig(),
    pendingConfig.refinementConfig,
    sharedSource,
  );
  const query = params.toString();
  const nextUrl = `${window.location.pathname}${query ? `?${query}` : ""}${window.location.hash}`;
  window.history.replaceState(window.history.state, "", nextUrl);
  focusConfigWarning.hidden = true;
}

function removeSharedSourceParam(): void {
  const params = new URLSearchParams(window.location.search);
  if (!params.has("sourceUrl")) return;
  params.delete("sourceUrl");
  const query = params.toString();
  const nextUrl = `${window.location.pathname}${query ? `?${query}` : ""}${window.location.hash}`;
  window.history.replaceState(window.history.state, "", nextUrl);
}

function applyFocusSettings(syncUrl = true, cancelReplacement = true): void {
  if (cancelReplacement) cancelPendingApplyForEdit();
  pendingConfig = {
    ...pendingConfig,
    refinementConfig: {
      ...refinementConfig,
      center: { ...refinementConfig.center },
    },
  };
  updateFocusControls();
  const focus = effectiveRefinementFocus(
    refinementConfig.focusMode === "follow-pointer"
      ? followPointerCenter
      : refinementConfig.center,
    activeRuntime?.renderer ?? pendingConfig.renderer,
    refinementConfig,
  );
  if (activeRuntime?.renderer === "cesium" && activeRuntimeReady && !activeLoadPending) {
    try {
      activeRuntime.setRefinementFocus(focus);
      if (appliedConfig) {
        appliedConfig = {
          ...appliedConfig,
          refinementConfig: {
            ...refinementConfig,
            center: { ...refinementConfig.center },
          },
        };
      }
    } catch (error) {
      styleError.textContent = `Focus settings were not applied. ${safeErrorText(error)}`;
      styleError.hidden = false;
      return;
    }
  }
  if (syncUrl) writePendingUrlConfig();
  updateApplyState();
  updateIntegrationExample();
  refreshSnapshot();
}

function setFocusMode(mode: PlaygroundFocusMode): void {
  if (mode !== "follow-pointer") focusModeBeforeFollow = mode;
  if (mode === "center-boost") {
    refinementConfig = { ...refinementConfig, center: { x: 0.5, y: 0.5 } };
  }
  refinementConfig = {
    ...refinementConfig,
    focusMode: mode,
    focusEnabled: mode === "auto-center" ? false : true,
  };
  if (mode === "follow-pointer") followPointerCenter = { ...refinementConfig.center };
  followCursorTracker.setEnabled(mode === "follow-pointer" && refinementConfig.focusEnabled);
  applyFocusSettings();
}

function setFocusCenter(
  center: { x: number; y: number },
  syncUrl = true,
): void {
  const bounded = {
    x: Math.min(1, Math.max(0, center.x)),
    y: Math.min(1, Math.max(0, center.y)),
  };
  if (refinementConfig.focusMode === "center-boost") {
    refinementConfig = { ...refinementConfig, focusMode: "pinned" };
  }
  refinementConfig = { ...refinementConfig, center: bounded };
  followPointerCenter = { ...bounded };
  applyFocusSettings(syncUrl);
}

function updateFocusGuidePosition(): void {
  const canvas = activeRuntime?.getFocusCanvas();
  if (!canvas || focusGuide.hidden) return;
  const canvasRect = canvas.getBoundingClientRect();
  const frameRect = viewerFrame.getBoundingClientRect();
  if (canvasRect.width <= 0 || canvasRect.height <= 0) return;
  const diameter =
    refinementConfig.radius * 2 * Math.min(canvasRect.width, canvasRect.height);
  const center =
    refinementConfig.focusMode === "follow-pointer"
      ? followPointerCenter
      : refinementConfig.center;
  focusGuide.style.width = `${diameter}px`;
  focusGuide.style.height = `${diameter}px`;
  focusGuide.style.left = `${canvasRect.left - frameRect.left + center.x * canvasRect.width}px`;
  focusGuide.style.top = `${canvasRect.top - frameRect.top + center.y * canvasRect.height}px`;
}

function finishFocusDrag(): void {
  if (focusDragPointerId === undefined) return;
  if (pendingDragCenter) flushDragFocusUpdate(true);
  focusDragPointerId = undefined;
  activeRuntime?.setFocusDragging(false);
  if (dragFocusFrame !== undefined) cancelAnimationFrame(dragFocusFrame);
  if (dragFocusTimer !== undefined) window.clearTimeout(dragFocusTimer);
  dragFocusFrame = undefined;
  dragFocusTimer = undefined;
  pendingDragCenter = undefined;
  if (focusConfigSyncTimer !== undefined)
    window.clearTimeout(focusConfigSyncTimer);
  focusConfigSyncTimer = undefined;
  writePendingUrlConfig();
}

function onFocusGuidePointerDown(event: PointerEvent): void {
  if (
    focusGuide.hidden ||
    refinementConfig.focusMode === "follow-pointer" ||
    activeRuntime?.renderer !== "cesium"
  )
    return;
  event.preventDefault();
  event.stopPropagation();
  if (refinementConfig.focusMode === "center-boost") {
    refinementConfig = { ...refinementConfig, focusMode: "pinned" };
    updateFocusControls();
  }
  const canvas = activeRuntime?.getFocusCanvas();
  if (!canvas) return;
  const rect = canvas.getBoundingClientRect();
  const center = {
    x: rect.left + refinementConfig.center.x * rect.width,
    y: rect.top + refinementConfig.center.y * rect.height,
  };
  focusDragOffset = {
    x: event.clientX - center.x,
    y: event.clientY - center.y,
  };
  focusDragPointerId = event.pointerId;
  focusGuideHandle.setPointerCapture(event.pointerId);
  activeRuntime?.setFocusDragging(true);
}

function onFocusGuidePointerMove(event: PointerEvent): void {
  if (focusDragPointerId !== event.pointerId) return;
  event.preventDefault();
  event.stopPropagation();
  const canvas = activeRuntime?.getFocusCanvas();
  if (!canvas) return;
  const rect = canvas.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return;
  const center = {
    x: (event.clientX - focusDragOffset.x - rect.left) / rect.width,
    y: (event.clientY - focusDragOffset.y - rect.top) / rect.height,
  };
  pendingDragCenter = {
    x: Math.min(1, Math.max(0, center.x)),
    y: Math.min(1, Math.max(0, center.y)),
  };
  if (dragFocusFrame === undefined && dragFocusTimer === undefined) {
    dragFocusFrame = requestAnimationFrame(() => flushDragFocusUpdate());
  }
}

function flushDragFocusUpdate(force = false): void {
  dragFocusFrame = undefined;
  if (!pendingDragCenter || focusDragPointerId === undefined) return;
  const now = performance.now();
  const interval = 33;
  if (!force && now - lastDragFocusUpdateAt < interval) {
    dragFocusTimer = window.setTimeout(
      () => {
        dragFocusTimer = undefined;
        if (dragFocusFrame === undefined)
          dragFocusFrame = requestAnimationFrame(() => flushDragFocusUpdate());
      },
      interval - (now - lastDragFocusUpdateAt),
    );
    return;
  }
  const center = pendingDragCenter;
  pendingDragCenter = undefined;
  const previous = refinementConfig.center;
  if (
    !force &&
    Math.abs(center.x - previous.x) < 0.005 &&
    Math.abs(center.y - previous.y) < 0.005
  )
    return;
  lastDragFocusUpdateAt = now;
  setFocusCenter(center, false);
  if (focusConfigSyncTimer !== undefined)
    window.clearTimeout(focusConfigSyncTimer);
  focusConfigSyncTimer = window.setTimeout(() => {
    focusConfigSyncTimer = undefined;
    writePendingUrlConfig();
  }, 300);
}

function onFocusGuideKeyDown(event: KeyboardEvent): void {
  const step = event.shiftKey ? 0.05 : 0.01;
  const center = { ...refinementConfig.center };
  if (event.key === "ArrowLeft") center.x -= step;
  else if (event.key === "ArrowRight") center.x += step;
  else if (event.key === "ArrowUp") center.y -= step;
  else if (event.key === "ArrowDown") center.y += step;
  else if (event.key === "Home") {
    center.x = 0.5;
    center.y = 0.5;
  } else return;
  event.preventDefault();
  setFocusCenter(center);
}

focusGuideHandle.addEventListener("pointerdown", onFocusGuidePointerDown);
focusGuideHandle.addEventListener("pointermove", onFocusGuidePointerMove);
focusGuideHandle.addEventListener("pointerup", finishFocusDrag);
focusGuideHandle.addEventListener("pointercancel", finishFocusDrag);
focusGuideHandle.addEventListener("lostpointercapture", finishFocusDrag);
focusGuideHandle.addEventListener("keydown", onFocusGuideKeyDown);
const focusResizeObserver = new ResizeObserver(updateFocusGuidePosition);
focusResizeObserver.observe(viewerFrame);

function syncRendererLabels(): void {
  const activeRenderer = activeRuntime?.renderer ?? pendingConfig.renderer;
  const label = activeRenderer === "cesium" ? "Cesium" : "Three.js";
  rendererHeading.textContent = label;
  rendererBadge.textContent = label;
  viewport.setAttribute(
    "aria-label",
    `Interactive ${label} point cloud viewport`,
  );
  updateIntegrationExample();
  updateFocusControls();
  if (activeRuntime)
    viewerCaption.textContent = i18n.t("viewport.captionRendering", { renderer: label });
  else viewerCaption.textContent = i18n.t("viewport.captionIdle");
}
syncRendererLabels();

const updateSnapshot = (snapshot: PlaygroundSnapshot | undefined): void => {
  byId("hud-points").textContent = formatUiNumber(
    snapshot?.renderedPoints ?? 0,
  );
  byId("hud-nodes").textContent = formatUiNumber(
    snapshot?.renderedNodes ?? 0,
  );
};

let lastPointVerticalReferenceKey: string | undefined;
function updatePointVerticalReferenceContext(): void {
  if (!activeRuntime || !appliedConfig) {
    if (lastPointVerticalReferenceKey !== "unavailable") {
      lastPointVerticalReferenceKey = "unavailable";
      pointPopover.setVerticalReferenceContext(undefined);
    }
    return;
  }
  const values = playgroundOptionValues(appliedConfig);
  const terrainResidual = appliedConfig.renderer === "cesium"
    ? getCurrentTerrainAlignmentResidual(
        approvedTerrainAlignmentProvenance,
        {
          source: appliedSource,
          terrainUrl: appliedConfig.terrainUrl,
          verticalTransformIdentity: getVerticalTransformIdentity(
            values["coordinates.verticalTransform"],
          ),
          heightOffsetMeters: appliedConfig.heightOffsetMeters,
        },
        sameSource,
      )
    : undefined;
  const verticalReference = createPointVerticalReferenceContext(
    activeRuntime.getMetadata(),
    values["coordinates.verticalTransform"],
    appliedConfig.heightOffsetMeters,
    terrainResidual,
  );
  const key = JSON.stringify(verticalReference);
  if (key === lastPointVerticalReferenceKey) return;
  lastPointVerticalReferenceKey = key;
  pointPopover.setVerticalReferenceContext(verticalReference);
}

const renderDiagnosticsDashboard = (
  diagnostics: PlaygroundLayerDiagnostics | undefined,
): void => {
  const context = activeDiagnosticsContext;
  const summary = byId<HTMLElement>("diagnostic-summary");
  const contextElement = byId<HTMLElement>("diagnostic-context");
  if (!context) {
    contextElement.textContent = i18n.t("diagnostics.contextIdle");
    summary.textContent = i18n.t("status.waitingForSource");
    healthDiagnostics.update({});
    dataDiagnostics.update({});
    updatePointVerticalReferenceContext();
    return;
  }

  const model = createDiagnosticsViewModel(
    diagnostics,
    context,
    browserMeasurements,
  );
  const activeVerticalValues = appliedConfig
    ? playgroundOptionValues(appliedConfig)
    : {};
  const activeVerticalGrid = activeVerticalValues["coordinates.verticalTransform"];
  const activeVerticalDetails = getVerticalGridResourceDetails(activeVerticalGrid);
  const activeTerrainResidual = appliedConfig?.renderer === "cesium"
    ? getCurrentTerrainAlignmentResidual(
        approvedTerrainAlignmentProvenance,
        {
          source: appliedSource,
          terrainUrl: appliedConfig.terrainUrl,
          verticalTransformIdentity: getVerticalTransformIdentity(activeVerticalGrid),
          heightOffsetMeters: appliedConfig.heightOffsetMeters,
        },
        sameSource,
      )
    : undefined;
  const verticalReference = activeRuntime
    ? createPointVerticalReferenceContext(
        activeRuntime.getMetadata(),
        activeVerticalGrid,
        appliedConfig?.heightOffsetMeters ?? 0,
        activeTerrainResidual,
      )
    : undefined;
  updatePointVerticalReferenceContext();
  contextElement.textContent = model.context;
  summary.textContent = model.lifecycle;
  healthDiagnostics.update({
    lifecycle: model.lifecycle,
    renderedPoints: model.renderedPoints,
    renderedNodes: model.renderedNodes,
    selectedNodes: model.selectedNodes,
    updateCount: model.updateCount,
    rangeRequests: model.rangeRequests,
    rangeBytes: model.rangeBytesLatestUpdate,
    rangeDuration: model.rangeDuration,
    updateDuration: model.updateDuration,
    selectionDuration: model.selectionDuration,
    decodeDuration: model.decodeDuration,
    preparationDuration: model.preparationDuration,
    crsDuration: model.crsDuration,
    rendererDuration: model.rendererDuration,
    renderInterval: model.renderInterval,
    renderCadence: model.approximateRenderCadence,
    loadElapsed: model.loadElapsed,
    firstVisible: model.firstVisiblePoints,
    longestLongTask: model.longestLongTask,
    cacheBytes: model.cacheBytes,
    cacheBudget: model.cacheBudget,
    cacheEntries: model.cacheEntries,
    cacheActivity: `${model.cacheHits} hits · ${model.cacheMisses} misses · ${model.cacheEvictions} evictions`,
    cacheEvictions: model.cacheBytesEvicted,
    workerSummary: model.workerSummary,
    workerDetails: model.workerDetails,
    sourceVerticalCrs: verticalReference?.sourceVerticalCrs,
    sourceHeightKind: verticalReference?.sourceHeightKind,
    sourceVerticalUnits: verticalReference?.sourceVerticalUnits,
    verticalTransform: describeVerticalGrid(activeVerticalGrid),
    verticalGridCoverage: activeVerticalDetails
      ? `${activeVerticalDetails.extent} · SHA-256 ${activeVerticalDetails.sha256}`
      : "No validated vertical grid applied",
    manualHeightOffset: appliedConfig
      ? `${appliedConfig.heightOffsetMeters} m · independent caller correction to ellipsoidal height`
      : undefined,
    terrainResidual: activeTerrainResidual === undefined
      ? "None approved · Terrain sampling is separate from datum conversion"
      : `${activeTerrainResidual} m · visual Terrain residual, not a vertical-datum conversion`,
  });

  dataDiagnostics.update({
    selectedPointCost: model.selectedPointCost,
    visibleLevels: model.visibleLevels,
    hierarchyRequests: model.hierarchyRequests,
    hierarchyBytes: model.hierarchyBytes,
    hierarchyCache: model.hierarchyCache,
    transitionSummary: model.transitionSummary,
    configuredBudget: model.configuredBudget,
    maxScreenSpaceError: model.maxScreenSpaceError,
    acceptedRefinements: model.acceptedRefinements,
    refinementAlgorithm: model.refinementAlgorithm,
    focusState: model.focusState,
    focusCandidates: model.focusCandidates,
    focusRefinements: model.focusRefinements,
  });
};

const refreshSnapshot = (): void => {
  if (!activeRuntime) {
    updateSnapshot(undefined);
    renderDiagnosticsDashboard(undefined);
    return;
  }
  try {
    const runtime = activeRuntime;
    const diagnostics = runtime.getDiagnostics();
    updateSnapshot(diagnostics.snapshot);
    browserMeasurements = {
      ...browserMeasurements,
      renderIntervalMs: runtime.getLatestRenderIntervalMs(),
      ...(browserMeasurements.firstVisiblePointsMs === undefined &&
      diagnostics.snapshot.renderedPoints > 0 &&
      loadInitiatedAt !== undefined
        ? { firstVisiblePointsMs: performance.now() - loadInitiatedAt }
        : {}),
    };
    renderDiagnosticsDashboard(diagnostics);
  } catch {
    updateSnapshot(undefined);
    renderDiagnosticsDashboard(undefined);
  }
};

const observeBrowserLongTasks = (
  runtime: PlaygroundRuntime,
): void => {
  longTaskObserver?.disconnect();
  longTaskObserver = undefined;
  browserMeasurements = {
    ...browserMeasurements,
    longestLongTaskMs: undefined,
  };
  const observerConstructor =
    typeof PerformanceObserver === "undefined" ? undefined : PerformanceObserver;
  if (!supportsLongTaskObservation(observerConstructor))
    return;
  let observer: PerformanceObserver | undefined;
  try {
    observer = new PerformanceObserver((list) => {
      if (activeRuntime !== runtime) return;
      const longest = list
        .getEntries()
        .reduce((maximum, entry) => Math.max(maximum, entry.duration), 0);
      if (longest > 0) {
        browserMeasurements = {
          ...browserMeasurements,
          longestLongTaskMs: Math.max(
            browserMeasurements.longestLongTaskMs ?? 0,
            longest,
          ),
        };
        renderDiagnosticsDashboard(runtime.getDiagnostics());
      }
    });
    observer.observe({ type: "longtask", buffered: false });
    longTaskObserver = observer;
  } catch {
    observer?.disconnect();
    longTaskObserver = undefined;
  }
};

focusModeSelect.addEventListener("change", () => {
  setFocusMode(focusModeSelect.value as PlaygroundFocusMode);
});
focusFollowCursorInput.addEventListener("change", () => {
  if (focusFollowCursorInput.checked) {
    setFocusMode("follow-pointer");
  } else if (refinementConfig.focusMode === "follow-pointer") {
    setFocusMode(focusModeBeforeFollow);
  }
});
focusEnabledInput.addEventListener("change", () => {
  refinementConfig = {
    ...refinementConfig,
    focusEnabled: focusEnabledInput.checked,
  };
  followCursorTracker.setEnabled(
    refinementConfig.focusEnabled && refinementConfig.focusMode === "follow-pointer",
  );
  applyFocusSettings();
});
focusShowGuideInput.addEventListener("change", () => {
  refinementConfig = {
    ...refinementConfig,
    showGuide: focusShowGuideInput.checked,
  };
  updatePendingConfig({ refinementConfig });
  if (appliedConfig) {
    appliedConfig = {
      ...appliedConfig,
      refinementConfig: { ...appliedConfig.refinementConfig, showGuide: refinementConfig.showGuide },
    };
    updateIntegrationExample();
  }
});
focusXInput.addEventListener("change", () => {
  const x = Number(focusXInput.value);
  if (!Number.isFinite(x) || x < 0 || x > 1) {
    focusXInput.value = String(refinementConfig.center.x);
    return;
  }
  setFocusCenter({ ...refinementConfig.center, x });
});
focusYInput.addEventListener("change", () => {
  const y = Number(focusYInput.value);
  if (!Number.isFinite(y) || y < 0 || y > 1) {
    focusYInput.value = String(refinementConfig.center.y);
    return;
  }
  setFocusCenter({ ...refinementConfig.center, y });
});
byId<HTMLButtonElement>("focus-reset").addEventListener("click", () => {
  if (refinementConfig.focusMode === "follow-pointer") {
    refinementConfig = { ...refinementConfig, focusMode: "pinned" };
    focusModeBeforeFollow = "pinned";
    focusFollowCursorInput.checked = false;
    followCursorTracker.setEnabled(false);
  }
  refinementConfig = { ...refinementConfig, center: { x: 0.5, y: 0.5 } };
  followPointerCenter = { x: 0.5, y: 0.5 };
  applyFocusSettings();
});

followCursorTracker.setEnabled(
  refinementConfig.focusMode === "follow-pointer" && refinementConfig.focusEnabled,
);
updateFocusControls();
updateIntegrationExample();

function describeProbeTruth(value: boolean | "unknown", positive: string, negative: string): string {
  return value === true ? positive : value === false ? negative : i18n.t("probe.value.unknown");
}

function describeValidationLevel(value: string): string {
  return value === "strict"
    ? i18n.t("probe.value.strict")
    : value === "compatibility-limited"
      ? i18n.t("probe.value.compatibilityLimited")
      : value;
}

const showProbe = (result: CopcSourceProbeResult): void => {
  const warnings = safeErrorText(result.warnings.join(" "));
  probeDetails.hidden = false;
  byId("probe-reachable").textContent = result.reachable ? i18n.t("probe.value.yes") : i18n.t("probe.value.no");
  byId("probe-http-status").textContent = result.status === undefined ? i18n.t("probe.value.unavailable") : String(result.status);
  byId("probe-partial-status").textContent = result.partialStatus === undefined ? i18n.t("probe.value.unavailable") : String(result.partialStatus);
  byId("probe-cors").textContent = describeProbeTruth(result.corsReadable, i18n.t("probe.value.readable"), i18n.t("probe.value.notReadable"));
  byId("probe-range").textContent = describeProbeTruth(result.rangeSupported, i18n.t("probe.value.supported"), i18n.t("probe.value.unsupported"));
  byId("probe-copc").textContent = describeProbeTruth(result.copcDetected, i18n.t("probe.value.detected"), i18n.t("probe.value.notDetected"));
  byId("probe-point-format").textContent = result.pointFormat === undefined ? i18n.t("probe.value.unavailable") : String(result.pointFormat & 0x3f);
  byId("probe-resource-size").textContent = result.contentLength === undefined ? i18n.t("probe.value.unavailable") : formatDiagnosticBytes(result.contentLength);
  byId("probe-validation").textContent = describeValidationLevel(result.validationLevel);
  probeWarning.textContent = warnings;
  probeWarning.hidden = warnings.length === 0;
  sourceProbe.textContent = i18n.t("probe.complete");
};

function probeFailureReason(result: CopcSourceProbeResult): string | undefined {
  if (result.status !== undefined && result.status >= 400) return `The source returned HTTP ${result.status}. Check the URL and access permissions.`;
  if (result.partialStatus !== undefined && result.partialStatus >= 400) return `The Range request returned HTTP ${result.partialStatus}. Check the host's Range and access configuration.`;
  if (result.corsReadable === false) return "The browser could not read this response because of its CORS policy. The host must allow this page's origin.";
  if (result.rangeSupported === false) return "The host did not provide a usable byte-range response. Configure HTTP Range support without weakening response validation.";
  if (result.validationLevel === "incompatible") return "The source did not satisfy the package's byte-range validation. Check the host's Range and Content-Range responses.";
  if (result.copcDetected === false) return "The readable response does not contain COPC metadata. Choose a COPC LAZ resource.";
  return undefined;
}

const getFilePointFormat = async (file: File): Promise<number | undefined> => {
  if (file.size <= 104) return undefined;
  const header = new Uint8Array(await file.slice(104, 105).arrayBuffer());
  return header.length === 1 ? header[0] & 0x3f : undefined;
};

function clearRuntimeObservations(): void {
  diagnosticsRefreshCleanup?.();
  diagnosticsRefreshCleanup = undefined;
  longTaskObserver?.disconnect();
  longTaskObserver = undefined;
  activeDiagnosticsContext = undefined;
  browserMeasurements = {};
  loadInitiatedAt = undefined;
  updateSnapshot(undefined);
  renderDiagnosticsDashboard(undefined);
}

function destroyActiveRuntime(clearDiagnostics = true): void {
  pointPopover.clear();
  activeRuntimeReady = false;
  if (focusDragPointerId !== undefined) {
    const pointerId = focusDragPointerId;
    focusDragPointerId = undefined;
    if (focusGuideHandle.hasPointerCapture(pointerId)) focusGuideHandle.releasePointerCapture(pointerId);
    activeRuntime?.setFocusDragging(false);
  }
  if (dragFocusFrame !== undefined) cancelAnimationFrame(dragFocusFrame);
  if (dragFocusTimer !== undefined) window.clearTimeout(dragFocusTimer);
  dragFocusFrame = undefined;
  dragFocusTimer = undefined;
  pendingDragCenter = undefined;
  if (focusConfigSyncTimer !== undefined) window.clearTimeout(focusConfigSyncTimer);
  focusConfigSyncTimer = undefined;
  activeRuntime?.destroy();
  activeRuntime = undefined;
  followCursorTracker.refreshTarget();
  activeRuntimeHost?.remove();
  activeRuntimeHost = undefined;
  if (clearDiagnostics) clearRuntimeObservations();
  updateFocusGuidePosition();
}

function disposeCandidate(runtime: PlaygroundRuntime | undefined, host: HTMLDivElement): void {
  runtime?.destroy();
  host.remove();
}

function releasePendingRuntime(): void {
  const runtime = pendingRuntime;
  const host = pendingRuntimeHost;
  pendingRuntime = undefined;
  pendingRuntimeHost = undefined;
  if (host) disposeCandidate(runtime, host);
}

type PlaygroundCrsMetadataView = {
  readonly wkt: { readonly format: string; readonly metadataSupport: string };
  readonly horizontal: {
    readonly units: { readonly name?: string; readonly kind: string };
    readonly identity?: {
      readonly authority?: string;
      readonly code?: string;
      readonly name: string;
    };
  };
  readonly vertical: {
    readonly units: { readonly name?: string; readonly kind: string };
    readonly heightKind: { readonly value: string; readonly certainty: string };
  };
  readonly reasons: readonly { readonly code: string; readonly message: string }[];
};

function renderLoadedMetadata(): void {
  const metadata = activeRuntime?.getMetadata();
  // Pages intentionally pins its released package; this structural view lets
  // the UI show the optional workspace diagnostic after that release includes it.
  const crsDiagnostic = metadata
    ? (metadata as typeof metadata & { crsDiagnostic?: PlaygroundCrsMetadataView })
        .crsDiagnostic
    : undefined;
  metadataSummary.hidden = appliedSource === undefined;
  byId("metadata-point-count").textContent = metadata && Number.isFinite(metadata.pointCount)
    ? new Intl.NumberFormat("en-US").format(metadata.pointCount)
    : "Not available";
  byId("metadata-point-format").textContent = activePointFormat === undefined
    ? "Not available"
    : String(activePointFormat & 0x3f);
  byId("metadata-bounds").textContent = metadata?.bounds
    ? `X ${metadata.bounds.minX}–${metadata.bounds.maxX}; Y ${metadata.bounds.minY}–${metadata.bounds.maxY}; Z ${metadata.bounds.minZ}–${metadata.bounds.maxZ} (source CRS units)`
    : "Not available";
  byId("metadata-crs").textContent = metadata?.wkt?.trim()
    ? crsDiagnostic
      ? [
          crsDiagnostic.horizontal.identity?.authority && crsDiagnostic.horizontal.identity.code
            ? `${crsDiagnostic.horizontal.identity.authority}:${crsDiagnostic.horizontal.identity.code}`
            : crsDiagnostic.horizontal.identity?.name ?? "Horizontal CRS unknown",
          `height ${crsDiagnostic.vertical.heightKind.value} (${crsDiagnostic.vertical.heightKind.certainty})`,
          `${crsDiagnostic.wkt.format} metadata ${crsDiagnostic.wkt.metadataSupport}`,
        ].join(" · ")
      : "WKT provided by source"
    : metadata
      ? "Not provided by source"
      : "Not available";
  byId("metadata-crs-units").textContent = crsDiagnostic
    ? `Horizontal ${crsDiagnostic.horizontal.units.name ?? "unknown"} (${crsDiagnostic.horizontal.units.kind}); vertical ${crsDiagnostic.vertical.units.name ?? "unknown"} (${crsDiagnostic.vertical.units.kind})`
    : "Not available";
  byId("metadata-crs-diagnostic").textContent = crsDiagnostic
    ? crsDiagnostic.reasons.length > 0
      ? crsDiagnostic.reasons.map((reason) => `${reason.code}: ${reason.message}`).join(" ")
      : "No CRS metadata issues reported. Transform support is backend-dependent."
    : "Not available";
  byId("metadata-backend").textContent = appliedConfig?.backend ?? "Not available";
  byId("metadata-renderer").textContent = appliedConfig?.renderer === "three" ? "Three.js" : appliedConfig?.renderer === "cesium" ? "Cesium" : "Not available";
}

function selectedRemoteSource(): { url: string; name: string } | undefined {
  if (remoteSelect.value === "custom") {
    try {
      const parsed = new URL(customUrlInput.value.trim());
      if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return undefined;
      return { url: parsed.href, name: "Custom URL" };
    } catch {
      return undefined;
    }
  }
  if (remoteSelect.value === "chicago") {
    return { url: "https://data.pointcloud.org/chicago-downtown/chicago-downtown.copc.laz", name: "Chicago Downtown" };
  }
  return { url: "https://data.pointcloud.org/autzen/autzen-classified.copc.laz", name: "Autzen Stadium" };
}

function updateRemoteLoadState(): void {
  const selected = selectedRemoteSource();
  const invalidConfiguration =
    validatePlaygroundConfig(pendingConfig, verticalGridResources.hostValidators).length > 0 ||
    invalidNumericInputs.size > 0 ||
    (schemaPanel?.getValidationErrors().length ?? 0) > 0;
  const hasMatchingProbe = selected !== undefined &&
    currentProbeResult !== undefined &&
    currentProbeSourceUrl === selected.url &&
    currentProbeGeneration === sourceSelectionGeneration;
  const knownIncompatible = hasMatchingProbe && Boolean(probeFailureReason(currentProbeResult!));
  remoteLoadButton.disabled =
    activeLoadPending ||
    activeProbePending ||
    invalidConfiguration ||
    selected === undefined ||
    knownIncompatible;
}

const loadSource = async (
  source: PlaygroundSource,
  sourceName: string,
  options: {
    preserveCamera?: boolean;
    selectionGeneration: number;
    probeResult?: CopcSourceProbeResult;
    initiatedAt?: number;
    config?: IntegrationCodeConfig;
  },
): Promise<void> => {
  const requestGeneration = ++loadGeneration;
  releasePendingRuntime();
  const current = () => !disposed && requestGeneration === loadGeneration && options.selectionGeneration === sourceSelectionGeneration;
  if (!current()) return;
  const loadStartedAt = options.initiatedAt ?? performance.now();
  let loadConfig = clonePlaygroundConfig(options.config ?? captureWorkbenchConfig());
  const configurationErrors = [
    ...validatePlaygroundConfig(loadConfig, verticalGridResources.hostValidators),
    ...invalidNumericInputs.values(),
    ...(schemaPanel?.getValidationErrors() ?? []),
  ];
  if (configurationErrors.length > 0) {
    setStatus(`Settings must be corrected before loading: ${[...new Set(configurationErrors)].join(" ")}`, "error");
    return;
  }
  const priorRuntime = activeRuntime;
  const priorCamera = options.preserveCamera && priorRuntime?.renderer === loadConfig.renderer
    ? priorRuntime.getCameraState()
    : undefined;
  const capturedInteractionVersion = cameraInteractionVersion;
  const probeResult = options.probeResult;
  const host = document.createElement("div");
  host.className = "runtime-host";
  host.setAttribute("aria-hidden", "true");
  host.style.visibility = "hidden";
  viewport.append(host);
  pendingRuntimeHost = host;
  activeLoadPending = true;
  updateRemoteLoadState();
  updateApplyState();
  setStatus(i18n.t("status.loadingName", { name: sourceName }), "loading");
  let candidate: PlaygroundRuntime | undefined;
  let candidateDisposed = false;
  const disposeLocalCandidate = (): void => {
    if (candidateDisposed) return;
    candidateDisposed = true;
    disposeCandidate(candidate, host);
  };
  try {
    const pointFormat = source instanceof File ? await getFilePointFormat(source) : probeResult?.pointFormat;
    const rgbUnsupported = pointFormat !== undefined && !knownRgbFormats.has(pointFormat & 0x3f);
    if (rgbUnsupported && loadConfig.colorMode === "rgb") {
      loadConfig = { ...loadConfig, colorMode: "elevation" };
    }
    if (!current()) {
      disposeLocalCandidate();
      return;
    }
    const created = await createPlaygroundRuntime(
      {
        renderer: loadConfig.renderer,
        backend: loadConfig.backend,
        source,
        sourceName,
        terrainUrl: loadConfig.terrainUrl,
        heightOffsetMeters: loadConfig.heightOffsetMeters,
        colorMode: loadConfig.colorMode,
        pointSize: loadConfig.pointSize,
        maxNodes: loadConfig.maxNodes,
        maxDepth: loadConfig.maxDepth,
        maxScreenSpaceError: loadConfig.maxScreenSpaceError,
        maxRenderDistanceMeters: loadConfig.maxRenderDistanceMeters,
        maxRenderedPoints: loadConfig.maxRenderedPoints,
        maxPointCacheBytes: loadConfig.maxPointCacheBytes,
        refinementAlgorithm: loadConfig.refinementAlgorithm,
        schemaOptionValues: loadConfig.schemaOptionValues,
        hostValidators: verticalGridResources.hostValidators,
        ...(loadConfig.classificationFilter === undefined ? {} : { classificationFilter: loadConfig.classificationFilter }),
        container: host,
        onPointPicked: (point) => {
          if (activeRuntime === candidate) {
            pointPopover.setSelection(point);
            terrainAlignmentControl?.update();
          }
        },
        onPointPositionChanged: (position) => {
          if (activeRuntime === candidate)
            pointPopover.updatePosition(position);
        },
        isCurrent: current,
        onLayerLoadStart: () => {},
        onLayerLoadComplete: () => {},
        onError: (message) => { if (candidate && activeRuntime === candidate) setStatus(safeErrorText(message), "error"); },
      },
      layerFactory,
    );
    if (!created) {
      disposeLocalCandidate();
      return;
    }
    candidate = created;
    if (!current()) {
      disposeLocalCandidate();
      return;
    }
    pendingRuntime = candidate;
    pendingRuntimeHost = host;
    const focus = effectiveRefinementFocus(
      loadConfig.refinementConfig.center,
      loadConfig.renderer,
      loadConfig.refinementConfig,
    );
    candidate.setRefinementFocus(focus);
    await candidate.ready;
    if (!current()) {
      disposeLocalCandidate();
      return;
    }

    let committedConfig: IntegrationCodeConfig = {
      ...loadConfig,
      refinementConfig: { ...loadConfig.refinementConfig, center: { ...loadConfig.refinementConfig.center } },
    };
    if (candidate.renderer === "cesium" && pendingConfig.renderer === "cesium") {
      const styleUpdate: CopcCesiumPointStyleUpdate = {};
      if (pendingConfig.colorMode !== loadConfig.colorMode && !(rgbUnsupported && pendingConfig.colorMode === "rgb")) {
        styleUpdate.colorMode = pendingConfig.colorMode;
      }
      if (!sameClassificationFilter(pendingConfig.classificationFilter, loadConfig.classificationFilter)) {
        styleUpdate.classificationFilter = pendingConfig.classificationFilter ?? null;
      }
      if (Object.keys(styleUpdate).length > 0) candidate.setStyle?.(styleUpdate);
      const actualStyle = candidate.getStyle?.();
      if (actualStyle) {
        if (!isWorkbenchColorMode(actualStyle.colorMode)) {
          throw new Error("The candidate Cesium layer returned a color mode this Workbench does not offer.");
        }
        committedConfig = {
          ...committedConfig,
          colorMode: actualStyle.colorMode,
          classificationFilter: normalizeClassificationFilter(actualStyle.classificationFilter),
        };
      }
      const pendingFocusCenter = pendingConfig.refinementConfig.focusMode === "follow-pointer"
        ? followPointerCenter
        : pendingConfig.refinementConfig.center;
      const pendingFocus = effectiveRefinementFocus(
          pendingFocusCenter,
          "cesium",
          pendingConfig.refinementConfig,
        );
      if (
        JSON.stringify(pendingConfig.refinementConfig) !== JSON.stringify(loadConfig.refinementConfig) ||
        JSON.stringify(pendingFocusCenter) !== JSON.stringify(loadConfig.refinementConfig.center)
      ) {
        candidate.setRefinementFocus(pendingFocus);
        committedConfig = {
          ...committedConfig,
          refinementConfig: {
            ...pendingConfig.refinementConfig,
            center: { ...pendingConfig.refinementConfig.center },
          },
        };
      }
    }

    const cameraToRestore = priorRuntime?.renderer === candidate.renderer
      ? capturedInteractionVersion === cameraInteractionVersion
        ? priorCamera
        : priorRuntime.getCameraState()
      : undefined;
    const shouldAutoZoom =
      cameraToRestore === undefined &&
      capturedInteractionVersion === cameraInteractionVersion;
    destroyActiveRuntime(true);
    host.style.visibility = "visible";
    host.removeAttribute("aria-hidden");
    activeRuntime = candidate;
    activeRuntimeHost = host;
    candidateDisposed = true;
    pendingRuntime = undefined;
    pendingRuntimeHost = undefined;
    activeRuntimeReady = true;
    activeSourceName = sourceName;
    appliedSource = source;
    activeProbeResult = probeResult;
    activePointFormat = pointFormat;
    if (rgbUnsupported && pendingConfig.colorMode === "rgb") {
      pendingConfig = { ...pendingConfig, colorMode: "elevation" };
    }
    appliedConfig = committedConfig;
    updatePointVerticalReferenceContext();
    activeDiagnosticsContext = {
      sourceLabel: displaySourceLabel(sourceName, typeof source === "string" ? source : undefined),
      renderer: loadConfig.renderer,
      config: appliedConfig,
      sourceKind: source instanceof File ? "local" : "http",
      ...(source instanceof File ? { sourceSizeBytes: source.size } : probeResult?.contentLength === undefined ? {} : { sourceSizeBytes: probeResult.contentLength }),
      ...(probeResult?.status === undefined ? {} : { sourceHttpStatus: probeResult.status }),
      ...(probeResult?.partialStatus === undefined ? {} : { sourcePartialHttpStatus: probeResult.partialStatus }),
      ...(probeResult ? { corsReadable: probeResult.corsReadable, rangeSupported: probeResult.rangeSupported, copcDetected: probeResult.copcDetected } : {}),
    };
    loadInitiatedAt = loadStartedAt;
    browserMeasurements = { loadElapsedMs: performance.now() - loadStartedAt };
    if (cameraToRestore) candidate.setCameraState(cameraToRestore);
    integrationCodePanel.setSourcePrivacySelection(
      source,
      typeof source === "string" && !isPotentiallySensitiveSource(source),
    );
    updateColorChoices(activePointFormat);
    observeBrowserLongTasks(candidate);
    followPointerCenter = { ...refinementConfig.center };
    followCursorTracker.refreshTarget();
    diagnosticsRefreshCleanup = createDiagnosticsRefreshLoop(
      () => activeRuntime,
      (currentRuntime) => {
        if (currentRuntime) refreshSnapshot();
        else { updateSnapshot(undefined); renderDiagnosticsDashboard(undefined); }
      },
    );
    activeLoadPending = false;
    updateRemoteLoadState();
    renderLoadedMetadata();
    syncPendingControls();
    updateApplyState();
    syncRendererLabels();
    setStatus(i18n.t("status.loaded", { name: sourceName }), "ready");
    viewerCaption.textContent = i18n.t("viewport.captionStreaming", {
      renderer: loadConfig.renderer === "cesium" ? "Cesium" : "Three.js",
    });
    refreshSnapshot();
    if (shouldAutoZoom && candidate.renderer === "cesium" && candidate.zoomTo) {
      void candidate.zoomTo().catch((error: unknown) => {
        if (activeRuntime !== candidate) return;
        setStatus(
          `Loaded ${sourceName}, but camera positioning failed: ${safeErrorText(error)}`,
          "error",
        );
      });
    }
  } catch (error) {
    disposeLocalCandidate();
    if (!current()) return;
    if (pendingRuntime === candidate) {
      pendingRuntime = undefined;
      pendingRuntimeHost = undefined;
    }
    activeLoadPending = false;
    updateRemoteLoadState();
    updateApplyState();
    const reason = safeErrorText(error);
    const browserHint = typeof source === "string"
      ? " Check host CORS and Range support; browser network errors can hide the cause."
      : "";
    setStatus(
      activeRuntime
        ? `Could not load ${sourceName}: ${reason}${browserHint} The previous layer is still active.`
        : `Could not load ${sourceName}: ${reason}${browserHint}`,
      "error",
    );
  }
};

function resetProbeState(message: string): void {
  currentProbeResult = undefined;
  currentProbeSourceUrl = undefined;
  currentProbeGeneration = undefined;
  probeDetails.hidden = true;
  probeWarning.hidden = true;
  probeWarning.textContent = "";
  sourceProbe.textContent = message;
  updateRemoteLoadState();
}

function invalidateSourceSelection(message = i18n.t("probe.changed")): number {
  sourceSelectionGeneration += 1;
  probeGeneration += 1;
  probeController?.abort();
  probeController = undefined;
  activeProbePending = false;
  loadGeneration += 1;
  releasePendingRuntime();
  activeLoadPending = false;
  probeSourceButton.disabled = false;
  resetProbeState(message);
  if (activeRuntimeReady) setStatus(i18n.t("status.loaded", { name: activeSourceName }), "ready");
  else setStatus(i18n.t("status.waitingForSource"), "unknown");
  updateApplyState();
  return sourceSelectionGeneration;
}

const syncCustomUrlVisibility = (): void => {
  const isCustom = remoteSelect.value === "custom";
  customUrlInput.disabled = !isCustom;
  customUrlGroup.hidden = !isCustom;
};

remoteSelect.addEventListener("change", () => {
  syncCustomUrlVisibility();
  invalidateSourceSelection();
  removeSharedSourceParam();
});
syncCustomUrlVisibility();
if (shareSourceFromUrl) {
  remoteSelect.value = "custom";
  syncCustomUrlVisibility();
  customUrlInput.value = shareSourceFromUrl;
  resetProbeState("A safe source URL was restored. Click Load source or Probe source.");
}
customUrlInput.addEventListener("input", () => {
  if (remoteSelect.value === "custom") {
    invalidateSourceSelection();
    removeSharedSourceParam();
  }
});
terrainProviderUrlInput.addEventListener("input", () => {
  updatePendingConfig({ terrainUrl: terrainProviderUrlInput.value.trim() });
});

async function runRemoteProbe(
  selected: { url: string; name: string },
  options: { readonly forLoad?: boolean } = {},
): Promise<CopcSourceProbeResult | undefined> {
  const selection = sourceSelectionGeneration;
  const request = ++probeGeneration;
  probeController?.abort();
  const controller = new AbortController();
  probeController = controller;
  activeProbePending = true;
  currentProbeResult = undefined;
  currentProbeSourceUrl = undefined;
  currentProbeGeneration = undefined;
  probeSourceButton.disabled = true;
  updateRemoteLoadState();
  sourceProbe.textContent = i18n.t("probe.checking");
  setInlineSourceFeedback(
    options.forLoad
      ? i18n.t("probe.checkingNamed", { name: selected.name })
      : i18n.t("probe.checkingShort"),
    "loading",
  );
  probeDetails.hidden = true;
  probeWarning.hidden = true;
  try {
    const { probeCopcSource } = await import("@frillab/copc-adapter/cesium");
    const result = await probeCopcSource(selected.url, { signal: controller.signal });
    if (selection !== sourceSelectionGeneration || request !== probeGeneration) return undefined;
    currentProbeResult = result;
    currentProbeSourceUrl = selected.url;
    currentProbeGeneration = selection;
    showProbe(result);
    const failure = probeFailureReason(result);
    if (failure) {
      sourceProbe.textContent = `Probe found an incompatible source. ${failure}`;
      setInlineSourceFeedback(failure, "error");
      if (!activeRuntimeReady) setStatus(`Could not load ${selected.name}: ${failure}`, "error");
    } else if (!result.reachable) {
      sourceProbe.textContent = "The browser exposed no HTTP response, so compatibility is unknown. This may be a CORS, network, or host access issue. Retry Probe, or choose Load for an explicit attempt using the package's normal response validation.";
      if (!options.forLoad) {
        setInlineSourceFeedback("Probe checks are unknown; Load source will make an explicit attempt.", "unknown");
      }
    } else if (result.corsReadable !== true || result.rangeSupported !== true || result.copcDetected !== true) {
      sourceProbe.textContent = "Probe completed with unknown checks. Review the warnings; Load remains an explicit attempt and may still fail.";
      if (!options.forLoad) {
        setInlineSourceFeedback("Probe completed with warnings; review details in Source tab.", "unknown");
      }
    } else if (!options.forLoad) {
      setInlineSourceFeedback(i18n.t("probe.passedReady"), "ready");
    }
    if (!failure && !options.forLoad && !activeRuntimeReady) {
      setStatus(
        result.reachable && result.corsReadable === true && result.rangeSupported === true && result.copcDetected === true
          ? i18n.t("probe.readyToLoad")
          : i18n.t("probe.unknownAttempt"),
        "unknown",
      );
    }
    return result;
  } catch (error) {
    if (selection !== sourceSelectionGeneration || request !== probeGeneration) return undefined;
    const message = safeErrorText(error);
    resetProbeState(`The browser could not complete the probe. CORS or a network error may hide the cause. Check the URL and host policy, then retry. Details: ${message}`);
    setInlineSourceFeedback(`Probe failed: ${message}`, "error");
    if (!activeRuntimeReady) setStatus("Probe failed; no source was loaded.", "error");
    return undefined;
  } finally {
    if (probeController === controller) {
      probeController = undefined;
      activeProbePending = false;
      probeSourceButton.disabled = false;
      updateRemoteLoadState();
    }
  }
}

probeSourceButton.addEventListener("click", async () => {
  const selected = selectedRemoteSource();
  if (!selected) {
    resetProbeState(i18n.t("probe.invalidUrl"));
    setInlineSourceFeedback(i18n.t("probe.invalidUrl"), "error");
    return;
  }
  await runRemoteProbe(selected);
});

remoteLoadButton.addEventListener("click", async () => {
  const selected = selectedRemoteSource();
  if (!selected) {
    resetProbeState(i18n.t("probe.invalidUrl"));
    setInlineSourceFeedback(i18n.t("probe.invalidUrl"), "error");
    return;
  }
  const selection = sourceSelectionGeneration;
  const initiatedAt = performance.now();
  let probe =
    currentProbeResult !== undefined &&
    currentProbeSourceUrl === selected.url &&
    currentProbeGeneration === selection
      ? currentProbeResult
      : undefined;
  if (!probe) {
    probe = await runRemoteProbe(selected, { forLoad: true });
    if (!probe || selection !== sourceSelectionGeneration) return;
  }
  const failure = probeFailureReason(probe);
  if (failure) {
    sourceProbe.textContent = `This source cannot be loaded from the probe result. ${failure}`;
    setInlineSourceFeedback(failure, "error");
    updateRemoteLoadState();
    return;
  }
  void loadSource(selected.url, selected.name, {
    selectionGeneration: selection,
    probeResult: probe,
    initiatedAt,
  });
});
updateRemoteLoadState();

const rejectLocalFile = (message: string): void => {
  invalidateSourceSelection("Local file selection was rejected.");
  setStatus(message, "error");
};

const loadLocalFile = (file: File): Promise<void> => {
  removeSharedSourceParam();
  const selectionGeneration = invalidateSourceSelection("Local file selected. HTTP CORS and Range checks do not apply.");
  return loadSource(file, file.name, { selectionGeneration, initiatedAt: performance.now() });
};

fileInput.addEventListener("change", () => {
  const file = fileInput.files?.[0];
  fileInput.value = "";
  if (!file) return;
  processLocalCopcFile(file, { onFile: loadLocalFile, onError: rejectLocalFile });
});

const copcFileDropTarget = mountCopcFileDropTarget({
  onFile: loadLocalFile,
  onError: rejectLocalFile,
});

function applyLocale(): void {
  const locale = i18n.getLocale();
  document.title = i18n.t("app.title");
  localeSelect.value = locale;
  localeSelect.setAttribute("aria-label", i18n.t("header.languageAria"));
  headerBrand.setAttribute("aria-label", i18n.t("app.brandHomeAria"));
  const badgeEl = headerBrand.querySelector<HTMLElement>(".brand-badge");
  if (badgeEl) badgeEl.textContent = i18n.t("app.badge");
  const docsTextEl = docsLink.querySelector<HTMLElement>("#header-docs-text");
  if (docsTextEl) docsTextEl.textContent = i18n.t("header.docs");
  docsLink.href =
    locale === "ko"
      ? "https://frillab.github.io/copc-adapter/ko/"
      : "https://frillab.github.io/copc-adapter/";
  syncThemeToggle(themeController.getResolvedTheme());

  workbenchLayout.setLabels({
    leftLabel: i18n.t("workbench.leftLabel"),
    rightLabel: i18n.t("workbench.rightLabel"),
    leftToggleLabel: i18n.t("workbench.leftLabel"),
    rightToggleLabel: i18n.t("workbench.rightLabel"),
    formatToggle: (action, panelLabel) =>
      i18n.t(
        action === "collapse"
          ? "workbench.panel.collapse"
          : "workbench.panel.expand",
        {
          panel: locale === "en" ? panelLabel.toLowerCase() : panelLabel,
        },
      ),
  });
  rightTabs.setTabLabels(
    {
      code: i18n.t("workbench.tab.code"),
      source: i18n.t("workbench.tab.source"),
      health: i18n.t("workbench.tab.health"),
      data: i18n.t("workbench.tab.data"),
    },
    i18n.t("workbench.rightLabel"),
  );

  // Source panel
  byId("source-heading").textContent = i18n.t("source.heading");
  byId("remote-source-label").textContent = i18n.t("source.datasetLabel");
  const datasetOptions = remoteSelect.options;
  if (datasetOptions[0]) datasetOptions[0].textContent = i18n.t("source.dataset.autzen");
  if (datasetOptions[1]) datasetOptions[1].textContent = i18n.t("source.dataset.chicago");
  if (datasetOptions[2]) datasetOptions[2].textContent = i18n.t("source.dataset.custom");
  byId("custom-url-label").textContent = i18n.t("source.customUrlLabel");
  byId("url-help").textContent = i18n.t("source.customUrlHelp");
  remoteLoadButton.textContent = i18n.t("source.load");
  probeSourceButton.textContent = i18n.t("source.probe");
  probeSourceButton.title = i18n.t("source.probeTitle");
  byId("local-file-title").textContent = i18n.t("source.localTitle");
  byId("local-file-subtitle").textContent = i18n.t("source.localSubtitle");
  byId("source-about-summary").textContent = i18n.t("source.aboutSummary");
  byId("source-about-body").textContent = i18n.t("source.aboutBody");
  probeDetails.setAttribute("aria-label", i18n.t("probe.detailsAria"));
  byId("metadata-heading").textContent = i18n.t("metadata.heading");

  for (const el of document.querySelectorAll<HTMLElement>("[data-i18n]")) {
    const key = el.dataset.i18n;
    const translated = key ? i18n.tOptional(key) : undefined;
    if (translated !== undefined) el.textContent = translated;
  }

  // Viewport & Camera
  byId("viewer-subtitle").textContent = i18n.t("viewport.subtitle");
  byId("camera-label").textContent = i18n.t("viewport.camera");
  cameraControl.setLabel(i18n.t("viewport.cameraViewAria"));
  cameraControl.setOptions([
    { value: "overview", label: i18n.t("viewport.camera.overview") },
    { value: "near", label: i18n.t("viewport.camera.near") },
    { value: "far", label: i18n.t("viewport.camera.far") },
  ]);
  byId("hud-points-unit").textContent = i18n.t("viewport.pointsUnit");
  byId("hud-nodes-unit").textContent = i18n.t("viewport.nodesUnit");

  // Terrain, Classification, Focus
  byId("terrain-provider-heading").textContent = i18n.t("terrain.heading");
  const terrainUrlLabelSpan = byId("terrain-provider-url-label").querySelector("span");
  if (terrainUrlLabelSpan) terrainUrlLabelSpan.textContent = i18n.t("terrain.urlLabel");
  byId("terrain-provider-hint").textContent = i18n.t("terrain.hint");

  byId("classification-heading-text").textContent = i18n.t("classification.heading");
  byId("classification-include-enabled-text").textContent = i18n.t("classification.useInclude");
  byId("classification-include-label").textContent = i18n.t("classification.includeLabel");
  byId("classification-exclude-enabled-text").textContent = i18n.t("classification.useExclude");
  byId("classification-exclude-label").textContent = i18n.t("classification.excludeLabel");
  byId("classification-catalog-label").textContent = i18n.t("classification.catalogLabel");
  if (classificationCatalog.options[0]) {
    classificationCatalog.options[0].textContent = i18n.t("classification.catalogPlaceholder");
  }
  classificationAddInclude.textContent = i18n.t("classification.addInclude");
  classificationAddExclude.textContent = i18n.t("classification.addExclude");
  byId("classification-catalog-hint").textContent = i18n.t("classification.catalogHint");
  applyClassificationButton.textContent = i18n.t("classification.apply");
  clearClassificationButton.textContent = i18n.t("classification.clear");

  byId("focus-heading").textContent = i18n.t("focus.heading");
  byId("focus-mode-label").textContent = i18n.t("focus.modeLabel");
  if (focusModeSelect.options[0]) focusModeSelect.options[0].textContent = i18n.t("focus.mode.autoCenter");
  if (focusModeSelect.options[1]) focusModeSelect.options[1].textContent = i18n.t("focus.mode.centerBoost");
  if (focusModeSelect.options[2]) focusModeSelect.options[2].textContent = i18n.t("focus.mode.pinned");
  byId("focus-algorithm-hint").textContent = i18n.t("focus.algorithmHint");
  byId("focus-enabled-text").textContent = i18n.t("focus.enabled");
  byId("focus-follow-cursor-text").textContent = i18n.t("focus.followCursor");
  byId("focus-reset").textContent = i18n.t("focus.resetCenter");
  byId("focus-show-guide-text").textContent = i18n.t("focus.showGuide");
  focusRadiusSlider.setLabel(
    i18n.t("focus.radiusLabel"),
    (value) => i18n.t("focus.radiusValue", { value: formatUiNumber(value) }),
  );
  focusBiasSlider.setLabel(i18n.t("focus.biasLabel"));

  // Footer actions & statusbar
  applyChangesButton.textContent = i18n.t("config.apply");
  byId("reset-defaults").textContent = i18n.t("config.reset");
  byId("footer-privacy-note").textContent = i18n.t("status.clientSideNote");

  // Shared schema panel, code panel, diagnostics, popover, drop overlay
  schemaPanel?.refreshLocale();
  terrainAlignmentControl?.update();
  updateColorChoices(activePointFormat);
  integrationCodePanel.setLabels({
    heading: i18n.t("code.heading"),
    intro: i18n.t("code.intro"),
    detailAria: i18n.t("code.detailAria"),
    minimal: i18n.t("code.minimal"),
    explicit: i18n.t("code.explicit"),
    terrainRecipe: i18n.t("code.terrainRecipe"),
    copyCode: i18n.t("code.copyCode"),
    copied: i18n.t("code.copied"),
    copyFailed: i18n.t("code.copyFailed"),
    includeExactSource: i18n.t("code.includeExactSource"),
    installLabel: i18n.t("code.installLabel"),
    copyInstall: i18n.t("code.copyInstall"),
    includeShareSource: i18n.t("code.includeShareSource"),
    copyShare: i18n.t("code.copyShare"),
  });

  byId("diagnostics-health-heading").textContent = i18n.t("diagnostics.healthHeading");
  const diagnosticFields: Record<string, string> = {};
  for (const section of [...PLAYGROUND_HEALTH_SECTIONS, ...PLAYGROUND_DATA_SECTIONS]) {
    for (const field of section.fields) {
      const translated = i18n.tOptional(`diagnostics.field.${field.key}`);
      if (translated) diagnosticFields[field.key] = translated;
    }
  }
  healthDiagnostics.setLabels({
    sections: {
      "playground-health-runtime": i18n.t("diagnostics.section.runtime"),
      "playground-health-range": i18n.t("diagnostics.section.range"),
      "playground-health-processing": i18n.t("diagnostics.section.processing"),
      "playground-health-resources": i18n.t("diagnostics.section.resources"),
      "playground-health-vertical-reference": i18n.t("diagnostics.section.verticalRef"),
    },
    fields: diagnosticFields,
    unavailableLabel: i18n.t("metadata.notAvailable"),
  });
  dataDiagnostics.setLabels({
    sections: {
      "playground-data-hierarchy": i18n.t("diagnostics.section.hierarchy"),
      "playground-data-refinement": i18n.t("diagnostics.section.refinement"),
    },
    fields: diagnosticFields,
    unavailableLabel: i18n.t("metadata.notAvailable"),
  });

  pointPopover.setLabels({
    ariaLabel: i18n.t("popover.ariaLabel"),
    title: i18n.t("popover.title"),
    closeAria: i18n.t("popover.closeAria"),
    moreDetails: i18n.t("popover.moreDetails"),
  });
  copcFileDropTarget.setLabels({
    ariaLabel: i18n.t("drop.ariaLabel"),
    title: i18n.t("drop.title"),
    detail: i18n.t("drop.detail"),
  });

  // Sync dynamic state displays
  if (!activeRuntimeReady && !activeLoadPending && !activeProbePending) {
    setStatus(i18n.t("status.waitingForSource"), "unknown");
    setInlineSourceFeedback(i18n.t("source.readyHint"), "unknown");
    if (!currentProbeResult && !shareSourceFromUrl) {
      sourceProbe.textContent = i18n.t("probe.initial");
    }
  } else if (activeRuntimeReady && !activeLoadPending) {
    setStatus(i18n.t("status.loaded", { name: activeSourceName }), "ready");
  }
  syncRendererLabels();
  updateApplyState();
  updateFocusControls();
  updateClassificationControls();
  updateIntegrationExample();
  refreshSnapshot();
}

i18n.subscribe(() => applyLocale());
applyLocale();

applyChangesButton.addEventListener("click", () => {
  if (!appliedSource || !appliedConfig || validatePlaygroundConfig(pendingConfig, verticalGridResources.hostValidators).length > 0 || invalidNumericInputs.size > 0) return;
  if (!hasConstructorChanges(pendingConfig, appliedConfig, verticalGridResources.hostValidators) && hasPendingRuntimeChanges()) {
    void applyRuntimeChangesToActiveLayer(captureWorkbenchConfig());
    return;
  }
  void loadSource(appliedSource, activeSourceName, {
    selectionGeneration: sourceSelectionGeneration,
    preserveCamera: true,
    initiatedAt: performance.now(),
    config: captureWorkbenchConfig(),
    probeResult: activeProbeResult,
  });
});

byId<HTMLButtonElement>("reset-defaults").addEventListener("click", () => {
  const resetConfig: IntegrationCodeConfig = {
    ...defaultIntegrationConfig,
    schemaOptionValues: {},
    classificationFilter: undefined,
    refinementConfig: { ...defaultIntegrationConfig.refinementConfig, center: { ...defaultIntegrationConfig.refinementConfig.center } },
  };
  invalidNumericInputs.clear();
  inactiveRendererOptionValues.clear();
  inactiveExtraDimensions = undefined;
  updatePendingConfig(resetConfig);
  for (const input of document.querySelectorAll<HTMLInputElement>("input[aria-invalid='true']")) input.removeAttribute("aria-invalid");
  styleError.hidden = true;
  classificationError.hidden = true;
  if (activeRuntime?.renderer === "cesium" && activeRuntimeReady && !activeLoadPending) {
    applyCesiumStyle({ colorMode: resetConfig.colorMode, classificationFilter: null });
    if (appliedConfig) {
      appliedConfig = {
        ...appliedConfig,
        refinementConfig: {
          ...resetConfig.refinementConfig,
        },
      };
      activeRuntime.setRefinementFocus(undefined);
      updateIntegrationExample();
    }
  }
  updateApplyState();
  writePendingUrlConfig();
});

let disposed = false;
const destroyPlayground = (): void => {
  if (disposed) return;
  disposed = true;
  sourceSelectionGeneration += 1;
  probeGeneration += 1;
  probeController?.abort();
  probeController = undefined;
  loadGeneration += 1;
  releasePendingRuntime();
  copcFileDropTarget.destroy();
  themeController.destroy();
  i18n.destroy();
  destroyActiveRuntime();
  followCursorTracker.destroy();
  pointPopover.destroy();
  focusResizeObserver.disconnect();
  focusRadiusSlider.destroy();
  focusBiasSlider.destroy();
  schemaPanel?.destroy();
  integrationCodePanel.destroy();
  rightTabs.destroy();
  workbenchLayout.destroy();
  cameraControl.destroy();
};
window.addEventListener("pagehide", destroyPlayground, { once: true });
