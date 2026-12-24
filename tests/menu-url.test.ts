import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isSafeMenuUrl, findUnsafeMenuUrls } from '../src/lib/menu-url.ts';

test('a path on this site is allowed', () => {
    assert.equal(isSafeMenuUrl('/about'), true);
    assert.equal(isSafeMenuUrl('/category/architecture'), true);
    assert.equal(isSafeMenuUrl('/'), true);
});

test('anchors, queries and relative paths are allowed', () => {
    assert.equal(isSafeMenuUrl('#contact'), true);
    assert.equal(isSafeMenuUrl('?page=2'), true);
    assert.equal(isSafeMenuUrl('./sibling'), true);
    assert.equal(isSafeMenuUrl('../up'), true);
});

test('a bare word is a relative path, not a scheme', () => {
    // A browser resolves "about" against the current directory. Refusing it
    // would reject a legitimate link for looking schemeless.
    assert.equal(isSafeMenuUrl('about'), true);
    assert.equal(isSafeMenuUrl('contact/us'), true);
});

test('http, https, mailto and tel are allowed', () => {
    assert.equal(isSafeMenuUrl('https://example.com/page'), true);
    assert.equal(isSafeMenuUrl('http://example.com'), true);
    assert.equal(isSafeMenuUrl('mailto:someone@example.com'), true);
    assert.equal(isSafeMenuUrl('tel:+905551112233'), true);
    assert.equal(isSafeMenuUrl('//example.com/page'), true);
});

test('javascript: is refused whatever its case', () => {
    assert.equal(isSafeMenuUrl('javascript:alert(1)'), false);
    assert.equal(isSafeMenuUrl('JavaScript:alert(1)'), false);
    assert.equal(isSafeMenuUrl('  javascript:alert(1)'), false);
});

test('a scheme split by control characters is still refused', () => {
    // A browser ignores a tab or newline inside the scheme, so the raw string
    // must not be what gets tested.
    assert.equal(isSafeMenuUrl('java\tscript:alert(1)'), false);
    assert.equal(isSafeMenuUrl('java\nscript:alert(1)'), false);
    assert.equal(isSafeMenuUrl('jav\u0000ascript:alert(1)'), false);
});

test('data, vbscript and file are refused', () => {
    assert.equal(isSafeMenuUrl('data:text/html,<script>alert(1)</script>'), false);
    assert.equal(isSafeMenuUrl('vbscript:msgbox(1)'), false);
    assert.equal(isSafeMenuUrl('file:///etc/passwd'), false);
});

test('a non-string or empty URL is not a usable link', () => {
    assert.equal(isSafeMenuUrl(undefined), false);
    assert.equal(isSafeMenuUrl(null), false);
    assert.equal(isSafeMenuUrl(42), false);
    assert.equal(isSafeMenuUrl(''), false);
    assert.equal(isSafeMenuUrl('   '), false);
});

test('findUnsafeMenuUrls names the offending item', () => {
    const found = findUnsafeMenuUrls({
        primary: [
            { id: '1', label: 'Home', url: '/' },
            { id: '2', label: 'Bad', url: 'javascript:alert(1)' },
        ],
        footer: [],
    });
    assert.equal(found.length, 1);
    assert.equal(found[0].label, 'Bad');
});

test('nested children are checked too', () => {
    const found = findUnsafeMenuUrls({
        primary: [
            {
                id: '1', label: 'Top', url: '/top',
                children: [{ id: '2', label: 'Deep', url: 'data:text/html,x' }],
            },
        ],
    });
    assert.equal(found.length, 1);
    assert.equal(found[0].label, 'Deep');
});

test('an item with no URL is a heading, not a broken link', () => {
    assert.equal(findUnsafeMenuUrls({ primary: [{ id: '1', label: 'Section' }] }).length, 0);
    assert.equal(findUnsafeMenuUrls({ primary: [{ id: '1', label: 'Section', url: '' }] }).length, 0);
});

test('an untitled offending item is still reported', () => {
    const found = findUnsafeMenuUrls({ primary: [{ id: '1', url: 'javascript:alert(1)' }] });
    assert.equal(found.length, 1);
    assert.equal(found[0].label, '(untitled)');
});

test('a clean menu reports nothing, and odd shapes do not throw', () => {
    assert.equal(findUnsafeMenuUrls({ primary: [{ id: '1', label: 'A', url: '/a' }] }).length, 0);
    assert.equal(findUnsafeMenuUrls({}).length, 0);
    assert.equal(findUnsafeMenuUrls(null).length, 0);
    assert.equal(findUnsafeMenuUrls({ primary: 'not an array' }).length, 0);
    assert.equal(findUnsafeMenuUrls({ primary: [null, 42, 'x'] }).length, 0);
});
