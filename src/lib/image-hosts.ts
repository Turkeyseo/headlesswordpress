/**
 * The image hosts `next/image` is allowed to optimize.
 *
 * This is the single source of truth for two consumers that must agree:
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
 * Must stay dependency-free (node built-ins and env only): `next.config.ts` is
 * evaluated by Node before the app is built.
 */

import fs from 'fs';
import path from 'path';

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
 * The attached WordPress host, from the environment or, failing that, the
 * runtime config the install wizard writes.
 */
export function getWordPressImageHost(): string | null {
    let url = process.env.WORDPRESS_URL || process.env.NEXT_PUBLIC_WORDPRESS_URL;

    if (!url) {
        try {
            const cfgPath = path.join(process.cwd(), 'site-config.json');
            if (fs.existsSync(cfgPath)) {
                url = JSON.parse(fs.readFileSync(cfgPath, 'utf-8')).wordpressUrl;
            }
        } catch {
            // Unreadable or malformed config: treat the host as unknown.
        }
    }

    if (!url) return null;
    try {
        return new URL(url).hostname || null;
    } catch {
        return null;
    }
}

/** Every host pattern the optimizer accepts, wildcards included. */
export function getOptimizableImageHosts(): string[] {
    const hosts = new Set<string>(STATIC_IMAGE_HOSTS);

    const wpHost = getWordPressImageHost();
    if (wpHost) {
        hosts.add(wpHost);
        // CDN / media subdomains of the same domain, e.g. media.example.com for
        // a site at example.com.
        if (!isIpLiteral(wpHost)) hosts.add(`**.${rootDomain(wpHost)}`);
    }

    (process.env.NEXT_PUBLIC_IMAGE_HOSTS || '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .forEach((h) => hosts.add(h));

    return [...hosts];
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
export function isOptimizableImageHost(host: string, hosts = getOptimizableImageHosts()): boolean {
    return hosts.some((pattern) => hostMatchesPattern(host, pattern));
}
