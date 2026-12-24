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
