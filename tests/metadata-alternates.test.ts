import { test } from 'node:test';
import assert from 'node:assert/strict';
import { withFeed, FEED_PATH } from '../src/lib/metadata-alternates.ts';

test('the canonical is carried through untouched', () => {
    assert.equal(withFeed('/category/mimari').canonical, '/category/mimari');
    assert.equal(withFeed('/').canonical, '/');
});

test('every page it builds advertises the feed', () => {
    for (const path of ['/', '/bir-yazi', '/tag/nextjs', '/category/mimari']) {
        assert.equal(withFeed(path).types['application/rss+xml'], FEED_PATH);
    }
});

test('the feed path stays relative, so metadataBase can make it absolute', () => {
    // An absolute URL here would hard-code one domain into every page.
    assert.ok(FEED_PATH.startsWith('/'));
    assert.ok(!FEED_PATH.includes('://'));
});

test('each call returns its own object, so one page cannot alter another', () => {
    const a = withFeed('/a');
    const b = withFeed('/b');
    a.types['application/rss+xml'] = '/tampered';
    assert.equal(b.types['application/rss+xml'], FEED_PATH);
});
