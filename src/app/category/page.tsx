import { Metadata } from 'next';
import Link from 'next/link';
import { FileText, FolderTree } from 'lucide-react';
import { getSiteConfig, getEnhancedSiteConfig } from '@/lib/config';
import { getCategories } from '@/lib/wordpress';
import Header from '@/components/layout/Header';
import Footer from '@/components/layout/Footer';
import JsonLd from '@/components/JsonLd';
import { buildBreadcrumbSchema, clampDescription, pageTitle } from '@/lib/seo';
import styles from './[slug]/category.module.css';
import { toPublicConfig } from '@/lib/public-config';
import { withFeed } from '@/lib/metadata-alternates';

/**
 * The category index.
 *
 * `not-found.tsx` has always offered a "Browse Categories" button pointing at
 * /category, and /category had no route: the 404 page's own escape hatch led to
 * another 404. The stylesheet for the single-category route already carried
 * `.categoriesGrid`, `.categoryCard`, `.categoryCardName` and
 * `.categoryCardCount`, none of which any component used -- the page was
 * designed and never built. This is that page, and it reuses those classes.
 *
 * Links honour `seo.categoryBase`, because a site that sets one serves its
 * archives from there and `/category/<slug>` would 404.
 */
export async function generateMetadata(): Promise<Metadata> {
    const config = getSiteConfig();
    const description = clampDescription(
        `Every category on ${config.siteName || 'this site'}, with the number of posts in each.`,
    );

    return {
        title: pageTitle('Categories', config.siteName || 'Categories'),
        description,
        // This page's own address, which is /category whatever `categoryBase`
        // says: the base governs where the archives live, and readArchivePath
        // only treats a path as an archive at two segments, so `/<base>` alone is
        // not a route. Pointing the canonical at `/<base>` told a crawler the
        // index was a duplicate of a URL that 404s under a custom base, which is
        // how a page gets dropped from an index altogether.
        alternates: withFeed('/category'),
        openGraph: { type: 'website', title: 'Categories', description, url: '/category' },
        twitter: { card: 'summary', title: 'Categories', description },
    };
}

export default async function CategoryIndexPage() {
    const config = await getEnhancedSiteConfig();
    const base = config.seo?.categoryBase || 'category';

    if (!config.wordpressUrl) {
        return (
            <div className={styles.categoryPage}>
                <main id="main-content" className={styles.pageContent}>
                    <div className={styles.notFound}>
                        <h1 className={styles.notFoundTitle}>Not Configured</h1>
                        <p className={styles.notFoundDesc}>Please complete the installation first.</p>
                    </div>
                </main>
            </div>
        );
    }

    // A broken or unreachable WordPress must not take this page down with it:
    // it is one of the two links the 404 page offers, so it is exactly where
    // someone lands when something else has already gone wrong.
    let categories: Awaited<ReturnType<typeof getCategories>> = [];
    try {
        categories = await getCategories(config.wordpressUrl);
    } catch (error) {
        console.error('Category index: failed to load categories:', error);
    }

    const withPosts = categories.filter((category) => (category.count || 0) > 0);

    return (
        <div className={styles.categoryPage}>
            <JsonLd
                schema={[
                    buildBreadcrumbSchema([
                        { name: 'Home', path: '/' },
                        { name: 'Categories', path: `/${base}` },
                    ]),
                ]}
            />
            <Header config={toPublicConfig(config)} />

            <main id="main-content" className={styles.pageContent}>
                <header className={styles.categoryHeader}>
                    <span className={styles.categoryBadge}>Browse</span>
                    <h1 className={styles.categoryTitle}>Categories</h1>
                    <div className={styles.categoryMeta}>
                        <span className={styles.postCount}>
                            <FolderTree size={16} />
                            {withPosts.length} categories
                        </span>
                    </div>
                </header>

                {withPosts.length > 0 ? (
                    <div className={styles.categoriesGrid}>
                        {withPosts.map((category) => (
                            <Link
                                key={category.id || category.slug}
                                href={`/${base}/${encodeURIComponent(category.slug)}`}
                                className={styles.categoryCard}
                            >
                                <span className={styles.categoryCardName}>{category.name}</span>
                                <span className={styles.categoryCardCount}>
                                    <FileText size={14} />
                                    {category.count || 0} posts
                                </span>
                            </Link>
                        ))}
                    </div>
                ) : (
                    <div className={styles.notFound}>
                        <h2 className={styles.notFoundTitle}>No categories yet</h2>
                        <p className={styles.notFoundDesc}>
                            Categories with at least one published post will appear here.
                        </p>
                    </div>
                )}
            </main>

            <Footer config={config} />
        </div>
    );
}
