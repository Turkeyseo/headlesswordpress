/**
 * The image hosts `next/image` is allowed to optimize.
 *
 * The pure half; `image-hosts.server.ts` adds the parts that read disk.
 *
 * This is the single source of truth for the consumers that must agree:
 *
 *  - `next.config.ts`, which turns the list into `images.remotePatterns` at
 *    BUILD time;
 *  - the content renderer, which asks at RENDER time whether a given `src` will
 *    be accepted, because `next/image` THROWS on a host it does not know rather
 *    than degrading, and the throw happens during render — so a single image
 *    from an unlisted host returns HTTP 500 for the whole page instead of a
 *    broken thumbnail. Content pasted from another domain, an old site or a
 *    third-party CDN is ordinary editorial behaviour, so this has to be handled
 *    rather than guarded against.
 *
 * Keeping both on one list is what makes the render-time check trustworthy; if
 * they drift, the renderer either throws or needlessly skips optimization.
 *
 * Must stay dependency-free: `next.config.ts` evaluates this before the app is
 * built, and client components bundle it.
 */

/** Hosts that are always allowed, independent of which WordPress is attached. */
const STATIC_IMAGE_HOSTS = [
    'secure.gravatar.com',
    '**.gravatar.com',
    'images.unsplash.com', // used by the bundled default homepage sections

    // Jetpack's image CDN (Photon). WordPress rewrites attachment URLs to these
    // hosts whenever Site Accelerator is on, which is very common.
    'i0.wp.com',
    'i1.wp.com',
    'i2.wp.com',
    'i3.wp.com',
    '**.files.wordpress.com',
] as const;

export function isIpLiteral(host: string): boolean {
    return /^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.includes(':');
}

export function rootDomain(host: string): string {
    const parts = host.split('.');
    return parts.length > 2 ? parts.slice(-2).join('.') : host;
}

/**
 * Every host pattern the optimizer accepts, given the attached WordPress host.
 *
 * Pure so that client components can call it too — they get the host from the
 * runtime config they already receive, which is the same value the server reads.
 */
export function buildOptimizableImageHosts(wpHost: string | null | undefined): string[] {
    const hosts = new Set<string>(STATIC_IMAGE_HOSTS);

    if (wpHost) {
        hosts.add(wpHost);
        // CDN / media subdomains of the same domain, e.g. media.example.com for
        // a site at example.com.
        if (!isIpLiteral(wpHost)) hosts.add(`**.${rootDomain(wpHost)}`);
    }

    (process.env.NEXT_PUBLIC_IMAGE_HOSTS || '')
        .split(',')
        .map((x) => x.trim())
        .filter(Boolean)
        .forEach((h) => hosts.add(h));

    return [...hosts];
}

/** Host part of a URL, or null if it is not an absolute URL. */
export function hostOf(src: string): string | null {
    try {
        return new URL(src).hostname || null;
    } catch {
        return null;
    }
}

/** Matches a hostname against one pattern, supporting a leading `**.`. */
export function hostMatchesPattern(host: string, pattern: string): boolean {
    if (!pattern.startsWith('**.')) return host === pattern;
    const suffix = pattern.slice(2); // keeps the leading dot
    // `**.example.com` covers any subdomain, and Next also matches the bare
    // domain, so accept both rather than optimistically assuming otherwise.
    return host.endsWith(suffix) || host === suffix.slice(1);
}

/** Whether `next/image` will accept this hostname. */
export function isOptimizableImageHost(host: string, hosts: string[]): boolean {
    return hosts.some((pattern) => hostMatchesPattern(host, pattern));
}
