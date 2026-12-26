import type {
  Assert,
  AssertNoIncompatibleSchemaDefaults,
  AssertNoMissingPublicPaths,
  SchemaChoiceValues,
  SchemaConstructorPaths,
  SchemaOptionUnion,
} from "../../shared/schema/typeContracts.ts";
import type {
  SchemaClassificationFilter,
  SchemaDimensionFilter,
  SchemaDimensionStyle,
  SchemaFocusLens,
} from "../../shared/schema/types.ts";

type WorkspaceManifest = typeof import("../../shared/schema/manifests.ts").WORKSPACE_CURRENT_MANIFEST;
type CesiumApi = typeof import("@frillab/copc-adapter/cesium");
type ThreeApi = typeof import("@frillab/copc-adapter/three");
type CesiumOptions = import("@frillab/copc-adapter/cesium").CopcCesiumLayerOptions;
type ThreeOptions = import("@frillab/copc-adapter/three").CopcThreeLayerOptions;
type CesiumLayer = InstanceType<CesiumApi["CopcCesiumLayer"]>;
type ThreeLayer = InstanceType<ThreeApi["CopcThreeLayer"]>;

type WorkspaceCesiumPaths = SchemaConstructorPaths<SchemaOptionUnion, "cesium", WorkspaceManifest>;
type WorkspaceThreePaths = SchemaConstructorPaths<SchemaOptionUnion, "three", WorkspaceManifest>;
type Head<Path extends string> = Path extends `${infer Key}.${string}` ? Key : Path;
type Equal<Left, Right> = [Left] extends [Right]
  ? [Right] extends [Left]
    ? true
    : false
  : false;
type AssertEqual<Left, Right> = Equal<Left, Right>;
type StreamingKeys<Options> = Options extends { readonly streaming?: infer Stream }
  ? keyof NonNullable<Stream>
  : never;
type SchemaStreamingKeys<Paths extends string> = Paths extends `streaming.${infer Key}`
  ? Key
  : never;
type StreamingCompatibilityExclusions =
  // Deprecated selector input, lower-level batching, and a duplicate
  // compatibility budget represented only by the canonical top-level option.
  | "refineDistanceMultiplier"
  | "maxRenderedPoints"
  | "maxPointsPerBatch";
// This comparison covers schema-emitted constructor paths. Host setup and
// runtime-setter options are checked through their separate contracts.
type LayerCompatibilityExclusions =
  | "debug"
  | "decoder"
  | "onPointPicked"
  | "classificationFilter"
  // The Extra Bytes selector has specialized constructor code generation.
  | "extraDimensions"
  // Dimension filtering is a runtime style option and not a constructor path.
  | "dimensionFilter"
  | "opacity"
  | "clippingVolume";

// Dev Viewer is compiled against workspace declarations through its tsconfig
// aliases, so adding a new public option exposes schema drift in this build.
export type WorkspaceCesiumPathsExist = AssertNoMissingPublicPaths<CesiumOptions, WorkspaceCesiumPaths>;
export type WorkspaceThreePathsExist = AssertNoMissingPublicPaths<ThreeOptions, WorkspaceThreePaths>;
export type WorkspaceCesiumDefaultsMatchApiTypes = Assert<
  AssertNoIncompatibleSchemaDefaults<
    SchemaOptionUnion,
    "cesium",
    WorkspaceManifest,
    CesiumOptions,
    "workspace@0.8.0"
  >
>;
export type WorkspaceThreeDefaultsMatchApiTypes = Assert<
  AssertNoIncompatibleSchemaDefaults<
    SchemaOptionUnion,
    "three",
    WorkspaceManifest,
    ThreeOptions,
    "workspace@0.8.0"
  >
>;
export type WorkspaceCesiumLayerOptionCoverage = Assert<AssertEqual<
  Exclude<keyof CesiumOptions, LayerCompatibilityExclusions | "streaming">,
  Exclude<Head<WorkspaceCesiumPaths>, "streaming">
>>;
export type WorkspaceThreeLayerOptionCoverage = Assert<AssertEqual<
  Exclude<keyof ThreeOptions, LayerCompatibilityExclusions | "renderer" | "streaming">,
  Exclude<Head<WorkspaceThreePaths>, "streaming">
>>;
export type WorkspaceCesiumStreamingCoverage = Assert<AssertEqual<
  Exclude<StreamingKeys<CesiumOptions>, StreamingCompatibilityExclusions>,
  SchemaStreamingKeys<WorkspaceCesiumPaths>
>>;
export type WorkspaceThreeStreamingCoverage = Assert<AssertEqual<
  Exclude<StreamingKeys<ThreeOptions>, StreamingCompatibilityExclusions>,
  SchemaStreamingKeys<WorkspaceThreePaths>
>>;

type HasMethod<Type, Key extends PropertyKey> = Key extends keyof Type
  ? Type[Key] extends (...args: any[]) => unknown
    ? true
    : false
  : false;
type HasKey<Type, Key extends PropertyKey> = Key extends keyof Type ? true : false;
export type WorkspaceStyleSetterContract = Assert<HasMethod<CesiumLayer, "setStyle">>;
export type WorkspaceCesiumOpacitySetterContract = Assert<HasMethod<CesiumLayer, "setOpacity">>;
export type WorkspaceThreeOpacitySetterContract = Assert<HasMethod<ThreeLayer, "setOpacity">>;
export type WorkspaceCesiumClippingSetterContract = Assert<HasMethod<CesiumLayer, "setClippingVolume">>;
export type WorkspaceFocusSetterContract = Assert<HasMethod<CesiumLayer, "setRefinementFocus">>;
type WorkspaceFocusArgument = NonNullable<
  Parameters<CesiumLayer["setRefinementFocus"]>[0]
>;
type WorkspaceStyleFilter = NonNullable<
  Parameters<CesiumLayer["setStyle"]>[0]["classificationFilter"]
>;
export type WorkspaceFocusShapeContract = Assert<
  SchemaFocusLens extends WorkspaceFocusArgument ? true : false
>;
export type WorkspaceClassificationFilterContract = Assert<
  SchemaClassificationFilter extends WorkspaceStyleFilter ? true : false
>;
type WorkspaceDimensionStyle = import("@frillab/copc-adapter/cesium").CopcDimensionStyle;
type WorkspaceDimensionFilter = NonNullable<
  Parameters<CesiumLayer["setStyle"]>[0]["dimensionFilter"]
>;
export type WorkspaceDimensionStyleContract = Assert<
  SchemaDimensionStyle extends WorkspaceDimensionStyle ? true : false
>;
export type WorkspaceDimensionFilterContract = Assert<
  SchemaDimensionFilter extends WorkspaceDimensionFilter ? true : false
>;
export type WorkspaceTerrainAlignmentContract = Assert<
  HasMethod<CesiumLayer, "estimateTerrainHeightAlignment">
>;
export type WorkspaceTerrainBatchAlignmentContract = Assert<
  HasMethod<CesiumLayer, "estimateTerrainHeightAlignmentBatch">
>;
export type WorkspaceTerrainBatchCurrentContract = Assert<
  HasMethod<CesiumLayer, "isTerrainHeightAlignmentBatchEstimateCurrent">
>;
export type WorkspaceThreePickingContract = Assert<HasMethod<ThreeLayer, "pick">>;
export type WorkspaceBatchedRendererContract = Assert<
  HasKey<CesiumApi, "BatchedGeometryPointRenderer">
>;
export type WorkspacePointRendererContract = Assert<HasKey<CesiumApi, "PointPrimitiveRenderer">>;
export type WorkspaceProbeContract = Assert<HasKey<CesiumApi, "probeCopcSource">>;
export type WorkspaceVerticalLayerOptionPresent = Assert<
  HasKey<CesiumOptions, "verticalTransform">
>;
export type WorkspaceThreeVerticalLayerOptionPresent = Assert<
  HasKey<ThreeOptions, "verticalTransform">
>;
export type WorkspaceCesiumConcurrentNodeLoadPresent = Assert<
  HasKey<NonNullable<CesiumOptions["streaming"]>, "maxConcurrentNodeLoads">
>;
export type WorkspaceThreeConcurrentNodeLoadPresent = Assert<
  HasKey<NonNullable<ThreeOptions["streaming"]>, "maxConcurrentNodeLoads">
>;

type WorkspaceColorMode = import("@frillab/copc-adapter/cesium").CopcColorMode;
type WorkspacePointSizeMode = import("@frillab/copc-adapter/cesium").CopcCesiumPointSizeMode;
type WorkspaceRefinementAlgorithm = import("@frillab/copc-adapter/cesium").RefinementAlgorithm;
type WorkspaceRangePolicy = import("@frillab/copc-adapter/cesium").RangeValidationPolicy;
type WorkspaceBackendName = import("@frillab/copc-adapter/cesium").CopcBackendName;
type WorkspaceExtraDimensions = NonNullable<
  import("@frillab/copc-adapter/cesium").RustCopcBackendOptions["extraDimensions"]
>;
type WorkspaceRustBackend = import("@frillab/copc-adapter/cesium").RustCopcBackendOptions;
type WorkspaceInputSource = import("@frillab/copc-adapter/cesium").CopcInputSource;

export type WorkspaceColorModeChoicesMatch = Assert<AssertEqual<
  SchemaChoiceValues<"rendering.colorMode">,
  WorkspaceColorMode
>>;
export type WorkspacePointSizeChoicesMatch = AssertEqual<
  SchemaChoiceValues<"rendering.pointSizeMode">,
  WorkspacePointSizeMode
>;
export type WorkspaceRefinementChoicesMatch = AssertEqual<
  SchemaChoiceValues<"streaming.refinementAlgorithm">,
  WorkspaceRefinementAlgorithm
>;
export type WorkspaceRangePolicyChoicesMatch = AssertEqual<
  SchemaChoiceValues<"source.rangeValidation">,
  WorkspaceRangePolicy
>;
export type WorkspaceBackendChoicesMatch = AssertEqual<
  // The shared schema still describes copc-js for older pinned npm releases.
  Exclude<SchemaChoiceValues<"adapter.backend">, "copc-js">,
  WorkspaceBackendName
>;
export type WorkspaceExtraDimensionNamesSupported = Assert<
  ["legacy_id"] extends WorkspaceExtraDimensions ? true : false
>;
export type WorkspaceExtraDimensionWildcardSupported = Assert<
  "*" extends WorkspaceExtraDimensions ? true : false
>;
export type WorkspaceRustSupportsExtraDimensions = Assert<
  HasKey<WorkspaceRustBackend, "extraDimensions">
>;
export type WorkspaceFilesAreValidSources = Assert<
  Blob extends WorkspaceInputSource ? true : false
>;
