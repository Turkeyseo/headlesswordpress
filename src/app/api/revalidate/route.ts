import { NextResponse } from 'next/server';
import { timingSafeEqual } from 'crypto';
import { revalidateSitePaths } from '@/lib/revalidate';

export const dynamic = 'force-dynamic';

/** Constant-time string comparison that tolerates differing lengths. */
function secretMatches(provided: string, expected: string): boolean {
    const a = Buffer.from(provided);
    const b = Buffer.from(expected);
    if (a.length !== b.length) return false;
    return timingSafeEqual(a, b);
}

/**
 * Only allow revalidating paths this app actually serves. An unconstrained
 * value lets a caller probe or churn arbitrary route keys.
 */
function isAllowedPath(path: string): boolean {
    if (!path.startsWith('/')) return false;
    if (path.includes('..')) return false;
    if (path.startsWith('/api/')) return false;
    if (path.startsWith('/manager') || path.startsWith('/install')) return false;
    return path.length <= 512;
}

/**
 * Revalidation webhook for WordPress.
 *
 * Requires `REVALIDATION_SECRET`. Purging the cache is an unauthenticated
 * origin-load amplifier when left open — a single request can force a full
 * re-render of every page — so this endpoint fails closed when no secret is
 * configured rather than silently accepting anyone.
 */
export async function POST(request: Request) {
    const expectedSecret = process.env.REVALIDATION_SECRET;

    if (!expectedSecret) {
        return NextResponse.json(
            {
                error: 'Revalidation is disabled',
                detail:
                    'Set the REVALIDATION_SECRET environment variable to enable this endpoint.',
            },
            { status: 503 }
        );
    }

    let body: { secret?: unknown; path?: unknown };
    try {
        body = await request.json();
    } catch {
        return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
    }

    // Accept the secret from a header too, so it stays out of request bodies
    // and proxy logs that capture payloads.
    const headerSecret = request.headers.get('x-revalidate-secret');
    const provided = headerSecret ?? (typeof body.secret === 'string' ? body.secret : '');

    if (!provided || !secretMatches(provided, expectedSecret)) {
        return NextResponse.json({ error: 'Invalid secret' }, { status: 401 });
    }

    const path = typeof body.path === 'string' ? body.path : undefined;
    if (path && !isAllowedPath(path)) {
        return NextResponse.json({ error: 'Invalid path' }, { status: 400 });
    }

    try {
        // Call the shared helper rather than the server action: the action
        // requires a manager session, which a WordPress webhook never has.
        const result = revalidateSitePaths(path);
        if (!result.success) {
            return NextResponse.json({ error: result.message }, { status: 500 });
        }

        return NextResponse.json({
            revalidated: true,
            now: Date.now(),
            message: `Revalidated ${path || 'all paths'}`,
        });
    } catch (error) {
        // The caller holds the shared secret, so this is not the disclosure
        // risk that /api/search was, but the message here comes from Next's
        // cache internals and tells a webhook nothing it can act on. Log it,
        // answer generically.
        console.error('Revalidation failed:', error);
        return NextResponse.json({ error: 'Revalidation failed' }, { status: 500 });
    }
}

/** Liveness probe: reports whether the endpoint is usable, without the secret. */
export async function GET() {
    return NextResponse.json({
        status: 'ok',
        enabled: !!process.env.REVALIDATION_SECRET,
        message: process.env.REVALIDATION_SECRET
            ? 'Revalidation endpoint is active'
            : 'Revalidation endpoint is disabled (REVALIDATION_SECRET not set)',
    });
}
