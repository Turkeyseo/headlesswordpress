import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { getUiStrings, UI_STRING_DEFAULTS } from '../src/lib/ui-strings.ts';

describe('getUiStrings', () => {
    test('falls back to the defaults when nothing is configured', () => {
        const s = getUiStrings({});
        assert.equal(s.relatedPosts, 'Related Posts');
        assert.equal(s.readingTime, 'min read');
    });

    test('uses configured values', () => {
        const s = getUiStrings({ uiStrings: { ...UI_STRING_DEFAULTS, latestPosts: 'Son Yazılar' } });
        assert.equal(s.latestPosts, 'Son Yazılar');
        assert.equal(s.relatedPosts, 'Related Posts', 'untouched strings keep their default');
    });

    test('treats a blank string as not set, rather than rendering an empty label', () => {
        const s = getUiStrings({ uiStrings: { ...UI_STRING_DEFAULTS, search: '   ' } });
        assert.equal(s.search, 'Search');
    });

    test('always returns every key, so no call site can render undefined', () => {
        const s = getUiStrings({ uiStrings: { latestPosts: 'x' } as never });
        for (const key of Object.keys(UI_STRING_DEFAULTS)) {
            assert.equal(typeof s[key as keyof typeof s], 'string', `${key} missing`);
        }
    });
});
