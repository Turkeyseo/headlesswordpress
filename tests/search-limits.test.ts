import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
    parseSearchLimit, DEFAULT_SEARCH_LIMIT, MAX_SEARCH_LIMIT,
} from '../src/lib/search-limits.ts';

describe('public search bounds', () => {
    test('an absent limit uses the default', () => {
        assert.equal(parseSearchLimit(null), DEFAULT_SEARCH_LIMIT);
    });

    test('a value in range is honoured', () => {
        assert.equal(parseSearchLimit('25'), 25);
    });

    /*
     * The amplification case: ?limit=99999 previously reached WordPress
     * verbatim, asking the backend for 99999 posts per anonymous request.
     */
    test('an oversized limit is capped', () => {
        assert.equal(parseSearchLimit('99999'), MAX_SEARCH_LIMIT);
        assert.equal(parseSearchLimit(String(Number.MAX_SAFE_INTEGER)), MAX_SEARCH_LIMIT);
    });

    test('junk falls back to the default rather than reaching the query', () => {
        for (const raw of ['abc', '', '-5', '0', '1.5', 'NaN', 'Infinity', '1e400']) {
            assert.equal(parseSearchLimit(raw), DEFAULT_SEARCH_LIMIT, `input ${raw}`);
        }
    });

    test('the result is always a positive integer within the cap', () => {
        for (const raw of [null, 'abc', '-5', '7', '99999']) {
            const n = parseSearchLimit(raw);
            assert.ok(Number.isInteger(n) && n >= 1 && n <= MAX_SEARCH_LIMIT, `input ${raw} -> ${n}`);
        }
    });
});
