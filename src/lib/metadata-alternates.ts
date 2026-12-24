/** Where the feed route lives. Relative: metadataBase makes it absolute. */
export const FEED_PATH = '/rss.xml';

/**
 * The `alternates` block for a page: its canonical URL and the feed.
 *
 * The root layout advertised the feed through `alternates.types`, but a page's
 * own `alternates` replaces the parent's rather than merging into it, and seven
 * routes set `alternates: { canonical }` with nothing else. Measured on a running
 * build: the homepage carried the <link rel="alternate" type="application/rss+xml">
 * and the category and tag archives did not -- so every page but one hid a feed
 * that was being served the whole time. Going through this helper keeps the two
 * together, which is what WordPress itself does site-wide.
 */
export function withFeed(canonical: string): {
    canonical: string;
    types: Record<string, string>;
} {
    return { canonical, types: { 'application/rss+xml': FEED_PATH } };
}
