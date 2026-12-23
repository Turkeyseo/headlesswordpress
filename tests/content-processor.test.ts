import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import { processContentForGalleries } from '../src/lib/content-processor.ts';

const wrapped = (html: string) => processContentForGalleries(html).includes('detected-gallery');

describe('gallery detection', () => {
    test('wraps several images sharing one paragraph', () => {
        // What the classic editor produces when someone pastes a batch.
        assert.equal(wrapped('<p><img src="a.jpg"/><br/><img src="b.jpg"/></p>'), true);
    });

    test('wraps consecutive paragraphs that each hold one image', () => {
        assert.equal(wrapped('<p><img src="a.jpg"/></p><p><img src="b.jpg"/></p>'), true);
    });

    test('wraps them when the images are links', () => {
        // WordPress links an image to its own media page by default, so this
        // is the common shape, not an edge case.
        assert.equal(
            wrapped('<p><a href="x"><img src="a.jpg"/></a></p><p><a href="y"><img src="b.jpg"/></a></p>'),
            true
        );
    });

    test('leaves a single image alone', () => {
        assert.equal(wrapped('<p><img src="a.jpg"/></p>'), false);
    });

    test('leaves images alone when prose separates them', () => {
        assert.equal(wrapped('<p>text</p><p><img src="a.jpg"/></p><p>more</p>'), false);
    });

    test('does not wrap what is already wrapped', () => {
        const once = processContentForGalleries('<p><img src="a.jpg"/></p><p><img src="b.jpg"/></p>');
        const twice = processContentForGalleries(once);
        assert.equal(
            (twice.match(/detected-gallery/g) || []).length,
            (once.match(/detected-gallery/g) || []).length
        );
    });

    test('returns an empty string for empty input rather than throwing', () => {
        assert.equal(processContentForGalleries(''), '');
    });

    test('leaves content with no images untouched', () => {
        const html = '<p>Just words.</p><h2>And a heading</h2>';
        assert.equal(processContentForGalleries(html), html);
    });
});
