'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { AlertTriangle, Home, RotateCcw } from 'lucide-react';
import styles from './not-found.module.css';

/**
 * The route-level error boundary.
 *
 * What this does and does not cover, measured rather than assumed:
 *
 *  - A visitor already on the site who navigates to a post while WordPress is
 *    down gets this page. Verified by loading the homepage, killing WordPress,
 *    and clicking through to a post: "500 / Something went wrong / Try again".
 *    Since the App Router navigates on the client, that is the common case.
 *  - A cold request to a URL whose render throws still gets Next's own error
 *    shell and a 500. That is this version's behaviour, not a wiring mistake:
 *    a deliberate `throw` in a minimal page with an error.tsx beside it does
 *    the same. There is nothing to hydrate into on a first request.
 *
 * The 500 is the right status in both cases -- it tells a crawler to come back
 * rather than to drop the URL, which a 404 would not.
 *
 * The error's own message is deliberately NOT shown. It is composed on the
 * server and can carry hostnames, queries and upstream response bodies; the
 * digest is what Next provides for matching the screen to the server log, and
 * it is all a visitor needs in order to report the problem.
 *
 * Styling is shared with not-found.tsx so the two read as the same site.
 */
export default function Error({
    error,
    retry,
}: {
    // `unknown`, and `retry` rather than `reset`: this is the contract in
    // node_modules/next/dist/docs/app/api-reference/file-conventions/error.md.
    // A value thrown in a Client Component is passed as-is and need not be an
    // Error, so it is narrowed before anything is read off it.
    error: unknown;
    retry: () => void;
}) {
    const digest = error instanceof Error ? (error as { digest?: string }).digest : undefined;

    useEffect(() => {
        // The server already logged the cause; this records the client side of
        // the same failure, including the digest that ties the two together.
        console.error('Page failed to render', digest ? `(digest ${digest})` : '', error);
    }, [error, digest]);

    return (
        <div className={styles.notFoundPage}>
            <div className={styles.notFoundContent}>
                <div className={styles.notFoundIcon}>
                    <AlertTriangle size={48} />
                </div>

                <div className={styles.notFoundCode}>500</div>

                <h1 className={styles.notFoundTitle}>Something went wrong</h1>

                <p className={styles.notFoundDescription}>
                    This page could not be loaded. It is usually temporary -- the content for
                    this site comes from WordPress, and the request to it failed. Trying again
                    often works.
                </p>

                <div className={styles.notFoundActions}>
                    <button type="button" onClick={() => retry()} className="btn btn-primary btn-lg">
                        <RotateCcw size={18} />
                        Try again
                    </button>
                    <Link href="/" className="btn btn-outline btn-lg">
                        <Home size={18} />
                        Back to Home
                    </Link>
                </div>

                {digest ? (
                    <p className={styles.notFoundDescription}>
                        <small>Reference: {digest}</small>
                    </p>
                ) : null}
            </div>
        </div>
    );
}
