import { DEMO_APP } from "@/config/app-base";

// localStorage can throw (privacy mode, disabled storage); the panel must keep working without it.
// The demo lives on the same address as the product, so it keeps its preferences under names of its own.
const nameOf = (key: string) => (DEMO_APP ? `demo:${key}` : key);

export function readStorage(key: string): string | null {
  try {
    return window.localStorage.getItem(nameOf(key));
  } catch {
    return null;
  }
}

export function writeStorage(key: string, value: string): void {
  try {
    window.localStorage.setItem(nameOf(key), value);
  } catch {
    // Preference is simply not remembered.
  }
}
