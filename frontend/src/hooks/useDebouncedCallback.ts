import { useEffect, useMemo, useRef } from 'react';
import debounce from 'lodash/debounce';

export const SEARCH_DEBOUNCE_MS = 1000;

export function useDebouncedCallback<Args extends unknown[]>(
  callback: (...args: Args) => void,
  waitMs: number
) {
  const latestCallback = useRef(callback);

  useEffect(() => {
    latestCallback.current = callback;
  }, [callback]);

  const debounced = useMemo(
    () => debounce((...args: Args) => latestCallback.current(...args), waitMs),
    [waitMs]
  );

  useEffect(() => () => debounced.cancel(), [debounced]);

  return debounced;
}
