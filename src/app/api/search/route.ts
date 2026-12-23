import { NextRequest, NextResponse } from 'next/server';
import { getSiteConfig } from '@/lib/config';
import { searchPosts, describeWordPressError } from '@/lib/wordpress';
import { parseSearchLimit, MAX_SEARCH_QUERY_LENGTH } from '@/lib/search-limits';

// Search API endpoint
export async function GET(request: NextRequest) {
    const searchParams = request.nextUrl.searchParams;
    const query = searchParams.get('q');
    const limit = parseSearchLimit(searchParams.get('limit'));

    if (!query) {
        return NextResponse.json({ error: 'Query parameter "q" is required' }, { status: 400 });
    }

    if (query.length > MAX_SEARCH_QUERY_LENGTH) {
        return NextResponse.json(
            { error: `Query must be at most ${MAX_SEARCH_QUERY_LENGTH} characters` },
            { status: 400 }
        );
    }

    const config = getSiteConfig();

    if (!config.wordpressUrl) {
        return NextResponse.json({ error: 'WordPress not configured' }, { status: 500 });
    }

    try {
        const posts = await searchPosts(config.wordpressUrl, query, limit);

        // Return simplified results for client
        const results = posts.map(post => ({
            id: post.id,
            title: post.title,
            slug: post.slug,
            excerpt: post.excerpt,
            date: post.date,
            featuredImage: post.featuredImage?.node?.sourceUrl || null,
            category: post.categories?.nodes?.[0]?.name || null,
        }));

        return NextResponse.json({
            query,
            count: results.length,
            results,
        });
    } catch (error) {
        // This endpoint is public and unauthenticated -- it powers the header's
        // search box -- so the upstream error must not be echoed back to the
        // caller. `graphql-request` puts the whole exchange in its message, and
        // the measured response to a broken WordPress contained the upstream
        // status, WordPress's own HTML body and the ENTIRE GraphQL query, which
        // hands any caller the shape of the backend schema; a PHP fatal error
        // there would have added absolute filesystem paths.
        //
        // The operator gets the detail in the server log, the caller gets
        // nothing but the fact that search is down. 503 rather than 500: the
        // dependency failed, not this endpoint, and the one consumer only
        // checks `response.ok`.
        console.error(
            'Search API: upstream failure -',
            describeWordPressError(error, config.wordpressUrl),
        );
        return NextResponse.json(
            { error: 'Search is temporarily unavailable' },
            { status: 503 }
        );
    }
}
