import { MetadataRoute } from 'next';
import { getSiteConfig } from '@/lib/config';
import { getPosts, getCategories, getPages, getTags } from '@/lib/wordpress';
import { getSiteUrl } from '@/lib/seo';

// Regenerate hourly. Without this the sitemap is prerendered once at build
// time and then frozen — posts published afterwards never appear in it, which
// is the single most common reason a headless site stops getting indexed.
export const revalidate = 3600;

const MAX_POSTS = 1000;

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

    if (!config.wordpressUrl) {
        return entries;
    }

    const categoryBase = config.seo?.categoryBase || 'category';
    const tagBase = config.seo?.tagBase || 'tag';

    // Fetch independently so one failing content type does not empty the whole
    // sitemap. A partial sitemap is far better than a single-entry one.
    const [postsResult, pagesResult, categoriesResult, tagsResult] =
        await Promise.allSettled([
            getPosts(config.wordpressUrl, { first: MAX_POSTS }),
            getPages(config.wordpressUrl),
            getCategories(config.wordpressUrl),
            getTags(config.wordpressUrl),
        ]);

    if (postsResult.status === 'fulfilled') {
        for (const post of postsResult.value.posts) {
            entries.push({
                url: `${baseUrl}/${post.slug}`,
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
                url: `${baseUrl}/${page.slug}`,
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
                url: `${baseUrl}/${categoryBase}/${category.slug}`,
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
                url: `${baseUrl}/${tagBase}/${tag.slug}`,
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
