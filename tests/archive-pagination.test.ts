import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nextArchiveHref, readAfterParam, isPaginated } from '../src/lib/archive-pagination.ts';

test('a next link appears only when WordPress says there is a next page', () => {
    assert.equal(nextArchiveHref('/category/news', { hasNextPage: true, endCursor: 'abc' }), '/category/news?after=abc');
    assert.equal(nextArchiveHref('/category/news', { hasNextPage: false, endCursor: 'abc' }), null);
});

test('no link without a usable cursor, rather than one that goes nowhere', () => {
    assert.equal(nextArchiveHref('/category/news', { hasNextPage: true, endCursor: null }), null);
    assert.equal(nextArchiveHref('/category/news', { hasNextPage: true, endCursor: '' }), null);
    assert.equal(nextArchiveHref('/category/news', { hasNextPage: true, endCursor: '   ' }), null);
    assert.equal(nextArchiveHref('/category/news', { hasNextPage: true }), null);
    assert.equal(nextArchiveHref('/category/news', null), null);
    assert.equal(nextArchiveHref('/category/news', undefined), null);
    assert.equal(nextArchiveHref('/category/news', {}), null);
});

test('a base64 cursor is encoded so the query string survives it', () => {
    // WordPress cursors are base64: `=`, `+` and `/` all change meaning unescaped.
    const href = nextArchiveHref('/category/news', { hasNextPage: true, endCursor: 'YXJyYXljb25uZWN0aW9uOjQ1+a/b==' });
    assert.equal(href, '/category/news?after=YXJyYXljb25uZWN0aW9uOjQ1%2Ba%2Fb%3D%3D');
    // And it round-trips back to exactly what WordPress gave us.
    const value = new URL(`https://example.com${href}`).searchParams.get('after');
    assert.equal(value, 'YXJyYXljb25uZWN0aW9uOjQ1+a/b==');
});

test('the cursor cannot inject another parameter', () => {
    const href = nextArchiveHref('/category/news', { hasNextPage: true, endCursor: 'x&admin=1' });
    assert.equal(href, '/category/news?after=x%26admin%3D1');
    const params = new URL(`https://example.com${href}`).searchParams;
    assert.equal(params.get('admin'), null);
    assert.equal(params.get('after'), 'x&admin=1');
});

test('the tag base path is honoured as given', () => {
    assert.equal(nextArchiveHref('/etiket/haber', { hasNextPage: true, endCursor: 'c' }), '/etiket/haber?after=c');
});

test('the after parameter is read, trimmed, and otherwise ignored', () => {
    assert.equal(readAfterParam({ after: 'abc' }), 'abc');
    assert.equal(readAfterParam({ after: '  abc  ' }), 'abc');
    assert.equal(readAfterParam({ after: '' }), undefined);
    assert.equal(readAfterParam({ after: '   ' }), undefined);
    assert.equal(readAfterParam({}), undefined);
    assert.equal(readAfterParam(undefined), undefined);
});

test('a repeated after parameter leaves the reader on the first page', () => {
    // Next hands `?after=a&after=b` over as an array. An archive has one
    // position; guessing which was meant would be worse than starting over.
    assert.equal(readAfterParam({ after: ['a', 'b'] }), undefined);
    assert.equal(readAfterParam({ after: [] }), undefined);
});

test('isPaginated says whether to offer a way back to the start', () => {
    assert.equal(isPaginated('abc'), true);
    assert.equal(isPaginated(''), false);
    assert.equal(isPaginated(undefined), false);
});
