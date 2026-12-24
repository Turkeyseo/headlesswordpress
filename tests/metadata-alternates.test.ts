import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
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

test('the category index canonicals its own address, not the configured base', () => {
    // The index is served from /category whatever seo.categoryBase says, because
    // readArchivePath only recognises an archive at two segments. Building the
    // canonical from the base told a crawler the index duplicated `/<base>`,
    // which 404s under a custom base -- a canonical pointing at a missing page
    // takes the page that declares it out of the index with it.
    const source = readFileSync('src/app/category/page.tsx', 'utf8');
    const metadata = source.slice(
        source.indexOf('export async function generateMetadata'),
        source.indexOf('export default'),
    );
    assert.ok(metadata.length > 0, 'generateMetadata not found');
    assert.match(metadata, /withFeed\('\/category'\)/, 'canonical must be /category');
    assert.doesNotMatch(
        metadata,
        /withFeed\(`\/\$\{base\}`\)|url:\s*`\/\$\{base\}`/,
        'neither the canonical nor og:url may be built from the category base',
    );
});
