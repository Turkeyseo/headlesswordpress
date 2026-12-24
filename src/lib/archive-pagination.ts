/**
 * Links that carry a reader from one page of an archive to the next.
 *
 * The archives fetched twelve posts and offered nothing that led to the
 * thirteenth: `getPosts()` returned `pageInfo { hasNextPage, endCursor }` and the
 * routes discarded it, and `PostGrid`'s load-more button needs both `hasMore` and
 * `onLoadMore`, which no caller ever passed. Everything was built except the last
 * connection.
 *
 * These are plain links with the cursor in the URL rather than a button that
 * fetches: a crawler follows a link and cannot press a button, and this project
 * is meant to be read by one. WPGraphQL paginates by cursor, not offset, so there
 * is no honest page number to put in the URL -- `?after=<cursor>` is what the API
 * can actually answer.
 *
 * A "previous" link is deliberately absent. Cursor pagination walks forwards, and
 * a `before` cursor is not what the archive queries ask for; a link back to the
 * start of the archive is offered instead, which is what a reader at page three
 * usually wants anyway.
 */

export interface ArchivePageInfo {
    hasNextPage?: boolean;
    endCursor?: string | null;
}

/**
 * The URL of the next page of `basePath`, or null when there is none.
 *
 * Null means render no link at all: an archive that ends should not offer a
 * dead one.
 */
export function nextArchiveHref(basePath: string, pageInfo: ArchivePageInfo | null | undefined): string | null {
    if (!pageInfo?.hasNextPage) return null;
    const cursor = pageInfo.endCursor;
    if (typeof cursor !== 'string' || cursor.trim() === '') return null;
    // WordPress cursors are base64 and contain characters (`=`, `+`, `/`) that
    // change meaning in a query string.
    return `${basePath}?after=${encodeURIComponent(cursor)}`;
}

/**
 * The `after` cursor from a route's search parameters, or undefined.
 *
 * Next hands a repeated parameter over as an array; an archive has one position
 * in it, so only a single value is honoured. Anything else is treated as absent
 * rather than as an error, which leaves the reader on the first page instead of
 * on an error screen.
 */
export function readAfterParam(searchParams: Record<string, string | string[] | undefined> | undefined): string | undefined {
    const raw = searchParams?.after;
    if (typeof raw !== 'string') return undefined;
    const trimmed = raw.trim();
    return trimmed === '' ? undefined : trimmed;
}

/** Whether a reader is past the first page, and so should be offered a way back. */
export function isPaginated(after: string | undefined): boolean {
    return typeof after === 'string' && after !== '';
}

/**
 * The path segment that marks a paginated archive: `/tag/news/after/<token>`.
 *
 * Tag archives, and categories under a custom base, are served by the catch-all
 * route, which carries `export const revalidate = 300`. Reading a search
 * parameter there opts the whole route out of static rendering -- measured: every
 * page it serves answered HTTP 500 with DYNAMIC_SERVER_USAGE -- and forcing the
 * route dynamic would trade the ISR cache of every post on the site for a link at
 * the bottom of an archive.
 *
 * A path does not have that problem. The catch-all already renders unknown paths
 * on demand and caches each one, so a paginated archive is simply another path:
 * same revalidation, same cache, no dynamic rendering.
 */
export const AFTER_SEGMENT = 'after';

/**
 * Make a WordPress cursor safe to carry in a path segment.
 *
 * Cursors are base64 and contain `+`, `/` and `=`. A literal `/` would split the
 * segment, and a percent-encoded one (`%2F`) is rejected or silently normalised
 * by many servers and proxies before a route ever sees it. Re-encoding as
 * base64url avoids the question: the token is `[A-Za-z0-9_-]` only.
 */
export function encodeCursorSegment(cursor: string): string {
    return Buffer.from(cursor, 'utf-8').toString('base64url');
}

/**
 * The cursor a path segment carries, or null when the segment is not one.
 *
 * Null means treat the request as the first page rather than as an error: a
 * truncated or mistyped link should show the archive, not a failure.
 */
export function decodeCursorSegment(token: string | undefined): string | null {
    if (typeof token !== 'string' || token.trim() === '') return null;
    if (!/^[A-Za-z0-9_-]+$/.test(token)) return null;
    try {
        const decoded = Buffer.from(token, 'base64url').toString('utf-8');
        if (decoded === '' || decoded.includes('\uFFFD')) return null;
        return decoded;
    } catch {
        return null;
    }
}

/** The next page's path for an archive the catch-all serves, or null. */
export function nextArchivePath(basePath: string, pageInfo: ArchivePageInfo | null | undefined): string | null {
    if (!pageInfo?.hasNextPage) return null;
    const cursor = pageInfo.endCursor;
    if (typeof cursor !== 'string' || cursor.trim() === '') return null;
    return `${basePath}/${AFTER_SEGMENT}/${encodeCursorSegment(cursor)}`;
}
