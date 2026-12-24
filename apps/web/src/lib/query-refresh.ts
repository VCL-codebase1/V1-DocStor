// A tab switch is not a request for fresh rows. Mounts, query key changes,
// explicit refetches and mutation invalidation still use the normal query lifecycle.
export const standardRefresh = {
  refetchOnWindowFocus: false,
  refetchInterval: false,
} as const;

export const liveRefresh = {
  refetchOnWindowFocus: false,
  refetchInterval: 60_000,
  refetchIntervalInBackground: false,
} as const;
