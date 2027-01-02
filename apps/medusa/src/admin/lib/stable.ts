import { useCallback, useLayoutEffect, useRef } from "react";

/** A callback that is always the same one, and always does the latest. So a memoized row can rest. */
export function useStable<Arguments extends ReadonlyArray<unknown>, Result>(
  run: (...given: Arguments) => Result,
): (...given: Arguments) => Result {
  const latest = useRef(run);
  useLayoutEffect(() => {
    latest.current = run;
  });

  return useCallback((...given: Arguments) => latest.current(...given), []);
}
