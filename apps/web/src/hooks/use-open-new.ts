import { useEffect } from "react";
import { useSearchParams } from "react-router-dom";

/**
 * Lets the navbar's quick-add menu land on a page with its "new" form already open: a link ending in
 * `?new=1` calls `open` once, then the flag is removed from the address so a refresh doesn't reopen it.
 * Pass `ready: false` while the page can't create anything yet (e.g. accounts still loading).
 */
export function useOpenNew(open: () => void, ready = true) {
  const [params, setParams] = useSearchParams();
  useEffect(() => {
    if (!ready || params.get("new") !== "1") return;
    open();
    const next = new URLSearchParams(params);
    next.delete("new");
    setParams(next, { replace: true });
  }, [params, setParams, open, ready]);
}
