import type { components, operations } from "./schema";

// Types of the Spring API, generated from contracts/openapi.yaml (`npm run api:types`). Never edit schema.d.ts by hand.

export type Schemas = components["schemas"];
export type Operations = operations;

type IdKey = "id" | "ids" | `${string}_id` | `${string}_ids`;
type AsStringId<V> = V extends number ? string : V extends number[] ? string[] : V;

/**
 * A screen type (`@/domain/types`) with its numeric ids as the API's UUID strings; every other field stays the same.
 * Temporary: it goes away when the domain types themselves declare string ids.
 */
export type WithApiIds<T> = T extends (infer U)[]
  ? WithApiIds<U>[]
  : T extends object
    ? { [K in keyof T]: K extends IdKey ? AsStringId<T[K]> : WithApiIds<T[K]> }
    : T;
