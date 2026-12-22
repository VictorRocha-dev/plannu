// How a button that points to something that may not exist yet behaves: with an address it is a link, without one it stays
// visible, says so, and has no destination.

export type Cta = { kind: "link"; href: string } | { kind: "soon" };

export const ctaFor = (url: string | null): Cta => (url ? { kind: "link", href: url } : { kind: "soon" });
