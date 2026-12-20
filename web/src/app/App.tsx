import { ApolloProvider } from '@apollo/client';
import { lazy, Suspense, useMemo } from 'react';
import { createApolloClient } from './apollo';
import { MainScreen } from './MainScreen';

const LabPage = lazy(() => import('../features/lab'));

/** Two screens, picked by path: the casebook (/) and the performance lab (/lab). */
export function App() {
  const client = useMemo(() => createApolloClient(), []);
  const isLab = window.location.pathname.replace(import.meta.env.BASE_URL, '/').startsWith('/lab');
  return (
    <ApolloProvider client={client}>
      {isLab ? (
        <Suspense fallback={null}>
          <LabPage />
        </Suspense>
      ) : (
        <MainScreen />
      )}
    </ApolloProvider>
  );
}
