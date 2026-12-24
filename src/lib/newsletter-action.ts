/**
 * Where a newsletter section should post the address it collects.
 *
 * The section rendered a form that called preventDefault() and did nothing else:
 * there was no endpoint in its config and no handler anywhere in the app, so a
 * visitor typed their address, pressed the button and nothing happened -- no
 * request, no message, nothing kept. A form that collects an email and silently
 * discards it is worse than no form, so the section now renders one only when
 * the operator has given it somewhere to go.
 *
 * An absolute http(s) URL covers a provider's own endpoint, which is how
 * Mailchimp, Buttondown and the rest publish their embed forms. A path is
 * allowed so an operator can post to a route on their own site. Everything else
 * -- javascript:, data:, a protocol-relative //host that would silently leave the
 * site, anything that is not a string -- is refused, because this value becomes
 * the destination of a form carrying someone's address.
 */
export function readNewsletterAction(value: unknown): string | null {
    if (typeof value !== 'string') return null;
    const trimmed = value.trim();
    if (!trimmed) return null;
    // A leading // is a URL, not a path: it would post to another host entirely.
    if (trimmed.startsWith('//')) return null;
    if (trimmed.startsWith('/')) return trimmed;
    let parsed: URL;
    try {
        parsed = new URL(trimmed);
    } catch {
        return null;
    }
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? trimmed : null;
}
