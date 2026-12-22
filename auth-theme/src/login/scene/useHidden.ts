import { useEffect, useState } from "react";

/** True while the tab is hidden: animated pieces pause (and timers stop) instead of running for nobody. */
export function useHidden() {
  const [hidden, setHidden] = useState(() => document.hidden);
  useEffect(() => {
    const update = () => setHidden(document.hidden);
    document.addEventListener("visibilitychange", update);
    return () => document.removeEventListener("visibilitychange", update);
  }, []);
  return hidden;
}
