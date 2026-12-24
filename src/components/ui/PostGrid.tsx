'use client';

import { WPPost } from '@/lib/wordpress';
import PostCard, { PostCardSkeleton } from './PostCard';
import styles from './PostGrid.module.css';

// There was a load-more button here, rendered only when both `hasMore` and
// `onLoadMore` arrived -- and no caller anywhere passed either, so it could not
// appear. Four pages still handed it a `loadMoreText`, and the manager offered an
// editable "Load More" label for a control that did not exist. Archives now page
// with plain links instead (see src/lib/archive-pagination.ts), which a crawler
// can follow and a button cannot, so the button and its label are gone rather
// than left as a promise.
interface PostGridProps {
    posts: WPPost[];
    layout?: string;
    loading?: boolean;
    /**
     * Passed straight through to each PostCard. PostCard has taken a translatable
     * reading-time label all along, but this grid never accepted one, so every
     * card on every listing page showed the English default while the same label
     * in a post's related-posts list was translated.
     */
    readingTimeLabel?: string;
    readStoryLabel?: string;
}

export default function PostGrid({
    posts,
    layout = 'grid',
    loading = false,
    readingTimeLabel,
    readStoryLabel,
}: PostGridProps) {
    // Map layout prop to CSS class
    const getGridClass = () => {
        switch (layout) {
            case 'list':
                return styles.listGrid;
            case 'magazine':
                return styles.magazineGrid;
            case 'carousel':
                return styles.carouselGrid;
            case 'masonry':
                return styles.masonryGrid;
            case 'overlay':
                return styles.overlayGrid;
            case 'cards':
                return styles.cardsGrid;
            default:
                return styles.postGrid;
        }
    };

    const gridClass = getGridClass();

    // Loading state
    if (loading && posts.length === 0) {
        return (
            <div className={gridClass}>
                {Array.from({ length: 6 }).map((_, i) => (
                    <PostCardSkeleton key={i} layout={layout} />
                ))}
            </div>
        );
    }

    return (
        <div className={styles.container}>
            <div className={gridClass}>
                {posts.map((post, index) => {
                    // Determine item layout based on grid layout and position
                    let itemLayout = layout;
                    let isFeatured = false;

                    if (layout === 'magazine') {
                        // First item in magazine is featured (large)
                        isFeatured = index === 0;
                        itemLayout = 'magazine';
                    } else if (layout === 'overlay') {
                        itemLayout = 'magazine';
                    }

                    return (
                        <PostCard
                            key={post.id}
                            post={post}
                            layout={itemLayout}
                            featured={isFeatured}
                            readingTimeLabel={readingTimeLabel}
                            readStoryLabel={readStoryLabel}
                        />
                    );
                })}
            </div>

        </div>
    );
}
