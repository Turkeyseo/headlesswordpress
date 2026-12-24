import type { Metadata } from 'next';

/**
 * Keeps the manager out of search results -- the dashboard AND the login page.
 *
 * `manager/page.tsx` already carried this, but `manager/login/page.tsx` is a
 * client component and cannot export metadata, so the login form inherited the
 * site-wide default and served `<meta name="robots" content="index, follow">`.
 * Measured on a running build before this layout existed:
 *
 *   /manager/login   index, follow
 *   /install         index, follow
 *   /search          noindex, follow
 *
 * robots.txt disallows /manager, which stops a well-behaved crawler fetching it,
 * but a disallowed URL can still be indexed from an external link, and robots.txt
 * is advisory in the first place. The page that holds the admin login form should
 * not also be asking to be listed.
 *
 * Declared here rather than in each page so there is one source of truth for
 * everything under /manager.
 */
export const metadata: Metadata = {
    robots: { index: false, follow: false },
};

export default function ManagerLayout({ children }: { children: React.ReactNode }) {
    return children;
}
