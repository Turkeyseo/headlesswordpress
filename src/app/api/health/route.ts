import { NextResponse } from 'next/server';
import { getSiteConfig } from '@/lib/config';
import { testConnection } from '@/lib/wordpress';
import { isManagerAuthenticated } from '@/lib/auth';

export const dynamic = 'force-dynamic';

/**
 * Health check.
 *
 * Public callers (uptime monitors, load balancers) get a liveness answer only.
 * The upstream WordPress endpoint, install state and theme settings are
 * operational detail that helps an attacker fingerprint the deployment, so the
 * detailed payload requires an authenticated manager session.
 */
export async function GET() {
    const authenticated = await isManagerAuthenticated();

    if (!authenticated) {
        return NextResponse.json(
            { status: 'ok', timestamp: Date.now() },
            { headers: { 'Cache-Control': 'no-store' } }
        );
    }

    const config = getSiteConfig();

    let wpStatus = 'not_configured';
    let wpMessage = 'WordPress URL not configured';

    if (config.wordpressUrl) {
        try {
            const result = await testConnection(config.wordpressUrl);
            wpStatus = result.success ? 'connected' : 'error';
            wpMessage = result.message;
        } catch (error) {
            wpStatus = 'error';
            wpMessage = error instanceof Error ? error.message : 'Connection failed';
        }
    }

    return NextResponse.json(
        {
            status: 'ok',
            timestamp: Date.now(),
            installed: config.installed,
            wordpress: {
                status: wpStatus,
                message: wpMessage,
                url: config.wordpressUrl || null,
            },
            config: {
                homeTemplate: config.homeTemplate,
                language: config.language,
            },
        },
        { headers: { 'Cache-Control': 'no-store' } }
    );
}
