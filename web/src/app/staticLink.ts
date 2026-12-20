import { ApolloLink, Observable } from '@apollo/client';
import type { FetchResult } from '@apollo/client';
import { staticFileName } from './staticFileName';

/** Static demo mode: answer GraphQL operations from the pre-exported JSON files. */
export function staticLink(baseUrl: string): ApolloLink {
  return new ApolloLink(
    (operation) =>
      new Observable<FetchResult>((observer) => {
        const file = staticFileName(operation.operationName, operation.variables);
        fetch(`${baseUrl}static-data/${file}`)
          .then(async (res) => {
            if (!res.ok) throw new Error(`Static data missing: ${file}`);
            return (await res.json()) as FetchResult;
          })
          .then((result) => {
            observer.next(result);
            observer.complete();
          })
          .catch((err: unknown) => observer.error(err));
      }),
  );
}
