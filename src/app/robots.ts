import { MetadataRoute } from 'next';
import { getSiteUrl } from '@/lib/seo';

// Resolve the origin per request rather than baking it in at build time.
// As a statically prerendered route this captured whatever
// NEXT_PUBLIC_SITE_URL was during the build — so a container that supplies
// it only at runtime served a robots.txt pointing at localhost, along with a
// sitemap URL crawlers could not reach.
export const dynamic = 'force-dynamic';

export default function robots(): MetadataRoute.Robots {
    const baseUrl = getSiteUrl();

    return {
        rules: [
            {
                userAgent: '*',
                allow: '/',
                disallow: [
                    '/manager',   // admin dashboard
                    '/install',   // setup wizard
                    '/api/',      // JSON endpoints
                    '/search',    // internal search results – Google asks for these to be excluded
                ],
            },
        ],
        sitemap: `${baseUrl}/sitemap.xml`,
        host: baseUrl,
    };
}
