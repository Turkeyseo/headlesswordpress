import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { normalisePost, normalisePage } from '../src/lib/wordpress.ts';
import { formatDate } from '../src/lib/utils.ts';
import { pageTitle } from '../src/lib/seo.ts';

/**
 * WPGraphQL declares `title`, `content`, `excerpt` and `date` as nullable
 * Strings and returns null for them in practice, while WPPost and WPPage
 * declare them as `string` and the fetchers cast the response to those types.
 *
 * Measured before these guards, against a WordPress whose posts carried null
 * and absent fields: a post with null content answered HTTP 500 with
 * "Cannot read properties of null (reading 'replace')" from addHeadingIds, and
 * so did a post whose fields were missing outright. One malformed record took
 * a public URL down.
 */
describe('post and page normalisation at the fetch boundary', () => {
    test('null string fields become empty strings, not null', () => {
        const post = normalisePost({
            id: null, title: null, slug: null, date: null,
            excerpt: null, content: null, databaseId: null,
        } as never);
        assert.ok(post);
        for (const key of ['id', 'title', 'slug', 'date', 'excerpt', 'content'] as const) {
            assert.equal(post[key], '', `${key} should be an empty string`);
            assert.equal(typeof post[key], 'string', `${key} must satisfy its declared type`);
        }
        assert.equal(post.databaseId, 0, 'a non-numeric databaseId must not stay non-numeric');
    });

    test('absent fields are filled rather than left undefined', () => {
        const post = normalisePost({ id: 'p', slug: 'only-a-slug' } as never);
        assert.ok(post);
        assert.equal(post.content, '', 'content is what crashed the post page');
        assert.equal(post.title, '');
        assert.equal(typeof post.date, 'string');
    });

    test('a wrapper whose node is null collapses to undefined', () => {
        // `featuredImage?.node?.sourceUrl` reads the same either way, but the
        // declared type says node is present whenever the wrapper is.
        const post = normalisePost({
            id: 'p', slug: 's', featuredImage: { node: null }, author: { node: null },
        } as never);
        assert.ok(post);
        assert.equal(post.featuredImage, undefined);
        assert.equal(post.author, undefined);
    });

    test('a field of the wrong type becomes empty, not "[object Object]"', () => {
        // The tests above are about null and absent fields. Nothing guarded the
        // other way a field arrives wrong: with a value of the wrong type. An
        // upstream behind a plugin, a proxy or a schema change can send an object
        // or a number where the schema promises a string, and `str` returning
        // String(value) instead of '' would put "[object Object]" in a page title
        // and a meta description without failing a single test here.
        const post = normalisePost({
            id: 'p1',
            title: { rendered: 'nested' } as unknown as string,
            content: ['<p>an array</p>'] as unknown as string,
            slug: 12345 as unknown as string,
            excerpt: true as unknown as string,
            date: (() => '2026-01-01') as unknown as string,
            databaseId: '99' as unknown as number,
        });
        assert.ok(post);
        for (const field of ['title', 'content', 'slug', 'excerpt', 'date'] as const) {
            assert.equal(post[field], '', `${field} should be empty, got ${JSON.stringify(post[field])}`);
        }
        // A databaseId that is not a number is 0, so a caller comparing ids never
        // matches a string against a number and silently misses.
        assert.equal(post.databaseId, 0);
    });

    test('a wrong-typed page is treated the same way', () => {
        const page = normalisePage({
            id: 'g1',
            title: { rendered: 'nested' } as unknown as string,
            content: 42 as unknown as string,
        });
        assert.ok(page);
        assert.equal(page.title, '');
        assert.equal(page.content, '');
    });

    test('real values are passed through untouched', () => {
        const post = normalisePost({
            id: 'p1', databaseId: 7, title: 'Gerçek başlık', slug: 'gercek',
            date: '2026-03-04T09:30:00', excerpt: '<p>özet</p>', content: '<p>gövde</p>',
            featuredImage: { node: { sourceUrl: 'https://cdn.example/a.png', altText: 'a' } },
        } as never);
        assert.ok(post);
        assert.equal(post.title, 'Gerçek başlık');
        assert.equal(post.databaseId, 7);
        assert.equal(post.content, '<p>gövde</p>');
        assert.equal(post.featuredImage?.node.sourceUrl, 'https://cdn.example/a.png');
    });

    test('null in, null out — a missing post is still a missing post', () => {
        assert.equal(normalisePost(null), null);
        assert.equal(normalisePost(undefined), null);
        assert.equal(normalisePage(null), null);
    });

    test('pages get the same treatment', () => {
        const page = normalisePage({ id: null, title: null, slug: null, content: null } as never);
        assert.ok(page);
        assert.equal(page.content, '');
        assert.equal(page.title, '');
    });
});

describe('an unknown date is not rendered as text', () => {
    test('a null or absent date is unknown, not the epoch', () => {
        // `new Date(null)` is the epoch rather than an invalid date, so a null
        // date read "January 1, 1970" until this guard went in. Posts arrive
        // normalised to a string, but comment dates do not, and a comment with
        // no date is an ordinary case.
        assert.equal(formatDate(null as unknown as string), '');
        assert.equal(formatDate(undefined as unknown as string), '');
        assert.equal(formatDate(0 as unknown as string), '');
        assert.equal(formatDate('   '), '');
        assert.equal(formatDate({} as unknown as string), '');
    });

    test('a real date is still formatted the same way for everyone', () => {
        // Pinned locale, because the comment list used the browser's own: the
        // same comment read 06.01.2026 in Turkish and 1/6/2026 in US English.
        assert.equal(formatDate('2026-01-06T10:00:00'), 'January 6, 2026');
    });

    for (const value of ['', 'kesinlikle-tarih-degil', 'not a date']) {
        test(`formatDate(${JSON.stringify(value)}) is empty, not "Invalid Date"`, () => {
            const out = formatDate(value);
            assert.equal(out, '');
            assert.ok(!out.includes('Invalid'), 'readers were being shown the words "Invalid Date"');
        });
    }

    test('a real date still formats', () => {
        const out = formatDate('2026-03-04T09:30:00');
        assert.ok(out.length > 0);
        assert.ok(out.includes('2026'), out);
    });
});

describe('an empty title does not leave a dangling separator', () => {
    test('an empty title is replaced by the site name, bypassing the template', () => {
        // The root layout's template is `%s | <site>`, so an empty title
        // rendered as the literal "| Site" in the browser tab.
        assert.deepEqual(pageTitle('', 'Örnek Site'), { absolute: 'Örnek Site' });
        assert.deepEqual(pageTitle('   ', 'Örnek Site'), { absolute: 'Örnek Site' });
        assert.deepEqual(pageTitle(null, 'Örnek Site'), { absolute: 'Örnek Site' });
        assert.deepEqual(pageTitle(undefined, 'Örnek Site'), { absolute: 'Örnek Site' });
    });

    test('a real title is returned bare, so the template can append the site name', () => {
        assert.equal(pageTitle('Bir yazı', 'Örnek Site'), 'Bir yazı');
        assert.equal(pageTitle('  Boşluklu  ', 'Örnek Site'), 'Boşluklu');
    });
});
