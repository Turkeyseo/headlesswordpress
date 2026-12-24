import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseAdHeight, reservedAdHeight, DEFAULT_AD_HEIGHT } from '../src/lib/ad-size.ts';

test('a standard size yields its height', () => {
    assert.equal(parseAdHeight('728x90'), 90);
    assert.equal(parseAdHeight('300x250'), 250);
    assert.equal(parseAdHeight('160x600'), 600);
    assert.equal(parseAdHeight('970x250'), 250);
});

test('spacing and capital X are tolerated', () => {
    assert.equal(parseAdHeight(' 728 x 90 '), 90);
    assert.equal(parseAdHeight('300X250'), 250);
});

test('a responsive slot states no height', () => {
    // The network decides at fill time; reserving a number would be a guess.
    assert.equal(parseAdHeight('Responsive'), null);
    assert.equal(parseAdHeight('responsive'), null);
    assert.equal(parseAdHeight('fluid'), null);
    assert.equal(parseAdHeight(''), null);
});

test('a malformed or missing size states no height', () => {
    assert.equal(parseAdHeight('728x'), null);
    assert.equal(parseAdHeight('x90'), null);
    assert.equal(parseAdHeight('728-90'), null);
    assert.equal(parseAdHeight('728x90px'), null);
    assert.equal(parseAdHeight(undefined), null);
    assert.equal(parseAdHeight(null), null);
    assert.equal(parseAdHeight(250), null);
});

test('a nonsensical height is not reserved', () => {
    assert.equal(parseAdHeight('728x0'), null);
    assert.equal(parseAdHeight('728x99999'), null);
});

test('reservedAdHeight falls back when the size says nothing', () => {
    assert.equal(reservedAdHeight('300x250'), 250);
    assert.equal(reservedAdHeight('Responsive'), DEFAULT_AD_HEIGHT);
    assert.equal(reservedAdHeight(undefined), DEFAULT_AD_HEIGHT);
    assert.equal(DEFAULT_AD_HEIGHT, 90);
});
