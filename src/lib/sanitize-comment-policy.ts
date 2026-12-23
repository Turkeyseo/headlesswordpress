/**
 * What a comment is allowed to contain. Kept apart from the component that
 * applies it so it can be tested: a .tsx cannot be imported by `node --test`,
 * which strips types but cannot transform JSX.
 *
 * See sanitize-comment.tsx for why comments are sanitised at all.
 */

/** Formatting a commenter can reasonably use. Every other tag is unwrapped. */
export const ALLOWED_TAGS: ReadonlySet<string> = new Set([
    'p', 'br', 'a', 'em', 'strong', 'b', 'i', 'u', 's', 'del', 'ins',
    'code', 'pre', 'blockquote', 'q', 'cite', 'abbr',
    'ul', 'ol', 'li', 'span', 'small', 'sub', 'sup',
]);

/** Dropped with their children: their text is not content. */
export const DROP_ENTIRELY: ReadonlySet<string> = new Set([
    'script', 'style', 'iframe', 'object', 'embed', 'noscript', 'template', 'svg', 'math',
]);

/** The only attributes kept, per tag. Everything else -- `on*` and `style` included -- goes. */
export const ALLOWED_ATTRS: Readonly<Record<string, ReadonlySet<string>>> = {
    a: new Set(['href', 'title']),
    abbr: new Set(['title']),
    q: new Set(['cite']),
    blockquote: new Set(['cite']),
};

/** `javascript:` and `data:` are the schemes that execute; anything unknown goes too. */
const SAFE_SCHEMES = new Set(['http:', 'https:', 'mailto:']);

export function isSafeCommentHref(href: string): boolean {
    const value = href.trim();
    if (!value) return false;
    // A relative URL cannot carry a scheme, so it cannot execute. Note that this
    // runs on the already-parsed attribute value, so "java&#115;cript:" has
    // become "javascript:" by now and is rejected as the scheme it is.
    if (value.startsWith('/') || value.startsWith('#')) return true;
    try {
        return SAFE_SCHEMES.has(new URL(value, 'https://placeholder.invalid').protocol);
    } catch {
        return false;
    }
}

/**
 * The attributes to render for one tag, given what the parser found.
 * A link also gets `rel`/`target`, because visitor content must not pass
 * authority on or hand the destination a referrer.
 */
export function filterAttributes(
    tagName: string,
    attribs: Readonly<Record<string, string | undefined>>,
): Record<string, string> {
    const name = tagName.toLowerCase();
    const allowed = ALLOWED_ATTRS[name];
    if (!allowed) return {};

    const props: Record<string, string> = {};
    for (const [rawKey, value] of Object.entries(attribs ?? {})) {
        const key = rawKey.toLowerCase();
        if (!allowed.has(key) || typeof value !== 'string') continue;
        if ((key === 'href' || key === 'cite') && !isSafeCommentHref(value)) continue;
        props[key] = value;
    }

    if (name === 'a' && props.href) {
        props.rel = 'nofollow ugc noopener noreferrer';
        props.target = '_blank';
    }
    return props;
}
