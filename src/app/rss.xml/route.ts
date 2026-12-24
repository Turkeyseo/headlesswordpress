import { xmlEscape, cdata, rfc822 } from '@/lib/xml';
import { getSiteConfig } from '@/lib/config';
import { getPosts } from '@/lib/wordpress';
import { getSiteUrl, clampDescription } from '@/lib/seo';

export const revalidate = 3600;

export async function GET() {
    const config = getSiteConfig();

    if (!config.wordpressUrl) {
        return new Response('Site not configured', { status: 503 });
    }

    const baseUrl = getSiteUrl();

    let posts: Awaited<ReturnType<typeof getPosts>>['posts'] = [];
    try {
        ({ posts } = await getPosts(config.wordpressUrl, { first: 20 }));
    } catch (error) {
        console.error('RSS: failed to load posts:', error);
        return new Response('Feed temporarily unavailable', { status: 503 });
    }

    const rssItems = posts
        .map((post) => {
            const link = `${baseUrl}/${encodeURIComponent(post.slug)}`;
            const category = post.categories?.nodes?.[0]?.name;
            const author = post.author?.node?.name;

            return `
    <item>
      <title>${cdata(post.title)}</title>
      <link>${xmlEscape(link)}</link>
      <guid isPermaLink="true">${xmlEscape(link)}</guid>
      <pubDate>${rfc822(post.date)}</pubDate>
      <description>${cdata(clampDescription(post.excerpt, 300))}</description>
${category ? `      <category>${xmlEscape(category)}</category>\n` : ''}${author ? `      <dc:creator>${cdata(author)}</dc:creator>\n` : ''}    </item>`;
        })
        .join('');

    const description =
        config.seo?.homepageDescription || `${config.siteName} — powered by WordPress and Next.js`;

    const rss = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:dc="http://purl.org/dc/elements/1.1/">
  <channel>
    <title>${cdata(config.siteName)}</title>
    <link>${xmlEscape(baseUrl)}</link>
    <description>${cdata(description)}</description>
    <language>${xmlEscape(config.language || 'en')}</language>
    <lastBuildDate>${new Date().toUTCString()}</lastBuildDate>
    <atom:link href="${xmlEscape(`${baseUrl}/rss.xml`)}" rel="self" type="application/rss+xml"/>${rssItems}
  </channel>
</rss>`;

    return new Response(rss, {
        headers: {
            'Content-Type': 'application/rss+xml; charset=utf-8',
            'Cache-Control': 'public, max-age=3600, s-maxage=3600',
        },
    });
}
