import { useSyncExternalStore } from 'react';

const emptySubscribe = () => () => {};

// `getServerSnapshot` only runs during server rendering, `getSnapshot` runs
// on the client after hydration — this is the React-recommended way to flip
// a value once mounted without the cascading-render warning that a
// setState-in-effect version triggers.
export function useClientOnlyValue<S, C>(server: S, client: C): S | C {
  return useSyncExternalStore<S | C>(
    emptySubscribe,
    () => client,
    () => server
  );
}
