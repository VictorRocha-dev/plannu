import { useStoredState } from "@/hooks/useStoredState";

/** The same eye as the overview's: closed, it hides the person's money (never the market's prices) and stays closed next time. */
const HIDDEN_VALUES_KEY = "yf-hide-values";

export function useHiddenValues(): [hidden: boolean, setHidden: (next: boolean) => void] {
  return useStoredState(HIDDEN_VALUES_KEY, false);
}
