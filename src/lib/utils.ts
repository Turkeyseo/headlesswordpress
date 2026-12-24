// Utility functions

// Format date for display
export function formatDate(dateString: string | null | undefined, locale = 'en'): string {
    // `new Date(null)` is not an invalid date -- it is the epoch, so a null date
    // would read "January 1, 1970" rather than being treated as unknown. Posts
    // reach this already normalised to a string, but comment dates do not, and a
    // comment with no date is an ordinary case.
    if (typeof dateString !== 'string' || !dateString.trim()) return '';

    const date = new Date(dateString);
    // WPGraphQL returns `date` as a nullable String, and a post can carry an
    // empty or unparseable one. `toLocaleDateString` renders that as the literal
    // text "Invalid Date", which was being shown to readers on the post page and
    // in every card on the homepage. An empty string is the honest answer: the
    // date is unknown, so nothing is claimed about it.
    if (Number.isNaN(date.getTime())) return '';
    return date.toLocaleDateString(locale, {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
    });
}

/** Elements whose contents are code, not prose, and so are dropped wholesale. */
const OPAQUE_ELEMENTS = new Set(['script', 'style', 'noscript', 'template']);

/**
 * Walk markup and return its text, dropping tags and the contents of script,
 * style and friends.
 *
 * This is a scanner rather than a regex on purpose. Tag filtering by regex is
 * the thing CodeQL's `js/bad-tag-filter` and `js/incomplete-multi-character-sanitization`
 * rules are about, and they are right: no `<[^>]*>` variant gets this correct.
 * Two concrete ways it loses, both of which this handles:
 *
 *  - `a <b c="<script>"> d` — a tag can carry `<` and `>` inside a quoted
 *    attribute, so the first `>` is not the end of the tag. The regex cut the
 *    tag short and left `"> d` in the output.
 *  - `<scr<script>x</script>ipt>` — removing one construct rejoins the text on
 *    either side of it, so a single pass can splice a live tag back together.
 *    Scanning left to right never revisits text it has already emitted.
 *  - `a < b` — prose. A `<` with no name after it is text, not a tag start,
 *    and a scan that assumed otherwise deleted everything up to the next `>`,
 *    or the entire remainder when there was none.
 *
 * An unclosed opaque element swallows the rest of the input, which is what a
 * browser does too: everything after an unterminated `<script>` is script.
 *
 * The result is PLAIN TEXT for a text node only. Callers must render it through
 * something that escapes — a JSX text child does — never
 * `dangerouslySetInnerHTML` and never raw interpolation into markup.
 */
function textFromMarkup(html: string): string {
    let out = '';
    let i = 0;

    while (i < html.length) {
        const lt = html.indexOf('<', i);
        if (lt === -1) {
            out += html.slice(i);
            break;
        }
        out += html.slice(i, lt);

        // A `<` only opens a tag when a name, a solidus or a markup
        // declaration follows it, which is what the HTML tokenizer does. Prose
        // containing `a < b` is text: treating every `<` as a tag start ate
        // from there to the next `>`, and with no `>` after it the whole
        // remainder of the document was dropped.
        const next = html[lt + 1];
        if (!next || !/[a-zA-Z!/?]/.test(next)) {
            out += '<';
            i = lt + 1;
            continue;
        }

        // Comments carry no text.
        if (html.startsWith('<!--', lt)) {
            const end = html.indexOf('-->', lt + 4);
            i = end === -1 ? html.length : end + 3;
            continue;
        }

        // Nor does a CDATA section, whose contents may contain `>`.
        if (html.startsWith('<![', lt)) {
            const end = html.indexOf(']]>', lt + 3);
            i = end === -1 ? html.length : end + 3;
            continue;
        }

        // Find the `>` that ends this tag, ignoring any inside a quoted value.
        let cursor = lt + 1;
        let quote = '';
        let tagEnd = -1;
        while (cursor < html.length) {
            const ch = html[cursor];
            if (quote) {
                if (ch === quote) quote = '';
            } else if (ch === '"' || ch === "'") {
                quote = ch;
            } else if (ch === '>') {
                tagEnd = cursor;
                break;
            }
            cursor += 1;
        }

        // An unterminated tag runs to the end of the input; it is not text.
        if (tagEnd === -1) break;

        const tag = html.slice(lt + 1, tagEnd);
        const isClosing = tag.startsWith('/');
        const name = (isClosing ? tag.slice(1) : tag).split(/[\s/]/, 1)[0].toLowerCase();
        i = tagEnd + 1;

        if (!isClosing && OPAQUE_ELEMENTS.has(name)) {
            // Skip the element's contents as well as its tags.
            const close = html.toLowerCase().indexOf(`</${name}`, i);
            if (close === -1) break;
            const closeEnd = html.indexOf('>', close);
            i = closeEnd === -1 ? html.length : closeEnd + 1;
            continue;
        }

        // A tag separates words: "<p>a</p><p>b</p>" must not read "ab".
        out += ' ';
    }

    return out;
}

/** Reduce HTML to plain text, for excerpts and card summaries. */
export function stripHtml(html: string): string {
    if (!html) return '';
    return textFromMarkup(html).replace(/\s+/g, ' ').trim();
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
 * Heading text for the contents list: tags out, the few entities WordPress
 * emits inside headings decoded.
 *
 * Tag removal goes through `textFromMarkup`, so the scanner handles the awkward
 * cases once for both helpers.
 *
 * The decode runs AFTER the strip, which matters: decoding first would turn
 * `a &lt; b &gt; c` into something shaped like a tag and eat the middle of the
 * sentence. The consequence is that the result can legitimately contain `<` and
 * `>` as text — a heading reading `5 &lt; 10` becomes `5 < 10`, which is what a
 * reader expects. That is safe because the result is PLAIN TEXT for a text
 * node, rendered through a JSX text child that escapes it; it must never reach
 * `dangerouslySetInnerHTML`, a meta tag, or raw interpolation into markup.
 */
const HEADING_ENTITIES: Record<string, string> = {
    '&nbsp;': ' ',
    '&amp;': '&',
    '&lt;': '<',
    '&gt;': '>',
    '&quot;': '"',
    '&#39;': "'",
    '&#039;': "'",
    '&#8217;': '\u2019',
};

function headingText(innerHtml: string): string {
    return textFromMarkup(innerHtml)
        .replace(/&(?:nbsp|amp|lt|gt|quot|#0?39|#8217);/g, (e) => HEADING_ENTITIES[e] ?? e)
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
    // stripHtml, not a tag regex: a regex counts the body of <script> and
    // <style> as prose, so a post carrying an embed or a tracking snippet
    // reports several times its real reading time.
    const text = stripHtml(content);
    // ''.split(/\s+/) is [''], so filtering is what keeps empty content at
    // zero minutes rather than one.
    const wordCount = text.split(/\s+/).filter(Boolean).length;
    if (wordCount === 0) return 0;
    return Math.ceil(wordCount / wordsPerMinute);
}
