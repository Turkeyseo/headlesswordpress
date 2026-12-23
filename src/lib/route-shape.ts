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
    if (segments.length !== 2) return false;
    const base = segments[0];
    return base === seo?.categoryBase || base === seo?.tagBase;
}
