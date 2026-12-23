'use client';

/**
 * The last resort: a failure in the root layout itself, which error.tsx cannot
 * catch because it renders inside that layout.
 *
 * It therefore has to supply its own <html> and <body>, and cannot use the
 * site's fonts, theme variables or CSS modules -- the layout that would have
 * provided them is the thing that failed. Styles are inline for that reason,
 * and the markup is kept to what works with no stylesheet at all.
 *
 * The root layout reads the site config and the WordPress host, so the usual
 * way to get here is a config file that cannot be read or parsed.
 */
export default function GlobalError({
    error,
    retry,
}: {
    error: unknown;
    retry: () => void;
}) {
    const digest = error instanceof Error ? (error as { digest?: string }).digest : undefined;

    return (
        <html lang="en">
            <body
                style={{
                    margin: 0,
                    minHeight: '100vh',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontFamily:
                        'system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif',
                    background: '#ffffff',
                    color: '#18181b',
                    padding: '1.5rem',
                }}
            >
                <main style={{ maxWidth: '32rem', textAlign: 'center' }}>
                    <h1 style={{ fontSize: '1.5rem', margin: '0 0 0.75rem' }}>
                        This site could not start
                    </h1>
                    <p style={{ lineHeight: 1.6, margin: '0 0 1.5rem', color: '#52525b' }}>
                        Something failed before the page could be built. If you run this site,
                        check the server log and that <code>site-config.json</code> is present
                        and valid.
                    </p>
                    <button
                        type="button"
                        onClick={() => retry()}
                        style={{
                            font: 'inherit',
                            padding: '0.625rem 1.25rem',
                            borderRadius: '0.5rem',
                            border: '1px solid #18181b',
                            background: '#18181b',
                            color: '#ffffff',
                            cursor: 'pointer',
                        }}
                    >
                        Try again
                    </button>
                    {digest ? (
                        <p style={{ marginTop: '1.5rem', fontSize: '0.875rem', color: '#71717a' }}>
                            Reference: {digest}
                        </p>
                    ) : null}
                </main>
            </body>
        </html>
    );
}
