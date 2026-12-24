import { MetadataRoute } from 'next';
import { getSiteConfig } from '@/lib/config';
import { getAllPosts, getCategories, getAllPages, getTags } from '@/lib/wordpress';
import { getSiteUrl } from '@/lib/seo';
import { readLocalPages, publishedOnly } from '@/lib/local-pages';

// Build the sitemap per request.
//
// As a prerendered route it was generated once at build time and then frozen,
// so posts published afterwards never appeared. Plain ISR is not enough
// either: the build-time copy is still what gets served until the first
// revalidation, and it captures whatever NEXT_PUBLIC_SITE_URL was set during
// the build — a container that supplies the origin only at runtime would
// publish a sitemap full of localhost URLs for an hour after every deploy.
//
// That staleness is worth the cost, but the cost is not small and an earlier
// version of this comment understated it. getAllPosts and getAllPages paginate
// at 100 records a query, so a site at the per-type stop below spends fifty
// queries on posts, fifty on pages and one each on categories and tags -- about
// 102 sequential round trips to WordPress, not the four this comment used to
// claim. A crawler asking a handful of times a day is fine; a bot in a loop
// would be an amplifier pointed at the backend.
//
// Hence the short in-process cache: the first request after it expires pays for
// the queries and anything within the window is served from memory. It starts
// empty in a fresh process, so it cannot reintroduce the build-time freeze --
// nothing is cached until a real request resolves the origin at runtime.
export const dynamic = 'force-dynamic';

/**
 * How long a resolved sitemap may be reused within one process.
 *
 * The cost of the window is staleness: a post published inside it appears in
 * the sitemap up to ten minutes late. The route it replaced was an hour stale
 * by design, and no crawler refetches a sitemap faster than that, so the trade
 * is in the right direction.
 */
const CACHE_MS = 10 * 60 * 1000;

let cached: { at: number; origin: string; entries: MetadataRoute.Sitemap } | null = null;

// Google accepts 50,000 URLs in one sitemap. This is a safety stop for a
// runaway crawl, not a view of how big a site is expected to be.
const MAX_URLS_PER_TYPE = 5000;

/**
 * Percent-encode one path segment.
 *
 * Next writes sitemap entries with no escaping at all -- see
 * `next/dist/build/webpack/loaders/metadata/resolve-route-data.js`, which does
 * `content += `<loc>${item.url}</loc>`` -- so escaping is this file's job. A
 * slug carrying an `&` or a `<` otherwise makes the document not well-formed
 * and a crawler rejects the WHOLE sitemap, not the one URL. Checked with an XML
 * parser: `<loc>https://site/kahve-&-cay</loc>` fails, the percent-encoded form
 * parses.
 *
 * The dynamic route reads only the last path segment, so a slug is one segment
 * and encoding the slash away cannot break a real URL. This matches the RSS
 * feed, which has always encoded its links.
 */
const seg = (value: string): string => encodeURIComponent(value);

/** Coerce a WordPress date into a valid Date, falling back to now. */
function safeDate(value: string | undefined): Date {
    if (!value) return new Date();
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? new Date() : parsed;
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
    const config = getSiteConfig();
    const baseUrl = getSiteUrl();

    // Keyed on the origin as well as the clock: a deployment that only learns
    // its own URL at runtime must not serve another origin's entries.
    if (cached && cached.origin === baseUrl && Date.now() - cached.at < CACHE_MS) {
        return cached.entries;
    }

    const entries: MetadataRoute.Sitemap = [
        {
            url: baseUrl,
            lastModified: new Date(),
            changeFrequency: 'daily',
            priority: 1,
        },
        {
            // The category index, which robots.txt allows and not-found.tsx links
            // to. It is served from /category whatever `seo.categoryBase` says --
            // the base governs the archives themselves, which are added below.
            url: `${baseUrl}/category`,
            lastModified: new Date(),
            changeFrequency: 'weekly',
            priority: 0.5,
        },
    ];

    // Locally authored pages are served from this app rather than WordPress, so
    // nothing else would ever announce them. Drafts are filtered out: listing a
    // URL that answers 404 is worse than omitting it.
    for (const page of publishedOnly(await readLocalPages())) {
        entries.push({
            url: `${baseUrl}/${seg(page.slug)}`,
            lastModified: safeDate(page.updatedAt),
            changeFrequency: 'monthly',
            priority: 0.7,
        });
    }

    if (!config.wordpressUrl) {
        return entries;
    }

    const categoryBase = config.seo?.categoryBase || 'category';
    const tagBase = config.seo?.tagBase || 'tag';

    // Fetch independently so one failing content type does not empty the whole
    // sitemap. A partial sitemap is far better than a single-entry one.
    const [postsResult, pagesResult, categoriesResult, tagsResult] =
        await Promise.allSettled([
            getAllPosts(config.wordpressUrl, MAX_URLS_PER_TYPE),
            getAllPages(config.wordpressUrl, MAX_URLS_PER_TYPE),
            getCategories(config.wordpressUrl),
            getTags(config.wordpressUrl),
        ]);

    // Every content type failed, so WordPress is unreachable rather than empty.
    //
    // Serving 200 here is worse than failing. The entries built so far are the
    // homepage and any locally authored pages, so a site with six URLs announces
    // one -- and Google takes a successful sitemap at face value, dropping the
    // URLs that vanished from its crawl queue. A fetch error makes it retry and
    // keep the last sitemap it read instead. Measured against a WordPress that
    // accepts connections and never answers: 200, one URL, after a 15s timeout.
    const allFailed = [postsResult, pagesResult, categoriesResult, tagsResult]
        .every((result) => result.status === 'rejected');
    if (allFailed) {
        // A stale sitemap for this origin is still a true one, so prefer it to an
        // error: the crawler gets the real URLs, just with older timestamps.
        if (cached && cached.origin === baseUrl) {
            console.error('Sitemap: WordPress unreachable, serving the last known sitemap');
            return cached.entries;
        }
        console.error('Sitemap: WordPress unreachable and nothing cached, answering with an error');
        throw new Error(
            'Sitemap unavailable: every WordPress query failed. Responding with an error so ' +
            'crawlers retry and keep the previous sitemap, rather than being told this site ' +
            'has only its homepage.',
        );
    }

    if (postsResult.status === 'fulfilled') {
        for (const post of postsResult.value) {
            entries.push({
                url: `${baseUrl}/${seg(post.slug)}`,
                lastModified: safeDate(post.date),
                changeFrequency: 'weekly',
                priority: 0.8,
            });
        }
    } else {
        console.error('Sitemap: failed to load posts:', postsResult.reason);
    }

    if (pagesResult.status === 'fulfilled') {
        for (const page of pagesResult.value) {
            // The homepage is already listed above.
            if (page.slug === 'index' || page.slug === 'home') continue;
            entries.push({
                url: `${baseUrl}/${seg(page.slug)}`,
                lastModified: safeDate(page.date),
                changeFrequency: 'monthly',
                priority: 0.7,
            });
        }
    } else {
        console.error('Sitemap: failed to load pages:', pagesResult.reason);
    }

    if (categoriesResult.status === 'fulfilled') {
        for (const category of categoriesResult.value) {
            if (!category.count) continue; // empty archives are thin content
            entries.push({
                url: `${baseUrl}/${seg(categoryBase)}/${seg(category.slug)}`,
                lastModified: new Date(),
                changeFrequency: 'weekly',
                priority: 0.6,
            });
        }
    } else {
        console.error('Sitemap: failed to load categories:', categoriesResult.reason);
    }

    if (tagsResult.status === 'fulfilled') {
        for (const tag of tagsResult.value) {
            if (!tag.count) continue;
            entries.push({
                url: `${baseUrl}/${seg(tagBase)}/${seg(tag.slug)}`,
                lastModified: new Date(),
                changeFrequency: 'weekly',
                priority: 0.4,
            });
        }
    } else {
        console.error('Sitemap: failed to load tags:', tagsResult.reason);
    }

    // Guard against duplicate URLs (a page and a post sharing a slug).
    const seen = new Set<string>();
    const unique = entries.filter((entry) => {
        if (seen.has(entry.url)) return false;
        seen.add(entry.url);
        return true;
    });

    cached = { at: Date.now(), origin: baseUrl, entries: unique };
    return unique;
}
