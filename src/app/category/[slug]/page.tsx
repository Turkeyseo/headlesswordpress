import { Metadata } from 'next';
import { notFound, permanentRedirect } from 'next/navigation';
import Link from 'next/link';
import { FileText } from 'lucide-react';
import { getSiteConfig, getEnhancedSiteConfig } from '@/lib/config';
import { getCategories, getPosts } from '@/lib/wordpress';
import Header from '@/components/layout/Header';
import { getUiStrings } from '@/lib/ui-strings';
import Footer from '@/components/layout/Footer';
import PostGrid from '@/components/ui/PostGrid';
import JsonLd from '@/components/JsonLd';
import {
    buildCollectionPageSchema,
    buildBreadcrumbSchema,
    clampDescription,
    pageTitle,
} from '@/lib/seo';
import styles from './category.module.css';
import { toPublicConfig } from '@/lib/public-config';
import { nextArchiveHref, readAfterParam, isPaginated } from '@/lib/archive-pagination';
import { withFeed } from '@/lib/metadata-alternates';

interface PageProps {
    params: Promise<{ slug: string }>;
    /** Carries `?after=<cursor>` when the reader is past the first page. */
    searchParams?: Promise<Record<string, string | string[] | undefined>>;
}

// Generate metadata for SEO
export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
    const { slug } = await params;
    const config = getSiteConfig();

    if (!config.wordpressUrl) {
        return { title: 'Category' };
    }

    const categories = await getCategories(config.wordpressUrl);
    const category = categories.find(c => c.slug === slug);

    if (category) {
        const description = clampDescription(
            category.description || `Browse posts in ${category.name}`
        );
        return {
            // Bare title – the root layout appends the site name, unless the
            // category has none, in which case pageTitle avoids a dangling "| Site".
            title: pageTitle(category.name, config.siteName),
            description,
            alternates: withFeed(`/category/${category.slug}`),
            openGraph: {
                type: 'website',
                title: category.name,
                description,
                url: `/category/${category.slug}`,
            },
            twitter: { card: 'summary', title: category.name, description },
        };
    }

    return { title: 'Category Not Found', robots: { index: false, follow: false } };
}

export default async function CategoryPage({ params, searchParams }: PageProps) {
    const after = readAfterParam(await searchParams);
    const { slug } = await params;

    // This route is the archive at the built-in base. When the operator has
    // renamed the base, the catch-all serves the archive at the new one and this
    // path becomes a second URL for the same content -- measured with
    // categoryBase "konu": /konu/architecture and /category/architecture both
    // answered 200 and each declared ITSELF canonical, so they competed instead
    // of being consolidated, and only the first was in the sitemap.
    //
    // A permanent redirect keeps links published under the old base working and
    // leaves one URL for the content.
    const configuredBase = getSiteConfig().seo?.categoryBase;
    if (configuredBase && configuredBase !== 'category') {
        permanentRedirect(`/${configuredBase}/${slug}`);
    }
    const config = await getEnhancedSiteConfig();
    const strings = getUiStrings(config);

    if (!config.wordpressUrl) {
        return (
            <div className={styles.categoryPage}>
                <Header config={toPublicConfig(config)} />
                <main id="main-content" className={styles.pageContent}>
                    <div className={styles.notFound}>
                        <h1 className={styles.notFoundTitle}>Not Configured</h1>
                        <p className={styles.notFoundDesc}>Please complete the installation first.</p>
                        <Link href="/install" className="btn btn-primary">Start Installation</Link>
                    </div>
                </main>
                <Footer config={config} />
            </div>
        );
    }

    // Get categories and find current one
    const categories = await getCategories(config.wordpressUrl);
    const category = categories.find(c => c.slug === slug);

    // Unknown category: return a real 404 rather than a 200 with "not found"
    // body text, which Google reports as a soft 404.
    if (!category) {
        notFound();
    }

    // Fetch posts for this category
    const { posts, pageInfo } = await getPosts(config.wordpressUrl, {
        first: 12,
        after,
        categoryId: category.databaseId,
    });
    const archiveBase = `/category/${slug}`;
    const nextPageHref = nextArchiveHref(archiveBase, pageInfo);

    return (
        <div className={styles.categoryPage}>
            <JsonLd
                schema={[
                    buildCollectionPageSchema(category, posts, config),
                    buildBreadcrumbSchema([
                        { name: 'Home', path: '/' },
                        { name: category.name, path: `/category/${category.slug}` },
                    ]),
                ]}
            />
            <Header config={toPublicConfig(config)} />

            <main id="main-content" className={styles.pageContent}>
                <header className={styles.categoryHeader}>
                    <span className={styles.categoryBadge}>Category</span>
                    <h1 className={styles.categoryTitle}>{category.name}</h1>
                    {category.description && (
                        <div
                            className={styles.categoryDescription}
                            dangerouslySetInnerHTML={{ __html: category.description }}
                        />
                    )}
                    <div className={styles.categoryMeta}>
                        <span className={styles.postCount}>
                            <FileText size={16} />
                            {category.count || 0} posts
                        </span>
                    </div>
                </header>

                {posts.length > 0 ? (
                    <PostGrid posts={posts} layout="grid" readingTimeLabel={strings.readingTime} readStoryLabel={strings.readStory} />
                ) : (
                    <div className={styles.notFound}>
                        {/* `strings` is already in scope and used for the load-more
                            label a few lines up; this empty state was English in the
                            markup regardless of the site's language. */}
                        <h2 className={styles.notFoundTitle}>{strings.noPostsFound}</h2>
                        <p className={styles.notFoundDesc}>{strings.noPostsInCategory}</p>
                    </div>
                )}

                {/* Plain links rather than a button: a crawler follows a link and
                    cannot press one. WPGraphQL paginates by cursor, so the URL
                    carries the cursor and not a page number. */}
                {(nextPageHref || isPaginated(after)) && (
                    <nav className={styles.archiveNav} aria-label="Category pages">
                        {isPaginated(after) && (
                            <Link href={archiveBase} className={styles.archiveNavLink} rel="start">
                                {strings.archiveStart}
                            </Link>
                        )}
                        {nextPageHref && (
                            <Link href={nextPageHref} className={styles.archiveNavLink} rel="next">
                                {strings.nextPage}
                            </Link>
                        )}
                    </nav>
                )}
            </main>

            <Footer config={config} />
        </div>
    );
}
