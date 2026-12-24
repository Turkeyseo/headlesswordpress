import { test } from 'node:test';
import assert from 'node:assert/strict';
import { asParsableHtml } from '../src/lib/parsable-html.ts';

test('a string is handed through untouched', () => {
    assert.equal(asParsableHtml('<p>merhaba</p>'), '<p>merhaba</p>');
    assert.equal(asParsableHtml(''), '');
});

test('a missing field becomes empty rather than throwing', () => {
    // This is the whole point: parse(undefined) throws and the page dies with it.
    assert.equal(asParsableHtml(undefined), '');
    assert.equal(asParsableHtml(null), '');
});

test('a field of the wrong type becomes empty too', () => {
    // Hand-edited JSON can put anything here.
    assert.equal(asParsableHtml(42), '');
    assert.equal(asParsableHtml(true), '');
    assert.equal(asParsableHtml({ content: 'x' }), '');
    assert.equal(asParsableHtml(['<p>a</p>']), '');
});

test('it does not alter the markup it accepts, including falsy-looking strings', () => {
    // '0' is a string and must survive; sanitising is someone else's job.
    assert.equal(asParsableHtml('0'), '0');
    assert.equal(asParsableHtml('<script>alert(1)</script>'), '<script>alert(1)</script>');
});
