import { GraphQLClient, gql } from 'graphql-request';
import { absolutiseImageNode } from './image-url.ts';
import { assertSafeWordPressUrlAllowingLocal } from './url-guard.ts';

// Shape of a graphql-request ClientError carrying GraphQL errors in its response.
interface GraphQLErrorResponse {
  response?: { errors?: { message?: string }[] };
}

// Extracts the most relevant message from an unknown error thrown by the
// GraphQL client: prefers the first GraphQL error, then the Error message.

// Types
export interface WPPost {
  id: string;
  databaseId: number;
  title: string;
  slug: string;
  uri?: string;
  date: string;
  excerpt: string;
  content: string;
  featuredImage?: {
    node: {
      sourceUrl: string;
      altText: string;
      mediaDetails?: {
        width: number;
        height: number;
      };
    };
  };
  author?: {
    node: {
      name: string;
      avatar?: {
        url: string;
      };
    };
  };
  categories?: {
    nodes: WPCategory[];
  };
  tags?: {
    nodes: { name: string; slug: string }[];
  };
  seo?: WPSeo;
  comments?: {
    nodes: WPComment[];
  };
}

export interface WPComment {
  id: string;
  databaseId: number;
  content: string;
  date: string;
  author: {
    node: {
      name: string;
      avatar?: {
        url: string;
      };
    };
  };
  parentId?: string | null;
}

export interface WPCategory {
  id: string;
  databaseId: number;
  name: string;
  slug: string;
  count?: number;
  description?: string;
  uri?: string;
}

export interface WPTag {
  id: string;
  databaseId: number;
  name: string;
  slug: string;
  count?: number;
  description?: string;
  uri?: string;
}

export interface WPPage {
  id: string;
  databaseId: number;
  title: string;
  slug: string;
  content: string;
  featuredImage?: {
    node: {
      sourceUrl: string;
      altText: string;
    };
  };
  seo?: WPSeo;
  date?: string;
  uri?: string;
}

export interface WPMenu {
  id: string;
  name: string;
  menuItems: {
    nodes: WPMenuItem[];
  };
}

export interface WPMenuItem {
  id: string;
  label: string;
  url: string;
  parentId?: string;
  childItems?: {
    nodes: WPMenuItem[];
  };
}

export interface WPSeo {
  title?: string;
  metaDesc?: string;
  opengraphTitle?: string;
  opengraphDescription?: string;
  opengraphImage?: {
    sourceUrl: string;
  };
}

export interface WPSiteInfo {
  generalSettings: {
    title: string;
    description: string;
    url: string;
  };
}

// A single invalid field entry returned by the Contact Form 7 REST API.
export interface CF7InvalidField {
  field: string;
  message: string;
  idref?: string | null;
  error_id?: string;
}

// GraphQL Fragments
const POST_FIELDS = gql`
  fragment PostFields on Post {
    id
    databaseId
    title
    slug
    uri
    date
    excerpt
    featuredImage {
      node {
        sourceUrl
        altText
        mediaDetails {
          width
          height
        }
      }
    }
    author {
      node {
        name
        avatar {
          url
        }
      }
    }
    categories {
      nodes {
        id
        databaseId
        name
        slug
      }
    }
    tags {
      nodes {
        id
        databaseId
        name
        slug
      }
    }
    seo {
      title
      metaDesc
      opengraphTitle
      opengraphDescription
      opengraphImage {
        sourceUrl
      }
    }
  }
`;

// How long to wait on a WordPress response before giving up. Without this a
// slow or black-holed origin keeps a server worker (and the user's request)
// hanging indefinitely.
const WP_REQUEST_TIMEOUT_MS = Number(process.env.WORDPRESS_TIMEOUT_MS || 15000);

/**
 * Normalise an operator-supplied WordPress URL and reject private/loopback
 * targets. Every outbound call funnels through here or `getRestBaseUrl`, so
 * this is the SSRF chokepoint.
 */
export const getSafeWordPressBaseUrl = (url: string): string => {
  if (!url) {
    throw new Error('WordPress URL not provided');
  }
  // Strip a trailing /graphql before validating so both forms are accepted.
  const base = url.replace(/\/graphql\/?$/, '');
  return assertSafeWordPressUrlAllowingLocal(base);
};

/** Base URL for WordPress REST calls (`/wp-json/...`), validated. */
export const getRestBaseUrl = (url: string): string => getSafeWordPressBaseUrl(url);

// Client factory
export const getWPClient = (url: string): GraphQLClient => {
  const graphqlUrl = `${getSafeWordPressBaseUrl(url)}/graphql`;

  return new GraphQLClient(graphqlUrl, {
    headers: {
      'Content-Type': 'application/json',
    },
    signal: AbortSignal.timeout(WP_REQUEST_TIMEOUT_MS),
  });
};

// Test connection
/**
 * Turn a thrown request error into something the operator can act on.
 *
 * `graphql-request` puts the entire exchange in `error.message`: the response
 * status, its headers, its body and the full query text. Measured against four
 * ways a WordPress can be wrong, the installer was showing 342, 533, 55 and 306
 * characters respectively, and in three of the four the actual cause never
 * appeared -- a WordPress without WPGraphQL reported a JSON dump containing its
 * own 404 page, and nowhere in it the words "WPGraphQL" or "plugin".
 *
 * Pointing the installer at a WordPress that has no WPGraphQL is the most
 * common way a first install fails, so it is worth naming.
 */
/**
 * What a visitor may be told when their comment does not post.
 *
 * WordPress's own validation text is worth passing on -- "Duplicate comment
 * detected", "Please provide a valid email address" -- and it arrives as a
 * GraphQL error message. Anything else is a transport or HTTP failure, and
 * graphql-request puts the whole exchange in `error.message`: measured against
 * a WordPress returning 500, the comment form showed the visitor the mutation
 * name, its variables (commentOn, authorEmail), the response body, the server
 * path /var/www/wp-content/plugins/..., the plugin's name and a PHP line
 * number. None of that is the visitor's business, and all of it is useful to
 * someone probing the site.
 */
export function visitorSafeCommentError(error: unknown): string {
    const generic = 'Your comment could not be posted. Please try again later.';
    const gql = (error as GraphQLErrorResponse)?.response?.errors?.[0]?.message;

    if (typeof gql !== 'string' || !gql.trim()) return generic;

    const message = gql.trim();
    return looksLikeInternalDetail(message) ? generic : message;
}

/**
 * Whether a message is carrying the inside of the install rather than a
 * sentence for a reader.
 *
 * A message meant for a visitor is prose. These markers mean it is a query, a
 * response body, a file path or a parser's complaint about one.
 */
export function looksLikeInternalDetail(message: string): boolean {
    if (message.length > 200) return true;
    return /DOCTYPE|<html|GraphQL Error|mutation\s|query\s*\{|\/var\/|\/wp-content\/|\.php|\bstack\b|\{"response"|is not valid JSON|Unexpected token|rest_no_route|No route was found/i.test(
        message,
    );
}

export function describeWordPressError(error: unknown, url: string): string {
    // Node's fetch reports a connection failure as the bare message "fetch
    // failed" and puts the real reason -- ECONNREFUSED, ENOTFOUND, a TLS
    // failure -- on `error.cause`, sometimes nested. Without walking the chain
    // the commonest failure of all, a URL with a typo in it, said nothing more
    // than "fetch failed".
    const parts: string[] = [];
    for (let e: unknown = error, depth = 0; e && depth < 5; depth += 1) {
        if (e instanceof Error) {
            parts.push(e.message);
            const code = (e as NodeJS.ErrnoException).code;
            if (code) parts.push(code);
            e = (e as { cause?: unknown }).cause;
        } else {
            parts.push(String(e));
            break;
        }
    }
    const raw = parts.join(' | ') || String(error);
    const status = (() => {
        const m = /\(Code: (\d{3})\)/.exec(raw) ?? /"status":\s*(\d{3})/.exec(raw);
        return m ? Number(m[1]) : null;
    })();

    const host = (() => {
        try {
            return new URL(url).host;
        } catch {
            return url;
        }
    })();

    // A GraphQL endpoint that answers 404 is a WordPress without WPGraphQL: the
    // request reached the site, and the site had nothing at /graphql.
    if (status === 404) {
        return `No GraphQL endpoint at ${host}. Install and activate the WPGraphQL plugin on that WordPress, then try again.`;
    }

    if (status !== null && status >= 500) {
        return `WordPress answered HTTP ${status}. That is an error on the WordPress side -- check its PHP error log, and whether a plugin is failing.`;
    }

    if (status === 401 || status === 403) {
        return `WordPress refused the request (HTTP ${status}). Something in front of it -- a security plugin, basic auth, Cloudflare -- is blocking the GraphQL endpoint.`;
    }

    // Output printed before the JSON body: a PHP notice, a plugin's echo, an
    // HTML error page served with a JSON content type.
    if (/is not valid JSON|Unexpected token/i.test(raw)) {
        return `${host} answered with something other than JSON, which usually means PHP warnings or HTML were printed before the response. Open its GraphQL endpoint in a browser to see what comes back.`;
    }

    if (/ECONNREFUSED|ENOTFOUND|EAI_AGAIN|ETIMEDOUT|ECONNRESET|CERT_|abort|timeout|fetch failed/i.test(raw)) {
        return `Could not reach ${host}. Check the URL, that the site is up, and that this server can reach it.`;
    }

    // A schema-level GraphQL error: the first sentence is the useful part, the
    // rest is the dumped exchange.
    const schemaError = /^([\s\S]+?):\s*\{"response"/.exec(raw);
    if (schemaError) {
        return `${schemaError[1].trim()} (reported by ${host})`;
    }

    // Unknown shape: keep it, but not all of it.
    return raw.length > 200 ? `${raw.slice(0, 200)}…` : raw;
}

export const testConnection = async (url: string): Promise<{ success: boolean; message: string; siteInfo?: WPSiteInfo }> => {
  try {
    const client = getWPClient(url);

    const query = gql`
      query TestConnection {
        generalSettings {
          title
          description
          url
        }
      }
    `;

    const data = await client.request<WPSiteInfo>(query);

    return {
      success: true,
      message: 'Connection successful',
      siteInfo: data,
    };
  } catch (error) {
    return {
      success: false,
      message: describeWordPressError(error, url),
    };
  }
};

// Check for Elementor
export const checkForElementor = async (url: string): Promise<{ hasElementor: boolean; warning?: string }> => {
  try {
    const client = getWPClient(url);

    const query = gql`
      query CheckElementor {
        posts(first: 5) {
          nodes {
            content
          }
        }
      }
    `;

    const data = await client.request<{ posts: { nodes: { content: string }[] } }>(query);

    const hasElementor = data.posts.nodes.some(post =>
      post.content?.includes('elementor') ||
      post.content?.includes('data-widget_type') ||
      post.content?.includes('elementor-section')
    );

    return {
      hasElementor,
      warning: hasElementor
        ? 'Elementor content detected. Please convert your pages to Gutenberg blocks for best compatibility.'
        : undefined,
    };
  } catch {
    return { hasElementor: false };
  }
};

// Fetch posts
export const getPosts = async (
  wpUrl: string,
  options: {
    first?: number;
    after?: string;
    categoryId?: number;
    search?: string;
    tagSlugIn?: string[];
  } = {}
): Promise<{ posts: WPPost[]; pageInfo: { hasNextPage: boolean; endCursor: string } }> => {
  const client = getWPClient(wpUrl);
  const { first = 10, after, categoryId, search, tagSlugIn } = options;

  const query = gql`
    ${POST_FIELDS}
    query GetPosts($first: Int!, $after: String, $categoryId: Int, $search: String, $tagSlugIn: [String]) {
      posts(
        first: $first
        after: $after
        where: { 
          categoryId: $categoryId
          search: $search
          tagSlugIn: $tagSlugIn
        }
      ) {
        nodes {
          ...PostFields
        }
        pageInfo {
          hasNextPage
          endCursor
        }
      }
    }
  `;

  const data = await client.request<{
    posts: { nodes: WPPost[]; pageInfo: { hasNextPage: boolean; endCursor: string } };
  }>(query, {
    first,
    after,
    categoryId: categoryId || null,
    search: search || null,
    tagSlugIn: tagSlugIn || null
  });

  return {
    // Same boundary as getPostBySlug: nullable GraphQL fields meeting non-null
    // declared types. A list is where a single bad record does the most damage,
    // since it takes the whole listing page with it.
    posts: data.posts.nodes.map((p) => normalisePost(p, wpUrl)).filter((p): p is WPPost => p !== null),
    pageInfo: data.posts.pageInfo,
  };
};

// Fetch tags
export const getTags = async (wpUrl: string): Promise<WPTag[]> => {
  const client = getWPClient(wpUrl);
  const query = gql`
    query GetTags {
      tags(first: 100) {
        nodes {
          id
          databaseId
          name
          slug
          count
          description
          uri
        }
      }
    }
  `;
  const data = await client.request<{ tags: { nodes: WPTag[] } }>(query);
  return data.tags.nodes;
};

// Fetch single post by slug
/**
 * Make the declared types true at the boundary where they stop being true.
 *
 * WPGraphQL declares nearly every field nullable -- `title`, `content`,
 * `excerpt` and `date` are all `String`, not `String!` -- and it genuinely
 * returns null for them: a post with no excerpt, a custom post type with no
 * content, a field a plugin removed from the schema. `WPPost` and `WPPage`
 * declare those same fields as `string`, and the fetchers cast the response to
 * them, so every consumer downstream was trusting a guarantee nothing enforced.
 *
 * It was not theoretical. A post whose `content` came back null crashed the
 * post page with "Cannot read properties of null (reading 'replace')" from
 * `addHeadingIds`, and the whole page answered HTTP 500 -- one malformed record
 * taking down a public URL. Normalising here rather than in each helper keeps
 * the helpers' `string` signatures honest instead of teaching twenty call sites
 * to re-check what the type already promises.
 *
 * An absent `featuredImage.node` or `author.node` is collapsed to `undefined`,
 * which is what the optional wrapper already means; consumers reach them with
 * `?.` either way, so this only removes the gap between the type and the data.
 */
const str = (value: unknown): string => (typeof value === 'string' ? value : '');

/** Exported for tests; the fetchers below are the only production callers. */
export function normalisePost<T extends Partial<WPPost> | null | undefined>(
    post: T,
    /** WordPress origin, so a relative sourceUrl resolves there and not against this app. */
    base?: string,
): WPPost | null {
    if (!post) return null;
    const node = <N,>(wrapper: { node?: N | null } | null | undefined) =>
        wrapper && wrapper.node ? { node: wrapper.node } : undefined;
    return {
        ...post,
        id: str(post.id),
        databaseId: typeof post.databaseId === 'number' ? post.databaseId : 0,
        title: str(post.title),
        slug: str(post.slug),
        date: str(post.date),
        excerpt: str(post.excerpt),
        content: str(post.content),
        featuredImage: absolutiseImageNode(node(post.featuredImage), base),
        author: node(post.author),
    } as WPPost;
}

/** Exported for tests; the fetchers below are the only production callers. */
export function normalisePage<T extends Partial<WPPage> | null | undefined>(
    page: T,
    /** WordPress origin, as for normalisePost. */
    base?: string,
): WPPage | null {
    if (!page) return null;
    return {
        ...page,
        id: str(page.id),
        databaseId: typeof page.databaseId === 'number' ? page.databaseId : 0,
        title: str(page.title),
        slug: str(page.slug),
        content: str(page.content),
        featuredImage: absolutiseImageNode(
            page.featuredImage && page.featuredImage.node
                ? { node: page.featuredImage.node }
                : undefined,
            base,
        ),
    } as WPPage;
}

export const getPostBySlug = async (wpUrl: string, slug: string): Promise<WPPost | null> => {
  const client = getWPClient(wpUrl);
  const query = gql`
    ${POST_FIELDS}
    query GetPostBySlug($slug: ID!) {
      post(id: $slug, idType: SLUG) {
        ...PostFields
        content
      }
    }
  `;
  const data = await client.request<{ post: WPPost | null }>(query, { slug });
  return normalisePost(data.post, wpUrl);
};

// Fetch categories
export const getCategories = async (wpUrl: string): Promise<WPCategory[]> => {
  const client = getWPClient(wpUrl);
  const query = gql`
    query GetCategories {
      categories(first: 100) {
        nodes {
          id
          databaseId
          name
          slug
          count
          description
        }
      }
    }
  `;
  const data = await client.request<{ categories: { nodes: WPCategory[] } }>(query);
  return data.categories.nodes;
};

// Fetch all pages
/**
 * One page of pages. `first` is a request, not a guarantee: WPGraphQL caps how
 * many nodes a connection will return, so callers that need everything must
 * follow the cursor rather than ask for a big number.
 */
export const getPages = async (
  wpUrl: string,
  options: { first?: number; after?: string } = {}
): Promise<{ pages: WPPage[]; pageInfo: { hasNextPage: boolean; endCursor: string } }> => {
  const client = getWPClient(wpUrl);
  const query = gql`
    query GetPages($first: Int!, $after: String) {
      pages(first: $first, after: $after) {
        nodes {
          id
          databaseId
          title
          slug
          date
          uri
        }
        pageInfo {
          hasNextPage
          endCursor
        }
      }
    }
  `;
  const data = await client.request<{
    pages: {
      nodes: (WPPage & { date: string; uri: string })[];
      pageInfo: { hasNextPage: boolean; endCursor: string };
    };
  }>(query, { first: options.first ?? 100, after: options.after });
  return {
    pages: data.pages.nodes.map((p) => normalisePage(p, wpUrl)).filter((p): p is WPPage => p !== null),
    pageInfo: data.pages.pageInfo,
  };
};

/**
 * Every page, following the cursor until the server says there are no more.
 *
 * `limit` is a safety stop, not an expectation — without it a very large site
 * could page indefinitely if the server misreports `hasNextPage`.
 */
export const getAllPages = async (wpUrl: string, limit = 5000): Promise<WPPage[]> => {
  const all: WPPage[] = [];
  let after: string | undefined;

  while (all.length < limit) {
    const { pages, pageInfo } = await getPages(wpUrl, { first: 100, after });
    all.push(...pages);
    if (!pageInfo?.hasNextPage || !pageInfo.endCursor || pages.length === 0) break;
    after = pageInfo.endCursor;
  }

  return all.slice(0, limit);
};

/**
 * Every post, following the cursor the same way.
 *
 * Used by the sitemap, where asking for one big page silently loses everything
 * past the server's own connection cap.
 */
export const getAllPosts = async (wpUrl: string, limit = 5000): Promise<WPPost[]> => {
  const all: WPPost[] = [];
  let after: string | undefined;

  while (all.length < limit) {
    const { posts, pageInfo } = await getPosts(wpUrl, { first: 100, after });
    all.push(...posts);
    if (!pageInfo?.hasNextPage || !pageInfo.endCursor || posts.length === 0) break;
    after = pageInfo.endCursor;
  }

  return all.slice(0, limit);
};

// Fetch page by slug
export const getPageBySlug = async (wpUrl: string, slug: string): Promise<WPPage | null> => {
  const client = getWPClient(wpUrl);
  const query = gql`
    query GetPageBySlug($slug: ID!) {
      page(id: $slug, idType: URI) {
        id
        databaseId
        title
        slug
        content
        featuredImage {
          node {
            sourceUrl
            altText
          }
        }
      }
    }
  `;
  const data = await client.request<{ page: WPPage | null }>(query, { slug });
  return normalisePage(data.page, wpUrl);
};

// Fetch menus
export const getMenuByLocation = async (wpUrl: string, location: string): Promise<WPMenu | null> => {
  const client = getWPClient(wpUrl);
  const query = gql`
    query GetMenu($location: MenuLocationEnum!) {
      menus(where: { location: $location }) {
        nodes {
          id
          name
          menuItems {
            nodes {
              id
              label
              url
              parentId
            }
          }
        }
      }
    }
  `;
  try {
    const data = await client.request<{ menus: { nodes: WPMenu[] } }>(query, { location });
    return data.menus.nodes[0] || null;
  } catch {
    return null;
  }
};

// Search posts
export const searchPosts = async (wpUrl: string, searchTerm: string, first = 10): Promise<WPPost[]> => {
  const { posts } = await getPosts(wpUrl, { first, search: searchTerm });
  return posts;
};

// Get related posts
export const getRelatedPosts = async (
  wpUrl: string,
  postId: string,
  categoryIds: number[],
  limit = 4
): Promise<WPPost[]> => {
  const client = getWPClient(wpUrl);
  const query = gql`
    ${POST_FIELDS}
    query GetRelatedPosts($categoryIn: [ID], $notIn: [ID], $first: Int!) {
      posts(
        first: $first
        where: { 
          categoryIn: $categoryIn
          notIn: $notIn
        }
      ) {
        nodes {
          ...PostFields
        }
      }
    }
  `;
  const data = await client.request<{ posts: { nodes: WPPost[] } }>(query, {
    categoryIn: categoryIds.map(String),
    notIn: [postId],
    first: limit,
  });
  return data.posts.nodes.map((p) => normalisePost(p, wpUrl)).filter((p): p is WPPost => p !== null);
};

// Get total counts for dashboard using REST API Headers (much faster and accurate)
export const getSiteCounts = async (wpUrl: string): Promise<{ posts: number; pages: number; categories: number }> => {
  // Construct REST API base URL
  const baseUrl = getRestBaseUrl(wpUrl);

  const getCount = async (endpoint: string): Promise<number> => {
    try {
      const res = await fetch(`${baseUrl}/wp-json/wp/v2/${encodeURIComponent(endpoint)}?per_page=1`, {
        signal: AbortSignal.timeout(WP_REQUEST_TIMEOUT_MS),
      });
      if (!res.ok) return 0;
      const total = res.headers.get('x-wp-total');
      return total ? parseInt(total, 10) : 0;
    } catch {
      return 0;
    }
  };

  try {
    const [posts, pages, categories] = await Promise.all([
      getCount('posts'),
      getCount('pages'),
      getCount('categories'),
    ]);
    return { posts, pages, categories };
  } catch {
    return { posts: 0, pages: 0, categories: 0 };
  }
};

// GraphQL Fragment for Comments
const COMMENT_FIELDS = gql`
  fragment CommentFields on Comment {
    id
    databaseId
    content
    date
    author {
      node {
        name
        avatar {
          url
        }
      }
    }
    parentId
  }
`;

// Fetch comments for a post
export const getComments = async (wpUrl: string, postId: number): Promise<WPComment[]> => {
  const client = getWPClient(wpUrl);
  const query = gql`
        ${COMMENT_FIELDS}
        query GetComments($postId: Int!) {
            post(id: $postId, idType: DATABASE_ID) {
                comments(first: 100, where: { order: ASC }) {
                    nodes {
                        ...CommentFields
                    }
                }
            }
        }
    `;

  try {
    const data = await client.request<{ post: { comments: { nodes: WPComment[] } } }>(query, { postId });
    return data.post?.comments?.nodes || [];
  } catch (e) {
    console.error('Error fetching comments:', e);
    return [];
  }
};

// Post a comment
export const createComment = async (
  wpUrl: string,
  input: {
    postId: number;
    content: string;
    author: string;
    email: string;
    url?: string;
    parentId?: string;
  }
): Promise<{ success: boolean; message: string; comment?: WPComment }> => {
  const client = getWPClient(wpUrl);
  const mutation = gql`
        mutation CreateComment($input: CreateCommentInput!) {
            createComment(input: $input) {
                success
                comment {
                    id
                    databaseId
                    content
                    date
                    approved
                }
            }
        }
    `;

  try {
    const data = await client.request<{
      createComment?: { success?: boolean; comment?: WPComment };
    }>(mutation, {
      input: {
        commentOn: input.postId,
        content: input.content,
        author: input.author,
        authorEmail: input.email,
        authorUrl: input.url,
        parent: input.parentId ? input.parentId : null,
      }
    });

    if (data.createComment?.success) {
      return { success: true, message: 'Comment submitted successfully', comment: data.createComment.comment };
    }
    return { success: false, message: 'Failed to submit comment' };
  } catch (e) {
    // The operator gets the detail, the visitor gets a sentence.
    console.error('Error creating comment:', describeWordPressError(e, wpUrl));
    return { success: false, message: visitorSafeCommentError(e) };
  }
};

// Submit Contact Form 7
const CF7_GENERIC_ERROR =
  'Your message could not be sent. Please try again later.';

export const submitContactForm7 = async (
  wpUrl: string,
  formId: string,
  formData: FormData
): Promise<{ success: boolean; message: string; invalidFields?: CF7InvalidField[] }> => {
  // Construct REST API base URL
  const baseUrl = getRestBaseUrl(wpUrl);
  const endpoint = `${baseUrl}/wp-json/contact-form-7/v1/contact-forms/${encodeURIComponent(formId)}/feedback`;

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      body: formData,
      signal: AbortSignal.timeout(WP_REQUEST_TIMEOUT_MS),
    });

    const data: {
      status?: string;
      message: string;
      invalid_fields?: CF7InvalidField[];
    } = await res.json();

    if (data.status === 'mail_sent') {
      return { success: true, message: data.message };
    }

    // Contact Form 7 always names a status: validation_failed, mail_failed,
    // spam, aborted. Anything without one is not Contact Form 7 answering --
    // a 404 from WordPress's REST router, say -- and its message is not for a
    // visitor to read. Measured: with the plugin's route absent, the form told
    // the visitor "No route was found matching the URL and request method".
    if (typeof data.status !== 'string' || looksLikeInternalDetail(String(data.message ?? ''))) {
      console.error('CF7 did not answer as itself:', {
        endpoint,
        status: res.status,
        message: data.message,
      });
      return { success: false, message: CF7_GENERIC_ERROR };
    }

    return { success: false, message: data.message, invalidFields: data.invalid_fields };
  } catch (e) {
    // A failed fetch, a timeout, or a body that is not JSON -- the last of
    // which reached the visitor as "Unexpected token '<' ... is not valid
    // JSON".
    console.error('Error submitting CF7:', describeWordPressError(e, wpUrl));
    return { success: false, message: CF7_GENERIC_ERROR };
  }
};

// Fetch ACF Data via REST API
export const getPostAcfData = async (wpUrl: string, postId: number): Promise<Record<string, unknown> | null> => {

  // Clean up URL to get base
  const baseUrl = getRestBaseUrl(wpUrl);

  try {
    // Fetch only ACF field to minimize payload
    const res = await fetch(`${baseUrl}/wp-json/wp/v2/posts/${encodeURIComponent(String(postId))}?_fields=acf`, {
      headers: {
        'Content-Type': 'application/json',
      },
      next: { revalidate: 60 }
    });

    if (!res.ok) return null;

    const data = await res.json();
    // ACF sometimes returns empty array if no fields
    if (Array.isArray(data.acf) && data.acf.length === 0) return null;

    return data.acf || null;
  } catch (error) {
    console.error('Error fetching ACF data:', error);
    return null;
  }
};
