/**
 * What a menu item is allowed to link to.
 *
 * The manager's menu editor stored whatever was typed and the header rendered it
 * as an ordinary link. Two measurements on a running build, with a menu holding
 * `javascript:window.__MENU=true` and `data:text/html,<script>...</script>`:
 *
 *   javascript:  React rewrote the href to a throwing stub; nothing ran
 *   data:        the browser refused -- "Not allowed to navigate top frame to
 *                data URL" -- the page did not change and nothing ran
 *
 * So neither is a way in; React and the browser both hold. What they leave is a
 * link in the site's navigation that looks normal and does nothing at all, with
 * the editor having accepted it without a word. This module is about that: an
 * operator who pastes a URL that cannot work should be told when they save it,
 * not discover it from a visitor.
 *
 * The policy deliberately matches `isSafeCommentHref`, so the answer to "what may
 * a link point at" does not depend on which screen produced the link.
 */

/** Schemes a navigation link may use. Anything else is refused. */
const ALLOWED_SCHEMES = ['http:', 'https:', 'mailto:', 'tel:'];

/**
 * Is this a URL a menu item may point at?
 *
 * Relative paths, anchors and query-only links are fine -- they stay on the
 * site. An absolute URL has to carry one of the schemes above.
 */
export function isSafeMenuUrl(url: unknown): boolean {
    if (typeof url !== 'string') return false;

    // Control characters are stripped before the scheme is read, because a
    // browser ignores them there: `java\tscript:alert(1)` navigates to
    // `javascript:alert(1)`, so testing the raw string would pass it through.
    const cleaned = url.replace(/[\u0000-\u001F\u007F]/g, '').trim();
    if (cleaned === '') return false;

    // Same-site links: a path, an anchor, a query, or a protocol-relative URL
    // (which inherits http/https and is therefore as safe as the page it is on).
    if (cleaned.startsWith('/') || cleaned.startsWith('#') || cleaned.startsWith('?')) return true;
    if (cleaned.startsWith('./') || cleaned.startsWith('../')) return true;

    // A bare word with no scheme at all ("about", "contact/us") is a relative
    // path as far as a browser is concerned, so it is allowed too. The test is
    // whether a scheme is present, not whether a slash is.
    if (!/^[a-z][a-z0-9+.-]*:/i.test(cleaned)) return true;

    const scheme = cleaned.slice(0, cleaned.indexOf(':') + 1).toLowerCase();
    return ALLOWED_SCHEMES.includes(scheme);
}

/** One offending item, named so the operator can find it in the editor. */
export interface UnsafeMenuUrl {
    label: string;
    url: string;
}

/**
 * Every menu item, at any depth, whose URL cannot work as a link.
 *
 * Children are walked because the editor supports nested items, and an unusable
 * URL two levels down is no better than one at the top.
 */
export function findUnsafeMenuUrls(menus: unknown): UnsafeMenuUrl[] {
    const found: UnsafeMenuUrl[] = [];

    const walk = (items: unknown): void => {
        if (!Array.isArray(items)) return;
        for (const item of items) {
            if (!item || typeof item !== 'object') continue;
            const entry = item as { label?: unknown; url?: unknown; children?: unknown };
            // An item with no URL at all is a heading, not a broken link.
            if (entry.url !== undefined && entry.url !== '' && !isSafeMenuUrl(entry.url)) {
                found.push({
                    label: typeof entry.label === 'string' && entry.label !== '' ? entry.label : '(untitled)',
                    url: typeof entry.url === 'string' ? entry.url : String(entry.url),
                });
            }
            walk(entry.children);
        }
    };

    if (menus && typeof menus === 'object') {
        for (const value of Object.values(menus as Record<string, unknown>)) walk(value);
    }
    return found;
}
