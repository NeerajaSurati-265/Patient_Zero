import { ApolloClient, HttpLink, InMemoryCache } from '@apollo/client';
import type { ApolloLink } from '@apollo/client';
import { relayStylePagination } from '@apollo/client/utilities';
import { staticLink } from './staticLink';

/**
 * Cache configuration.
 * - Snapshot is normalised by id: every query that returns snapshot 19 shares one cache entry.
 * - TreeBlob is keyed by snapshotId, so scrubbing back to a day is a cache hit.
 * - Singletons (TreeStructure, PatientZero) have keyFields [] — one entry each.
 * - SnapshotDiff.files merges cursor pages with Relay-style pagination.
 */
export function createCache(): InMemoryCache {
  return new InMemoryCache({
    typePolicies: {
      Snapshot: { keyFields: ['id'] },
      TreeBlob: { keyFields: ['snapshotId'] },
      TreeStructure: { keyFields: [] },
      PatientZero: { keyFields: [] },
      DatasetInfo: { keyFields: [] },
      SnapshotDiff: {
        keyFields: false,
        fields: { files: relayStylePagination(['status']) },
      },
      Query: {
        fields: {
          tree: {
            read(existing: unknown, { args, toReference }) {
              if (existing) return existing;
              const id = args?.snapshotId as string | undefined;
              return id ? toReference({ __typename: 'TreeBlob', snapshotId: id }) : undefined;
            },
          },
        },
      },
    },
  });
}

export function createApolloClient(): ApolloClient<unknown> {
  const isStatic = import.meta.env.VITE_STATIC === '1';
  const link: ApolloLink = isStatic
    ? staticLink(import.meta.env.BASE_URL)
    : new HttpLink({ uri: import.meta.env.VITE_GRAPHQL_URL ?? '/graphql' });
  return new ApolloClient({ link, cache: createCache() });
}
