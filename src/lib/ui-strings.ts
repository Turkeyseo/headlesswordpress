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
    // `readMore` was here and nothing rendered it: PostCard wraps the whole
    // card in a link, so there is no read-more element to label. Adding one is a
    // design decision, not a fix, so the string is gone rather than offered and
    // ignored.
    relatedPosts: 'Related Posts',
    latestPosts: 'Latest Posts',
    categories: 'Categories',
    tags: 'Tags',
    share: 'Share',
    search: 'Search',
    searchPlaceholder: 'Search posts...',
    noResults: 'No results found',
    readingTime: 'min read',
    author: 'Author',
    tableOfContents: 'Contents',
    // Empty states and form labels. These were hardcoded in their components,
    // so a site set to any other language still showed a visitor English
    // placeholders in the comment form and English text wherever a list came
    // back empty.
    noPostsFound: 'No posts found.',
    noCategoriesFound: 'No categories found.',
    noPostsInCategory: 'No posts found in this category.',
    commentName: 'Name',
    commentEmail: 'Email',
    commentPlaceholder: 'Write your comment here...',
    commentFormTitle: 'Leave a Comment',
    commentsEmpty: 'No comments yet. Be the first to share your thoughts!',
    commentsHeading: 'Comments',
    commentReplyingTo: 'in reply to',
    skipToContent: 'Skip to content',
    sliderGoToSlide: 'Go to slide',
    commentMessage: 'Comment',
    commentSubmit: 'Post Comment',
    commentSubmitting: 'Posting...',
    commentSuccess: 'Your comment has been submitted and is awaiting moderation.',
    commentError: 'Your comment could not be posted. Please try again later.',
    topCategories: 'Top Categories',
    readStory: 'Read Story',
    nextPage: 'Older posts',
    archiveStart: 'Back to the start',
    closeImage: 'Close image',
    openMenu: 'Menu',
} as const;

/**
 * Field labels for the manager's Languages tab.
 *
 * Typed against the defaults, so adding a string without a label here -- or
 * leaving a label behind for a string that is gone -- fails the typecheck. The
 * tab used to list its fields by hand, which let the two drift: it edited
 * thirteen strings while the site read more than that.
 */
export const UI_STRING_LABELS: Record<keyof typeof UI_STRING_DEFAULTS, string> = {
    relatedPosts: 'Related Posts',
    latestPosts: 'Latest Posts',
    categories: 'Categories',
    tags: 'Tags',
    share: 'Share',
    search: 'Search',
    searchPlaceholder: 'Search Placeholder',
    noResults: 'No Results',
    readingTime: 'Reading Time Suffix',
    author: 'Author',
    tableOfContents: 'Table of Contents',
    noPostsFound: 'Empty: No Posts',
    noCategoriesFound: 'Empty: No Categories',
    noPostsInCategory: 'Empty: No Posts in Category',
    commentName: 'Comment Form: Name',
    commentEmail: 'Comment Form: Email',
    commentPlaceholder: 'Comment Form: Message',
    commentFormTitle: 'Comment Form: Heading',
    commentsEmpty: 'Empty: No Comments Yet',
    commentsHeading: 'Comments: Heading',
    commentReplyingTo: 'Comments: Reply Prefix',
    skipToContent: 'Accessibility: Skip Link',
    sliderGoToSlide: 'Slider: Dot Button Label',
    commentMessage: 'Comment Form: Message Label',
    commentSubmit: 'Comment Form: Submit Button',
    commentSubmitting: 'Comment Form: Submitting',
    commentSuccess: 'Comment Form: Success Message',
    commentError: 'Comment Form: Error Message',
    topCategories: 'Footer: Top Categories Heading',
    readStory: 'Card: Read Story Link',
    nextPage: 'Archive: Next Page Link',
    archiveStart: 'Archive: Back to Start Link',
    closeImage: 'Image Viewer: Close',
    openMenu: 'Mobile Menu',
};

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
