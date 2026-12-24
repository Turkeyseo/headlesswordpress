import Link from 'next/link';
import { FileText } from 'lucide-react';
import { SiteConfig } from '@/lib/config-types';
import { WPCategory, WPPost, WPTag } from '@/lib/wordpress';
import Header from '@/components/layout/Header';
import Footer from '@/components/layout/Footer';
import PostGrid from '@/components/ui/PostGrid';
import styles from '@/app/category/[slug]/category.module.css'; // Importing via absolute path alias might be safer if supported, or relative. Or move CSS.
import { getUiStrings } from '@/lib/ui-strings';
import { toPublicConfig } from '@/lib/public-config';

interface CategoryTemplateProps {
    category: WPCategory | WPTag; // Accept WPTag as well (they share similar structure)
    posts: WPPost[];
    config: SiteConfig;
    type?: 'Category' | 'Tag';
    /** Where the next page of this archive lives, or null when it ends here. */
    nextPageHref?: string | null;
    /** The archive's own URL, offered as a way back when the reader is past page one. */
    archiveHref?: string | null;
}

export default function CategoryTemplate({ category, posts, config, type = 'Category', nextPageHref = null, archiveHref = null }: CategoryTemplateProps) {
    // This template had its empty state written in English in the markup, while
    // the key for it already existed and everything around it reads from the
    // operator's chosen strings. On a site set to any other language, a category
    // with no posts in it answered in English.
    const strings = getUiStrings(config);

    return (
        <div className={styles.categoryPage}>
            <Header config={toPublicConfig(config)} />

            <main id="main-content" className={styles.pageContent}>
                <header className={styles.categoryHeader}>
                    <span className={styles.categoryBadge}>{type}</span>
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
                        <h2 className={styles.notFoundTitle}>{strings.noPostsFound}</h2>
                        <p className={styles.notFoundDesc}>
                            {type === 'Tag' ? strings.noPostsFound : strings.noPostsInCategory}
                        </p>
                    </div>
                )}

                {/* Plain links, not a button: a crawler follows a link and cannot
                    press one, and WPGraphQL paginates by cursor so there is no
                    honest page number to put in the URL. */}
                {(nextPageHref || archiveHref) && (
                    <nav className={styles.archiveNav} aria-label={type === 'Tag' ? 'Tag pages' : 'Category pages'}>
                        {archiveHref && (
                            <Link href={archiveHref} className={styles.archiveNavLink} rel="start">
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
