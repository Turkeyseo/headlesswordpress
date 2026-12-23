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
// Crawlers fetch this a handful of times a day and the content costs one
// GraphQL query per content type, so resolving it live is the cheaper trade.
export const dynamic = 'force-dynamic';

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

    const entries: MetadataRoute.Sitemap = [
        {
            url: baseUrl,
            lastModified: new Date(),
            changeFrequency: 'daily',
            priority: 1,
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
    return entries.filter((entry) => {
        if (seen.has(entry.url)) return false;
        seen.add(entry.url);
        return true;
    });
}
