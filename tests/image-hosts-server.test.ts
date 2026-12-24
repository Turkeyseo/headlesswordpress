import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
    getOptimizableImageHosts,
    getWordPressImageHost,
    resetOptimizableImageHostsCache,
} from '../src/lib/image-hosts.server.ts';

/**
 * The server-side host list has to stay frozen for the life of the process,
 * because that is what the image optimizer does.
 *
 * `next start` evaluates `next.config.ts` once, at startup, and the optimizer
 * enforces that list until the process restarts. The root layout publishes its
 * own copy to the client, and `SafeImage` uses it to decide whether to render
 * `next/image` or a plain <img>. If the layout's copy were re-read per request
 * it would be fresher than the optimizer's, and the window between them is not
 * hypothetical: changing the WordPress URL in the manager made the layout
 * publish the new host, so every featured image rendered `next/image` and every
 * one came back 400 until someone restarted the server.
 *
 * These tests pin the freeze, so a later "just read it per request, it's
 * cheap" change fails here instead of in production.
 */
describe('optimizable image hosts are frozen for the process', () => {
    const originalUrl = process.env.WORDPRESS_URL;

    const withHost = (url: string | undefined, fn: () => void) => {
        if (url === undefined) delete process.env.WORDPRESS_URL;
        else process.env.WORDPRESS_URL = url;
        fn();
    };

    test('a later host change does not alter the published list', () => {
        resetOptimizableImageHostsCache();
        withHost('https://wp-a.example', () => {
            const first = getOptimizableImageHosts();
            assert.ok(first.includes('wp-a.example'), 'the first call sees host A');

            // The operator changes the WordPress URL while the server runs.
            withHost('https://wp-b.example', () => {
                const second = getOptimizableImageHosts();
                assert.ok(
                    second.includes('wp-a.example'),
                    'still host A, which is what the optimizer still enforces',
                );
                assert.ok(
                    !second.includes('wp-b.example'),
                    'host B must NOT appear, or SafeImage would optimize a host the optimizer refuses',
                );
                assert.deepEqual(second, first, 'the same list, not merely an overlapping one');
            });
        });
        resetOptimizableImageHostsCache();
        withHost(originalUrl, () => {});
    });

    test('a restart picks the new host up', () => {
        resetOptimizableImageHostsCache();
        withHost('https://wp-a.example', () => {
            assert.ok(getOptimizableImageHosts().includes('wp-a.example'));
        });

        // What a process restart does: fresh module, fresh read.
        resetOptimizableImageHostsCache();
        withHost('https://wp-b.example', () => {
            const after = getOptimizableImageHosts();
            assert.ok(after.includes('wp-b.example'), 'host B after the restart');
            assert.ok(!after.includes('wp-a.example'), 'and host A is gone');
        });
        resetOptimizableImageHostsCache();
        withHost(originalUrl, () => {});
    });

    test('the static hosts are present whatever the WordPress host is', () => {
        resetOptimizableImageHostsCache();
        withHost('https://wp-a.example', () => {
            const hosts = getOptimizableImageHosts();
            // Gravatar serves the author avatars; Photon is what WordPress
            // rewrites attachment URLs to when Site Accelerator is on.
            // Compared whole, not searched for: these are exact entries in a list of
            // hostnames, and an entry that merely contained one of these names
            // (`secure.gravatar.com.evil.test`) must not satisfy the test.
            assert.ok(hosts.some((h) => h === 'secure.gravatar.com'));
            assert.ok(hosts.some((h) => h === 'i0.wp.com'));
        });
        resetOptimizableImageHostsCache();
        withHost(originalUrl, () => {});
    });

    test('an unparseable WordPress URL yields no host rather than throwing', () => {
        resetOptimizableImageHostsCache();
        withHost('not a url at all', () => {
            assert.equal(getWordPressImageHost(), null);
        });
        resetOptimizableImageHostsCache();
        withHost(originalUrl, () => {});
    });
});
