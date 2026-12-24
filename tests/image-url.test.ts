/**
 * WordPress does not promise an absolute sourceUrl. A root-relative one is valid
 * for next/image, which is the trap: it resolves against the FRONT END's origin.
 * Measured with a mock returning /wp-content/uploads/goreli.jpg -- the page asked
 * itself for /_next/image?url=%2Fwp-content%2Fuploads%2Fgoreli.jpg and got 404,
 * while the same path on the WordPress origin answered 200. The value also
 * reached og:image and the JSON-LD image.
 */
import { strict as assert } from 'node:assert';
import { describe, test } from 'node:test';
import { absolutiseImageNode, absolutiseImageUrl } from '../src/lib/image-url.ts';

const WP = 'https://cms.example.com';

describe('absolutiseImageUrl', () => {
    test('resolves the forms WordPress actually returns', () => {
        assert.equal(absolutiseImageUrl('/wp-content/uploads/a.jpg', WP), 'https://cms.example.com/wp-content/uploads/a.jpg');
        assert.equal(absolutiseImageUrl('images/a.jpg', WP), 'https://cms.example.com/images/a.jpg');
        assert.equal(absolutiseImageUrl('//cdn.example.com/a.jpg', WP), 'https://cdn.example.com/a.jpg');
    });

    test('keeps a WordPress base that carries a port or a subdirectory', () => {
        assert.equal(absolutiseImageUrl('/wp-content/a.jpg', 'http://localhost:8080'), 'http://localhost:8080/wp-content/a.jpg');
        assert.equal(absolutiseImageUrl('a.jpg', 'https://example.com/blog/'), 'https://example.com/blog/a.jpg');
    });

    test('leaves an absolute URL exactly as it is', () => {
        for (const src of ['https://cdn.example.com/a.jpg', 'http://cdn.example.com/a.jpg', 'HTTPS://CDN.EXAMPLE.COM/a.jpg']) {
            assert.equal(absolutiseImageUrl(src, WP), src);
        }
    });

    test('does not touch data or blob URLs', () => {
        assert.equal(absolutiseImageUrl('data:image/gif;base64,R0lGOD', WP), 'data:image/gif;base64,R0lGOD');
        assert.equal(absolutiseImageUrl('blob:https://x/y', WP), 'blob:https://x/y');
    });

    test('without a base, or with a broken one, returns the input rather than throwing', () => {
        // Throwing here would be thrown inside a server component and take the page down.
        assert.equal(absolutiseImageUrl('/a.jpg', undefined), '/a.jpg');
        assert.equal(absolutiseImageUrl('/a.jpg', ''), '/a.jpg');
        assert.equal(absolutiseImageUrl('/a.jpg', 'not a url'), '/a.jpg');
    });

    test('passes null, undefined and the empty string straight through', () => {
        assert.equal(absolutiseImageUrl(null, WP), null);
        assert.equal(absolutiseImageUrl(undefined, WP), undefined);
        assert.equal(absolutiseImageUrl('', WP), '');
    });
});

describe('absolutiseImageNode', () => {
    test('rewrites the sourceUrl inside the wrapper WPGraphQL returns', () => {
        const out = absolutiseImageNode({ node: { sourceUrl: '/wp-content/a.jpg' } }, WP);
        assert.equal(out?.node?.sourceUrl, 'https://cms.example.com/wp-content/a.jpg');
    });

    test('keeps the wrapper intact when there is nothing to change', () => {
        const absolute = { node: { sourceUrl: 'https://cdn.example.com/a.jpg' } };
        assert.equal(absolutiseImageNode(absolute, WP), absolute, 'an unchanged node should not be rebuilt');
        assert.equal(absolutiseImageNode(undefined, WP), undefined);
        assert.equal(absolutiseImageNode(null, WP), null);
        assert.deepEqual(absolutiseImageNode({ node: null }, WP), { node: null });
    });

    test('does not mutate what it was given', () => {
        const input = { node: { sourceUrl: '/wp-content/a.jpg', altText: 'x' } };
        const out = absolutiseImageNode(input, WP);
        assert.equal(input.node.sourceUrl, '/wp-content/a.jpg', 'input was mutated');
        assert.equal((out?.node as { altText?: string })?.altText, 'x', 'sibling fields must survive');
    });
});
