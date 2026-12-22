/**
 * Tags have no colour of their own: each one gets a place in a palette from its id alone (FNV-1a), so creating or
 * deleting other tags never recolours it. Every place that draws a tag takes its colour through this function.
 */
export function tagColorIndex(id: string, paletteSize: number): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < id.length; i++) {
    hash ^= id.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0) % paletteSize;
}
