/**
 * The catch-all resolves a post by the LAST path segment, so before this guard
 * any prefix served the same post with a 200: /blog/a-post,
 * /2026/03/04/a-post and /a/b/c/d/e/a-post all rendered it. The canonical
 * pointed at the clean URL, so the duplicates would be consolidated, but each
 * was a 200 spending crawl budget and an open invitation to mint indexable
 * URLs for someone else's site.
 *
 * Measured after the fix, against a running build: the post, /category/<slug>
 * and /tag/<slug> answer 200, every URL in sitemap.xml answers 200, and each
 * prefixed form answers 404.
 */
import { strict as assert } from 'node:assert';
import { describe, test } from 'node:test';
import { isServableShape, readArchivePath } from '../src/lib/route-shape.ts';

const SEO = { categoryBase: 'category', tagBase: 'tag' };

describe('which paths the catch-all serves', () => {
    test('a single segment is a post, page or local page', () => {
        assert.equal(isServableShape(['a-post'], SEO), true);
    });

    test('two segments are an archive only under a configured base', () => {
        assert.equal(isServableShape(['category', 'architecture'], SEO), true);
        assert.equal(isServableShape(['tag', 'nextjs'], SEO), true);
        assert.equal(isServableShape(['blog', 'a-post'], SEO), false);
        assert.equal(isServableShape(['rastgele', 'architecture'], SEO), false);
    });

    test('a custom base is honoured, the default one then is not', () => {
        const custom = { categoryBase: 'konular', tagBase: 'etiket' };
        assert.equal(isServableShape(['konular', 'mimari'], custom), true);
        assert.equal(isServableShape(['category', 'architecture'], custom), false);
    });

    test('deeper paths are not served, whatever they end with', () => {
        assert.equal(isServableShape(['2026', '03', '04', 'a-post'], SEO), false);
        assert.equal(isServableShape(['a', 'b', 'c', 'd', 'e', 'a-post'], SEO), false);
    });

    test('no SEO config still serves a plain slug and nothing deeper', () => {
        assert.equal(isServableShape(['a-post'], undefined), true);
        assert.equal(isServableShape(['category', 'architecture'], undefined), false);
    });
});

test('page two of an archive is servable, but only in that exact shape', () => {
    const seo = { categoryBase: 'category', tagBase: 'tag' };
    assert.equal(isServableShape(['category', 'news', 'after', 'dG9rZW4'], seo), true);
    assert.equal(isServableShape(['tag', 'nextjs', 'after', 'dG9rZW4'], seo), true);

    // The depth limit is the point: a fourth segment is allowed only here, with
    // this marker, under a configured base. Everything else still 404s, so nobody
    // can mint indexable URLs by inventing prefixes.
    assert.equal(isServableShape(['category', 'news', 'page', 'dG9rZW4'], seo), false);
    assert.equal(isServableShape(['category', 'news', 'after'], seo), false);
    assert.equal(isServableShape(['blog', 'news', 'after', 'dG9rZW4'], seo), false);
    assert.equal(isServableShape(['category', 'news', 'after', 'x', 'y'], seo), false);
    assert.equal(isServableShape(['a', 'b', 'c'], seo), false);
    assert.equal(isServableShape(['category', 'news', 'after', 'dG9rZW4'], undefined), false);
    assert.equal(isServableShape(['category', 'news', 'after', 'dG9rZW4'], { categoryBase: 'konu' }), false);
});

test('an archive path is split into the parts a route needs', () => {
    const seo = { categoryBase: 'category', tagBase: 'tag' };
    assert.deepEqual(readArchivePath(['tag', 'nextjs'], seo), { base: 'tag', slug: 'nextjs' });
    assert.deepEqual(readArchivePath(['tag', 'nextjs', 'after', 'dG9rZW4'], seo), {
        base: 'tag', slug: 'nextjs', cursorToken: 'dG9rZW4',
    });
    assert.equal(readArchivePath(['a-post'], seo), null);
    assert.equal(readArchivePath(['blog', 'news'], seo), null);
    assert.equal(readArchivePath(['tag', 'nextjs', 'page', '2'], seo), null);
});
