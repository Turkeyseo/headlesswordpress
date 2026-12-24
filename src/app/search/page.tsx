import type { Metadata } from 'next';
import Link from 'next/link';
import { Search as SearchIcon } from 'lucide-react';
import { getEnhancedSiteConfig } from '@/lib/config';
import { searchPosts, type WPPost } from '@/lib/wordpress';
import Header from '@/components/layout/Header';
import { getUiStrings } from '@/lib/ui-strings';
import Footer from '@/components/layout/Footer';
import PostGrid from '@/components/ui/PostGrid';
import styles from './search.module.css';
import { toPublicConfig } from '@/lib/public-config';

interface PageProps {
    searchParams: Promise<{ q?: string }>;
}

// Search result pages must stay out of the index (Google explicitly asks for
// this), but the route itself has to work: it is the target of the
// `SearchAction` in the site's structured data.
export const metadata: Metadata = {
    title: 'Search',
    robots: { index: false, follow: true },
};

export const dynamic = 'force-dynamic';

const MAX_RESULTS = 20;

export default async function SearchPage({ searchParams }: PageProps) {
    const { q } = await searchParams;
    const query = (q || '').trim().slice(0, 120);
    const config = await getEnhancedSiteConfig();
    const strings = getUiStrings(config);

    let posts: WPPost[] = [];
    let failed = false;
    if (query && config.wordpressUrl) {
        try {
            posts = await searchPosts(config.wordpressUrl, query, MAX_RESULTS);
        } catch {
            failed = true;
        }
    }

    return (
        <div className={styles.searchPage}>
            <Header config={toPublicConfig(config)} />

            <main className={styles.pageContent}>
                <header className={styles.header}>
                    <h1 className={styles.title}>
                        {query ? `Search results for “${query}”` : 'Search'}
                    </h1>
                    {query && !failed && (
                        <p className={styles.meta}>
                            {posts.length === 0
                                ? 'No matching posts found.'
                                : `${posts.length} result${posts.length === 1 ? '' : 's'}`}
                        </p>
                    )}
                </header>

                <form action="/search" method="get" className={styles.form} role="search">
                    <label htmlFor="search-query" className={styles.srOnly}>
                        {strings.search}
                    </label>
                    <input
                        id="search-query"
                        type="search"
                        name="q"
                        defaultValue={query}
                        placeholder={strings.searchPlaceholder}
                        className={styles.input}
                        autoComplete="off"
                    />
                    <button type="submit" className={styles.submit}>
                        <SearchIcon size={18} aria-hidden="true" />
                        <span>Search</span>
                    </button>
                </form>

                {failed && (
                    <p className={styles.empty}>
                        Search is temporarily unavailable. Please try again shortly.
                    </p>
                )}

                {!failed && query && posts.length > 0 && (
                    <PostGrid posts={posts} layout="grid" loadMoreText={strings.loadMore} readingTimeLabel={strings.readingTime} readStoryLabel={strings.readStory} />
                )}

                {!failed && query && posts.length === 0 && (
                    <p className={styles.empty}>
                        Nothing matched that search. Try a different keyword, or{' '}
                        <Link href="/">browse the homepage</Link>.
                    </p>
                )}
            </main>

            <Footer config={config} />
        </div>
    );
}
