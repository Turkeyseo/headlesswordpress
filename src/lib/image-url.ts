/**
 * Make a WordPress image URL absolute against the WordPress origin.
 *
 * WordPress does not promise an absolute `sourceUrl`. Depending on the install,
 * a plugin, or how content was imported, it can hand back `/wp-content/...`,
 * `//cdn.example/...` or even `images/photo.jpg`. A root-relative path is valid
 * for `next/image`, which is exactly the trap: it resolves against the FRONT
 * END's origin, so the app asks itself for a file only WordPress has.
 *
 * Measured before this existed, with a mock returning
 * `/wp-content/uploads/goreli.jpg`: the page rendered
 * `/_next/image?url=%2Fwp-content%2Fuploads%2Fgoreli.jpg`, which answered 404,
 * while the same path on the WordPress origin answered 200. The same value also
 * reached the `og:image` tag and the JSON-LD `image`, so crawlers and social
 * previews were handed a URL that does not exist.
 *
 * Kept separate from the fetchers so it can be unit-tested, and applied in
 * `normalisePost`/`normalisePage` rather than at each of the seven consumers, so
 * a new consumer cannot forget it.
 */
export function absolutiseImageUrl(src: string | null | undefined, base: string | undefined): string | null | undefined {
    if (typeof src !== 'string' || src === '') return src;

    // Already absolute, or something next/image will reject anyway and the
    // caller falls back to a plain <img> for. Either way, do not touch it.
    if (/^https?:\/\//i.test(src)) return src;
    if (src.startsWith('data:') || src.startsWith('blob:')) return src;

    if (!base) return src;

    try {
        // Handles `/path`, `//host/path` and `path` alike.
        return new URL(src, base).toString();
    } catch {
        // A base that is not a URL, or a src that cannot be resolved against it:
        // returning the original keeps the old behaviour rather than throwing
        // inside a server component, which would take the whole page down.
        return src;
    }
}

/** Apply {@link absolutiseImageUrl} to a `{ node: { sourceUrl } }` wrapper, in place of rebuilding it. */
export function absolutiseImageNode<T extends { node?: { sourceUrl?: string | null } | null } | null | undefined>(
    wrapper: T,
    base: string | undefined,
): T {
    if (!wrapper || !wrapper.node || typeof wrapper.node.sourceUrl !== 'string') return wrapper;
    const resolved = absolutiseImageUrl(wrapper.node.sourceUrl, base);
    if (resolved === wrapper.node.sourceUrl) return wrapper;
    return { ...wrapper, node: { ...wrapper.node, sourceUrl: resolved } } as T;
}
