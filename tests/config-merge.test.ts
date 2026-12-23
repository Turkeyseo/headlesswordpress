import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { mergeUpdate } from '../src/lib/config.ts';

describe('config update merge', () => {
    test('a partial nested object keeps its siblings', () => {
        const base = { uiStrings: { readMore: 'Read More', share: 'Share', author: 'Author' } };
        const merged = mergeUpdate(base, { uiStrings: { readMore: 'Daha Fazla' } });
        assert.deepEqual(merged.uiStrings, {
            readMore: 'Daha Fazla', share: 'Share', author: 'Author',
        });
    });

    /*
     * The manager clears a field by sending `undefined` for it (`gaId || undefined`),
     * so an explicit undefined has to delete rather than be skipped. The read-path
     * merge does the opposite on purpose, which is why this is a separate function.
     */
    test('an explicit undefined removes the key', () => {
        const merged = mergeUpdate({ gaId: 'G-ABC123', siteName: 'Example' }, { gaId: undefined });
        assert.equal('gaId' in (merged as object), false);
        assert.equal(merged.siteName, 'Example');
    });

    test('arrays are replaced rather than merged', () => {
        const merged = mergeUpdate({ menus: { primary: [1, 2, 3] } }, { menus: { primary: [9] } });
        assert.deepEqual(merged.menus.primary, [9]);
    });

    test('nesting is merged at every depth', () => {
        const base = { a: { b: { c: 1, d: 2 }, e: 3 } };
        const merged = mergeUpdate(base, { a: { b: { c: 99 } } });
        assert.deepEqual(merged, { a: { b: { c: 99, d: 2 }, e: 3 } });
    });

    test('a non-object update leaves the base alone', () => {
        const base = { siteName: 'Example' };
        assert.deepEqual(mergeUpdate(base, null), base);
        assert.deepEqual(mergeUpdate(base, 'nonsense'), base);
    });
});
