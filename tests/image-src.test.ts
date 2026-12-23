import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { isOptimizableSrc } from '../src/lib/image-src.ts';

describe('isOptimizableSrc', () => {
    test('accepts what next/image accepts', () => {
        assert.equal(isOptimizableSrc('https://example.com/a.jpg'), true);
        assert.equal(isOptimizableSrc('http://example.com/a.jpg'), true);
        assert.equal(isOptimizableSrc('/uploads/a.jpg'), true);
    });

    test('rejects forms next/image throws on', () => {
        // A relative path is common in hand-written or imported WordPress
        // content, and used to 500 the entire page rather than break one image.
        assert.equal(isOptimizableSrc('x'), false);
        assert.equal(isOptimizableSrc('images/photo.jpg'), false);
        assert.equal(isOptimizableSrc('../a.jpg'), false);
        assert.equal(isOptimizableSrc('//cdn.example.com/a.jpg'), false);
        assert.equal(isOptimizableSrc('data:image/png;base64,iVBOR'), false);
        assert.equal(isOptimizableSrc(''), false);
    });
});
