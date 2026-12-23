import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { describeWordPressError } from '../src/lib/wordpress.ts';

/**
 * `graphql-request` puts the whole exchange in `error.message` -- status,
 * headers, body and the full query -- and `testConnection` handed that straight
 * to the installer. Measured against four broken WordPress sites, the installer
 * showed 342, 533, 55 and 306 characters, and in three of the four the cause
 * never appeared: a WordPress without WPGraphQL reported a JSON dump containing
 * its own 404 page, with the words "WPGraphQL" and "plugin" nowhere in it.
 *
 * Pointing the installer at a WordPress that has no WPGraphQL is the most
 * common way a first install fails, and a URL with a typo is a close second.
 */
const URL_UNDER_TEST = 'https://wp.example/graphql';

const graphqlRequestError = (status: number, body: string) =>
    new Error(
        `GraphQL Error (Code: ${status}): ${JSON.stringify({
            response: { status, headers: {}, body },
            request: { query: '\n    query TestConnection {\n generalSettings { title } }\n  ' },
        })}`,
    );

describe('WordPress failures are described in terms the operator can act on', () => {
    test('a 404 names the missing plugin, and does not echo the 404 page', () => {
        const msg = describeWordPressError(
            graphqlRequestError(404, '<!DOCTYPE html><html><head><title>Page not found</title></head></html>'),
            URL_UNDER_TEST,
        );
        assert.match(msg, /WPGraphQL/);
        assert.match(msg, /wp\.example/);
        assert.ok(!msg.includes('DOCTYPE'), 'the WordPress 404 page must not be pasted into the UI');
        assert.ok(!msg.includes('query TestConnection'), 'nor the query');
    });

    test('a 5xx says the fault is on the WordPress side', () => {
        const msg = describeWordPressError(
            graphqlRequestError(500, '<html><body>Fatal error: Allowed memory size exhausted</body></html>'),
            URL_UNDER_TEST,
        );
        assert.match(msg, /HTTP 500/);
        assert.match(msg, /WordPress/);
        assert.ok(!msg.includes('Fatal error: Allowed'), 'the raw PHP error page is not the message');
    });

    test('a 403 points at what sits in front of WordPress', () => {
        const msg = describeWordPressError(graphqlRequestError(403, 'Forbidden'), URL_UNDER_TEST);
        assert.match(msg, /403/);
        assert.match(msg, /security plugin|basic auth|Cloudflare/i);
    });

    test('a non-JSON body explains what usually causes it', () => {
        const msg = describeWordPressError(
            new SyntaxError(`Unexpected token '<', "<br />Warn"... is not valid JSON`),
            URL_UNDER_TEST,
        );
        assert.match(msg, /JSON/);
        assert.match(msg, /PHP warnings|printed before/i);
    });

    test('an unreachable host is named, not reported as "fetch failed"', () => {
        // Node's fetch says only "fetch failed" and hides the reason on `cause`.
        const cause = Object.assign(new Error('connect ECONNREFUSED 10.0.0.1:80'), {
            code: 'ECONNREFUSED',
        });
        const msg = describeWordPressError(new Error('fetch failed', { cause }), URL_UNDER_TEST);
        assert.match(msg, /Could not reach/);
        assert.match(msg, /wp\.example/);
        assert.notEqual(msg, 'fetch failed');
    });

    test('the cause chain is walked more than one level deep', () => {
        const inner = Object.assign(new Error('getaddrinfo ENOTFOUND wp.example'), {
            code: 'ENOTFOUND',
        });
        const middle = new Error('fetch failed', { cause: inner });
        const outer = new Error('request to wp.example failed', { cause: middle });
        assert.match(describeWordPressError(outer, URL_UNDER_TEST), /Could not reach/);
    });

    test('a schema error keeps its first sentence and drops the dump', () => {
        const msg = describeWordPressError(
            new Error(
                'Cannot query field "posts" on type "RootQuery".: ' +
                    JSON.stringify({ response: { data: null, errors: [{ message: 'Cannot query field' }] } }),
            ),
            URL_UNDER_TEST,
        );
        assert.match(msg, /Cannot query field "posts"/);
        assert.ok(!msg.includes('"response"'), 'the dumped exchange is not part of the message');
    });

    test('an unrecognised failure is truncated rather than pasted whole', () => {
        const msg = describeWordPressError(new Error('x'.repeat(5000)), URL_UNDER_TEST);
        assert.ok(msg.length <= 210, `was ${msg.length} characters`);
        assert.ok(msg.endsWith('…'));
    });

    test('every description stays short enough to read in a form', () => {
        const cases: unknown[] = [
            graphqlRequestError(404, '<html>'.repeat(200)),
            graphqlRequestError(500, 'x'.repeat(1000)),
            new SyntaxError('Unexpected token < is not valid JSON'),
            new Error('fetch failed', { cause: new Error('ECONNREFUSED') }),
            new Error('y'.repeat(4000)),
            'a bare string, not an Error',
        ];
        for (const c of cases) {
            const msg = describeWordPressError(c, URL_UNDER_TEST);
            assert.ok(msg.length > 0 && msg.length <= 250, `${msg.length} characters: ${msg.slice(0, 60)}`);
        }
    });
});
