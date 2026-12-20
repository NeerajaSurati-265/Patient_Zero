import { useApolloClient } from '@apollo/client';
import type { ReactNode } from 'react';
import { useEffect, useState } from 'react';
import { TREE_QUERY, TREE_STRUCTURE_QUERY } from '../../graphql/documents';
import { TreemapContext } from './context';
import type { LayoutEndpoint } from './layoutApi';
import { TreemapController } from './TreemapController';

/**
 * Creates one TreemapController for the page and shares it through context.
 * The controller is a plain object (not React state) that owns the Web Worker
 * and the 100k-element typed arrays. Its worker starts lazily and is stopped
 * on unmount.
 */
interface TreemapProviderProps {
  children: ReactNode;
  /** Where decode + layout run. Defaults to a Web Worker; the perf lab passes a main-thread endpoint. */
  endpointFactory?: () => LayoutEndpoint;
}

export function TreemapProvider({ children, endpointFactory }: TreemapProviderProps) {
  const client = useApolloClient();
  const [controller] = useState(
    () =>
      new TreemapController(
        {
          structure: async () => {
            const { data } = await client.query({ query: TREE_STRUCTURE_QUERY });
            return data.treeStructure;
          },
          blob: async (snapshotId) => {
            const { data } = await client.query({
              query: TREE_QUERY,
              variables: { snapshotId: String(snapshotId) },
            });
            return data.tree;
          },
        },
        endpointFactory,
      ),
  );
  useEffect(() => () => controller.dispose(), [controller]);
  return <TreemapContext.Provider value={controller}>{children}</TreemapContext.Provider>;
}
