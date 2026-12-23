/**
 * Server-only half of the image-host list: reads the environment and the
 * runtime config from disk. Kept apart from `image-hosts.ts` because that one
 * is imported by client components, which cannot bundle `fs`.
 */

import fs from 'fs';
import path from 'path';
import { buildOptimizableImageHosts } from './image-hosts.ts';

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

/**
 * Every host pattern the optimizer accepts, for this deployment.
 *
 * Computed once, when this module loads, and deliberately NOT re-read per
 * request. `next start` evaluates `next.config.ts` at startup and the optimizer
 * holds that list for the life of the process, so a value re-read per request
 * would be FRESHER than the one the optimizer enforces -- and the two disagree
 * exactly when it matters.
 *
 * Measured: with a server running against host A, changing the WordPress URL to
 * host B in the manager made the layout publish B, so `SafeImage` judged B
 * optimizable and rendered `next/image`, and every one of those requests came
 * back 400 "url parameter is not allowed" because the optimizer still only knew
 * A. Every featured image and avatar on the site broke until someone restarted
 * the server, and the error names the `url` parameter, which sends you looking
 * at `remotePatterns` instead of at the restart you actually need.
 *
 * Frozen here, the render-time answer mirrors what the optimizer will really
 * accept: after the host changes, `SafeImage` sees the old list, judges the new
 * host unoptimizable and emits a plain <img>, which still displays. The next
 * restart picks up the new host and optimization resumes.
 *
 * `next dev` restarts on a config change, so nothing goes stale there.
 */
let cachedHosts: string[] | null = null;

export function getOptimizableImageHosts(): string[] {
    if (cachedHosts === null) {
        cachedHosts = buildOptimizableImageHosts(getWordPressImageHost());
    }
    return cachedHosts;
}

/** Test seam: drops the frozen list so a test can set a different host. */
export function resetOptimizableImageHostsCache(): void {
    cachedHosts = null;
}
