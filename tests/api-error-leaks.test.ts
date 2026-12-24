import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';

/**
 * A route handler that anyone can call must not hand the caller an upstream
 * error message.
 *
 * `graphql-request` puts the entire exchange in `error.message`. Measured
 * against a WordPress with no WPGraphQL, the public `/api/search` endpoint
 * answered with the upstream status, WordPress's own HTML body and the COMPLETE
 * GraphQL query -- roughly 1,900 characters handing any caller the shape of the
 * backend schema. A PHP fatal error upstream would have added absolute
 * filesystem paths to that. It is now 45 characters and a 503, with the detail
 * in the server log where the operator can read it.
 *
 * `/api/health` and `/api/updates` were already right: health keeps its detail
 * behind `isManagerAuthenticated()` and updates answers 401, so the rule below
 * only applies to handlers with no authentication check at all.
 */
const API_DIR = path.join(process.cwd(), 'src', 'app', 'api');

const routeFiles = readdirSync(API_DIR, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => path.join(API_DIR, entry.name, 'route.ts'))
    .filter((file) => {
        try {
            readFileSync(file);
            return true;
        } catch {
            return false;
        }
    });

describe('public API routes do not echo upstream errors', () => {
    test('there are route files to check', () => {
        assert.ok(routeFiles.length >= 3, `found ${routeFiles.length}`);
    });

    for (const file of routeFiles) {
        const name = path.relative(process.cwd(), file);
        const source = readFileSync(file, 'utf-8');
        // Session gating or shared-secret gating both mean the caller is not just
    // anyone. /api/revalidate uses the second kind, which this check missed on
    // its first run -- the test caught a handler a manual read of the four
    // files had passed over.
    const isGated =
        /isManagerAuthenticated|hasManagerSession|getSessionUser/.test(source) ||
        /REVALIDATION_SECRET|secretMatches/.test(source);

        test(`${name}${isGated ? ' (gated, exempt)' : ' (public)'}`, () => {
            if (isGated) {
                // Behind a session: the only reader is the operator, and the
                // detail is what they need.
                assert.ok(true);
                return;
            }

            // Look for an upstream message being put into a JSON response. The
            // shape that leaked was:
            //   NextResponse.json({ error: error instanceof Error ? error.message : ... })
            const leaks = source.match(/error\s+instanceof\s+Error\s*\?\s*error\.message/g) ?? [];
            assert.deepEqual(
                leaks,
                [],
                `${name} is reachable without authentication and passes an upstream ` +
                    `error message to the caller. Log it with describeWordPressError ` +
                    `and return something generic instead.`,
            );
        });
    }

    test('the search route still logs the detail for the operator', () => {
        const source = readFileSync(path.join(API_DIR, 'search', 'route.ts'), 'utf-8');
        assert.match(
            source,
            /describeWordPressError/,
            'the operator must still get the actionable message in the log',
        );
        assert.match(source, /console\.error/);
    });
});
