import {
  RustCopcBackend,
  type CopcBackend,
} from "@frillab/copc-adapter/core";

/**
 * Injected backend without a fused prepared-point path. The adapter therefore
 * decodes the point view and runs its TypeScript CRS/ECEF preparation, which is
 * the supported route for custom CopcBackend implementations.
 */
export const typescriptPreparationBackend: CopcBackend = {
  async open(source, options) {
    const delegate = await new RustCopcBackend().open(source, options);
    return {
      source: delegate.source,
      getMetadata: () => delegate.getMetadata(),
      getRootHierarchyPage: () => delegate.getRootHierarchyPage(),
      loadHierarchyPage: (page, pageOptions) =>
        delegate.loadHierarchyPage(page, pageOptions),
      loadPointDataView: (node, fields, pointOptions) =>
        delegate.loadPointDataView(node, fields, pointOptions),
      setPerformanceObserver: (observer) =>
        delegate.setPerformanceObserver?.(observer),
      destroy: () => delegate.destroy?.(),
    };
  },
};
