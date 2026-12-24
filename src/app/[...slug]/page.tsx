import { Metadata } from 'next';
import { notFound } from 'next/navigation';
import Link from 'next/link';
import SafeImage from '@/components/ui/SafeImage';
import TableOfContents from '@/components/ui/TableOfContents';
import { gutenbergOptions } from '@/lib/gutenberg';
import { getUiStrings } from '@/lib/ui-strings';
import { Clock, FileQuestion, MapPin } from 'lucide-react';
import parse from 'html-react-parser';
import { getSiteConfig, getEnhancedSiteConfig } from '@/lib/config';
import { getPostBySlug, getPageBySlug, getRelatedPosts, getCategories, getPosts, getTags, getComments, getPostAcfData, WPPost, WPCategory, describeWordPressError } from '@/lib/wordpress';
import { processContentForGalleries } from '@/lib/content-processor';
import { formatDate, extractTableOfContents, addHeadingIds, calculateReadingTime, stripHtml } from '@/lib/utils';
import Header from '@/components/layout/Header';
import Footer from '@/components/layout/Footer';
import PostCard from '@/components/ui/PostCard';
import Comments from '@/components/ui/Comments';
import AcfRenderer from '@/components/ui/AcfRenderer';
import CategoryTemplate from '@/components/templates/CategoryTemplate';
import AdUnit from '@/components/AdUnit';
import JsonLd from '@/components/JsonLd';
import ShareButtons from '@/components/ui/ShareButtons';
import {
    buildArticleSchema,
    buildWebPageSchema,
    buildBreadcrumbSchema,
    clampDescription,
    pageTitle,
    getSiteUrl,
} from '@/lib/seo';
import styles from './slug.module.css';
import { isServableShape, readArchivePath } from '@/lib/route-shape';
import { readLocalPages, publishedOnly } from '@/lib/local-pages';
import { toPublicConfig } from '@/lib/public-config';
import { nextArchivePath, decodeCursorSegment } from '@/lib/archive-pagination';
import { asParsableHtml } from '@/lib/parsable-html';
import { withFeed } from '@/lib/metadata-alternates';

interface PageProps {
    params: Promise<{ slug: string }>;
}

// No `searchParams` here on purpose. This route carries `export const revalidate
// = 300`, and reading a search parameter opts the whole route out of static
// rendering: the first attempt at `?after=` pagination here made every post page
// throw DYNAMIC_SERVER_USAGE, and forcing the route dynamic to compensate would
// trade the ISR cache of every post on the site for a link on an archive. The
// archives this route serves (tags, and categories under a custom base) therefore
// do not paginate; /category/[slug] does, where there is no cache to lose.

// Generate metadata for SEO
/**
 * Metadata for every slug this catch-all serves.
 *
 * Wrapped as a whole rather than per call. An error thrown inside
 * generateMetadata is NOT caught by error.tsx -- Next renders its own
 * "Application error" shell instead -- so a WordPress that is down or has no
 * WPGraphQL produced an unbranded screen no matter how good the error page was.
 * There are four remote calls in here across the archive, post and page
 * branches, and a guard on one of them just moves the throw to the next, so the
 * guard belongs at the function.
 *
 * Degrading to a minimal title leaves the page component below to be the one
 * that throws, which the error boundary does catch. The response stays 5xx,
 * which is what tells a crawler to come back later instead of dropping the URL;
 * `noindex` keeps the stub itself out of the index in the meantime.
 */
// Posts and pages were served `private, no-cache, no-store, must-revalidate`:
// this route declared neither `revalidate` nor `dynamic`, so every request
// re-rendered from WordPress and nothing -- browser, CDN or back/forward cache
// -- could keep a copy. Five minutes, because publishing already purges these
// paths on demand: the revalidation webhook and the manager both call
// revalidatePath('/[...slug]', 'page') (src/lib/actions.ts). The window is the
// fallback for an install that never wires the webhook up, not the main path.
export const revalidate = 300;

// An empty list on purpose. Without a `generateStaticParams` at all, the route
// is fully dynamic and `revalidate` above does nothing: measured, the headers
// stayed `no-store` until this export existed. Returning nothing is the right
// list for this project -- WordPress is configured after the build, by the
// installer, so there are no slugs to know about at build time. Paths are
// rendered on first request and then cached, which is what `dynamicParams`
// (true by default) means here.
export async function generateStaticParams(): Promise<{ slug: string[] }[]> {
    return [];
}

export async function generateMetadata(props: PageProps): Promise<Metadata> {
    try {
        return await buildMetadata(props);
    } catch (error) {
        const config = getSiteConfig();
        console.error(
            'Metadata: could not reach WordPress -',
            describeWordPressError(error, config.wordpressUrl || ''),
        );
        return { title: config.siteName || 'Error', robots: { index: false, follow: false } };
    }
}

async function buildMetadata({ params }: PageProps): Promise<Metadata> {
    const resolvedParams = await params;
    const slugSegments = Array.isArray(resolvedParams.slug) ? resolvedParams.slug : [resolvedParams.slug];
    const slug = slugSegments[slugSegments.length - 1];
    const config = getSiteConfig();

    // Archive URLs are handled by the renderer below but were missing here, so
    // /tag/<slug> fell through to the "nothing matched" fallback: a tag archive
    // rendered its posts while reporting `Not Found`, `noindex, nofollow` and a
    // canonical pointing at the site root -- and the sitemap advertises those
    // same URLs, so crawlers were told to fetch a page and then to ignore it.
    //
    // /category/<slug> was unaffected on the default base because it has its own
    // route with its own metadata; this branch covers a custom `categoryBase`,
    // which only the catch-all serves.
    // A path this route does not serve gets the not-found metadata, so the 404
    // the renderer returns is not described with the post's title and canonical.
    if (!isServableShape(slugSegments, config.seo)) {
        return { title: 'Not Found', robots: { index: false, follow: false } };
    }

    // Page two of an archive resolves the same archive: the title, description and
    // canonical below are built from the term, not from the path, so a paginated
    // page keeps the archive's own canonical rather than minting a second one.
    const archiveBase = readArchivePath(slugSegments, config.seo)?.base;

    if (config.wordpressUrl && archiveBase && archiveBase === config.seo?.categoryBase) {
        const categories = await getCategories(config.wordpressUrl);
        const category = categories.find((c) => c.slug === slugSegments[1]);
        if (category) {
            const description = clampDescription(
                category.description || `Browse posts in ${category.name}`
            );
            const url = `/${archiveBase}/${category.slug}`;
            return {
                title: pageTitle(category.name, config.siteName),
                description,
                alternates: withFeed(url),
                openGraph: { type: 'website', title: category.name, description, url },
                twitter: { card: 'summary', title: category.name, description },
            };
        }
    }

    if (config.wordpressUrl && archiveBase && archiveBase === config.seo?.tagBase) {
        const tags = await getTags(config.wordpressUrl);
        const tag = tags.find((t) => t.slug === slugSegments[1]);
        if (tag) {
            const description = clampDescription(
                tag.description || `Browse posts tagged ${tag.name}`
            );
            const url = `/${archiveBase}/${tag.slug}`;
            return {
                title: pageTitle(tag.name, config.siteName),
                description,
                alternates: withFeed(url),
                openGraph: { type: 'website', title: tag.name, description, url },
                twitter: { card: 'summary', title: tag.name, description },
            };
        }
    }

    // Locally authored pages take precedence in the renderer below, so they
    // must be resolved first here too -- otherwise a local page sharing a slug
    // with a WordPress post is rendered from one source and described from the
    // other. Until this branch existed, every local page fell through to the
    // "nothing matched" fallback and was served as `Not Found` with
    // `noindex, nofollow`, which kept the whole class of pages out of search.
    const localPage = publishedOnly(await readLocalPages()).find(
        (candidate) => candidate.slug === slug
    );

    if (localPage) {
        const description = clampDescription(
            localPage.seo?.description || stripHtml(localPage.content)
        );

        return {
            title: pageTitle(localPage.seo?.title || localPage.title, config.siteName),
            description,
            alternates: withFeed(`/${localPage.slug}`),
            openGraph: {
                type: 'website',
                title: localPage.seo?.title || localPage.title,
                description,
                url: `/${localPage.slug}`,
            },
            twitter: {
                card: 'summary',
                title: localPage.seo?.title || localPage.title,
                description,
            },
        };
    }

    if (!config.wordpressUrl) {
        return { title: 'Not Found', robots: { index: false, follow: false } };
    }

    // Try to find post first
    const post = await getPostBySlug(config.wordpressUrl, slug);

    if (post) {
        const description = clampDescription(
            post.seo?.metaDesc || post.excerpt
        );
        const image =
            post.seo?.opengraphImage?.sourceUrl || post.featuredImage?.node?.sourceUrl;

        return {
            // Bare title: the root layout's template appends the site name, so
            // including it here would duplicate it ("Post - Site | Site").
            title: pageTitle(post.seo?.title || post.title, config.siteName),
            description,
            alternates: withFeed(`/${post.slug}`),
            openGraph: {
                type: 'article',
                title: post.seo?.opengraphTitle || post.title,
                description: post.seo?.opengraphDescription || description,
                url: `/${post.slug}`,
                publishedTime: post.date,
                modifiedTime: post.date,
                authors: post.author?.node?.name ? [post.author.node.name] : undefined,
                tags: (post.tags?.nodes || []).map((tag) => tag.name),
                images: image ? [{ url: image, alt: post.title }] : undefined,
            },
            twitter: {
                card: image ? 'summary_large_image' : 'summary',
                title: post.seo?.opengraphTitle || post.title,
                description: post.seo?.opengraphDescription || description,
                images: image ? [image] : undefined,
            },
        };
    }

    // Try page
    const page = await getPageBySlug(config.wordpressUrl, slug);

    if (page) {
        const description = clampDescription(
            page.seo?.metaDesc || page.content
        );
        const image = page.seo?.opengraphImage?.sourceUrl || page.featuredImage?.node?.sourceUrl;

        return {
            title: page.seo?.title || page.title,
            description,
            alternates: withFeed(`/${page.slug}`),
            openGraph: {
                type: 'website',
                title: page.title,
                description,
                url: `/${page.slug}`,
                images: image ? [{ url: image, alt: page.title }] : undefined,
            },
            twitter: {
                card: image ? 'summary_large_image' : 'summary',
                title: page.title,
                description,
                images: image ? [image] : undefined,
            },
        };
    }

    // Nothing matched: the route handler calls notFound(), so this metadata is
    // only a fallback for the 404 response.
    return {
        title: 'Not Found',
        robots: { index: false, follow: false },
    };
}

export default async function SlugPage({ params }: PageProps) {
    const resolvedParams = await params;
    // Handle array slug (catch-all) or string slug
    const slugSegments = Array.isArray(resolvedParams.slug) ? resolvedParams.slug : [resolvedParams.slug];
    const slug = slugSegments[slugSegments.length - 1]; // Use actual slug (last part)

    // Check if we need to redirect (e.g. if URL structure logic is enforced here later)
    // For now trust the slug.

    const config = await getEnhancedSiteConfig();

    // Before anything is fetched: a path this route does not serve is a 404,
    // not the post whose slug happens to end it.
    if (!isServableShape(slugSegments, config.seo)) {
        notFound();
    }

    const strings = getUiStrings(config);

    if (!config.wordpressUrl) {
        return (
            <div className={styles.postPage}>
                <Header config={toPublicConfig(config)} />
                <main id="main-content" className={styles.article}>
                    <div className={styles.notFound}>
                        <div className={styles.notFoundIcon}>
                            <FileQuestion size={40} />
                        </div>
                        <h1 className={styles.notFoundTitle}>Not Configured</h1>
                        <p className={styles.notFoundDesc}>
                            Please complete the installation first.
                        </p>
                        <Link href="/install" className="btn btn-primary">
                            Start Installation
                        </Link>
                    </div>
                </main>
                <Footer config={config} />
            </div>
        );
    }

    // CHECK FOR CUSTOM CATEGORY BASE
    const archivePath = readArchivePath(slugSegments, config.seo);
    const archiveCursor = archivePath?.cursorToken ? decodeCursorSegment(archivePath.cursorToken) : null;

    if (archivePath && config.seo?.categoryBase && archivePath.base === config.seo.categoryBase) {
        const categorySlug = archivePath.slug;
        const categories = await getCategories(config.wordpressUrl);
        const category = categories.find(c => c.slug === categorySlug);

        if (category) {
            const { posts, pageInfo } = await getPosts(config.wordpressUrl, {
                first: 12,
                after: archiveCursor ?? undefined,
                categoryId: category.databaseId,
            });
            const base = `/${archivePath.base}/${categorySlug}`;
            return (
                <CategoryTemplate
                    category={category}
                    posts={posts}
                    config={config}
                    nextPageHref={nextArchivePath(base, pageInfo)}
                    archiveHref={archiveCursor ? base : null}
                />
            );
        }

        // Returning a "not found" component here answered HTTP 200, which
        // Search Console records as a soft 404. The dedicated /category route
        // already calls notFound(); this one had been left behind.
        notFound();
    }

    // CHECK FOR CUSTOM TAG BASE
    if (archivePath && config.seo?.tagBase && archivePath.base === config.seo.tagBase) {
        const tagSlug = archivePath.slug;
        const tags = await getTags(config.wordpressUrl);
        const tag = tags.find(t => t.slug === tagSlug);

        if (tag) {
            const { posts, pageInfo } = await getPosts(config.wordpressUrl, {
                first: 12,
                after: archiveCursor ?? undefined,
                tagSlugIn: [tagSlug],
            });
            const base = `/${archivePath.base}/${tagSlug}`;
            return (
                <CategoryTemplate
                    category={tag}
                    posts={posts}
                    config={config}
                    type="Tag"
                    nextPageHref={nextArchivePath(base, pageInfo)}
                    archiveHref={archiveCursor ? base : null}
                />
            );
        }

        notFound();
    }

    // Try to find post first
    // CHECK FOR LOCAL PAGES FIRST
    // Only published pages are served. The slug lookup used to ignore `status`
    // entirely, so a page saved as a draft was reachable at its URL.
    const localPages = publishedOnly(await readLocalPages());
    const localPage = localPages.find((p) => p.slug === slug);

    if (localPage) {
        return (
            <div className={styles.postPage}>
                <Header config={toPublicConfig(config)} />
                <main id="main-content" className={styles.article} style={{ maxWidth: '1200px', margin: '0 auto', padding: '2rem' }}>
                    <header className={styles.postHeader} style={{ textAlign: 'center', marginBottom: '3rem' }}>
                        <h1 className={styles.postTitle} style={{ fontSize: '3rem', fontWeight: 800 }}>{localPage.title}</h1>
                    </header>
                    <div className={`${styles.postContent} prose max-w-none`}>
                        {parse(asParsableHtml(localPage.content), gutenbergOptions)}
                    </div>
                </main>
                <Footer config={config} />
            </div>
        );
    }

    const post = await getPostBySlug(config.wordpressUrl, slug);
    let page = null;

    if (!post) {
        // Try to find page
        page = await getPageBySlug(config.wordpressUrl, slug);
    }

    // If neither found, return a real HTTP 404.
    //
    // This previously rendered a "Page Not Found" body with a 200 status — a
    // soft 404. Google treats those as duplicate thin content, indexes them,
    // and reports them under "Soft 404" in Search Console. notFound() renders
    // app/not-found.tsx with the correct status instead.
    if (!post && !page) {
        notFound();
    }

    // Render post or page
    const content = post || page!;
    const isPost = !!post;
    const readingTime = calculateReadingTime(content.content);
    // Order matters: ids are assigned first, then the contents list is read
    // back out of the processed markup, so each entry points at an anchor that
    // is actually present (a heading arriving with its own id keeps it).
    const contentWithIds = addHeadingIds(content.content);
    const toc = extractTableOfContents(contentWithIds);

    // Split content for TOC placement
    const firstH2Index = contentWithIds.indexOf('<h2');
    let contentBeforeTOC = contentWithIds;
    let contentAfterTOC = '';

    if (firstH2Index !== -1 && toc.length > 2) {
        contentBeforeTOC = contentWithIds.substring(0, firstH2Index);
        contentAfterTOC = contentWithIds.substring(firstH2Index);
    } else if (toc.length > 2) {
        contentBeforeTOC = '';
        contentAfterTOC = contentWithIds;
    }

    // Parallel fetch secondary data
    const [relatedPosts, comments, acfData] = await Promise.all([
        isPost && post?.categories?.nodes
            ? getRelatedPosts(
                config.wordpressUrl,
                post.id,
                post.categories.nodes.map((c: WPCategory) => c.databaseId),
                config.postSettings?.relatedPosts?.count || 3
            )
            : Promise.resolve([]),
        (isPost && config.plugins?.comments?.enabled)
            ? getComments(config.wordpressUrl, post!.databaseId)
            : Promise.resolve([]),
        (isPost && config.plugins?.acf?.enabled)
            ? getPostAcfData(config.wordpressUrl, post!.databaseId)
            : Promise.resolve(null),
    ]);

    // Share functionality can be added in the future

    const heroImage = content.featuredImage?.node?.sourceUrl;

    // Structured data: BlogPosting (or WebPage) plus a breadcrumb trail, which
    // is what Google renders in place of the raw URL in search results.
    const primaryCategory = isPost ? post?.categories?.nodes?.[0] : undefined;
    const breadcrumbs = [
        { name: 'Home', path: '/' },
        ...(primaryCategory
            ? [{
                name: primaryCategory.name,
                path: `/${config.seo?.categoryBase || 'category'}/${primaryCategory.slug}`,
            }]
            : []),
        { name: content.title, path: `/${content.slug}` },
    ];
    const pageSchema = isPost && post
        ? buildArticleSchema(post, config)
        : buildWebPageSchema(page!, config);

    return (
        <div className={styles.postPage}>
            <JsonLd schema={[pageSchema, buildBreadcrumbSchema(breadcrumbs)]} />
            <Header config={toPublicConfig(config)} />

            {/* Hero Section */}
            {heroImage && (
                <div className={styles.heroSection}>
                    <div className={styles.heroImageWrapper}>
                        <SafeImage
                            src={heroImage}
                            alt={content.featuredImage?.node?.altText || content.title}
                            fill
                            priority
                            quality={90}
                            sizes="(max-width: 768px) 100vw, 100vw"
                            className={styles.imgAnimation}
                            style={{ objectFit: 'cover' }}
                        />
                        <div className={styles.heroOverlay} />
                    </div>
                    <div className={styles.heroContent}>
                        <div className={styles.heroMeta}>
                            {isPost && post?.categories?.nodes?.[0] && (
                                <span className={styles.category}>
                                    <MapPin size={10} style={{ strokeWidth: 3 }} />
                                    {post.categories.nodes[0].name}
                                </span>
                            )}
                            {isPost && (
                                <span className={styles.readTime}>
                                    {readingTime} {strings.readingTime}
                                </span>
                            )}
                        </div>
                        <h1 className={styles.heroTitle}>{content.title}</h1>
                        {isPost && post?.author?.node && (
                            <div className={styles.author} style={{ marginTop: '0.5rem' }}>
                                {post.author.node.avatar?.url && (
                                    <SafeImage
                                        src={post.author.node.avatar.url}
                                        alt={post.author.node.name}
                                        width={40}
                                        height={40}
                                        className={styles.authorAvatar}
                                    />
                                )}
                                <div className={styles.authorInfo} style={{ textAlign: 'left' }}>
                                    <div className={styles.authorName}>{post.author.node.name}</div>
                                </div>
                            </div>
                        )}
                    </div>
                </div>
            )}

            {/* <main id="main-content"> gives assistive technology a landmark to jump to; without
                it the post page had none, which an accessibility audit flags. */}
            <main id="main-content">
            <article className={styles.article}>
                {/* Fallback Post Header */}
                {!heroImage && (
                    <header className={styles.postHeader}>
                        <div className={styles.postMeta}>
                            {isPost && post?.categories?.nodes?.[0] && (
                                <span className={styles.category}>{post.categories.nodes[0].name}</span>
                            )}
                            {isPost && (
                                <>
                                    <span className={styles.date}>{formatDate(post!.date)}</span>
                                    <span className={styles.readTime}>
                                        <Clock size={14} />
                                        {readingTime} {strings.readingTime}
                                    </span>
                                </>
                            )}
                        </div>

                        <h1 className={styles.postTitle}>{content.title}</h1>

                        {isPost && post?.excerpt && (
                            <p className={styles.postExcerpt}>{stripHtml(post.excerpt)}</p>
                        )}

                        {isPost && post?.author?.node && (
                            <div className={styles.author}>
                                {post.author.node.avatar?.url && (
                                    <SafeImage
                                        src={post.author.node.avatar.url}
                                        alt={post.author.node.name}
                                        width={48}
                                        height={48}
                                        className={styles.authorAvatar}
                                    />
                                )}
                                <div className={styles.authorInfo}>
                                    <div className={styles.authorName}>{post.author.node.name}</div>
                                    <div className={styles.authorLabel}>Author</div>
                                </div>
                            </div>
                        )}
                    </header>
                )}

                {/* Content with Injected TOC */}
                <AdUnit
                    slotId="post_top"
                    config={config.ads?.find(a => a.id === 'post_top')}
                    className="mb-8"
                />

                <div className={`${styles.postContent} prose max-w-none`}>
                    {parse(processContentForGalleries(contentBeforeTOC), gutenbergOptions)}
                    {toc.length > 2 && <TableOfContents toc={toc} title={strings.tableOfContents} />}

                    <AdUnit
                        slotId="post_content_1"
                        config={config.ads?.find(a => a.id === 'post_content_1')}
                        className="my-8"
                    />

                    {parse(processContentForGalleries(contentAfterTOC), gutenbergOptions)}
                </div>

                <AdUnit
                    slotId="post_bottom"
                    config={config.ads?.find(a => a.id === 'post_bottom')}
                    className="mt-8 mb-12"
                />

                {/* Tags */}
                {isPost && post?.tags?.nodes && post.tags.nodes.length > 0 && (
                    <div className={styles.tags}>
                        {post.tags.nodes.map((tag: { name: string; slug: string }) => (
                            <Link
                                key={tag.slug}
                                href={`/${config.seo?.tagBase || 'tag'}/${tag.slug}`}
                                className={styles.tag}
                            >
                                #{tag.name}
                            </Link>
                        ))}
                    </div>
                )}

                {/* Sharing. The absolute URL is built the same way the canonical and
                    the sitemap build theirs, so what gets shared is the URL this app
                    actually serves -- not WordPress's `uri`, which can be a path that
                    404s here. */}
                {isPost && (
                    <ShareButtons
                        url={`${getSiteUrl()}/${post!.slug}`}
                        title={content.title}
                        label={strings.share}
                    />
                )}

                {/* ACF Data */}
                {isPost && acfData && config.plugins?.acf?.showInFrontend !== false && (
                    <AcfRenderer data={acfData} />
                )}

                {/* Comments */}
                {isPost && config.plugins?.comments?.enabled && (
                    <Comments postId={post!.databaseId} comments={comments} strings={strings} />
                )}



                {/* Related Posts */}
                {config.postSettings?.relatedPosts?.enabled !== false && relatedPosts.length > 0 && (
                    <section className={styles.relatedSection}>
                        <h2 className={styles.relatedTitle}>{config.postSettings?.relatedPosts?.title || strings.relatedPosts}</h2>
                        <div className={styles.relatedGrid}>
                            {relatedPosts.map((relatedPost: WPPost) => (
                                <PostCard key={relatedPost.id} post={relatedPost} readingTimeLabel={strings.readingTime} />
                            ))}
                        </div>
                    </section>
                )}
            </article>
            </main>

            <Footer config={config} />
        </div>
    );
}
