/*
 * Bounds for the public search endpoint.
 *
 * Every call there becomes a GraphQL query against the origin WordPress, so
 * an unbounded page size is an amplifier: `?limit=99999` asked the backend to
 * assemble 99999 posts for one anonymous request. `parseInt` also let `null`
 * and negative numbers through to the query when the value was not a number.
 */
export const DEFAULT_SEARCH_LIMIT = 10;
export const MAX_SEARCH_LIMIT = 50;
export const MAX_SEARCH_QUERY_LENGTH = 200;

/** Clamp to a usable page size, falling back to the default for junk input. */
export function parseSearchLimit(raw: string | null): number {
    if (raw === null) return DEFAULT_SEARCH_LIMIT;
    const value = Number(raw);
    if (!Number.isInteger(value) || value < 1) return DEFAULT_SEARCH_LIMIT;
    return Math.min(value, MAX_SEARCH_LIMIT);
}
