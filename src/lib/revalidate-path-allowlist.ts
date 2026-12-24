/**
 * Whether the revalidation webhook may purge this path.
 *
 * A caller who holds the secret should still not be able to name arbitrary
 * route keys: the endpoint purges cache entries, so an unconstrained value lets
 * someone probe which keys exist or churn the ones that matter. The manager and
 * the installer are excluded because nothing there is cached for the public, and
 * the API routes because purging them does nothing useful.
 *
 * Extracted from the route so it can be tested. Verified against the running
 * endpoint before extraction: a real post path answers 200, `/../../etc/passwd`
 * answers 400.
 */
export function isAllowedRevalidatePath(path: string): boolean {
    if (!path.startsWith('/')) return false;
    if (path.includes('..')) return false;
    if (path.startsWith('/api/')) return false;
    // Exactly these routes and anything under them, not every path that merely
    // starts with the same letters: a prefix test refuses `/installing-wordpress`
    // and `/manager-notlari`, which are ordinary post slugs on a site whose
    // subject is running WordPress.
    for (const route of ['/manager', '/install']) {
        if (path === route || path.startsWith(`${route}/`)) return false;
    }
    return path.length <= 512;
}
