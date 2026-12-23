// Utility functions
import { clsx, type ClassValue } from 'clsx';

export function cn(...inputs: ClassValue[]) {
    return clsx(inputs);
}

// Format date for display
export function formatDate(dateString: string, locale = 'en'): string {
    const date = new Date(dateString);
    return date.toLocaleDateString(locale, {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
    });
}

/**
 * Reduce HTML to plain text, for excerpts and card summaries.
 *
 * As with `headingText`, the result is PLAIN TEXT for a text node only.
 *
 * Every removal sits inside the loop, and the loop runs to a fixpoint. Removing
 * a construct can splice a new one out of the text on either side of it --
 * `<scr<x>ipt>` is the short example, and dropping a whole `<script>...</script>`
 * can rejoin its neighbours the same way -- so a removal that runs once, or one
 * that runs before the loop rather than within it, can hand markup back. An
 * unterminated trailing `<...` is dropped too, since `<[^>]*>` needs a closing
 * bracket and would otherwise pass it through untouched.
 */
export function stripHtml(html: string): string {
    if (!html) return '';
    let text = html;
    for (let pass = 0; pass < 8; pass += 1) {
        const stripped = text
            .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '') // Scripts, contents and all
            .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, '')    // Styles, contents and all
            .replace(/<[^>]*>/g, ' ')                                            // Any remaining tag
            .replace(/<[^>]*$/, '');                                             // Unterminated trailing tag
        if (stripped === text) break;
        text = stripped;
    }
    return text.replace(/\s+/g, ' ').trim();
}

// Truncate text to a certain length
export function truncate(text: string, length: number): string {
    if (text.length <= length) return text;
    return text.slice(0, length).trim() + '...';
}

// Extract headings from content for TOC
export interface TocItem {
    id: string;
    text: string;
    level: number;
}

/**
 * Matches an h2-h4 and captures its attributes and inner HTML.
 *
 * The inner part is lazy and allows markup, because `<h2>A <strong>bold</strong>
 * word</h2>` is ordinary in WordPress and a `[^<]+` inner pattern skips such a
 * heading entirely — it would get no id and never appear in the contents.
 */
const HEADING_RE = /<h([2-4])([^>]*)>([\s\S]*?)<\/h\1\s*>/gi;

/**
 * Strip tags and decode the few entities WordPress emits inside headings.
 *
 * The return value is PLAIN TEXT, for use as a text node only — never as HTML.
 * It can legitimately contain `<` and `>`, because a heading reading
 * `5 &lt; 10` decodes to `5 < 10`, and because the decode has to run after the
 * tag strip: decoding first would make `a &lt; b &gt; c` look like a tag and
 * eat the middle of the sentence. Callers must therefore render it through a
 * mechanism that escapes (a JSX text child does), not `dangerouslySetInnerHTML`
 * and not raw interpolation into markup or a meta tag.
 *
 * The strip itself loops until the string stops changing. One pass is not
 * enough: removing `<x>` from `<scr<x>ipt>` can splice a fresh tag out of the
 * remaining halves, so a single `replace` leaves markup behind on input built
 * to do that. An unterminated trailing `<...` is dropped as well, since
 * `<[^>]*>` needs a closing bracket and would otherwise pass it straight
 * through.
 */
function headingText(innerHtml: string): string {
    let text = innerHtml;
    for (let pass = 0; pass < 8; pass += 1) {
        const stripped = text.replace(/<[^>]*>/g, '');
        if (stripped === text) break;
        text = stripped;
    }
    return text
        .replace(/<[^>]*$/, '')
        .replace(/&(?:nbsp|amp|lt|gt|quot|#0?39|#8217);/g, (e) =>
            ({ '&nbsp;': ' ', '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&#039;': "'", '&#8217;': '\u2019' }[e] ?? e)
        )
        .replace(/\s+/g, ' ')
        .trim();
}

/**
 * Build the contents list from content that has already been through
 * `addHeadingIds`, so the anchors are the ids actually in the markup.
 *
 * Reading the ids rather than recomputing them matters: a heading that arrived
 * from WordPress with its own `id` keeps it, and a recomputed slug would not
 * match, leaving the contents entry pointing at an anchor that is not there.
 */
export function extractTableOfContents(content: string): TocItem[] {
    const toc: TocItem[] = [];
    for (const match of content.matchAll(HEADING_RE)) {
        const [, level, attrs, inner] = match;
        const text = headingText(inner);
        if (!text) continue;
        const id = /\bid\s*=\s*"([^"]*)"/i.exec(attrs)?.[1] || '';
        toc.push({ id, text, level: parseInt(level, 10) });
    }
    return toc;
}

/**
 * Turn heading text into an anchor id.
 *
 * This used to strip everything outside `[a-z0-9\s-]`, which is fine for
 * English and wrong for most of the languages this project ships: a Russian or
 * Chinese heading slugged to an empty string, an Arabic one to "-", and Turkish
 * "Başlık Örneği" to "balk-rnei". Several such headings on a page then shared
 * one id, so every contents link led to the same place or nowhere.
 *
 * Unicode letters and digits are kept. Latin text with diacritics is folded to
 * ASCII where that is lossless (ö to o), because those slugs end up in URLs that
 * people copy and paste; non-Latin scripts are kept as-is, which browsers and
 * search engines handle via percent-encoding.
 */
/**
 * Latin letters that NFKD does not decompose, so they survive the combining-mark
 * strip below and leave a slug mixing ASCII with non-ASCII — Turkish "Başlık"
 * would fold to "baslık", since ş decomposes but dotless ı does not.
 */
const LATIN_FOLDING: Record<string, string> = {
    'ı': 'i', 'ø': 'o', 'đ': 'd', 'ð': 'd', 'ł': 'l',
    'æ': 'ae', 'œ': 'oe', 'ß': 'ss', 'þ': 'th',
};

export function generateSlug(text: string): string {
    const slug = text
        .normalize('NFKD')
        // Drop combining marks, so "ö" folds to "o" rather than being dropped.
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[ıøđðłæœßþ]/g, (c) => LATIN_FOLDING[c] ?? c)
        .replace(/[^\p{L}\p{N}\s-]/gu, '')
        .replace(/\s+/g, '-')
        .replace(/-+/g, '-')
        .replace(/^-|-$/g, '');
    return slug;
}

/**
 * Give every h2-h4 an id so the contents list can link to it.
 *
 * Ids are made unique within the document, and a heading whose text yields no
 * usable slug (an emoji-only heading, say) still gets a stable fallback —
 * an empty or repeated `id` is invalid markup and breaks every anchor that
 * shares it.
 */
export function addHeadingIds(content: string): string {
    const used = new Set<string>();
    let index = 0;

    return content.replace(HEADING_RE, (match, level, attrs, inner) => {
        index += 1;

        const existing = /\bid\s*=\s*"([^"]*)"/i.exec(attrs)?.[1];
        if (existing) {
            used.add(existing);
            return match;
        }

        let id = generateSlug(headingText(inner)) || `section-${index}`;
        if (used.has(id)) {
            let n = 2;
            while (used.has(`${id}-${n}`)) n += 1;
            id = `${id}-${n}`;
        }
        used.add(id);

        return `<h${level}${attrs} id="${id}">${inner}</h${level}>`;
    });
}

// Social share URLs
export interface ShareUrls {
    twitter: string;
    facebook: string;
    linkedin: string;
    whatsapp: string;
}

export function getShareUrls(url: string, title: string): ShareUrls {
    const encodedUrl = encodeURIComponent(url);
    const encodedTitle = encodeURIComponent(title);

    return {
        twitter: `https://twitter.com/intent/tweet?url=${encodedUrl}&text=${encodedTitle}`,
        facebook: `https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}`,
        linkedin: `https://www.linkedin.com/sharing/share-offsite/?url=${encodedUrl}`,
        whatsapp: `https://wa.me/?text=${encodedTitle}%20${encodedUrl}`,
    };
}

// Debounce function for search
export function debounce<T extends (...args: Parameters<T>) => ReturnType<T>>(
    func: T,
    wait: number
): (...args: Parameters<T>) => void {
    let timeout: ReturnType<typeof setTimeout>;
    return (...args: Parameters<T>) => {
        clearTimeout(timeout);
        timeout = setTimeout(() => func(...args), wait);
    };
}

// Check if URL is external
export function isExternalUrl(url: string): boolean {
    try {
        const urlObj = new URL(url);
        return urlObj.hostname !== window.location.hostname;
    } catch {
        return false;
    }
}

// Get WordPress media URL for next/image
export function getWPMediaUrl(url: string, width?: number): string {
    if (!url) return '';

    // If it's already a resize URL or external CDN, return as is
    if (url.includes('?w=') || url.includes('resize=')) {
        return url;
    }

    // For WordPress media, we can add resize parameters
    if (width && url.includes('/wp-content/uploads/')) {
        const separator = url.includes('?') ? '&' : '?';
        return `${url}${separator}w=${width}`;
    }

    return url;
}

// Calculate reading time
export function calculateReadingTime(content: string): number {
    const wordsPerMinute = 200;
    const text = content.replace(/<[^>]*>/g, ''); // Strip HTML
    const wordCount = text.split(/\s+/).length;
    return Math.ceil(wordCount / wordsPerMinute);
}
