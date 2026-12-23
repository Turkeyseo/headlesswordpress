import type { SiteConfig } from './config-types.ts';

/**
 * The interface strings the manager's Languages tab edits.
 *
 * The tab, the `uiStrings` config field and these defaults existed, but nothing
 * on the public site ever read them: every string was hardcoded in the
 * component that displayed it. Editing them saved successfully and changed
 * nothing, which is worse than not offering the field at all — the project
 * advertises editable interface strings for the languages it ships.
 */
export const UI_STRING_DEFAULTS = {
    readMore: 'Read More',
    relatedPosts: 'Related Posts',
    latestPosts: 'Latest Posts',
    categories: 'Categories',
    tags: 'Tags',
    share: 'Share',
    search: 'Search',
    searchPlaceholder: 'Search posts...',
    noResults: 'No results found',
    loadMore: 'Load More',
    readingTime: 'min read',
    author: 'Author',
    tableOfContents: 'Contents',
} as const;

export type UiStrings = { -readonly [K in keyof typeof UI_STRING_DEFAULTS]: string };

/**
 * Every interface string, with the configured values over the defaults.
 *
 * Always returns a complete object, so call sites can read a string without
 * repeating a fallback and cannot accidentally render `undefined`. An empty
 * string in the config is treated as "not set": a blank label is almost always
 * an editing slip rather than an intent.
 */
export function getUiStrings(config: Pick<SiteConfig, 'uiStrings'>): UiStrings {
    const configured: Partial<UiStrings> = config.uiStrings ?? {};
    const out: UiStrings = { ...UI_STRING_DEFAULTS };

    for (const key of Object.keys(UI_STRING_DEFAULTS) as (keyof UiStrings)[]) {
        const value = configured[key];
        if (typeof value === 'string' && value.trim() !== '') out[key] = value;
    }

    return out;
}
