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
}

export default function CategoryTemplate({ category, posts, config, type = 'Category' }: CategoryTemplateProps) {
    // This template had its empty state written in English in the markup, while
    // the key for it already existed and everything around it reads from the
    // operator's chosen strings. On a site set to any other language, a category
    // with no posts in it answered in English.
    const strings = getUiStrings(config);

    return (
        <div className={styles.categoryPage}>
            <Header config={toPublicConfig(config)} />

            <main className={styles.pageContent}>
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
            </main>

            <Footer config={config} />
        </div>
    );
}
