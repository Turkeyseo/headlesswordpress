import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calculateReadingTime } from '../src/lib/utils.ts';

const words = (n: number) => 'kelime '.repeat(n).trim();

test('whitespace around the prose does not add a minute', () => {
    // The old implementation split on whitespace without filtering, so the
    // empty string left by a trailing space counted as a word and an exact
    // multiple of the per-minute rate landed in the next bracket. WordPress
    // content has newlines between blocks, so this is the normal shape, not a
    // contrived one -- hence no trim() here.
    assert.equal(calculateReadingTime(`<p>${'kelime '.repeat(200)}</p>`), 1);
    assert.equal(calculateReadingTime(`\n<p>${'kelime '.repeat(200)}</p>\n`), 1);
    assert.equal(calculateReadingTime(`<p>${words(400)}</p>`), 2);
});

test('a comment and an attribute are not counted either', () => {
    // These two pass against the old regex as well -- a comment has no '>'
    // inside it so the regex swallowed it whole, and the attribute fragment it
    // leaked was too short to change the rounding. They are here as regression
    // guards for the scanner, not as evidence of a fix.
    const prose = `<p>${words(200)}</p>`;
    assert.equal(calculateReadingTime(`${prose}<!-- ${'gizli not '.repeat(300)} -->`), 1);
    assert.equal(calculateReadingTime('<a title="a > b">tek</a>'), 1);
});

test('rounds a partial minute up', () => {
    assert.equal(calculateReadingTime(`<p>${words(201)}</p>`), 2);
    assert.equal(calculateReadingTime('<p>bir iki uc</p>'), 1);
});

test('does not count a script body as prose', () => {
    const prose = `<p>${words(200)}</p>`;
    const script = `<script>${'var x = 1; '.repeat(400)}</script>`;
    assert.equal(calculateReadingTime(prose + script), 1);
});

test('does not count a style block as prose', () => {
    const prose = `<p>${words(200)}</p>`;
    const style = `<style>${'.a{color:red} '.repeat(300)}</style>`;
    assert.equal(calculateReadingTime(prose + style), 1);
});

test('empty content is zero minutes, not one', () => {
    assert.equal(calculateReadingTime(''), 0);
    assert.equal(calculateReadingTime('   '), 0);
    assert.equal(calculateReadingTime('<p></p>'), 0);
});
