// SEO helpers: canonical site URL resolution and JSON-LD structured data.
//
// Structured data is what lets Google render rich results (article cards,
// breadcrumb trails, the sitelinks search box) instead of a plain blue link.
// Every builder here emits schema.org JSON-LD that validates against the
// Rich Results Test.

import { stripHtml } from './utils.ts';
import type { SiteConfig } from './config-types.ts';
import type { WPPost, WPCategory, WPPage } from './wordpress.ts';

/** A JSON-LD node. Loosely typed on purpose – schema.org shapes vary widely. */
export type JsonLd = Record<string, unknown>;

/**
 * Resolve the public origin of this site, without a trailing slash.
 *
 * Order of preference:
 *  1. `NEXT_PUBLIC_SITE_URL` – the explicit, operator-controlled answer.
 *  2. Vercel's production domain, then the current deployment domain.
 *  3. `http://localhost:3000` for local development.
 *
 * Getting this wrong silently breaks canonical tags, sitemaps and Open Graph
 * images, so a production build that still resolves to localhost logs a warning
 * rather than failing quietly.
 */
export function getSiteUrl(): string {
    const explicit = process.env.NEXT_PUBLIC_SITE_URL?.trim();
    if (explicit) return normaliseOrigin(explicit);

    const vercelProduction = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
    if (vercelProduction) return normaliseOrigin(`https://${vercelProduction}`);

    const vercelDeployment = process.env.VERCEL_URL?.trim();
    if (vercelDeployment) return normaliseOrigin(`https://${vercelDeployment}`);

    if (process.env.NODE_ENV === 'production' && !warnedAboutMissingSiteUrl) {
        warnedAboutMissingSiteUrl = true;
        console.warn(
            '[seo] NEXT_PUBLIC_SITE_URL is not set. Canonical URLs, sitemap.xml and ' +
            'Open Graph tags will point at http://localhost:3000. Set it to your ' +
            'public origin (e.g. https://example.com) before going live.'
        );
    }

    return 'http://localhost:3000';
}

/** Emit the missing-origin warning at most once per process. */
let warnedAboutMissingSiteUrl = false;

/** Emit the dropped-path warning at most once per process. */
let warnedAboutSiteUrlPath = false;

/**
 * Reduce a configured site URL to scheme and host.
 *
 * The app has no `basePath`, so it cannot serve from a subpath: a value like
 * `https://example.com/blog` is reduced to `https://example.com`. That is the
 * only coherent outcome, but it used to happen in silence, and the canonical
 * tags, sitemap and feed then pointed somewhere the operator did not configure.
 * Say so once instead.
 */
function normaliseOrigin(value: string): string {
    const withScheme = /^https?:\/\//i.test(value) ? value : `https://${value}`;
    try {
        const url = new URL(withScheme);
        const hasPath = url.pathname !== '/' && url.pathname !== '';
        if ((hasPath || url.search) && !warnedAboutSiteUrlPath) {
            warnedAboutSiteUrlPath = true;
            console.warn(
                `[seo] NEXT_PUBLIC_SITE_URL is set to "${value}" but this app has no ` +
                `basePath, so everything after the host is ignored and URLs will be ` +
                `built from ${url.protocol}//${url.host}. Serve the site from the root ` +
                `of its own host, or configure basePath in next.config.ts as well.`
            );
        }
        return `${url.protocol}//${url.host}`;
    } catch {
        return withScheme.replace(/\/+$/, '');
    }
}

/** Build an absolute URL for a site-relative path. */
export function absoluteUrl(pathname: string): string {
    const base = getSiteUrl();
    if (!pathname || pathname === '/') return base;
    return `${base}${pathname.startsWith('/') ? pathname : `/${pathname}`}`;
}

/** Named and numeric HTML entities this decoder understands. */
const HTML_ENTITIES: Record<string, string> = {
    '&nbsp;': ' ',
    '&amp;': '&',
    '&lt;': '<',
    '&gt;': '>',
    '&quot;': '"',
    '&apos;': "'",
    '&#39;': "'",
    '&#039;': "'",
    '&#8217;': '\u2019',
    '&#8216;': '\u2018',
    '&#8220;': '\u201c',
    '&#8221;': '\u201d',
    '&#8211;': '\u2013',
    '&#8212;': '\u2014',
    '&hellip;': '\u2026',
};

/**
 * Remove HTML tags and decode entities – for descriptions and headlines.
 *
 * Tags come out through `stripHtml`'s scanner, not a `<[^>]*>` regex. The
 * regex ends a match at the first `>`, so the body of a `<script>` or
 * `<style>` block became description text and an attribute containing `>`
 * leaked its tail -- and this text goes into `<meta name="description">`,
 * which is what a search engine shows.
 *
 * `stripHtml` does not decode entities, so chaining the two does not
 * double-unescape.
 *
 * Entities are decoded in a SINGLE pass. Decoding them with chained
 * `.replace()` calls double-unescapes: `&amp;lt;` becomes `&lt;` on the
 * `&amp;` pass and is then turned into `<` by the `&lt;` pass, so text that
 * deliberately displayed "&lt;" comes out as a literal angle bracket. One pass
 * over the input means no replacement's output is ever re-examined.
 */
export function toPlainText(html: string | undefined | null): string {
    if (!html) return '';
    return stripHtml(html)
        .replace(
            /&(?:nbsp|amp|lt|gt|quot|apos|hellip|#0?39|#8216|#8217|#8220|#8221|#8211|#8212);/g,
            (entity) => HTML_ENTITIES[entity] ?? entity
        )
        .replace(/\s+/g, ' ')
        .trim();
}

/**
 * Clamp a description to a length search engines will actually display.
 *
 * This decodes entities itself, via `toPlainText`. Do NOT pass it text that has
 * already been through `toPlainText`: decoding twice unescapes nested entities
 * a second time, so a `&amp;lt;` that should stay visible as "&lt;" collapses
 * into a literal "<". Pass the raw HTML straight in.
 */
export function clampDescription(text: string, max = 160): string {
    const plain = toPlainText(text);
    if (plain.length <= max) return plain;
    // Cut on a word boundary so the snippet does not end mid-word.
    const cut = plain.slice(0, max);
    const lastSpace = cut.lastIndexOf(' ');
    return `${(lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut).trimEnd()}…`;
}

// ---------------------------------------------------------------------------
// Structured data builders
// ---------------------------------------------------------------------------

/**
 * `Organization` node describing the site's publisher.
 * `sameAs` links the site to its social profiles, which is how Google
 * reconciles a brand across the web (knowledge panel eligibility).
 */
export function buildOrganizationSchema(config: SiteConfig): JsonLd {
    const siteUrl = getSiteUrl();
    const sameAs = (config.socialLinks || [])
        .map((link) => link.url)
        .filter((url): url is string => typeof url === 'string' && /^https?:\/\//.test(url));

    const organization: JsonLd = {
        '@type': 'Organization',
        '@id': `${siteUrl}/#organization`,
        name: config.siteName,
        url: siteUrl,
    };

    if (config.logoUrl) {
        organization.logo = {
            '@type': 'ImageObject',
            url: toAbsolute(config.logoUrl),
        };
    }
    if (sameAs.length) organization.sameAs = sameAs;

    return organization;
}

/**
 * `WebSite` node with a `SearchAction`, which makes the site eligible for
 * Google's sitelinks search box. Points at the built-in /search route, which
 * must stay reachable for the markup to validate.
 */
export function buildWebSiteSchema(config: SiteConfig): JsonLd {
    const siteUrl = getSiteUrl();

    return {
        '@type': 'WebSite',
        '@id': `${siteUrl}/#website`,
        name: config.siteName,
        url: siteUrl,
        ...(config.seo?.homepageDescription
            ? { description: config.seo.homepageDescription }
            : {}),
        inLanguage: config.language || 'en',
        publisher: { '@id': `${siteUrl}/#organization` },
        potentialAction: {
            '@type': 'SearchAction',
            target: {
                '@type': 'EntryPoint',
                urlTemplate: `${siteUrl}/search?q={search_term_string}`,
            },
            'query-input': 'required name=search_term_string',
        },
    };
}

/** Combined site-wide graph, emitted once in the root layout. */
export function buildSiteSchema(config: SiteConfig): JsonLd {
    return {
        '@context': 'https://schema.org',
        '@graph': [buildOrganizationSchema(config), buildWebSiteSchema(config)],
    };
}

/** `BreadcrumbList` from an ordered list of crumbs. */
export function buildBreadcrumbSchema(
    items: { name: string; path: string }[]
): JsonLd {
    return {
        '@context': 'https://schema.org',
        '@type': 'BreadcrumbList',
        itemListElement: items.map((item, index) => ({
            '@type': 'ListItem',
            position: index + 1,
            // Titles arrive HTML-encoded from WordPress; Google renders the
            // breadcrumb label verbatim, so "Tom &amp; Jerry" would be shown
            // with the entity visible.
            name: toPlainText(item.name),
            item: absoluteUrl(item.path),
        })),
    };
}

/**
 * `BlogPosting` node for a single post, including the fields Google treats as
 * required for article rich results (headline, image, dates, author, publisher).
 */
export function buildArticleSchema(post: WPPost, config: SiteConfig): JsonLd {
    const siteUrl = getSiteUrl();
    const url = absoluteUrl(`/${post.slug}`);
    const image =
        post.seo?.opengraphImage?.sourceUrl || post.featuredImage?.node?.sourceUrl;

    const schema: JsonLd = {
        '@context': 'https://schema.org',
        '@type': 'BlogPosting',
        '@id': `${url}#article`,
        headline: clampDescription(post.title, 110),
        url,
        mainEntityOfPage: { '@type': 'WebPage', '@id': url },
        datePublished: post.date,
        dateModified: post.date,
        inLanguage: config.language || 'en',
        isPartOf: { '@id': `${siteUrl}/#website` },
        publisher: { '@id': `${siteUrl}/#organization` },
    };

    // Raw HTML in, decoded once by clampDescription.
    const description = post.seo?.metaDesc || post.excerpt;
    if (description) schema.description = clampDescription(description);

    if (image) {
        schema.image = { '@type': 'ImageObject', url: toAbsolute(image) };
    }

    if (post.author?.node?.name) {
        schema.author = {
            '@type': 'Person',
            name: post.author.node.name,
        };
    } else {
        schema.author = { '@id': `${siteUrl}/#organization` };
    }

    const keywords = (post.tags?.nodes || []).map((tag) => tag.name).filter(Boolean);
    if (keywords.length) schema.keywords = keywords.join(', ');

    const section = post.categories?.nodes?.[0]?.name;
    if (section) schema.articleSection = section;

    return schema;
}

/** `WebPage` node for a static WordPress page. */
export function buildWebPageSchema(page: WPPage, config: SiteConfig): JsonLd {
    const siteUrl = getSiteUrl();
    const url = absoluteUrl(`/${page.slug}`);

    const schema: JsonLd = {
        '@context': 'https://schema.org',
        '@type': 'WebPage',
        '@id': `${url}#webpage`,
        name: page.title,
        url,
        inLanguage: config.language || 'en',
        isPartOf: { '@id': `${siteUrl}/#website` },
    };

    const description = page.seo?.metaDesc || page.content;
    if (description) schema.description = clampDescription(description);
    if (page.date) schema.datePublished = page.date;

    return schema;
}

/** `CollectionPage` node listing the posts shown on a category archive. */
export function buildCollectionPageSchema(
    category: WPCategory,
    posts: WPPost[],
    config: SiteConfig
): JsonLd {
    const siteUrl = getSiteUrl();
    const url = absoluteUrl(`/category/${category.slug}`);

    return {
        '@context': 'https://schema.org',
        '@type': 'CollectionPage',
        '@id': `${url}#collection`,
        name: category.name,
        url,
        ...(category.description
            ? { description: clampDescription(category.description) }
            : {}),
        inLanguage: config.language || 'en',
        isPartOf: { '@id': `${siteUrl}/#website` },
        mainEntity: {
            '@type': 'ItemList',
            itemListElement: posts.map((post, index) => ({
                '@type': 'ListItem',
                position: index + 1,
                url: absoluteUrl(`/${post.slug}`),
                name: post.title,
            })),
        },
    };
}

/** Resolve a possibly-relative media URL against the site origin. */
function toAbsolute(url: string): string {
    if (/^https?:\/\//i.test(url)) return url;
    return absoluteUrl(url);
}

/**
 * A title for Next's metadata that survives an empty one.
 *
 * The root layout sets `title.template` to `%s | <site>`, which is right for a
 * page that has a title. WPGraphQL's `title` is nullable, though, and a post
 * with an empty title rendered the template literally: the browser tab read
 * "| Dusmanca Veri", a dangling separator with nothing before it. Returning
 * `{ absolute }` bypasses the template, so such a page is titled with the site
 * name alone rather than with punctuation.
 */
export function pageTitle(
    candidate: string | null | undefined,
    siteName: string,
): string | { absolute: string } {
    const trimmed = (candidate || '').trim();
    return trimmed || { absolute: siteName };
}
