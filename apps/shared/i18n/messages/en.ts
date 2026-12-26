export const EN_MESSAGES = {
  // Header & Navigation
  "app.title": "COPC Adapter Playground",
  "app.brandHomeAria": "COPC Adapter Playground home",
  "app.badge": "Playground",
  "header.docs": "Docs",
  "header.languageAria": "Language",
  "header.themeToDark": "Switch to dark mode",
  "header.themeToLight": "Switch to light mode",

  // Workbench Layout & Tabs
  "workbench.leftLabel": "Configuration",
  "workbench.rightLabel": "Workbench details",
  "workbench.tab.code": "Code",
  "workbench.tab.source": "Source",
  "workbench.tab.health": "Health",
  "workbench.tab.data": "Data",
  "workbench.panel.collapse": "Collapse {panel} panel",
  "workbench.panel.expand": "Expand {panel} panel",

  // Source Panel
  "source.heading": "Source",
  "source.datasetLabel": "Dataset",
  "source.dataset.autzen": "Autzen Stadium · Oregon",
  "source.dataset.chicago": "Chicago Downtown",
  "source.dataset.custom": "Custom URL",
  "source.customUrlLabel": "COPC URL",
  "source.customUrlHelp": "Requires browser CORS and HTTP Range support. Requested directly.",
  "source.load": "Load source",
  "source.probe": "Probe source",
  "source.probeTitle": "Inspect HTTP status, CORS, Range support, and COPC metadata without loading",
  "source.readyHint": "Ready to stream directly in your browser.",
  "source.localTitle": "Open local COPC file",
  "source.localSubtitle": "Choose or drop .copc.laz anywhere — stays local",
  "source.aboutSummary": "About supported sources",
  "source.aboutBody":
    "HTTP sources must support byte ranges and browser CORS. Local files stay in this browser. Ordinary LAS/LAZ files without COPC hierarchy are unsupported.",

  // Drop Overlay
  "drop.ariaLabel": "COPC file drop target",
  "drop.title": "Drop a COPC file here",
  "drop.detail": "One file at a time · read locally in your browser",

  // Source Status & Probe
  "status.waitingForSource": "Waiting for a source",
  "status.ready": "Ready",
  "status.loading": "Loading",
  "status.error": "Error",
  "status.waiting": "Waiting",
  "status.streaming": "Streaming",
  "status.loaded": "Loaded {name}",
  "status.loadingName": "Loading {name}…",
  "status.appliedSettings": "Applied settings to {name}",
  "status.footerNoSource": "Ready · No source loaded",
  "status.clientSideNote": "Client-side · No upload",
  "probe.initial":
    "Load a source directly, or run Probe source to inspect HTTP Range and COPC metadata first.",
  "probe.checking": "Checking browser access, HTTP Range, and COPC metadata…",
  "probe.checkingShort": "Checking source…",
  "probe.checkingNamed": "Checking {name}…",
  "probe.changed": "Source changed. Load directly or probe first.",
  "probe.restored": "A safe source URL was restored. Click Load source or Probe source.",
  "probe.invalidUrl": "Enter a valid absolute HTTP or HTTPS URL.",
  "probe.complete": "Probe complete. Review the checks below before loading this source.",
  "probe.passedReady": "Probe passed · ready to load.",
  "probe.readyToLoad": "Source probe is ready to load.",
  "probe.unknownAttempt": "Probe checks are unknown; loading is an explicit attempt.",
  "probe.unknownInline": "Probe checks are unknown; Load source will make an explicit attempt.",
  "probe.warningsInline": "Probe completed with warnings; review details in Source tab.",
  "probe.localBypass": "Local file selected. HTTP CORS and Range checks do not apply.",
  "probe.localRejected": "Local file selection was rejected.",
  "probe.failedNoSource": "Probe failed; no source was loaded.",
  "probe.detailsAria": "Source probe details",
  "probe.field.reachable": "Reachable",
  "probe.field.httpStatus": "HTTP status",
  "probe.field.partialStatus": "Range response status",
  "probe.field.cors": "CORS readable",
  "probe.field.range": "HTTP Range",
  "probe.field.copc": "COPC",
  "probe.field.pointFormat": "Point format",
  "probe.field.resourceSize": "Resource size",
  "probe.field.validation": "Validation",
  "probe.value.yes": "Yes",
  "probe.value.no": "No",
  "probe.value.unknown": "Unknown",
  "probe.value.unavailable": "Unavailable",
  "probe.value.readable": "Readable",
  "probe.value.notReadable": "Not readable",
  "probe.value.supported": "Supported",
  "probe.value.unsupported": "Unsupported",
  "probe.value.detected": "Detected",
  "probe.value.notDetected": "Not detected",
  "probe.value.strict": "Strict response validation",
  "probe.value.compatibilityLimited": "Compatibility-limited",

  // Loaded Metadata
  "metadata.heading": "Loaded dataset",
  "metadata.pointCount": "Total points",
  "metadata.pointFormat": "Point format",
  "metadata.bounds": "Bounds",
  "metadata.crs": "CRS metadata",
  "metadata.crsUnits": "CRS units",
  "metadata.crsDiagnostic": "CRS diagnostic",
  "metadata.backend": "Active backend",
  "metadata.renderer": "Active renderer",
  "metadata.notAvailable": "Not available",

  // Viewport & Camera
  "viewport.subtitle": "Viewport",
  "viewport.camera": "Camera",
  "viewport.cameraViewAria": "Camera view",
  "viewport.camera.overview": "Overview",
  "viewport.camera.near": "Near",
  "viewport.camera.far": "Far",
  "viewport.pointsUnit": "points",
  "viewport.nodesUnit": "nodes",
  "viewport.captionIdle": "Select a source and click Load source to start streaming.",
  "viewport.captionStreaming": "{renderer} streams visible COPC nodes as the camera moves.",
  "viewport.captionRendering": "{renderer} renders the selected COPC data in this browser.",

  // Point Popover
  "popover.ariaLabel": "Selected point details",
  "popover.title": "Selected point",
  "popover.closeAria": "Close point details",
  "popover.moreDetails": "More point data",

  // Schema Sections
  "section.source": "HTTP Range",
  "section.renderer": "Renderer",
  "section.backend": "Backend",
  "section.style": "Appearance",
  "section.streaming": "Streaming",
  "section.lod": "LoD & Refinement",
  "section.focus": "Focus Lens",
  "section.filtering": "Filtering & Clipping",
  "section.attributes": "Advanced · Attributes",
  "section.coordinates": "Coordinates",
  "section.performance": "Performance",
  "section.cache": "Advanced · Cache",
  "section.interaction": "Interaction",
  "schema.help": "Help",
  "schema.on": "On",
  "schema.off": "Off",
  "schema.verticalGridSummary": "Advanced · validated vertical grid",

  // Schema Options (Labels & Descriptions)
  "option.renderer.engine.label": "Renderer",
  "option.renderer.engine.desc": "Choose the viewer and adapter renderer.",
  "option.adapter.backend.label": "Backend",
  "option.adapter.backend.desc": "Select the point decoding backend.",
  "option.rendering.colorMode.label": "Color Mode",
  "option.rendering.colorMode.desc": "Choose the point color mapping.",
  "option.rendering.opacity.label": "Layer Opacity",
  "option.rendering.opacity.desc":
    "Set uniform layer alpha from 0 to 1. An explicit value replaces palette alpha; 0 hides the layer and disables picking. Use renderer defaults to reset.",
  "option.style.elevationRange.label": "Elevation Color Range",
  "option.style.elevationRange.desc":
    "Set the absolute displayed WGS 84 ellipsoidal-height range in metres. Without a custom range, the adapter uses dataset bounds. This is not source Z, dataset-relative height, or height above ground.",
  "option.style.elevationStyle.label": "Elevation Color Ramp",
  "option.style.elevationStyle.desc":
    "Choose a preset or edit ordered normalized color stops, alpha, and interpolation. Missing or non-finite heights use the ramp midpoint.",
  "option.style.dimension.label": "Numeric Dimension Ramp",
  "option.style.dimension.desc":
    "Choose a verified numeric LAS field, range, palette, and NoData behavior. Extra Bytes are requested only when you apply the selection.",
  "option.attributes.extraDimensions.label": "Extra Dimensions",
  "option.attributes.extraDimensions.desc":
    "Read named LAS extra dimensions, or use * to read every non-standard dimension.",
  "option.attributes.attributeLoading.label": "Standard attribute loading",
  "option.attributes.attributeLoading.desc":
    "All keeps every standard LAS field for restyling and picks. Required keeps the pending style fields, classification for a pending filter, and selected fields below. Extra Bytes stay separate. Missing fields cannot be fetched after Apply; reload with the needed fields.",
  "option.attributes.pointFields.label": "Additional standard fields",
  "option.attributes.pointFields.desc":
    "Retain extra standard LAS fields for point inspection and later Cesium restyling. Position is always retained. This setting applies only with Required loading; Extra Bytes use the separate Extra Dimensions control.",
  "option.rendering.pointSize.label": "Point Size",
  "option.rendering.pointSize.desc": "Point diameter in screen-facing pixels.",
  "option.rendering.pointSize.slider": "Point size",
  "option.rendering.pointSizeMode.label": "Point Size Mode",
  "option.rendering.pointSizeMode.desc": "Use fixed pixel size or projected COPC point spacing.",
  "option.rendering.minPointSize.label": "Minimum Point Size",
  "option.rendering.minPointSize.desc": "Lower diameter limit in CSS pixels for spacing-based sizing.",
  "option.rendering.maxPointSize.label": "Maximum Point Size",
  "option.rendering.maxPointSize.desc": "Upper diameter limit in CSS pixels for spacing-based sizing.",
  "option.filtering.cesiumClippingVolume.label": "Clipping Volume",
  "option.filtering.cesiumClippingVolume.desc":
    "Clip rendered and pickable points using WGS 84 ECEF XYZ coordinates in metres. Plane intersections keep the non-negative side; boxes are inclusive.",
  "option.coordinates.heightOffsetMeters.label": "Height Offset (m)",
  "option.coordinates.heightOffsetMeters.desc":
    "Manual display-height adjustment added to transformed ellipsoidal height. It does not convert a vertical datum.",
  "option.coordinates.verticalTransform.label": "Validated Vertical Grid",
  "option.coordinates.verticalTransform.desc":
    "Load one pinned local grid profile and verify its digest, metadata, and source CRS before applying the datum conversion.",
  "option.performance.maxRenderedPoints.label": "Max rendered points",
  "option.performance.maxRenderedPoints.desc":
    "Maximum estimated points in the active current-view workload.",
  "option.performance.maxRenderedPoints.slider": "Max rendered points",
  "option.cache.maxPointCacheBytes.label": "Point Cache Budget",
  "option.cache.maxPointCacheBytes.desc":
    "Maximum retained decoded CPU point-buffer memory in bytes.",
  "option.cache.coordinateCacheLayout.label": "Coordinate cache layout",
  "option.cache.coordinateCacheLayout.desc":
    "E retains ECEF XYZ and prepared height (32 coordinate bytes per point). A retains exact Source XYZ, Geographic XYZ, and ECEF XYZ (72 coordinate bytes per point).",
  "option.cache.retainSourceCoordinatesForQueries.label": "Retain exact Source XYZ in E",
  "option.cache.retainSourceCoordinatesForQueries.desc":
    "Keep exact source coordinates for cache-only queries and inspection while using E. Adds 24 bytes per cached point.",
  "option.streaming.maxNodes.label": "Max selected nodes",
  "option.streaming.maxNodes.desc": "Upper bound for nodes in the active view frontier.",
  "option.streaming.maxNodes.slider": "Max selected nodes",
  "option.streaming.maxDepth.label": "Maximum LoD Depth",
  "option.streaming.maxDepth.desc": "Deepest hierarchy level eligible for selection.",
  "option.streaming.maxScreenSpaceError.label": "Screen Space Error",
  "option.streaming.maxScreenSpaceError.desc":
    "Refine nodes whose estimated screen-space error exceeds this pixel threshold.",
  "option.streaming.screenSpaceErrorHysteresis.label": "LoD Hysteresis",
  "option.streaming.screenSpaceErrorHysteresis.desc":
    "Half-width of the state-aware screen-space error hold band, in pixels.",
  "option.streaming.maxRenderDistanceMeters.label": "Maximum Render Distance",
  "option.streaming.maxRenderDistanceMeters.desc":
    "Maximum camera-to-node selection distance in metres.",
  "option.streaming.maxConcurrentNodeLoads.label": "Concurrent Node Loads",
  "option.streaming.maxConcurrentNodeLoads.desc":
    "Maximum concurrent range, decode, and preparation node loads.",
  "option.streaming.refinementAlgorithm.label": "Refinement Algorithm",
  "option.streaming.refinementAlgorithm.desc":
    "Choose how the active view prioritizes refinement relevance.",
  "option.streaming.motionLookahead.label": "Motion Lookahead",
  "option.streaming.motionLookahead.desc":
    "Bias refinement toward currently visible nodes in recent camera motion.",
  "option.streaming.predictivePrefetch.label": "Predictive Prefetch",
  "option.streaming.predictivePrefetch.desc":
    "Prepare a bounded set of likely next-view nodes in the shared cache.",
  "option.source.rangeValidation.label": "HTTP Range Validation",
  "option.source.rangeValidation.desc":
    "Choose strict Content-Range checks or the documented HEAD fallback policy.",
  "option.source.maxRangeBytes.label": "Maximum Range Size",
  "option.source.maxRangeBytes.desc":
    "Per-request byte ceiling for HTTP and local Blob range reads.",
  "option.source.maxConcurrentRangeRequests.label": "Concurrent Range Requests",
  "option.source.maxConcurrentRangeRequests.desc":
    "Maximum active HTTP or local Blob range reads per source.",
  "option.interaction.pickingThreshold.label": "Picking Threshold",
  "option.interaction.pickingThreshold.desc":
    "Scene-unit hit threshold for the Three.js point raycaster.",

  // Option Choices
  "choice.colorMode.fixed": "Fixed",
  "choice.colorMode.rgb": "RGB",
  "choice.colorMode.elevation": "Elevation",
  "choice.colorMode.intensity": "Intensity",
  "choice.colorMode.classification": "Classification",
  "choice.colorMode.dimension": "Numeric Dimension",
  "choice.colorMode.rgbUnsupported": "This dataset format does not advertise RGB channels.",
  "choice.pointSizeMode.fixed": "Fixed",
  "choice.pointSizeMode.attenuated": "Spacing Based",
  "choice.attributeLoading.all": "All standard fields",
  "choice.attributeLoading.required": "Required by initial style",
  "choice.coordinateCacheLayout.E": "E · compact ECEF",
  "choice.coordinateCacheLayout.A": "A · retain Source and Geographic",
  "choice.refinementAlgorithm.foveated": "Foveated",
  "choice.refinementAlgorithm.screen-projection": "Screen Projection",
  "choice.rangeValidation.head-fallback": "HEAD Fallback",
  "choice.rangeValidation.strict": "Strict",

  // Terrain Provider, Classification, Focus Lens
  "terrain.heading": "Terrain provider",
  "terrain.urlLabel": "Quantized-mesh service root",
  "terrain.hint":
    "Cesium only. Apply changes to load this provider in the Playground-owned Viewer. Leave blank for ellipsoid-only mode. Terrain alignment is visual placement, not geoid accuracy.",

  "classification.heading": "Classification filter",
  "classification.noFilter": "No filter",
  "classification.useInclude": "Use include list",
  "classification.includeLabel": "Include codes (0–255)",
  "classification.useExclude": "Use exclude list",
  "classification.excludeLabel": "Exclude codes (0–255)",
  "classification.catalogLabel": "Standard LAS 1.4 catalog",
  "classification.catalogPlaceholder": "Choose a standard class…",
  "classification.addInclude": "Add to include",
  "classification.addExclude": "Add to exclude",
  "classification.catalogHint":
    "Catalog names are standard LAS 1.4 classes, not verified values in the selected source. Numeric entry remains available for user-defined and other codes.",
  "classification.apply": "Apply filter",
  "classification.clear": "Clear filter",
  "classification.helpActive":
    "Cesium applies the filter to retained point buffers. An empty include list hides all points; clear removes the filter.",
  "classification.helpInactive":
    "Classification filters require an active Cesium layer. Clear a Cesium filter before applying Three.js.",

  "focus.heading": "Focus Lens",
  "focus.modeLabel": "Focus mode",
  "focus.mode.autoCenter": "Auto center",
  "focus.mode.centerBoost": "Center boost",
  "focus.mode.pinned": "Pinned",
  "focus.algorithmHint":
    "Algorithm changes apply by reloading the layer. Focus changes update the active layer.",
  "focus.enabled": "Focus enabled",
  "focus.followCursor": "Follow Cursor",
  "focus.resetCenter": "Reset center",
  "focus.radiusLabel": "Radius",
  "focus.radiusValue": "{value}% of the shorter viewport side",
  "focus.biasLabel": "Detail bias",
  "focus.showGuide": "Show guide",
  "focus.helpCesium":
    "Focus prioritizes LoD refinement near this screen-space region; it does not crop the point cloud.",
  "focus.helpThree":
    "Focus Lens controls require the Cesium renderer. The refinement algorithm applies to both renderers.",

  // Sticky Footer & Apply State
  "config.apply": "Apply changes",
  "config.reset": "Reset to defaults",
  "config.state.noLayer": "No layer is active. Settings apply when a source is loaded.",
  "config.state.applying":
    "Applying settings; the active layer remains available until replacement succeeds.",
  "config.state.pendingRuntime":
    "Pending runtime style, opacity, or clipping settings apply to the active layer without reloading the source.",
  "config.state.pendingConstructor":
    "Pending settings differ from the active layer. Apply changes to replace the layer.",
  "config.state.clean": "Active layer matches the applied settings.",

  // Integration Code Panel
  "code.heading": "Generated code",
  "code.intro":
    "Copy a runnable starting point for the last successfully applied Playground settings.",
  "code.detailAria": "Code detail",
  "code.minimal": "Minimal",
  "code.explicit": "Explicit",
  "code.terrainRecipe": "Include Terrain estimate and approval recipe",
  "code.copyCode": "Copy code",
  "code.copied": "Copied",
  "code.copyFailed": "Copy failed",
  "code.includeExactSource": "Include the active source URL in code",
  "code.installLabel": "Install for this renderer",
  "code.copyInstall": "Copy install command",
  "code.includeShareSource": "Include source URL in share link",
  "code.copyShare": "Copy share link",
  "code.loadBeforeCopy": "Load a source successfully before copying code for applied settings.",

  // Diagnostics (Health & Data Tabs)
  "diagnostics.healthHeading": "Runtime health",
  "diagnostics.contextIdle": "Load a source to see active configuration and measurements.",
  "diagnostics.section.runtime": "Runtime status",
  "diagnostics.section.range": "HTTP Range activity",
  "diagnostics.section.processing": "Processing and browser timings",
  "diagnostics.section.resources": "Cache and workers",
  "diagnostics.section.verticalRef": "Vertical reference and transform provenance",
  "diagnostics.section.hierarchy": "Hierarchy and coverage",
  "diagnostics.section.refinement": "Refinement and budget",
  "diagnostics.field.lifecycle": "Layer lifecycle",
  "diagnostics.field.renderedPoints": "Rendered points",
  "diagnostics.field.renderedNodes": "Rendered nodes",
  "diagnostics.field.selectedNodes": "Selected nodes",
  "diagnostics.field.updateCount": "Streaming updates",
  "diagnostics.field.rangeRequests": "Range requests",
  "diagnostics.field.rangeBytes": "Transferred bytes, latest update",
  "diagnostics.field.rangeDuration": "Range duration, latest update",
  "diagnostics.field.updateDuration": "Update duration, latest update",
  "diagnostics.field.selectionDuration": "Node selection, latest update",
  "diagnostics.field.decodeDuration": "Decode duration, latest update",
  "diagnostics.field.preparationDuration": "Point preparation",
  "diagnostics.field.crsDuration": "CRS transform",
  "diagnostics.field.rendererDuration": "Renderer preparation",
  "diagnostics.field.renderInterval": "Observed render interval",
  "diagnostics.field.renderCadence": "Approximate observed render cadence",
  "diagnostics.field.loadElapsed": "Load initiated to adapter completion",
  "diagnostics.field.firstVisible": "First points observed",
  "diagnostics.field.longestLongTask": "Longest observed browser Long Task",
  "diagnostics.field.cacheBytes": "CPU cache bytes",
  "diagnostics.field.cacheBudget": "CPU cache budget",
  "diagnostics.field.cacheEntries": "Cached nodes",
  "diagnostics.field.cacheActivity": "Cache hits, misses, evictions",
  "diagnostics.field.cacheEvictions": "Evicted bytes",
  "diagnostics.field.workerSummary": "Worker state",
  "diagnostics.field.workerDetails": "Worker jobs",
  "diagnostics.field.sourceVerticalCrs": "Source vertical CRS",
  "diagnostics.field.sourceHeightKind": "Source height kind",
  "diagnostics.field.sourceVerticalUnits": "Source vertical units",
  "diagnostics.field.verticalTransform": "Applied datum transform",
  "diagnostics.field.verticalGridCoverage": "Grid coverage and digest",
  "diagnostics.field.manualHeightOffset": "Manual heightOffsetMeters",
  "diagnostics.field.terrainResidual": "Terrain residual (visual only)",
  "diagnostics.field.selectedPointCost": "Estimated selected points",
  "diagnostics.field.visibleLevels": "Visible levels",
  "diagnostics.field.hierarchyRequests": "Hierarchy requests",
  "diagnostics.field.hierarchyBytes": "Hierarchy bytes",
  "diagnostics.field.hierarchyCache": "Hierarchy page cache",
  "diagnostics.field.transitionSummary": "Coverage transitions",
  "diagnostics.field.configuredBudget": "Configured point budget",
  "diagnostics.field.maxScreenSpaceError": "Active maximum screen-space error",
  "diagnostics.field.acceptedRefinements": "Accepted refinements",
  "diagnostics.field.rejectedRefinements": "Rejected by node / point budget",
  "diagnostics.field.refinementAlgorithm": "Refinement algorithm",
  "diagnostics.field.focusState": "Focus Lens",
  "diagnostics.field.focusCandidates": "Focus candidates",
  "diagnostics.field.focusRefinements": "Focus-influenced refinements",

  // Special Control — Opacity
  "special.opacity.useDefault": "Use renderer defaults",
  "special.opacity.slider": "Layer opacity",
  "special.opacity.value": "Opacity (0–1)",

  // Special Control — Elevation Range & Ramp
  "special.elevation.minLabel": "Minimum height (m)",
  "special.elevation.minPlaceholder": "Dataset minimum",
  "special.elevation.maxLabel": "Maximum height (m)",
  "special.elevation.maxPlaceholder": "Dataset maximum",
  "special.elevation.help":
    "Absolute displayed WGS 84 ellipsoidal height, in metres. The height includes configured vertical transformation and manual height offset; it is not source Z, dataset-relative height, or height above ground.",
  "special.elevation.useDatasetRange": "Use dataset range",
  "special.elevation.legendCustom": "Color range · {min}–{max} m · displayed WGS 84 ellipsoidal height",
  "special.elevation.legendDefault": "Color range · dataset elevation bounds · displayed WGS 84 ellipsoidal height (m)",
  "special.elevation.presetLabel": "Color preset",
  "special.elevation.preset.default": "Adapter default · terrain ramp",
  "special.elevation.preset.blueWhiteRed": "Blue · white · red",
  "special.elevation.preset.grayscale": "Grayscale",
  "special.elevation.preset.thermal": "Thermal",
  "special.elevation.preset.custom": "Custom",
  "special.elevation.interpolationLabel": "Interpolation",
  "special.elevation.interpolation.linear": "Linear",
  "special.elevation.interpolation.step": "Step",
  "special.elevation.stopsSummary": "Advanced · edit color stops ({count})",
  "special.elevation.addStop": "Add stop",
  "special.elevation.resetRamp": "Reset ramp",
  "special.elevation.stopsNote":
    "Stop positions and alpha are normalized from 0 to 1. Missing or non-finite heights use the ramp midpoint.",
  "special.elevation.datasetBounds": "dataset bounds (m)",
  "special.elevation.rampLegend": "{range} · WGS 84 ellipsoidal height",
  "special.palette.stopPosition": "Stop {index} · position",
  "special.palette.stopColor": "Stop {index} · HEX color",
  "special.palette.stopAlpha": "Stop {index} · alpha",
  "special.palette.remove": "Remove",

  // Special Control — Clipping Volume
  "special.clipping.enable": "Enable clipping volume",
  "special.clipping.coordinates":
    "WGS 84 ECEF XYZ metres. Clipping affects rendered and picked points, not source loading.",
  "special.clipping.typeLabel": "Volume type",
  "special.clipping.type.box": "Axis-aligned ECEF box",
  "special.clipping.type.planes": "Plane intersection",
  "special.clipping.halfWidthLabel": "Selected-point box half-width (m)",
  "special.clipping.centerOnPoint": "Center box on selected point",
  "special.clipping.assistIdle":
    "Select a point in the Cesium viewport to create a centred ECEF box.",
  "special.clipping.advancedSummary": "Advanced · edit exact ECEF box or planes",
  "special.clipping.advancedHelp":
    "Enter Earth-centred coordinates in metres, not longitude/latitude or renderer-local coordinates.",
  "special.clipping.volumeLegend": "Volume coordinates · metres",
  "special.clipping.addPlane": "Add plane (up to 6)",
  "special.clipping.removePlane": "Remove plane",
  "special.clipping.clear": "Clear clipping volume",

  // Special Control — Attribute Loading & Point Fields
  "special.attributes.field.position": "Position",
  "special.attributes.field.rgb": "RGB",
  "special.attributes.field.intensity": "Intensity",
  "special.attributes.field.classification": "Classification",
  "special.attributes.details":
    "Pending style and filter fields: {styleFields}. Pick metadata can include: {retainedFields}. Fields unavailable in the source stay unavailable; Extra Bytes are separate.",

  // Special Control — Vertical Grid
  "special.verticalGrid.intro":
    "Optional local EGM2008 conversion (EPSG:3855 to WGS 84 ellipsoidal height, EPSG:4979). Choose the pinned NGA raw file or OSGeo Public Domain GTX; the file is never downloaded or shared.",
  "special.verticalGrid.fileLabel": "Choose an NGA EGM2008 or OSGeo PROJ grid file",
  "special.verticalGrid.remove": "Remove vertical grid",
  "special.verticalGrid.discard": "Discard loading result",
  "special.verticalGrid.metadataSummary": "Verified grid metadata and provenance",
  "special.verticalGrid.statusNone":
    "No vertical grid is applied. Select the exact 149,368,328-byte NGA raw file or 149,333,800-byte OSGeo GTX; SHA-256, CRS and layout are verified before it becomes pending.",

  // Special Control — Terrain Alignment
  "terrain.align.ariaLabel": "Terrain estimate and approval",
  "terrain.align.providerEllipsoid":
    "WGS84 ellipsoid only · no real Terrain elevations are available.",
  "terrain.align.providerPending":
    "Terrain source is not active yet. Apply changes to load it in the Cesium Viewer.",
  "terrain.align.singleAnchorNote":
    "this release supports one anchor per estimate; batch estimates are unavailable.",
  "terrain.align.apiUnavailable":
    "The Playground currently provides single-anchor Terrain estimates.",
  "terrain.align.selectPoint":
    "Select a point from the active COPC layer to add a ground anchor.",
  "terrain.align.threeUnavailable":
    "Terrain alignment is unavailable in Three.js mode. Select Cesium to use the consumer-owned Terrain provider.",
  "terrain.align.threeMessage":
    "Three.js does not own a Cesium Terrain provider, so this command cannot sample Terrain in this mode.",
  "terrain.align.providerRequired":
    "{status} A real supported Terrain provider is required; the WGS84 ellipsoid is not sampled as terrain.",
  "terrain.align.groundConfirm": "I confirm the selected point is ground",
  "terrain.align.addAnchor": "Add selected anchor",
  "terrain.align.estimate": "Estimate Terrain",
  "terrain.align.cancel": "Cancel estimate",
  "terrain.align.apply": "Approve and apply",
  "terrain.align.reset": "Reset anchors and estimate",
  "terrain.align.fineAdjustment": "Fine adjustment (cm)",
  "terrain.align.fineHelp":
    "Fine adjustment is bounded to ±100 cm and is added once to the proposed final offset.",
  "terrain.align.warning":
    "This preview is numerical only. It is not a geoid or vertical-datum correction. Approve to apply the final heightOffsetMeters total; do not add the Terrain residual twice.",
  "terrain.align.previewNoAnchor":
    "No anchor has been added. Source XYZ and the active layer remain unchanged until approval.",
  "terrain.align.previewSelectedSingle":
    "The selected point will be sampled after ground status is confirmed. No source XYZ or active height offset changes before approval.",
} as const;

export type MessageKey = keyof typeof EN_MESSAGES;
export type MessageCatalog = Readonly<Record<MessageKey, string>>;
