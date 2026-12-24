import { AFTER_SEGMENT } from './archive-pagination.ts';

/**
 * Whether this catch-all is meant to serve a path of this shape at all.
 *
 * It resolves a post by the LAST segment, which meant any depth of prefix
 * served the same post with a 200: /blog/a-post, /2026/03/04/a-post and
 * /a/b/c/d/e/a-post all rendered it. The canonical pointed at the clean URL,
 * so Google would consolidate them, but each was still a 200 spending crawl
 * budget, and anyone could mint unlimited indexable URLs for a site by linking
 * them. Only two shapes are actually supported: one segment for a post, page or
 * locally authored page, and two for an archive under the configured category
 * or tag base.
 */
export function isServableShape(
    segments: string[],
    seo: { categoryBase?: string; tagBase?: string } | undefined,
): boolean {
    if (segments.length === 1) return true;
    if (segments.length === 2) return isArchiveBase(segments[0], seo);
    // One more shape: page two of an archive, as /<base>/<slug>/after/<cursor>.
    // The cursor goes in the path rather than in `?after=`, because this route
    // carries `export const revalidate = 300` and reading a search parameter opts
    // the whole route out of static rendering -- measured: every page it serves
    // answered HTTP 500 with DYNAMIC_SERVER_USAGE. A path costs nothing: the route
    // already renders unknown paths on demand and caches each one.
    //
    // It stays this narrow on purpose. The depth limit above exists because any
    // prefix used to serve the same post with a 200, so anyone could mint
    // unlimited indexable URLs; a fourth segment is allowed only in exactly this
    // position, with exactly this marker, under a configured archive base.
    if (segments.length === 4) {
        return isArchiveBase(segments[0], seo) && segments[2] === AFTER_SEGMENT;
    }
    return false;
}

function isArchiveBase(base: string, seo: { categoryBase?: string; tagBase?: string } | undefined): boolean {
    return base === seo?.categoryBase || base === seo?.tagBase;
}

/** The shape above, split into the parts a route needs, or null. */
export function readArchivePath(
    segments: string[],
    seo: { categoryBase?: string; tagBase?: string } | undefined,
): { base: string; slug: string; cursorToken?: string } | null {
    if (segments.length === 2 && isArchiveBase(segments[0], seo)) {
        return { base: segments[0], slug: segments[1] };
    }
    if (segments.length === 4 && isArchiveBase(segments[0], seo) && segments[2] === AFTER_SEGMENT) {
        return { base: segments[0], slug: segments[1], cursorToken: segments[3] };
    }
    return null;
}
