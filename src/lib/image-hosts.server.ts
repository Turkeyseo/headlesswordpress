/**
 * Server-only half of the image-host list: reads the environment and the
 * runtime config from disk. Kept apart from `image-hosts.ts` because that one
 * is imported by client components, which cannot bundle `fs`.
 */

import fs from 'fs';
import path from 'path';
import { buildOptimizableImageHosts } from './image-hosts';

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

/** Every host pattern the optimizer accepts, for this deployment. */
export function getOptimizableImageHosts(): string[] {
    return buildOptimizableImageHosts(getWordPressImageHost());
}
