/**
 * XML text helpers for the RSS feed.
 *
 * These lived inside the route. A Next route module may only export its
 * handlers and a few known config values, so nothing in it could be tested
 * directly; the feed is a surface search engines and readers consume, so it is
 * worth asserting rather than assuming.
 */

/**
 * Characters XML 1.0 does not permit in a document AT ALL -- not escaped, not
 * inside CDATA. Tab, newline and carriage return are the three control
 * characters it does allow.
 *
 * Content pasted from a word processor or migrated out of an old database
 * carries these, and one of them anywhere in the feed makes the whole document
 * not well-formed, so a reader rejects every item rather than the one post.
 * Verified against a real XML parser: a single U+0000, U+0008 or U+001F in a
 * description fails with "not well-formed (invalid token)".
 *
 * Lone surrogates are excluded for the same reason.
 */
const XML_FORBIDDEN =
    /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g;

/** Drop what XML cannot carry, whatever escaping is applied afterwards. */
export function xmlSafe(value: string | undefined | null): string {
    if (!value) return '';
    return value.replace(XML_FORBIDDEN, '');
}

/**
 * Escape the five XML predefined entities.
 *
 * The feed's previous version interpolated category names, author names and the
 * site title straight into the document, so a single `&` or `<` in any of them
 * produced malformed XML and readers rejected the entire feed.
 */
export function xmlEscape(value: string | undefined | null): string {
    return xmlSafe(value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&apos;');
}

/**
 * Wrap text in CDATA, neutralising any embedded terminator.
 * `]]>` inside the payload would otherwise close the section early.
 */
export function cdata(value: string | undefined | null): string {
    const safe = xmlSafe(value).replace(/]]>/g, ']]]]><![CDATA[>');
    return `<![CDATA[${safe}]]>`;
}

/** RFC-822 date, as required by RSS 2.0. Falls back to now when unparseable. */
export function rfc822(value: string | undefined): string {
    const parsed = value ? new Date(value) : new Date();
    return (Number.isNaN(parsed.getTime()) ? new Date() : parsed).toUTCString();
}
